import { useEffect, useRef, useState } from "react";
import {
  Crosshair,
  Film,
  Flame,
  Plus,
  Sparkles,
  Zap,
} from "lucide-react";
import { EFFECT_PRESETS, type EffectPresetId } from "@/services/effectPresets";
import { useStudioStore } from "@/stores/useStudioStore";
import { useI18n } from "@/i18n/useI18n";

interface AddEffectMenuProps {
  direction?: "down" | "up";
  compact?: boolean;
}

function presetIcon(id: EffectPresetId) {
  switch (id) {
    case "cone-slash":
    case "hitbox-sphere":
      return <Crosshair className="w-3.5 h-3.5 shrink-0" />;
    case "projectile":
      return <Flame className="w-3.5 h-3.5 shrink-0" />;
    case "beam-line":
      return <Zap className="w-3.5 h-3.5 shrink-0" />;
    case "boss-anim":
      return <Film className="w-3.5 h-3.5 shrink-0" />;
    default:
      return <Sparkles className="w-3.5 h-3.5 shrink-0" />;
  }
}

export function AddEffectMenu({ direction = "down", compact = false }: AddEffectMenuProps) {
  const { t, language } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const addEffectFromPreset = useStudioStore((s) => s.addEffectFromPreset);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleSelect = (id: EffectPresetId) => {
    addEffectFromPreset(id);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`${
          compact ? "h-6 px-2 text-[11px]" : "h-7 px-2.5 text-xs"
        } rounded-md bg-studio-accent hover:bg-studio-accent-hover text-white font-semibold flex items-center gap-1 transition-colors shadow-sm`}
      >
        <Plus className="w-3.5 h-3.5" />
        <span>{t("outliner.addEffect")}</span>
      </button>

      {open && (
        <div
          className={`absolute ${
            direction === "up" ? "bottom-full mb-1.5 left-0" : "top-full mt-1.5 right-0"
          } w-64 z-50 bg-slatebg-elevated border border-studio-border-strong rounded-lg shadow-2xl p-1.5 space-y-0.5`}
        >
          {EFFECT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              onClick={() => handleSelect(preset.id)}
              className="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-slatebg-hover flex items-start gap-2.5 transition-colors"
            >
              <span className={`mt-0.5 ${preset.accentClass}`}>{presetIcon(preset.id)}</span>
              <div className="min-w-0">
                <div className="text-xs font-medium text-studio-text truncate">
                  {language === "vi" ? preset.labelVi : preset.labelEn}
                </div>
                <div className="text-[10px] text-studio-subtle leading-snug">
                  {language === "vi" ? preset.descVi : preset.descEn}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
