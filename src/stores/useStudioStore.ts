import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type {
  AccentPreset,
  AnimationPreset,
  DiscoveredPackAsset,
  DummyConfig,
  DummyEntity,
  ExportTarget,
  LoadedWorkspace,
  PfsimCaptureTrace,
  ProjectManifest,
  RecentProjectEntry,
  SkillDocument,
  TrackClip,
} from "@/types/ir";
import { createFallbackDemoWorkspace } from "@/services/tauriBridge";
import { buildPresetClip, type EffectPresetId } from "@/services/effectPresets";
import {
  importMythicYamlToSkill,
  parseMultiSkillYaml,
  type YamlImportReport,
} from "@/services/mythicYaml";
import { parseModelFileText, type ParsedModelAsset } from "@/engine/bbmodelParser";

export type ThemeMode = "dark" | "light";
export type Language = "vi" | "en";
export type LeftTab = "scene" | "pack" | "templates";
export type RightTab = "inspector" | "yaml";
export type GizmoMode = "translate" | "rotate";
export type SnapIncrement = 0 | 0.25 | 0.5;
export type SelectionTarget =
  | { kind: "clip"; trackId: string; clipId: string }
  | { kind: "dummy"; dummyId: string }
  | { kind: "boss" }
  | null;

export type CameraPreset = "orbit" | "front" | "top" | "side";

interface HistorySnapshot {
  skills: SkillDocument[];
  activeSkillId: string;
  dummies: DummyEntity[];
}

const MAX_HISTORY = 50;
const RECENT_STORAGE_KEY = "pfsim_recent_projects_v1";

function loadRecentFromStorage(): RecentProjectEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function saveRecentToStorage(list: RecentProjectEntry[]) {
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    // ignore storage errors
  }
}

function makeDefaultDummy(cfg?: DummyConfig, idx = 1): DummyEntity {
  return {
    id: cfg?.id || `dummy_${idx}`,
    name: cfg?.name || `Dummy #${idx}`,
    enabled: cfg?.enabled ?? true,
    position: cfg?.position ? [...cfg.position] : [0, 0, 4],
    yawDeg: cfg?.yawDeg ?? 180,
    hitboxWidth: cfg?.hitboxWidth ?? 0.6,
    hitboxHeight: cfg?.hitboxHeight ?? 1.8,
    maxHealth: cfg?.maxHealth ?? 20,
    patrolSpeed: cfg?.patrolSpeed ?? 0,
    patrolRadius: cfg?.patrolRadius ?? 2.5,
  };
}

function cloneSnapshot(
  skills: SkillDocument[],
  activeSkillId: string,
  dummies: DummyEntity[]
): HistorySnapshot {
  return {
    skills: JSON.parse(JSON.stringify(skills)) as SkillDocument[],
    activeSkillId,
    dummies: JSON.parse(JSON.stringify(dummies)) as DummyEntity[],
  };
}

function syncActiveIntoSkills(state: {
  skills: SkillDocument[];
  activeSkill: SkillDocument;
}) {
  const idx = state.skills.findIndex((s) => s.id === state.activeSkill.id);
  if (idx >= 0) {
    state.skills[idx] = state.activeSkill;
  } else {
    state.skills.push(state.activeSkill);
  }
}

interface StudioState {
  theme: ThemeMode;
  accentPreset: AccentPreset;
  language: Language;
  projectDir: string | null;
  recentProjects: RecentProjectEntry[];
  isDirty: boolean;
  statusMessage: string | null;

  manifest: ProjectManifest;
  skills: SkillDocument[];
  activeSkill: SkillDocument;
  dummies: DummyEntity[];

  // Model .bbmodel / Vanilla JSON đã nạp
  loadedModel: ParsedModelAsset | null;
  modelVersion: number;
  previewAnimName: string | null;

  // Chế độ v2 Live Capture Replay (.pfsim)
  captureTrace: PfsimCaptureTrace | null;

  // Pack Explorer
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
  dummyHitsById: Record<string, number>;
  viewportFps: number;
  activeParticleCount: number;

  // MCP Bridge Status
  mcpBridgePort: number;
  mcpBridgeActive: boolean;

  historyPast: HistorySnapshot[];
  historyFuture: HistorySnapshot[];

  cameraRequest: { preset: CameraPreset; seq: number };
  exportModalOpen: boolean;
  settingsModalOpen: boolean;

  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setAccentPreset: (accent: AccentPreset) => void;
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
  recordRecentProject: (name: string, path: string) => void;

  hydrateWorkspace: (ws: LoadedWorkspace) => void;
  applyExternalMcpPatch: (skill: SkillDocument, dummy?: DummyConfig) => void;
  markSaved: (dirPath: string) => void;

  // Multi-Skill Management
  selectSkill: (skillId: string) => void;
  createNewSkill: () => void;
  deleteSkill: (skillId: string) => void;
  importMultiSkillFromYaml: (rawYaml: string) => number;

  // Multi-Dummy Management
  addDummy: () => void;
  removeDummy: (dummyId: string) => void;
  updateDummyById: (
    dummyId: string,
    updater: (dummy: DummyEntity) => void,
    recordHistory?: boolean
  ) => void;

  // Model & .pfsim Replay
  loadModelFromText: (fileName: string, rawText: string) => ParsedModelAsset;
  clearLoadedModel: () => void;
  setPreviewAnimName: (name: string | null) => void;
  bindBoneToSelectedClip: (boneName: string) => void;
  loadCaptureTraceFromText: (fileName: string, rawText: string) => PfsimCaptureTrace;
  clearCaptureTrace: () => void;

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
  updateDummy: (updater: (dummy: DummyEntity) => void, recordHistory?: boolean) => void;
  setExportConfig: (target: ExportTarget, preset: AnimationPreset) => void;
  importSkillFromYaml: (rawYaml: string) => YamlImportReport;

  setDummyHitTelemetry: (
    isHit: boolean,
    damage: number,
    hitsById?: Record<string, number>
  ) => void;
  setPerfTelemetry: (fps: number, particleCount: number) => void;
  requestCameraPreset: (preset: CameraPreset) => void;
  setExportModalOpen: (open: boolean) => void;
  setSettingsModalOpen: (open: boolean) => void;
}

const initial = createFallbackDemoWorkspace();
const initialDummy = makeDefaultDummy(initial.manifest.dummy, 1);

export const useStudioStore = create<StudioState>()(
  immer((set, get) => ({
    theme: "dark",
    accentPreset: "purple",
    language: "vi",
    projectDir: initial.projectDir,
    recentProjects: loadRecentFromStorage(),
    isDirty: false,
    statusMessage: null,

    manifest: initial.manifest,
    skills: [initial.activeSkill],
    activeSkill: initial.activeSkill,
    dummies: [initialDummy],

    loadedModel: null,
    modelVersion: 0,
    previewAnimName: null,

    captureTrace: null,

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
    dummyHitsById: {},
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
    setAccentPreset: (accent) =>
      set((state) => {
        state.accentPreset = accent;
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
        syncActiveIntoSkills(state);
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
    recordRecentProject: (name, path) =>
      set((state) => {
        const filtered = state.recentProjects.filter((r) => r.path !== path);
        filtered.unshift({ name, path, openedAt: Date.now() });
        state.recentProjects = filtered.slice(0, 8);
        saveRecentToStorage(state.recentProjects);
      }),

    hydrateWorkspace: (ws) =>
      set((state) => {
        state.projectDir = ws.projectDir;
        state.manifest = ws.manifest;
        state.activeSkill = ws.activeSkill;
        state.skills =
          ws.skills && ws.skills.length > 0 ? ws.skills : [ws.activeSkill];
        state.dummies =
          ws.manifest.dummies && ws.manifest.dummies.length > 0
            ? ws.manifest.dummies.map((d, i) => makeDefaultDummy(d, i + 1))
            : [makeDefaultDummy(ws.manifest.dummy, 1)];
        state.currentTick =
          ws.projectDir === null && ws.activeSkill.id === "boss_slash_demo" ? 16 : 0;
        state.isPlaying = false;
        state.isDirty = false;
        state.historyPast = [];
        state.historyFuture = [];
        if (ws.projectDir) {
          const filtered = state.recentProjects.filter((r) => r.path !== ws.projectDir);
          filtered.unshift({
            name: ws.manifest.name,
            path: ws.projectDir,
            openedAt: Date.now(),
          });
          state.recentProjects = filtered.slice(0, 8);
          saveRecentToStorage(state.recentProjects);
        }
      }),

    applyExternalMcpPatch: (skill, dummy) => {
      get().pushHistory();
      set((state) => {
        state.activeSkill = skill;
        syncActiveIntoSkills(state);
        if (dummy) {
          state.manifest.dummy = dummy;
          if (state.dummies[0]) {
            state.dummies[0] = { ...state.dummies[0], ...dummy };
          }
        }
        state.isDirty = true;
        state.statusMessage = "AI (MCP Server) vừa cập nhật kỹ năng trực tiếp!";
      });
    },

    markSaved: (dirPath) =>
      set((state) => {
        state.projectDir = dirPath;
        state.isDirty = false;
        const filtered = state.recentProjects.filter((r) => r.path !== dirPath);
        filtered.unshift({
          name: state.manifest.name,
          path: dirPath,
          openedAt: Date.now(),
        });
        state.recentProjects = filtered.slice(0, 8);
        saveRecentToStorage(state.recentProjects);
      }),

    selectSkill: (skillId) =>
      set((state) => {
        syncActiveIntoSkills(state);
        const found = state.skills.find((s) => s.id === skillId);
        if (!found) return;
        state.activeSkill = found;
        state.manifest.activeSkillId = found.id;
        const firstTrack = found.tracks.find((t) => t.clips.length > 0);
        const firstClip = firstTrack?.clips[0];
        state.selection =
          firstTrack && firstClip
            ? { kind: "clip", trackId: firstTrack.id, clipId: firstClip.id }
            : null;
        state.currentTick = 0;
        state.isPlaying = false;
      }),

    createNewSkill: () => {
      get().pushHistory();
      set((state) => {
        syncActiveIntoSkills(state);
        const idx = state.skills.length + 1;
        const id = `boss_skill_${idx}`;
        const newSkill: SkillDocument = {
          id,
          name: `Chiêu Boss #${idx}`,
          durationTicks: 60,
          loopPlayback: true,
          tracks: [],
        };
        state.skills.push(newSkill);
        state.activeSkill = newSkill;
        state.manifest.activeSkillId = id;
        state.selection = null;
        state.currentTick = 0;
        state.isDirty = true;
        state.statusMessage = `Đã tạo chiêu mới "${newSkill.name}"`;
      });
    },

    deleteSkill: (skillId) => {
      if (get().skills.length <= 1) return;
      get().pushHistory();
      set((state) => {
        state.skills = state.skills.filter((s) => s.id !== skillId);
        if (state.activeSkill.id === skillId) {
          state.activeSkill = state.skills[0];
          state.manifest.activeSkillId = state.activeSkill.id;
          state.selection = null;
        }
        state.isDirty = true;
      });
    },

    importMultiSkillFromYaml: (rawYaml) => {
      const parsed = parseMultiSkillYaml(rawYaml);
      if (parsed.length === 0) return 0;
      get().pushHistory();
      set((state) => {
        state.skills = parsed;
        state.activeSkill = parsed[0];
        state.manifest.activeSkillId = parsed[0].id;
        const firstTrack = parsed[0].tracks[0];
        const firstClip = firstTrack?.clips[0];
        state.selection =
          firstTrack && firstClip
            ? { kind: "clip", trackId: firstTrack.id, clipId: firstClip.id }
            : null;
        state.currentTick = 0;
        state.isDirty = true;
        state.statusMessage = `Đã nạp ${parsed.length} chiêu thức từ tệp YAML!`;
      });
      return parsed.length;
    },

    addDummy: () => {
      get().pushHistory();
      set((state) => {
        const idx = state.dummies.length + 1;
        // Đặt lệch xung quanh Boss để test AoE nhiều mục tiêu ngay
        const angle = (idx - 1) * 1.1;
        const x = Math.round(Math.sin(angle) * 3.5 * 4) / 4;
        const z = Math.round(Math.cos(angle) * 4.0 * 4) / 4;
        const dummy = makeDefaultDummy(
          {
            enabled: true,
            position: [x, 0, z],
            yawDeg: 180,
            hitboxWidth: 0.6,
            hitboxHeight: 1.8,
            maxHealth: 20,
          },
          idx
        );
        state.dummies.push(dummy);
        state.manifest.dummies = state.dummies;
        state.selection = { kind: "dummy", dummyId: dummy.id };
        state.isDirty = true;
        state.statusMessage = `Đã thêm ${dummy.name} tại (${x}, 0, ${z})`;
      });
    },

    removeDummy: (dummyId) => {
      if (get().dummies.length <= 1) return;
      get().pushHistory();
      set((state) => {
        state.dummies = state.dummies.filter((d) => d.id !== dummyId);
        state.manifest.dummies = state.dummies;
        state.manifest.dummy = state.dummies[0];
        if (state.selection?.kind === "dummy" && state.selection.dummyId === dummyId) {
          state.selection = { kind: "dummy", dummyId: state.dummies[0].id };
        }
        state.isDirty = true;
      });
    },

    updateDummyById: (dummyId, updater, recordHistory = false) => {
      if (recordHistory) get().pushHistory();
      set((state) => {
        const target = state.dummies.find((d) => d.id === dummyId) || state.dummies[0];
        if (!target) return;
        updater(target);
        state.manifest.dummies = state.dummies;
        state.manifest.dummy = state.dummies[0];
        state.isDirty = true;
      });
    },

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
          syncActiveIntoSkills(state);
        }
        state.statusMessage = `Đã nạp "${parsed.name}" (${Object.keys(parsed.cubes).length} cubes, ${parsed.boneNames.length} xương, ${parsed.animations.length} anim)`;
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
            syncActiveIntoSkills(state);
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
          syncActiveIntoSkills(state);
          state.isDirty = true;
          state.statusMessage = `Đã gắn "${clip.name}" vào xương @ModelPart{p=${boneName}}`;
        }
      });
    },

    loadCaptureTraceFromText: (fileName, rawText) => {
      const trace = JSON.parse(rawText) as PfsimCaptureTrace;
      if (!Array.isArray(trace.frames)) {
        throw new Error("Tệp .pfsim thiếu danh sách frames[] hợp lệ.");
      }
      set((state) => {
        state.captureTrace = trace;
        const maxTick = trace.frames.reduce((acc, f) => Math.max(acc, f.tick), 60);
        state.activeSkill.durationTicks = Math.max(state.activeSkill.durationTicks, maxTick);
        state.currentTick = 0;
        state.isPlaying = true;
        state.statusMessage = `Chế độ Replay .pfsim: "${trace.skillName || fileName}" (${trace.frames.length} khung tick từ ${trace.source || "Server"})`;
      });
      return trace;
    },

    clearCaptureTrace: () =>
      set((state) => {
        state.captureTrace = null;
        state.statusMessage = "Đã thoát chế độ Replay .pfsim";
      }),

    pushHistory: () =>
      set((state) => {
        syncActiveIntoSkills(state);
        state.historyPast.push(
          cloneSnapshot(state.skills, state.activeSkill.id, state.dummies)
        );
        if (state.historyPast.length > MAX_HISTORY) {
          state.historyPast.shift();
        }
        state.historyFuture = [];
      }),

    undo: () =>
      set((state) => {
        const prev = state.historyPast.pop();
        if (!prev) return;
        syncActiveIntoSkills(state);
        state.historyFuture.push(
          cloneSnapshot(state.skills, state.activeSkill.id, state.dummies)
        );
        state.skills = prev.skills;
        state.activeSkill =
          prev.skills.find((s) => s.id === prev.activeSkillId) || prev.skills[0];
        state.dummies = prev.dummies;
        state.manifest.dummy = prev.dummies[0];
        state.manifest.dummies = prev.dummies;
        state.isDirty = true;
        state.statusMessage = "Đã hoàn tác (Undo)";
      }),

    redo: () =>
      set((state) => {
        const next = state.historyFuture.pop();
        if (!next) return;
        syncActiveIntoSkills(state);
        state.historyPast.push(
          cloneSnapshot(state.skills, state.activeSkill.id, state.dummies)
        );
        state.skills = next.skills;
        state.activeSkill =
          next.skills.find((s) => s.id === next.activeSkillId) || next.skills[0];
        state.dummies = next.dummies;
        state.manifest.dummy = next.dummies[0];
        state.manifest.dummies = next.dummies;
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
        if (next < 0) state.currentTick = state.activeSkill.loopPlayback ? max : 0;
        else if (next > max) state.currentTick = state.activeSkill.loopPlayback ? 0 : max;
        else state.currentTick = next;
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
        syncActiveIntoSkills(state);
      }),

    setSelection: (sel) =>
      set((state) => {
        state.selection = sel;
      }),
    toggleTrackVisibility: (trackId) =>
      set((state) => {
        const track = state.activeSkill.tracks.find((t) => t.id === trackId);
        if (track) track.visible = !track.visible;
        syncActiveIntoSkills(state);
      }),
    toggleTrackMute: (trackId) =>
      set((state) => {
        const track = state.activeSkill.tracks.find((t) => t.id === trackId);
        if (track) track.muted = !track.muted;
        syncActiveIntoSkills(state);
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
        syncActiveIntoSkills(state);
        state.selection = { kind: "clip", trackId, clipId: clip.id };
        state.isDirty = true;
        state.statusMessage = `Đã thêm "${clip.name}" tại tick ${startTick}`;
      });
    },

    loadTemplateSkill: (skill) => {
      get().pushHistory();
      set((state) => {
        const cloned = JSON.parse(JSON.stringify(skill)) as SkillDocument;
        state.activeSkill = cloned;
        syncActiveIntoSkills(state);
        const firstTrack = cloned.tracks.find((t) => t.clips.length > 0);
        const firstClip = firstTrack?.clips[0];
        state.selection =
          firstTrack && firstClip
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
        syncActiveIntoSkills(state);
        state.selection = { kind: "clip", trackId, clipId: copy.id };
        state.isDirty = true;
      });
    },

    duplicateSelectedClip: () => {
      const sel = get().selection;
      if (sel?.kind === "clip") get().duplicateClip(sel.trackId, sel.clipId);
    },

    deleteClip: (trackId, clipId) => {
      get().pushHistory();
      set((state) => {
        const trkIdx = state.activeSkill.tracks.findIndex((t) => t.id === trackId);
        if (trkIdx === -1) return;
        const track = state.activeSkill.tracks[trkIdx];
        track.clips = track.clips.filter((c) => c.id !== clipId);
        if (track.clips.length === 0) state.activeSkill.tracks.splice(trkIdx, 1);
        if (state.selection?.kind === "clip" && state.selection.clipId === clipId) {
          state.selection = null;
        }
        syncActiveIntoSkills(state);
        state.isDirty = true;
      });
    },

    deleteSelectedClip: () => {
      const sel = get().selection;
      if (sel?.kind === "clip") get().deleteClip(sel.trackId, sel.clipId);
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
          syncActiveIntoSkills(state);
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
          const d = state.dummies[0]?.position ?? [0, 0, 4];
          t.offset = [r(worldPos[0] - d[0]), r(worldPos[1] - d[1]), r(worldPos[2] - d[2])];
        } else if (t.kind === "forward") {
          t.offset = [r(worldPos[0]), r(worldPos[1]), 0];
          t.forwardOffset = r(worldPos[2]);
        } else {
          t.offset = [r(worldPos[0]), r(worldPos[1]), r(worldPos[2])];
        }
        syncActiveIntoSkills(state);
        state.isDirty = true;
      }),

    setClipRotationDeg: (trackId, clipId, rotDeg) =>
      set((state) => {
        const track = state.activeSkill.tracks.find((t) => t.id === trackId);
        const clip = track?.clips.find((c) => c.id === clipId);
        if (!clip) return;
        const r = (v: number) => Math.round(v * 10) / 10;
        clip.rotationDeg = [r(rotDeg[0]), r(rotDeg[1]), r(rotDeg[2])];
        syncActiveIntoSkills(state);
        state.isDirty = true;
      }),

    updateDummy: (updater, recordHistory = false) => {
      const firstId = get().dummies[0]?.id ?? "dummy_1";
      get().updateDummyById(firstId, updater, recordHistory);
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
          syncActiveIntoSkills(state);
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

    setDummyHitTelemetry: (isHit, damage, hitsById = {}) =>
      set((state) => {
        const prevKey = JSON.stringify(state.dummyHitsById);
        const nextKey = JSON.stringify(hitsById);
        if (
          state.dummyIsHit !== isHit ||
          state.activeDamageThisTick !== damage ||
          prevKey !== nextKey
        ) {
          state.dummyIsHit = isHit;
          state.activeDamageThisTick = damage;
          state.dummyHitsById = hitsById;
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
