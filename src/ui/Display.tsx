import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { type ColorToken, Icon, type IconName } from "./Icon";

export type BadgeTone = "neutral" | "primary" | "success" | "warning" | "destructive";

const BADGE_BG: Record<BadgeTone, string> = {
  neutral: "bg-muted border-border",
  primary: "bg-primary/15 border-primary/30",
  success: "bg-success/15 border-success/30",
  warning: "bg-warning/15 border-warning/30",
  destructive: "bg-destructive/15 border-destructive/30",
};

const BADGE_TEXT: Record<BadgeTone, string> = {
  neutral: "text-muted-foreground",
  primary: "text-primary",
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
};

const BADGE_DOT: Record<BadgeTone, string> = {
  neutral: "bg-muted-foreground",
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
};

export interface BadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  monospace?: boolean;
  class?: string;
  children: string;
}

/** Compact semantic status or metadata badge. */
export function Badge(props: BadgeProps) {
  const tone = () => props.tone ?? "neutral";
  return (
    <View
      class={`flex-row items-center gap-1.5 rounded-(--radius-sm) border px-2 py-0.5 ${BADGE_BG[tone()]} ${props.class ?? ""}`}
    >
      <If when={props.dot}>
        <View class={`size-1.5 rounded-(--radius-full) ${BADGE_DOT[tone()]}`} />
      </If>
      <Text
        class={`truncate text-xs font-medium ${props.monospace ? "font-mono tabular-nums" : ""} ${BADGE_TEXT[tone()]}`}
      >
        {props.children}
      </Text>
    </View>
  );
}

export interface SurfaceProps {
  elevated?: boolean;
  padded?: boolean;
  class?: string;
  children: JSX.Element;
}

/** Framed container using the app's container radius (`radius-lg`) and hairline border. */
export function Surface(props: SurfaceProps) {
  return (
    <View
      class={`rounded-(--radius-lg) border border-border ${
        props.elevated ? "bg-surface-elevated" : "bg-card"
      } ${props.padded !== false ? "p-3" : ""} ${props.class ?? ""}`}
    >
      {props.children}
    </View>
  );
}

export function Separator(props: { vertical?: boolean; class?: string }) {
  return (
    <View
      class={`${props.vertical ? "w-px self-stretch" : "h-px w-full"} bg-border ${props.class ?? ""}`}
    />
  );
}

export function SectionHeader(props: {
  title: string;
  meta?: string;
  trailing?: JSX.Element;
  class?: string;
}) {
  return (
    <View class={`flex-row items-center justify-between gap-2 ${props.class ?? ""}`}>
      <View class="flex-row items-baseline gap-2">
        <Text role="header" class="text-xs font-semibold text-foreground">
          {props.title}
        </Text>
        <If when={props.meta}>
          {(m) => <Text class="text-xs text-muted-foreground">{m()}</Text>}
        </If>
      </View>
      <If when={props.trailing}>{(t) => t()}</If>
    </View>
  );
}

export function Kbd(props: { children: string; class?: string }) {
  return (
    <View
      class={`rounded-(--radius-sm) border border-border bg-muted px-1.5 py-0.5 ${props.class ?? ""}`}
    >
      <Text class="font-mono text-xs text-muted-foreground">{props.children}</Text>
    </View>
  );
}

export function Spinner(props: { size?: "sm" | "md" | "lg"; color?: ColorToken }) {
  return (
    <View class="animate-spin motion-reduce:animate-none">
      <Icon
        name="loader"
        size={props.size ?? "md"}
        color={props.color ?? "primary"}
      />
    </View>
  );
}

export interface EmptyProps {
  icon: IconName;
  title: string;
  description?: string;
  action?: JSX.Element;
  class?: string;
}

/** Quiet, informative empty state explaining the next action. */
export function Empty(props: EmptyProps) {
  return (
    <View class={`items-center justify-center gap-3 p-6 ${props.class ?? ""}`}>
      <View class="size-11 items-center justify-center rounded-(--radius-lg) border border-border bg-muted">
        <Icon name={props.icon} size="lg" color="muted-foreground" />
      </View>
      <View class="items-center gap-1">
        <Text class="text-sm font-medium text-foreground">{props.title}</Text>
        <If when={props.description}>
          {(desc) => (
            <Text class="max-w-72 text-center text-xs text-muted-foreground">
              {desc()}
            </Text>
          )}
        </If>
      </View>
      <If when={props.action}>
        {(act) => <View class="mt-1 flex-row items-center gap-2">{act()}</View>}
      </If>
    </View>
  );
}
