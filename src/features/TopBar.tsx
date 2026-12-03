import { keymap, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { resolveOutputResolution } from "../engine/commands";
import { formatDurationCompact, formatFileSize } from "../engine/timecode";
import {
  appearance,
  exportProgress,
  exportSettings,
  language,
  logDrawerOpen,
  openVideoFromClipboard,
  openVideoFromDialog,
  refreshTools,
  setAppearance,
  setGalleryOpen,
  setLanguage,
  setOpenPathDialogOpen,
  setSettingsOpen,
  toggleLogDrawer,
  toolStatus,
  video,
} from "../store";
import {
  AppTitleBar,
  Badge,
  Button,
  Icon,
  IconButton,
  Menu,
  MenuItem,
  MenuSeparator,
  Submenu,
  Tooltip,
} from "../ui";

/** Custom desktop title bar displaying brand, active media metadata, and global workspace controls. */
export function TopBar() {
  const engineSummary = () => {
    const st = toolStatus();
    if (st.checking) return { text: t("topbar.detectingEngine"), tone: "neutral" as const };
    if (st.ffmpeg.available && st.nvencc.available) {
      return { text: t("topbar.ffmpegAndNvencc"), tone: "success" as const };
    }
    if (st.ffmpeg.available) {
      return {
        text:
          st.ffmpegNvencEncoders.length > 0
            ? t("topbar.ffmpegNvenc")
            : t("topbar.ffmpegReady"),
        tone: "success" as const,
      };
    }
    if (st.nvencc.available) {
      return { text: t("topbar.nvenccReady"), tone: "success" as const };
    }
    return { text: t("topbar.noEngine"), tone: "warning" as const };
  };

  const mediaSummary = () => {
    const v = video();
    if (!v) return "";
    const parts: string[] = [];
    if (v.width > 0 && v.height > 0) parts.push(`${v.width}×${v.height}`);
    if (v.fps > 0) parts.push(`${v.fps}fps`);
    if (v.videoCodec) parts.push(v.videoCodec);
    if (v.duration > 0) parts.push(formatDurationCompact(v.duration));
    if (v.fileSizeBytes > 0) parts.push(formatFileSize(v.fileSizeBytes));
    return parts.join(" · ");
  };

  return (
    <AppTitleBar>
      <View class="flex-1 flex-row items-center gap-2.5 min-w-0 overflow-hidden">
        <View class="shrink-0 flex-row items-center gap-2">
          <View class="size-6 items-center justify-center rounded-(--radius-sm) bg-primary">
            <Icon name="scissors" size="sm" color="primary-foreground" />
          </View>
          <Text class="text-sm font-semibold text-foreground">{t("app.name")}</Text>
        </View>

        <If when={video()}>
          {(v) => (
            <View class="flex-1 flex-row items-center gap-1.5 min-w-0 overflow-hidden">
              <View class="h-3.5 w-px shrink-0 bg-border" />
              <Text
                class="min-w-0 shrink truncate text-xs font-medium text-foreground"
              >
                {v().fileName}
              </Text>
              <If when={mediaSummary()}>
                <Badge monospace class="shrink-0">{mediaSummary()}</Badge>
              </If>
              <If when={v().hdrFormat}>
                {(hdr) => <Badge tone="warning" class="shrink-0">{hdr()}</Badge>}
              </If>
              <If
                when={
                  exportSettings().resolutionPreset !== "source" &&
                  exportSettings().mode !== "ffmpeg_copy"
                    ? resolveOutputResolution(exportSettings(), {
                        width: v().width,
                        height: v().height,
                      })
                    : null
                }
              >
                {(res) => (
                  <Badge tone="primary" monospace class="shrink-0">
                    {`→ ${res().displayLabel}`}
                  </Badge>
                )}
              </If>
              <If
                when={
                  exportSettings().targetSizeEnabled &&
                  exportSettings().mode !== "ffmpeg_copy"
                }
              >
                <Badge tone="primary" monospace class="shrink-0">
                  {`≤ ${exportSettings().targetSizeMb}MB`}
                </Badge>
              </If>
              <If
                when={
                  exportSettings().hdrToSdr &&
                  exportSettings().mode !== "ffmpeg_copy"
                }
              >
                <Badge tone="primary" class="shrink-0">HDR→SDR</Badge>
              </If>
            </View>
          )}
        </If>
      </View>

      <View class="shrink-0 flex-row items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          icon="folder-open"
          testID="topbar-open-video"
          tooltip={<Tooltip shortcut={keymap.label("mod+o")}>{t("topbar.openVideoTooltip")}</Tooltip>}
          onPress={openVideoFromDialog}
        >
          {t("topbar.openVideo")}
        </Button>

        <IconButton
          icon="terminal"
          size="sm"
          variant={logDrawerOpen() ? "secondary" : "ghost"}
          accessibilityLabel={t("topbar.toggleLogsLabel")}
          testID="topbar-toggle-logs"
          tooltip={
            <Tooltip shortcut={keymap.label("mod+l")}>
              {logDrawerOpen()
                ? t("topbar.collapseLogsTooltip")
                : exportProgress().logEntries.length > 0
                  ? t("topbar.viewLogsCountTooltip", {
                      count: exportProgress().logEntries.length,
                    })
                  : t("topbar.openLogsTooltip")}
            </Tooltip>
          }
          onPress={toggleLogDrawer}
        />

        <Button
          variant="ghost"
          size="sm"
          icon="settings"
          testID="topbar-settings"
          tooltip={<Tooltip shortcut={keymap.label("mod+,")}>{t("topbar.engineSettingsTooltip")}</Tooltip>}
          onPress={() => setSettingsOpen(true)}
        >
          {t("topbar.engineSettings")}
        </Button>

        <Badge tone={engineSummary().tone} dot>
          {engineSummary().text}
        </Badge>

        <Menu
          trigger={
            <IconButton
              icon="more-horizontal"
              size="sm"
              variant="ghost"
              accessibilityLabel={t("topbar.moreActionsLabel")}
              testID="topbar-more-menu"
              tooltip={<Tooltip>{t("topbar.moreActionsTooltip")}</Tooltip>}
            />
          }
        >
          <MenuItem
            icon="clipboard"
            shortcut={keymap.label("mod+v")}
            onSelect={openVideoFromClipboard}
          >
            {t("menu.pasteFromClipboard")}
          </MenuItem>
          <MenuItem
            icon="terminal"
            onSelect={() => setOpenPathDialogOpen(true)}
          >
            {t("topbar.inputPath")}
          </MenuItem>
          <MenuItem icon="refresh-cw" onSelect={() => refreshTools()}>
            {t("menu.redetectTools")}
          </MenuItem>
          <MenuSeparator />
          <Submenu label={t("language.label")} icon="globe">
            <MenuItem
              checked={language() === "system"}
              icon="monitor"
              onSelect={() => setLanguage("system")}
            >
              {t("language.system")}
            </MenuItem>
            <MenuItem
              checked={language() === "zh-CN"}
              onSelect={() => setLanguage("zh-CN")}
            >
              {t("language.zhCN")}
            </MenuItem>
            <MenuItem
              checked={language() === "en"}
              onSelect={() => setLanguage("en")}
            >
              {t("language.en")}
            </MenuItem>
          </Submenu>
          <Submenu label={t("appearance.label")} icon="palette">
            <MenuItem
              checked={appearance() === "dark"}
              icon="moon"
              onSelect={() => setAppearance("dark")}
            >
              {t("appearance.dark")}
            </MenuItem>
            <MenuItem
              checked={appearance() === "light"}
              icon="sun"
              onSelect={() => setAppearance("light")}
            >
              {t("appearance.light")}
            </MenuItem>
            <MenuItem
              checked={appearance() === "system"}
              icon="monitor"
              onSelect={() => setAppearance("system")}
            >
              {t("appearance.system")}
            </MenuItem>
          </Submenu>
          <MenuSeparator />
          <MenuItem icon="layers" onSelect={() => setGalleryOpen(true)}>
            {t("menu.viewGallery")}
          </MenuItem>
        </Menu>
      </View>
    </AppTitleBar>
  );
}
