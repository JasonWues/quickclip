import { t } from "nsh/i18n";
import {
  formatTimecode,
  parseTimecode,
  pathToFileUrl,
  splitPath,
} from "./timecode";
import type {
  AudioMode,
  BuiltCommand,
  ClipSegment,
  ExportSettings,
  OutputResolutionPreset,
  ToolPaths,
  VideoInfo,
} from "./types";

const VIDEO_EXTENSIONS = new Set([
  "mp4",
  "mkv",
  "mov",
  "avi",
  "webm",
  "ts",
  "m2ts",
  "flv",
  "m4v",
  "wmv",
  "mpg",
  "mpeg",
  "3gp",
]);

/** Returns true if the filename looks like a supported video file. */
export function isSupportedVideoPath(filePath: string): boolean {
  const { ext } = splitPath(filePath);
  return VIDEO_EXTENSIONS.has(ext);
}

/** Splits an extra-arguments string into argv tokens respecting single/double quotes. */
export function splitCliArgs(input: string): string[] {
  const args: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        args.push(current);
        current = "";
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) {
    args.push(current);
  }
  return args;
}

/** Escapes an argv array for readable copy-paste command display. */
export function formatCommandForDisplay(command: string, args: readonly string[]): string {
  const quote = (token: string) =>
    /[\s"&|<>^()]/.test(token) ? `"${token.replace(/"/g, '\\"')}"` : token;
  return [quote(command), ...args.map(quote)].join(" ");
}

/** Sanitizes a filename stem to remove characters invalid on Windows/macOS/Linux. */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : "clip";
}

/** Resolves the effective output extension from container setting and source file. */
export function resolveOutputExtension(
  sourcePath: string,
  settings: ExportSettings,
): string {
  if (settings.container !== "source") {
    return settings.container;
  }
  const { ext } = splitPath(sourcePath);
  if (settings.mode === "nvencc" && !["mp4", "mkv", "mov", "ts"].includes(ext)) {
    return "mp4";
  }
  return ext || "mp4";
}

/** Builds the output file path for a single clip using the user's template and directory. */
export function buildClipOutputPath(
  sourcePath: string,
  clip: ClipSegment,
  index: number,
  settings: ExportSettings,
): string {
  const { dir, stem, sep } = splitPath(sourcePath);
  const outDir = settings.outputDir.trim() || dir;
  const ext = resolveOutputExtension(sourcePath, settings);
  const idxStr = String(index + 1).padStart(2, "0");
  const startTag = formatTimecode(clip.start).replace(/[:.]/g, "-");
  const endTag = formatTimecode(clip.end).replace(/[:.]/g, "-");

  const template = settings.nameTemplate.trim() || "{name}_clip_{index}";
  const rendered = template
    .replace(/\{name\}/g, stem)
    .replace(/\{index\}/g, idxStr)
    .replace(/\{clip\}/g, clip.name)
    .replace(/\{start\}/g, startTag)
    .replace(/\{end\}/g, endTag);

  const safeBase = sanitizeFileName(rendered);
  const cleanDir = outDir.replace(/[\\/]+$/, "");
  return cleanDir ? `${cleanDir}${sep}${safeBase}.${ext}` : `${safeBase}.${ext}`;
}

/** Builds the output file path for a merged multi-clip export. */
export function buildMergedOutputPath(
  sourcePath: string,
  settings: ExportSettings,
): string {
  const { dir, stem, sep } = splitPath(sourcePath);
  const outDir = settings.outputDir.trim() || dir;
  const ext = resolveOutputExtension(sourcePath, settings);
  const cleanDir = outDir.replace(/[\\/]+$/, "");
  const base = sanitizeFileName(`${stem}_merged`);
  return cleanDir ? `${cleanDir}${sep}${base}.${ext}` : `${base}.${ext}`;
}

/** Appends a numeric suffix (`_1`, `_2`, ...) before the file extension for conflict renaming. */
export function buildNumberedPath(filePath: string, suffixIndex: number): string {
  const { dir, stem, ext, sep } = splitPath(filePath);
  const cleanDir = dir.replace(/[\\/]+$/, "");
  const suffix = `_${Math.max(1, Math.round(suffixIndex))}`;
  const fileName = ext ? `${stem}${suffix}.${ext}` : `${stem}${suffix}`;
  return cleanDir ? `${cleanDir}${sep}${fileName}` : fileName;
}

/** Resolves a non-colliding output file path by appending `_1`, `_2`, ... when needed. */
export async function resolveUniqueOutputPath(
  basePath: string,
  pathExists: (candidate: string) => Promise<boolean>,
  reserved?: Set<string>,
): Promise<string> {
  const normalizeKey = (p: string) => p.replace(/\\/g, "/").toLowerCase();
  const isTaken = async (candidate: string) => {
    if (reserved?.has(normalizeKey(candidate))) return true;
    return await pathExists(candidate);
  };

  if (!(await isTaken(basePath))) {
    reserved?.add(normalizeKey(basePath));
    return basePath;
  }

  for (let i = 1; i <= 999; i++) {
    const candidate = buildNumberedPath(basePath, i);
    if (!(await isTaken(candidate))) {
      reserved?.add(normalizeKey(candidate));
      return candidate;
    }
  }

  const fallback = buildNumberedPath(basePath, Date.now());
  reserved?.add(normalizeKey(fallback));
  return fallback;
}

export interface TargetBitratePlan {
  /** Combined target media bitrate in kbps after mux overhead reserve. */
  totalBitrateKbps: number;
  /** Target average video bitrate in kbps. */
  videoBitrateKbps: number;
  /** Peak VBR video bitrate cap in kbps. */
  maxrateKbps: number;
  /** VBV buffer size in kbps. */
  bufsizeKbps: number;
  /** Planned audio bitrate in kbps (0 when audio is stripped). */
  audioBitrateKbps: number;
  /** True when the target size is very tight for the clip duration (video < 150 kbps). */
  tooTight: boolean;
}

/** Computes video & audio bitrates to fit a clip of `durationSec` within `targetSizeMb`. */
export function calculateTargetBitrate(options: {
  targetSizeMb: number;
  durationSec: number;
  audioMode: AudioMode;
  sourceAudioBitrateKbps?: number;
}): TargetBitratePlan | null {
  const mb = Number(options.targetSizeMb);
  const dur = Number(options.durationSec);
  if (!Number.isFinite(mb) || mb <= 0 || !Number.isFinite(dur) || dur <= 0) {
    return null;
  }

  const clampedMb = Math.max(0.5, Math.min(50_000, mb));
  const safeDur = Math.max(0.1, dur);
  // Reserve ~4% for container muxing overhead (MP4/MKV headers, index tables, keyframe overshoot).
  const totalKbps = (clampedMb * 8192 * 0.96) / safeDur;

  let audioBitrateKbps = 0;
  if (options.audioMode === "aac") {
    if (totalKbps < 280) audioBitrateKbps = 64;
    else if (totalKbps < 520) audioBitrateKbps = 96;
    else if (totalKbps < 1000) audioBitrateKbps = 128;
    else audioBitrateKbps = 192;
  } else if (options.audioMode === "copy") {
    const srcAudio = Number(options.sourceAudioBitrateKbps ?? 0);
    audioBitrateKbps =
      Number.isFinite(srcAudio) && srcAudio > 0 ? Math.round(srcAudio) : 192;
  }

  const rawVideoKbps = totalKbps - audioBitrateKbps;
  const tooTight = rawVideoKbps < 150;
  const videoBitrateKbps = Math.max(100, Math.floor(rawVideoKbps));
  const maxrateKbps = Math.max(
    videoBitrateKbps + 50,
    Math.round(videoBitrateKbps * 1.25),
  );
  const bufsizeKbps = Math.max(videoBitrateKbps * 2, maxrateKbps * 2);

  return {
    totalBitrateKbps: Math.max(100, Math.round(totalKbps)),
    videoBitrateKbps,
    maxrateKbps,
    bufsizeKbps,
    audioBitrateKbps,
    tooTight,
  };
}

/** Resolves the effective HDR input transfer (`smpte2084` or `arib-std-b67`). */
export function resolveHdrInputTransfer(
  setting: ExportSettings["hdrInputTransfer"],
  detectedTransfer?: string | null,
): "smpte2084" | "arib-std-b67" {
  if (setting === "hlg") return "arib-std-b67";
  if (setting === "pq") return "smpte2084";
  if (detectedTransfer?.toLowerCase() === "arib-std-b67") {
    return "arib-std-b67";
  }
  return "smpte2084";
}

/** Builds the FFmpeg `-vf` filtergraph for HDR (PQ / HLG BT.2020) → SDR (BT.709 8-bit) tone-mapping. */
export function buildFfmpegHdrToSdrFilter(
  settings: ExportSettings,
  detectedTransfer?: string | null,
): string {
  const tin = resolveHdrInputTransfer(settings.hdrInputTransfer, detectedTransfer);
  const peakNits = Math.max(100, Math.min(10000, Math.round(settings.hdrPeakNits || 1000)));
  const desat = Math.max(0, Math.min(2, Number(settings.hdrDesat ?? 0)));

  if (settings.hdrTonemap === "bt2390") {
    return [
      `libplacebo=tonemapping=bt.2390:colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv`,
      `format=yuv420p`,
    ].join(",");
  }

  const peakMultiple = Math.max(1, Math.round((peakNits / 100) * 10) / 10);
  return [
    `zscale=tin=${tin}:pin=bt2020:min=bt2020nc:rin=tv:t=linear:npl=100:p=bt709:m=gbr`,
    `format=gbrpf32le`,
    `tonemap=tonemap=${settings.hdrTonemap}:desat=${desat}:peak=${peakMultiple}`,
    `zscale=t=bt709:m=bt709:p=bt709:r=tv`,
    `format=yuv420p`,
  ].join(",");
}

export interface ResolvedResolution {
  /** FFmpeg scale filter segment, e.g. `scale=-2:1080:flags=lanczos`. */
  ffmpegScaleFilter: string;
  /** NVEncC `--output-res` value, e.g. `-2x1080` or `1920x1080`. */
  nvencOutputRes: string;
  /** Human-readable target dimensions summary for UI badges. */
  displayLabel: string;
}

const PRESET_SHORT_SIDE: Record<
  Exclude<OutputResolutionPreset, "source" | "custom">,
  number
> = {
  "2160p": 2160,
  "1440p": 1440,
  "1080p": 1080,
  "720p": 720,
  "480p": 480,
};

function toEvenDimension(value: number): number {
  const clamped = Math.max(16, Math.min(7680, Math.round(value)));
  return Math.max(2, Math.round(clamped / 2) * 2);
}

/** Resolves FFmpeg & NVEncC scaling arguments while preserving aspect ratio (including vertical videos). */
export function resolveOutputResolution(
  settings: Pick<
    ExportSettings,
    "resolutionPreset" | "customWidth" | "customHeight"
  >,
  sourceSize?: { width: number; height: number } | null,
): ResolvedResolution | null {
  if (settings.resolutionPreset === "source") return null;

  const hasSource =
    !!sourceSize && sourceSize.width > 0 && sourceSize.height > 0;
  const isPortrait = hasSource && sourceSize!.height > sourceSize!.width;

  if (settings.resolutionPreset === "custom") {
    const rawW = Number(settings.customWidth || 0);
    const rawH = Number(settings.customHeight || 0);
    const w = rawW > 0 ? toEvenDimension(rawW) : 0;
    const h = rawH > 0 ? toEvenDimension(rawH) : 0;
    if (w === 0 && h === 0) return null;

    if (w > 0 && h > 0) {
      return {
        ffmpegScaleFilter: `scale=${w}:${h}:flags=lanczos`,
        nvencOutputRes: `${w}x${h}`,
        displayLabel: `${w}×${h}`,
      };
    }
    if (w > 0) {
      const estH = hasSource
        ? toEvenDimension((w * sourceSize!.height) / sourceSize!.width)
        : null;
      return {
        ffmpegScaleFilter: `scale=${w}:-2:flags=lanczos`,
        nvencOutputRes: `${w}x-2`,
        displayLabel: estH ? `${w}×${estH}` : t("engine.widthAutoLabel", { width: w }),
      };
    }
    const estW = hasSource
      ? toEvenDimension((h * sourceSize!.width) / sourceSize!.height)
      : null;
    return {
      ffmpegScaleFilter: `scale=-2:${h}:flags=lanczos`,
      nvencOutputRes: `-2x${h}`,
      displayLabel: estW ? `${estW}×${h}` : t("engine.heightAutoLabel", { height: h }),
    };
  }

  const targetShort = PRESET_SHORT_SIDE[settings.resolutionPreset];
  if (isPortrait) {
    const estH = toEvenDimension(
      (targetShort * sourceSize!.height) / sourceSize!.width,
    );
    return {
      ffmpegScaleFilter: `scale=${targetShort}:-2:flags=lanczos`,
      nvencOutputRes: `${targetShort}x-2`,
      displayLabel: `${targetShort}×${estH}`,
    };
  }

  const estW = hasSource
    ? toEvenDimension((targetShort * sourceSize!.width) / sourceSize!.height)
    : Math.round((targetShort * 16) / 9 / 2) * 2;
  return {
    ffmpegScaleFilter: `scale=-2:${targetShort}:flags=lanczos`,
    nvencOutputRes: `-2x${targetShort}`,
    displayLabel: `${estW}×${targetShort}`,
  };
}

/** Builds the exact FFmpeg or NVEncC command for clipping one segment. */
export function buildClipCommand(
  sourcePath: string,
  clip: ClipSegment,
  outputPath: string,
  settings: ExportSettings,
  tools: ToolPaths,
  resolvedNvenccCmd = "NVEncC64",
  sourceColorTransfer?: string | null,
  sourceSize?: { width: number; height: number } | null,
  extraContext?: {
    targetBitrateDurationSec?: number;
    sourceAudioBitrateKbps?: number;
  } | null,
): BuiltCommand {
  const start = Math.max(0, clip.start);
  const end = Math.max(start + 0.05, clip.end);
  const duration = Math.max(0.05, end - start);
  const startTc = formatTimecode(start);
  const endTc = formatTimecode(end);
  const durStr = duration.toFixed(3);
  const extra = splitCliArgs(settings.extraArgs);
  const outExt = splitPath(outputPath).ext;
  const useFaststart = settings.faststart && (outExt === "mp4" || outExt === "mov");
  const resolvedRes = resolveOutputResolution(settings, sourceSize);
  const targetBitratePlan =
    settings.targetSizeEnabled &&
    settings.targetSizeMb > 0 &&
    settings.mode !== "ffmpeg_copy"
      ? calculateTargetBitrate({
          targetSizeMb: settings.targetSizeMb,
          durationSec: extraContext?.targetBitrateDurationSec ?? duration,
          audioMode: settings.audioMode,
          sourceAudioBitrateKbps: extraContext?.sourceAudioBitrateKbps,
        })
      : null;

  if (settings.mode === "nvencc") {
    const command = tools.nvenccPath.trim() || resolvedNvenccCmd;
    const args: string[] = [];
    if (settings.nvencHwDecode) {
      args.push("--avhw");
    } else {
      args.push("--avsw");
    }
    args.push("-i", sourcePath);
    args.push("--seek", startTc, "--seekto", endTc);
    args.push("--codec", settings.nvencCodec);
    args.push("--preset", settings.nvencPreset);
    if (targetBitratePlan) {
      args.push(
        "--vbr",
        String(targetBitratePlan.videoBitrateKbps),
        "--max-bitrate",
        String(targetBitratePlan.maxrateKbps),
        "--vbv-bufsize",
        String(targetBitratePlan.bufsizeKbps),
      );
    } else if (settings.nvencRateControl === "cqp") {
      args.push("--cqp", String(Math.round(settings.nvencQuality)));
    } else {
      args.push("--vbr", "0", "--vbr-quality", String(Math.round(settings.nvencQuality)));
    }
    if (resolvedRes) {
      args.push(
        "--output-res",
        resolvedRes.nvencOutputRes,
        "--vpp-resize",
        "spline36",
      );
    }
    if (settings.hdrToSdr) {
      const inTrc =
        settings.hdrInputTransfer === "auto"
          ? "auto"
          : resolveHdrInputTransfer(settings.hdrInputTransfer, sourceColorTransfer);
      const peakNits = Math.max(100, Math.min(10000, Math.round(settings.hdrPeakNits || 1000)));
      args.push(
        "--vpp-colorspace",
        `matrix=auto:bt709,colorprim=auto:bt709,transfer=${inTrc}:bt709,hdr2sdr=${settings.hdrTonemap},source_peak=${peakNits},ldr_nits=100`,
        "--colorprim",
        "bt709",
        "--transfer",
        "bt709",
        "--colormatrix",
        "bt709",
        "--output-depth",
        "8",
      );
    }
    if (settings.audioMode === "copy") {
      args.push("--audio-copy");
    } else if (settings.audioMode === "aac") {
      const audioKbps = targetBitratePlan?.audioBitrateKbps ?? 192;
      args.push("--audio-codec", "aac", "--audio-bitrate", String(audioKbps));
    }
    if (useFaststart) {
      args.push("-m", "movflags:+faststart");
    }
    args.push(...extra);
    args.push("-o", outputPath);
    return {
      command,
      args,
      displayCommand: formatCommandForDisplay(command, args),
      outputPath,
    };
  }

  const command = tools.ffmpegPath.trim() || "ffmpeg";
  const args: string[] = ["-hide_banner", "-y"];

  if (settings.mode === "ffmpeg_copy") {
    if (settings.accurateCopySeek) {
      args.push("-i", sourcePath, "-ss", startTc, "-t", durStr);
    } else {
      args.push("-ss", startTc, "-i", sourcePath, "-t", durStr);
    }
    args.push("-map", "0:v?");
    if (settings.audioMode !== "none") {
      args.push("-map", "0:a?");
    }
    args.push("-c:v", "copy");
    if (settings.audioMode === "copy") {
      args.push("-c:a", "copy");
    } else if (settings.audioMode === "aac") {
      args.push("-c:a", "aac", "-b:a", "192k");
    }
    args.push("-avoid_negative_ts", "make_zero");
  } else {
    // FFmpeg re-encode (frame-accurate):
    // `-ss startTc` before `-i` fast-seeks to the preceding keyframe; `-ss 0` after `-i` discards
    // negative-PTS pre-roll packets (especially `-c:a copy` audio) so video & audio both start at 0s
    // without a blank/black intro gap in MP4/MKV.
    args.push("-ss", startTc, "-i", sourcePath, "-ss", "0", "-t", durStr);
    args.push("-map", "0:v:0");
    if (settings.audioMode !== "none") {
      args.push("-map", "0:a:0?");
    }
    const vfParts: string[] = [];
    if (resolvedRes) {
      // Scale before HDR tonemap so downscaling 4K HDR cuts CPU tonemap work dramatically.
      vfParts.push(resolvedRes.ffmpegScaleFilter);
    }
    if (settings.hdrToSdr) {
      vfParts.push(buildFfmpegHdrToSdrFilter(settings, sourceColorTransfer));
    }
    if (vfParts.length > 0) {
      args.push("-vf", vfParts.join(","));
    }
    if (settings.hdrToSdr) {
      args.push(
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-colorspace",
        "bt709",
        "-color_range",
        "tv",
      );
    }
    args.push("-c:v", settings.ffmpegCodec);
    const isNvenc = settings.ffmpegCodec.endsWith("_nvenc");
    // NVIDIA H.264 NVENC only supports 8-bit output; explicitly output yuv420p so 10-bit HDR/AV1 sources don't fail.
    if (settings.ffmpegCodec === "h264_nvenc" && !settings.hdrToSdr) {
      args.push("-pix_fmt", "yuv420p");
    }
    args.push("-preset", settings.ffmpegPreset);
    if (targetBitratePlan) {
      if (isNvenc) {
        args.push(
          "-rc",
          "vbr",
          "-b:v",
          `${targetBitratePlan.videoBitrateKbps}k`,
          "-maxrate",
          `${targetBitratePlan.maxrateKbps}k`,
          "-bufsize",
          `${targetBitratePlan.bufsizeKbps}k`,
        );
      } else {
        args.push(
          "-b:v",
          `${targetBitratePlan.videoBitrateKbps}k`,
          "-maxrate",
          `${targetBitratePlan.maxrateKbps}k`,
          "-bufsize",
          `${targetBitratePlan.bufsizeKbps}k`,
        );
      }
    } else if (isNvenc) {
      args.push("-rc", "vbr", "-cq", String(Math.round(settings.ffmpegQuality)), "-b:v", "0");
    } else {
      args.push("-crf", String(Math.round(settings.ffmpegQuality)));
    }
    if (settings.audioMode === "copy") {
      args.push("-c:a", "copy");
    } else if (settings.audioMode === "aac") {
      const audioKbps = targetBitratePlan?.audioBitrateKbps ?? 192;
      args.push("-c:a", "aac", "-b:a", `${audioKbps}k`);
    }
  }

  if (useFaststart) {
    args.push("-movflags", "+faststart");
  }
  args.push(...extra);
  args.push("-progress", "pipe:1", "-nostats", outputPath);

  return {
    command,
    args,
    displayCommand: formatCommandForDisplay(command, args),
    outputPath,
  };
}

/** Builds an FFmpeg concat demuxer command to merge already-clipped parts losslessly. */
export function buildConcatCommand(
  listFilePath: string,
  outputPath: string,
  tools: ToolPaths,
  faststart: boolean,
): BuiltCommand {
  const command = tools.ffmpegPath.trim() || "ffmpeg";
  const outExt = splitPath(outputPath).ext;
  const args = [
    "-hide_banner",
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listFilePath,
    "-c",
    "copy",
  ];
  if (faststart && (outExt === "mp4" || outExt === "mov")) {
    args.push("-movflags", "+faststart");
  }
  args.push("-progress", "pipe:1", "-nostats", outputPath);
  return {
    command,
    args,
    displayCommand: formatCommandForDisplay(command, args),
    outputPath,
  };
}

/** Formats an FFmpeg concat demuxer list file from absolute file paths. */
export function formatConcatList(filePaths: readonly string[]): string {
  return filePaths
    .map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`)
    .join("\n");
}

export interface ParsedProgress {
  percent?: number;
  speed?: string;
  fps?: string;
  eta?: string;
}

/** Parses one key=value line from `ffmpeg -progress pipe:1`. */
export function parseFfmpegProgressLine(
  line: string,
  clipDurationSec: number,
): ParsedProgress | null {
  const eq = line.indexOf("=");
  if (eq <= 0) return null;
  const key = line.slice(0, eq).trim();
  const val = line.slice(eq + 1).trim();

  if (key === "out_time_us" || key === "out_time_ms") {
    const us = Number(val);
    if (Number.isFinite(us) && us >= 0 && clipDurationSec > 0) {
      const sec = us / 1_000_000;
      const percent = Math.min(99.5, Math.max(0, (sec / clipDurationSec) * 100));
      return { percent };
    }
  } else if (key === "out_time" && val && val !== "N/A" && clipDurationSec > 0) {
    const sec = parseTimecode(val);
    if (sec !== null && sec >= 0) {
      const percent = Math.min(99.5, Math.max(0, (sec / clipDurationSec) * 100));
      return { percent };
    }
  } else if (key === "speed" && val && val !== "N/A") {
    return { speed: val };
  } else if (key === "fps" && val && val !== "0.00" && val !== "0") {
    return { fps: `${val} fps` };
  } else if (key === "progress" && val === "end") {
    return { percent: 100 };
  }
  return null;
}

/**
 * Parses one status line from NVEncC64, e.g.:
 * `[42.5%] 1020 frames: 380.2 fps, 9500 kb/s, remain 0:00:04`
 * or frame-only lines when total frames are unknown:
 * `1020 frames: 380.2 fps, 9500 kb/s`
 */
export function parseNvencProgressLine(
  line: string,
  clipDurationSec = 0,
  sourceFps = 0,
): ParsedProgress | null {
  const pctMatch = line.match(/\[\s*(\d+(?:\.\d+)?)%\s*\]/);
  const framesMatch = line.match(/(\d+)\s+frames:/i);
  if (!pctMatch && !framesMatch) return null;

  let percent: number | undefined;
  if (pctMatch) {
    percent = Math.min(100, Math.max(0, Number(pctMatch[1])));
  } else if (framesMatch && clipDurationSec > 0 && sourceFps > 0) {
    const frames = Number(framesMatch[1]);
    if (Number.isFinite(frames) && frames >= 0) {
      percent = Math.min(99.5, Math.max(0, (frames / (clipDurationSec * sourceFps)) * 100));
    }
  }

  const fpsMatch = line.match(/(\d+(?:\.\d+)?)\s*fps/i);
  const remainMatch = line.match(/remain\s+([\d:]+)/i);
  return {
    percent,
    fps: fpsMatch ? `${fpsMatch[1]} fps` : undefined,
    eta: remainMatch ? remainMatch[1] : undefined,
  };
}

/** Parses `ffprobe -print_format json -show_format -show_streams` output into `VideoInfo`. */
export function parseFfprobeJson(rawJson: string, filePath: string): VideoInfo {
  const parsed = JSON.parse(rawJson) as {
    format?: {
      duration?: string;
      size?: string;
      bit_rate?: string;
      format_name?: string;
    };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      r_frame_rate?: string;
      duration?: string;
      bit_rate?: string;
      color_transfer?: string;
      color_primaries?: string;
      color_space?: string;
      pix_fmt?: string;
    }>;
  };

  const streams = parsed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === "video");
  const audioStream = streams.find((s) => s.codec_type === "audio");

  const duration =
    parsePositiveFloat(parsed.format?.duration) ??
    parsePositiveFloat(videoStream?.duration) ??
    0;

  const fps =
    parseFrameRate(videoStream?.avg_frame_rate) ??
    parseFrameRate(videoStream?.r_frame_rate) ??
    30;

  const bitrateBps = parsePositiveFloat(parsed.format?.bit_rate) ?? 0;
  const audioBitrateBps = parsePositiveFloat(audioStream?.bit_rate) ?? 0;
  const fileSizeBytes = parsePositiveFloat(parsed.format?.size) ?? 0;
  const { base } = splitPath(filePath);

  const colorTransfer = videoStream?.color_transfer?.toLowerCase() ?? null;
  const colorPrimaries = videoStream?.color_primaries?.toLowerCase() ?? null;
  const colorSpace = videoStream?.color_space?.toLowerCase() ?? null;
  const pixFmt = videoStream?.pix_fmt?.toLowerCase() ?? null;

  const isPq = colorTransfer === "smpte2084";
  const isHlg = colorTransfer === "arib-std-b67";
  const isBt2020TenBit =
    (colorPrimaries === "bt2020" || colorSpace?.startsWith("bt2020") === true) &&
    (pixFmt?.includes("10") === true || pixFmt?.includes("12") === true);
  const isHdr = isPq || isHlg || isBt2020TenBit;
  const hdrFormat = isPq ? "HDR10" : isHlg ? "HLG" : isBt2020TenBit ? "HDR" : null;

  return {
    path: filePath,
    fileName: base,
    fileUrl: pathToFileUrl(filePath),
    duration,
    width: videoStream?.width ?? 0,
    height: videoStream?.height ?? 0,
    fps,
    videoCodec: (videoStream?.codec_name ?? "unknown").toUpperCase(),
    audioCodec: audioStream?.codec_name ? audioStream.codec_name.toUpperCase() : null,
    audioBitrateKbps: Math.round(audioBitrateBps / 1000),
    bitrateKbps: Math.round(bitrateBps / 1000),
    fileSizeBytes,
    formatName: parsed.format?.format_name?.split(",")[0]?.toUpperCase() ?? "VIDEO",
    colorTransfer,
    colorPrimaries,
    colorSpace,
    pixFmt,
    isHdr,
    hdrFormat,
  };
}

function parsePositiveFloat(v?: string): number | null {
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseFrameRate(raw?: string): number | null {
  if (!raw || raw === "0/0") return null;
  const slash = raw.indexOf("/");
  if (slash > 0) {
    const num = Number(raw.slice(0, slash));
    const den = Number(raw.slice(slash + 1));
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0 && num > 0) {
      const rate = num / den;
      return rate > 0 && rate <= 480 ? Math.round(rate * 100) / 100 : null;
    }
    return null;
  }
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n <= 480 ? n : null;
}
