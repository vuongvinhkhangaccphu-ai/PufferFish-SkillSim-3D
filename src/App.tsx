import { useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Topbar } from "@/components/layout/Topbar";
import { OutlinerPanel } from "@/components/outliner/OutlinerPanel";
import { Viewport3D } from "@/components/viewport/Viewport3D";
import { InspectorPanel } from "@/components/inspector/InspectorPanel";
import { TimelinePanel } from "@/components/timeline/TimelinePanel";
import { ExportModal } from "@/components/modals/ExportModal";
import { SettingsModal } from "@/components/modals/SettingsModal";
import { useStudioStore } from "@/stores/useStudioStore";
import { useI18n } from "@/i18n/useI18n";
import {
  getMcpBridgeStatus,
  loadInitialWorkspace,
  subscribeMcpEvents,
  syncLiveStateToBridge,
} from "@/services/tauriBridge";

export default function App() {
  const { t } = useI18n();
  const theme = useStudioStore((s) => s.theme);
  const accentPreset = useStudioStore((s) => s.accentPreset);
  const language = useStudioStore((s) => s.language);
  const statusMessage = useStudioStore((s) => s.statusMessage);
  const projectDir = useStudioStore((s) => s.projectDir);
  const manifest = useStudioStore((s) => s.manifest);
  const activeSkill = useStudioStore((s) => s.activeSkill);
  const loadedModel = useStudioStore((s) => s.loadedModel);
  const mcpBridgeActive = useStudioStore((s) => s.mcpBridgeActive);
  const mcpBridgePort = useStudioStore((s) => s.mcpBridgePort);

  const hydrateWorkspace = useStudioStore((s) => s.hydrateWorkspace);
  const setMcpBridgeStatus = useStudioStore((s) => s.setMcpBridgeStatus);
  const applyExternalMcpPatch = useStudioStore((s) => s.applyExternalMcpPatch);
  const setCurrentTick = useStudioStore((s) => s.setCurrentTick);
  const setPlaying = useStudioStore((s) => s.setPlaying);

  // Kích thước các Panel có thể kéo giãn tự do (Resizable Split Panes)
  const [leftWidth, setLeftWidth] = useState(268);
  const [rightWidth, setRightWidth] = useState(324);
  const [timelineHeight, setTimelineHeight] = useState(232);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.dataset.accent = accentPreset;
    root.lang = language;
  }, [theme, accentPreset, language]);

  useEffect(() => {
    loadInitialWorkspace()
      .then((ws) => hydrateWorkspace(ws))
      .catch(() => {});

    getMcpBridgeStatus()
      .then((st) => setMcpBridgeStatus(st.active, st.port))
      .catch(() => {});
  }, [hydrateWorkspace, setMcpBridgeStatus]);

  // Lắng nghe thay đổi trực tiếp từ AI qua MCP Server
  useEffect(() => {
    let unlisteners: (() => void)[] = [];
    subscribeMcpEvents({
      onPatch: (payload) => {
        applyExternalMcpPatch(payload.activeSkill, payload.dummy ?? undefined);
      },
      onSeek: (payload) => {
        setCurrentTick(payload.tick);
        if (typeof payload.playing === "boolean") {
          setPlaying(payload.playing);
        }
      },
    }).then((fns) => {
      unlisteners = fns;
    });
    return () => {
      unlisteners.forEach((fn) => fn());
    };
  }, [applyExternalMcpPatch, setCurrentTick, setPlaying]);

  // Đồng bộ trạng thái sang Tauri MCP Bridge (debounce 180ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      syncLiveStateToBridge({
        projectDir,
        manifest,
        activeSkill,
        modelName: loadedModel?.name ?? null,
        boneNames: loadedModel?.boneNames ?? [],
        animationNames: loadedModel?.animations.map((a) => a.name) ?? [],
        currentTick: useStudioStore.getState().currentTick,
      }).catch(() => {});
    }, 180);
    return () => window.clearTimeout(timer);
  }, [projectDir, manifest, activeSkill, loadedModel]);

  // Phím tắt toàn cục: W/E (Gizmo), Space, ←/→, Ctrl+Z/Y/D, Delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (isEditingText) return;

      const ctrl = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();

      if (ctrl && keyLower === "z") {
        e.preventDefault();
        if (e.shiftKey) useStudioStore.getState().redo();
        else useStudioStore.getState().undo();
        return;
      }
      if (ctrl && keyLower === "y") {
        e.preventDefault();
        useStudioStore.getState().redo();
        return;
      }
      if (ctrl && keyLower === "d") {
        e.preventDefault();
        useStudioStore.getState().duplicateSelectedClip();
        return;
      }
      if (!ctrl && keyLower === "w") {
        e.preventDefault();
        useStudioStore.getState().setGizmoMode("translate");
        return;
      }
      if (!ctrl && keyLower === "e") {
        e.preventDefault();
        useStudioStore.getState().setGizmoMode("rotate");
        return;
      }
      if (e.code === "Delete" || e.code === "Backspace") {
        e.preventDefault();
        useStudioStore.getState().deleteSelectedClip();
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        useStudioStore.getState().togglePlaying();
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        useStudioStore.getState().stepTick(-1);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        useStudioStore.getState().stepTick(1);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const startResize = (
    e: ReactPointerEvent<HTMLDivElement>,
    kind: "left" | "right" | "bottom"
  ) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startLeft = leftWidth;
    const startRight = rightWidth;
    const startBottom = timelineHeight;

    const onMove = (ev: PointerEvent) => {
      if (kind === "left") {
        setLeftWidth(Math.max(210, Math.min(440, startLeft + (ev.clientX - startX))));
      } else if (kind === "right") {
        setRightWidth(Math.max(250, Math.min(520, startRight - (ev.clientX - startX))));
      } else {
        setTimelineHeight(Math.max(150, Math.min(420, startBottom - (ev.clientY - startY))));
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-slatebg text-studio-text overflow-hidden">
      <Topbar />

      <main className="flex-1 flex min-h-0 overflow-hidden">
        <OutlinerPanel widthPx={leftWidth} />

        {/* Thanh kéo giãn cột trái */}
        <div
          onPointerDown={(e) => startResize(e, "left")}
          className="w-1 shrink-0 cursor-col-resize hover:bg-studio-accent/60 transition-colors"
        />

        <Viewport3D />

        {/* Thanh kéo giãn cột phải */}
        <div
          onPointerDown={(e) => startResize(e, "right")}
          className="w-1 shrink-0 cursor-col-resize hover:bg-studio-accent/60 transition-colors"
        />

        <InspectorPanel widthPx={rightWidth} />
      </main>

      {/* Thanh kéo giãn chiều cao Timeline */}
      <div
        onPointerDown={(e) => startResize(e, "bottom")}
        className="h-1 shrink-0 cursor-row-resize hover:bg-studio-accent/60 transition-colors"
      />

      <TimelinePanel heightPx={timelineHeight} />

      <footer className="h-6 shrink-0 bg-slatebg-elevated border-t border-studio-border px-3 flex items-center justify-between text-[11px] text-studio-subtle">
        <span className="truncate">{statusMessage ?? t("status.ready")}</span>
        <div className="flex items-center gap-3 shrink-0 font-mono">
          {projectDir && <span className="truncate max-w-xs">{projectDir}</span>}
          <span
            className={`flex items-center gap-1 ${
              mcpBridgeActive ? "text-emerald-400" : "text-studio-subtle"
            }`}
            title="Cầu nối cục bộ cho AI MCP Server (127.0.0.1)"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                mcpBridgeActive ? "bg-emerald-400" : "bg-slate-500"
              }`}
            />
            MCP:{mcpBridgePort}
          </span>
          <span className="text-studio-accent">{t("topbar.milestoneBadge")}</span>
        </div>
      </footer>

      <ExportModal />
      <SettingsModal />
    </div>
  );
}
