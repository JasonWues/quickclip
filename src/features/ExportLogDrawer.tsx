import { List, Text, View } from "nsh";
import { t } from "nsh/i18n";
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
    if (p.running) return { text: t("logDrawer.running"), tone: "primary" as const, dot: true };
    if (p.phase === "done") return { text: t("logDrawer.done"), tone: "success" as const, dot: false };
    if (p.phase === "cancelled") return { text: t("logDrawer.cancelled"), tone: "neutral" as const, dot: false };
    if (p.phase === "error") return { text: t("logDrawer.error"), tone: "destructive" as const, dot: true };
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
              {t("logDrawer.title")}
            </Text>
            <Badge monospace>{t("logDrawer.lineCount", { count: prog().logEntries.length })}</Badge>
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
              {t("logDrawer.copyLogs")}
            </Button>
            <Button
              variant="ghost"
              size="xs"
              icon="trash"
              disabled={prog().logEntries.length === 0}
              testID="btn-clear-logs"
              onPress={clearExportLogs}
            >
              {t("common.clear")}
            </Button>
            <IconButton
              icon="x"
              size="xs"
              variant="ghost"
              accessibilityLabel={t("logDrawer.closeLabel")}
              testID="btn-close-log-drawer"
              tooltip={<Tooltip>{t("logDrawer.closeTooltip")}</Tooltip>}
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
                {t("logDrawer.empty")}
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
