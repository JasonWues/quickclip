import {
  batch,
  Clipboard,
  computed,
  Image,
  setColorScheme,
  signal,
  Storage,
  type VideoRef,
} from "nsh";
import { setLocale, t } from "nsh/i18n";
import {
  buildClipCommand,
  buildClipOutputPath,
  buildMergedOutputPath,
  calculateTargetBitrate,
} from "./engine/commands";
import {
  pickOutputFolder,
  pickVideoFile,
  revealInFileManager,
} from "./engine/dialogs";
import {
  detectTools,
  extractPreviewFrame,
  loadFilmstrip,
  loadKeyframes,
  probeVideo,
  runExportPipeline,
  type ExportPipelineHandle,
  type FilmstripFrame,
} from "./engine/runner";
import {
  fileUrlToPath,
  formatDurationCompact,
  formatShortTime,
} from "./engine/timecode";
import {
  DEFAULT_EXPORT_SETTINGS,
  DEFAULT_TOOL_PATHS,
  type ClipSegment,
  type ExportLogEntry,
  type ExportLogLevel,
  type ExportProgress,
  type ExportSettings,
  type OutputResolutionPreset,
  type ToolPaths,
  type ToolStatus,
  type VideoInfo,
} from "./engine/types";
import { animateLayout, toast } from "./ui";

export type AppearanceMode = "system" | "light" | "dark";
export type LanguageMode = "system" | "zh-CN" | "en";
export type InspectorTab = "clips" | "engine";

const STORAGE_SETTINGS_KEY = "quickclip.exportSettings.v1";
const STORAGE_TOOLS_KEY = "quickclip.toolPaths.v1";
const STORAGE_APPEARANCE_KEY = "quickclip.appearance.v1";
const STORAGE_LANGUAGE_KEY = "quickclip.language.v1";

const INITIAL_TOOL_STATUS: ToolStatus = {
  checking: true,
  ffmpeg: { available: false, resolvedCommand: "ffmpeg", version: null },
  ffprobe: { available: false, resolvedCommand: "ffprobe", version: null },
  nvencc: { available: false, resolvedCommand: "NVEncC64", version: null },
  ffmpegNvencEncoders: [],
};

const INITIAL_PROGRESS: ExportProgress = {
  running: false,
  phase: "idle",
  currentIndex: 0,
  totalCount: 0,
  currentClipName: "",
  percent: 0,
  speed: "",
  fps: "",
  eta: "",
  lastOutputPath: null,
  errorMessage: null,
  skippedCount: 0,
  logLines: [],
  logEntries: [],
};

// --- Private reactive state (single owner: store) ---
const _video = signal<VideoInfo | null>(null);
const _videoLoading = signal(false);
const _videoError = signal<string | null>(null);
const _nativePlaybackFailed = signal(false);
const _previewFrameUrl = signal<string | null>(null);
const _previousPreviewFrameUrl = signal<string | null>(null);
const _previewOverlayVisible = signal(false);
const _previewFrameBusy = signal(false);
const _filmstrip = signal<FilmstripFrame[]>([]);
const _filmstripLoading = signal(false);
const _keyframes = signal<number[]>([]);
const _keyframesLoading = signal(false);

const _paused = signal(true);
const _muted = signal(false);
const _volume = signal(1);
const _playbackRate = signal(1);
const _currentTime = signal(0);

const _inTime = signal(0);
const _outTime = signal(0);
const _clips = signal<ClipSegment[]>([]);
const _selectedClipId = signal<string | null>(null);

const _settings = signal<ExportSettings>({ ...DEFAULT_EXPORT_SETTINGS });
const _toolPaths = signal<ToolPaths>({ ...DEFAULT_TOOL_PATHS });
const _toolStatus = signal<ToolStatus>({ ...INITIAL_TOOL_STATUS });
const _progress = signal<ExportProgress>({ ...INITIAL_PROGRESS });

const _appearance = signal<AppearanceMode>("dark");
const _language = signal<LanguageMode>("system");
const _inspectorTab = signal<InspectorTab>("clips");
const _settingsOpen = signal(false);
const _galleryOpen = signal(false);
const _openPathDialogOpen = signal(false);
const _renamingClipId = signal<string | null>(null);
const _logDrawerOpen = signal(false);

let videoRef: VideoRef | null = null;
let activeJob: ExportPipelineHandle | null = null;
let clipSeq = 0;
let logSeq = 0;
let loadToken = 0;
let scrubInFlight = false;
let pendingScrubRequest: { time: number; fast: boolean } | null = null;
let lastRenderedPreviewTime: number | null = null;
let scrubSettleTimer: ReturnType<typeof setTimeout> | null = null;
let resumeOverlayTimer: ReturnType<typeof setTimeout> | null = null;
let awaitingPlayResumeFrame = false;
let soughtWhilePaused = false;

// --- Public read-only accessors ---
export const video = () => _video();
export const videoLoading = () => _videoLoading();
export const videoError = () => _videoError();
export const nativePlaybackFailed = () => _nativePlaybackFailed();
export const previewFrameUrl = () => _previewFrameUrl();
export const previousPreviewFrameUrl = () => _previousPreviewFrameUrl();
export const previewOverlayVisible = () => _previewOverlayVisible();
export const previewFrameBusy = () => _previewFrameBusy();
export const filmstrip = () => _filmstrip();
export const filmstripLoading = () => _filmstripLoading();
export const keyframes = () => _keyframes();
export const keyframesLoading = () => _keyframesLoading();

export const paused = () => _paused();
export const muted = () => _muted();
export const volume = () => _volume();
export const playbackRate = () => _playbackRate();
export const currentTime = () => _currentTime();

export const inTime = () => _inTime();
export const outTime = () => _outTime();
export const clips = () => _clips();
export const selectedClipId = () => _selectedClipId();

export const exportSettings = () => _settings();
export const toolPaths = () => _toolPaths();
export const toolStatus = () => _toolStatus();
export const exportProgress = () => _progress();

export const appearance = () => _appearance();
export const language = () => _language();
export const inspectorTab = () => _inspectorTab();
export const settingsOpen = () => _settingsOpen();
export const galleryOpen = () => _galleryOpen();
export const openPathDialogOpen = () => _openPathDialogOpen();
export const renamingClipId = () => _renamingClipId();
export const logDrawerOpen = () => _logDrawerOpen();

export const selectionDuration = computed(() =>
  Math.max(0, _outTime() - _inTime()),
);

export const totalClipsDuration = computed(() =>
  _clips().reduce((sum, c) => sum + Math.max(0, c.end - c.start), 0),
);

export const activeEngineReady = computed(() => {
  const status = _toolStatus();
  const mode = _settings().mode;
  if (mode === "nvencc") return status.nvencc.available;
  return status.ffmpeg.available;
});

export const targetBitratePreview = computed(() => {
  const settings = _settings();
  if (!settings.targetSizeEnabled) return null;
  const v = _video();
  const selDur = selectionDuration();
  const effectiveDur = selDur > 0.05 ? selDur : v && v.duration > 0 ? v.duration : 10;
  return calculateTargetBitrate({
    targetSizeMb: settings.targetSizeMb,
    durationSec: effectiveDur,
    audioMode: settings.audioMode,
    sourceAudioBitrateKbps: v?.audioBitrateKbps,
  });
});

/** Live preview of the exact CLI command that will be executed for the current selection. */
export const liveCommandPreview = computed(() => {
  const v = _video();
  const settings = _settings();
  const paths = _toolPaths();
  const status = _toolStatus();
  const samplePath = v?.path ?? "D:\\Videos\\sample.mp4";
  const sampleClip: ClipSegment = {
    id: "preview",
    name: t("clips.defaultName", { index: "01" }),
    start: _inTime(),
    end: Math.max(_inTime() + 1, _outTime() || 10),
  };
  const outPath = buildClipOutputPath(samplePath, sampleClip, 0, settings);
  return buildClipCommand(
    samplePath,
    sampleClip,
    outPath,
    settings,
    paths,
    status.nvencc.resolvedCommand || "NVEncC64",
    v?.colorTransfer,
    v ? { width: v.width, height: v.height } : null,
    { sourceAudioBitrateKbps: v?.audioBitrateKbps },
  ).displayCommand;
});

// --- UI modal & navigation actions ---
export function setInspectorTab(tab: InspectorTab) {
  _inspectorTab.set(tab);
}
export function setSettingsOpen(open: boolean) {
  _settingsOpen.set(open);
}
export function setGalleryOpen(open: boolean) {
  _galleryOpen.set(open);
}
export function setOpenPathDialogOpen(open: boolean) {
  _openPathDialogOpen.set(open);
}
export function setRenamingClipId(id: string | null) {
  _renamingClipId.set(id);
}
export function setLogDrawerOpen(open: boolean) {
  if (_logDrawerOpen() === open) return;
  animateLayout();
  _logDrawerOpen.set(open);
}
export function toggleLogDrawer() {
  animateLayout();
  _logDrawerOpen.update((v) => !v);
}
export function clearExportLogs() {
  _progress.update((prev) => ({
    ...prev,
    logLines: [],
    logEntries: [],
  }));
}
export async function copyExportLogs() {
  const entries = _progress().logEntries;
  if (entries.length === 0) {
    toast.show({ title: t("toast.noLogsToCopy"), tone: "info" });
    return;
  }
  const text = entries.map((e) => `[${e.time}] ${e.text}`).join("\n");
  await Clipboard.writeText(text);
  toast.show({
    title: t("toast.logsCopiedTitle"),
    description: t("toast.logsCopiedDesc", { count: entries.length }),
    tone: "info",
  });
}

export function setAppearance(mode: AppearanceMode) {
  _appearance.set(mode);
  setColorScheme(mode);
  Storage.setItem(STORAGE_APPEARANCE_KEY, mode).catch(() => { });
}

export function setLanguage(mode: LanguageMode) {
  _language.set(mode);
  setLocale(mode === "system" ? null : mode);
  Storage.setItem(STORAGE_LANGUAGE_KEY, mode).catch(() => { });
}

export function registerVideoRef(ref: VideoRef | null) {
  videoRef = ref;
}

// --- Initialization & persistence ---
export async function initializeApp() {
  try {
    const [savedSettings, savedTools, savedAppearance, savedLanguage] =
      await Promise.all([
        Storage.getItem(STORAGE_SETTINGS_KEY),
        Storage.getItem(STORAGE_TOOLS_KEY),
        Storage.getItem(STORAGE_APPEARANCE_KEY),
        Storage.getItem(STORAGE_LANGUAGE_KEY),
      ]);

    if (savedSettings) {
      const parsed = JSON.parse(savedSettings) as Partial<ExportSettings>;
      _settings.set({ ...DEFAULT_EXPORT_SETTINGS, ...parsed });
    }
    if (savedTools) {
      const parsed = JSON.parse(savedTools) as Partial<ToolPaths>;
      _toolPaths.set({ ...DEFAULT_TOOL_PATHS, ...parsed });
    }
    if (
      savedAppearance === "light" ||
      savedAppearance === "dark" ||
      savedAppearance === "system"
    ) {
      _appearance.set(savedAppearance);
      setColorScheme(savedAppearance);
    } else {
      setColorScheme(_appearance());
    }
    if (
      savedLanguage === "system" ||
      savedLanguage === "zh-CN" ||
      savedLanguage === "en"
    ) {
      _language.set(savedLanguage);
      setLocale(savedLanguage === "system" ? null : savedLanguage);
    } else {
      setLocale(null);
    }
  } catch {
    setColorScheme(_appearance());
    setLocale(null);
  }

  await refreshTools();
}

export async function refreshTools(): Promise<ToolStatus> {
  _toolStatus.update((prev) => ({ ...prev, checking: true }));
  const detected = await detectTools(_toolPaths());
  _toolStatus.set(detected);
  // If ffmpeg lacks the selected NVENC encoder, fall back cleanly to libx264 when encoding.
  if (
    detected.ffmpeg.available &&
    _settings().ffmpegCodec.endsWith("_nvenc") &&
    detected.ffmpegNvencEncoders.length > 0 &&
    !detected.ffmpegNvencEncoders.includes(_settings().ffmpegCodec)
  ) {
    updateExportSettings({
      ffmpegCodec: detected.ffmpegNvencEncoders[0] as ExportSettings["ffmpegCodec"],
    });
  }
  return detected;
}

export function updateExportSettings(patch: Partial<ExportSettings>) {
  _settings.update((prev) => {
    const next = { ...prev, ...patch };
    // Keep preset aligned when switching between NVENC and x264/x265 codecs.
    if (patch.ffmpegCodec) {
      const isNvenc = patch.ffmpegCodec.endsWith("_nvenc");
      const presetIsNvenc = /^p[1-7]$/.test(next.ffmpegPreset);
      if (isNvenc && !presetIsNvenc) {
        next.ffmpegPreset = "p4";
      } else if (!isNvenc && presetIsNvenc) {
        next.ffmpegPreset = "medium";
      }
    }
    Storage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(next)).catch(() => { });
    return next;
  });
}

export function setHdrToSdr(enabled: boolean) {
  animateLayout();
  if (enabled && _settings().mode === "ffmpeg_copy") {
    const hasNvencc = _toolStatus().nvencc.available;
    const hasFfmpeg = _toolStatus().ffmpeg.available;
    const targetMode = !hasFfmpeg && hasNvencc ? "nvencc" : "ffmpeg_encode";
    updateExportSettings({ hdrToSdr: true, mode: targetMode });
    toast.show({
      title: t("toast.hdrEnabledTitle"),
      description: t("toast.hdrEnabledDesc", {
        engine: targetMode === "nvencc" ? t("engine.modeNvencc") : t("engine.modeEncode"),
      }),
      tone: "info",
    });
    return;
  }
  updateExportSettings({ hdrToSdr: enabled });
}

export function setOutputResolution(preset: OutputResolutionPreset) {
  animateLayout();
  if (preset !== "source" && _settings().mode === "ffmpeg_copy") {
    const hasNvencc = _toolStatus().nvencc.available;
    const hasFfmpeg = _toolStatus().ffmpeg.available;
    const targetMode = !hasFfmpeg && hasNvencc ? "nvencc" : "ffmpeg_encode";
    updateExportSettings({ resolutionPreset: preset, mode: targetMode });
    toast.show({
      title: t("toast.resEnabledTitle"),
      description: t("toast.resEnabledDesc", {
        engine: targetMode === "nvencc" ? t("engine.modeNvencc") : t("engine.modeEncode"),
      }),
      tone: "info",
    });
    return;
  }
  updateExportSettings({ resolutionPreset: preset });
}

export function setTargetSizeEnabled(enabled: boolean) {
  animateLayout();
  if (enabled && _settings().mode === "ffmpeg_copy") {
    const hasNvencc = _toolStatus().nvencc.available;
    const hasFfmpeg = _toolStatus().ffmpeg.available;
    const targetMode = !hasFfmpeg && hasNvencc ? "nvencc" : "ffmpeg_encode";
    updateExportSettings({ targetSizeEnabled: true, mode: targetMode });
    toast.show({
      title: t("toast.targetSizeEnabledTitle"),
      description: t("toast.targetSizeEnabledDesc", {
        engine: targetMode === "nvencc" ? t("engine.modeNvencc") : t("engine.modeEncode"),
      }),
      tone: "info",
    });
    return;
  }
  updateExportSettings({ targetSizeEnabled: enabled });
}

export async function saveToolPaths(nextPaths: ToolPaths) {
  _toolPaths.set({ ...nextPaths });
  Storage.setItem(STORAGE_TOOLS_KEY, JSON.stringify(nextPaths)).catch(() => { });
  const status = await refreshTools();
  toast.show({
    title: t("toast.toolPathsUpdatedTitle"),
    description: t("toast.toolPathsUpdatedDesc", {
      ffmpeg: status.ffmpeg.available ? t("toast.available") : t("toast.notFound"),
      nvencc: status.nvencc.available ? t("toast.available") : t("toast.notFound"),
    }),
    tone: status.ffmpeg.available || status.nvencc.available ? "success" : "warning",
  });
}

export async function browseOutputFolder() {
  const picked = await pickOutputFolder(_settings().outputDir || _video()?.path);
  if (picked) {
    updateExportSettings({ outputDir: picked });
  }
}

// --- Video loading ---
export async function openVideoFromDialog() {
  const picked = await pickVideoFile();
  if (picked) {
    await loadVideoPath(picked);
  }
}

export async function openVideoFromClipboard() {
  try {
    const files = await Clipboard.readFiles();
    if (files.length > 0) {
      await loadVideoPath(files[0]);
      return;
    }
    const text = (await Clipboard.readText()).trim();
    if (text) {
      await loadVideoPath(text);
      return;
    }
    toast.show({
      title: t("toast.clipboardEmptyTitle"),
      description: t("toast.clipboardEmptyDesc"),
      tone: "warning",
    });
  } catch (err) {
    toast.show({
      title: t("toast.clipboardErrorTitle"),
      description: err instanceof Error ? err.message : String(err),
      tone: "error",
    });
  }
}

export async function loadVideoPath(rawPathOrUri: string) {
  const localPath = fileUrlToPath(rawPathOrUri);
  if (!localPath) return;

  const token = ++loadToken;
  pendingScrubRequest = null;
  lastRenderedPreviewTime = null;
  if (scrubSettleTimer) {
    clearTimeout(scrubSettleTimer);
    scrubSettleTimer = null;
  }
  if (resumeOverlayTimer) {
    clearTimeout(resumeOverlayTimer);
    resumeOverlayTimer = null;
  }
  awaitingPlayResumeFrame = false;
  soughtWhilePaused = false;
  batch(() => {
    _videoLoading.set(true);
    _videoError.set(null);
    _nativePlaybackFailed.set(false);
    _previewFrameUrl.set(null);
    _previousPreviewFrameUrl.set(null);
    _previewOverlayVisible.set(false);
    _filmstrip.set([]);
    _filmstripLoading.set(false);
    _keyframes.set([]);
    _keyframesLoading.set(false);
    _paused.set(true);
  });

  try {
    const info = await probeVideo(
      localPath,
      _toolPaths(),
      _toolStatus().ffprobe.resolvedCommand || "ffprobe",
    );
    if (token !== loadToken) return;

    batch(() => {
      _video.set(info);
      _videoLoading.set(false);
      _currentTime.set(0);
      _inTime.set(0);
      _outTime.set(info.duration > 0 ? info.duration : 0);
      _clips.set([]);
      _selectedClipId.set(null);
      _progress.set({ ...INITIAL_PROGRESS });
    });

    hydrateTimelineMedia(info, token);
  } catch (err) {
    if (token !== loadToken) return;
    batch(() => {
      _videoLoading.set(false);
      _videoError.set(err instanceof Error ? err.message : String(err));
    });
  }
}

function hydrateTimelineMedia(info: VideoInfo, token: number) {
  const tools = _toolPaths();
  const status = _toolStatus();

  // 1) Fast packet-level keyframe timestamps via ffprobe
  if (status.ffprobe.available || tools.ffprobePath.trim()) {
    _keyframesLoading.set(true);
    loadKeyframes(info.path, tools, status.ffprobe.resolvedCommand || "ffprobe")
      .then((keys) => {
        if (token !== loadToken) return;
        _keyframes.set(keys);
      })
      .finally(() => {
        if (token === loadToken) _keyframesLoading.set(false);
      });
  }

  // 2) Concurrent filmstrip thumbnails via Rust worker threads
  if (info.duration > 0.05) {
    requestFilmstripForVideo(info, token);
  }
}

function requestFilmstripForVideo(info: VideoInfo, token: number) {
  const tools = _toolPaths();
  const status = _toolStatus();
  if (!status.ffmpeg.available && !tools.ffmpegPath.trim()) return;
  if (_filmstripLoading() || _filmstrip().length > 0) return;

  _filmstripLoading.set(true);
  const hdrTransfer = info.isHdr ? info.colorTransfer || "smpte2084" : null;
  loadFilmstrip(
    info.path,
    info.duration,
    tools,
    status.ffmpeg.resolvedCommand || "ffmpeg",
    hdrTransfer,
    14,
  )
    .then((frames) => {
      if (token !== loadToken) return;
      _filmstrip.set(frames);
    })
    .finally(() => {
      if (token === loadToken) _filmstripLoading.set(false);
    });
}

export function onVideoLoaded(duration: number, width: number, height: number) {
  _nativePlaybackFailed.set(false);
  let hydratedInfo: VideoInfo | null = null;
  _video.update((prev) => {
    if (!prev) return prev;
    const nextDuration = prev.duration > 0 ? prev.duration : duration;
    const nextWidth = prev.width > 0 ? prev.width : width;
    const nextHeight = prev.height > 0 ? prev.height : height;
    if (prev.duration <= 0 && nextDuration > 0) {
      _outTime.set(nextDuration);
    }
    const updated = {
      ...prev,
      duration: nextDuration,
      width: nextWidth,
      height: nextHeight,
    };
    if (prev.duration <= 0 && nextDuration > 0) {
      hydratedInfo = updated;
    }
    return updated;
  });
  if (hydratedInfo) {
    requestFilmstripForVideo(hydratedInfo, loadToken);
  }
}

export function onVideoProgress(timeSec: number, durationSec: number) {
  _currentTime.set(timeSec);
  if (awaitingPlayResumeFrame && !_paused()) {
    awaitingPlayResumeFrame = false;
    if (resumeOverlayTimer) {
      clearTimeout(resumeOverlayTimer);
      resumeOverlayTimer = null;
    }
    _previewOverlayVisible.set(false);
  }
  const currentVideo = _video();
  if (currentVideo && currentVideo.duration <= 0 && durationSec > 0) {
    _video.set({ ...currentVideo, duration: durationSec });
    if (_outTime() <= 0) _outTime.set(durationSec);
  }
}

export function onVideoPlaybackError(message: string) {
  _nativePlaybackFailed.set(true);
  _paused.set(true);
  refreshFallbackPreviewFrame(_currentTime(), false);
  toast.show({
    title: t("toast.fallbackPreviewTitle"),
    description: t("toast.fallbackPreviewDesc", { message }),
    tone: "info",
  });
}

function clearScrubTimers() {
  if (scrubSettleTimer) {
    clearTimeout(scrubSettleTimer);
    scrubSettleTimer = null;
  }
}

export async function refreshFallbackPreviewFrame(
  timeSec: number,
  fastKeyframe = false,
) {
  const v = _video();
  if (!v || !_toolStatus().ffmpeg.available) return;
  pendingScrubRequest = { time: timeSec, fast: fastKeyframe };
  if (scrubInFlight) return;
  scrubInFlight = true;
  _previewFrameBusy.set(true);

  const expectedLoad = loadToken;
  try {
    while (pendingScrubRequest !== null) {
      const req = pendingScrubRequest;
      pendingScrubRequest = null;
      const current = _video();
      if (!current || loadToken !== expectedLoad) break;
      if (!_nativePlaybackFailed() && !_paused()) break;

      const hdrTransfer =
        current.isHdr || _settings().hdrToSdr
          ? current.colorTransfer || "smpte2084"
          : null;
      const url = await extractPreviewFrame(
        current.path,
        req.time,
        _toolPaths(),
        _toolStatus().ffmpeg.resolvedCommand || "ffmpeg",
        hdrTransfer,
        req.fast,
      );
      if (loadToken !== expectedLoad) break;
      if (!_nativePlaybackFailed() && !_paused()) break;
      if (url) {
        // Preload decoded image bytes in native memory before swapping to eliminate black flicker.
        await Image.prefetch(url).catch(() => {});
        if (loadToken !== expectedLoad) break;
        if (!_nativePlaybackFailed() && !_paused()) break;
        lastRenderedPreviewTime = req.time;
        batch(() => {
          const prev = _previewFrameUrl();
          if (prev && prev !== url) {
            _previousPreviewFrameUrl.set(prev);
          }
          _previewFrameUrl.set(url);
          _previewOverlayVisible.set(true);
        });
      }
    }
  } finally {
    scrubInFlight = false;
    _previewFrameBusy.set(false);
  }
}

// --- Playback & timeline manipulation ---
function beginResumePlayback() {
  clearScrubTimers();
  pendingScrubRequest = null;
  if (resumeOverlayTimer) {
    clearTimeout(resumeOverlayTimer);
    resumeOverlayTimer = null;
  }

  if (soughtWhilePaused) {
    soughtWhilePaused = false;
    videoRef?.seek(_currentTime());
    // Keep the preview frame visible briefly until Media Foundation paints the sought frame.
    if (_previewFrameUrl()) {
      awaitingPlayResumeFrame = true;
      _previewOverlayVisible.set(true);
      resumeOverlayTimer = setTimeout(() => {
        resumeOverlayTimer = null;
        awaitingPlayResumeFrame = false;
        if (!_paused()) {
          _previewOverlayVisible.set(false);
        }
      }, 320);
    } else {
      _previewOverlayVisible.set(false);
    }
  } else {
    _previewOverlayVisible.set(false);
  }
  _paused.set(false);
}

export function togglePlayPause() {
  if (!_video()) return;
  if (_nativePlaybackFailed()) {
    refreshFallbackPreviewFrame(_currentTime(), false);
    return;
  }
  if (_paused()) {
    beginResumePlayback();
  } else {
    _paused.set(true);
  }
}

export function setPaused(value: boolean) {
  if (!value) {
    beginResumePlayback();
    return;
  }
  _paused.set(true);
}

export function toggleMuted() {
  _muted.update((m) => !m);
}

export function setPlaybackRate(rate: number) {
  _playbackRate.set(rate);
}

function findPrecedingKeyframe(timeSec: number): number | null {
  const keys = _keyframes();
  if (keys.length === 0) return null;
  let lo = 0;
  let hi = keys.length - 1;
  let best = keys[0];
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (keys[mid] <= timeSec + 0.02) {
      best = keys[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

export function seekTo(seconds: number, options?: { scrub?: boolean }) {
  const v = _video();
  const maxDur = v?.duration ?? 0;
  const clamped = Math.max(0, maxDur > 0 ? Math.min(maxDur, seconds) : seconds);
  _currentTime.set(clamped);

  if (_nativePlaybackFailed() || _paused()) {
    // Do NOT call videoRef.seek() while paused: Windows Media Foundation blanks its surface on
    // paused seek. Instead, render a double-buffered FFmpeg preview frame and sync Video on play.
    if (!_nativePlaybackFailed()) {
      soughtWhilePaused = true;
    }

    clearScrubTimers();
    if (options?.scrub) {
      const kf = findPrecedingKeyframe(clamped);
      const farFromKf = kf !== null && Math.abs(clamped - kf) > 0.35;
      if (farFromKf && kf !== null) {
        // Stage 1: decode ONLY the exact preceding keyframe (1 frame, ~100ms, skips long GOP walk).
        // Skip redundant spawn if we already rendered this same keyframe while dragging within its GOP.
        if (lastRenderedPreviewTime === null || Math.abs(lastRenderedPreviewTime - kf) > 0.05) {
          refreshFallbackPreviewFrame(kf, true);
        }
        // Stage 2: refine to the exact target frame 150ms after pointer settles.
        const expectedLoad = loadToken;
        scrubSettleTimer = setTimeout(() => {
          scrubSettleTimer = null;
          if (loadToken !== expectedLoad) return;
          if (_paused() || _nativePlaybackFailed()) {
            refreshFallbackPreviewFrame(_currentTime(), false);
          }
        }, 150);
      } else {
        // Already near a keyframe (or keyframes not indexed yet): single exact frame extract (~100ms).
        refreshFallbackPreviewFrame(clamped, false);
      }
    } else {
      refreshFallbackPreviewFrame(clamped, false);
    }
    return;
  }

  videoRef?.seek(clamped);
}

export function stepSeconds(delta: number) {
  seekTo(_currentTime() + delta);
}

export function stepFrames(frames: number) {
  const fps = _video()?.fps || 30;
  const step = 1 / Math.max(1, fps);
  seekTo(_currentTime() + frames * step);
}

/** Jumps playhead to the previous video keyframe (ideal for lossless `-c copy` cutting). */
export function jumpToPrevKeyframe() {
  const v = _video();
  if (!v) return;
  const keys = _keyframes();
  if (keys.length === 0) {
    stepSeconds(-2);
    return;
  }
  const now = _currentTime();
  for (let i = keys.length - 1; i >= 0; i--) {
    if (keys[i] < now - 0.03) {
      seekTo(keys[i]);
      return;
    }
  }
  seekTo(keys[0] ?? 0);
}

/** Jumps playhead to the next video keyframe. */
export function jumpToNextKeyframe() {
  const v = _video();
  if (!v) return;
  const keys = _keyframes();
  if (keys.length === 0) {
    stepSeconds(2);
    return;
  }
  const now = _currentTime();
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] > now + 0.03) {
      seekTo(keys[i]);
      return;
    }
  }
  seekTo(v.duration > 0 ? v.duration : (keys[keys.length - 1] ?? now));
}

/** Snaps In point to the nearest preceding keyframe and Out point to the nearest following keyframe. */
export function snapRangeToKeyframes() {
  const v = _video();
  if (!v) return;
  const keys = _keyframes();
  if (keys.length === 0) {
    toast.show({
      title: t("toast.noKeyframesTitle"),
      description: t("toast.noKeyframesDesc"),
      tone: "warning",
    });
    return;
  }
  const start = _inTime();
  const end = _outTime();
  const dur = v.duration;

  let snappedIn = keys[0] ?? 0;
  for (const k of keys) {
    if (k <= start + 0.05) snappedIn = k;
    else break;
  }

  let snappedOut = dur > 0 ? dur : end;
  for (const k of keys) {
    if (k >= end - 0.05 && k > snappedIn + 0.05) {
      snappedOut = k;
      break;
    }
  }

  setTrimRange(snappedIn, Math.max(snappedIn + 0.05, snappedOut));
  seekTo(snappedIn);
  toast.show({
    title: t("toast.snappedTitle"),
    description: t("toast.snappedDesc", {
      in: formatShortTime(snappedIn),
      out: formatShortTime(snappedOut),
    }),
    tone: "info",
  });
}

export function setTrimRange(start: number, end: number) {
  const maxDur = _video()?.duration ?? 0;
  const s = Math.max(0, maxDur > 0 ? Math.min(maxDur, start) : start);
  const e = Math.max(s, maxDur > 0 ? Math.min(maxDur, end) : end);
  batch(() => {
    _inTime.set(s);
    _outTime.set(e);
    // Keep selected clip synced when user drags handles on it.
    const activeId = _selectedClipId();
    if (activeId) {
      _clips.update((list) =>
        list.map((c) => (c.id === activeId ? { ...c, start: s, end: e } : c)),
      );
    }
  });
}

export function markInAtCurrent() {
  if (!_video()) return;
  const t = _currentTime();
  const currentOut = _outTime();
  const maxDur = _video()?.duration ?? 0;
  const nextOut = currentOut <= t ? Math.min(maxDur || t + 5, t + 5) : currentOut;
  setTrimRange(t, nextOut);
}

export function markOutAtCurrent() {
  if (!_video()) return;
  const t = _currentTime();
  const currentIn = _inTime();
  const nextIn = currentIn >= t ? Math.max(0, t - 5) : currentIn;
  setTrimRange(nextIn, t);
}

export function resetTrimRange() {
  const v = _video();
  if (!v) return;
  _selectedClipId.set(null);
  batch(() => {
    _inTime.set(0);
    _outTime.set(v.duration);
  });
}

// --- Multi-clip queue operations ---
export function addCurrentRangeAsClip() {
  const v = _video();
  if (!v) return;
  const start = _inTime();
  const end = _outTime();
  if (end - start < 0.05) {
    toast.show({
      title: t("toast.clipTooShortTitle"),
      description: t("toast.clipTooShortDesc"),
      tone: "warning",
    });
    return;
  }
  const index = _clips().length + 1;
  const clip: ClipSegment = {
    id: `clip-${Date.now()}-${++clipSeq}`,
    name: t("clips.defaultName", { index: String(index).padStart(2, "0") }),
    start,
    end,
  };
  animateLayout();
  batch(() => {
    _clips.update((list) => [...list, clip]);
    _selectedClipId.set(clip.id);
    _inspectorTab.set("clips");
  });
}

export function selectClip(clipId: string) {
  const found = _clips().find((c) => c.id === clipId);
  if (!found) return;
  batch(() => {
    _selectedClipId.set(found.id);
    _inTime.set(found.start);
    _outTime.set(found.end);
  });
  seekTo(found.start);
}

export function duplicateClip(clipId: string) {
  const found = _clips().find((c) => c.id === clipId);
  if (!found) return;
  const copy: ClipSegment = {
    id: `clip-${Date.now()}-${++clipSeq}`,
    name: t("clips.copySuffix", { name: found.name }),
    start: found.start,
    end: found.end,
  };
  animateLayout();
  _clips.update((list) => [...list, copy]);
  _selectedClipId.set(copy.id);
}

export function renameClip(clipId: string, nextName: string) {
  const trimmed = nextName.trim();
  if (!trimmed) return;
  _clips.update((list) =>
    list.map((c) => (c.id === clipId ? { ...c, name: trimmed } : c)),
  );
}

export function removeClip(clipId: string) {
  animateLayout();
  _clips.update((list) => list.filter((c) => c.id !== clipId));
  if (_selectedClipId() === clipId) {
    _selectedClipId.set(null);
  }
}

export function clearClips() {
  animateLayout();
  batch(() => {
    _clips.set([]);
    _selectedClipId.set(null);
  });
}

// --- Export execution ---
function ensureEngineAvailable(): boolean {
  const mode = _settings().mode;
  const status = _toolStatus();
  if (mode === "nvencc" && !status.nvencc.available) {
    toast.show({
      title: t("toast.nvenccMissingTitle"),
      description: t("toast.nvenccMissingDesc"),
      tone: "warning",
      actionLabel: t("toast.openSettingsAction"),
      onAction: () => _settingsOpen.set(true),
    });
    return false;
  }
  if (mode !== "nvencc" && !status.ffmpeg.available) {
    toast.show({
      title: t("toast.ffmpegMissingTitle"),
      description: t("toast.ffmpegMissingDesc"),
      tone: "error",
      actionLabel: t("toast.openSettingsAction"),
      onAction: () => _settingsOpen.set(true),
    });
    return false;
  }
  return true;
}

function classifyLogLevel(line: string): ExportLogLevel {
  if (line.startsWith("$ ")) return "cmd";
  if (
    line.startsWith("[跳过]") ||
    line.startsWith("[Skipped]") ||
    line.startsWith("[重名自动编号]") ||
    line.startsWith("[Auto-renamed]") ||
    /\bwarn(?:ing)?\b/i.test(line)
  ) {
    return "warn";
  }
  if (
    line.startsWith("[失败]") ||
    line.startsWith("[Failed]") ||
    /\b(?:error|failed|invalid|cannot|unable|permission denied|no such file)\b/i.test(
      line,
    )
  ) {
    return "error";
  }
  return "info";
}

function formatLogClock(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function appendProgressLog(line: string) {
  const entry: ExportLogEntry = {
    id: ++logSeq,
    time: formatLogClock(),
    level: classifyLogLevel(line),
    text: line,
  };
  _progress.update((prev) => {
    const nextLines = [...prev.logLines, line];
    if (nextLines.length > 300) nextLines.shift();
    const nextEntries = [...prev.logEntries, entry];
    if (nextEntries.length > 300) nextEntries.shift();
    return {
      ...prev,
      logLines: nextLines,
      logEntries: nextEntries,
    };
  });
}

async function runExport(
  targetClips: ClipSegment[],
  merge: boolean,
) {
  const v = _video();
  if (!v) return;
  if (_progress().running) return;
  if (!ensureEngineAvailable()) return;
  if (merge && !_toolStatus().ffmpeg.available) {
    toast.show({
      title: t("toast.mergeNeedsFfmpegTitle"),
      description: t("toast.mergeNeedsFfmpegDesc"),
      tone: "warning",
    });
    return;
  }

  const settings = _settings();
  if (settings.hdrToSdr && settings.mode === "ffmpeg_copy") {
    toast.show({
      title: t("toast.copyNoHdrTitle"),
      description: t("toast.copyNoHdrDesc"),
      tone: "warning",
      actionLabel: t("toast.switchToFfmpegEncodeAction"),
      onAction: () => updateExportSettings({ mode: "ffmpeg_encode" }),
    });
    return;
  }
  if (settings.resolutionPreset !== "source" && settings.mode === "ffmpeg_copy") {
    toast.show({
      title: t("toast.copyNoResTitle"),
      description: t("toast.copyNoResDesc"),
      tone: "warning",
      actionLabel: t("toast.switchToFfmpegEncodeAction"),
      onAction: () => updateExportSettings({ mode: "ffmpeg_encode" }),
    });
    return;
  }
  if (settings.targetSizeEnabled && settings.mode === "ffmpeg_copy") {
    toast.show({
      title: t("toast.copyNoTargetSizeTitle"),
      description: t("toast.copyNoTargetSizeDesc"),
      tone: "warning",
      actionLabel: t("toast.switchToFfmpegEncodeAction"),
      onAction: () => updateExportSettings({ mode: "ffmpeg_encode" }),
    });
    return;
  }

  const paths = _toolPaths();
  const outputPaths = targetClips.map((c, idx) =>
    buildClipOutputPath(v.path, c, idx, settings),
  );
  const mergeOutputPath = merge
    ? buildMergedOutputPath(v.path, settings)
    : undefined;

  const startHeader: ExportLogEntry = {
    id: ++logSeq,
    time: formatLogClock(),
    level: "info",
    text: merge
      ? t("logDrawer.startMerge", {
          count: targetClips.length,
          mode: settings.mode,
          policy: settings.conflictPolicy,
        })
      : t("logDrawer.startBatch", {
          count: targetClips.length,
          mode: settings.mode,
          policy: settings.conflictPolicy,
        }),
  };

  _progress.set({
    running: true,
    phase: "clipping",
    currentIndex: 0,
    totalCount: targetClips.length,
    currentClipName: targetClips[0]?.name ?? "",
    percent: 0,
    speed: "",
    fps: "",
    eta: "",
    lastOutputPath: mergeOutputPath ?? outputPaths[outputPaths.length - 1] ?? null,
    errorMessage: null,
    skippedCount: 0,
    logLines: [startHeader.text],
    logEntries: [startHeader],
  });

  const handle = runExportPipeline({
    sourcePath: v.path,
    sourceColorTransfer: v.colorTransfer,
    sourceSize: { width: v.width, height: v.height },
    sourceFps: v.fps,
    sourceAudioBitrateKbps: v.audioBitrateKbps,
    clips: targetClips,
    outputPaths,
    mergeOutputPath,
    settings,
    tools: paths,
    resolvedNvenccCmd: _toolStatus().nvencc.resolvedCommand || "NVEncC64",
    onStep: (step) => {
      _progress.update((prev) => ({
        ...prev,
        phase: step.phase,
        currentIndex: step.index,
        totalCount: step.total,
        currentClipName: step.clipName,
        percent: step.percent !== undefined ? step.percent : prev.percent,
        speed: step.speed ?? prev.speed,
        fps: step.fps ?? prev.fps,
        eta: step.eta ?? prev.eta,
      }));
    },
    onLogLine: appendProgressLog,
  });

  activeJob = handle;
  const result = await handle.promise;
  activeJob = null;

  const finalPath =
    result.lastOutputPath ??
    mergeOutputPath ??
    outputPaths[outputPaths.length - 1] ??
    null;

  if (result.cancelled) {
    appendProgressLog(t("logDrawer.cancelledLine"));
    _progress.update((prev) => ({
      ...prev,
      running: false,
      phase: "cancelled",
      errorMessage: null,
    }));
    toast.show({ title: t("toast.exportCancelledTitle"), tone: "info" });
  } else if (result.ok) {
    appendProgressLog(
      t("logDrawer.doneLine", {
        exported: result.exportedCount,
        skipped: result.skippedCount,
        path: finalPath ? ` · ${finalPath}` : "",
      }),
    );
    _progress.update((prev) => ({
      ...prev,
      running: false,
      phase: "done",
      percent: 100,
      lastOutputPath: finalPath,
      skippedCount: result.skippedCount,
      errorMessage: null,
    }));
    if (result.exportedCount === 0 && result.skippedCount > 0) {
      toast.show({
        title: t("toast.exportSkippedTitle"),
        description: finalPath ?? undefined,
        tone: "info",
        actionLabel: finalPath ? t("toast.openFolderAction") : undefined,
        onAction: finalPath ? () => revealInFileManager(finalPath) : undefined,
      });
    } else {
      const baseLabel = merge
        ? t("toast.exportMergedLabel", { count: targetClips.length })
        : result.exportedCount === 1 && result.skippedCount === 0
          ? t("toast.exportSingleLabel", { name: targetClips[0].name })
          : t("toast.exportBatchLabel", { count: result.exportedCount });
      const countLabel =
        result.skippedCount > 0
          ? t("toast.exportWithSkipped", {
              base: baseLabel,
              count: result.skippedCount,
            })
          : baseLabel;
      toast.show({
        title: countLabel,
        description: finalPath ?? undefined,
        tone: "success",
        actionLabel: finalPath ? t("toast.openFolderAction") : undefined,
        onAction: finalPath ? () => revealInFileManager(finalPath) : undefined,
      });
    }
  } else {
    const errText = result.error ?? t("toast.exportFailedTitle");
    appendProgressLog(t("logDrawer.failedLine", { error: errText }));
    _progress.update((prev) => ({
      ...prev,
      running: false,
      phase: "error",
      errorMessage: errText,
    }));
    toast.show({
      title: t("toast.exportFailedTitle"),
      description: result.error ?? t("toast.exportFailedFallback"),
      tone: "error",
      actionLabel: t("toast.viewLogsAction"),
      onAction: () => setLogDrawerOpen(true),
    });
  }
}

export async function exportCurrentRange() {
  const v = _video();
  if (!v) return;
  const start = _inTime();
  const end = _outTime();
  if (end - start < 0.05) {
    toast.show({
      title: t("toast.invalidRangeTitle"),
      description: t("toast.invalidRangeDesc"),
      tone: "warning",
    });
    return;
  }
  const active = _clips().find((c) => c.id === _selectedClipId());
  const clip: ClipSegment = active ?? {
    id: "quick",
    name: t("clips.quickName", { duration: formatDurationCompact(end - start) }),
    start,
    end,
  };
  await runExport([clip], false);
}

export async function exportSingleClip(clipId: string) {
  const clip = _clips().find((c) => c.id === clipId);
  if (!clip) return;
  await runExport([clip], false);
}

export async function exportAllClips() {
  const list = _clips();
  if (list.length === 0) {
    await exportCurrentRange();
    return;
  }
  await runExport(list, false);
}

export async function mergeExportClips() {
  const list = _clips();
  if (list.length < 2) {
    toast.show({
      title: t("toast.mergeMinClipsTitle"),
      description: t("toast.mergeMinClipsDesc"),
      tone: "warning",
    });
    return;
  }
  await runExport(list, true);
}

export function cancelActiveExport() {
  activeJob?.cancel();
}

export async function copyCurrentCommand() {
  const cmd = liveCommandPreview();
  await Clipboard.writeText(cmd);
  toast.show({
    title: t("toast.commandCopiedTitle"),
    tone: "info",
  });
}

export async function revealLastExport() {
  const last = _progress().lastOutputPath;
  if (last) {
    await revealInFileManager(last);
  }
}
