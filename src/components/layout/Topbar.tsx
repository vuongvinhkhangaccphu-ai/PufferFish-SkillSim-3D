import { useRef, type ChangeEvent } from "react";
import {
  Box,
  Code2,
  FolderOpen,
  Languages,
  Moon,
  Redo2,
  Save,
  Settings,
  Sun,
  Undo2,
} from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import { useStudioStore } from "@/stores/useStudioStore";
import {
  isTauriRuntime,
  pickAndOpenProjectDir,
  pickAndSaveProjectDir,
} from "@/services/tauriBridge";

export function Topbar() {
  const { t, language } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const theme = useStudioStore((s) => s.theme);
  const manifest = useStudioStore((s) => s.manifest);
  const activeSkill = useStudioStore((s) => s.activeSkill);
  const projectDir = useStudioStore((s) => s.projectDir);
  const isDirty = useStudioStore((s) => s.isDirty);
  const canUndo = useStudioStore((s) => s.historyPast.length > 0);
  const canRedo = useStudioStore((s) => s.historyFuture.length > 0);

  const toggleTheme = useStudioStore((s) => s.toggleTheme);
  const setLanguage = useStudioStore((s) => s.setLanguage);
  const hydrateWorkspace = useStudioStore((s) => s.hydrateWorkspace);
  const markSaved = useStudioStore((s) => s.markSaved);
  const setStatusMessage = useStudioStore((s) => s.setStatusMessage);
  const setExportModalOpen = useStudioStore((s) => s.setExportModalOpen);
  const setSettingsModalOpen = useStudioStore((s) => s.setSettingsModalOpen);
  const loadModelFromText = useStudioStore((s) => s.loadModelFromText);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);

  const handleModelFilePicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      loadModelFromText(file.name, text);
    } catch (err) {
      setStatusMessage(`Lỗi đọc model: ${String(err)}`);
    }
  };

  const handleOpen = async () => {
    if (!isTauriRuntime()) {
      setStatusMessage(t("status.webMode"));
      return;
    }
    try {
      const ws = await pickAndOpenProjectDir();
      if (ws) {
        hydrateWorkspace(ws);
        setStatusMessage(`${t("status.opened")}: ${ws.projectDir ?? ""}`);
      }
    } catch (err) {
      setStatusMessage(String(err));
    }
  };

  const handleSave = async () => {
    if (!isTauriRuntime()) {
      setStatusMessage(t("status.webMode"));
      return;
    }
    try {
      const savedDir = await pickAndSaveProjectDir(projectDir, manifest, activeSkill);
      if (savedDir) {
        markSaved(savedDir);
        setStatusMessage(`${t("status.saved")}: ${savedDir}`);
      }
    } catch (err) {
      setStatusMessage(String(err));
    }
  };

  return (
    <header className="h-11 shrink-0 bg-slatebg-elevated border-b border-studio-border px-3 flex items-center justify-between gap-2">
      <input
        ref={fileInputRef}
        type="file"
        accept=".bbmodel,.json"
        onChange={handleModelFilePicked}
        className="hidden"
      />

      {/* Thương hiệu & tên dự án */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-7 h-7 rounded-lg bg-studio-accent/15 border border-studio-accent/40 flex items-center justify-center shrink-0">
          <div className="w-3 h-3 rotate-45 bg-studio-accent rounded-[2px]" />
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold tracking-tight text-studio-text truncate">
            {t("app.title")}
          </span>
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-studio-accent-soft text-studio-accent border border-studio-accent/25 shrink-0 hidden lg:inline">
            {t("app.offlineBadge")}
          </span>
          <span className="text-studio-subtle hidden xl:inline">/</span>
          <span className="text-xs text-studio-muted truncate hidden xl:inline">
            {manifest.name}
            {isDirty ? ` • ${t("app.unsaved")}` : ""}
          </span>
        </div>
      </div>

      {/* Nhóm hành động thực chiến */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Nút nổi bật nạp .bbmodel */}
        <button
          onClick={() => fileInputRef.current?.click()}
          className="h-7 px-2.5 rounded-md text-xs font-semibold text-studio-accent bg-studio-accent-soft hover:bg-studio-accent/25 border border-studio-accent/40 flex items-center gap-1.5 transition-colors"
        >
          <Box className="w-3.5 h-3.5" />
          <span>{t("topbar.loadModel")}</span>
        </button>

        <div className="w-px h-5 bg-studio-border mx-0.5" />

        {/* Undo / Redo */}
        <button
          onClick={undo}
          disabled={!canUndo}
          className="h-7 w-7 rounded-md text-studio-muted hover:text-studio-text hover:bg-slatebg-hover disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition-colors"
          title={t("topbar.undo")}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={redo}
          disabled={!canRedo}
          className="h-7 w-7 rounded-md text-studio-muted hover:text-studio-text hover:bg-slatebg-hover disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition-colors"
          title={t("topbar.redo")}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-5 bg-studio-border mx-0.5" />

        <button
          onClick={handleOpen}
          className="h-7 px-2 rounded-md text-xs font-medium text-studio-text bg-slatebg-panel hover:bg-slatebg-hover border border-studio-border flex items-center gap-1.5 transition-colors"
          title={t("topbar.openProject")}
        >
          <FolderOpen className="w-3.5 h-3.5 text-studio-muted" />
          <span className="hidden lg:inline">{t("topbar.openProject")}</span>
        </button>

        <button
          onClick={handleSave}
          className="h-7 px-2 rounded-md text-xs font-medium text-studio-text bg-slatebg-panel hover:bg-slatebg-hover border border-studio-border flex items-center gap-1.5 transition-colors"
          title={t("topbar.saveProject")}
        >
          <Save className="w-3.5 h-3.5 text-studio-muted" />
          <span className="hidden lg:inline">{t("topbar.saveProject")}</span>
        </button>

        <button
          onClick={() => setExportModalOpen(true)}
          className="h-7 px-2.5 rounded-md text-xs font-semibold text-white bg-studio-accent hover:bg-studio-accent-hover flex items-center gap-1.5 transition-colors shadow-sm"
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>{t("topbar.exportCode")}</span>
        </button>

        <div className="w-px h-5 bg-studio-border mx-0.5" />

        <button
          onClick={() => setLanguage(language === "vi" ? "en" : "vi")}
          className="h-7 px-2 rounded-md text-xs font-mono font-medium text-studio-muted hover:text-studio-text hover:bg-slatebg-hover flex items-center gap-1 transition-colors"
          title="Tiếng Việt / English"
        >
          <Languages className="w-3.5 h-3.5" />
          <span>{language.toUpperCase()}</span>
        </button>

        <button
          onClick={toggleTheme}
          className="h-7 w-7 rounded-md text-studio-muted hover:text-studio-text hover:bg-slatebg-hover flex items-center justify-center transition-colors"
          title={theme === "dark" ? t("topbar.themeLight") : t("topbar.themeDark")}
        >
          {theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button
          onClick={() => setSettingsModalOpen(true)}
          className="h-7 w-7 rounded-md text-studio-muted hover:text-studio-text hover:bg-slatebg-hover flex items-center justify-center transition-colors"
          title={t("topbar.settings")}
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
