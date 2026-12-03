import { effect, keymap, List, Scroll, signal, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { resolveOutputResolution } from "../engine/commands";
import {
  formatDurationCompact,
  formatTimecode,
} from "../engine/timecode";
import type {
  AudioMode,
  ContainerFormat,
  EngineMode,
  FfmpegVideoCodec,
  FileConflictPolicy,
  HdrInputTransfer,
  HdrTonemapAlgorithm,
  NvencCodec,
  NvencRateControl,
  OutputResolutionPreset,
} from "../engine/types";
import {
  addCurrentRangeAsClip,
  browseOutputFolder,
  cancelActiveExport,
  clearClips,
  clips,
  copyCurrentCommand,
  duplicateClip,
  exportAllClips,
  exportProgress,
  exportSettings,
  exportSingleClip,
  inspectorTab,
  liveCommandPreview,
  logDrawerOpen,
  mergeExportClips,
  removeClip,
  revealLastExport,
  seekTo,
  selectClip,
  selectedClipId,
  selectionDuration,
  setHdrToSdr,
  setInspectorTab,
  setOutputResolution,
  setRenamingClipId,
  setSettingsOpen,
  setTargetSizeEnabled,
  targetBitratePreview,
  toggleLogDrawer,
  toolStatus,
  totalClipsDuration,
  updateExportSettings,
  video,
} from "../store";
import {
  Badge,
  Button,
  confirmAction,
  Empty,
  Field,
  Icon,
  IconButton,
  Menu,
  MenuItem,
  MenuSeparator,
  ProgressBar,
  SectionHeader,
  SegmentedControl,
  Select,
  Separator,
  Slider,
  Surface,
  Switch,
  Tab,
  Tabs,
  Tooltip,
} from "../ui";

/** Right-side inspector switching between the Clip Queue and Engine Configuration. */
export function RightInspector() {
  return (
    <View class="flex-1 min-h-0 bg-sidebar">
      <View class="border-b border-border p-3">
        <Tabs accessibilityLabel={t("clips.tabsLabel")}>
          <Tab
            selected={inspectorTab() === "clips"}
            onPress={() => setInspectorTab("clips")}
            icon="layers"
            badge={clips().length > 0 ? String(clips().length) : undefined}
            testID="tab-clips"
          >
            {t("clips.tabClips")}
          </Tab>
          <Tab
            selected={inspectorTab() === "engine"}
            onPress={() => setInspectorTab("engine")}
            icon="sliders"
            testID="tab-engine"
          >
            {t("clips.tabEngine")}
          </Tab>
        </Tabs>
      </View>

      <If when={inspectorTab() === "clips"}>
        <ClipsPanel />
      </If>
      <If when={inspectorTab() === "engine"}>
        <EnginePanel />
      </If>

      {/* Live Export Progress Card — visible across both Clips and Engine tabs */}
      <If when={exportProgress().phase !== "idle"}>
        <View class="border-t border-border bg-sidebar p-3">
          <ExportProgressCard />
        </View>
      </If>
    </View>
  );
}

function ClipsPanel() {
  const handleClearAll = async () => {
    const ok = await confirmAction({
      title: t("clips.clearConfirmTitle", { count: clips().length }),
      description: t("clips.clearConfirmDesc"),
      confirmLabel: t("clips.clearConfirmButton"),
      destructive: true,
    });
    if (ok) clearClips();
  };

  return (
    <View class="flex-1 min-h-0">
      <View class="flex-row items-center justify-between border-b border-border px-3 py-2">
        <View class="flex-row items-center gap-2">
          <Text class="text-xs font-medium text-muted-foreground">
            {clips().length > 0
              ? t("clips.summaryCount", {
                  count: clips().length,
                  duration: formatDurationCompact(totalClipsDuration()),
                })
              : t("clips.summaryEmpty")}
          </Text>
        </View>
        <If when={clips().length > 0}>
          <Button variant="ghost" size="xs" onPress={handleClearAll}>
            {t("common.clear")}
          </Button>
        </If>
      </View>

      {/* Virtualized list of clips (no per-row signals; state keyed by id in store) */}
      <List
        each={clips()}
        keyExtractor={(clip) => clip.id}
        estimatedItemSize={76}
        class="flex-1 min-h-0"
        contentClass="p-3 gap-2"
        empty={
          <Empty
            icon="scissors"
            title={t("clips.emptyTitle")}
            description={t("clips.emptyDesc")}
            action={
              <If when={video()}>
                <Button
                  variant="secondary"
                  size="sm"
                  icon="plus"
                  onPress={addCurrentRangeAsClip}
                >
                  {t("clips.addCurrentSelection")}
                </Button>
              </If>
            }
          />
        }
      >
        {(clip, index) => {
          const isSelected = () => selectedClipId() === clip().id;
          return (
            <View
              testID={`clip-row-${clip().id}`}
              onPress={() => selectClip(clip().id)}
              class={`rounded-(--radius) border p-2.5 transition-colors duration-120 ease-out motion-reduce:transition-none ${
                isSelected()
                  ? "border-primary bg-accent"
                  : "border-border bg-card hover:bg-accent/50 active:bg-accent/80"
              }`}
            >
              <View class="flex-row items-center justify-between gap-2">
                <View class="flex-1 flex-row items-center gap-2 min-w-0">
                  <View
                    class={`size-5 items-center justify-center rounded-(--radius-sm) ${
                      isSelected() ? "bg-primary" : "bg-muted"
                    }`}
                  >
                    <Text
                      class={`font-mono tabular-nums text-xs font-semibold ${
                        isSelected()
                          ? "text-primary-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      {index() + 1}
                    </Text>
                  </View>
                  <Text
                    class="flex-1 truncate text-sm font-medium text-foreground"
                  >
                    {clip().name}
                  </Text>
                </View>

                <View class="flex-row items-center gap-1">
                  <IconButton
                    icon="download"
                    size="xs"
                    variant="ghost"
                    disabled={exportProgress().running}
                    accessibilityLabel={t("clips.exportClipLabel", { name: clip().name })}
                    tooltip={<Tooltip>{t("clips.exportSingleTooltip")}</Tooltip>}
                    onPress={() => exportSingleClip(clip().id)}
                  />
                  <Menu
                    trigger={
                      <IconButton
                        icon="more-horizontal"
                        size="xs"
                        variant="ghost"
                        accessibilityLabel={t("clips.moreClipLabel", { name: clip().name })}
                      />
                    }
                  >
                    <MenuItem
                      icon="edit"
                      onSelect={() => setRenamingClipId(clip().id)}
                    >
                      {t("clips.rename")}
                    </MenuItem>
                    <MenuItem
                      icon="copy"
                      onSelect={() => duplicateClip(clip().id)}
                    >
                      {t("clips.duplicate")}
                    </MenuItem>
                    <MenuItem
                      icon="bracket-left"
                      onSelect={() => seekTo(clip().start)}
                    >
                      {t("clips.jumpToIn")}
                    </MenuItem>
                    <MenuItem
                      icon="bracket-right"
                      onSelect={() => seekTo(clip().end)}
                    >
                      {t("clips.jumpToOut")}
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem
                      icon="trash"
                      destructive
                      onSelect={() => removeClip(clip().id)}
                    >
                      {t("clips.deleteClip")}
                    </MenuItem>
                  </Menu>
                </View>
              </View>

              <View class="mt-1.5 flex-row items-center justify-between gap-2 ps-7">
                <Text class="font-mono tabular-nums text-xs text-muted-foreground">
                  {`${formatTimecode(clip().start)} → ${formatTimecode(clip().end)}`}
                </Text>
                <Badge monospace>
                  {formatDurationCompact(clip().end - clip().start)}
                </Badge>
              </View>
            </View>
          );
        }}
      </List>

      {/* Sticky Batch & Merge Export Footer */}
      <View class="gap-2 border-t border-border bg-surface p-3">
        <Button
          variant="primary"
          size="md"
          icon="download"
          disabled={!video() || exportProgress().running}
          loading={exportProgress().running}
          testID="btn-export-all"
          tooltip={
            <Tooltip shortcut={keymap.label("mod+shift+e")}>
              {clips().length > 0
                ? t("clips.exportAllTooltip")
                : t("clips.exportCurrentTooltip")}
            </Tooltip>
          }
          onPress={exportAllClips}
        >
          {clips().length > 0
            ? t("clips.exportAll", { count: clips().length })
            : t("clips.exportCurrentSelection")}
        </Button>

        <Button
          variant="outline"
          size="sm"
          icon="layers"
          disabled={!video() || clips().length < 2 || exportProgress().running}
          testID="btn-merge-export"
          onPress={mergeExportClips}
        >
          {t("clips.mergeExport")}
        </Button>
      </View>
    </View>
  );
}

function ExportProgressCard() {
  const prog = () => exportProgress();

  const statusText = () => {
    const p = prog();
    if (p.phase === "clipping") {
      return t("progress.clipping", {
        current: p.currentIndex + 1,
        total: p.totalCount,
        name: p.currentClipName,
      });
    }
    if (p.phase === "merging") return t("progress.merging");
    if (p.phase === "done") return t("progress.done");
    if (p.phase === "cancelled") return t("progress.cancelled");
    if (p.phase === "error") return t("progress.error");
    return "";
  };

  const metricsText = () => {
    const p = prog();
    const parts: string[] = [`${Math.round(p.percent)}%`];
    if (p.speed) parts.push(p.speed);
    if (p.fps) parts.push(p.fps);
    if (p.eta) parts.push(t("progress.eta", { eta: p.eta }));
    if (!p.running && p.skippedCount > 0) {
      parts.push(t("progress.skipped", { count: p.skippedCount }));
    }
    return parts.join(" · ");
  };

  return (
    <Surface elevated class="gap-2">
      <View class="flex-row items-center justify-between gap-2">
        <Text class="flex-1 truncate text-xs font-medium text-foreground">
          {statusText()}
        </Text>
        <View class="flex-row items-center gap-1">
          <Button
            variant={logDrawerOpen() ? "secondary" : "ghost"}
            size="xs"
            icon="terminal"
            testID="btn-toggle-log-card"
            onPress={toggleLogDrawer}
          >
            {logDrawerOpen()
              ? t("progress.collapseLog")
              : prog().logEntries.length > 0
                ? t("progress.logCount", { count: prog().logEntries.length })
                : t("progress.log")}
          </Button>
          <If when={prog().running}>
            <Button variant="danger" size="xs" onPress={cancelActiveExport}>
              {t("common.cancel")}
            </Button>
          </If>
          <If when={!prog().running && prog().phase === "done" && prog().lastOutputPath}>
            <Button
              variant="outline"
              size="xs"
              icon="external-link"
              onPress={revealLastExport}
            >
              {t("progress.openFolder")}
            </Button>
          </If>
        </View>
      </View>

      <ProgressBar
        value={prog().percent}
        indeterminate={prog().running && prog().percent <= 0}
        accessibilityLabel={t("progress.barLabel")}
      />

      <If when={prog().running || prog().phase === "done"}>
        <Text class="font-mono tabular-nums text-xs text-muted-foreground">
          {metricsText()}
        </Text>
      </If>

      <If when={prog().errorMessage}>
        {(err) => (
          <Text class="line-clamp-3 text-xs text-destructive">
            {err()}
          </Text>
        )}
      </If>
    </Surface>
  );
}

function EnginePanel() {
  const st = () => exportSettings();
  const tools = () => toolStatus();
  const targetSizeDraft = signal(String(exportSettings().targetSizeMb));
  const editingTargetSize = signal(false);

  effect(() => {
    const mb = exportSettings().targetSizeMb;
    if (!editingTargetSize()) {
      targetSizeDraft.set(String(mb));
    }
  });

  const commitTargetSizeDraft = () => {
    editingTargetSize.set(false);
    const parsed = Number(targetSizeDraft().trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      const clamped = Math.round(Math.max(0.5, Math.min(50_000, parsed)) * 10) / 10;
      updateExportSettings({ targetSizeMb: clamped });
      targetSizeDraft.set(String(clamped));
    } else {
      targetSizeDraft.set(String(exportSettings().targetSizeMb));
    }
  };

  const presetTargetValue = () => {
    const mb = st().targetSizeMb;
    if (mb === 8 || mb === 25 || mb === 50 || mb === 100) return String(mb);
    return "";
  };

  const conflictPolicyHelp = () => {
    switch (st().conflictPolicy) {
      case "overwrite":
        return t("engine.conflictOverwriteHelp");
      case "skip":
        return t("engine.conflictSkipHelp");
      default:
        return t("engine.conflictRenameHelp");
    }
  };

  const isNvencCodec = () => st().ffmpegCodec.endsWith("_nvenc");

  const ffmpegPresetOptions = () =>
    isNvencCodec()
      ? [
          { value: "p1", label: t("engine.presetFastest", { name: "p1" }) },
          { value: "p2", label: t("engine.presetVeryFast", { name: "p2" }) },
          { value: "p3", label: t("engine.presetFaster", { name: "p3" }) },
          { value: "p4", label: t("engine.presetBalanced", { name: "p4" }) },
          { value: "p5", label: t("engine.presetHigher", { name: "p5" }) },
          { value: "p6", label: t("engine.presetHigh", { name: "p6" }) },
          { value: "p7", label: t("engine.presetHighest", { name: "p7" }) },
        ]
      : [
          { value: "ultrafast", label: t("engine.presetFastest", { name: "ultrafast" }) },
          { value: "veryfast", label: t("engine.presetVeryFast", { name: "veryfast" }) },
          { value: "fast", label: t("engine.presetFaster", { name: "fast" }) },
          { value: "medium", label: t("engine.presetBalanced", { name: "medium" }) },
          { value: "slow", label: t("engine.presetHigh", { name: "slow" }) },
        ];

  const nvencPresetOptions = () => [
    { value: "P1", label: t("engine.presetFastest", { name: "P1" }) },
    { value: "P2", label: t("engine.presetVeryFast", { name: "P2" }) },
    { value: "P3", label: t("engine.presetFaster", { name: "P3" }) },
    { value: "P4", label: t("engine.presetBalanced", { name: "P4" }) },
    { value: "P5", label: t("engine.presetHigher", { name: "P5" }) },
    { value: "P6", label: t("engine.presetHigh", { name: "P6" }) },
    { value: "P7", label: t("engine.presetHighest", { name: "P7" }) },
  ];

  return (
    <Scroll class="flex-1 min-h-0" contentClass="p-3 gap-4">
      {/* Mode Selector */}
      <View class="gap-2">
        <SectionHeader title={t("engine.modeSection")} />
        <SegmentedControl<EngineMode>
          accessibilityLabel={t("engine.modeSelectLabel")}
          value={st().mode}
          onChange={(mode) => updateExportSettings({ mode })}
          options={[
            { value: "ffmpeg_copy", label: t("engine.modeCopy"), icon: "zap" },
            { value: "ffmpeg_encode", label: t("engine.modeEncode"), icon: "cpu" },
            { value: "nvencc", label: t("engine.modeNvencc"), icon: "film" },
          ]}
        />

        <If when={st().mode === "ffmpeg_copy"}>
          <Text class="text-xs text-muted-foreground">
            {t("engine.modeCopyDesc")}
          </Text>
        </If>
        <If when={st().mode === "ffmpeg_encode"}>
          <Text class="text-xs text-muted-foreground">
            {t("engine.modeEncodeDesc")}
          </Text>
        </If>
        <If when={st().mode === "nvencc"}>
          <View class="gap-1.5">
            <Text class="text-xs text-muted-foreground">
              {t("engine.modeNvenccDesc")}
            </Text>
            <If when={!tools().checking && !tools().nvencc.available}>
              <Surface class="flex-row items-center justify-between gap-2 border-warning/40 bg-warning/10">
                <Text class="flex-1 text-xs text-warning">
                  {t("engine.nvenccMissingWarn")}
                </Text>
                <Button
                  variant="outline"
                  size="xs"
                  onPress={() => setSettingsOpen(true)}
                >
                  {t("engine.specifyPath")}
                </Button>
              </Surface>
            </If>
          </View>
        </If>
      </View>

      <Separator />

      {/* Mode-specific parameters */}
      <If when={st().mode === "ffmpeg_copy"}>
        <View class="gap-3">
          <SectionHeader title={t("engine.copyOptionsSection")} />
          <Switch
            checked={st().accurateCopySeek}
            onChange={(accurateCopySeek) =>
              updateExportSettings({ accurateCopySeek })
            }
            label={t("engine.accurateCopySeekLabel")}
            description={t("engine.accurateCopySeekDesc")}
          />
        </View>
      </If>

      <If when={st().mode === "ffmpeg_encode"}>
        <View class="gap-3">
          <SectionHeader
            title={t("engine.ffmpegParamsSection")}
            meta={
              tools().ffmpegNvencEncoders.length > 0
                ? t("engine.nvencDetected")
                : undefined
            }
          />
          <View class="gap-1.5">
            <Text class="text-xs font-medium text-foreground">{t("engine.videoEncoder")}</Text>
            <Select
              accessibilityLabel={t("engine.ffmpegEncoderLabel")}
              value={st().ffmpegCodec}
              onChange={(v) =>
                updateExportSettings({ ffmpegCodec: v as FfmpegVideoCodec })
              }
              options={[
                { value: "h264_nvenc", label: t("engine.codecH264Nvenc") },
                { value: "hevc_nvenc", label: t("engine.codecHevcNvenc") },
                { value: "av1_nvenc", label: t("engine.codecAv1Nvenc") },
                { value: "libx264", label: t("engine.codecLibx264") },
                { value: "libx265", label: t("engine.codecLibx265") },
              ]}
            />
          </View>

          <View class="gap-1.5">
            <Text class="text-xs font-medium text-foreground">{t("engine.encodingPreset")}</Text>
            <Select
              accessibilityLabel={t("engine.ffmpegPresetLabel")}
              value={st().ffmpegPreset}
              onChange={(ffmpegPreset) => updateExportSettings({ ffmpegPreset })}
              options={ffmpegPresetOptions()}
            />
          </View>

          <View class="gap-1.5">
            <View class="flex-row items-center justify-between">
              <Text class="text-xs font-medium text-foreground">
                {isNvencCodec() ? t("engine.qualityCq") : t("engine.qualityCrf")}
              </Text>
              <Badge monospace>
                {st().targetSizeEnabled
                  ? t("engine.overriddenByTargetSize")
                  : String(Math.round(st().ffmpegQuality))}
              </Badge>
            </View>
            <Slider
              value={st().ffmpegQuality}
              min={14}
              max={34}
              step={1}
              disabled={st().targetSizeEnabled}
              accessibilityLabel={t("engine.ffmpegQualityLabel")}
              onChange={(v) => {
                if (typeof v === "number") {
                  updateExportSettings({ ffmpegQuality: v });
                }
              }}
            />
            <Text class="text-xs text-muted-foreground">
              {st().targetSizeEnabled
                ? t("engine.targetSizeOverrideHint")
                : t("engine.qualityHint")}
            </Text>
          </View>
        </View>
      </If>

      <If when={st().mode === "nvencc"}>
        <View class="gap-3">
          <SectionHeader title={t("engine.nvenccParamsSection")} />
          <View class="gap-1.5">
            <Text class="text-xs font-medium text-foreground">{t("engine.videoCodecFormat")}</Text>
            <Select
              accessibilityLabel={t("engine.nvenccCodecLabel")}
              value={st().nvencCodec}
              onChange={(v) =>
                updateExportSettings({ nvencCodec: v as NvencCodec })
              }
              options={[
                { value: "h264", label: t("engine.nvenccCodecH264") },
                { value: "hevc", label: t("engine.nvenccCodecHevc") },
                { value: "av1", label: t("engine.nvenccCodecAv1") },
              ]}
            />
          </View>

          <View class="gap-1.5">
            <Text class="text-xs font-medium text-foreground">{t("engine.qualityPreset")}</Text>
            <Select
              accessibilityLabel={t("engine.nvenccPresetLabel")}
              value={st().nvencPreset}
              onChange={(nvencPreset) => updateExportSettings({ nvencPreset })}
              options={nvencPresetOptions()}
            />
          </View>

          <View class="gap-1.5">
            <Text class="text-xs font-medium text-foreground">{t("engine.rateControl")}</Text>
            <SegmentedControl<NvencRateControl>
              accessibilityLabel={t("engine.nvenccRateControlLabel")}
              value={st().nvencRateControl}
              disabled={st().targetSizeEnabled}
              onChange={(nvencRateControl) =>
                updateExportSettings({ nvencRateControl })
              }
              options={[
                { value: "vbr", label: t("engine.rateVbr") },
                { value: "cqp", label: t("engine.rateCqp") },
              ]}
            />
          </View>

          <View class="gap-1.5">
            <View class="flex-row items-center justify-between">
              <Text class="text-xs font-medium text-foreground">
                {st().nvencRateControl === "cqp"
                  ? t("engine.cqpValue")
                  : t("engine.vbrQualityValue")}
              </Text>
              <Badge monospace>
                {st().targetSizeEnabled
                  ? t("engine.overriddenByTargetSize")
                  : String(Math.round(st().nvencQuality))}
              </Badge>
            </View>
            <Slider
              value={st().nvencQuality}
              min={14}
              max={34}
              step={1}
              disabled={st().targetSizeEnabled}
              accessibilityLabel={t("engine.nvenccQualityLabel")}
              onChange={(v) => {
                if (typeof v === "number") {
                  updateExportSettings({ nvencQuality: v });
                }
              }}
            />
          </View>

          <Switch
            checked={st().nvencHwDecode}
            onChange={(nvencHwDecode) => updateExportSettings({ nvencHwDecode })}
            label={t("engine.nvenccHwDecodeLabel")}
            description={t("engine.nvenccHwDecodeDesc")}
          />
        </View>
      </If>

      <Separator />

      {/* Target File Size Compression Section */}
      <View class="gap-3">
        <SectionHeader
          title={t("engine.targetSizeSection")}
          trailing={
            <If when={st().mode !== "ffmpeg_copy" ? targetBitratePreview() : null}>
              {(plan) => (
                <Badge
                  tone={plan().tooTight ? "warning" : "primary"}
                  monospace
                >
                  {`≈ ${plan().videoBitrateKbps} kbps`}
                </Badge>
              )}
            </If>
          }
        />

        <Switch
          testID="switch-target-size"
          checked={st().targetSizeEnabled}
          onChange={setTargetSizeEnabled}
          label={t("engine.targetSizeSwitchLabel")}
          description={t("engine.targetSizeSwitchDesc")}
        />

        <If when={st().targetSizeEnabled && st().mode === "ffmpeg_copy"}>
          <Surface class="flex-row items-center justify-between gap-2 border-warning/40 bg-warning/10">
            <Text class="flex-1 text-xs text-warning">
              {t("engine.targetSizeCopyWarn")}
            </Text>
            <Button
              variant="outline"
              size="xs"
              onPress={() => updateExportSettings({ mode: "ffmpeg_encode" })}
            >
              {t("engine.switchToEncode")}
            </Button>
          </Surface>
        </If>

        <If when={st().targetSizeEnabled && st().mode !== "ffmpeg_copy"}>
          <View class="gap-2.5 rounded-(--radius) border border-border bg-surface p-2.5">
            <View class="gap-1.5">
              <Text class="text-xs font-medium text-foreground">
                {t("engine.targetSizePresetsTitle")}
              </Text>
              <SegmentedControl
                accessibilityLabel={t("engine.targetSizePresetsLabel")}
                value={presetTargetValue()}
                onChange={(v) => {
                  const n = Number(v);
                  if (Number.isFinite(n) && n > 0) {
                    updateExportSettings({ targetSizeMb: n });
                  }
                }}
                options={[
                  { value: "8", label: "8 MB" },
                  { value: "25", label: "25 MB" },
                  { value: "50", label: "50 MB" },
                  { value: "100", label: "100 MB" },
                ]}
              />
            </View>

            <Field
              label={t("engine.targetSizeFieldLabel")}
              size="sm"
              monospace
              testID="input-target-size-mb"
              placeholder={t("engine.targetSizePlaceholder")}
              value={targetSizeDraft()}
              onChange={(val) => {
                editingTargetSize.set(true);
                const cleaned = val.replace(/[^0-9.]/g, "");
                targetSizeDraft.set(cleaned);
                const parsed = Number(cleaned);
                if (Number.isFinite(parsed) && parsed >= 0.5) {
                  updateExportSettings({
                    targetSizeMb: Math.round(Math.min(50_000, parsed) * 10) / 10,
                  });
                }
              }}
              onSubmit={commitTargetSizeDraft}
              onBlur={commitTargetSizeDraft}
            />

            <If when={targetBitratePreview()}>
              {(plan) => {
                const refDur = () => {
                  const sel = selectionDuration();
                  if (sel > 0.05) return sel;
                  const v = video();
                  return v && v.duration > 0 ? v.duration : 10;
                };
                return (
                  <View class="gap-1">
                    <Text class="font-mono tabular-nums text-xs text-muted-foreground">
                      {t("engine.targetSizeEstimate", {
                        duration: formatDurationCompact(refDur()),
                        video: plan().videoBitrateKbps,
                        max: plan().maxrateKbps,
                        audio:
                          st().audioMode === "none"
                            ? t("engine.targetSizeAudioNone")
                            : t("engine.targetSizeAudioKbps", {
                                kbps: plan().audioBitrateKbps,
                              }),
                      })}
                    </Text>
                    <If when={plan().tooTight}>
                      <Text class="text-xs text-warning">
                        {t("engine.targetSizeTooTight")}
                      </Text>
                    </If>
                  </View>
                );
              }}
            </If>
          </View>
        </If>
      </View>

      <Separator />

      {/* Output Resolution Section */}
      <View class="gap-3">
        <SectionHeader
          title={t("engine.resolutionSection")}
          trailing={
            <>
              <If
                when={
                  st().mode !== "ffmpeg_copy"
                    ? resolveOutputResolution(
                        st(),
                        video()
                          ? { width: video()!.width, height: video()!.height }
                          : null,
                      )
                    : null
                }
              >
                {(res) => (
                  <Badge tone="primary" monospace>
                    {res().displayLabel}
                  </Badge>
                )}
              </If>
              <If
                when={
                  (st().resolutionPreset === "source" ||
                    st().mode === "ffmpeg_copy") &&
                  video() &&
                  video()!.width > 0 &&
                  video()!.height > 0
                    ? video()
                    : null
                }
              >
                {(v) => (
                  <Badge monospace>
                    {t("engine.resolutionSourceBadge", {
                      width: v().width,
                      height: v().height,
                    })}
                  </Badge>
                )}
              </If>
            </>
          }
        />

        <View class="gap-1.5">
          <Select
            size="sm"
            accessibilityLabel={t("engine.resolutionPresetLabel")}
            value={st().resolutionPreset}
            onChange={(v) => setOutputResolution(v as OutputResolutionPreset)}
            options={[
              { value: "source", label: t("engine.resSource") },
              { value: "2160p", label: t("engine.res2160p") },
              { value: "1440p", label: t("engine.res1440p") },
              { value: "1080p", label: t("engine.res1080p") },
              { value: "720p", label: t("engine.res720p") },
              { value: "480p", label: t("engine.res480p") },
              { value: "custom", label: t("engine.resCustom") },
            ]}
          />
          <Text class="text-xs text-muted-foreground">
            {t("engine.resAspectHint")}
          </Text>
        </View>

        <If when={st().resolutionPreset !== "source" && st().mode === "ffmpeg_copy"}>
          <Surface class="flex-row items-center justify-between gap-2 border-warning/40 bg-warning/10">
            <Text class="flex-1 text-xs text-warning">
              {t("engine.resCopyWarn")}
            </Text>
            <Button
              variant="outline"
              size="xs"
              onPress={() => updateExportSettings({ mode: "ffmpeg_encode" })}
            >
              {t("engine.switchToEncode")}
            </Button>
          </Surface>
        </If>

        <If when={st().resolutionPreset === "custom" && st().mode !== "ffmpeg_copy"}>
          <View class="gap-2 rounded-(--radius) border border-border bg-surface p-2.5">
            <View class="flex-row gap-2">
              <Field
                label={t("engine.customWidthLabel")}
                size="sm"
                monospace
                testID="input-custom-width"
                placeholder={t("engine.customDimPlaceholder")}
                value={st().customWidth > 0 ? String(st().customWidth) : ""}
                onChange={(val) => {
                  const digits = val.replace(/[^\d]/g, "");
                  updateExportSettings({
                    customWidth: digits ? Number(digits) : 0,
                  });
                }}
                class="flex-1"
              />
              <Field
                label={t("engine.customHeightLabel")}
                size="sm"
                monospace
                testID="input-custom-height"
                placeholder={t("engine.customDimPlaceholder")}
                value={st().customHeight > 0 ? String(st().customHeight) : ""}
                onChange={(val) => {
                  const digits = val.replace(/[^\d]/g, "");
                  updateExportSettings({
                    customHeight: digits ? Number(digits) : 0,
                  });
                }}
                class="flex-1"
              />
            </View>
            <Text class="text-xs text-muted-foreground">
              {t("engine.customDimHint")}
            </Text>
          </View>
        </If>
      </View>

      <Separator />

      {/* HDR to SDR Tone-Mapping Section */}
      <View class="gap-3">
        <SectionHeader
          title={t("engine.hdrSection")}
          trailing={
            <If when={video()?.hdrFormat}>
              {(hdr) => (
                <Badge tone="warning">
                  {t("engine.hdrSourceBadge", { format: hdr() })}
                </Badge>
              )}
            </If>
          }
        />

        <Switch
          testID="switch-hdr-to-sdr"
          checked={st().hdrToSdr}
          onChange={setHdrToSdr}
          label={t("engine.hdrSwitchLabel")}
          description={t("engine.hdrSwitchDesc")}
        />

        <If when={video()?.isHdr && !st().hdrToSdr}>
          <Text class="text-xs text-warning">
            {t("engine.hdrDetectedHint")}
          </Text>
        </If>

        <If when={st().hdrToSdr && st().mode === "ffmpeg_copy"}>
          <Surface class="flex-row items-center justify-between gap-2 border-warning/40 bg-warning/10">
            <Text class="flex-1 text-xs text-warning">
              {t("engine.hdrCopyWarn")}
            </Text>
            <Button
              variant="outline"
              size="xs"
              onPress={() => updateExportSettings({ mode: "ffmpeg_encode" })}
            >
              {t("engine.switchToEncode")}
            </Button>
          </Surface>
        </If>

        <If when={st().hdrToSdr && st().mode !== "ffmpeg_copy"}>
          <View class="gap-3 rounded-(--radius) border border-border bg-surface p-2.5">
            <View class="gap-1.5">
              <Text class="text-xs font-medium text-foreground">
                {t("engine.tonemapAlgo")}
              </Text>
              <Select
                size="sm"
                accessibilityLabel={t("engine.tonemapAlgoLabel")}
                value={st().hdrTonemap}
                onChange={(v) =>
                  updateExportSettings({ hdrTonemap: v as HdrTonemapAlgorithm })
                }
                options={[
                  { value: "hable", label: t("engine.tonemapHable") },
                  { value: "mobius", label: t("engine.tonemapMobius") },
                  { value: "reinhard", label: t("engine.tonemapReinhard") },
                  { value: "bt2390", label: t("engine.tonemapBt2390") },
                ]}
              />
            </View>

            <View class="gap-1.5">
              <Text class="text-xs font-medium text-foreground">
                {t("engine.hdrInputTransfer")}
              </Text>
              <SegmentedControl<HdrInputTransfer>
                accessibilityLabel={t("engine.hdrInputTransferLabel")}
                value={st().hdrInputTransfer}
                onChange={(hdrInputTransfer) =>
                  updateExportSettings({ hdrInputTransfer })
                }
                options={[
                  { value: "auto", label: t("engine.hdrAuto") },
                  { value: "pq", label: t("engine.hdrPq") },
                  { value: "hlg", label: t("engine.hdrHlg") },
                ]}
              />
            </View>

            <View class="gap-1.5">
              <View class="flex-row items-center justify-between">
                <Text class="text-xs font-medium text-foreground">
                  {t("engine.hdrPeakNits")}
                </Text>
                <Badge monospace>{`${Math.round(st().hdrPeakNits)} nits`}</Badge>
              </View>
              <Slider
                value={st().hdrPeakNits}
                min={200}
                max={4000}
                step={100}
                accessibilityLabel={t("engine.hdrPeakNitsLabel")}
                onChange={(v) => {
                  if (typeof v === "number") {
                    updateExportSettings({ hdrPeakNits: v });
                  }
                }}
              />
            </View>

            <If when={st().mode === "ffmpeg_encode" && st().hdrTonemap !== "bt2390"}>
              <View class="gap-1.5">
                <View class="flex-row items-center justify-between">
                  <Text class="text-xs font-medium text-foreground">
                    {t("engine.hdrDesat")}
                  </Text>
                  <Badge monospace>{st().hdrDesat.toFixed(1)}</Badge>
                </View>
                <Slider
                  value={st().hdrDesat}
                  min={0}
                  max={2}
                  step={0.5}
                  accessibilityLabel={t("engine.hdrDesatLabel")}
                  onChange={(v) => {
                    if (typeof v === "number") {
                      updateExportSettings({ hdrDesat: v });
                    }
                  }}
                />
                <Text class="text-xs text-muted-foreground">
                  {t("engine.hdrDesatHint")}
                </Text>
              </View>
            </If>
          </View>
        </If>
      </View>

      <Separator />

      {/* Shared Audio & Output settings */}
      <View class="gap-3">
        <SectionHeader title={t("engine.audioOutputSection")} />

        <View class="flex-row gap-2">
          <View class="flex-1 gap-1.5">
            <Text class="text-xs font-medium text-foreground">
              {t("engine.audioHandling")}
            </Text>
            <Select
              size="sm"
              accessibilityLabel={t("engine.audioModeLabel")}
              value={st().audioMode}
              onChange={(v) => updateExportSettings({ audioMode: v as AudioMode })}
              options={[
                { value: "copy", label: t("engine.audioCopy") },
                { value: "aac", label: t("engine.audioAac") },
                { value: "none", label: t("engine.audioNone") },
              ]}
            />
          </View>

          <View class="flex-1 gap-1.5">
            <Text class="text-xs font-medium text-foreground">
              {t("engine.containerFormat")}
            </Text>
            <Select
              size="sm"
              accessibilityLabel={t("engine.containerLabel")}
              value={st().container}
              onChange={(v) =>
                updateExportSettings({ container: v as ContainerFormat })
              }
              options={[
                { value: "source", label: t("engine.containerSource") },
                { value: "mp4", label: "MP4" },
                { value: "mkv", label: "MKV" },
                { value: "mov", label: "MOV" },
                { value: "ts", label: t("engine.containerTs") },
              ]}
            />
          </View>
        </View>

        <Switch
          checked={st().faststart}
          onChange={(faststart) => updateExportSettings({ faststart })}
          label={t("engine.faststartLabel")}
          description={t("engine.faststartDesc")}
        />

        <View class="gap-1.5">
          <Text class="text-xs font-medium text-foreground">
            {t("engine.outputDirLabel")}
          </Text>
          <View class="flex-row items-center gap-1.5">
            <View class="flex-1 min-w-0 rounded-(--radius) border border-input bg-surface-elevated px-2.5 py-1.5">
              <Text
                class={`truncate text-xs ${
                  st().outputDir ? "text-foreground" : "text-muted-foreground"
                }`}
              >
                {st().outputDir || t("engine.outputDirDefault")}
              </Text>
            </View>
            <IconButton
              icon="folder"
              size="sm"
              variant="outline"
              accessibilityLabel={t("engine.browseOutputDirLabel")}
              tooltip={<Tooltip>{t("engine.browseOutputDirTooltip")}</Tooltip>}
              onPress={browseOutputFolder}
            />
            <If when={st().outputDir}>
              <IconButton
                icon="x"
                size="sm"
                variant="ghost"
                accessibilityLabel={t("engine.resetOutputDirLabel")}
                tooltip={<Tooltip>{t("engine.resetOutputDirTooltip")}</Tooltip>}
                onPress={() => updateExportSettings({ outputDir: "" })}
              />
            </If>
          </View>
        </View>

        <Field
          label={t("engine.nameTemplateLabel")}
          size="sm"
          monospace
          value={st().nameTemplate}
          onChange={(nameTemplate) => updateExportSettings({ nameTemplate })}
          help={t("engine.nameTemplateHelp")}
        />

        <View class="gap-1.5">
          <Text class="text-xs font-medium text-foreground">
            {t("engine.conflictPolicyTitle")}
          </Text>
          <SegmentedControl<FileConflictPolicy>
            accessibilityLabel={t("engine.conflictPolicyLabel")}
            value={st().conflictPolicy}
            onChange={(conflictPolicy) =>
              updateExportSettings({ conflictPolicy })
            }
            options={[
              { value: "rename", label: t("engine.conflictRename") },
              { value: "overwrite", label: t("engine.conflictOverwrite") },
              { value: "skip", label: t("engine.conflictSkip") },
            ]}
          />
          <Text class="text-xs text-muted-foreground">
            {conflictPolicyHelp()}
          </Text>
        </View>
      </View>

      <Separator />

      {/* Live Generated CLI Command Preview */}
      <View class="gap-2">
        <SectionHeader
          title={t("engine.commandPreviewSection")}
          trailing={
            <Button
              variant="ghost"
              size="xs"
              icon="copy"
              onPress={copyCurrentCommand}
            >
              {t("engine.copyCommand")}
            </Button>
          }
        />
        <View
          selectable
          class="rounded-(--radius) border border-border bg-muted p-2.5"
        >
          <Text class="font-mono text-xs text-muted-foreground">
            {liveCommandPreview()}
          </Text>
        </View>
      </View>
    </Scroll>
  );
}
