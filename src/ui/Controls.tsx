import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { t } from "nsh/i18n";
import {
  Progress as BaseProgress,
  ResizablePanel as BaseResizablePanel,
  ResizablePanelGroup as BaseResizablePanelGroup,
  Slider as BaseSlider,
  type SliderThumbContext,
  type SliderValue,
  Switch as BaseSwitch,
  Tab as BaseTab,
  Tabs as BaseTabs,
  Toggle as BaseToggle,
  ToggleGroup as BaseToggleGroup,
  Toolbar as BaseToolbar,
  ToolbarGroup as BaseToolbarGroup,
  ToolbarSeparator as BaseToolbarSeparator,
} from "nsh/base";
import { Icon, type IconName } from "./Icon";
import { FOCUS_RING, TRANSITION_COLOR } from "./motion";

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  class?: string;
}

/** Styled toggle switch wrapping `nsh/base`'s `Switch` with visible track and thumb. */
export function Switch(props: SwitchProps) {
  return (
    <BaseSwitch
      checked={props.checked}
      onChange={({ checked }) => props.onChange(checked)}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      testID={props.testID}
      class={`flex-row items-start gap-2.5 disabled:opacity-45 ${FOCUS_RING} ${props.class ?? ""}`}
      trackClass="mt-0.5 h-5 w-9 shrink-0 justify-center rounded-(--radius-full) bg-input p-0.5 transition-colors duration-150 ease-out checked:bg-primary motion-reduce:transition-none"
      thumbClass="size-4 rounded-(--radius-full) bg-background shadow-sm transition-transform duration-150 ease-out checked:translate-x-4 motion-reduce:transition-none"
    >
      <If when={props.label || props.description}>
        <View class="flex-1 min-w-0 gap-0.5">
          <If when={props.label}>
            {(lbl) => <Text class="text-sm text-foreground">{lbl()}</Text>}
          </If>
          <If when={props.description}>
            {(desc) => (
              <Text class="text-xs text-muted-foreground">{desc()}</Text>
            )}
          </If>
        </View>
      </If>
    </BaseSwitch>
  );
}

export interface SliderProps {
  value: SliderValue;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  accessibilityLabel: string;
  startAccessibilityLabel?: string;
  formatBubble?: (thumb: SliderThumbContext) => string;
  onChange: (value: SliderValue) => void;
  onChangeEnd?: (value: SliderValue) => void;
  testID?: string;
  class?: string;
}

/** Styled single or dual-thumb range slider wrapping `nsh/base`'s `Slider`. */
export function Slider(props: SliderProps) {
  return (
    <BaseSlider
      value={props.value}
      min={props.min ?? 0}
      max={props.max ?? 100}
      step={props.step ?? 1}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel}
      startAccessibilityLabel={props.startAccessibilityLabel}
      onChange={({ value }) => props.onChange(value)}
      onChangeEnd={(e) => props.onChangeEnd?.(e.value)}
      testID={props.testID}
      class={`w-full ${props.class ?? ""}`}
      trackClass="group h-6 w-full justify-center disabled:opacity-45"
      indicatorClass="h-1.5 w-full rounded-(--radius-full) bg-timeline-track"
      rangeClass="rounded-(--radius-full) bg-timeline-active"
      thumbClass={`group size-4 rounded-(--radius-full) border-2 border-primary bg-surface-elevated shadow transition-transform duration-150 ease-out hover:scale-110 data-dragging:scale-115 motion-reduce:transition-none motion-reduce:hover:scale-100 ${FOCUS_RING}`}
      renderThumb={
        props.formatBubble
          ? (thumb) => (
              <View
                class={`absolute ${
                  thumb.start ? "bottom-6" : "bottom-6"
                } left-1/2 -translate-x-1/2 rounded-(--radius-sm) border border-border bg-popover px-1.5 py-0.5 shadow opacity-0 transition-opacity duration-120 ease-out group-hover:opacity-100 group-data-dragging:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none`}
              >
                <Text class="whitespace-nowrap font-mono tabular-nums text-xs text-popover-foreground">
                  {props.formatBubble!(thumb)}
                </Text>
              </View>
            )
          : undefined
      }
    />
  );
}

export interface PlayheadSliderProps {
  value: number;
  max: number;
  step?: number;
  disabled?: boolean;
  accessibilityLabel: string;
  formatBubble?: () => string;
  onChange: (value: number) => void;
  testID?: string;
  class?: string;
}

/** Full-height transparent-track playhead scrubber wrapping `nsh/base`'s `Slider` over a timeline canvas. */
export function PlayheadSlider(props: PlayheadSliderProps) {
  return (
    <BaseSlider
      value={props.value}
      min={0}
      max={props.max}
      step={props.step ?? 0.05}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel}
      onChange={({ value }) => {
        if (typeof value === "number") props.onChange(value);
      }}
      testID={props.testID}
      class={`absolute inset-0 ${props.class ?? ""}`}
      trackClass="group h-full w-full justify-center"
      indicatorClass="h-full w-full"
      rangeClass="bg-transparent"
      thumbClass={`group h-full w-3 items-center justify-center ${FOCUS_RING}`}
      renderThumb={
        props.formatBubble
          ? () => (
              <View class="absolute -top-6 left-1/2 -translate-x-1/2 rounded-(--radius-sm) border border-border bg-popover px-1.5 py-0.5 shadow opacity-0 transition-opacity duration-120 ease-out group-hover:opacity-100 group-data-dragging:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none">
                <Text class="whitespace-nowrap font-mono tabular-nums text-xs text-popover-foreground">
                  {props.formatBubble!()}
                </Text>
              </View>
            )
          : undefined
      }
    />
  );
}

export interface TabsProps {
  accessibilityLabel: string;
  class?: string;
  children: JSX.Element;
}

/** Segmented tab bar wrapping `nsh/base`'s `Tabs` with native spring sliding selection indicator. */
export function Tabs(props: TabsProps) {
  return (
    <BaseTabs
      orientation="horizontal"
      accessibilityLabel={props.accessibilityLabel}
      class={`flex-row items-center rounded-(--radius) bg-muted p-1 ${props.class ?? ""}`}
      indicatorClass="inset-y-1 rounded-(--radius-sm) bg-surface-elevated shadow-sm"
    >
      {props.children}
    </BaseTabs>
  );
}

export interface TabProps {
  selected: boolean;
  onPress: () => void;
  icon?: IconName;
  badge?: string;
  disabled?: boolean;
  testID?: string;
  children: string;
}

/** Tab item inside `Tabs`, wrapping `nsh/base`'s `Tab`. */
export function Tab(props: TabProps) {
  return (
    <BaseTab
      selected={props.selected}
      disabled={props.disabled}
      onPress={props.onPress}
      testID={props.testID}
      class={`group flex-1 flex-row items-center justify-center gap-1.5 rounded-(--radius-sm) px-2.5 py-1.5 ${TRANSITION_COLOR} ${FOCUS_RING} disabled:opacity-40`}
    >
      <If when={props.icon}>
        {(name) => (
          <Icon
            name={name()}
            size="sm"
            color={props.selected ? "foreground" : "muted-foreground"}
          />
        )}
      </If>
      <Text
        class={`text-xs font-medium ${
          props.selected ? "text-foreground" : "text-muted-foreground"
        }`}
      >
        {props.children}
      </Text>
      <If when={props.badge}>
        {(b) => (
          <View class="rounded-(--radius-sm) bg-secondary px-1.5 py-0.5">
            <Text class="font-mono tabular-nums text-xs text-secondary-foreground">
              {b()}
            </Text>
          </View>
        )}
      </If>
    </BaseTab>
  );
}

export interface ToggleOption<T extends string = string> {
  value: T;
  label: string;
  icon?: IconName;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string> {
  options: readonly ToggleOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  disabled?: boolean;
  class?: string;
}

/** Unified segmented control wrapping `nsh/base`'s `ToggleGroup` + `Toggle`. */
export function SegmentedControl<T extends string = string>(
  props: SegmentedControlProps<T>,
) {
  return (
    <BaseToggleGroup
      axis="horizontal"
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel}
      class={`flex-row overflow-hidden rounded-(--radius) border border-border bg-muted ${props.class ?? ""}`}
    >
      <Each of={props.options} key={(opt) => opt.value}>
        {(opt, index) => (
          <BaseToggle
            pressed={props.value === opt().value}
            disabled={opt().disabled}
            onChange={({ pressed }) => {
              if (pressed || props.value !== opt().value) {
                props.onChange(opt().value);
              }
            }}
            class={`group flex-1 flex-row items-center justify-center gap-1.5 px-2.5 py-1.5 ${
              index() > 0 ? "border-l border-border" : ""
            } ${TRANSITION_COLOR} ${FOCUS_RING} hover:bg-accent/60 aria-pressed:bg-surface-elevated disabled:opacity-40`}
          >
            <If when={opt().icon}>
              {(icon) => (
                <Icon
                  name={icon()}
                  size="sm"
                  color={
                    props.value === opt().value ? "primary" : "muted-foreground"
                  }
                />
              )}
            </If>
            <Text
              class={`truncate text-xs font-medium ${
                props.value === opt().value
                  ? "text-foreground"
                  : "text-muted-foreground"
              }`}
            >
              {opt().label}
            </Text>
          </BaseToggle>
        )}
      </Each>
    </BaseToggleGroup>
  );
}

export interface ToolbarProps {
  accessibilityLabel: string;
  class?: string;
  children: JSX.Element;
}

/** Accessible keyboard-navigable horizontal toolbar wrapping `nsh/base`'s `Toolbar`. */
export function Toolbar(props: ToolbarProps) {
  return (
    <BaseToolbar
      axis="horizontal"
      accessibilityLabel={props.accessibilityLabel}
      class={`flex-row items-center gap-1.5 ${props.class ?? ""}`}
    >
      {props.children}
    </BaseToolbar>
  );
}

export function ToolbarGroup(props: {
  accessibilityLabel?: string;
  class?: string;
  children: JSX.Element;
}) {
  return (
    <BaseToolbarGroup
      accessibilityLabel={props.accessibilityLabel}
      class={`flex-row items-center gap-1 ${props.class ?? ""}`}
    >
      {props.children}
    </BaseToolbarGroup>
  );
}

export function ToolbarSeparator() {
  return <BaseToolbarSeparator class="mx-1 h-4 w-px bg-border" />;
}

export interface ProgressBarProps {
  value: number;
  indeterminate?: boolean;
  accessibilityLabel: string;
  class?: string;
}

/** Linear progress bar wrapping `nsh/base`'s `Progress`. */
export function ProgressBar(props: ProgressBarProps) {
  return (
    <BaseProgress
      value={Math.max(0, Math.min(100, props.value))}
      indeterminate={props.indeterminate}
      accessibilityLabel={props.accessibilityLabel}
      class={`w-full ${props.class ?? ""}`}
      trackClass="h-2 w-full overflow-hidden rounded-(--radius-full) bg-muted"
      indicatorClass={`h-full rounded-(--radius-full) bg-primary ${
        props.indeterminate ? "w-1/3" : ""
      }`}
    />
  );
}

export interface ResizableGroupProps {
  axis?: "horizontal" | "vertical";
  class?: string;
  onResize?: (sizes: number[]) => void;
  children: JSX.Element;
}

/** Resizable multi-pane container wrapping `nsh/base`'s `ResizablePanelGroup`. */
export function ResizableGroup(props: ResizableGroupProps) {
  return (
    <BaseResizablePanelGroup
      axis={props.axis ?? "horizontal"}
      handleClass="bg-border group-hover:bg-primary/60 group-active:bg-primary transition-colors duration-150 motion-reduce:transition-none"
      handleThumbClass="h-8 w-1 rounded-(--radius-full) bg-muted-foreground opacity-0 group-hover:opacity-60 group-active:opacity-100 transition-opacity duration-150 motion-reduce:transition-none"
      handleAccessibilityLabel={t("common.resizeHandle")}
      onResize={(e) => props.onResize?.(e.sizes)}
      class={`flex-1 ${props.class ?? ""}`}
    >
      {props.children}
    </BaseResizablePanelGroup>
  );
}

export interface ResizablePaneProps {
  size?: number;
  minSize?: number;
  maxSize?: number;
  fixed?: boolean;
  visible?: boolean;
  class?: string;
  onResize?: (size: number) => void;
  children: JSX.Element;
}

/** Individual pane inside `ResizableGroup`, wrapping `nsh/base`'s `ResizablePanel`. */
export function ResizablePane(props: ResizablePaneProps) {
  return (
    <BaseResizablePanel
      size={props.size}
      minSize={props.minSize}
      maxSize={props.maxSize}
      fixed={props.fixed}
      visible={props.visible}
      onResize={(e) => props.onResize?.(e.size)}
      class={props.class}
    >
      {props.children}
    </BaseResizablePanel>
  );
}
