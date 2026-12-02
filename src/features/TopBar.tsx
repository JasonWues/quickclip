import { keymap, Text, View } from "nsh";
import { resolveOutputResolution } from "../engine/commands";
import { formatDurationCompact, formatFileSize } from "../engine/timecode";
import {
  appearance,
  exportProgress,
  exportSettings,
  logDrawerOpen,
  openVideoFromClipboard,
  openVideoFromDialog,
  refreshTools,
  setAppearance,
  setGalleryOpen,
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
    if (st.checking) return { text: "检测引擎…", tone: "neutral" as const };
    if (st.ffmpeg.available && st.nvencc.available) {
      return { text: "FFmpeg + NVEncC", tone: "success" as const };
    }
    if (st.ffmpeg.available) {
      return {
        text:
          st.ffmpegNvencEncoders.length > 0 ? "FFmpeg (NVENC)" : "FFmpeg 就绪",
        tone: "success" as const,
      };
    }
    if (st.nvencc.available) {
      return { text: "NVEncC 就绪", tone: "success" as const };
    }
    return { text: "未检测到引擎", tone: "warning" as const };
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
          <Text class="text-sm font-semibold text-foreground">快剪</Text>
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
          tooltip={<Tooltip shortcut={keymap.label("mod+o")}>打开本地视频</Tooltip>}
          onPress={openVideoFromDialog}
        >
          打开视频…
        </Button>

        <IconButton
          icon="terminal"
          size="sm"
          variant={logDrawerOpen() ? "secondary" : "ghost"}
          accessibilityLabel="切换实时导出日志"
          testID="topbar-toggle-logs"
          tooltip={
            <Tooltip shortcut={keymap.label("mod+l")}>
              {logDrawerOpen()
                ? "收起实时导出日志"
                : exportProgress().logEntries.length > 0
                  ? `查看实时导出日志（${exportProgress().logEntries.length} 行）`
                  : "打开实时导出日志"}
            </Tooltip>
          }
          onPress={toggleLogDrawer}
        />

        <Button
          variant="ghost"
          size="sm"
          icon="settings"
          testID="topbar-settings"
          tooltip={<Tooltip shortcut={keymap.label("mod+,")}>引擎与路径设置</Tooltip>}
          onPress={() => setSettingsOpen(true)}
        >
          引擎设置…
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
              accessibilityLabel="更多操作"
              testID="topbar-more-menu"
              tooltip={<Tooltip>更多操作与外观</Tooltip>}
            />
          }
        >
          <MenuItem
            icon="clipboard"
            shortcut={keymap.label("mod+v")}
            onSelect={openVideoFromClipboard}
          >
            从剪贴板粘贴视频
          </MenuItem>
          <MenuItem
            icon="terminal"
            onSelect={() => setOpenPathDialogOpen(true)}
          >
            输入视频路径…
          </MenuItem>
          <MenuItem icon="refresh-cw" onSelect={() => refreshTools()}>
            重新检测 FFmpeg / NVEncC
          </MenuItem>
          <MenuSeparator />
          <Submenu label="外观主题" icon="palette">
            <MenuItem
              checked={appearance() === "dark"}
              icon="moon"
              onSelect={() => setAppearance("dark")}
            >
              深色
            </MenuItem>
            <MenuItem
              checked={appearance() === "light"}
              icon="sun"
              onSelect={() => setAppearance("light")}
            >
              浅色
            </MenuItem>
            <MenuItem
              checked={appearance() === "system"}
              icon="monitor"
              onSelect={() => setAppearance("system")}
            >
              跟随系统
            </MenuItem>
          </Submenu>
          <MenuSeparator />
          <MenuItem icon="layers" onSelect={() => setGalleryOpen(true)}>
            查看 UI 组件库…
          </MenuItem>
        </Menu>
      </View>
    </AppTitleBar>
  );
}
