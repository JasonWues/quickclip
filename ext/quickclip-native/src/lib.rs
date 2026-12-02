//! Native Rust engine for QuickClip (`quickclip-native`):
//! - Unrestricted process execution (`std::process::Command` + `CREATE_NO_WINDOW` on Windows)
//! - Streaming export jobs with graceful FFmpeg `q\n` cancellation
//! - Native OS file/folder pickers (`rfd`) & Explorer/Finder reveal
//! - Concurrent timeline filmstrip thumbnail extraction
//! - Fast packet-level keyframe timestamp probing via `ffprobe`

mod dialogs;
mod job;
mod media;
mod process_util;

use std::fs;
use std::path::Path;
use std::sync::{Arc, mpsc};
use std::time::Duration;

use nsh_core::prelude::*;

/// Exports QuickClip's native Rust modules and classes to TSX.
#[native_module("quickclip-native")]
fn native(registry: &mut Registry) {
    registry
        .module::<NativeDialogs>()
        .module::<NativeEngine>()
        .class::<NativeJob>();
}

/// Output captured from a one-shot native command execution.
#[derive(Debug, Clone, JsObject)]
pub struct ExecOutput {
    /// Exit status code (`-1` when killed or timed out).
    pub code: i32,
    /// Captured UTF-8 stdout text.
    pub stdout: String,
    /// Captured UTF-8 stderr text.
    pub stderr: String,
    /// Whether the command exceeded its timeout and was terminated.
    pub timed_out: bool,
}

/// A single extracted thumbnail frame for the timeline filmstrip.
#[derive(Debug, Clone, JsObject)]
pub struct FilmstripFrame {
    /// Timestamp in seconds where this thumbnail was sampled.
    pub time: f64,
    /// Local `file:///` URL pointing to the generated JPEG thumbnail.
    pub url: String,
}

/// Final completion result of a streaming [`NativeJob`].
#[derive(Debug, Clone, JsObject)]
pub struct JobExit {
    /// Whether the process exited with status code 0 without cancellation.
    pub ok: bool,
    /// Whether the process was cancelled by the user.
    pub cancelled: bool,
    /// Process exit code when available.
    pub code: Option<i32>,
    /// Error summary when the process failed to start or exited non-zero.
    pub error: Option<String>,
}

/// Native OS file/folder pickers and Explorer/Finder reveal utilities.
#[module]
pub struct NativeDialogs;

#[module]
impl NativeDialogs {
    /// Opens a native OS file picker to select a local video file.
    pub async fn pick_video_file() -> Option<String> {
        blocking(dialogs::pick_video_file_blocking)
            .await
            .ok()
            .flatten()
    }

    /// Opens a native OS folder picker to select an export output directory.
    pub async fn pick_output_folder(initial_dir: Option<String>) -> Option<String> {
        blocking(move || dialogs::pick_output_folder_blocking(initial_dir))
            .await
            .ok()
            .flatten()
    }

    /// Opens a native OS file picker to select an executable binary (`ffmpeg`, `ffprobe`, `NVEncC64`).
    pub async fn pick_executable_file(title: String) -> Option<String> {
        blocking(move || dialogs::pick_executable_file_blocking(&title))
            .await
            .ok()
            .flatten()
    }

    /// Reveals a file in Windows Explorer, macOS Finder, or the Linux file manager.
    pub async fn reveal_in_file_manager(file_path: String) {
        let _ = blocking(move || dialogs::reveal_in_file_manager_blocking(&file_path)).await;
    }
}

/// Unrestricted native process execution, filesystem helpers, filmstrip thumbnails, and keyframe probing.
#[module]
pub struct NativeEngine;

#[module]
impl NativeEngine {
    /// Runs an arbitrary executable (from PATH or any absolute path) without popping a console window.
    pub async fn run_command(
        command: String,
        args: Vec<String>,
        timeout_ms: Option<u32>,
    ) -> Result<ExecOutput, String> {
        blocking(move || {
            process_util::run_command_blocking(&command, &args, timeout_ms).map(|r| ExecOutput {
                code: r.code,
                stdout: r.stdout,
                stderr: r.stderr,
                timed_out: r.timed_out,
            })
        })
        .await
        .map_err(|e| format!("后台进程执行异常: {e}"))?
    }

    /// Queries video keyframe timestamps (in seconds) using fast packet-level `ffprobe`.
    pub async fn extract_keyframes(
        video_path: String,
        ffprobe_cmd: String,
    ) -> Result<Vec<f64>, String> {
        blocking(move || media::extract_keyframes_blocking(&video_path, &ffprobe_cmd))
            .await
            .map_err(|e| format!("关键帧探测任务异常: {e}"))?
    }

    /// Concurrently extracts evenly spaced timeline filmstrip JPEG thumbnails (tone-mapping HDR when needed).
    pub async fn extract_filmstrip(
        video_path: String,
        ffmpeg_cmd: String,
        duration: f64,
        count: u32,
        out_dir: String,
        hdr_transfer: Option<String>,
    ) -> Result<Vec<FilmstripFrame>, String> {
        blocking(move || {
            media::extract_filmstrip_blocking(
                &video_path,
                &ffmpeg_cmd,
                duration,
                count,
                hdr_transfer.as_deref(),
                &out_dir,
            )
            .map(|items| {
                items
                    .into_iter()
                    .map(|f| FilmstripFrame {
                        time: f.time,
                        url: f.url,
                    })
                    .collect()
            })
        })
        .await
        .map_err(|e| format!("缩略图提取任务异常: {e}"))?
    }

    /// Extracts a single JPEG frame at `timeSec` for paused-scrubbing preview (`fastKeyframe` skips GOP decode).
    pub async fn extract_preview_frame(
        video_path: String,
        ffmpeg_cmd: String,
        time_sec: f64,
        out_dir: String,
        hdr_transfer: Option<String>,
        fast_keyframe: Option<bool>,
    ) -> Option<String> {
        let fast = fast_keyframe.unwrap_or(false);
        blocking(move || {
            media::extract_preview_frame_blocking(
                &video_path,
                &ffmpeg_cmd,
                time_sec,
                hdr_transfer.as_deref(),
                &out_dir,
                fast,
            )
        })
        .await
        .ok()
        .flatten()
    }

    /// Creates a directory and all missing parent directories on any local drive or share.
    pub async fn mkdir_all(dir_path: String) -> Result<(), String> {
        blocking(move || fs::create_dir_all(&dir_path).map_err(|e| format!("无法创建目录: {e}")))
            .await
            .map_err(|e| format!("创建目录任务异常: {e}"))?
    }

    /// Writes UTF-8 text to a file path on any local drive or share.
    pub async fn write_text_file(file_path: String, content: String) -> Result<(), String> {
        blocking(move || {
            if let Some(parent) = Path::new(&file_path).parent() {
                let _ = fs::create_dir_all(parent);
            }
            fs::write(&file_path, content).map_err(|e| format!("无法写入文件: {e}"))
        })
        .await
        .map_err(|e| format!("写入文件任务异常: {e}"))?
    }

    /// Removes a file if it exists (ignores missing files).
    pub async fn remove_file(file_path: String) {
        let _ = blocking(move || {
            let _ = fs::remove_file(&file_path);
        })
        .await;
    }

    /// Removes a directory and its contents if it exists.
    pub async fn remove_dir_all(dir_path: String) {
        let _ = blocking(move || {
            let _ = fs::remove_dir_all(&dir_path);
        })
        .await;
    }

    /// Returns `true` if a file or directory currently exists at `file_path`.
    pub async fn path_exists(file_path: String) -> bool {
        blocking(move || Path::new(&file_path).exists())
            .await
            .unwrap_or(false)
    }

    /// Returns the file size in bytes, or `0` if inaccessible.
    pub async fn file_size(file_path: String) -> f64 {
        blocking(move || {
            fs::metadata(&file_path)
                .map(|m| m.len() as f64)
                .unwrap_or(0.0)
        })
        .await
        .unwrap_or(0.0)
    }
}

/// A cancellable native media subprocess that streams stdout/stderr chunks to TSX.
#[class]
pub struct NativeJob {
    command: String,
    args: Vec<String>,
    control: Arc<job::JobControl>,
}

#[class]
impl NativeJob {
    /// Creates a new native media job (`gracefulQ = true` sends `q\n` to FFmpeg stdin before force-killing).
    pub fn new(command: String, args: Vec<String>, graceful_q: bool) -> Self {
        Self {
            command,
            args,
            control: Arc::new(job::JobControl::new(graceful_q)),
        }
    }

    /// Starts the process and streams stdout/stderr chunks until completion or cancellation.
    pub async fn run(
        this: Instance<Self>,
        #[args(chunk)] on_stdout: Callback<String>,
        #[args(chunk)] on_stderr: Callback<String>,
    ) -> JobExit {
        let (command, args, control) =
            this.with(|self_| (self_.command.clone(), self_.args.clone(), self_.control.clone()));
        let rx = job::spawn_job_thread(command, args, control);

        loop {
            loop {
                match rx.try_recv() {
                    Ok(job::JobEvent::Stdout(chunk)) => on_stdout.post(chunk),
                    Ok(job::JobEvent::Stderr(chunk)) => on_stderr.post(chunk),
                    Ok(job::JobEvent::Exit {
                        ok,
                        cancelled,
                        code,
                        error,
                    }) => {
                        return JobExit {
                            ok,
                            cancelled,
                            code,
                            error,
                        };
                    }
                    Err(mpsc::TryRecvError::Empty) => break,
                    Err(mpsc::TryRecvError::Disconnected) => {
                        return JobExit {
                            ok: false,
                            cancelled: false,
                            code: None,
                            error: Some("进程监控通道意外关闭".to_owned()),
                        };
                    }
                }
            }
            timer(Duration::from_millis(25)).await;
        }
    }

    /// Requests cancellation of the running process (sends `q\n` first for FFmpeg jobs).
    pub fn cancel(&self) {
        self.control.request_cancel();
    }
}
