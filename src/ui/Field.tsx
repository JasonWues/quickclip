import type { InputRef, ViewRef } from "nsh";
import { signal, Text, View } from "nsh";
import { Input as BaseInput } from "nsh/base";
import type { ControlSize } from "./Button";
import { FOCUS_RING, TRANSITION_COLOR } from "./motion";

const INPUT_SIZE: Record<ControlSize, string> = {
  xs: "min-h-6 px-2 text-xs rounded-(--radius-sm)",
  sm: "min-h-7 px-2.5 text-xs rounded-(--radius)",
  md: "min-h-8 px-3 text-sm rounded-(--radius)",
  lg: "min-h-10 px-3.5 text-sm rounded-(--radius)",
};

export interface TextInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  size?: ControlSize;
  monospace?: boolean;
  multiline?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  accessibilityLabel?: string;
  accessibilityDescribedBy?: ViewRef | null;
  testID?: string;
  class?: string;
  onSubmit?: () => void;
  onBlur?: () => void;
  ref?: (input: InputRef) => void;
}

/** Styled single-line or multi-line input wrapping `nsh/base`'s `Input`. */
export function TextInput(props: TextInputProps) {
  const size = () => props.size ?? "md";
  return (
    <BaseInput
      ref={props.ref}
      value={props.value}
      onChange={({ value }) => props.onChange(value)}
      onSubmit={() => props.onSubmit?.()}
      onBlur={() => props.onBlur?.()}
      placeholder={props.placeholder}
      multiline={props.multiline}
      readonly={props.disabled}
      accessibilityLabel={props.accessibilityLabel}
      accessibilityState={{ invalid: !!props.invalid, disabled: !!props.disabled }}
      accessibilityDescribedBy={props.accessibilityDescribedBy ?? null}
      testID={props.testID}
      class={`border bg-surface-elevated text-foreground placeholder:text-muted-foreground ${
        props.multiline ? "min-h-20 py-2 px-3 text-sm rounded-(--radius)" : INPUT_SIZE[size()]
      } ${props.monospace ? "font-mono tabular-nums" : ""} ${
        props.invalid
          ? "border-destructive focus:border-destructive"
          : "border-input focus:border-ring"
      } ${props.disabled ? "opacity-50" : ""} ${TRANSITION_COLOR} ${FOCUS_RING} ${props.class ?? ""}`}
    />
  );
}

export interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  help?: string;
  error?: string | null;
  size?: ControlSize;
  monospace?: boolean;
  multiline?: boolean;
  disabled?: boolean;
  testID?: string;
  class?: string;
  onSubmit?: () => void;
  onBlur?: () => void;
  ref?: (input: InputRef) => void;
}

/** Form field combining visible label, styled `TextInput`, and inline help or validation message. */
export function Field(props: FieldProps) {
  const messageRef = signal<ViewRef>();
  const message = () => props.error ?? props.help;

  return (
    <View class={`gap-1.5 ${props.class ?? ""}`}>
      <Text class="text-xs font-medium text-foreground">{props.label}</Text>
      <TextInput
        ref={props.ref}
        value={props.value}
        onChange={props.onChange}
        placeholder={props.placeholder}
        size={props.size}
        monospace={props.monospace}
        multiline={props.multiline}
        disabled={props.disabled}
        invalid={!!props.error}
        accessibilityLabel={props.label}
        accessibilityDescribedBy={message() ? messageRef() ?? null : null}
        testID={props.testID}
        onSubmit={props.onSubmit}
        onBlur={props.onBlur}
      />
      <If when={message()}>
        {(msg) => (
          <Text
            ref={messageRef}
            class={`text-xs ${props.error ? "text-destructive" : "text-muted-foreground"}`}
          >
            {msg()}
          </Text>
        )}
      </If>
    </View>
  );
}
