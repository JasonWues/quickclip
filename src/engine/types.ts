export type EngineMode = "ffmpeg_copy" | "ffmpeg_encode" | "nvencc";

export type FfmpegVideoCodec =
  | "h264_nvenc"
  | "hevc_nvenc"
  | "av1_nvenc"
  | "libx264"
  | "libx265";

export type NvencCodec = "h264" | "hevc" | "av1";

export type NvencRateControl = "vbr" | "cqp";

export type AudioMode = "copy" | "aac" | "none";

export type ContainerFormat = "source" | "mp4" | "mkv" | "mov" | "ts";

export type HdrTonemapAlgorithm = "hable" | "mobius" | "reinhard" | "bt2390";

export type HdrInputTransfer = "auto" | "pq" | "hlg";

export type OutputResolutionPreset =
  | "source"
  | "2160p"
  | "1440p"
  | "1080p"
  | "720p"
  | "480p"
  | "custom";

export type FileConflictPolicy = "rename" | "overwrite" | "skip";

export type ExportLogLevel = "cmd" | "info" | "warn" | "error";

export interface ExportLogEntry {
  id: number;
  time: string;
  level: ExportLogLevel;
  text: string;
}

export interface VideoInfo {
  /** Absolute local path on disk. */
  path: string;
  /** Basename including extension. */
  fileName: string;
  /** File URL suitable for `<Video src={...} />`. */
  fileUrl: string;
  /** Total duration in seconds. */
  duration: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string | null;
  audioBitrateKbps: number;
  bitrateKbps: number;
  fileSizeBytes: number;
  formatName: string;
  /** Color transfer reported by ffprobe (e.g. `smpte2084`, `arib-std-b67`, `bt709`). */
  colorTransfer: string | null;
  /** Color primaries reported by ffprobe (e.g. `bt2020`, `bt709`). */
  colorPrimaries: string | null;
  /** Color matrix reported by ffprobe (e.g. `bt2020nc`, `bt709`). */
  colorSpace: string | null;
  /** Pixel format reported by ffprobe (e.g. `yuv420p10le`, `yuv420p`). */
  pixFmt: string | null;
  /** True when the video stream is detected as HDR (PQ / HLG / BT.2020 10-bit). */
  isHdr: boolean;
  /** Human-readable HDR label (`HDR10`, `HLG`, `HDR`), or `null` for SDR. */
  hdrFormat: string | null;
}

export interface ClipSegment {
  id: string;
  name: string;
  start: number;
  end: number;
}

export interface ExportSettings {
  mode: EngineMode;
  /** FFmpeg lossless copy: seek after -i for tighter accuracy (slower) vs fast keyframe seek before -i. */
  accurateCopySeek: boolean;
  /** FFmpeg re-encode video codec. */
  ffmpegCodec: FfmpegVideoCodec;
  /** Preset for FFmpeg encoder (`p1`–`p7` for NVENC, `ultrafast`–`slow` for x264/x265). */
  ffmpegPreset: string;
  /** Quality value (CQ for NVENC, CRF for x264/x265, lower = higher quality). */
  ffmpegQuality: number;
  /** NVEncC video codec. */
  nvencCodec: NvencCodec;
  /** NVEncC preset (`P1`–`P7`). */
  nvencPreset: string;
  /** NVEncC rate control mode. */
  nvencRateControl: NvencRateControl;
  /** NVEncC quality parameter (vbr-quality or cqp value). */
  nvencQuality: number;
  /** Use NVEncC `--avhw` hardware decode + encode pipeline. */
  nvencHwDecode: boolean;
  audioMode: AudioMode;
  container: ContainerFormat;
  /** Write MP4/MOV moov atom at front for instant web playback. */
  faststart: boolean;
  /** Convert HDR (PQ/HLG BT.2020) video to standard SDR (BT.709 8-bit) via tone-mapping. */
  hdrToSdr: boolean;
  /** Tone-mapping algorithm for HDR-to-SDR conversion. */
  hdrTonemap: HdrTonemapAlgorithm;
  /** Input HDR transfer override (`auto` uses ffprobe detection, falling back to PQ). */
  hdrInputTransfer: HdrInputTransfer;
  /** Source peak luminance in nits (200–4000, default 1000). */
  hdrPeakNits: number;
  /** Highlight desaturation strength for FFmpeg tonemap (0–2). */
  hdrDesat: number;
  /** Output resolution preset (`source` keeps original dimensions without scaling). */
  resolutionPreset: OutputResolutionPreset;
  /** Custom output width in pixels (`0` auto-calculates width preserving aspect ratio). */
  customWidth: number;
  /** Custom output height in pixels (`0` auto-calculates height preserving aspect ratio). */
  customHeight: number;
  /** Enable target file size compression (auto-computes target video bitrate from clip duration). */
  targetSizeEnabled: boolean;
  /** Target output file size in megabytes (MB) when `targetSizeEnabled` is active. */
  targetSizeMb: number;
  /** Strategy when the resolved output file path already exists on disk. */
  conflictPolicy: FileConflictPolicy;
  /** Custom output directory; empty string means same directory as source video. */
  outputDir: string;
  /** Filename template without extension, e.g. `{name}_clip_{index}`. */
  nameTemplate: string;
  /** Optional extra CLI arguments appended before output file. */
  extraArgs: string;
}

export interface ToolPaths {
  ffmpegPath: string;
  ffprobePath: string;
  nvenccPath: string;
}

export interface ToolProbeResult {
  available: boolean;
  resolvedCommand: string;
  version: string | null;
  error?: string | null;
}

export interface ToolStatus {
  checking: boolean;
  ffmpeg: ToolProbeResult;
  ffprobe: ToolProbeResult;
  nvencc: ToolProbeResult;
  /** Hardware encoders reported by ffmpeg (e.g. `h264_nvenc`, `hevc_nvenc`, `av1_nvenc`). */
  ffmpegNvencEncoders: string[];
}

export interface BuiltCommand {
  command: string;
  args: string[];
  displayCommand: string;
  outputPath: string;
}

export interface ExportProgress {
  running: boolean;
  phase: "idle" | "clipping" | "merging" | "done" | "cancelled" | "error";
  currentIndex: number;
  totalCount: number;
  currentClipName: string;
  percent: number;
  speed: string;
  fps: string;
  eta: string;
  lastOutputPath: string | null;
  errorMessage: string | null;
  skippedCount: number;
  logLines: string[];
  logEntries: ExportLogEntry[];
}

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  mode: "ffmpeg_copy",
  accurateCopySeek: false,
  ffmpegCodec: "h264_nvenc",
  ffmpegPreset: "p4",
  ffmpegQuality: 21,
  nvencCodec: "h264",
  nvencPreset: "P4",
  nvencRateControl: "vbr",
  nvencQuality: 21,
  nvencHwDecode: true,
  audioMode: "copy",
  container: "source",
  faststart: true,
  hdrToSdr: false,
  hdrTonemap: "hable",
  hdrInputTransfer: "auto",
  hdrPeakNits: 1000,
  hdrDesat: 0,
  resolutionPreset: "source",
  customWidth: 1920,
  customHeight: 1080,
  targetSizeEnabled: false,
  targetSizeMb: 25,
  conflictPolicy: "rename",
  outputDir: "",
  nameTemplate: "{name}_clip_{index}",
  extraArgs: "",
};

export const DEFAULT_TOOL_PATHS: ToolPaths = {
  ffmpegPath: "",
  ffprobePath: "",
  nvenccPath: "",
};
