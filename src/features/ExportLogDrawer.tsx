import { List, Text, View } from "nsh";
import type { ExportLogLevel } from "../engine/types";
import {
  clearExportLogs,
  copyExportLogs,
  exportProgress,
  logDrawerOpen,
  setLogDrawerOpen,
} from "../store";
import { Badge, Button, Icon, IconButton, Tooltip } from "../ui";

function logLevelClass(level: ExportLogLevel): string {
  switch (level) {
    case "cmd":
      return "text-primary font-medium";
    case "warn":
      return "text-warning";
    case "error":
      return "text-destructive";
    default:
      return "text-foreground";
  }
}

/** Collapsible bottom drawer streaming live FFmpeg / NVEncC commands and diagnostic logs. */
export function ExportLogDrawer() {
  const prog = () => exportProgress();

  const phaseBadge = () => {
    const p = prog();
    if (p.running) return { text: "运行中", tone: "primary" as const, dot: true };
    if (p.phase === "done") return { text: "已完成", tone: "success" as const, dot: false };
    if (p.phase === "cancelled") return { text: "已取消", tone: "neutral" as const, dot: false };
    if (p.phase === "error") return { text: "出错", tone: "destructive" as const, dot: true };
    return null;
  };

  return (
    <If when={logDrawerOpen()}>
      <View
        testID="export-log-drawer"
        class="h-[196px] shrink-0 border-t border-border bg-surface"
      >
        {/* Drawer header */}
        <View class="h-9 flex-row items-center justify-between gap-2 border-b border-border px-3">
          <View class="flex-row items-center gap-2 min-w-0">
            <Icon name="terminal" size="sm" color="muted-foreground" />
            <Text role="header" class="text-xs font-semibold text-foreground">
              实时导出日志
            </Text>
            <Badge monospace>{`${prog().logEntries.length} 行`}</Badge>
            <If when={phaseBadge()}>
              {(badge) => (
                <Badge tone={badge().tone} dot={badge().dot}>
                  {badge().text}
                </Badge>
              )}
            </If>
          </View>

          <View class="flex-row items-center gap-1">
            <Button
              variant="ghost"
              size="xs"
              icon="copy"
              disabled={prog().logEntries.length === 0}
              testID="btn-copy-logs"
              onPress={copyExportLogs}
            >
              复制日志
            </Button>
            <Button
              variant="ghost"
              size="xs"
              icon="trash"
              disabled={prog().logEntries.length === 0}
              testID="btn-clear-logs"
              onPress={clearExportLogs}
            >
              清空
            </Button>
            <IconButton
              icon="x"
              size="xs"
              variant="ghost"
              accessibilityLabel="关闭导出日志"
              testID="btn-close-log-drawer"
              tooltip={<Tooltip>收起导出日志</Tooltip>}
              onPress={() => setLogDrawerOpen(false)}
            />
          </View>
        </View>

        {/* Virtualized log stream */}
        <List
          each={prog().logEntries}
          keyExtractor={(entry) => String(entry.id)}
          estimatedItemSize={22}
          maintainVisibleContentPosition={{ autoscrollToBottomThreshold: 40 }}
          class="flex-1 min-h-0 bg-muted/40"
          contentClass="px-3 py-2 gap-1"
          empty={
            <View class="flex-1 items-center justify-center py-8">
              <Text class="text-xs text-muted-foreground">
                暂无导出日志，执行截取、批量导出或合并后将实时显示引擎命令与输出。
              </Text>
            </View>
          }
        >
          {(entry) => (
            <View selectable class="flex-row items-start gap-2">
              <Text class="shrink-0 font-mono tabular-nums text-xs text-muted-foreground">
                {entry().time}
              </Text>
              <Text class={`flex-1 font-mono text-xs ${logLevelClass(entry().level)}`}>
                {entry().text}
              </Text>
            </View>
          )}
        </List>
      </View>
    </If>
  );
}
