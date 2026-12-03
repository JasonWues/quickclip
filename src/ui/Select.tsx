import { signal, Text, View } from "nsh";
import { Select as BaseSelect, type SelectItem } from "nsh/base";
import { t } from "nsh/i18n";
import type { ControlSize } from "./Button";
import { Icon } from "./Icon";
import {
  FOCUS_RING,
  POPUP_ENDING,
  POPUP_STARTING,
  POPUP_SURFACE,
  TRANSITION_COLOR,
} from "./motion";

const TRIGGER_SIZE: Record<ControlSize, string> = {
  xs: "min-h-6 px-2 text-xs rounded-(--radius-sm)",
  sm: "min-h-7 px-2.5 text-xs rounded-(--radius)",
  md: "min-h-8 px-3 text-sm rounded-(--radius)",
  lg: "min-h-10 px-3.5 text-sm rounded-(--radius)",
};

const TRIGGER_TEXT: Record<ControlSize, string> = {
  xs: "text-xs",
  sm: "text-xs",
  md: "text-sm",
  lg: "text-sm",
};

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
}

export interface SelectProps {
  options: readonly SelectOption[];
  value: string | null;
  onChange: (value: string) => void;
  placeholder?: string;
  size?: ControlSize;
  disabled?: boolean;
  accessibilityLabel: string;
  testID?: string;
  class?: string;
}

/** Styled dropdown select wrapping `nsh/base`'s `Select` (matching trigger width on desktop). */
export function Select(props: SelectProps) {
  const open = signal(false);
  const size = () => props.size ?? "md";

  const items = (): SelectItem[] =>
    props.options.map((opt) => ({
      value: opt.value,
      title: opt.label,
      disabled: opt.disabled,
      group: opt.group ?? null,
    }));

  const currentLabel = () => {
    const found = props.options.find((opt) => opt.value === props.value);
    return found ? found.label : props.placeholder ?? t("common.selectPlaceholder");
  };

  const hasSelection = () =>
    props.options.some((opt) => opt.value === props.value);

  return (
    <BaseSelect
      items={items()}
      value={props.value}
      open={open()}
      onOpenChange={(e) => open.set(e.open)}
      onChange={(e) => {
        if (e.value !== null) props.onChange(e.value);
      }}
      disabled={props.disabled}
      placeholder={props.placeholder}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      offset={4}
      cover={false}
      popupClass={POPUP_SURFACE}
      popupStartingClass={POPUP_STARTING}
      popupEndingClass={POPUP_ENDING}
      listClass="gap-0.5"
      groupClass="px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground"
      itemClass={`group flex-row items-center justify-between gap-2 rounded-(--radius-sm) px-2.5 py-1.5 ${TRANSITION_COLOR} hover:bg-accent focus:bg-accent selected:bg-accent/70 disabled:opacity-40`}
      class={props.class}
      renderItem={(entry) => (
        <View class="flex-1 flex-row items-center justify-between gap-2">
          <Text class="text-sm text-popover-foreground group-selected:font-medium">
            {entry.title}
          </Text>
          <View class="opacity-0 group-selected:opacity-100">
            <Icon name="check" size="sm" color="primary" />
          </View>
        </View>
      )}
      trigger={
        <View
          class={`flex-row items-center justify-between gap-2 border border-input bg-surface-elevated hover:bg-accent/50 ${
            open() ? "border-ring bg-accent/40" : ""
          } ${TRIGGER_SIZE[size()]} ${TRANSITION_COLOR} ${FOCUS_RING} ${
            props.disabled ? "opacity-45" : ""
          }`}
        >
          <Text
            class={`flex-1 truncate ${TRIGGER_TEXT[size()]} ${
              hasSelection() ? "text-foreground" : "text-muted-foreground"
            }`}
          >
            {currentLabel()}
          </Text>
          <Icon name="chevron-down" size="sm" color="muted-foreground" />
        </View>
      }
    />
  );
}
