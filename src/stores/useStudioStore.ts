import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type {
  AnimationPreset,
  DiscoveredPackAsset,
  DummyConfig,
  ExportTarget,
  LoadedWorkspace,
  ProjectManifest,
  SkillDocument,
  TrackClip,
} from "@/types/ir";
import { createFallbackDemoWorkspace } from "@/services/tauriBridge";
import { buildPresetClip, type EffectPresetId } from "@/services/effectPresets";
import { importMythicYamlToSkill, type YamlImportReport } from "@/services/mythicYaml";
import { parseModelFileText, type ParsedModelAsset } from "@/engine/bbmodelParser";

export type ThemeMode = "dark" | "light";
export type Language = "vi" | "en";
export type LeftTab = "scene" | "pack" | "templates";
export type RightTab = "inspector" | "yaml";
export type GizmoMode = "translate" | "rotate";
export type SnapIncrement = 0 | 0.25 | 0.5;
export type SelectionTarget =
  | { kind: "clip"; trackId: string; clipId: string }
  | { kind: "dummy" }
  | { kind: "boss" }
  | null;

export type CameraPreset = "orbit" | "front" | "top" | "side";

interface HistorySnapshot {
  activeSkill: SkillDocument;
  dummy: DummyConfig;
}

const MAX_HISTORY = 60;

function cloneSnapshot(skill: SkillDocument, dummy: DummyConfig): HistorySnapshot {
  return {
    activeSkill: JSON.parse(JSON.stringify(skill)) as SkillDocument,
    dummy: JSON.parse(JSON.stringify(dummy)) as DummyConfig,
  };
}

interface StudioState {
  theme: ThemeMode;
  language: Language;
  projectDir: string | null;
  isDirty: boolean;
  statusMessage: string | null;

  manifest: ProjectManifest;
  activeSkill: SkillDocument;

  // Model .bbmodel / Vanilla JSON đã nạp
  loadedModel: ParsedModelAsset | null;
  modelVersion: number;
  previewAnimName: string | null;

  // Pack Explorer (ModelEngine / ItemsAdder / Nexo / MythicMobs)
  packDir: string | null;
  packAssets: DiscoveredPackAsset[];

  // Điều khiển Timeline, Gizmo 3D & Âm thanh
  currentTick: number;
  isPlaying: boolean;
  playbackSpeed: number;
  timelineZoom: number;
  selection: SelectionTarget;
  gizmoMode: GizmoMode;
  snapIncrement: SnapIncrement;
  soundEnabled: boolean;
  leftTab: LeftTab;
  rightTab: RightTab;

  // Telemetry thời gian thực từ Viewport 3D
  dummyIsHit: boolean;
  activeDamageThisTick: number;
  viewportFps: number;
  activeParticleCount: number;

  // MCP Bridge Status
  mcpBridgePort: number;
  mcpBridgeActive: boolean;

  // Lịch sử Undo / Redo
  historyPast: HistorySnapshot[];
  historyFuture: HistorySnapshot[];

  cameraRequest: { preset: CameraPreset; seq: number };
  exportModalOpen: boolean;
  settingsModalOpen: boolean;

  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLanguage: (lang: Language) => void;
  setStatusMessage: (msg: string | null) => void;
  setLeftTab: (tab: LeftTab) => void;
  setRightTab: (tab: RightTab) => void;
  setGizmoMode: (mode: GizmoMode) => void;
  setSnapIncrement: (snap: SnapIncrement) => void;
  toggleSoundEnabled: () => void;
  setTimelineZoom: (zoom: number) => void;
  setSkillDurationTicks: (ticks: number) => void;
  setPackScanResults: (dir: string, assets: DiscoveredPackAsset[]) => void;
  setMcpBridgeStatus: (active: boolean, port: number) => void;

  hydrateWorkspace: (ws: LoadedWorkspace) => void;
  applyExternalMcpPatch: (skill: SkillDocument, dummy?: DummyConfig) => void;
  markSaved: (dirPath: string) => void;

  loadModelFromText: (fileName: string, rawText: string) => ParsedModelAsset;
  clearLoadedModel: () => void;
  setPreviewAnimName: (name: string | null) => void;
  bindBoneToSelectedClip: (boneName: string) => void;

  pushHistory: () => void;
  undo: () => void;
  redo: () => void;

  setCurrentTick: (tick: number) => void;
  stepTick: (delta: number) => void;
  setPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  setPlaybackSpeed: (speed: number) => void;
  toggleLoop: () => void;

  setSelection: (sel: SelectionTarget) => void;
  toggleTrackVisibility: (trackId: string) => void;
  toggleTrackMute: (trackId: string) => void;
  addEffectFromPreset: (presetId: EffectPresetId) => void;
  loadTemplateSkill: (skill: SkillDocument) => void;
  duplicateClip: (trackId: string, clipId: string) => void;
  duplicateSelectedClip: () => void;
  deleteClip: (trackId: string, clipId: string) => void;
  deleteSelectedClip: () => void;
  updateClip: (
    trackId: string,
    clipId: string,
    updater: (clip: TrackClip) => void,
    recordHistory?: boolean
  ) => void;
  setClipWorldOrigin: (
    trackId: string,
    clipId: string,
    worldPos: [number, number, number]
  ) => void;
  setClipRotationDeg: (
    trackId: string,
    clipId: string,
    rotDeg: [number, number, number]
  ) => void;
  updateDummy: (
    updater: (dummy: ProjectManifest["dummy"]) => void,
    recordHistory?: boolean
  ) => void;
  setExportConfig: (target: ExportTarget, preset: AnimationPreset) => void;
  importSkillFromYaml: (rawYaml: string) => YamlImportReport;

  setDummyHitTelemetry: (isHit: boolean, damage: number) => void;
  setPerfTelemetry: (fps: number, particleCount: number) => void;
  requestCameraPreset: (preset: CameraPreset) => void;
  setExportModalOpen: (open: boolean) => void;
  setSettingsModalOpen: (open: boolean) => void;
}

const initial = createFallbackDemoWorkspace();

export const useStudioStore = create<StudioState>()(
  immer((set, get) => ({
    theme: "dark",
    language: "vi",
    projectDir: initial.projectDir,
    isDirty: false,
    statusMessage: null,

    manifest: initial.manifest,
    activeSkill: initial.activeSkill,

    loadedModel: null,
    modelVersion: 0,
    previewAnimName: null,

    packDir: null,
    packAssets: [],

    currentTick: 16,
    isPlaying: false,
    playbackSpeed: 1.0,
    timelineZoom: 1.0,
    selection: { kind: "clip", trackId: "trk_hitbox", clipId: "clip_hit_1" },
    gizmoMode: "translate",
    snapIncrement: 0.25,
    soundEnabled: true,
    leftTab: "scene",
    rightTab: "inspector",

    dummyIsHit: false,
    activeDamageThisTick: 0,
    viewportFps: 60,
    activeParticleCount: 0,

    mcpBridgePort: 47291,
    mcpBridgeActive: false,

    historyPast: [],
    historyFuture: [],

    cameraRequest: { preset: "orbit", seq: 0 },
    exportModalOpen: false,
    settingsModalOpen: false,

    setTheme: (theme) =>
      set((state) => {
        state.theme = theme;
      }),
    toggleTheme: () =>
      set((state) => {
        state.theme = state.theme === "dark" ? "light" : "dark";
      }),
    setLanguage: (lang) =>
      set((state) => {
        state.language = lang;
      }),
    setStatusMessage: (msg) =>
      set((state) => {
        state.statusMessage = msg;
      }),
    setLeftTab: (tab) =>
      set((state) => {
        state.leftTab = tab;
      }),
    setRightTab: (tab) =>
      set((state) => {
        state.rightTab = tab;
      }),
    setGizmoMode: (mode) =>
      set((state) => {
        state.gizmoMode = mode;
      }),
    setSnapIncrement: (snap) =>
      set((state) => {
        state.snapIncrement = snap;
      }),
    toggleSoundEnabled: () =>
      set((state) => {
        state.soundEnabled = !state.soundEnabled;
      }),
    setTimelineZoom: (zoom) =>
      set((state) => {
        state.timelineZoom = Math.max(1.0, Math.min(6.0, zoom));
      }),
    setSkillDurationTicks: (ticks) => {
      get().pushHistory();
      set((state) => {
        state.activeSkill.durationTicks = Math.max(20, Math.min(1200, Math.round(ticks)));
        if (state.currentTick > state.activeSkill.durationTicks) {
          state.currentTick = state.activeSkill.durationTicks;
        }
        state.isDirty = true;
      });
    },
    setPackScanResults: (dir, assets) =>
      set((state) => {
        state.packDir = dir;
        state.packAssets = assets;
        state.statusMessage = `Đã quét thư mục Pack: tìm thấy ${assets.length} tài nguyên`;
      }),
    setMcpBridgeStatus: (active, port) =>
      set((state) => {
        state.mcpBridgeActive = active;
        state.mcpBridgePort = port;
      }),

    hydrateWorkspace: (ws) =>
      set((state) => {
        state.projectDir = ws.projectDir;
        state.manifest = ws.manifest;
        state.activeSkill = ws.activeSkill;
        state.currentTick =
          ws.projectDir === null && ws.activeSkill.id === "boss_slash_demo" ? 16 : 0;
        state.isPlaying = false;
        state.isDirty = false;
        state.historyPast = [];
        state.historyFuture = [];
      }),

    applyExternalMcpPatch: (skill, dummy) => {
      get().pushHistory();
      set((state) => {
        state.activeSkill = skill;
        if (dummy) {
          state.manifest.dummy = dummy;
        }
        state.isDirty = true;
        state.statusMessage = "AI (MCP Server) vừa cập nhật kỹ năng trực tiếp!";
      });
    },

    markSaved: (dirPath) =>
      set((state) => {
        state.projectDir = dirPath;
        state.isDirty = false;
      }),

    loadModelFromText: (fileName, rawText) => {
      const parsed = parseModelFileText(fileName, rawText);
      set((state) => {
        state.loadedModel = parsed;
        state.modelVersion += 1;
        state.manifest.modelPath = fileName;
        const firstAnim = parsed.animations[0]?.name ?? null;
        state.previewAnimName = firstAnim;

        if (firstAnim) {
          for (const trk of state.activeSkill.tracks) {
            if (trk.kind === "model-animation" && trk.clips[0]?.payload.type === "model-animation") {
              if (trk.clips[0].payload.stateName === "attack_slash") {
                trk.clips[0].payload.stateName = firstAnim;
                trk.clips[0].name = firstAnim;
              }
            }
          }
        }
        const meshCount = Object.keys(parsed.meshes).length;
        state.statusMessage = `Đã nạp "${parsed.name}" (${Object.keys(parsed.cubes).length} cubes${
          meshCount ? `, ${meshCount} meshes` : ""
        }, ${parsed.boneNames.length} xương, ${parsed.animations.length} anim${
          parsed.boxUv ? ", box_uv" : ""
        })`;
      });
      return parsed;
    },

    clearLoadedModel: () =>
      set((state) => {
        state.loadedModel = null;
        state.modelVersion += 1;
        state.previewAnimName = null;
        state.manifest.modelPath = null;
        state.statusMessage = "Đã quay về khung xương Boss mẫu mặc định";
      }),

    setPreviewAnimName: (name) =>
      set((state) => {
        state.previewAnimName = name;
        if (name) {
          const animTrack = state.activeSkill.tracks.find((t) => t.kind === "model-animation");
          if (animTrack && animTrack.clips[0]?.payload.type === "model-animation") {
            animTrack.clips[0].payload.stateName = name;
            animTrack.clips[0].name = name;
          }
        }
      }),

    bindBoneToSelectedClip: (boneName) => {
      const sel = get().selection;
      if (!sel || sel.kind !== "clip") {
        set((state) => {
          state.statusMessage = `Hãy chọn 1 clip trước để gắn vào xương @ModelPart{p=${boneName}}`;
        });
        return;
      }
      get().pushHistory();
      set((state) => {
        const track = state.activeSkill.tracks.find((t) => t.id === sel.trackId);
        const clip = track?.clips.find((c) => c.id === sel.clipId);
        if (clip) {
          clip.targeter.kind = "model-part";
          clip.targeter.boneName = boneName;
          clip.targeter.offset = [0, 0, 0];
          state.isDirty = true;
          state.statusMessage = `Đã gắn "${clip.name}" vào xương @ModelPart{p=${boneName}}`;
        }
      });
    },

    pushHistory: () =>
      set((state) => {
        state.historyPast.push(cloneSnapshot(state.activeSkill, state.manifest.dummy));
        if (state.historyPast.length > MAX_HISTORY) {
          state.historyPast.shift();
        }
        state.historyFuture = [];
      }),

    undo: () =>
      set((state) => {
        const prev = state.historyPast.pop();
        if (!prev) return;
        state.historyFuture.push(cloneSnapshot(state.activeSkill, state.manifest.dummy));
        state.activeSkill = prev.activeSkill;
        state.manifest.dummy = prev.dummy;
        state.isDirty = true;
        state.statusMessage = "Đã hoàn tác (Undo)";
      }),

    redo: () =>
      set((state) => {
        const next = state.historyFuture.pop();
        if (!next) return;
        state.historyPast.push(cloneSnapshot(state.activeSkill, state.manifest.dummy));
        state.activeSkill = next.activeSkill;
        state.manifest.dummy = next.dummy;
        state.isDirty = true;
        state.statusMessage = "Đã làm lại (Redo)";
      }),

    setCurrentTick: (tick) =>
      set((state) => {
        const max = Math.max(1, state.activeSkill.durationTicks);
        state.currentTick = Math.max(0, Math.min(max, tick));
      }),
    stepTick: (delta) =>
      set((state) => {
        state.isPlaying = false;
        const max = Math.max(1, state.activeSkill.durationTicks);
        const next = Math.round(state.currentTick) + delta;
        if (next < 0) {
          state.currentTick = state.activeSkill.loopPlayback ? max : 0;
        } else if (next > max) {
          state.currentTick = state.activeSkill.loopPlayback ? 0 : max;
        } else {
          state.currentTick = next;
        }
      }),
    setPlaying: (playing) =>
      set((state) => {
        state.isPlaying = playing;
      }),
    togglePlaying: () =>
      set((state) => {
        if (!state.isPlaying && state.currentTick >= state.activeSkill.durationTicks) {
          state.currentTick = 0;
        }
        state.isPlaying = !state.isPlaying;
      }),
    setPlaybackSpeed: (speed) =>
      set((state) => {
        state.playbackSpeed = Math.max(0.1, Math.min(2.0, speed));
      }),
    toggleLoop: () =>
      set((state) => {
        state.activeSkill.loopPlayback = !state.activeSkill.loopPlayback;
      }),

    setSelection: (sel) =>
      set((state) => {
        state.selection = sel;
      }),
    toggleTrackVisibility: (trackId) =>
      set((state) => {
        const track = state.activeSkill.tracks.find((t) => t.id === trackId);
        if (track) track.visible = !track.visible;
      }),
    toggleTrackMute: (trackId) =>
      set((state) => {
        const track = state.activeSkill.tracks.find((t) => t.id === trackId);
        if (track) track.muted = !track.muted;
      }),

    addEffectFromPreset: (presetId) => {
      get().pushHistory();
      set((state) => {
        const startTick = Math.min(
          Math.max(0, Math.round(state.currentTick)),
          Math.max(0, state.activeSkill.durationTicks - 4)
        );
        const defaultAnim =
          state.previewAnimName || state.loadedModel?.animations[0]?.name || "attack_slash";
        const { trackKind, trackName, clip } = buildPresetClip(presetId, startTick, defaultAnim);

        const trackId = `trk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        state.activeSkill.tracks.push({
          id: trackId,
          name: trackName,
          kind: trackKind,
          muted: false,
          locked: false,
          visible: true,
          clips: [clip],
        });

        const endTick = clip.startTick + clip.durationTicks;
        if (endTick > state.activeSkill.durationTicks) {
          state.activeSkill.durationTicks = Math.ceil(endTick / 10) * 10;
        }

        state.selection = { kind: "clip", trackId, clipId: clip.id };
        state.isDirty = true;
        state.statusMessage = `Đã thêm "${clip.name}" tại tick ${startTick}`;
      });
    },

    loadTemplateSkill: (skill) => {
      get().pushHistory();
      set((state) => {
        state.activeSkill = JSON.parse(JSON.stringify(skill)) as SkillDocument;
        const firstTrack = state.activeSkill.tracks.find((t) => t.clips.length > 0);
        const firstClip = firstTrack?.clips[0];
        state.selection = firstTrack && firstClip
          ? { kind: "clip", trackId: firstTrack.id, clipId: firstClip.id }
          : null;
        state.currentTick = 0;
        state.isPlaying = true;
        state.isDirty = true;
        state.statusMessage = `Đã nạp mẫu Boss: "${skill.name}"`;
      });
    },

    duplicateClip: (trackId, clipId) => {
      get().pushHistory();
      set((state) => {
        const track = state.activeSkill.tracks.find((t) => t.id === trackId);
        const orig = track?.clips.find((c) => c.id === clipId);
        if (!track || !orig) return;

        const copy = JSON.parse(JSON.stringify(orig)) as TrackClip;
        copy.id = `clip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        copy.name = `${orig.name} (Bản sao)`;
        copy.startTick = Math.min(
          Math.max(0, state.activeSkill.durationTicks - copy.durationTicks),
          orig.startTick + Math.min(orig.durationTicks, 6)
        );
        track.clips.push(copy);
        state.selection = { kind: "clip", trackId, clipId: copy.id };
        state.isDirty = true;
        state.statusMessage = `Đã nhân bản "${orig.name}"`;
      });
    },

    duplicateSelectedClip: () => {
      const sel = get().selection;
      if (sel?.kind === "clip") {
        get().duplicateClip(sel.trackId, sel.clipId);
      }
    },

    deleteClip: (trackId, clipId) => {
      get().pushHistory();
      set((state) => {
        const trkIdx = state.activeSkill.tracks.findIndex((t) => t.id === trackId);
        if (trkIdx === -1) return;
        const track = state.activeSkill.tracks[trkIdx];
        track.clips = track.clips.filter((c) => c.id !== clipId);
        if (track.clips.length === 0) {
          state.activeSkill.tracks.splice(trkIdx, 1);
        }
        if (state.selection?.kind === "clip" && state.selection.clipId === clipId) {
          state.selection = null;
        }
        state.isDirty = true;
        state.statusMessage = "Đã xóa clip hiệu ứng";
      });
    },

    deleteSelectedClip: () => {
      const sel = get().selection;
      if (sel?.kind === "clip") {
        get().deleteClip(sel.trackId, sel.clipId);
      }
    },

    updateClip: (trackId, clipId, updater, recordHistory = false) => {
      if (recordHistory) get().pushHistory();
      set((state) => {
        const track = state.activeSkill.tracks.find((t) => t.id === trackId);
        const clip = track?.clips.find((c) => c.id === clipId);
        if (clip) {
          updater(clip);
          const endTick = clip.startTick + clip.durationTicks;
          if (endTick > state.activeSkill.durationTicks) {
            state.activeSkill.durationTicks = Math.ceil(endTick / 10) * 10;
          }
          state.isDirty = true;
        }
      });
    },

    setClipWorldOrigin: (trackId, clipId, worldPos) =>
      set((state) => {
        const track = state.activeSkill.tracks.find((t) => t.id === trackId);
        const clip = track?.clips.find((c) => c.id === clipId);
        if (!clip) return;

        const r = (v: number) => Math.round(v * 100) / 100;
        const t = clip.targeter;
        if (t.kind === "target") {
          const d = state.manifest.dummy.position;
          t.offset = [r(worldPos[0] - d[0]), r(worldPos[1] - d[1]), r(worldPos[2] - d[2])];
        } else if (t.kind === "forward") {
          t.offset = [r(worldPos[0]), r(worldPos[1]), 0];
          t.forwardOffset = r(worldPos[2]);
        } else {
          t.offset = [r(worldPos[0]), r(worldPos[1]), r(worldPos[2])];
        }
        state.isDirty = true;
      }),

    setClipRotationDeg: (trackId, clipId, rotDeg) =>
      set((state) => {
        const track = state.activeSkill.tracks.find((t) => t.id === trackId);
        const clip = track?.clips.find((c) => c.id === clipId);
        if (!clip) return;
        const r = (v: number) => Math.round(v * 10) / 10;
        clip.rotationDeg = [r(rotDeg[0]), r(rotDeg[1]), r(rotDeg[2])];
        state.isDirty = true;
      }),

    updateDummy: (updater, recordHistory = false) => {
      if (recordHistory) get().pushHistory();
      set((state) => {
        updater(state.manifest.dummy);
        state.isDirty = true;
      });
    },

    setExportConfig: (target, preset) =>
      set((state) => {
        state.manifest.exportTarget = target;
        state.manifest.animationPreset = preset;
        state.isDirty = true;
      }),

    importSkillFromYaml: (rawYaml) => {
      const report = importMythicYamlToSkill(rawYaml);
      if (report.skill.tracks.length > 0) {
        get().pushHistory();
        set((state) => {
          state.activeSkill = report.skill;
          const firstTrack = report.skill.tracks[0];
          const firstClip = firstTrack?.clips[0];
          state.selection = firstClip
            ? { kind: "clip", trackId: firstTrack.id, clipId: firstClip.id }
            : null;
          state.currentTick = firstClip?.startTick ?? 0;
          state.isPlaying = false;
          state.isDirty = true;
          state.statusMessage = `Đã nạp YAML "${report.skill.name}": ${report.importedCount} hiệu ứng${
            report.markerCount > 0 ? `, ${report.markerCount} mốc addon` : ""
          }`;
        });
      }
      return report;
    },

    setDummyHitTelemetry: (isHit, damage) =>
      set((state) => {
        if (state.dummyIsHit !== isHit || state.activeDamageThisTick !== damage) {
          state.dummyIsHit = isHit;
          state.activeDamageThisTick = damage;
        }
      }),
    setPerfTelemetry: (fps, particleCount) =>
      set((state) => {
        state.viewportFps = fps;
        state.activeParticleCount = particleCount;
      }),
    requestCameraPreset: (preset) =>
      set((state) => {
        state.cameraRequest = { preset, seq: state.cameraRequest.seq + 1 };
      }),
    setExportModalOpen: (open) =>
      set((state) => {
        state.exportModalOpen = open;
      }),
    setSettingsModalOpen: (open) =>
      set((state) => {
        state.settingsModalOpen = open;
      }),
  }))
);
