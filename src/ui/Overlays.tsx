import type { JSX } from "nsh";
import { cleanup, effect, Overlay, platform, signal, Text, View } from "nsh";
import { t } from "nsh/i18n";
import {
  AlertDialog,
  Dialog as BaseDialog,
  Menu as BaseMenu,
  MenuItem as BaseMenuItem,
  MenuSeparator as BaseMenuSeparator,
  Popover as BasePopover,
  Submenu as BaseSubmenu,
  TitleBar as BaseTitleBar,
  Toast as BaseToast,
  ToastManager,
  ToastStack,
  Tooltip as BaseTooltip,
  type ToastEntry,
} from "nsh/base";
import { Button } from "./Button";
import { type ColorToken, Icon, type IconName } from "./Icon";
import {
  POPUP_ENDING,
  POPUP_STARTING,
  POPUP_SURFACE,
  TRANSITION_COLOR,
} from "./motion";

/** App-owned custom desktop title bar wrapping `nsh/base`'s `TitleBar`. */
export function AppTitleBar(props: { class?: string; children: JSX.Element }) {
  return (
    <BaseTitleBar
      class={`items-center border-b border-border bg-surface ${props.class ?? ""}`}
    >
      <View class="flex-1 flex-row items-center justify-between gap-3 px-3 min-w-0 overflow-hidden">
        {props.children}
      </View>
    </BaseTitleBar>
  );
}

/** Styled Tooltip bubble passed via any element's `tooltip` prop. */
export function Tooltip(props: {
  children: string;
  shortcut?: string;
  placement?: "top" | "bottom" | "left" | "right";
}) {
  return (
    <BaseTooltip
      placement={props.placement ?? "top"}
      offset={6}
      class="flex-row items-center gap-2 rounded-(--radius) border border-border bg-popover px-2.5 py-1 shadow-md transition duration-120 ease-out motion-reduce:transition-none"
      startingClass="opacity-0 scale-95"
      endingClass="opacity-0 scale-95 duration-100"
    >
      <Text class="text-xs text-popover-foreground">{props.children}</Text>
      <If when={props.shortcut}>
        {(sc) => (
          <View class="rounded-(--radius-sm) bg-muted px-1 py-0.5">
            <Text class="font-mono text-xs text-muted-foreground">{sc()}</Text>
          </View>
        )}
      </If>
    </BaseTooltip>
  );
}

/** Styled anchored dropdown menu wrapping `nsh/base`'s `Menu`. */
export function Menu(props: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger: JSX.Element;
  placement?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  children: JSX.Element;
}) {
  return (
    <BaseMenu
      open={props.open}
      onOpenChange={(e) => props.onOpenChange?.(e.open)}
      placement={props.placement ?? "bottom"}
      align={props.align ?? "end"}
      offset={4}
      popupClass={`min-w-44 ${POPUP_SURFACE}`}
      popupStartingClass={POPUP_STARTING}
      popupEndingClass={POPUP_ENDING}
      backdropClass={platform.desktop ? "bg-transparent" : "bg-background/50"}
      trigger={props.trigger}
    >
      {props.children}
    </BaseMenu>
  );
}

export function MenuItem(props: {
  icon?: IconName;
  shortcut?: string;
  checked?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: string;
}) {
  const iconColor = (): ColorToken =>
    props.destructive ? "destructive" : "muted-foreground";

  return (
    <BaseMenuItem
      checked={props.checked}
      destructive={props.destructive}
      disabled={props.disabled}
      onSelect={props.onSelect}
      class={`group flex-row items-center justify-between gap-3 rounded-(--radius-sm) px-2.5 py-1.5 ${TRANSITION_COLOR} hover:bg-accent focus:bg-accent data-destructive:hover:bg-destructive/15 data-destructive:focus:bg-destructive/15 disabled:opacity-40`}
    >
      <View class="flex-row items-center gap-2">
        <If when={props.checked !== undefined}>
          <View class="w-4 items-center justify-center">
            <If when={props.checked}>
              <Icon name="check" size="sm" color="primary" />
            </If>
          </View>
        </If>
        <If when={props.icon}>
          {(name) => <Icon name={name()} size="sm" color={iconColor()} />}
        </If>
        <Text
          class={`text-sm ${
            props.destructive ? "text-destructive" : "text-popover-foreground"
          }`}
        >
          {props.children}
        </Text>
      </View>
      <If when={props.shortcut}>
        {(sc) => (
          <Text class="font-mono text-xs text-muted-foreground">{sc()}</Text>
        )}
      </If>
    </BaseMenuItem>
  );
}

export function MenuSeparator() {
  return <BaseMenuSeparator class="my-1 h-px bg-border" />;
}

export function Submenu(props: {
  label: string;
  icon?: IconName;
  children: JSX.Element;
}) {
  return (
    <BaseSubmenu
      offset={4}
      trigger={
        <View
          class={`flex-row items-center justify-between gap-3 rounded-(--radius-sm) px-2.5 py-1.5 ${TRANSITION_COLOR} hover:bg-accent focus:bg-accent`}
        >
          <View class="flex-row items-center gap-2">
            <If when={props.icon}>
              {(name) => <Icon name={name()} size="sm" color="muted-foreground" />}
            </If>
            <Text class="text-sm text-popover-foreground">{props.label}</Text>
          </View>
          <Icon name="chevron-right" size="sm" color="muted-foreground" />
        </View>
      }
      back={
        <View class="flex-row items-center gap-2 border-b border-border px-2.5 py-2">
          <Icon name="chevron-left" size="sm" color="muted-foreground" />
          <Text class="text-sm font-medium text-popover-foreground">
            {props.label}
          </Text>
        </View>
      }
    >
      {props.children}
    </BaseSubmenu>
  );
}

export function Popover(props: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger: JSX.Element;
  placement?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  class?: string;
  children: JSX.Element;
}) {
  return (
    <BasePopover
      open={props.open}
      onOpenChange={(e) => props.onOpenChange?.(e.open)}
      placement={props.placement ?? "bottom"}
      align={props.align ?? "end"}
      offset={6}
      popupClass={`${POPUP_SURFACE} p-3 ${props.class ?? ""}`}
      popupStartingClass={POPUP_STARTING}
      popupEndingClass={POPUP_ENDING}
      trigger={props.trigger}
    >
      {props.children}
    </BasePopover>
  );
}

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  size?: "sm" | "md" | "lg";
  children: JSX.Element;
  footer?: JSX.Element;
  testID?: string;
}

const DIALOG_WIDTH = {
  sm: "w-[400px]",
  md: "w-[520px]",
  lg: "w-[680px]",
} as const;

/** Titled modal dialog wrapping `nsh/base`'s `Dialog`. */
export function Dialog(props: DialogProps) {
  const widthClass = () => DIALOG_WIDTH[props.size ?? "md"];
  return (
    <BaseDialog
      open={props.open}
      onOpenChange={(e) => props.onOpenChange(e.open)}
      accessibilityLabel={props.title}
      accessibilityDescription={props.description}
      testID={props.testID}
      animation="fade"
      backdropClass={platform.desktop ? "bg-background/40" : "bg-background/60"}
      class={`m-auto ${widthClass()} max-w-[92%] max-h-[86%] gap-4 rounded-(--radius-lg) border border-border bg-popover p-5 shadow-xl`}
    >
      <View class="gap-1">
        <Text role="header" class="text-base font-semibold text-popover-foreground">
          {props.title}
        </Text>
        <If when={props.description}>
          {(desc) => (
            <Text class="text-xs text-muted-foreground">{desc()}</Text>
          )}
        </If>
      </View>
      {props.children}
      <If when={props.footer}>
        {(foot) => (
          <View class="flex-row items-center justify-end gap-2 pt-1">
            {foot()}
          </View>
        )}
      </If>
    </BaseDialog>
  );
}

/** Platform-native confirmation alert for consequential or destructive actions. */
export async function confirmAction(options: {
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
}): Promise<boolean> {
  const { action } = await AlertDialog.show({
    title: options.title,
    description: options.description,
    actions: [
      { id: "cancel", label: options.cancelLabel ?? t("common.cancel"), role: "cancel" },
      {
        id: "confirm",
        label: options.confirmLabel,
        role: options.destructive ? "destructive" : "default",
      },
    ],
  });
  return action === "confirm";
}

export type ToastTone = "info" | "success" | "warning" | "error";

export interface ToastPayload {
  title: string;
  description?: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
}

const toastManager = new ToastManager({ duration: 240, exitDuration: 180 });
const toastEntries = signal<ToastEntry[]>([]);
const toastPaused = signal(false);
let toastCounter = 0;

function syncToasts() {
  toastEntries.set(toastManager.visible(4));
}

export const toast = {
  show(payload: ToastPayload, timeout = 4200): string {
    const id = `toast-${++toastCounter}`;
    toastManager.push(id, payload, { timeout });
    syncToasts();
    return id;
  },
  dismiss(id: string) {
    toastManager.dismiss(id);
    syncToasts();
  },
  dismissAll() {
    toastManager.dismissAll();
    syncToasts();
  },
};

function toneIcon(tone: ToastTone): { name: IconName; color: ColorToken } {
  switch (tone) {
    case "success":
      return { name: "check-circle", color: "success" };
    case "warning":
      return { name: "alert-circle", color: "warning" };
    case "error":
      return { name: "alert-circle", color: "destructive" };
    default:
      return { name: "info", color: "primary" };
  }
}

/** Root overlay hosting the app's `ToastStack`. */
export function ToastHost() {
  effect(() => {
    const timer = setInterval(() => {
      if (toastManager.isEmpty()) return;
      const result = toastManager.advance(toastPaused());
      if (result.changed) {
        syncToasts();
      }
    }, 100);
    cleanup(() => clearInterval(timer));
  });

  return (
    <If when={toastEntries().length > 0}>
      <Overlay class="pointer-events-none fixed top-12 right-4 items-end">
        <ToastStack
          placement="topRight"
          class="pointer-events-auto w-80"
          onExpandedChange={(e) => toastPaused.set(e.expanded)}
          onCancel={() => {
            const list = toastEntries();
            const newest = list[list.length - 1];
            if (newest) toast.dismiss(newest.id);
          }}
        >
          <Each of={toastEntries()} key={(entry) => entry.id}>
            {(entry) => {
              const data = () => entry().value as ToastPayload;
              const iconInfo = () => toneIcon(data().tone ?? "info");
              return (
                <BaseToast
                  transitionStatus={entry().status}
                  onDismissRequest={() => toast.dismiss(entry().id)}
                  accessibilityLabel={
                    data().description
                      ? `${data().title}，${data().description}`
                      : data().title
                  }
                  class="flex-row items-start gap-2.5 rounded-(--radius-lg) border border-border bg-popover p-3 shadow-lg transition duration-200 ease-out motion-reduce:transition-none"
                  startingClass="opacity-0 -translate-y-2 scale-95"
                  endingClass="opacity-0 translate-x-4 scale-95 duration-150"
                  swipingClass="transition-none"
                >
                  <View class="pt-0.5">
                    <Icon
                      name={iconInfo().name}
                      size="md"
                      color={iconInfo().color}
                    />
                  </View>
                  <View class="flex-1 min-w-0 gap-1">
                    <Text class="text-sm font-medium text-popover-foreground">
                      {data().title}
                    </Text>
                    <If when={data().description}>
                      {(desc) => (
                        <Text class="line-clamp-2 text-xs text-muted-foreground">
                          {desc()}
                        </Text>
                      )}
                    </If>
                    <If when={data().actionLabel && data().onAction}>
                      <View class="pt-1 flex-row">
                        <Button
                          variant="outline"
                          size="xs"
                          onPress={() => {
                            data().onAction?.();
                            toast.dismiss(entry().id);
                          }}
                        >
                          {data().actionLabel!}
                        </Button>
                      </View>
                    </If>
                  </View>
                </BaseToast>
              );
            }}
          </Each>
        </ToastStack>
      </Overlay>
    </If>
  );
}
