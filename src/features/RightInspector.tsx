import { effect, keymap, List, Scroll, signal, Text, View } from "nsh";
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
        <Tabs accessibilityLabel="工作区面板切换">
          <Tab
            selected={inspectorTab() === "clips"}
            onPress={() => setInspectorTab("clips")}
            icon="layers"
            badge={clips().length > 0 ? String(clips().length) : undefined}
            testID="tab-clips"
          >
            片段队列
          </Tab>
          <Tab
            selected={inspectorTab() === "engine"}
            onPress={() => setInspectorTab("engine")}
            icon="sliders"
            testID="tab-engine"
          >
            导出引擎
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
      title: `清空全部 ${clips().length} 个片段？`,
      description: "只会移除队列中的标记，不会影响原视频文件。",
      confirmLabel: "清空队列",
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
              ? `共 ${clips().length} 段 · 总计 ${formatDurationCompact(totalClipsDuration())}`
              : "尚未添加片段"}
          </Text>
        </View>
        <If when={clips().length > 0}>
          <Button variant="ghost" size="xs" onPress={handleClearAll}>
            清空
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
            title="还没有标记片段"
            description="在时间轴拖动入点与出点后，点击「加入片段」或按 M 键即可加入队列，支持批量导出或合并。"
            action={
              <If when={video()}>
                <Button
                  variant="secondary"
                  size="sm"
                  icon="plus"
                  onPress={addCurrentRangeAsClip}
                >
                  添加当前选区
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
                    accessibilityLabel={`导出 ${clip().name}`}
                    tooltip={<Tooltip>单独导出此片段</Tooltip>}
                    onPress={() => exportSingleClip(clip().id)}
                  />
                  <Menu
                    trigger={
                      <IconButton
                        icon="more-horizontal"
                        size="xs"
                        variant="ghost"
                        accessibilityLabel={`更多操作：${clip().name}`}
                      />
                    }
                  >
                    <MenuItem
                      icon="edit"
                      onSelect={() => setRenamingClipId(clip().id)}
                    >
                      重命名…
                    </MenuItem>
                    <MenuItem
                      icon="copy"
                      onSelect={() => duplicateClip(clip().id)}
                    >
                      复制片段
                    </MenuItem>
                    <MenuItem
                      icon="bracket-left"
                      onSelect={() => seekTo(clip().start)}
                    >
                      跳至入点
                    </MenuItem>
                    <MenuItem
                      icon="bracket-right"
                      onSelect={() => seekTo(clip().end)}
                    >
                      跳至出点
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem
                      icon="trash"
                      destructive
                      onSelect={() => removeClip(clip().id)}
                    >
                      删除片段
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
              {clips().length > 0 ? "依次导出队列中的全部片段" : "截取当前选区"}
            </Tooltip>
          }
          onPress={exportAllClips}
        >
          {clips().length > 0
            ? `批量导出全部 (${clips().length})`
            : "导出当前选区"}
        </Button>

        <Button
          variant="outline"
          size="sm"
          icon="layers"
          disabled={!video() || clips().length < 2 || exportProgress().running}
          testID="btn-merge-export"
          onPress={mergeExportClips}
        >
          合并导出为一个文件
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
      return `正在截取 (${p.currentIndex + 1}/${p.totalCount})：${p.currentClipName}`;
    }
    if (p.phase === "merging") return "正在无损合并片段…";
    if (p.phase === "done") return "导出完成";
    if (p.phase === "cancelled") return "已取消导出";
    if (p.phase === "error") return "导出失败";
    return "";
  };

  const metricsText = () => {
    const p = prog();
    const parts: string[] = [`${Math.round(p.percent)}%`];
    if (p.speed) parts.push(p.speed);
    if (p.fps) parts.push(p.fps);
    if (p.eta) parts.push(`剩余 ${p.eta}`);
    if (!p.running && p.skippedCount > 0) {
      parts.push(`跳过 ${p.skippedCount} 个同名`);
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
              ? "收起日志"
              : prog().logEntries.length > 0
                ? `日志 (${prog().logEntries.length})`
                : "日志"}
          </Button>
          <If when={prog().running}>
            <Button variant="danger" size="xs" onPress={cancelActiveExport}>
              取消
            </Button>
          </If>
          <If when={!prog().running && prog().phase === "done" && prog().lastOutputPath}>
            <Button
              variant="outline"
              size="xs"
              icon="external-link"
              onPress={revealLastExport}
            >
              打开目录
            </Button>
          </If>
        </View>
      </View>

      <ProgressBar
        value={prog().percent}
        indeterminate={prog().running && prog().percent <= 0}
        accessibilityLabel="导出进度"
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
        return "若输出目录已存在同名文件，将直接覆盖原文件。";
      case "skip":
        return "若输出目录已存在同名文件，将自动跳过该片段不重复导出。";
      default:
        return "若输出目录已存在同名文件，自动追加 _1、_2 序号防止误覆盖。";
    }
  };

  const isNvencCodec = () => st().ffmpegCodec.endsWith("_nvenc");

  const ffmpegPresetOptions = () =>
    isNvencCodec()
      ? [
          { value: "p1", label: "p1 — 最快" },
          { value: "p2", label: "p2 — 很快" },
          { value: "p3", label: "p3 — 较快" },
          { value: "p4", label: "p4 — 均衡（推荐）" },
          { value: "p5", label: "p5 — 较高质量" },
          { value: "p6", label: "p6 — 高质量" },
          { value: "p7", label: "p7 — 最高质量" },
        ]
      : [
          { value: "ultrafast", label: "ultrafast — 最快" },
          { value: "veryfast", label: "veryfast — 很快" },
          { value: "fast", label: "fast — 较快" },
          { value: "medium", label: "medium — 均衡（推荐）" },
          { value: "slow", label: "slow — 高质量" },
        ];

  const nvencPresetOptions = [
    { value: "P1", label: "P1 — 最快" },
    { value: "P2", label: "P2 — 很快" },
    { value: "P3", label: "P3 — 较快" },
    { value: "P4", label: "P4 — 均衡（推荐）" },
    { value: "P5", label: "P5 — 较高质量" },
    { value: "P6", label: "P6 — 高质量" },
    { value: "P7", label: "P7 — 最高质量" },
  ];

  return (
    <Scroll class="flex-1 min-h-0" contentClass="p-3 gap-4">
      {/* Mode Selector */}
      <View class="gap-2">
        <SectionHeader title="截取模式" />
        <SegmentedControl<EngineMode>
          accessibilityLabel="选择截取引擎模式"
          value={st().mode}
          onChange={(mode) => updateExportSettings({ mode })}
          options={[
            { value: "ffmpeg_copy", label: "无损直剪", icon: "zap" },
            { value: "ffmpeg_encode", label: "FFmpeg 编码", icon: "cpu" },
            { value: "nvencc", label: "NVEncC", icon: "film" },
          ]}
        />

        <If when={st().mode === "ffmpeg_copy"}>
          <Text class="text-xs text-muted-foreground">
            直接复制音视频流（-c copy），不重新编码，毫秒级完成且画质零损失。
          </Text>
        </If>
        <If when={st().mode === "ffmpeg_encode"}>
          <Text class="text-xs text-muted-foreground">
            使用 FFmpeg 重新编码，支持 NVIDIA NVENC 硬编与 x264/x265 软编，实现帧级精确截取。
          </Text>
        </If>
        <If when={st().mode === "nvencc"}>
          <View class="gap-1.5">
            <Text class="text-xs text-muted-foreground">
              调用独立 NVEncC64 进行 GPU 硬件解码与编码，极高吞吐且支持精确 --seek / --seekto。
            </Text>
            <If when={!tools().checking && !tools().nvencc.available}>
              <Surface class="flex-row items-center justify-between gap-2 border-warning/40 bg-warning/10">
                <Text class="flex-1 text-xs text-warning">
                  未在 PATH 检测到 NVEncC64，可在设置中指定路径。
                </Text>
                <Button
                  variant="outline"
                  size="xs"
                  onPress={() => setSettingsOpen(true)}
                >
                  指定路径…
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
          <SectionHeader title="无损直剪选项" />
          <Switch
            checked={st().accurateCopySeek}
            onChange={(accurateCopySeek) =>
              updateExportSettings({ accurateCopySeek })
            }
            label="启用精确时间定位（慢速）"
            description="关闭时按入点前最近关键帧极速定位；开启后将 -ss 置于 -i 后。"
          />
        </View>
      </If>

      <If when={st().mode === "ffmpeg_encode"}>
        <View class="gap-3">
          <SectionHeader
            title="FFmpeg 编码参数"
            meta={
              tools().ffmpegNvencEncoders.length > 0
                ? "已检测 NVENC"
                : undefined
            }
          />
          <View class="gap-1.5">
            <Text class="text-xs font-medium text-foreground">视频编码器</Text>
            <Select
              accessibilityLabel="FFmpeg 视频编码器"
              value={st().ffmpegCodec}
              onChange={(v) =>
                updateExportSettings({ ffmpegCodec: v as FfmpegVideoCodec })
              }
              options={[
                { value: "h264_nvenc", label: "H.264 (NVENC 硬件加速)" },
                { value: "hevc_nvenc", label: "H.265 / HEVC (NVENC 硬件加速)" },
                { value: "av1_nvenc", label: "AV1 (NVENC 硬件加速)" },
                { value: "libx264", label: "H.264 (libx264 软件编码)" },
                { value: "libx265", label: "H.265 / HEVC (libx265 软件编码)" },
              ]}
            />
          </View>

          <View class="gap-1.5">
            <Text class="text-xs font-medium text-foreground">编码预设</Text>
            <Select
              accessibilityLabel="FFmpeg 编码预设"
              value={st().ffmpegPreset}
              onChange={(ffmpegPreset) => updateExportSettings({ ffmpegPreset })}
              options={ffmpegPresetOptions()}
            />
          </View>

          <View class="gap-1.5">
            <View class="flex-row items-center justify-between">
              <Text class="text-xs font-medium text-foreground">
                {isNvencCodec() ? "质量系数 (CQ)" : "恒定质量 (CRF)"}
              </Text>
              <Badge monospace>
                {st().targetSizeEnabled
                  ? "由目标体积接管"
                  : String(Math.round(st().ffmpegQuality))}
              </Badge>
            </View>
            <Slider
              value={st().ffmpegQuality}
              min={14}
              max={34}
              step={1}
              disabled={st().targetSizeEnabled}
              accessibilityLabel="FFmpeg 质量参数"
              onChange={(v) => {
                if (typeof v === "number") {
                  updateExportSettings({ ffmpegQuality: v });
                }
              }}
            />
            <Text class="text-xs text-muted-foreground">
              {st().targetSizeEnabled
                ? "已启用按目标文件大小压缩，将使用自动计算的 VBR 码率。"
                : "数值越小画质越高、体积越大（推荐 18–23）。"}
            </Text>
          </View>
        </View>
      </If>

      <If when={st().mode === "nvencc"}>
        <View class="gap-3">
          <SectionHeader title="NVEncC 硬件编码参数" />
          <View class="gap-1.5">
            <Text class="text-xs font-medium text-foreground">视频编码格式</Text>
            <Select
              accessibilityLabel="NVEncC 视频编码"
              value={st().nvencCodec}
              onChange={(v) =>
                updateExportSettings({ nvencCodec: v as NvencCodec })
              }
              options={[
                { value: "h264", label: "H.264 (AVC)" },
                { value: "hevc", label: "H.265 (HEVC)" },
                { value: "av1", label: "AV1 (RTX 40 系列及以上)" },
              ]}
            />
          </View>

          <View class="gap-1.5">
            <Text class="text-xs font-medium text-foreground">质量预设</Text>
            <Select
              accessibilityLabel="NVEncC 预设"
              value={st().nvencPreset}
              onChange={(nvencPreset) => updateExportSettings({ nvencPreset })}
              options={nvencPresetOptions}
            />
          </View>

          <View class="gap-1.5">
            <Text class="text-xs font-medium text-foreground">码率控制</Text>
            <SegmentedControl<NvencRateControl>
              accessibilityLabel="NVEncC 码率控制"
              value={st().nvencRateControl}
              disabled={st().targetSizeEnabled}
              onChange={(nvencRateControl) =>
                updateExportSettings({ nvencRateControl })
              }
              options={[
                { value: "vbr", label: "VBR 质量优先" },
                { value: "cqp", label: "CQP 恒定量化" },
              ]}
            />
          </View>

          <View class="gap-1.5">
            <View class="flex-row items-center justify-between">
              <Text class="text-xs font-medium text-foreground">
                {st().nvencRateControl === "cqp" ? "CQP 值" : "VBR-Quality 值"}
              </Text>
              <Badge monospace>
                {st().targetSizeEnabled
                  ? "由目标体积接管"
                  : String(Math.round(st().nvencQuality))}
              </Badge>
            </View>
            <Slider
              value={st().nvencQuality}
              min={14}
              max={34}
              step={1}
              disabled={st().targetSizeEnabled}
              accessibilityLabel="NVEncC 质量参数"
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
            label="启用全链路硬件解码 (--avhw)"
            description="使用 NVDEC 解码 + NVENC 编码，减少 CPU 占用；不兼容编码时可关闭。"
          />
        </View>
      </If>

      <Separator />

      {/* Target File Size Compression Section */}
      <View class="gap-3">
        <SectionHeader
          title="目标文件大小压缩"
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
          label="按目标文件大小压缩"
          description="按当前选区时长自动计算目标码率，适配微信、QQ、Discord 等体积上限。"
        />

        <If when={st().targetSizeEnabled && st().mode === "ffmpeg_copy"}>
          <Surface class="flex-row items-center justify-between gap-2 border-warning/40 bg-warning/10">
            <Text class="flex-1 text-xs text-warning">
              无损直剪不支持限制文件大小，请切换至重编码或 NVEncC。
            </Text>
            <Button
              variant="outline"
              size="xs"
              onPress={() => updateExportSettings({ mode: "ffmpeg_encode" })}
            >
              切换编码
            </Button>
          </Surface>
        </If>

        <If when={st().targetSizeEnabled && st().mode !== "ffmpeg_copy"}>
          <View class="gap-2.5 rounded-(--radius) border border-border bg-surface p-2.5">
            <View class="gap-1.5">
              <Text class="text-xs font-medium text-foreground">常用上限预设</Text>
              <SegmentedControl
                accessibilityLabel="常用目标文件大小预设"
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
              label="目标体积 (MB)"
              size="sm"
              monospace
              testID="input-target-size-mb"
              placeholder="例如 25"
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
                      {`按 ${formatDurationCompact(refDur())} 估算：视频 ${plan().videoBitrateKbps} kbps（峰值 ${plan().maxrateKbps}）${
                        st().audioMode === "none"
                          ? " · 无音频"
                          : ` · 音频 ${plan().audioBitrateKbps} kbps`
                      }`}
                    </Text>
                    <If when={plan().tooTight}>
                      <Text class="text-xs text-warning">
                        目标体积相对选区时长偏紧，画质可能明显下降，建议增大目标 MB 或降低分辨率。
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
          title="输出分辨率"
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
                {(v) => <Badge monospace>{`源：${v().width}×${v().height}`}</Badge>}
              </If>
            </>
          }
        />

        <View class="gap-1.5">
          <Select
            size="sm"
            accessibilityLabel="输出分辨率预设"
            value={st().resolutionPreset}
            onChange={(v) => setOutputResolution(v as OutputResolutionPreset)}
            options={[
              { value: "source", label: "保持原分辨率（不缩放）" },
              { value: "2160p", label: "4K UHD (2160p · 等比)" },
              { value: "1440p", label: "2K QHD (1440p · 等比)" },
              { value: "1080p", label: "1080p Full HD (等比)" },
              { value: "720p", label: "720p HD (等比)" },
              { value: "480p", label: "480p SD (等比)" },
              { value: "custom", label: "自定义宽高…" },
            ]}
          />
          <Text class="text-xs text-muted-foreground">
            预设会自动保持横竖屏原比例并取偶数尺寸；竖屏视频按短边缩放。
          </Text>
        </View>

        <If when={st().resolutionPreset !== "source" && st().mode === "ffmpeg_copy"}>
          <Surface class="flex-row items-center justify-between gap-2 border-warning/40 bg-warning/10">
            <Text class="flex-1 text-xs text-warning">
              无损直剪不支持修改分辨率，请切换至重编码或 NVEncC。
            </Text>
            <Button
              variant="outline"
              size="xs"
              onPress={() => updateExportSettings({ mode: "ffmpeg_encode" })}
            >
              切换编码
            </Button>
          </Surface>
        </If>

        <If when={st().resolutionPreset === "custom" && st().mode !== "ffmpeg_copy"}>
          <View class="gap-2 rounded-(--radius) border border-border bg-surface p-2.5">
            <View class="flex-row gap-2">
              <Field
                label="宽度 (px)"
                size="sm"
                monospace
                testID="input-custom-width"
                placeholder="0 为自动"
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
                label="高度 (px)"
                size="sm"
                monospace
                testID="input-custom-height"
                placeholder="0 为自动"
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
              留空或填 0 的一边将按原视频比例自动计算偶数像素，避免画面拉伸。
            </Text>
          </View>
        </If>
      </View>

      <Separator />

      {/* HDR to SDR Tone-Mapping Section */}
      <View class="gap-3">
        <SectionHeader
          title="色彩与 HDR 转 SDR"
          trailing={
            <If when={video()?.hdrFormat}>
              {(hdr) => <Badge tone="warning">{`源：${hdr()}`}</Badge>}
            </If>
          }
        />

        <Switch
          testID="switch-hdr-to-sdr"
          checked={st().hdrToSdr}
          onChange={setHdrToSdr}
          label="HDR 转 SDR（BT.709 8-bit）"
          description="将 HDR10 / HLG 画面经色调映射转为标准 SDR，解决上传或普通屏幕发灰问题。"
        />

        <If when={video()?.isHdr && !st().hdrToSdr}>
          <Text class="text-xs text-warning">
            检测到当前视频为 HDR，如需在普通设备正常观看建议开启此项。
          </Text>
        </If>

        <If when={st().hdrToSdr && st().mode === "ffmpeg_copy"}>
          <Surface class="flex-row items-center justify-between gap-2 border-warning/40 bg-warning/10">
            <Text class="flex-1 text-xs text-warning">
              无损直剪不支持色调映射，请切换至重编码或 NVEncC。
            </Text>
            <Button
              variant="outline"
              size="xs"
              onPress={() => updateExportSettings({ mode: "ffmpeg_encode" })}
            >
              切换编码
            </Button>
          </Surface>
        </If>

        <If when={st().hdrToSdr && st().mode !== "ffmpeg_copy"}>
          <View class="gap-3 rounded-(--radius) border border-border bg-surface p-2.5">
            <View class="gap-1.5">
              <Text class="text-xs font-medium text-foreground">色调映射算法</Text>
              <Select
                size="sm"
                accessibilityLabel="HDR 转 SDR 色调映射算法"
                value={st().hdrTonemap}
                onChange={(v) =>
                  updateExportSettings({ hdrTonemap: v as HdrTonemapAlgorithm })
                }
                options={[
                  { value: "hable", label: "Hable — 电影感高光（推荐）" },
                  { value: "mobius", label: "Mobius — 色彩自然平衡" },
                  { value: "reinhard", label: "Reinhard — 高光柔和过渡" },
                  { value: "bt2390", label: "BT.2390 — 广电标准曲线" },
                ]}
              />
            </View>

            <View class="gap-1.5">
              <Text class="text-xs font-medium text-foreground">源 HDR 标准</Text>
              <SegmentedControl<HdrInputTransfer>
                accessibilityLabel="源 HDR 传输标准"
                value={st().hdrInputTransfer}
                onChange={(hdrInputTransfer) =>
                  updateExportSettings({ hdrInputTransfer })
                }
                options={[
                  { value: "auto", label: "自动" },
                  { value: "pq", label: "HDR10 (PQ)" },
                  { value: "hlg", label: "HLG" },
                ]}
              />
            </View>

            <View class="gap-1.5">
              <View class="flex-row items-center justify-between">
                <Text class="text-xs font-medium text-foreground">
                  参考峰值亮度
                </Text>
                <Badge monospace>{`${Math.round(st().hdrPeakNits)} nits`}</Badge>
              </View>
              <Slider
                value={st().hdrPeakNits}
                min={200}
                max={4000}
                step={100}
                accessibilityLabel="HDR 峰值亮度"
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
                    高光去饱和强度
                  </Text>
                  <Badge monospace>{st().hdrDesat.toFixed(1)}</Badge>
                </View>
                <Slider
                  value={st().hdrDesat}
                  min={0}
                  max={2}
                  step={0.5}
                  accessibilityLabel="高光去饱和强度"
                  onChange={(v) => {
                    if (typeof v === "number") {
                      updateExportSettings({ hdrDesat: v });
                    }
                  }}
                />
                <Text class="text-xs text-muted-foreground">
                  0.0 保留饱和色彩；增大可抑制极亮区域偏色。
                </Text>
              </View>
            </If>
          </View>
        </If>
      </View>

      <Separator />

      {/* Shared Audio & Output settings */}
      <View class="gap-3">
        <SectionHeader title="音频与输出格式" />

        <View class="flex-row gap-2">
          <View class="flex-1 gap-1.5">
            <Text class="text-xs font-medium text-foreground">音频处理</Text>
            <Select
              size="sm"
              accessibilityLabel="音频处理模式"
              value={st().audioMode}
              onChange={(v) => updateExportSettings({ audioMode: v as AudioMode })}
              options={[
                { value: "copy", label: "直通复制" },
                { value: "aac", label: "转码 AAC 192k" },
                { value: "none", label: "静音（无音频）" },
              ]}
            />
          </View>

          <View class="flex-1 gap-1.5">
            <Text class="text-xs font-medium text-foreground">封装格式</Text>
            <Select
              size="sm"
              accessibilityLabel="输出容器格式"
              value={st().container}
              onChange={(v) =>
                updateExportSettings({ container: v as ContainerFormat })
              }
              options={[
                { value: "source", label: "跟随源文件" },
                { value: "mp4", label: "MP4" },
                { value: "mkv", label: "MKV" },
                { value: "mov", label: "MOV" },
                { value: "ts", label: "MPEG-TS" },
              ]}
            />
          </View>
        </View>

        <Switch
          checked={st().faststart}
          onChange={(faststart) => updateExportSettings({ faststart })}
          label="MP4 / MOV 启用 faststart"
          description="将元数据移至文件头部，便于上传与即时起播。"
        />

        <View class="gap-1.5">
          <Text class="text-xs font-medium text-foreground">输出目录</Text>
          <View class="flex-row items-center gap-1.5">
            <View class="flex-1 min-w-0 rounded-(--radius) border border-input bg-surface-elevated px-2.5 py-1.5">
              <Text
                class={`truncate text-xs ${
                  st().outputDir ? "text-foreground" : "text-muted-foreground"
                }`}
              >
                {st().outputDir || "默认：与源视频相同目录"}
              </Text>
            </View>
            <IconButton
              icon="folder"
              size="sm"
              variant="outline"
              accessibilityLabel="浏览输出目录"
              tooltip={<Tooltip>选择自定义输出目录</Tooltip>}
              onPress={browseOutputFolder}
            />
            <If when={st().outputDir}>
              <IconButton
                icon="x"
                size="sm"
                variant="ghost"
                accessibilityLabel="恢复为源文件同目录"
                tooltip={<Tooltip>恢复默认目录</Tooltip>}
                onPress={() => updateExportSettings({ outputDir: "" })}
              />
            </If>
          </View>
        </View>

        <Field
          label="输出文件名模板"
          size="sm"
          monospace
          value={st().nameTemplate}
          onChange={(nameTemplate) => updateExportSettings({ nameTemplate })}
          help="可用占位符：{name} 原文件名、{index} 序号、{clip} 片段名、{start}、{end}"
        />

        <View class="gap-1.5">
          <Text class="text-xs font-medium text-foreground">重名文件处理</Text>
          <SegmentedControl<FileConflictPolicy>
            accessibilityLabel="重名文件处理策略"
            value={st().conflictPolicy}
            onChange={(conflictPolicy) =>
              updateExportSettings({ conflictPolicy })
            }
            options={[
              { value: "rename", label: "自动编号" },
              { value: "overwrite", label: "覆盖" },
              { value: "skip", label: "跳过" },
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
          title="命令预览"
          trailing={
            <Button
              variant="ghost"
              size="xs"
              icon="copy"
              onPress={copyCurrentCommand}
            >
              复制命令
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
