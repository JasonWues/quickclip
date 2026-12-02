import { Scroll, signal, Text, View } from "nsh";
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
      title="UI 组件库预览"
      description="统一基于 nsh/base 行为层与 theme.json 语义 Token 构建，可在浅色与深色模式下核验所有状态。"
      size="lg"
      footer={
        <Button variant="primary" onPress={() => props.onOpenChange(false)}>
          关闭
        </Button>
      }
    >
      <Scroll class="max-h-[540px]" contentClass="gap-4 pe-2">
        <Surface class="gap-3">
          <SectionHeader title="按钮变体与尺寸" meta="Button / IconButton" />
          <View class="flex-row flex-wrap items-center gap-2">
            <Button variant="primary" icon="scissors">
              主要动作
            </Button>
            <Button variant="secondary" icon="folder-open">
              次要动作
            </Button>
            <Button variant="outline">描边按钮</Button>
            <Button variant="ghost">幽灵按钮</Button>
            <Button variant="danger" icon="trash">
              删除
            </Button>
            <Button variant="primary" loading>
              导出中
            </Button>
            <Button variant="secondary" disabled>
              已禁用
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
              accessibilityLabel="播放示例"
              tooltip={<Tooltip shortcut="Space">播放 / 暂停</Tooltip>}
            />
            <IconButton
              icon="settings"
              size="md"
              variant="ghost"
              accessibilityLabel="设置示例"
            />
          </View>
        </Surface>

        <Surface class="gap-3">
          <SectionHeader title="输入、选择与开关" meta="Field / Select / Switch" />
          <View class="flex-row gap-3">
            <Field
              label="片段名称"
              value={sampleText()}
              onChange={sampleText.set}
              help="支持中文与常规文件名字符"
              class="flex-1"
            />
            <View class="flex-1 gap-1.5">
              <Text class="text-xs font-medium text-foreground">截取引擎</Text>
              <Select
                accessibilityLabel="示例引擎选择"
                value={sampleSelect()}
                onChange={sampleSelect.set}
                options={[
                  { value: "ffmpeg_copy", label: "FFmpeg 无损直剪" },
                  { value: "ffmpeg_encode", label: "FFmpeg 精确重编码" },
                  { value: "nvencc", label: "NVEncC 硬件加速" },
                ]}
              />
            </View>
          </View>
          <Switch
            checked={sampleSwitch()}
            onChange={sampleSwitch.set}
            label="导出 MP4 时写入 faststart 元数据"
            description="优化网络播放起播速度"
          />
        </Surface>

        <Surface class="gap-3">
          <SectionHeader title="分段、标签与区间滑块" meta="Tabs / SegmentedControl / Slider" />
          <Tabs accessibilityLabel="示例标签栏">
            <Tab
              selected={sampleTab() === "clips"}
              onPress={() => sampleTab.set("clips")}
              icon="layers"
              badge="3"
            >
              片段队列
            </Tab>
            <Tab
              selected={sampleTab() === "engine"}
              onPress={() => sampleTab.set("engine")}
              icon="sliders"
            >
              导出引擎
            </Tab>
          </Tabs>
          <SegmentedControl
            accessibilityLabel="示例模式切换"
            value={sampleSeg()}
            onChange={sampleSeg.set}
            options={[
              { value: "copy", label: "无损直剪", icon: "zap" },
              { value: "encode", label: "FFmpeg 编码", icon: "cpu" },
              { value: "nvencc", label: "NVEncC", icon: "film" },
            ]}
          />
          <Slider
            value={sampleRange()}
            min={0}
            max={100}
            step={1}
            accessibilityLabel="示例出点"
            startAccessibilityLabel="示例入点"
            formatBubble={(thumb) =>
              `${sampleRange()[thumb.start ? 0 : 1]}%`
            }
            onChange={(v) => {
              if (Array.isArray(v)) sampleRange.set(v);
            }}
          />
          <ProgressBar value={64} accessibilityLabel="示例进度条" />
        </Surface>

        <Surface class="gap-3">
          <SectionHeader title="徽章、键帽与菜单" meta="Badge / Kbd / Menu" />
          <View class="flex-row flex-wrap items-center gap-2">
            <Badge>默认</Badge>
            <Badge tone="primary">H.264</Badge>
            <Badge tone="success" dot>
              FFmpeg 就绪
            </Badge>
            <Badge tone="warning" dot>
              未检测到 NVEncC
            </Badge>
            <Badge tone="destructive">失败</Badge>
            <Separator vertical class="mx-1" />
            <Kbd>Space</Kbd>
            <Kbd>I</Kbd>
            <Kbd>O</Kbd>
            <Menu
              trigger={
                <Button variant="outline" size="sm" trailingIcon="chevron-down">
                  操作菜单
                </Button>
              }
            >
              <MenuItem icon="edit" onSelect={() => {}}>
                重命名…
              </MenuItem>
              <MenuItem icon="copy" onSelect={() => {}}>
                复制片段
              </MenuItem>
              <MenuSeparator />
              <MenuItem icon="trash" destructive onSelect={() => {}}>
                删除片段
              </MenuItem>
            </Menu>
          </View>
        </Surface>
      </Scroll>
    </Dialog>
  );
}
