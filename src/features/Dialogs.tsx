import { effect, Scroll, signal, Text, untracked, View } from "nsh";
import { t } from "nsh/i18n";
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
      title={t("dialogs.settingsTitle")}
      description={t("dialogs.settingsDesc")}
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
            {t("dialogs.redetect")}
          </Button>
          <Button variant="secondary" onPress={() => setSettingsOpen(false)}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" onPress={handleSave}>
            {t("dialogs.saveSettings")}
          </Button>
        </>
      }
    >
      <Scroll class="max-h-[420px]" contentClass="gap-4 pe-2 pb-2">
        <Surface class="gap-2.5">
          <SectionHeader title={t("dialogs.envDetectionSection")} />
          <View class="gap-2">
            <ToolStatusRow
              name="FFmpeg"
              available={st().ffmpeg.available}
              version={st().ffmpeg.version}
              extra={
                st().ffmpeg.available
                  ? st().ffmpegNvencEncoders.length > 0
                    ? t("dialogs.nvencSupport", {
                        encoders: st().ffmpegNvencEncoders.join(", "),
                      })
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
                    ? t("dialogs.nvenccOptionalError", {
                        error: st().nvencc.error ?? "",
                      })
                    : t("dialogs.nvenccOptionalHint")
                  : undefined
              }
            />
          </View>
        </Surface>

        <Separator />

        <View class="gap-3">
          <SectionHeader
            title={t("dialogs.customPathsSection")}
            meta={t("dialogs.customPathsMeta")}
          />

          <PathPickerRow
            label={t("dialogs.ffmpegPathLabel")}
            placeholder={t("dialogs.ffmpegPathPlaceholder")}
            value={ffmpegDraft()}
            onChange={ffmpegDraft.set}
            onBrowse={() =>
              browseTool(
                t("dialogs.pickExecutableTitle", { name: "ffmpeg.exe" }),
                ffmpegDraft.set,
              )
            }
          />

          <PathPickerRow
            label={t("dialogs.ffprobePathLabel")}
            placeholder={t("dialogs.ffprobePathPlaceholder")}
            value={ffprobeDraft()}
            onChange={ffprobeDraft.set}
            onBrowse={() =>
              browseTool(
                t("dialogs.pickExecutableTitle", { name: "ffprobe.exe" }),
                ffprobeDraft.set,
              )
            }
          />

          <PathPickerRow
            label={t("dialogs.nvenccPathLabel")}
            testID="input-nvencc-path"
            placeholder={t("dialogs.nvenccPathPlaceholder")}
            value={nvenccDraft()}
            onChange={nvenccDraft.set}
            onBrowse={() =>
              browseTool(
                t("dialogs.pickExecutableTitle", { name: "NVEncC64.exe" }),
                nvenccDraft.set,
              )
            }
          />

          <Field
            label={t("dialogs.extraArgsLabel")}
            size="sm"
            monospace
            placeholder={t("dialogs.extraArgsPlaceholder")}
            value={extraDraft()}
            onChange={extraDraft.set}
            help={t("dialogs.extraArgsHelp")}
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
            {props.available ? t("dialogs.statusReady") : t("dialogs.statusNotFound")}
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
        accessibilityLabel={t("dialogs.browsePathLabel", { label: props.label })}
        tooltip={<Tooltip>{t("dialogs.browseFileTooltip")}</Tooltip>}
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

  const error = () => (tried() && !name().trim() ? t("dialogs.clipNameRequired") : null);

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
      title={t("dialogs.renameTitle")}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onPress={() => setRenamingClipId(null)}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" onPress={submit}>
            {t("dialogs.saveName")}
          </Button>
        </>
      }
    >
      <Field
        label={t("dialogs.clipNameLabel")}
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
    tried() && !pathDraft().trim() ? t("dialogs.videoPathRequired") : null;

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
      title={t("dialogs.openPathTitle")}
      description={t("dialogs.openPathDesc")}
      size="sm"
      testID="open-path-dialog"
      footer={
        <>
          <Button
            variant="secondary"
            onPress={() => setOpenPathDialogOpen(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button variant="primary" onPress={submit}>
            {t("dialogs.loadVideo")}
          </Button>
        </>
      }
    >
      <Field
        label={t("dialogs.videoPathLabel")}
        monospace
        placeholder={t("dialogs.videoPathPlaceholder")}
        value={pathDraft()}
        onChange={pathDraft.set}
        error={error()}
        onSubmit={submit}
      />
    </Dialog>
  );
}
