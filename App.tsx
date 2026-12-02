import { cleanup, effect, ErrorBoundary, keymap, mount, Text, View } from "nsh";
import {
  Application,
  isAvailable as desktopAvailable,
  Menu as DesktopMenu,
  Window,
} from "nsh/desktop";
import {
  OpenPathDialog,
  RenameClipDialog,
  SettingsDialog,
} from "./src/features/Dialogs";
import { ExportLogDrawer } from "./src/features/ExportLogDrawer";
import { RightInspector } from "./src/features/RightInspector";
import { TimelineDeck } from "./src/features/TimelineDeck";
import { TopBar } from "./src/features/TopBar";
import { VideoStage } from "./src/features/VideoStage";
import {
  addCurrentRangeAsClip,
  appearance,
  exportAllClips,
  exportCurrentRange,
  galleryOpen,
  initializeApp,
  inTime,
  jumpToNextKeyframe,
  jumpToPrevKeyframe,
  loadVideoPath,
  logDrawerOpen,
  markInAtCurrent,
  markOutAtCurrent,
  mergeExportClips,
  openVideoFromClipboard,
  openVideoFromDialog,
  outTime,
  refreshTools,
  seekTo,
  setAppearance,
  setGalleryOpen,
  setOpenPathDialogOpen,
  setSettingsOpen,
  snapRangeToKeyframes,
  stepFrames,
  stepSeconds,
  toggleLogDrawer,
  togglePlayPause,
  video,
  clips,
} from "./src/store";
import {
  Button,
  GalleryDialog,
  ResizableGroup,
  ResizablePane,
  ToastHost,
} from "./src/ui";

function Workbench() {
  // Hydrate saved preferences and detect system ffmpeg / ffprobe / NVEncC on startup.
  effect(() => {
    initializeApp();
  });

  // Listen for OS file-open events on desktop.
  effect(() => {
    if (!desktopAvailable) return;
    const stop = Application.on("openFiles", ({ paths }) => {
      if (paths.length > 0) {
        loadVideoPath(paths[0]);
      }
    });
    cleanup(stop);
  });

  // Sync desktop application menu with reactive state.
  effect(() => {
    if (!desktopAvailable) return;
    const hasVideo = !!video();
    const canMerge = clips().length >= 2;
    const mode = appearance();
    DesktopMenu.setApplicationMenu([
      {
        label: "文件",
        submenu: [
          {
            label: "打开视频…",
            shortcut: "mod+o",
            onSelect: openVideoFromDialog,
          },
          {
            label: "通过路径打开…",
            onSelect: () => setOpenPathDialogOpen(true),
          },
          {
            label: "从剪贴板粘贴视频",
            onSelect: openVideoFromClipboard,
          },
          { type: "separator" },
          {
            label: "立即截取当前片段",
            shortcut: "mod+e",
            disabled: !hasVideo,
            onSelect: exportCurrentRange,
          },
          {
            label: "批量导出全部片段",
            shortcut: "mod+shift+e",
            disabled: !hasVideo,
            onSelect: exportAllClips,
          },
          {
            label: "合并导出为一个文件",
            disabled: !hasVideo || !canMerge,
            onSelect: mergeExportClips,
          },
          { type: "separator" },
          {
            label: "引擎与路径设置…",
            shortcut: "mod+,",
            onSelect: () => setSettingsOpen(true),
          },
          { role: "quit" },
        ],
      },
      {
        label: "剪辑",
        submenu: [
          {
            label: "播放 / 暂停",
            disabled: !hasVideo,
            onSelect: togglePlayPause,
          },
          { type: "separator" },
          {
            label: "设为入点 (I)",
            disabled: !hasVideo,
            onSelect: markInAtCurrent,
          },
          {
            label: "设为出点 (O)",
            disabled: !hasVideo,
            onSelect: markOutAtCurrent,
          },
          {
            label: "加入片段队列 (M)",
            disabled: !hasVideo,
            onSelect: addCurrentRangeAsClip,
          },
          { type: "separator" },
          {
            label: "跳至上一关键帧 (Alt+←)",
            disabled: !hasVideo,
            onSelect: jumpToPrevKeyframe,
          },
          {
            label: "跳至下一关键帧 (Alt+→)",
            disabled: !hasVideo,
            onSelect: jumpToNextKeyframe,
          },
          {
            label: "吸附入出点至关键帧 (K)",
            disabled: !hasVideo,
            onSelect: snapRangeToKeyframes,
          },
        ],
      },
      {
        label: "视图",
        submenu: [
          {
            label: "深色外观",
            checked: mode === "dark",
            onSelect: () => setAppearance("dark"),
          },
          {
            label: "浅色外观",
            checked: mode === "light",
            onSelect: () => setAppearance("light"),
          },
          {
            label: "跟随系统",
            checked: mode === "system",
            onSelect: () => setAppearance("system"),
          },
          { type: "separator" },
          {
            label: "实时导出日志",
            shortcut: "mod+l",
            checked: logDrawerOpen(),
            onSelect: toggleLogDrawer,
          },
          {
            label: "重新检测 FFmpeg / NVEncC",
            onSelect: () => refreshTools(),
          },
          {
            label: "查看 UI 组件库…",
            onSelect: () => setGalleryOpen(true),
          },
        ],
      },
    ]);
  });

  // Global and editing-safe keyboard shortcuts.
  keymap.bind({
    "mod+o": () => openVideoFromDialog(),
    "mod+e": () => exportCurrentRange(),
    "mod+shift+e": () => exportAllClips(),
    "mod+l": () => toggleLogDrawer(),
    "mod+,": () => setSettingsOpen(true),
  });

  keymap.bind(
    "space",
    () => togglePlayPause(),
    { when: "notEditing", overFocused: "pointer" },
  );

  keymap.bind(
    {
      "mod+v": () => openVideoFromClipboard(),
      i: () => markInAtCurrent(),
      o: () => markOutAtCurrent(),
      m: () => addCurrentRangeAsClip(),
      k: () => snapRangeToKeyframes(),
      "[": () => seekTo(inTime()),
      "]": () => seekTo(outTime()),
    },
    { when: "notEditing" },
  );

  keymap.bind(
    {
      left: () => stepSeconds(-1),
      right: () => stepSeconds(1),
      "shift+left": () => stepFrames(-1),
      "shift+right": () => stepFrames(1),
      "alt+left": () => jumpToPrevKeyframe(),
      "alt+right": () => jumpToNextKeyframe(),
    },
    { when: "notEditing", repeat: true },
  );

  return (
    <View class="flex-1 min-h-0 bg-background">
      <TopBar />

      <ResizableGroup axis="horizontal" class="flex-1 min-h-0">
        <ResizablePane minSize={520} class="flex-1 min-w-0 min-h-0 overflow-hidden">
          <View class="flex-1 min-h-0 gap-3 p-3">
            <VideoStage />
            <TimelineDeck />
          </View>
        </ResizablePane>

        <ResizablePane
          size={360}
          minSize={300}
          maxSize={480}
          fixed
          class="min-h-0 border-l border-border"
        >
          <RightInspector />
        </ResizablePane>
      </ResizableGroup>

      <ExportLogDrawer />

      <SettingsDialog />
      <RenameClipDialog />
      <OpenPathDialog />
      <GalleryDialog open={galleryOpen()} onOpenChange={setGalleryOpen} />
      <ToastHost />
    </View>
  );
}

function App() {
  return (
    <Window
      id="main"
      title="快剪 — QuickClip"
      defaultSize={{ width: 1280, height: 800 }}
      minSize={{ width: 920, height: 620 }}
      titleBar={{ style: "hidden", height: 40 }}
      restoreBounds
    >
      <ErrorBoundary
        fallback={(err, reset) => (
          <View class="flex-1 items-center justify-center gap-3 bg-background p-6">
            <Text class="text-base font-semibold text-foreground">
              界面出现意外错误
            </Text>
            <Text class="max-w-lg text-center font-mono text-xs text-destructive">
              {err instanceof Error ? err.message : String(err)}
            </Text>
            <Button variant="primary" onPress={reset}>
              重新加载工作台
            </Button>
          </View>
        )}
      >
        <Workbench />
      </ErrorBoundary>
    </Window>
  );
}

mount(App);
