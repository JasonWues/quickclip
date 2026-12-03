import { Scroll, signal, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { Button, IconButton } from "./Button";
import {
  ProgressBar,
  SegmentedControl,
  Slider,
  Switch,
  Tab,
  Tabs,
} from "./Controls";
import { Badge, Kbd, SectionHeader, Separator, Surface } from "./Display";
import { Field } from "./Field";
import { Dialog, Menu, MenuItem, MenuSeparator, Tooltip } from "./Overlays";
import { Select } from "./Select";

export interface GalleryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Component gallery showcasing every `src/ui/` control in every variant, size, and state. */
export function GalleryDialog(props: GalleryDialogProps) {
  const sampleText = signal("clip_01");
  const sampleSelect = signal("ffmpeg_copy");
  const sampleSwitch = signal(true);
  const sampleRange = signal<[number, number]>([18, 72]);
  const sampleTab = signal<"clips" | "engine">("clips");
  const sampleSeg = signal<"copy" | "encode" | "nvencc">("copy");

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t("gallery.title")}
      description={t("gallery.description")}
      size="lg"
      footer={
        <Button variant="primary" onPress={() => props.onOpenChange(false)}>
          {t("common.close")}
        </Button>
      }
    >
      <Scroll class="max-h-[540px]" contentClass="gap-4 pe-2">
        <Surface class="gap-3">
          <SectionHeader title={t("gallery.buttonsSection")} meta="Button / IconButton" />
          <View class="flex-row flex-wrap items-center gap-2">
            <Button variant="primary" icon="scissors">
              {t("gallery.primaryAction")}
            </Button>
            <Button variant="secondary" icon="folder-open">
              {t("gallery.secondaryAction")}
            </Button>
            <Button variant="outline">{t("gallery.outlineButton")}</Button>
            <Button variant="ghost">{t("gallery.ghostButton")}</Button>
            <Button variant="danger" icon="trash">
              {t("common.delete")}
            </Button>
            <Button variant="primary" loading>
              {t("gallery.exporting")}
            </Button>
            <Button variant="secondary" disabled>
              {t("gallery.disabled")}
            </Button>
          </View>
          <View class="flex-row flex-wrap items-center gap-2">
            <Button size="xs">XS</Button>
            <Button size="sm">SM</Button>
            <Button size="md">MD</Button>
            <Button size="lg">LG</Button>
            <IconButton
              icon="play"
              size="sm"
              variant="outline"
              accessibilityLabel={t("gallery.playExample")}
              tooltip={<Tooltip shortcut="Space">{t("menu.playPause")}</Tooltip>}
            />
            <IconButton
              icon="settings"
              size="md"
              variant="ghost"
              accessibilityLabel={t("gallery.settingsExample")}
            />
          </View>
        </Surface>

        <Surface class="gap-3">
          <SectionHeader title={t("gallery.inputsSection")} meta="Field / Select / Switch" />
          <View class="flex-row gap-3">
            <Field
              label={t("dialogs.clipNameLabel")}
              value={sampleText()}
              onChange={sampleText.set}
              help={t("gallery.clipNameHelp")}
              class="flex-1"
            />
            <View class="flex-1 gap-1.5">
              <Text class="text-xs font-medium text-foreground">{t("gallery.clipEngine")}</Text>
              <Select
                accessibilityLabel={t("gallery.engineSelectExample")}
                value={sampleSelect()}
                onChange={sampleSelect.set}
                options={[
                  { value: "ffmpeg_copy", label: t("gallery.engineCopy") },
                  { value: "ffmpeg_encode", label: t("gallery.engineEncode") },
                  { value: "nvencc", label: t("gallery.engineNvencc") },
                ]}
              />
            </View>
          </View>
          <Switch
            checked={sampleSwitch()}
            onChange={sampleSwitch.set}
            label={t("gallery.faststartExampleLabel")}
            description={t("gallery.faststartExampleDesc")}
          />
        </Surface>

        <Surface class="gap-3">
          <SectionHeader title={t("gallery.segmentedSection")} meta="Tabs / SegmentedControl / Slider" />
          <Tabs accessibilityLabel={t("gallery.tabsExampleLabel")}>
            <Tab
              selected={sampleTab() === "clips"}
              onPress={() => sampleTab.set("clips")}
              icon="layers"
              badge="3"
            >
              {t("clips.tabClips")}
            </Tab>
            <Tab
              selected={sampleTab() === "engine"}
              onPress={() => sampleTab.set("engine")}
              icon="sliders"
            >
              {t("clips.tabEngine")}
            </Tab>
          </Tabs>
          <SegmentedControl
            accessibilityLabel={t("gallery.modeExampleLabel")}
            value={sampleSeg()}
            onChange={sampleSeg.set}
            options={[
              { value: "copy", label: t("engine.modeCopy"), icon: "zap" },
              { value: "encode", label: t("engine.modeEncode"), icon: "cpu" },
              { value: "nvencc", label: t("engine.modeNvencc"), icon: "film" },
            ]}
          />
          <Slider
            value={sampleRange()}
            min={0}
            max={100}
            step={1}
            accessibilityLabel={t("gallery.outExampleLabel")}
            startAccessibilityLabel={t("gallery.inExampleLabel")}
            formatBubble={(thumb) =>
              `${sampleRange()[thumb.start ? 0 : 1]}%`
            }
            onChange={(v) => {
              if (Array.isArray(v)) sampleRange.set(v);
            }}
          />
          <ProgressBar value={64} accessibilityLabel={t("gallery.progressExampleLabel")} />
        </Surface>

        <Surface class="gap-3">
          <SectionHeader title={t("gallery.badgesSection")} meta="Badge / Kbd / Menu" />
          <View class="flex-row flex-wrap items-center gap-2">
            <Badge>{t("gallery.defaultBadge")}</Badge>
            <Badge tone="primary">H.264</Badge>
            <Badge tone="success" dot>
              {t("topbar.ffmpegReady")}
            </Badge>
            <Badge tone="warning" dot>
              {t("gallery.nvenccMissing")}
            </Badge>
            <Badge tone="destructive">{t("gallery.failedBadge")}</Badge>
            <Separator vertical class="mx-1" />
            <Kbd>Space</Kbd>
            <Kbd>I</Kbd>
            <Kbd>O</Kbd>
            <Menu
              trigger={
                <Button variant="outline" size="sm" trailingIcon="chevron-down">
                  {t("gallery.actionMenu")}
                </Button>
              }
            >
              <MenuItem icon="edit" onSelect={() => {}}>
                {t("clips.rename")}
              </MenuItem>
              <MenuItem icon="copy" onSelect={() => {}}>
                {t("clips.duplicate")}
              </MenuItem>
              <MenuSeparator />
              <MenuItem icon="trash" destructive onSelect={() => {}}>
                {t("clips.deleteClip")}
              </MenuItem>
            </Menu>
          </View>
        </Surface>
      </Scroll>
    </Dialog>
  );
}
