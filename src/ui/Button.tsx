import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { type ColorToken, Icon, type IconName, type IconSize } from "./Icon";
import { FOCUS_RING, TRANSITION_BUTTON, TRANSITION_ICON_BUTTON } from "./motion";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ControlSize = "xs" | "sm" | "md" | "lg";

const VARIANT_BG: Record<ButtonVariant, string> = {
  primary:
    "bg-primary hover:bg-primary-hover active:bg-primary-active border border-transparent",
  secondary:
    "bg-secondary hover:bg-secondary-hover active:bg-accent border border-transparent",
  outline:
    "bg-transparent hover:bg-accent active:bg-secondary border border-border",
  ghost:
    "bg-transparent hover:bg-accent active:bg-secondary border border-transparent",
  danger:
    "bg-destructive hover:bg-destructive-hover active:opacity-90 border border-transparent",
};

const VARIANT_TEXT_CLASS: Record<ButtonVariant, string> = {
  primary: "text-primary-foreground",
  secondary: "text-secondary-foreground",
  outline: "text-foreground",
  ghost: "text-foreground",
  danger: "text-destructive-foreground",
};

const VARIANT_ICON_COLOR: Record<ButtonVariant, ColorToken> = {
  primary: "primary-foreground",
  secondary: "secondary-foreground",
  outline: "foreground",
  ghost: "foreground",
  danger: "destructive-foreground",
};

const SIZE_CLASSES: Record<ControlSize, string> = {
  xs: "min-h-6 px-2 gap-1 rounded-(--radius-sm)",
  sm: "min-h-7 px-2.5 gap-1.5 rounded-(--radius)",
  md: "min-h-8 px-3 gap-2 rounded-(--radius)",
  lg: "min-h-10 px-4 gap-2 rounded-(--radius)",
};

const TEXT_SIZE: Record<ControlSize, string> = {
  xs: "text-xs font-medium",
  sm: "text-xs font-medium",
  md: "text-sm font-medium",
  lg: "text-sm font-semibold",
};

const BUTTON_ICON_SIZE: Record<ControlSize, IconSize> = {
  xs: "xs",
  sm: "sm",
  md: "sm",
  lg: "md",
};

const ICON_BTN_SIZE: Record<ControlSize, string> = {
  xs: "size-6 rounded-(--radius-sm)",
  sm: "size-7 rounded-(--radius)",
  md: "size-8 rounded-(--radius)",
  lg: "size-10 rounded-(--radius)",
};

const ICON_BTN_GLYPH: Record<ControlSize, IconSize> = {
  xs: "xs",
  sm: "sm",
  md: "md",
  lg: "lg",
};

export interface ButtonProps {
  variant?: ButtonVariant;
  size?: ControlSize;
  icon?: IconName;
  trailingIcon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  selected?: boolean;
  expanded?: boolean;
  hasPopup?: boolean;
  accessibilityLabel?: string;
  tooltip?: JSX.Element;
  testID?: string;
  class?: string;
  onPress?: () => void;
  children: string;
}

/** Standard labeled command button wrapping `nsh/base`'s `Button`. */
export function Button(props: ButtonProps) {
  const variant = () => props.variant ?? "secondary";
  const size = () => props.size ?? "md";
  const isDisabled = () => !!props.disabled || !!props.loading;
  const iconColor = (): ColorToken => VARIANT_ICON_COLOR[variant()];

  return (
    <BaseButton
      disabled={isDisabled()}
      busy={props.loading}
      selected={props.selected}
      expanded={props.expanded}
      hasPopup={props.hasPopup}
      accessibilityLabel={props.accessibilityLabel}
      tooltip={props.tooltip}
      testID={props.testID}
      onPress={props.onPress}
      class={`flex-row items-center justify-center ${SIZE_CLASSES[size()]} ${VARIANT_BG[variant()]} ${TRANSITION_BUTTON} ${FOCUS_RING} selected:bg-accent disabled:opacity-45 ${props.class ?? ""}`}
    >
      <If when={props.loading}>
        <View class="animate-spin motion-reduce:animate-none">
          <Icon name="loader" size={BUTTON_ICON_SIZE[size()]} color={iconColor()} />
        </View>
      </If>
      <If when={!props.loading ? props.icon : null}>
        {(name) => (
          <Icon name={name()} size={BUTTON_ICON_SIZE[size()]} color={iconColor()} />
        )}
      </If>
      <Text class={`${TEXT_SIZE[size()]} ${VARIANT_TEXT_CLASS[variant()]}`}>
        {props.children}
      </Text>
      <If when={props.trailingIcon}>
        {(name) => (
          <Icon name={name()} size={BUTTON_ICON_SIZE[size()]} color={iconColor()} />
        )}
      </If>
    </BaseButton>
  );
}

export interface IconButtonProps {
  icon: IconName;
  accessibilityLabel: string;
  variant?: ButtonVariant;
  size?: ControlSize;
  disabled?: boolean;
  loading?: boolean;
  selected?: boolean;
  expanded?: boolean;
  hasPopup?: boolean;
  tooltip?: JSX.Element;
  testID?: string;
  class?: string;
  onPress?: () => void;
}

/** Square icon-only button wrapping `nsh/base`'s `Button`, always named for screen readers. */
export function IconButton(props: IconButtonProps) {
  const variant = () => props.variant ?? "ghost";
  const size = () => props.size ?? "md";
  const isDisabled = () => !!props.disabled || !!props.loading;
  const iconColor = (): ColorToken => VARIANT_ICON_COLOR[variant()];

  return (
    <BaseButton
      disabled={isDisabled()}
      busy={props.loading}
      selected={props.selected}
      expanded={props.expanded}
      hasPopup={props.hasPopup}
      accessibilityLabel={props.accessibilityLabel}
      tooltip={props.tooltip}
      testID={props.testID}
      onPress={props.onPress}
      class={`items-center justify-center ${ICON_BTN_SIZE[size()]} ${VARIANT_BG[variant()]} ${TRANSITION_ICON_BUTTON} ${FOCUS_RING} selected:bg-accent disabled:opacity-45 ${props.class ?? ""}`}
    >
      <If when={props.loading}>
        <View class="animate-spin motion-reduce:animate-none">
          <Icon name="loader" size={ICON_BTN_GLYPH[size()]} color={iconColor()} />
        </View>
      </If>
      <If when={!props.loading}>
        <Icon name={props.icon} size={ICON_BTN_GLYPH[size()]} color={iconColor()} />
      </If>
    </BaseButton>
  );
}
