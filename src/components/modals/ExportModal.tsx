import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import { useStudioStore } from "@/stores/useStudioStore";
import { exportSkillCode } from "@/services/tauriBridge";
import type { AnimationPreset, ExportResult, ExportTarget } from "@/types/ir";

export function ExportModal() {
  const { t } = useI18n();
  const open = useStudioStore((s) => s.exportModalOpen);
  const setOpen = useStudioStore((s) => s.setExportModalOpen);
  const activeSkill = useStudioStore((s) => s.activeSkill);
  const target = useStudioStore((s) => s.manifest.exportTarget);
  const preset = useStudioStore((s) => s.manifest.animationPreset);
  const setExportConfig = useStudioStore((s) => s.setExportConfig);

  const [result, setResult] = useState<ExportResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    exportSkillCode(activeSkill, target, preset).then((res) => {
      if (!cancelled) setResult(res);
    });
    return () => {
      cancelled = true;
    };
  }, [open, activeSkill, target, preset]);

  if (!open) return null;

  const handleCopy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-slatebg-elevated border border-studio-border-strong rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="h-11 px-4 border-b border-studio-border flex items-center justify-between">
          <h2 className="text-sm font-semibold text-studio-text">{t("exportModal.title")}</h2>
          <button
            onClick={() => setOpen(false)}
            className="p-1 rounded hover:bg-slatebg-hover text-studio-muted"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 flex-1 overflow-y-auto">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs text-studio-muted">{t("exportModal.targetLabel")}</span>
              <select
                value={target}
                onChange={(e) => setExportConfig(e.target.value as ExportTarget, preset)}
                className="studio-input w-full"
              >
                <option value="mythic-mobs5">MythicMobs 5.x (YAML)</option>
                <option value="mythic-mobs4">MythicMobs 4.x (YAML)</option>
                <option value="vanilla-datapack">Vanilla Datapack (.mcfunction)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-xs text-studio-muted">{t("exportModal.presetLabel")}</span>
              <select
                value={preset}
                onChange={(e) => setExportConfig(target, e.target.value as AnimationPreset)}
                className="studio-input w-full"
              >
                <option value="model-engine4">ModelEngine 4 (state)</option>
                <option value="model-engine3">ModelEngine 3 (state)</option>
                <option value="better-model">BetterModel (bmstate)</option>
                <option value="items-adder">ItemsAdder (iaplayanim)</option>
                <option value="nexo">Nexo / Oraxen (nexoanim)</option>
              </select>
            </label>
          </div>

          {result && result.warnings.length > 0 && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 space-y-1">
              <div className="font-semibold">{t("exportModal.warnings")}:</div>
              {result.warnings.map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
            </div>
          )}

          <div className="rounded-lg bg-slatebg-input border border-studio-border overflow-hidden">
            <div className="px-3 py-1.5 border-b border-studio-border flex items-center justify-between text-[11px] font-mono text-studio-muted">
              <span>{result?.filename ?? "..."}</span>
              <button
                onClick={handleCopy}
                className="px-2 py-0.5 rounded bg-studio-accent/15 text-studio-accent hover:bg-studio-accent/25 flex items-center gap-1"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? t("exportModal.copied") : t("exportModal.copy")}</span>
              </button>
            </div>
            <pre className="p-3 text-xs font-mono text-studio-text overflow-x-auto leading-relaxed">
              {result?.content ?? ""}
            </pre>
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-studio-border flex justify-end">
          <button
            onClick={() => setOpen(false)}
            className="h-8 px-4 rounded-md bg-slatebg-panel hover:bg-slatebg-hover border border-studio-border text-xs font-medium text-studio-text"
          >
            {t("exportModal.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
