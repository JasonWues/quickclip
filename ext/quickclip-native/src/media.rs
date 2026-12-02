//! Native media utilities: fast keyframe probing, concurrent timeline filmstrip extraction,
//! and single-frame scrubbing previews.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::process_util::{path_to_file_url, run_command_blocking};

static PREVIEW_SEQ: AtomicU64 = AtomicU64::new(1);
static FILMSTRIP_SEQ: AtomicU64 = AtomicU64::new(1);

/// Formats seconds as `HH:MM:SS.mmm` for `-ss` arguments.
pub fn format_ss_time(seconds: f64) -> String {
    let clamped = if seconds.is_finite() && seconds > 0.0 {
        seconds
    } else {
        0.0
    };
    let total_ms = (clamped * 1000.0).round() as u64;
    let ms = total_ms % 1000;
    let total_sec = total_ms / 1000;
    let s = total_sec % 60;
    let total_min = total_sec / 60;
    let m = total_min % 60;
    let h = total_min / 60;
    format!("{h:02}:{m:02}:{s:02}.{ms:03}")
}

/// Builds the FFmpeg `-vf` filter graph for SDR or HDR-to-SDR scaled previews/thumbnails.
///
/// Scales down BEFORE HDR `zscale + tonemap` so 4K HDR preview/filmstrip work drops by 16x-400x.
fn build_scaled_vf(hdr_transfer: Option<&str>, max_width: u32) -> String {
    match hdr_transfer.map(str::trim).filter(|s| !s.is_empty()) {
        Some(transfer) => {
            let tin = if transfer.eq_ignore_ascii_case("arib-std-b67") {
                "arib-std-b67"
            } else {
                "smpte2084"
            };
            format!(
                "scale='min({max_width},iw)':-2,\
                 zscale=tin={tin}:pin=bt2020:min=bt2020nc:rin=tv:t=linear:npl=100:p=bt709:m=gbr,\
                 format=gbrpf32le,tonemap=tonemap=hable:desat=0,\
                 zscale=t=bt709:m=bt709:p=bt709:r=tv,format=yuv420p"
            )
        }
        None => format!("scale='min({max_width},iw)':-2"),
    }
}

/// Parses `ffprobe -show_entries packet=pts_time,dts_time,flags -of csv=p=0` output into
/// sorted, deduplicated keyframe timestamps (in seconds).
pub fn parse_keyframe_packets(stdout: &str) -> Vec<f64> {
    let mut times = Vec::new();
    for raw_line in stdout.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        let cols: Vec<&str> = line.split(',').map(str::trim).collect();
        let flags = match cols.last() {
            Some(f) => *f,
            None => continue,
        };
        if !flags.contains('K') {
            continue;
        }
        let candidate = cols
            .first()
            .and_then(|s| parse_non_negative_f64(s))
            .or_else(|| cols.get(1).and_then(|s| parse_non_negative_f64(s)));
        if let Some(t) = candidate {
            times.push(t);
        }
    }
    sort_and_dedup_times(times)
}

/// Parses `ffprobe -skip_frame nokey -show_entries frame=best_effort_timestamp_time -of csv=p=0`.
pub fn parse_keyframe_frames(stdout: &str) -> Vec<f64> {
    let mut times = Vec::new();
    for raw_line in stdout.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        let first = line.split(',').next().map(str::trim).unwrap_or("");
        if let Some(t) = parse_non_negative_f64(first) {
            times.push(t);
        }
    }
    sort_and_dedup_times(times)
}

fn parse_non_negative_f64(text: &str) -> Option<f64> {
    if text.is_empty() || text.eq_ignore_ascii_case("N/A") {
        return None;
    }
    let v: f64 = text.parse().ok()?;
    if v.is_finite() && v >= 0.0 {
        Some(v)
    } else {
        None
    }
}

fn sort_and_dedup_times(mut times: Vec<f64>) -> Vec<f64> {
    times.sort_by(|a, b| a.total_cmp(b));
    let mut out: Vec<f64> = Vec::with_capacity(times.len());
    for t in times {
        if out.last().is_none_or(|prev| (t - *prev).abs() > 0.001) {
            out.push((t * 1000.0).round() / 1000.0);
        }
    }
    out
}

/// Queries video keyframe timestamps via fast packet-level `ffprobe` (zero decoding).
pub fn extract_keyframes_blocking(
    video_path: &str,
    ffprobe_cmd: &str,
) -> Result<Vec<f64>, String> {
    let args = vec![
        "-v".to_owned(),
        "quiet".to_owned(),
        "-select_streams".to_owned(),
        "v:0".to_owned(),
        "-show_entries".to_owned(),
        "packet=pts_time,dts_time,flags".to_owned(),
        "-of".to_owned(),
        "csv=p=0".to_owned(),
        video_path.to_owned(),
    ];
    let res = run_command_blocking(ffprobe_cmd, &args, Some(20_000))?;
    if res.code == 0 {
        let packets = parse_keyframe_packets(&res.stdout);
        if !packets.is_empty() {
            return Ok(packets);
        }
    }

    // Fallback for containerless elementary streams where packet flags are absent.
    let fallback_args = vec![
        "-v".to_owned(),
        "quiet".to_owned(),
        "-select_streams".to_owned(),
        "v:0".to_owned(),
        "-skip_frame".to_owned(),
        "nokey".to_owned(),
        "-show_entries".to_owned(),
        "frame=best_effort_timestamp_time".to_owned(),
        "-of".to_owned(),
        "csv=p=0".to_owned(),
        video_path.to_owned(),
    ];
    let fallback = run_command_blocking(ffprobe_cmd, &fallback_args, Some(30_000))?;
    if fallback.code == 0 {
        return Ok(parse_keyframe_frames(&fallback.stdout));
    }

    Ok(Vec::new())
}

/// Raw filmstrip frame item returned from concurrent extraction.
#[derive(Debug, Clone)]
pub struct RawFilmstripFrame {
    pub time: f64,
    pub url: String,
}

/// Concurrently extracts evenly spaced JPEG thumbnails for the timeline filmstrip.
pub fn extract_filmstrip_blocking(
    video_path: &str,
    ffmpeg_cmd: &str,
    duration: f64,
    count: u32,
    hdr_transfer: Option<&str>,
    out_root: &str,
) -> Result<Vec<RawFilmstripFrame>, String> {
    if !duration.is_finite() || duration <= 0.05 {
        return Ok(Vec::new());
    }

    let sample_count = count.clamp(4, 24) as usize;
    let root_path = Path::new(out_root);
    fs::create_dir_all(root_path).map_err(|e| format!("无法创建缩略图目录: {e}"))?;

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let seq = FILMSTRIP_SEQ.fetch_add(1, Ordering::Relaxed);
    let run_dir = root_path.join(format!("strip_{stamp}_{seq}"));
    fs::create_dir_all(&run_dir).map_err(|e| format!("无法创建缩略图批次目录: {e}"))?;

    // Best-effort cleanup of older filmstrip folders so cache size stays bounded.
    cleanup_old_subdirs(root_path, &run_dir);

    let max_seek = (duration - 0.04).max(0.0);
    let timestamps: Vec<f64> = (0..sample_count)
        .map(|i| ((duration * (i as f64 + 0.5)) / sample_count as f64).clamp(0.0, max_seek))
        .collect();

    let vf = build_scaled_vf(hdr_transfer, 180);
    let next_idx = AtomicUsize::new(0);
    let results: Mutex<Vec<Option<RawFilmstripFrame>>> = Mutex::new(vec![None; sample_count]);
    let worker_count = sample_count.min(4);

    std::thread::scope(|scope| {
        for _ in 0..worker_count {
            let next_idx = &next_idx;
            let timestamps = &timestamps;
            let results = &results;
            let run_dir = &run_dir;
            let vf = &vf;
            scope.spawn(move || {
                loop {
                    let idx = next_idx.fetch_add(1, Ordering::Relaxed);
                    if idx >= timestamps.len() {
                        break;
                    }
                    let t = timestamps[idx];
                    let out_file: PathBuf = run_dir.join(format!("thumb_{idx:02}.jpg"));
                    let out_str = out_file.to_string_lossy().into_owned();
                    if run_frame_extract(ffmpeg_cmd, video_path, t, &vf, "6", &out_str, 10_000)
                        && out_file.is_file()
                    {
                        let url = path_to_file_url(&out_file);
                        if let Ok(mut guard) = results.lock() {
                            guard[idx] = Some(RawFilmstripFrame { time: t, url });
                        }
                    }
                }
            });
        }
    });

    let collected = results
        .into_inner()
        .unwrap_or_default()
        .into_iter()
        .flatten()
        .collect();
    Ok(collected)
}

fn build_frame_extract_args(
    video_path: &str,
    time_sec: f64,
    vf: &str,
    jpeg_q: &str,
    out_file: &str,
) -> Vec<String> {
    // Avoid `-hwaccel auto` for 1-frame spawns: GPU context init adds ~500ms per process on Windows,
    // whereas CPU input-seek (`-ss` before `-i`) finishes in ~100ms.
    vec![
        "-hide_banner".to_owned(),
        "-loglevel".to_owned(),
        "error".to_owned(),
        "-y".to_owned(),
        "-ss".to_owned(),
        format_ss_time(time_sec),
        "-i".to_owned(),
        video_path.to_owned(),
        "-an".to_owned(),
        "-sn".to_owned(),
        "-dn".to_owned(),
        "-frames:v".to_owned(),
        "1".to_owned(),
        "-strict".to_owned(),
        "unofficial".to_owned(),
        "-q:v".to_owned(),
        jpeg_q.to_owned(),
        "-vf".to_owned(),
        vf.to_owned(),
        out_file.to_owned(),
    ]
}

fn run_frame_extract(
    ffmpeg_cmd: &str,
    video_path: &str,
    time_sec: f64,
    vf: &str,
    jpeg_q: &str,
    out_file: &str,
    timeout_ms: u32,
) -> bool {
    let args = build_frame_extract_args(video_path, time_sec, vf, jpeg_q, out_file);
    matches!(
        run_command_blocking(ffmpeg_cmd, &args, Some(timeout_ms)),
        Ok(res) if res.code == 0
    )
}

/// Extracts a single JPEG preview frame at `time_sec` for paused scrubbing preview.
///
/// When `fast_keyframe` is true, renders at 960px / q=6 for ultra-fast transfer during active drag.
pub fn extract_preview_frame_blocking(
    video_path: &str,
    ffmpeg_cmd: &str,
    time_sec: f64,
    hdr_transfer: Option<&str>,
    out_dir: &str,
    fast_keyframe: bool,
) -> Option<String> {
    let dir = Path::new(out_dir);
    if fs::create_dir_all(dir).is_err() {
        return None;
    }

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let seq = PREVIEW_SEQ.fetch_add(1, Ordering::Relaxed);
    let out_file = dir.join(format!("frame_{stamp}_{seq}.jpg"));
    let out_str = out_file.to_string_lossy().into_owned();
    let max_width = if fast_keyframe { 960 } else { 1280 };
    let jpeg_q = if fast_keyframe { "6" } else { "4" };
    let vf = build_scaled_vf(hdr_transfer, max_width);

    let ok = run_frame_extract(ffmpeg_cmd, video_path, time_sec, &vf, jpeg_q, &out_str, 8_000);

    if ok && out_file.is_file() {
        cleanup_old_preview_files(dir, &out_file);
        Some(path_to_file_url(&out_file))
    } else {
        let _ = fs::remove_file(&out_file);
        None
    }
}

fn cleanup_old_subdirs(root: &Path, keep: &Path) {
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p != keep && p.is_dir() {
            let _ = fs::remove_dir_all(p);
        }
    }
}

fn cleanup_old_preview_files(dir: &Path, keep: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut files: Vec<(PathBuf, SystemTime)> = entries
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            if p == keep || !p.is_file() {
                return None;
            }
            let modified = e.metadata().ok()?.modified().ok()?;
            Some((p, modified))
        })
        .collect();
    // Keep the most recent 5 frames besides `keep` so double-buffered Image layers never race deletion.
    files.sort_by(|a, b| b.1.cmp(&a.1));
    for (old, _) in files.into_iter().skip(5) {
        let _ = fs::remove_file(old);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_packet_keyframes_with_dts_fallback_and_sorting() {
        let sample = "\
0.000000,0.000000,K__\n\
0.040000,0.040000,___\n\
2.500000,2.460000,K_\n\
N/A,1.250000,K__\n\
2.500400,2.500400,K__\n\
-0.040000,0.000000,K__\n";
        let keys = parse_keyframe_packets(sample);
        assert_eq!(keys, vec![0.0, 1.25, 2.5]);
    }

    #[test]
    fn parses_frame_fallback_keyframes() {
        let sample = "0.000000\nN/A\n2.002000\n4.004000\n";
        assert_eq!(parse_keyframe_frames(sample), vec![0.0, 2.002, 4.004]);
    }

    #[test]
    fn formats_ss_time_accurately() {
        assert_eq!(format_ss_time(0.0), "00:00:00.000");
        assert_eq!(format_ss_time(3661.25), "01:01:01.250");
        assert_eq!(format_ss_time(-5.0), "00:00:00.000");
    }

    #[test]
    fn builds_fast_cpu_extract_args_with_scale_first_hdr() {
        let vf = build_scaled_vf(Some("smpte2084"), 960);
        assert!(vf.starts_with("scale='min(960,iw)':-2,zscale="));
        let args = build_frame_extract_args("a.mp4", 12.5, &vf, "6", "out.jpg");
        assert!(!args.contains(&"-hwaccel".to_owned()));
        assert!(args.contains(&"-strict".to_owned()));
        assert!(args.contains(&"unofficial".to_owned()));
    }
}
