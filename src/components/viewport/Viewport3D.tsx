import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  AlertTriangle,
  Compass,
  Grid3x3,
  Magnet,
  Move,
  Rotate3d,
  RotateCcw,
  Upload,
} from "lucide-react";
import { ViewportController } from "@/engine/ViewportController";
import { useI18n } from "@/i18n/useI18n";
import {
  useStudioStore,
  type CameraPreset,
  type SnapIncrement,
} from "@/stores/useStudioStore";
import { MINECRAFT_TPS } from "@/types/ir";

const SNAP_OPTIONS: SnapIncrement[] = [0, 0.25, 0.5];

export function Viewport3D() {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const currentTick = useStudioStore((s) => s.currentTick);
  const dummyIsHit = useStudioStore((s) => s.dummyIsHit);
  const activeDamage = useStudioStore((s) => s.activeDamageThisTick);
  const viewportFps = useStudioStore((s) => s.viewportFps);
  const activeParticleCount = useStudioStore((s) => s.activeParticleCount);
  const gizmoMode = useStudioStore((s) => s.gizmoMode);
  const setGizmoMode = useStudioStore((s) => s.setGizmoMode);
  const snapIncrement = useStudioStore((s) => s.snapIncrement);
  const setSnapIncrement = useStudioStore((s) => s.setSnapIncrement);
  const requestCameraPreset = useStudioStore((s) => s.requestCameraPreset);
  const loadModelFromText = useStudioStore((s) => s.loadModelFromText);
  const setStatusMessage = useStudioStore((s) => s.setStatusMessage);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const controller = new ViewportController(el);
    return () => controller.dispose();
  }, []);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragOver(false);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!/\.(bbmodel|json)$/i.test(file.name)) {
      setStatusMessage("Chỉ hỗ trợ kéo-thả tệp .bbmodel hoặc Minecraft .json");
      return;
    }
    try {
      const raw = await file.text();
      loadModelFromText(file.name, raw);
    } catch (err) {
      setStatusMessage(`Lỗi phân tích model "${file.name}": ${String(err)}`);
    }
  };

  const cameraButtons: { preset: CameraPreset; label: string }[] = [
    { preset: "orbit", label: t("viewport.cameraFree") },
    { preset: "front", label: t("viewport.cameraFront") },
    { preset: "top", label: t("viewport.cameraTop") },
    { preset: "side", label: t("viewport.cameraSide") },
  ];

  const roundedTick = Math.round(currentTick);
  const seconds = (currentTick / MINECRAFT_TPS).toFixed(2);

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex-1 min-w-0 min-h-0 bg-slatebg overflow-hidden"
    >
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {isDragOver && (
        <div className="absolute inset-3 z-40 rounded-xl border-2 border-dashed border-studio-accent bg-slatebg/85 backdrop-blur-sm flex flex-col items-center justify-center gap-2 pointer-events-none">
          <div className="w-12 h-12 rounded-2xl bg-studio-accent/20 border border-studio-accent/50 flex items-center justify-center text-studio-accent">
            <Upload className="w-6 h-6" />
          </div>
          <div className="text-base font-semibold text-studio-text">
            {t("viewport.dropTitle")}
          </div>
          <div className="text-xs text-studio-muted">{t("viewport.dropSubtitle")}</div>
        </div>
      )}

      {/* HUD góc trên trái: Camera + Gizmo W/E + Snap */}
      <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
        <div className="flex items-center gap-0.5 bg-slatebg-elevated/85 backdrop-blur-md border border-studio-border rounded-lg p-1 shadow-sm">
          <Compass className="w-3.5 h-3.5 text-studio-accent mx-1" />
          {cameraButtons.map((btn) => (
            <button
              key={btn.preset}
              onClick={() => requestCameraPreset(btn.preset)}
              className="px-2 py-0.5 rounded text-[11px] font-medium text-studio-muted hover:text-studio-text hover:bg-slatebg-hover transition-colors"
            >
              {btn.label}
            </button>
          ))}
          <button
            onClick={() => requestCameraPreset("orbit")}
            className="p-1 rounded text-studio-muted hover:text-studio-accent hover:bg-slatebg-hover transition-colors"
            title={t("viewport.resetCamera")}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Chế độ Gizmo W (Di chuyển) / E (Xoay góc 3D) */}
        <div className="flex items-center gap-0.5 bg-slatebg-elevated/85 backdrop-blur-md border border-studio-border rounded-lg p-1 shadow-sm">
          <button
            onClick={() => setGizmoMode("translate")}
            className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors ${
              gizmoMode === "translate"
                ? "bg-studio-accent text-white font-semibold"
                : "text-studio-muted hover:text-studio-text hover:bg-slatebg-hover"
            }`}
            title="Di chuyển 3 trục (W)"
          >
            <Move className="w-3 h-3" />
            <span>W</span>
          </button>
          <button
            onClick={() => setGizmoMode("rotate")}
            className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors ${
              gizmoMode === "rotate"
                ? "bg-studio-accent text-white font-semibold"
                : "text-studio-muted hover:text-studio-text hover:bg-slatebg-hover"
            }`}
            title="Xoay góc 3 trục (E)"
          >
            <Rotate3d className="w-3 h-3" />
            <span>E</span>
          </button>
        </div>

        {/* Snap 3D */}
        <div className="flex items-center gap-0.5 bg-slatebg-elevated/85 backdrop-blur-md border border-studio-border rounded-lg p-1 shadow-sm">
          <Magnet className="w-3.5 h-3.5 text-studio-accent mx-1" />
          {SNAP_OPTIONS.map((val) => (
            <button
              key={val}
              onClick={() => setSnapIncrement(val)}
              className={`px-1.5 py-0.5 rounded text-[11px] font-mono transition-colors ${
                snapIncrement === val
                  ? "bg-studio-accent text-white font-semibold"
                  : "text-studio-muted hover:text-studio-text hover:bg-slatebg-hover"
              }`}
            >
              {val === 0 ? t("viewport.snapOff") : `${val}`}
            </button>
          ))}
        </div>
      </div>

      {/* HUD góc trên phải: Telemetry + FPS + Trúng Dummy */}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 pointer-events-none">
        {dummyIsHit && (
          <div className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-300 backdrop-blur-md flex items-center gap-1.5 text-xs font-semibold shadow-sm animate-pulse">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>
              {t("viewport.hitAlert")} • {activeDamage} DMG
            </span>
          </div>
        )}

        <div className="px-2.5 py-1 rounded-lg bg-slatebg-elevated/85 backdrop-blur-md border border-studio-border flex items-center gap-2 text-[11px] font-mono">
          <Grid3x3 className="w-3.5 h-3.5 text-studio-accent" />
          <span className="text-studio-text font-semibold">T:{roundedTick}</span>
          <span className="text-studio-subtle">|</span>
          <span className="text-studio-muted">{seconds}s</span>
          <span className="text-studio-subtle hidden sm:inline">|</span>
          <span className="text-studio-accent hidden sm:inline">
            {viewportFps} FPS • {activeParticleCount}p
          </span>
        </div>
      </div>

      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slatebg-elevated/80 backdrop-blur-md border border-studio-border text-[11px] text-studio-muted pointer-events-none whitespace-nowrap max-w-[96%] truncate">
        W: Di chuyển • E: Xoay 3D • {t("viewport.controlsHint")}
      </div>
    </div>
  );
}
