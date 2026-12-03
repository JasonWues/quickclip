import {
  Canvas,
  createMotion,
  effect,
  keymap,
  reduceMotion,
  signal,
  Text,
  token,
  View,
} from "nsh";
import { t } from "nsh/i18n";
import {
  formatDurationCompact,
  formatShortTime,
  formatTimecode,
  parseTimecode,
} from "../engine/timecode";
import {
  activeEngineReady,
  addCurrentRangeAsClip,
  clips,
  currentTime,
  exportCurrentRange,
  exportProgress,
  exportSettings,
  filmstrip,
  inTime,
  jumpToNextKeyframe,
  jumpToPrevKeyframe,
  keyframes,
  markInAtCurrent,
  markOutAtCurrent,
  muted,
  outTime,
  paused,
  playbackRate,
  resetTrimRange,
  seekTo,
  selectedClipId,
  selectionDuration,
  setPlaybackRate,
  setTrimRange,
  snapRangeToKeyframes,
  stepFrames,
  stepSeconds,
  toggleMuted,
  togglePlayPause,
  video,
} from "../store";
import {
  Badge,
  Button,
  Icon,
  IconButton,
  MOTION,
  PlayheadSlider,
  Select,
  Slider,
  Surface,
  TextInput,
  Toolbar,
  ToolbarGroup,
  ToolbarSeparator,
  Tooltip,
} from "../ui";

/** Visual timeline canvas + dual-thumb trim slider + transport and mark toolbar. */
export function TimelineDeck() {
  const inDraft = signal("");
  const outDraft = signal("");
  const editingIn = signal(false);
  const editingOut = signal(false);

  // Sync draft text fields when store times change and user isn't actively editing.
  effect(() => {
    const t = inTime();
    if (!editingIn()) inDraft.set(formatTimecode(t));
  });
  effect(() => {
    const t = outTime();
    if (!editingOut()) outDraft.set(formatTimecode(t));
  });

  // Animated play/pause glyph swap per Motion Inventory.
  const glyphMotion = createMotion();
  let lastPaused = paused();
  effect(() => {
    const nextPaused = paused();
    if (nextPaused === lastPaused) return;
    lastPaused = nextPaused;
    if (!reduceMotion()) {
      glyphMotion.play(
        {
          keyframes: { opacity: [0.3, 1], scale: [0.75, 1] },
          duration: MOTION.base,
          easing: "easeInOut",
        },
      );
    }
  });

  const commitInDraft = () => {
    editingIn.set(false);
    const parsed = parseTimecode(inDraft());
    if (parsed !== null) {
      setTrimRange(parsed, Math.max(parsed, outTime()));
      seekTo(parsed);
    } else {
      inDraft.set(formatTimecode(inTime()));
    }
  };

  const commitOutDraft = () => {
    editingOut.set(false);
    const parsed = parseTimecode(outDraft());
    if (parsed !== null) {
      setTrimRange(Math.min(inTime(), parsed), parsed);
      seekTo(parsed);
    } else {
      outDraft.set(formatTimecode(outTime()));
    }
  };

  const hasVideo = () => !!video();
  const duration = () => Math.max(0.1, video()?.duration ?? 0);
  const hasKeyframes = () => keyframes().length > 0;

  return (
    <Surface class="gap-3 p-3">
      {/* Multi-clip visual timeline canvas (filmstrip + keyframe ticks) + native playhead scrub overlay */}
      <View class="gap-1.5 px-2">
        <View class="relative h-[76px] rounded-(--radius) border border-border bg-timeline-bg">
          <View class="pointer-events-none absolute inset-0 overflow-hidden rounded-(--radius)">
            <Canvas
              class="flex-1 w-full h-full"
              draw={(cx, { width, height }) => {
                const v = video();
                const dur = v?.duration ?? 0;
                const now = currentTime();
                const start = inTime();
                const end = outTime();
                const list = clips();
                const activeId = selectedClipId();
                const frames = filmstrip();
                const keys = keyframes();
                const isLossless = exportSettings().mode === "ffmpeg_copy";

                const bg = token("timeline-bg");
                const track = token("timeline-track");
                const segColor = token("timeline-segment");
                const activeColor = token("timeline-active");
                const playhead = token("playhead");
                const border = token("border");
                const mutedFg = token("muted-foreground");
                const keyColor = token("warning");

                cx.fillStyle = bg;
                cx.fillRect(0, 0, width, height);

                // Top ruler band
                const rulerH = 18;
                cx.strokeStyle = border;
                cx.lineWidth = 1;
                cx.beginPath();
                cx.moveTo(0, rulerH);
                cx.lineTo(width, rulerH);
                cx.stroke();

                // Draw ruler ticks
                const tickCount = Math.max(4, Math.min(12, Math.floor(width / 80)));
                cx.fillStyle = mutedFg;
                cx.font = "10px monospace";
                cx.textBaseline = "middle";
                for (let i = 0; i <= tickCount; i++) {
                  const x = (i / tickCount) * width;
                  cx.strokeStyle = border;
                  cx.beginPath();
                  cx.moveTo(x, rulerH - 5);
                  cx.lineTo(x, rulerH);
                  cx.stroke();
                  if (dur > 0 && i < tickCount) {
                    const label = formatShortTime((i / tickCount) * dur);
                    cx.fillText(label, x + 4, rulerH / 2);
                  }
                }

                // Track lane geometry
                const laneY = rulerH + 5;
                const laneH = Math.max(20, height - rulerH - 10);
                cx.fillStyle = track;
                cx.beginPath();
                cx.roundRect(0, laneY, width, laneH, 4);
                cx.fill();

                if (dur <= 0) return;

                const inX = Math.max(0, Math.min(width, (start / dur) * width));
                const outX = Math.max(inX + 2, Math.min(width, (end / dur) * width));

                // Draw filmstrip thumbnails clipped inside the track lane
                if (frames.length > 0) {
                  cx.save();
                  cx.beginPath();
                  cx.roundRect(0, laneY, width, laneH, 4);
                  cx.clip();

                  const tileW = width / frames.length;
                  for (let i = 0; i < frames.length; i++) {
                    cx.drawImage(
                      frames[i].url,
                      i * tileW,
                      laneY,
                      tileW + 0.5,
                      laneH,
                    );
                  }

                  // Subtle frame separators
                  cx.strokeStyle = bg;
                  cx.globalAlpha = 0.28;
                  cx.lineWidth = 1;
                  for (let i = 1; i < frames.length; i++) {
                    const sx = i * tileW;
                    cx.beginPath();
                    cx.moveTo(sx, laneY);
                    cx.lineTo(sx, laneY + laneH);
                    cx.stroke();
                  }

                  // Dim outside [inX, outX] so the active trim region stands out clearly
                  cx.globalAlpha = 0.56;
                  cx.fillStyle = bg;
                  if (inX > 0) cx.fillRect(0, laneY, inX, laneH);
                  if (outX < width) cx.fillRect(outX, laneY, width - outX, laneH);

                  cx.restore();
                }

                // Draw saved clips along the bottom band (keeps thumbnails visible)
                const clipBandH = frames.length > 0 ? 10 : laneH - 4;
                const clipBandY =
                  frames.length > 0 ? laneY + laneH - clipBandH - 2 : laneY + 2;
                for (const clip of list) {
                  const x1 = Math.max(0, Math.min(width, (clip.start / dur) * width));
                  const x2 = Math.max(
                    x1 + 3,
                    Math.min(width, (clip.end / dur) * width),
                  );
                  cx.globalAlpha = clip.id === activeId ? 0.82 : 0.52;
                  cx.fillStyle = segColor;
                  cx.beginPath();
                  cx.roundRect(x1, clipBandY, x2 - x1, clipBandH, 2.5);
                  cx.fill();
                }
                cx.globalAlpha = 1;

                // Draw active In/Out trim range tint + top/bottom selection borders
                cx.globalAlpha = frames.length > 0 ? 0.14 : 0.28;
                cx.fillStyle = activeColor;
                cx.fillRect(inX, laneY, outX - inX, laneH);
                cx.globalAlpha = 1;

                cx.fillStyle = activeColor;
                cx.fillRect(inX, laneY, outX - inX, 2);
                cx.fillRect(inX, laneY + laneH - 2, outX - inX, 2);
                cx.fillRect(inX, laneY, 2.5, laneH);
                cx.fillRect(Math.max(inX, outX - 2.5), laneY, 2.5, laneH);

                // Draw keyframe diamond pips + short vertical ticks along ruler/lane seam
                if (keys.length > 0) {
                  let lastKx = -10;
                  cx.fillStyle = keyColor;
                  cx.strokeStyle = keyColor;
                  cx.lineWidth = 1;
                  for (const kt of keys) {
                    const kx = Math.max(2, Math.min(width - 2, (kt / dur) * width));
                    if (kx - lastKx < 5) continue;
                    lastKx = kx;

                    cx.globalAlpha = isLossless ? 0.45 : 0.26;
                    cx.beginPath();
                    cx.moveTo(kx, rulerH + 2);
                    cx.lineTo(kx, laneY + 8);
                    cx.stroke();

                    cx.globalAlpha = isLossless ? 0.95 : 0.65;
                    const r = 2.6;
                    cx.beginPath();
                    cx.moveTo(kx, rulerH - r);
                    cx.lineTo(kx + r, rulerH);
                    cx.lineTo(kx, rulerH + r);
                    cx.lineTo(kx - r, rulerH);
                    cx.closePath();
                    cx.fill();
                  }
                  cx.globalAlpha = 1;
                }

                // Playhead vertical indicator + top triangle
                const playX = Math.max(0, Math.min(width, (now / dur) * width));
                cx.fillStyle = playhead;
                cx.fillRect(playX - 1, 0, 2, height);
                cx.beginPath();
                cx.moveTo(playX - 5, 0);
                cx.lineTo(playX + 5, 0);
                cx.lineTo(playX, 7);
                cx.closePath();
                cx.fill();
              }}
            />
          </View>
          <PlayheadSlider
            testID="timeline-canvas-hit"
            value={currentTime()}
            max={duration()}
            step={0.05}
            disabled={!hasVideo()}
            accessibilityLabel={t("timeline.playheadLabel")}
            formatBubble={() => formatShortTime(currentTime())}
            onChange={(sec) => seekTo(sec, { scrub: true })}
          />
        </View>

        {/* Dual-thumb range slider for precise pointer & keyboard trimming */}
        <Slider
          testID="trim-range-slider"
          value={[inTime(), outTime()]}
          min={0}
          max={duration()}
          step={0.05}
          disabled={!hasVideo()}
          startAccessibilityLabel={t("timeline.inPointLabel")}
          accessibilityLabel={t("timeline.outPointLabel")}
          formatBubble={(thumb) =>
            formatShortTime(thumb.start ? inTime() : outTime())
          }
          onChange={(val) => {
            if (!Array.isArray(val)) return;
            const prevIn = inTime();
            const prevOut = outTime();
            setTrimRange(val[0], val[1]);
            // Scrub preview to whichever thumb moved (two-stage fast preview -> exact frame).
            if (Math.abs(val[0] - prevIn) > 0.001) {
              seekTo(val[0], { scrub: true });
            } else if (Math.abs(val[1] - prevOut) > 0.001) {
              seekTo(val[1], { scrub: true });
            }
          }}
        />
      </View>

      {/* Row 1: Transport, keyframe navigation, audio & playback speed */}
      <View class="flex-row flex-wrap items-center justify-between gap-2">
        <Toolbar accessibilityLabel={t("timeline.toolbarLabel")}>
          <ToolbarGroup accessibilityLabel={t("timeline.transportGroupLabel")}>
            <View style={glyphMotion.style}>
              <IconButton
                icon={paused() ? "play" : "pause"}
                variant="secondary"
                size="md"
                disabled={!hasVideo()}
                accessibilityLabel={paused() ? t("timeline.play") : t("timeline.pause")}
                testID="btn-play-pause"
                tooltip={
                  <Tooltip shortcut="Space">
                    {paused() ? t("timeline.play") : t("timeline.pause")}
                  </Tooltip>
                }
                onPress={togglePlayPause}
              />
            </View>
            <IconButton
              icon="skip-back"
              size="sm"
              disabled={!hasVideo()}
              accessibilityLabel={t("timeline.backOneSec")}
              tooltip={<Tooltip shortcut="←">{t("timeline.backOneSec")}</Tooltip>}
              onPress={() => stepSeconds(-1)}
            />
            <IconButton
              icon="step-back"
              size="sm"
              disabled={!hasVideo()}
              accessibilityLabel={t("timeline.prevFrame")}
              tooltip={<Tooltip shortcut="Shift+←">{t("timeline.prevFrame")}</Tooltip>}
              onPress={() => stepFrames(-1)}
            />
            <IconButton
              icon="step-forward"
              size="sm"
              disabled={!hasVideo()}
              accessibilityLabel={t("timeline.nextFrame")}
              tooltip={<Tooltip shortcut="Shift+→">{t("timeline.nextFrame")}</Tooltip>}
              onPress={() => stepFrames(1)}
            />
            <IconButton
              icon="skip-forward"
              size="sm"
              disabled={!hasVideo()}
              accessibilityLabel={t("timeline.forwardOneSec")}
              tooltip={<Tooltip shortcut="→">{t("timeline.forwardOneSec")}</Tooltip>}
              onPress={() => stepSeconds(1)}
            />
          </ToolbarGroup>

          <ToolbarSeparator />

          <ToolbarGroup accessibilityLabel={t("timeline.keyframeGroupLabel")}>
            <IconButton
              icon="chevrons-left"
              size="sm"
              disabled={!hasVideo()}
              testID="btn-prev-keyframe"
              accessibilityLabel={t("timeline.prevKeyframe")}
              tooltip={
                <Tooltip shortcut="Alt+←">
                  {hasKeyframes()
                    ? t("timeline.prevKeyframeCount", { count: keyframes().length })
                    : t("timeline.prevKeyframe")}
                </Tooltip>
              }
              onPress={jumpToPrevKeyframe}
            />
            <IconButton
              icon="chevrons-right"
              size="sm"
              disabled={!hasVideo()}
              testID="btn-next-keyframe"
              accessibilityLabel={t("timeline.nextKeyframe")}
              tooltip={
                <Tooltip shortcut="Alt+→">
                  {hasKeyframes()
                    ? t("timeline.nextKeyframeCount", { count: keyframes().length })
                    : t("timeline.nextKeyframe")}
                </Tooltip>
              }
              onPress={jumpToNextKeyframe}
            />
            <IconButton
              icon="magnet"
              size="sm"
              disabled={!hasVideo() || !hasKeyframes()}
              testID="btn-snap-keyframes"
              accessibilityLabel={t("timeline.snapKeyframesLabel")}
              tooltip={
                <Tooltip shortcut="K">
                  {t("timeline.snapKeyframesTooltip")}
                </Tooltip>
              }
              onPress={snapRangeToKeyframes}
            />
          </ToolbarGroup>

          <ToolbarSeparator />

          <IconButton
            icon={muted() ? "volume-x" : "volume-2"}
            size="sm"
            disabled={!hasVideo()}
            accessibilityLabel={muted() ? t("timeline.unmute") : t("timeline.mute")}
            tooltip={<Tooltip>{muted() ? t("timeline.unmute") : t("timeline.mute")}</Tooltip>}
            onPress={toggleMuted}
          />
          <Select
            size="sm"
            class="w-[72px]"
            disabled={!hasVideo()}
            accessibilityLabel={t("timeline.playbackRateLabel")}
            value={String(playbackRate())}
            onChange={(v) => setPlaybackRate(Number(v))}
            options={[
              { value: "0.5", label: "0.5×" },
              { value: "1", label: "1.0×" },
              { value: "1.5", label: "1.5×" },
              { value: "2", label: "2.0×" },
            ]}
          />
        </Toolbar>

        {/* Editable precise In/Out inputs & clip duration */}
        <View class="flex-row flex-wrap items-center gap-2">
          <View class="flex-row items-center gap-1.5">
            <Text class="text-xs text-muted-foreground">{t("timeline.inLabel")}</Text>
            <TextInput
              size="sm"
              monospace
              disabled={!hasVideo()}
              accessibilityLabel={t("timeline.inInputLabel")}
              testID="input-in-time"
              value={inDraft()}
              onChange={(v) => {
                editingIn.set(true);
                inDraft.set(v);
              }}
              onSubmit={commitInDraft}
              onBlur={commitInDraft}
              class="w-[104px]"
            />
          </View>

          <Icon name="arrow-right" size="xs" color="muted-foreground" />

          <View class="flex-row items-center gap-1.5">
            <Text class="text-xs text-muted-foreground">{t("timeline.outLabel")}</Text>
            <TextInput
              size="sm"
              monospace
              disabled={!hasVideo()}
              accessibilityLabel={t("timeline.outInputLabel")}
              testID="input-out-time"
              value={outDraft()}
              onChange={(v) => {
                editingOut.set(true);
                outDraft.set(v);
              }}
              onSubmit={commitOutDraft}
              onBlur={commitOutDraft}
              class="w-[104px]"
            />
          </View>

          <Badge tone="primary" monospace>
            {formatDurationCompact(selectionDuration())}
          </Badge>
        </View>
      </View>

      {/* Row 2: In/Out marking actions + clip queue & instant export */}
      <View class="flex-row flex-wrap items-center justify-between gap-2">
        <View class="flex-row items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            icon="bracket-left"
            disabled={!hasVideo()}
            testID="btn-mark-in"
            tooltip={<Tooltip shortcut="I">{t("timeline.markInTooltip")}</Tooltip>}
            onPress={markInAtCurrent}
          >
            {t("timeline.markIn")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon="bracket-right"
            disabled={!hasVideo()}
            testID="btn-mark-out"
            tooltip={<Tooltip shortcut="O">{t("timeline.markOutTooltip")}</Tooltip>}
            onPress={markOutAtCurrent}
          >
            {t("timeline.markOut")}
          </Button>
          <IconButton
            icon="refresh-cw"
            size="sm"
            disabled={!hasVideo()}
            accessibilityLabel={t("timeline.resetRangeLabel")}
            tooltip={<Tooltip>{t("timeline.resetRangeTooltip")}</Tooltip>}
            onPress={resetTrimRange}
          />
        </View>

        <View class="flex-row items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            icon="plus"
            disabled={!hasVideo()}
            testID="btn-add-clip"
            tooltip={<Tooltip shortcut="M">{t("timeline.addClipTooltip")}</Tooltip>}
            onPress={addCurrentRangeAsClip}
          >
            {t("timeline.addClip")}
          </Button>
          <Button
            variant="primary"
            size="md"
            icon="scissors"
            disabled={!hasVideo() || exportProgress().running}
            loading={exportProgress().running}
            testID="btn-quick-export"
            tooltip={
              <Tooltip shortcut={keymap.label("mod+e")}>
                {activeEngineReady()
                  ? t("timeline.quickExportReadyTooltip")
                  : t("timeline.quickExportNotReadyTooltip")}
              </Tooltip>
            }
            onPress={exportCurrentRange}
          >
            {t("timeline.quickExport")}
          </Button>
        </View>
      </View>
    </Surface>
  );
}
