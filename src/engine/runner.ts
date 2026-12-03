import os from "os";
import path from "path";
import process from "process";
import { t } from "nsh/i18n";
import {
  NativeEngine,
  NativeJob,
  type FilmstripFrame,
} from "quickclip-native";
import {
  buildClipCommand,
  buildConcatCommand,
  formatConcatList,
  parseFfmpegProgressLine,
  parseFfprobeJson,
  parseNvencProgressLine,
  resolveUniqueOutputPath,
  type ParsedProgress,
} from "./commands";
import { pathToFileUrl, splitPath } from "./timecode";
import type {
  ClipSegment,
  EngineMode,
  ExportSettings,
  ToolPaths,
  ToolProbeResult,
  ToolStatus,
  VideoInfo,
} from "./types";

export type { FilmstripFrame };

function resolveTempBaseDir(): string {
  return (
    process.dataDir ??
    process.env.TEMP ??
    process.env.TMP ??
    process.env.TMPDIR ??
    os.homedir()
  );
}

async function probeBinary(
  candidates: readonly string[],
  versionArgs: readonly string[],
): Promise<ToolProbeResult> {
  let lastError: string | null = null;
  for (const cmd of candidates) {
    const trimmed = cmd.trim();
    if (!trimmed) continue;
    try {
      const res = await NativeEngine.runCommand(trimmed, [...versionArgs], 4000);
      if (res.code === 0) {
        const firstLine =
          (res.stdout || res.stderr)
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find((l) => l.length > 0) ?? null;
        return {
          available: true,
          resolvedCommand: trimmed,
          version: firstLine,
          error: null,
        };
      }
      lastError = res.timedOut
        ? t("runner.probeTimeout")
        : t("runner.exitCode", { code: res.code });
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  return {
    available: false,
    resolvedCommand: candidates[0] ?? "",
    version: null,
    error: lastError,
  };
}

/** Auto-detects ffmpeg, ffprobe, NVEncC64/NVEncC, and ffmpeg NVENC encoders via native Rust engine. */
export async function detectTools(paths: ToolPaths): Promise<ToolStatus> {
  const ffmpegCandidates = paths.ffmpegPath.trim()
    ? [paths.ffmpegPath.trim()]
    : ["ffmpeg"];
  const ffprobeCandidates = paths.ffprobePath.trim()
    ? [paths.ffprobePath.trim()]
    : ["ffprobe"];
  const nvenccCandidates = paths.nvenccPath.trim()
    ? [paths.nvenccPath.trim()]
    : ["NVEncC64", "NVEncC", "nvencc"];

  const [ffmpeg, ffprobe, nvencc] = await Promise.all([
    probeBinary(ffmpegCandidates, ["-version"]),
    probeBinary(ffprobeCandidates, ["-version"]),
    probeBinary(nvenccCandidates, ["--version"]),
  ]);

  let ffmpegNvencEncoders: string[] = [];
  if (ffmpeg.available) {
    try {
      const enc = await NativeEngine.runCommand(
        ffmpeg.resolvedCommand,
        ["-hide_banner", "-encoders"],
        5000,
      );
      if (enc.code === 0) {
        const found: string[] = [];
        for (const name of ["h264_nvenc", "hevc_nvenc", "av1_nvenc"]) {
          if (enc.stdout.includes(name)) found.push(name);
        }
        ffmpegNvencEncoders = found;
      }
    } catch {
      // Ignore encoder probe error.
    }
  }

  return {
    checking: false,
    ffmpeg,
    ffprobe,
    nvencc,
    ffmpegNvencEncoders,
  };
}

/** Probes a local video file via native ffprobe (falling back to native file metadata if ffprobe is missing). */
export async function probeVideo(
  filePath: string,
  tools: ToolPaths,
  resolvedFfprobe = "ffprobe",
): Promise<VideoInfo> {
  const cmd = tools.ffprobePath.trim() || resolvedFfprobe;
  try {
    const res = await NativeEngine.runCommand(
      cmd,
      [
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      10000,
    );
    if (res.code === 0 && res.stdout.trim()) {
      return parseFfprobeJson(res.stdout, filePath);
    }
  } catch {
    // Fall back to stat + Video onLoad metadata.
  }

  let fileSizeBytes = 0;
  try {
    fileSizeBytes = await NativeEngine.fileSize(filePath);
  } catch {
    // Ignore metadata errors.
  }
  const { base, ext } = splitPath(filePath);
  return {
    path: filePath,
    fileName: base,
    fileUrl: pathToFileUrl(filePath),
    duration: 0,
    width: 0,
    height: 0,
    fps: 30,
    videoCodec: ext.toUpperCase(),
    audioCodec: null,
    audioBitrateKbps: 0,
    bitrateKbps: 0,
    fileSizeBytes,
    formatName: ext.toUpperCase(),
    colorTransfer: null,
    colorPrimaries: null,
    colorSpace: null,
    pixFmt: null,
    isHdr: false,
    hdrFormat: null,
  };
}

/** Extracts a single JPEG preview frame at `timeSec` via native Rust + ffmpeg (`fastKeyframe` skips GOP decode). */
export async function extractPreviewFrame(
  filePath: string,
  timeSec: number,
  tools: ToolPaths,
  resolvedFfmpeg = "ffmpeg",
  hdrTransfer?: string | null,
  fastKeyframe = false,
): Promise<string | null> {
  const previewDir = path.join(resolveTempBaseDir(), "quickclip-preview");
  const cmd = tools.ffmpegPath.trim() || resolvedFfmpeg;
  try {
    return await NativeEngine.extractPreviewFrame(
      filePath,
      cmd,
      Math.max(0, timeSec),
      previewDir,
      hdrTransfer ?? null,
      fastKeyframe,
    );
  } catch {
    return null;
  }
}

/** Concurrently extracts evenly spaced JPEG thumbnails for the timeline filmstrip via Rust threads. */
export async function loadFilmstrip(
  filePath: string,
  duration: number,
  tools: ToolPaths,
  resolvedFfmpeg = "ffmpeg",
  hdrTransfer?: string | null,
  count = 14,
): Promise<FilmstripFrame[]> {
  if (!Number.isFinite(duration) || duration <= 0.05) return [];
  const filmstripDir = path.join(resolveTempBaseDir(), "quickclip-filmstrip");
  const cmd = tools.ffmpegPath.trim() || resolvedFfmpeg;
  try {
    return await NativeEngine.extractFilmstrip(
      filePath,
      cmd,
      duration,
      count,
      filmstripDir,
      hdrTransfer ?? null,
    );
  } catch {
    return [];
  }
}

/** Queries keyframe timestamps (seconds) via fast packet-level native ffprobe. */
export async function loadKeyframes(
  filePath: string,
  tools: ToolPaths,
  resolvedFfprobe = "ffprobe",
): Promise<number[]> {
  const cmd = tools.ffprobePath.trim() || resolvedFfprobe;
  try {
    return await NativeEngine.extractKeyframes(filePath, cmd);
  } catch {
    return [];
  }
}

export interface RunningJobHandle {
  promise: Promise<{ ok: boolean; cancelled: boolean; error?: string }>;
  cancel: () => void;
}

export interface ExportPipelineResult {
  ok: boolean;
  cancelled: boolean;
  error?: string;
  lastOutputPath?: string | null;
  exportedCount: number;
  skippedCount: number;
}

export interface ExportPipelineHandle {
  promise: Promise<ExportPipelineResult>;
  cancel: () => void;
}

/** Spawns a single ffmpeg / NVEncC process via Rust `NativeJob` with graceful cancellation and live progress. */
export function spawnMediaProcess(options: {
  command: string;
  args: string[];
  mode: EngineMode;
  durationSec: number;
  sourceFps?: number;
  onProgress: (update: ParsedProgress) => void;
  onLogLine: (line: string) => void;
}): RunningJobHandle {
  let cancelled = false;
  let stdoutBuf = "";
  let stderrBuf = "";
  const errorTail: string[] = [];

  const flushLines = (chunk: string, isStdout: boolean) => {
    const combined = (isStdout ? stdoutBuf : stderrBuf) + chunk;
    const parts = combined.split(/[\r\n]+/);
    const remainder = parts.pop() ?? "";
    if (isStdout) stdoutBuf = remainder;
    else stderrBuf = remainder;

    for (const raw of parts) {
      const line = raw.trim();
      if (!line) continue;
      if (options.mode === "nvencc") {
        const parsed = parseNvencProgressLine(
          line,
          options.durationSec,
          options.sourceFps ?? 0,
        );
        if (parsed) {
          options.onProgress(parsed);
        } else {
          errorTail.push(line);
          if (errorTail.length > 20) errorTail.shift();
          options.onLogLine(line);
        }
      } else if (isStdout) {
        const parsed = parseFfmpegProgressLine(line, options.durationSec);
        if (parsed) options.onProgress(parsed);
      } else {
        errorTail.push(line);
        if (errorTail.length > 20) errorTail.shift();
        options.onLogLine(line);
      }
    }

    // NVEncC often emits progress lines starting with `\r` without a trailing newline; parse
    // complete status updates from the buffered tail immediately instead of waiting for the next tick.
    if (options.mode === "nvencc" && remainder.trim()) {
      const trimmedTail = remainder.trim();
      if (/(?:kb\/s|remain\s+[\d:]+)/i.test(trimmedTail)) {
        const parsed = parseNvencProgressLine(
          trimmedTail,
          options.durationSec,
          options.sourceFps ?? 0,
        );
        if (parsed) {
          options.onProgress(parsed);
          if (isStdout) stdoutBuf = "";
          else stderrBuf = "";
        }
      }
    }
  };

  // Send graceful `q\n` on cancel for FFmpeg jobs so container headers finalize cleanly.
  const gracefulQ = options.mode !== "nvencc";
  const job = new NativeJob(options.command, options.args, gracefulQ);

  const promise = job
    .run(
      (chunk) => flushLines(chunk, true),
      (chunk) => flushLines(chunk, false),
    )
    .then((res) => {
      if (stdoutBuf.trim()) flushLines("\n", true);
      if (stderrBuf.trim()) flushLines("\n", false);
      if (cancelled || res.cancelled) {
        return { ok: false, cancelled: true };
      }
      if (res.ok) {
        options.onProgress({ percent: 100 });
        return { ok: true, cancelled: false };
      }
      const detail =
        errorTail.slice(-3).join(" | ") ||
        res.error ||
        t("runner.processExitCode", { code: res.code ?? t("runner.unknownCode") });
      return { ok: false, cancelled: false, error: detail };
    })
    .catch((err) => ({
      ok: false,
      cancelled,
      error: err instanceof Error ? err.message : String(err),
    }))
    .finally(() => {
      try {
        job.dispose();
      } catch {
        // Already disposed.
      }
    });

  return {
    promise,
    cancel: () => {
      cancelled = true;
      try {
        job.cancel();
      } catch {
        // Ignore already-finished job.
      }
    },
  };
}

/** Runs sequential clipping for one or more segments and optionally concatenates them into a single file. */
export function runExportPipeline(options: {
  sourcePath: string;
  sourceColorTransfer?: string | null;
  sourceSize?: { width: number; height: number } | null;
  sourceFps?: number;
  sourceAudioBitrateKbps?: number;
  clips: readonly ClipSegment[];
  outputPaths: readonly string[];
  mergeOutputPath?: string;
  settings: ExportSettings;
  tools: ToolPaths;
  resolvedNvenccCmd: string;
  onStep: (step: {
    phase: "clipping" | "merging";
    index: number;
    total: number;
    clipName: string;
    percent?: number;
    speed?: string;
    fps?: string;
    eta?: string;
  }) => void;
  onLogLine: (line: string) => void;
}): ExportPipelineHandle {
  let cancelled = false;
  let activeCancel: (() => void) | null = null;
  const tempFiles: string[] = [];
  let tempDir: string | null = null;

  const cleanupTemp = async () => {
    for (const file of tempFiles) {
      await NativeEngine.removeFile(file).catch(() => {});
    }
    if (tempDir) {
      await NativeEngine.removeDirAll(tempDir).catch(() => {});
    }
  };

  const promise = (async (): Promise<ExportPipelineResult> => {
    try {
      const mergeMode = !!options.mergeOutputPath;
      const conflictPolicy = options.settings.conflictPolicy ?? "rename";
      const pathExists = (candidate: string) => NativeEngine.pathExists(candidate);
      const reservedPaths = new Set<string>();
      const partTargets: string[] = [];
      let resolvedMergePath = options.mergeOutputPath;
      let exportedCount = 0;
      let skippedCount = 0;
      let lastOutputPath: string | null = null;

      if (mergeMode && options.mergeOutputPath) {
        if (conflictPolicy === "skip" && (await pathExists(options.mergeOutputPath))) {
          options.onLogLine(t("logDrawer.skippedMerge", { path: options.mergeOutputPath }));
          return {
            ok: true,
            cancelled: false,
            lastOutputPath: options.mergeOutputPath,
            exportedCount: 0,
            skippedCount: 1,
          };
        }
        if (conflictPolicy === "rename") {
          resolvedMergePath = await resolveUniqueOutputPath(
            options.mergeOutputPath,
            pathExists,
            reservedPaths,
          );
          if (resolvedMergePath !== options.mergeOutputPath) {
            options.onLogLine(
              t("logDrawer.autoRenamed", {
                from: splitPath(options.mergeOutputPath).base,
                to: splitPath(resolvedMergePath).base,
              }),
            );
          }
        }

        const baseDir = resolveTempBaseDir();
        tempDir = path.join(baseDir, `quickclip-merge-${Date.now()}`);
        await NativeEngine.mkdirAll(tempDir);
        const ext = splitPath(resolvedMergePath!).ext || "mp4";
        for (let i = 0; i < options.clips.length; i++) {
          const partPath = path.join(
            tempDir,
            `part_${String(i + 1).padStart(3, "0")}.${ext}`,
          );
          partTargets.push(partPath);
          tempFiles.push(partPath);
        }
      } else {
        partTargets.push(...options.outputPaths);
      }

      // Ensure output directory exists on any local drive or share.
      const targetDir = splitPath(
        resolvedMergePath ?? options.outputPaths[0] ?? options.sourcePath,
      ).dir;
      if (targetDir) {
        await NativeEngine.mkdirAll(targetDir);
      }

      const total = options.clips.length;
      const totalMergeDuration = mergeMode
        ? options.clips.reduce(
            (acc, c) => acc + Math.max(0.05, c.end - c.start),
            0,
          )
        : undefined;

      for (let i = 0; i < total; i++) {
        if (cancelled) {
          await cleanupTemp();
          return {
            ok: false,
            cancelled: true,
            lastOutputPath,
            exportedCount,
            skippedCount,
          };
        }
        const clip = options.clips[i];
        let target = partTargets[i];

        if (!mergeMode) {
          if (conflictPolicy === "skip" && (await pathExists(target))) {
            skippedCount += 1;
            lastOutputPath = target;
            options.onLogLine(t("logDrawer.skippedFile", { path: target }));
            continue;
          }
          if (conflictPolicy === "rename") {
            const unique = await resolveUniqueOutputPath(
              target,
              pathExists,
              reservedPaths,
            );
            if (unique !== target) {
              options.onLogLine(
                t("logDrawer.autoRenamed", {
                  from: splitPath(target).base,
                  to: splitPath(unique).base,
                }),
              );
            }
            target = unique;
          }
        }

        const built = buildClipCommand(
          options.sourcePath,
          clip,
          target,
          options.settings,
          options.tools,
          options.resolvedNvenccCmd,
          options.sourceColorTransfer,
          options.sourceSize,
          {
            targetBitrateDurationSec: totalMergeDuration,
            sourceAudioBitrateKbps: options.sourceAudioBitrateKbps,
          },
        );
        options.onLogLine(`$ ${built.displayCommand}`);
        options.onStep({
          phase: "clipping",
          index: i,
          total,
          clipName: clip.name,
          percent: 0,
        });

        const durationSec = Math.max(0.05, clip.end - clip.start);
        const job = spawnMediaProcess({
          command: built.command,
          args: built.args,
          mode: options.settings.mode,
          durationSec,
          sourceFps: options.sourceFps,
          onProgress: (p) => {
            options.onStep({
              phase: "clipping",
              index: i,
              total,
              clipName: clip.name,
              percent: p.percent,
              speed: p.speed,
              fps: p.fps,
              eta: p.eta,
            });
          },
          onLogLine: options.onLogLine,
        });
        activeCancel = job.cancel;
        const result = await job.promise;
        activeCancel = null;
        if (!result.ok) {
          await cleanupTemp();
          return {
            ...result,
            lastOutputPath,
            exportedCount,
            skippedCount,
          };
        }
        if (!mergeMode) {
          exportedCount += 1;
          lastOutputPath = target;
        }
      }

      if (mergeMode && resolvedMergePath && tempDir) {
        if (cancelled) {
          await cleanupTemp();
          return {
            ok: false,
            cancelled: true,
            lastOutputPath,
            exportedCount,
            skippedCount,
          };
        }
        const listFile = path.join(tempDir, "concat.txt");
        tempFiles.push(listFile);
        await NativeEngine.writeTextFile(listFile, formatConcatList(partTargets));

        const concatCmd = buildConcatCommand(
          listFile,
          resolvedMergePath,
          options.tools,
          options.settings.faststart,
        );
        options.onLogLine(`$ ${concatCmd.displayCommand}`);
        options.onStep({
          phase: "merging",
          index: total,
          total,
          clipName: t("runner.mergeClipName"),
          percent: 0,
        });

        const totalDuration = totalMergeDuration ?? 0.05;
        const mergeJob = spawnMediaProcess({
          command: concatCmd.command,
          args: concatCmd.args,
          mode: "ffmpeg_copy",
          durationSec: totalDuration,
          sourceFps: options.sourceFps,
          onProgress: (p) => {
            options.onStep({
              phase: "merging",
              index: total,
              total,
              clipName: t("runner.mergeClipName"),
              percent: p.percent,
              speed: p.speed,
              fps: p.fps,
            });
          },
          onLogLine: options.onLogLine,
        });
        activeCancel = mergeJob.cancel;
        const mergeResult = await mergeJob.promise;
        activeCancel = null;
        await cleanupTemp();
        return {
          ...mergeResult,
          lastOutputPath: mergeResult.ok ? resolvedMergePath : lastOutputPath,
          exportedCount: mergeResult.ok ? 1 : 0,
          skippedCount,
        };
      }

      return {
        ok: true,
        cancelled: false,
        lastOutputPath,
        exportedCount,
        skippedCount,
      };
    } catch (err) {
      await cleanupTemp();
      return {
        ok: false,
        cancelled,
        error: err instanceof Error ? err.message : String(err),
        lastOutputPath: null,
        exportedCount: 0,
        skippedCount: 0,
      };
    }
  })();

  return {
    promise,
    cancel: () => {
      cancelled = true;
      activeCancel?.();
    },
  };
}
