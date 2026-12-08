import { useState } from "react";
import { Check, Copy, Cpu, X } from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import { useStudioStore } from "@/stores/useStudioStore";

export function SettingsModal() {
  const { t } = useI18n();
  const open = useStudioStore((s) => s.settingsModalOpen);
  const setOpen = useStudioStore((s) => s.setSettingsModalOpen);
  const language = useStudioStore((s) => s.language);
  const setLanguage = useStudioStore((s) => s.setLanguage);
  const theme = useStudioStore((s) => s.theme);
  const setTheme = useStudioStore((s) => s.setTheme);
  const accentPreset = useStudioStore((s) => s.accentPreset);
  const setAccentPreset = useStudioStore((s) => s.setAccentPreset);
  const mcpBridgeActive = useStudioStore((s) => s.mcpBridgeActive);
  const mcpBridgePort = useStudioStore((s) => s.mcpBridgePort);

  const [copiedMcp, setCopiedMcp] = useState(false);

  if (!open) return null;

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        "pufferfish-skillsim-3d": {
          command: "C:\\path\\to\\PufferFish-SkillSim-3D\\target\\release\\pfsim-mcp.exe",
          args: ["--port", String(mcpBridgePort)],
        },
      },
    },
    null,
    2
  );

  const handleCopyMcp = async () => {
    await navigator.clipboard.writeText(mcpSnippet);
    setCopiedMcp(true);
    setTimeout(() => setCopiedMcp(false), 1600);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-slatebg-elevated border border-studio-border-strong rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="h-11 px-4 border-b border-studio-border flex items-center justify-between shrink-0">
          <h2 className="text-sm font-semibold text-studio-text">{t("settingsModal.title")}</h2>
          <button
            onClick={() => setOpen(false)}
            className="p-1 rounded hover:bg-slatebg-hover text-studio-muted"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-studio-text">
              {t("settingsModal.language")}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setLanguage("vi")}
                className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                  language === "vi"
                    ? "bg-studio-accent-soft border-studio-accent text-studio-accent"
                    : "bg-slatebg-panel border-studio-border text-studio-muted hover:text-studio-text"
                }`}
              >
                Tiếng Việt (Mặc định)
              </button>
              <button
                onClick={() => setLanguage("en")}
                className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                  language === "en"
                    ? "bg-studio-accent-soft border-studio-accent text-studio-accent"
                    : "bg-slatebg-panel border-studio-border text-studio-muted hover:text-studio-text"
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-studio-text">{t("settingsModal.theme")}</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setTheme("dark")}
                className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                  theme === "dark"
                    ? "bg-studio-accent-soft border-studio-accent text-studio-accent"
                    : "bg-slatebg-panel border-studio-border text-studio-muted hover:text-studio-text"
                }`}
              >
                {t("settingsModal.dark")}
              </button>
              <button
                onClick={() => setTheme("light")}
                className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                  theme === "light"
                    ? "bg-studio-accent-soft border-studio-accent text-studio-accent"
                    : "bg-slatebg-panel border-studio-border text-studio-muted hover:text-studio-text"
                }`}
              >
                {t("settingsModal.light")}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-studio-text">Màu nhấn thương hiệu (Accent)</div>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: "purple", label: "Tím PufferFish", dot: "#8b5cf6" },
                { id: "emerald", label: "Xanh Ngọc", dot: "#10b981" },
                { id: "sky", label: "Xanh Lam", dot: "#0ea5e9" },
              ] as const).map((item) => (
                <button
                  key={item.id}
                  onClick={() => setAccentPreset(item.id)}
                  className={`h-8 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    accentPreset === item.id
                      ? "bg-studio-accent-soft border-studio-accent text-studio-accent"
                      : "bg-slatebg-panel border-studio-border text-studio-muted hover:text-studio-text"
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.dot }} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Khu vực kết nối AI (MCP Server) */}
          <div className="p-3 rounded-lg bg-slatebg-panel border border-studio-border space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-studio-accent" />
                <span className="text-xs font-semibold text-studio-text">
                  Kết nối AI Agent (MCP Server)
                </span>
              </div>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                  mcpBridgeActive
                    ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                    : "bg-slate-500/15 text-studio-subtle border border-studio-border"
                }`}
              >
                {mcpBridgeActive ? `LIVE 127.0.0.1:${mcpBridgePort}` : "Offline / Web Mode"}
              </span>
            </div>

            <p className="text-[11px] text-studio-muted leading-relaxed">
              Cho phép AI (Antigravity, Cursor, Claude Code, Codex...) đọc xương{" "}
              <span className="font-mono">.bbmodel</span>, tạo/sửa kỹ năng trực tiếp trên 3D, chạy{" "}
              <span className="font-mono">simulate_skill_hits</span> kiểm thử va chạm Dummy và xuất YAML.
            </p>

            <div className="rounded bg-slatebg-input border border-studio-border overflow-hidden">
              <div className="px-2.5 py-1 border-b border-studio-border flex items-center justify-between text-[10px] font-mono text-studio-subtle">
                <span>mcpServers config (JSON)</span>
                <button
                  onClick={handleCopyMcp}
                  className="px-2 py-0.5 rounded bg-studio-accent/15 text-studio-accent hover:bg-studio-accent/25 flex items-center gap-1"
                >
                  {copiedMcp ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedMcp ? "Đã sao chép!" : "Copy Config"}</span>
                </button>
              </div>
              <pre className="p-2.5 text-[10px] font-mono text-studio-text overflow-x-auto leading-relaxed select-text">
                {mcpSnippet}
              </pre>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slatebg-panel border border-studio-border space-y-1">
            <div className="text-xs font-medium text-studio-text">
              {t("settingsModal.projectFormat")}
            </div>
            <p className="text-[11px] text-studio-muted leading-relaxed">
              {t("settingsModal.projectFormatDesc")}
            </p>
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-studio-border flex justify-end shrink-0">
          <button
            onClick={() => setOpen(false)}
            className="h-8 px-4 rounded-md bg-studio-accent hover:bg-studio-accent-hover text-xs font-semibold text-white"
          >
            {t("settingsModal.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
