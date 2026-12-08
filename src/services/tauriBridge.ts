import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { generateSkillCodeSync } from "@/services/mythicYaml";
import type {
  AnimationPreset,
  DiscoveredPackAsset,
  DummyConfig,
  ExportResult,
  ExportTarget,
  LoadedWorkspace,
  ProjectManifest,
  SkillDocument,
} from "@/types/ir";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function createFallbackDemoWorkspace(): LoadedWorkspace {
  return {
    projectDir: null,
    manifest: {
      schemaVersion: 2,
      name: "Dự án Kỹ năng Boss mới",
      description: "PufferFish SkillSim 3D Studio",
      activeSkillId: "boss_slash_demo",
      modelPath: null,
      animationPreset: "model-engine4",
      exportTarget: "mythic-mobs5",
      dummy: {
        enabled: true,
        position: [0, 0, 4],
        yawDeg: 180,
        hitboxWidth: 0.6,
        hitboxHeight: 1.8,
        maxHealth: 20,
        patrolSpeed: 0,
        patrolRadius: 2.5,
      },
      skillFiles: ["skills/boss_slash_demo.json"],
    },
    activeSkill: {
      id: "boss_slash_demo",
      name: "Nhát Chém Ngọc Lục Bảo (Mẫu)",
      durationTicks: 60,
      loopPlayback: true,
      tracks: [
        {
          id: "trk_anim",
          name: "Hoạt ảnh Boss",
          kind: "model-animation",
          muted: false,
          locked: false,
          visible: true,
          clips: [
            {
              id: "clip_anim_1",
              name: "attack_slash",
              startTick: 0,
              durationTicks: 30,
              rotationDeg: [0, 0, 0],
              targeter: {
                kind: "self-origin",
                offset: [0, 0, 0],
                forwardOffset: 0,
                radius: 0,
                points: 0,
              },
              payload: {
                type: "model-animation",
                stateName: "attack_slash",
                speed: 1.0,
                lerpIn: 0.1,
                lerpOut: 0.2,
              },
            },
          ],
        },
        {
          id: "trk_particle",
          name: "Vòng Tụ Lực (Ring)",
          kind: "particle",
          muted: false,
          locked: false,
          visible: true,
          clips: [
            {
              id: "clip_part_1",
              name: "Tụ năng lượng",
              startTick: 4,
              durationTicks: 24,
              rotationDeg: [0, 0, 12],
              targeter: {
                kind: "self-origin",
                offset: [0, 0.35, 0],
                forwardOffset: 0,
                radius: 2.4,
                points: 32,
              },
              payload: {
                type: "particle",
                shape: "ring",
                particleId: "reddust",
                sprite: "spark",
                colorHex: "#10b981",
                size: 1.0,
                count: 32,
                radius: 2.4,
                height: 0.3,
                speed: 0.06,
                lifetimeTicks: 8,
                gravity: 0,
              },
            },
          ],
        },
        {
          id: "trk_hitbox",
          name: "Vùng Chém Hình Nón (Cone)",
          kind: "hitbox",
          muted: false,
          locked: false,
          visible: true,
          clips: [
            {
              id: "clip_hit_1",
              name: "Sát thương chém trước",
              startTick: 16,
              durationTicks: 10,
              rotationDeg: [0, 0, 0],
              targeter: {
                kind: "forward",
                offset: [0, 1.0, 0],
                forwardOffset: 1.0,
                radius: 4.5,
                points: 0,
              },
              payload: {
                type: "hitbox",
                shape: "cone",
                radius: 4.5,
                height: 2.0,
                angleDeg: 75,
                boxSize: [2, 2, 2],
                damage: 14,
                colorHex: "#f59e0b",
              },
            },
          ],
        },
        {
          id: "trk_sound",
          name: "Âm thanh & Mốc thời gian",
          kind: "timing-sound",
          muted: false,
          locked: false,
          visible: true,
          clips: [
            {
              id: "clip_snd_1",
              name: "entity.player.attack.sweep",
              startTick: 16,
              durationTicks: 4,
              rotationDeg: [0, 0, 0],
              targeter: {
                kind: "self-origin",
                offset: [0, 1.0, 0],
                forwardOffset: 0,
                radius: 0,
                points: 0,
              },
              payload: {
                type: "sound",
                soundId: "entity.player.attack.sweep",
                volume: 1.0,
                pitch: 0.85,
              },
            },
          ],
        },
      ],
    },
  };
}

export async function loadInitialWorkspace(): Promise<LoadedWorkspace> {
  if (!isTauriRuntime()) {
    return createFallbackDemoWorkspace();
  }
  return invoke<LoadedWorkspace>("get_demo_workspace");
}

export async function pickAndOpenProjectDir(): Promise<LoadedWorkspace | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({ directory: true, multiple: false });
  if (!selected || Array.isArray(selected)) return null;
  return invoke<LoadedWorkspace>("open_project_dir", { dirPath: selected });
}

export async function openProjectDirByPath(dirPath: string): Promise<LoadedWorkspace | null> {
  if (!isTauriRuntime()) return null;
  return invoke<LoadedWorkspace>("open_project_dir", { dirPath });
}

export async function pickAndSaveProjectDir(
  currentDir: string | null,
  manifest: ProjectManifest,
  activeSkill: SkillDocument
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  let dirPath = currentDir;
  if (!dirPath) {
    const selected = await open({ directory: true, multiple: false });
    if (!selected || Array.isArray(selected)) return null;
    dirPath = selected;
  }
  return invoke<string>("save_project_dir", { dirPath, manifest, activeSkill });
}

export async function pickAndScanPackDir(): Promise<{
  dir: string;
  assets: DiscoveredPackAsset[];
} | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({ directory: true, multiple: false });
  if (!selected || Array.isArray(selected)) return null;
  const assets = await invoke<DiscoveredPackAsset[]>("scan_pack_dir", { dirPath: selected });
  return { dir: selected, assets };
}

export async function readTextFileFromDisk(filePath: string): Promise<string> {
  return invoke<string>("read_text_file", { filePath });
}

export async function exportSkillCode(
  skill: SkillDocument,
  target: ExportTarget,
  preset: AnimationPreset
): Promise<ExportResult> {
  if (!isTauriRuntime()) {
    return generateSkillCodeSync(skill, target, preset);
  }
  return invoke<ExportResult>("export_skill_code", { skill, target, preset });
}

export async function getMcpBridgeStatus(): Promise<{ active: boolean; port: number }> {
  if (!isTauriRuntime()) return { active: false, port: 47291 };
  return invoke<{ active: boolean; port: number }>("get_mcp_bridge_status");
}

export async function syncLiveStateToBridge(snapshot: {
  projectDir: string | null;
  manifest: ProjectManifest;
  activeSkill: SkillDocument;
  modelName: string | null;
  boneNames: string[];
  animationNames: string[];
  currentTick: number;
}): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("sync_live_state", { snapshot });
}

export async function subscribeMcpEvents(handlers: {
  onPatch: (payload: { activeSkill: SkillDocument; dummy?: DummyConfig | null }) => void;
  onSeek: (payload: { tick: number; playing?: boolean | null }) => void;
}): Promise<UnlistenFn[]> {
  if (!isTauriRuntime()) return [];
  const u1 = await listen<{ activeSkill: SkillDocument; dummy?: DummyConfig | null }>(
    "mcp-state-patch",
    (ev) => handlers.onPatch(ev.payload)
  );
  const u2 = await listen<{ tick: number; playing?: boolean | null }>(
    "mcp-seek",
    (ev) => handlers.onSeek(ev.payload)
  );
  return [u1, u2];
}
