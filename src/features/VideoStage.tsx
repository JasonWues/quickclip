import { Image, signal, Text, Video, View } from "nsh";
import { t } from "nsh/i18n";
import { formatTimecode } from "../engine/timecode";
import {
  currentTime,
  inTime,
  loadVideoPath,
  muted,
  nativePlaybackFailed,
  onVideoLoaded,
  onVideoPlaybackError,
  onVideoProgress,
  openVideoFromClipboard,
  openVideoFromDialog,
  outTime,
  paused,
  playbackRate,
  previewFrameBusy,
  previewFrameUrl,
  previewOverlayVisible,
  previousPreviewFrameUrl,
  refreshFallbackPreviewFrame,
  registerVideoRef,
  setOpenPathDialogOpen,
  setPaused,
  togglePlayPause,
  video,
  videoError,
  videoLoading,
  volume,
} from "../store";
import { Badge, Button, Empty, Icon, Kbd, Spinner } from "../ui";

/** Central video preview stage with drag-and-drop, native playback, and FFmpeg frame-preview fallback. */
export function VideoStage() {
  const dragging = signal(false);

  return (
    <View
      testID="video-stage"
      onFileDragEnter={() => dragging.set(true)}
      onFileDragLeave={() => dragging.set(false)}
      onFileDrop={(e) => {
        dragging.set(false);
        const firstUri = e.uris[0];
        if (firstUri) {
          loadVideoPath(firstUri);
        }
      }}
      class={`relative flex-1 min-h-0 overflow-hidden rounded-(--radius-lg) border transition-colors duration-150 ease-out motion-reduce:transition-none ${
        dragging()
          ? "border-primary bg-primary/10"
          : video()
            ? "border-border bg-stage"
            : "border-border bg-surface"
      }`}
    >
      <If when={videoLoading()}>
        <View class="flex-1 items-center justify-center gap-3">
          <Spinner size="lg" />
          <Text class="text-sm text-muted-foreground">{t("stage.parsingMetadata")}</Text>
        </View>
      </If>

      <If when={!videoLoading() ? videoError() : null}>
        {(err) => (
          <View class="flex-1 items-center justify-center">
            <Empty
              icon="alert-circle"
              title={t("stage.loadErrorTitle")}
              description={err()}
              action={
                <Button variant="primary" icon="folder-open" onPress={openVideoFromDialog}>
                  {t("stage.reselectVideo")}
                </Button>
              }
            />
          </View>
        )}
      </If>

      <If when={!videoLoading() && !videoError() && !video()}>
        <View class="flex-1 items-center justify-center p-6">
          <Empty
            icon="film"
            title={dragging() ? t("stage.dropReleaseTitle") : t("stage.dropEmptyTitle")}
            description={t("stage.dropEmptyDesc")}
            action={
              <>
                <Button
                  variant="primary"
                  size="lg"
                  icon="folder-open"
                  testID="empty-open-video"
                  onPress={openVideoFromDialog}
                >
                  {t("topbar.openVideo")}
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  icon="clipboard"
                  onPress={openVideoFromClipboard}
                >
                  {t("stage.pasteClipboardFile")}
                </Button>
                <Button
                  variant="ghost"
                  size="lg"
                  icon="terminal"
                  onPress={() => setOpenPathDialogOpen(true)}
                >
                  {t("stage.inputPath")}
                </Button>
              </>
            }
          />

          <View class="mt-4 flex-row flex-wrap items-center justify-center gap-4">
            <View class="flex-row items-center gap-1.5">
              <Kbd>Space</Kbd>
              <Text class="text-xs text-muted-foreground">{t("stage.shortcutPlayPause")}</Text>
            </View>
            <View class="flex-row items-center gap-1.5">
              <Kbd>I</Kbd>
              <Kbd>O</Kbd>
              <Text class="text-xs text-muted-foreground">{t("stage.shortcutMarkInOut")}</Text>
            </View>
            <View class="flex-row items-center gap-1.5">
              <Kbd>M</Kbd>
              <Text class="text-xs text-muted-foreground">{t("stage.shortcutAddClip")}</Text>
            </View>
            <View class="flex-row items-center gap-1.5">
              <Kbd>Ctrl+E</Kbd>
              <Text class="text-xs text-muted-foreground">{t("stage.shortcutQuickExport")}</Text>
            </View>
          </View>
        </View>
      </If>

      <If when={!videoLoading() && !videoError() ? video() : null}>
        {(v) => (
          <View class="relative flex-1 min-h-0">
            <If when={!nativePlaybackFailed()}>
              <View class="relative flex-1 min-h-0">
                <Video
                  ref={(r) => registerVideoRef(r)}
                  src={v().fileUrl}
                  paused={paused()}
                  muted={muted()}
                  volume={volume()}
                  rate={playbackRate()}
                  progressUpdateInterval={100}
                  onLoad={(e) => onVideoLoaded(e.duration, e.size.width, e.size.height)}
                  onProgress={(e) => onVideoProgress(e.currentTime, e.duration)}
                  onEnd={() => setPaused(true)}
                  onError={(e) => onVideoPlaybackError(e.message)}
                  onPress={togglePlayPause}
                  class="flex-1 w-full h-full object-contain"
                />

                {/* Double-buffered scrub preview overlay (zero black flash on swap & play resume) */}
                <If when={previewOverlayVisible() ? previewFrameUrl() : null}>
                  {(imgUrl) => (
                    <View class="pointer-events-none absolute inset-0 bg-stage">
                      <If when={previousPreviewFrameUrl()}>
                        {(prevUrl) => (
                          <Image
                            src={prevUrl()}
                            fadeDuration={0}
                            class="pointer-events-none absolute inset-0 w-full h-full object-contain"
                          />
                        )}
                      </If>
                      <Image
                        src={imgUrl()}
                        placeholder={previousPreviewFrameUrl() ?? undefined}
                        fadeDuration={0}
                        class="pointer-events-none absolute inset-0 w-full h-full object-contain"
                      />
                    </View>
                  )}
                </If>
              </View>
            </If>

            <If when={nativePlaybackFailed()}>
              <View class="relative flex-1 items-center justify-center bg-stage p-4">
                <If when={previewFrameUrl()}>
                  {(imgUrl) => (
                    <View class="pointer-events-none absolute inset-0 bg-stage">
                      <If when={previousPreviewFrameUrl()}>
                        {(prevUrl) => (
                          <Image
                            src={prevUrl()}
                            fadeDuration={0}
                            class="pointer-events-none absolute inset-0 w-full h-full object-contain"
                          />
                        )}
                      </If>
                      <Image
                        src={imgUrl()}
                        placeholder={previousPreviewFrameUrl() ?? undefined}
                        fadeDuration={0}
                        class="pointer-events-none absolute inset-0 w-full h-full object-contain"
                      />
                    </View>
                  )}
                </If>
                <If when={!previewFrameUrl()}>
                  <View class="items-center gap-2">
                    <Icon name="image" size="xl" color="stage-muted" />
                    <Text class="text-xs text-stage-muted">
                      {t("stage.fallbackDragHint")}
                    </Text>
                  </View>
                </If>
                <View class="absolute top-3 left-3 flex-row items-center gap-2">
                  <Badge tone="warning" dot>
                    {t("stage.fallbackBadge")}
                  </Badge>
                  <Button
                    variant="secondary"
                    size="xs"
                    icon="refresh-cw"
                    loading={previewFrameBusy()}
                    onPress={() => refreshFallbackPreviewFrame(currentTime())}
                  >
                    {t("stage.refreshFrame")}
                  </Button>
                </View>
              </View>
            </If>

            {/* Compact corner HUD showing current timecode & active clip span */}
            <View class="pointer-events-none absolute bottom-3 left-3 flex-row items-center gap-2 rounded-(--radius) border border-border/60 bg-popover/90 px-2.5 py-1 shadow">
              <Text class="font-mono tabular-nums text-xs font-semibold text-popover-foreground">
                {formatTimecode(currentTime())}
              </Text>
              <Text class="text-xs text-muted-foreground">/</Text>
              <Text class="font-mono tabular-nums text-xs text-muted-foreground">
                {formatTimecode(v().duration)}
              </Text>
              <View class="h-3 w-px bg-border" />
              <Text class="font-mono tabular-nums text-xs text-primary">
                {t("stage.hudSelection", {
                  in: formatTimecode(inTime()),
                  out: formatTimecode(outTime()),
                })}
              </Text>
            </View>
          </View>
        )}
      </If>

      <If when={dragging() && video()}>
        <View class="pointer-events-none absolute inset-0 items-center justify-center bg-background/70">
          <View class="flex-row items-center gap-2 rounded-(--radius-lg) border border-primary bg-popover px-4 py-3 shadow-lg">
            <Icon name="film" size="md" color="primary" />
            <Text class="text-sm font-medium text-popover-foreground">
              {t("stage.dropSwitchHint")}
            </Text>
          </View>
        </View>
      </If>
    </View>
  );
}
