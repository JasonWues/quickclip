import { cleanup, effect, ErrorBoundary, keymap, mount, Text, View } from "nsh";
import {
  Application,
  isAvailable as desktopAvailable,
  Menu as DesktopMenu,
  Window,
} from "nsh/desktop";
import { t } from "nsh/i18n";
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
  language,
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
  setLanguage,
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

  // Sync desktop application menu with reactive state and active locale.
  effect(() => {
    if (!desktopAvailable) return;
    const hasVideo = !!video();
    const canMerge = clips().length >= 2;
    const mode = appearance();
    const lang = language();
    DesktopMenu.setApplicationMenu([
      {
        label: t("menu.file"),
        submenu: [
          {
            label: t("menu.openVideo"),
            shortcut: "mod+o",
            onSelect: openVideoFromDialog,
          },
          {
            label: t("menu.openByPath"),
            onSelect: () => setOpenPathDialogOpen(true),
          },
          {
            label: t("menu.pasteFromClipboard"),
            onSelect: openVideoFromClipboard,
          },
          { type: "separator" },
          {
            label: t("menu.exportCurrent"),
            shortcut: "mod+e",
            disabled: !hasVideo,
            onSelect: exportCurrentRange,
          },
          {
            label: t("menu.exportAll"),
            shortcut: "mod+shift+e",
            disabled: !hasVideo,
            onSelect: exportAllClips,
          },
          {
            label: t("menu.mergeExport"),
            disabled: !hasVideo || !canMerge,
            onSelect: mergeExportClips,
          },
          { type: "separator" },
          {
            label: t("menu.engineSettings"),
            shortcut: "mod+,",
            onSelect: () => setSettingsOpen(true),
          },
          { role: "quit" },
        ],
      },
      {
        label: t("menu.edit"),
        submenu: [
          {
            label: t("menu.playPause"),
            disabled: !hasVideo,
            onSelect: togglePlayPause,
          },
          { type: "separator" },
          {
            label: t("menu.markIn"),
            disabled: !hasVideo,
            onSelect: markInAtCurrent,
          },
          {
            label: t("menu.markOut"),
            disabled: !hasVideo,
            onSelect: markOutAtCurrent,
          },
          {
            label: t("menu.addClip"),
            disabled: !hasVideo,
            onSelect: addCurrentRangeAsClip,
          },
          { type: "separator" },
          {
            label: t("menu.prevKeyframe"),
            disabled: !hasVideo,
            onSelect: jumpToPrevKeyframe,
          },
          {
            label: t("menu.nextKeyframe"),
            disabled: !hasVideo,
            onSelect: jumpToNextKeyframe,
          },
          {
            label: t("menu.snapKeyframes"),
            disabled: !hasVideo,
            onSelect: snapRangeToKeyframes,
          },
        ],
      },
      {
        label: t("menu.view"),
        submenu: [
          {
            label: t("appearance.darkMode"),
            checked: mode === "dark",
            onSelect: () => setAppearance("dark"),
          },
          {
            label: t("appearance.lightMode"),
            checked: mode === "light",
            onSelect: () => setAppearance("light"),
          },
          {
            label: t("appearance.system"),
            checked: mode === "system",
            onSelect: () => setAppearance("system"),
          },
          { type: "separator" },
          {
            label: t("language.system"),
            checked: lang === "system",
            onSelect: () => setLanguage("system"),
          },
          {
            label: t("language.zhCN"),
            checked: lang === "zh-CN",
            onSelect: () => setLanguage("zh-CN"),
          },
          {
            label: t("language.en"),
            checked: lang === "en",
            onSelect: () => setLanguage("en"),
          },
          { type: "separator" },
          {
            label: t("menu.liveExportLog"),
            shortcut: "mod+l",
            checked: logDrawerOpen(),
            onSelect: toggleLogDrawer,
          },
          {
            label: t("menu.redetectTools"),
            onSelect: () => refreshTools(),
          },
          {
            label: t("menu.viewGallery"),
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
      title={t("app.windowTitle")}
      defaultSize={{ width: 1280, height: 800 }}
      minSize={{ width: 920, height: 620 }}
      titleBar={{ style: "hidden", height: 40 }}
      restoreBounds
    >
      <ErrorBoundary
        fallback={(err, reset) => (
          <View class="flex-1 items-center justify-center gap-3 bg-background p-6">
            <Text class="text-base font-semibold text-foreground">
              {t("app.errorTitle")}
            </Text>
            <Text class="max-w-lg text-center font-mono text-xs text-destructive">
              {err instanceof Error ? err.message : String(err)}
            </Text>
            <Button variant="primary" onPress={reset}>
              {t("app.reloadWorkbench")}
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
