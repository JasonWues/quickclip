import { effect, Scroll, signal, Text, untracked, View } from "nsh";
import { pickExecutableFile } from "../engine/dialogs";
import {
  clips,
  exportSettings,
  loadVideoPath,
  openPathDialogOpen,
  renameClip,
  renamingClipId,
  saveToolPaths,
  setOpenPathDialogOpen,
  setRenamingClipId,
  setSettingsOpen,
  settingsOpen,
  toolPaths,
  toolStatus,
  updateExportSettings,
} from "../store";
import {
  Badge,
  Button,
  Dialog,
  Field,
  IconButton,
  SectionHeader,
  Separator,
  Surface,
  Tooltip,
} from "../ui";

function normalizeToolPath(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/** Settings dialog for detecting and customizing ffmpeg, ffprobe, NVEncC64 paths and extra flags. */
export function SettingsDialog() {
  const ffmpegDraft = signal("");
  const ffprobeDraft = signal("");
  const nvenccDraft = signal("");
  const extraDraft = signal("");
  let wasOpen = false;

  effect(() => {
    const open = settingsOpen();
    if (open && !wasOpen) {
      untracked(() => {
        const p = toolPaths();
        ffmpegDraft.set(p.ffmpegPath);
        ffprobeDraft.set(p.ffprobePath);
        nvenccDraft.set(p.nvenccPath);
        extraDraft.set(exportSettings().extraArgs);
      });
    }
    wasOpen = open;
  });

  const readDraftPaths = () => ({
    ffmpegPath: normalizeToolPath(ffmpegDraft()),
    ffprobePath: normalizeToolPath(ffprobeDraft()),
    nvenccPath: normalizeToolPath(nvenccDraft()),
  });

  const handleSave = async () => {
    const nextExtra = extraDraft().trim();
    const nextPaths = readDraftPaths();
    updateExportSettings({ extraArgs: nextExtra });
    await saveToolPaths(nextPaths);
    setSettingsOpen(false);
  };

  const handleRedetect = async () => {
    await saveToolPaths(readDraftPaths());
  };

  const browseTool = async (
    title: string,
    target: (v: string) => void,
  ) => {
    const picked = await pickExecutableFile(title);
    if (picked) target(picked);
  };

  const st = () => toolStatus();

  return (
    <Dialog
      open={settingsOpen()}
      onOpenChange={setSettingsOpen}
      title="引擎与路径设置"
      description="留空将自动从系统 PATH 中查找 ffmpeg、ffprobe 与 NVEncC64 / NVEncC。"
      size="md"
      testID="settings-dialog"
      footer={
        <>
          <Button
            variant="ghost"
            icon="refresh-cw"
            loading={st().checking}
            onPress={handleRedetect}
          >
            重新检测
          </Button>
          <Button variant="secondary" onPress={() => setSettingsOpen(false)}>
            取消
          </Button>
          <Button variant="primary" onPress={handleSave}>
            保存设置
          </Button>
        </>
      }
    >
      <Scroll class="max-h-[420px]" contentClass="gap-4 pe-2 pb-2">
        <Surface class="gap-2.5">
          <SectionHeader title="当前环境检测结果" />
          <View class="gap-2">
            <ToolStatusRow
              name="FFmpeg"
              available={st().ffmpeg.available}
              version={st().ffmpeg.version}
              extra={
                st().ffmpeg.available
                  ? st().ffmpegNvencEncoders.length > 0
                    ? `支持 ${st().ffmpegNvencEncoders.join(", ")}`
                    : undefined
                  : st().ffmpeg.error ?? undefined
              }
            />
            <ToolStatusRow
              name="FFprobe"
              available={st().ffprobe.available}
              version={st().ffprobe.version}
              extra={!st().ffprobe.available ? st().ffprobe.error ?? undefined : undefined}
            />
            <ToolStatusRow
              name="NVEncC"
              available={st().nvencc.available}
              version={st().nvencc.version}
              extra={
                !st().nvencc.available
                  ? st().nvencc.error
                    ? `可选（${st().nvencc.error}）`
                    : "可选：未安装时仍可使用 FFmpeg NVENC"
                  : undefined
              }
            />
          </View>
        </Surface>

        <Separator />

        <View class="gap-3">
          <SectionHeader
            title="自定义可执行文件路径（可选）"
            meta="原生引擎直调，支持任意盘符绝对路径"
          />

          <PathPickerRow
            label="FFmpeg 路径"
            placeholder="默认使用系统 PATH 中的 ffmpeg"
            value={ffmpegDraft()}
            onChange={ffmpegDraft.set}
            onBrowse={() => browseTool("选择 ffmpeg.exe", ffmpegDraft.set)}
          />

          <PathPickerRow
            label="FFprobe 路径"
            placeholder="默认使用系统 PATH 中的 ffprobe"
            value={ffprobeDraft()}
            onChange={ffprobeDraft.set}
            onBrowse={() => browseTool("选择 ffprobe.exe", ffprobeDraft.set)}
          />

          <PathPickerRow
            label="NVEncC 路径"
            testID="input-nvencc-path"
            placeholder="默认自动查找 NVEncC64 / NVEncC"
            value={nvenccDraft()}
            onChange={nvenccDraft.set}
            onBrowse={() => browseTool("选择 NVEncC64.exe", nvenccDraft.set)}
          />

          <Field
            label="附加命令行参数（高级）"
            size="sm"
            monospace
            placeholder="例如：-threads 0 或 --multipass 2pass-quarter"
            value={extraDraft()}
            onChange={extraDraft.set}
            help="将在输出文件参数之前附加到当前引擎命令行中。"
          />
        </View>
      </Scroll>
    </Dialog>
  );
}

function ToolStatusRow(props: {
  name: string;
  available: boolean;
  version: string | null;
  extra?: string;
}) {
  return (
    <View class="flex-row items-center justify-between gap-2">
      <View class="flex-1 gap-0.5 min-w-0">
        <View class="flex-row items-center gap-2">
          <Text class="text-xs font-medium text-foreground">{props.name}</Text>
          <Badge tone={props.available ? "success" : "warning"} dot>
            {props.available ? "已就绪" : "未检测到"}
          </Badge>
        </View>
        <If when={props.version}>
          {(ver) => (
            <Text class="truncate font-mono text-xs text-muted-foreground">
              {ver()}
            </Text>
          )}
        </If>
        <If when={props.extra}>
          {(ext) => (
            <Text class="truncate text-xs text-muted-foreground">
              {ext()}
            </Text>
          )}
        </If>
      </View>
    </View>
  );
}

function PathPickerRow(props: {
  label: string;
  placeholder: string;
  value: string;
  testID?: string;
  onChange: (v: string) => void;
  onBrowse: () => void;
}) {
  return (
    <View class="flex-row items-end gap-2">
      <Field
        label={props.label}
        testID={props.testID}
        size="sm"
        monospace
        placeholder={props.placeholder}
        value={props.value}
        onChange={props.onChange}
        class="flex-1"
      />
      <IconButton
        icon="folder-open"
        size="sm"
        variant="outline"
        accessibilityLabel={`浏览${props.label}`}
        tooltip={<Tooltip>浏览文件</Tooltip>}
        onPress={props.onBrowse}
      />
    </View>
  );
}

/** Dialog to rename a marked clip segment. */
export function RenameClipDialog() {
  const name = signal("");
  const tried = signal(false);

  let lastClipId: string | null = null;
  effect(() => {
    const id = renamingClipId();
    if (id && id !== lastClipId) {
      untracked(() => {
        const c = clips().find((item) => item.id === id) ?? null;
        if (c) {
          name.set(c.name);
          tried.set(false);
        }
      });
    }
    lastClipId = id;
  });

  const error = () => (tried() && !name().trim() ? "请输入片段名称。" : null);

  const submit = () => {
    tried.set(true);
    if (error()) return;
    const id = renamingClipId();
    if (id) renameClip(id, name().trim());
    setRenamingClipId(null);
  };

  return (
    <Dialog
      open={renamingClipId() !== null}
      onOpenChange={(open) => {
        if (!open) setRenamingClipId(null);
      }}
      title="重命名片段"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onPress={() => setRenamingClipId(null)}>
            取消
          </Button>
          <Button variant="primary" onPress={submit}>
            保存名称
          </Button>
        </>
      }
    >
      <Field
        label="片段名称"
        value={name()}
        onChange={name.set}
        error={error()}
        onSubmit={submit}
      />
    </Dialog>
  );
}

/** Dialog to open a local video by entering or pasting its filesystem path. */
export function OpenPathDialog() {
  const pathDraft = signal("");
  const tried = signal(false);

  effect(() => {
    if (openPathDialogOpen()) {
      pathDraft.set("");
      tried.set(false);
    }
  });

  const error = () =>
    tried() && !pathDraft().trim() ? "请输入本地视频文件路径。" : null;

  const submit = () => {
    tried.set(true);
    if (error()) return;
    const raw = pathDraft().trim();
    setOpenPathDialogOpen(false);
    loadVideoPath(raw);
  };

  return (
    <Dialog
      open={openPathDialogOpen()}
      onOpenChange={setOpenPathDialogOpen}
      title="通过路径打开视频"
      description="支持直接粘贴本地完整路径或 file:// 地址。"
      size="sm"
      testID="open-path-dialog"
      footer={
        <>
          <Button
            variant="secondary"
            onPress={() => setOpenPathDialogOpen(false)}
          >
            取消
          </Button>
          <Button variant="primary" onPress={submit}>
            载入视频
          </Button>
        </>
      }
    >
      <Field
        label="视频文件路径"
        monospace
        placeholder="例如：D:\Videos\demo.mp4"
        value={pathDraft()}
        onChange={pathDraft.set}
        error={error()}
        onSubmit={submit}
      />
    </Dialog>
  );
}
