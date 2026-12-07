import { useRef, type PointerEvent, type WheelEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Pause,
  Play,
  Repeat,
  SkipBack,
  Trash2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import { useStudioStore } from "@/stores/useStudioStore";
import { AddEffectMenu } from "@/components/shared/AddEffectMenu";
import { MINECRAFT_TPS, type TrackClip, type TrackKind } from "@/types/ir";

const SPEED_OPTIONS = [0.1, 0.25, 0.5, 1.0, 1.5, 2.0];

type DragMode = "move" | "resize-left" | "resize-right";

interface ClipDragState {
  mode: DragMode;
  trackId: string;
  clipId: string;
  startClientX: number;
  origStart: number;
  origDuration: number;
  laneWidth: number;
  historyRecorded: boolean;
}

function clipColorClass(kind: TrackKind, selected: boolean): string {
  const ring = selected ? "ring-1 ring-white/90 brightness-110 shadow-sm" : "";
  switch (kind) {
    case "model-animation":
      return `bg-sky-500/25 border-sky-400/65 text-sky-100 ${ring}`;
    case "particle":
      return `bg-emerald-500/25 border-emerald-400/65 text-emerald-100 ${ring}`;
    case "projectile":
      return `bg-rose-500/25 border-rose-400/65 text-rose-100 ${ring}`;
    case "hitbox":
      return `bg-amber-500/25 border-amber-400/65 text-amber-100 ${ring}`;
    case "timing-sound":
      return `bg-cyan-500/25 border-cyan-400/65 text-cyan-100 ${ring}`;
    default:
      return `bg-slate-500/25 border-slate-400/65 text-slate-100 ${ring}`;
  }
}

interface TimelinePanelProps {
  heightPx: number;
}

export function TimelinePanel({ heightPx }: TimelinePanelProps) {
  const { t } = useI18n();
  const trackCanvasRef = useRef<HTMLDivElement | null>(null);
  const clipDragRef = useRef<ClipDragState | null>(null);

  const activeSkill = useStudioStore((s) => s.activeSkill);
  const currentTick = useStudioStore((s) => s.currentTick);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const playbackSpeed = useStudioStore((s) => s.playbackSpeed);
  const timelineZoom = useStudioStore((s) => s.timelineZoom);
  const soundEnabled = useStudioStore((s) => s.soundEnabled);
  const selection = useStudioStore((s) => s.selection);

  const setCurrentTick = useStudioStore((s) => s.setCurrentTick);
  const stepTick = useStudioStore((s) => s.stepTick);
  const togglePlaying = useStudioStore((s) => s.togglePlaying);
  const setPlaying = useStudioStore((s) => s.setPlaying);
  const setPlaybackSpeed = useStudioStore((s) => s.setPlaybackSpeed);
  const setTimelineZoom = useStudioStore((s) => s.setTimelineZoom);
  const setSkillDurationTicks = useStudioStore((s) => s.setSkillDurationTicks);
  const toggleSoundEnabled = useStudioStore((s) => s.toggleSoundEnabled);
  const toggleLoop = useStudioStore((s) => s.toggleLoop);
  const setSelection = useStudioStore((s) => s.setSelection);
  const pushHistory = useStudioStore((s) => s.pushHistory);
  const updateClip = useStudioStore((s) => s.updateClip);
  const duplicateSelectedClip = useStudioStore((s) => s.duplicateSelectedClip);
  const deleteSelectedClip = useStudioStore((s) => s.deleteSelectedClip);

  const duration = Math.max(1, activeSkill.durationTicks);
  const playheadPct = Math.min(100, Math.max(0, (currentTick / duration) * 100));
  const hasSelectedClip = selection?.kind === "clip";

  const scrubFromClientX = (clientX: number) => {
    const el = trackCanvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    setCurrentTick(Math.round(ratio * duration));
  };

  const handleRulerPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setPlaying(false);
    scrubFromClientX(e.clientX);
  };

  const handleRulerPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    scrubFromClientX(e.clientX);
  };

  const handleTimelineWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.35 : -0.35;
    setTimelineZoom(timelineZoom + delta);
  };

  const startClipDrag = (
    e: PointerEvent<HTMLElement>,
    mode: DragMode,
    trackId: string,
    clip: TrackClip
  ) => {
    e.stopPropagation();
    const lane = trackCanvasRef.current;
    if (!lane) return;
    setSelection({ kind: "clip", trackId, clipId: clip.id });
    e.currentTarget.setPointerCapture(e.pointerId);
    clipDragRef.current = {
      mode,
      trackId,
      clipId: clip.id,
      startClientX: e.clientX,
      origStart: clip.startTick,
      origDuration: clip.durationTicks,
      laneWidth: Math.max(1, lane.getBoundingClientRect().width),
      historyRecorded: false,
    };
  };

  const onClipPointerMove = (e: PointerEvent<HTMLElement>) => {
    const drag = clipDragRef.current;
    if (!drag || e.buttons !== 1) return;

    const dx = e.clientX - drag.startClientX;
    const deltaTicks = Math.round((dx / drag.laneWidth) * duration);
    if (deltaTicks === 0 && !drag.historyRecorded) return;

    if (!drag.historyRecorded) {
      pushHistory();
      drag.historyRecorded = true;
    }

    updateClip(drag.trackId, drag.clipId, (c) => {
      if (drag.mode === "move") {
        c.startTick = Math.max(0, drag.origStart + deltaTicks);
      } else if (drag.mode === "resize-right") {
        c.durationTicks = Math.max(1, drag.origDuration + deltaTicks);
      } else if (drag.mode === "resize-left") {
        const origEnd = drag.origStart + drag.origDuration;
        const newStart = Math.max(0, Math.min(origEnd - 1, drag.origStart + deltaTicks));
        c.startTick = newStart;
        c.durationTicks = Math.max(1, origEnd - newStart);
      }
    });
  };

  const endClipDrag = () => {
    clipDragRef.current = null;
  };

  const tickStep = duration > 240 ? 20 : duration > 120 ? 10 : 5;
  const rulerTicks: number[] = [];
  for (let tick = 0; tick <= duration; tick += tickStep) {
    rulerTicks.push(tick);
  }

  return (
    <section
      style={{ height: `${heightPx}px` }}
      className="shrink-0 bg-slatebg-panel border-t border-studio-border flex flex-col"
    >
      {/* Thanh điều khiển Timeline 20 TPS */}
      <div className="h-9 px-3 bg-slatebg-elevated border-b border-studio-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <AddEffectMenu direction="up" compact />

          <button
            onClick={duplicateSelectedClip}
            disabled={!hasSelectedClip}
            className="h-6 px-2 rounded text-[11px] font-medium text-studio-muted hover:text-studio-text hover:bg-slatebg-hover disabled:opacity-35 disabled:pointer-events-none flex items-center gap-1 border border-studio-border"
            title={t("timeline.duplicate")}
          >
            <Copy className="w-3 h-3" />
          </button>

          <button
            onClick={deleteSelectedClip}
            disabled={!hasSelectedClip}
            className="h-6 w-6 rounded text-studio-muted hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center border border-studio-border"
            title={t("timeline.delete")}
          >
            <Trash2 className="w-3 h-3" />
          </button>

          <div className="flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-slatebg-input border border-studio-border text-studio-text ml-1">
            <span>{Math.round(currentTick)}</span>
            <span className="text-studio-subtle">/</span>
            <input
              type="number"
              min={20}
              max={1200}
              step={10}
              value={duration}
              onChange={(e) => setSkillDurationTicks(parseInt(e.target.value || "60", 10))}
              className="w-11 bg-transparent text-studio-accent font-mono text-[11px] outline-none text-center"
              title="Độ dài tổng (ticks)"
            />
            <span className="text-studio-subtle">t</span>
          </div>
        </div>

        {/* Play / Step / Loop / Sound */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              setPlaying(false);
              setCurrentTick(0);
            }}
            className="h-7 w-7 rounded-md hover:bg-slatebg-hover text-studio-muted hover:text-studio-text flex items-center justify-center"
            title={t("timeline.stop")}
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => stepTick(-1)}
            className="h-7 w-7 rounded-md hover:bg-slatebg-hover text-studio-muted hover:text-studio-text flex items-center justify-center"
            title={t("timeline.stepBack")}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            onClick={togglePlaying}
            className="h-7 px-3 rounded-md bg-studio-accent hover:bg-studio-accent-hover text-white flex items-center gap-1.5 text-xs font-semibold transition-colors"
            title={isPlaying ? t("timeline.pause") : t("timeline.play")}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? "Pause" : "Play"}</span>
          </button>

          <button
            onClick={() => stepTick(1)}
            className="h-7 w-7 rounded-md hover:bg-slatebg-hover text-studio-muted hover:text-studio-text flex items-center justify-center"
            title={t("timeline.stepForward")}
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            onClick={toggleLoop}
            className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors ${
              activeSkill.loopPlayback
                ? "bg-studio-accent-soft text-studio-accent border border-studio-accent/35"
                : "text-studio-muted hover:bg-slatebg-hover"
            }`}
            title={t("timeline.loop")}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={toggleSoundEnabled}
            className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors ${
              soundEnabled
                ? "text-studio-accent hover:bg-slatebg-hover"
                : "text-studio-subtle hover:bg-slatebg-hover"
            }`}
            title={soundEnabled ? "Đang bật âm thanh WebAudio" : "Đã tắt âm thanh"}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Zoom Timeline + Tốc độ phát */}
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-slatebg-input border border-studio-border rounded-md p-0.5">
            <button
              onClick={() => setTimelineZoom(timelineZoom - 0.5)}
              className="p-1 text-studio-muted hover:text-studio-text"
              title="Thu nhỏ Timeline (Ctrl+Cuộn)"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span className="text-[10px] font-mono text-studio-muted px-1">
              {timelineZoom.toFixed(1)}x
            </span>
            <button
              onClick={() => setTimelineZoom(timelineZoom + 0.5)}
              className="p-1 text-studio-muted hover:text-studio-text"
              title="Phóng to Timeline (Ctrl+Cuộn)"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>

          <div className="hidden lg:flex items-center bg-slatebg-input border border-studio-border rounded-md p-0.5">
            {SPEED_OPTIONS.map((sp) => (
              <button
                key={sp}
                onClick={() => setPlaybackSpeed(sp)}
                className={`px-1.5 py-0.5 rounded text-[11px] font-mono transition-colors ${
                  Math.abs(playbackSpeed - sp) < 0.01
                    ? "bg-studio-accent text-white font-semibold"
                    : "text-studio-muted hover:text-studio-text"
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Khu vực Track & Lưới Timeline có thể cuộn ngang khi Zoom */}
      <div className="flex-1 flex min-h-0 overflow-hidden" onWheel={handleTimelineWheel}>
        <div className="w-48 shrink-0 border-r border-studio-border bg-slatebg-elevated/60 flex flex-col">
          <div className="h-6 border-b border-studio-border px-2.5 flex items-center text-[10px] font-mono text-studio-subtle">
            20 TPS • Ctrl+Cuộn để Zoom
          </div>
          <div className="flex-1 overflow-y-auto">
            {activeSkill.tracks.map((track) => (
              <div
                key={track.id}
                className="h-8 px-2.5 border-b border-studio-border/60 flex items-center text-xs text-studio-text truncate"
              >
                {track.name}
              </div>
            ))}
          </div>
        </div>

        <div className="flex-1 min-w-0 overflow-x-auto overflow-y-auto relative">
          <div
            ref={trackCanvasRef}
            style={{ width: `${Math.max(100, timelineZoom * 100)}%` }}
            className="min-w-full flex flex-col relative min-h-full"
          >
            {/* Thước tick */}
            <div
              onPointerDown={handleRulerPointerDown}
              onPointerMove={handleRulerPointerMove}
              className="h-6 border-b border-studio-border bg-slatebg-input relative cursor-ew-resize shrink-0 sticky top-0 z-10"
            >
              {rulerTicks.map((tick) => {
                const leftPct = (tick / duration) * 100;
                const isSecond = tick % MINECRAFT_TPS === 0;
                return (
                  <div
                    key={tick}
                    style={{ left: `${leftPct}%` }}
                    className="absolute top-0 bottom-0 -translate-x-px pointer-events-none"
                  >
                    <div
                      className={`w-px ${
                        isSecond ? "h-full bg-studio-border-strong" : "h-2.5 mt-3.5 bg-studio-border"
                      }`}
                    />
                    {isSecond && (
                      <span className="absolute top-0.5 left-1 text-[10px] font-mono text-studio-muted whitespace-nowrap">
                        {tick}t ({tick / MINECRAFT_TPS}s)
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Các hàng Clip */}
            <div className="flex-1 relative">
              {activeSkill.tracks.map((track) => (
                <div
                  key={track.id}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                    setCurrentTick(Math.round(ratio * duration));
                  }}
                  className="h-8 border-b border-studio-border/60 relative"
                >
                  {track.clips.map((clip) => {
                    const leftPct = (clip.startTick / duration) * 100;
                    const widthPct = Math.max(2, (clip.durationTicks / duration) * 100);
                    const isSelected =
                      selection?.kind === "clip" &&
                      selection.trackId === track.id &&
                      selection.clipId === clip.id;

                    return (
                      <div
                        key={clip.id}
                        onPointerDown={(e) => startClipDrag(e, "move", track.id, clip)}
                        onPointerMove={onClipPointerMove}
                        onPointerUp={endClipDrag}
                        onPointerCancel={endClipDrag}
                        onClick={(e) => e.stopPropagation()}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        className={`group absolute top-1 bottom-1 rounded border text-[11px] font-medium flex items-center cursor-grab active:cursor-grabbing select-none overflow-hidden ${clipColorClass(
                          track.kind,
                          isSelected
                        )} ${track.muted || !track.visible ? "opacity-40" : ""}`}
                        title={`${clip.name} (${clip.startTick}t → ${clip.startTick + clip.durationTicks}t)`}
                      >
                        <div
                          onPointerDown={(e) => startClipDrag(e, "resize-left", track.id, clip)}
                          onPointerMove={onClipPointerMove}
                          onPointerUp={endClipDrag}
                          className="w-2 h-full shrink-0 cursor-ew-resize hover:bg-white/30 transition-colors"
                        />
                        <div className="flex-1 min-w-0 px-1 truncate flex items-center justify-between gap-1">
                          <span className="truncate">{clip.name}</span>
                          <span className="text-[9px] font-mono opacity-75 shrink-0 hidden sm:inline">
                            {clip.startTick}–{clip.startTick + clip.durationTicks}t
                          </span>
                        </div>
                        <div
                          onPointerDown={(e) => startClipDrag(e, "resize-right", track.id, clip)}
                          onPointerMove={onClipPointerMove}
                          onPointerUp={endClipDrag}
                          className="w-2 h-full shrink-0 cursor-ew-resize hover:bg-white/30 transition-colors"
                        />
                      </div>
                    );
                  })}
                </div>
              ))}

              <div
                style={{ left: `${playheadPct}%` }}
                className="absolute top-0 bottom-0 w-0.5 bg-studio-accent pointer-events-none z-20"
              >
                <div className="w-2.5 h-2.5 -ml-[4px] -mt-1 bg-studio-accent rotate-45 rounded-[1px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
