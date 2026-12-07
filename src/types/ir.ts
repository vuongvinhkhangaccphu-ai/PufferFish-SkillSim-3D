export const MINECRAFT_TPS = 20;
export const TICK_DURATION_MS = 50;

export type ExportTarget = "mythic-mobs5" | "mythic-mobs4" | "vanilla-datapack";

export type AnimationPreset =
  | "model-engine4"
  | "model-engine3"
  | "better-model"
  | "items-adder"
  | "nexo";

export interface DummyConfig {
  enabled: boolean;
  position: [number, number, number];
  yawDeg: number;
  hitboxWidth: number;
  hitboxHeight: number;
  maxHealth: number;
  /** Tốc độ tuần tra ngang (rad/s) để test đạn & vùng AoE với mục tiêu di chuyển. */
  patrolSpeed?: number;
  patrolRadius?: number;
}

export interface ProjectManifest {
  schemaVersion: number;
  name: string;
  description: string;
  activeSkillId: string | null;
  modelPath: string | null;
  animationPreset: AnimationPreset;
  exportTarget: ExportTarget;
  dummy: DummyConfig;
  skillFiles: string[];
}

export type TrackKind =
  | "model-animation"
  | "particle"
  | "projectile"
  | "hitbox"
  | "timing-sound"
  | "custom-marker";

export type TargeterKind =
  | "self-origin"
  | "forward"
  | "origin"
  | "target"
  | "ring"
  | "players-in-radius"
  | "model-part";

export interface TargeterSpec {
  kind: TargeterKind;
  boneName?: string | null;
  offset: [number, number, number];
  forwardOffset: number;
  radius: number;
  points: number;
}

export type ParticleShape =
  | "point"
  | "line"
  | "ring"
  | "sphere"
  | "spiral"
  | "helix"
  | "bezier"
  | "orbital";

export type ParticleSprite =
  | "dust"
  | "flame"
  | "soul-flame"
  | "sweep"
  | "crit"
  | "spark";

export type HitboxShape = "sphere" | "cylinder" | "cone" | "box";

export type ClipPayload =
  | {
      type: "model-animation";
      stateName: string;
      speed: number;
      lerpIn: number;
      lerpOut: number;
    }
  | {
      type: "particle";
      shape: ParticleShape;
      particleId: string;
      sprite?: ParticleSprite;
      colorHex: string;
      size: number;
      count: number;
      radius: number;
      height: number;
      speed: number;
      lifetimeTicks?: number;
      gravity?: number;
    }
  | {
      type: "projectile";
      velocity: number;
      gravity: number;
      hitRadius: number;
      trailColorHex: string;
      damage: number;
      onHitRadius?: number;
    }
  | {
      type: "hitbox";
      shape: HitboxShape;
      radius: number;
      height: number;
      angleDeg: number;
      boxSize: [number, number, number];
      damage: number;
      colorHex: string;
    }
  | {
      type: "sound";
      soundId: string;
      volume: number;
      pitch: number;
    }
  | {
      type: "sub-skill";
      skillRef: string;
      repeatCount: number;
      repeatIntervalTicks: number;
    }
  | {
      type: "custom-marker";
      rawLine: string;
      mechanicName: string;
      params: Record<string, string>;
    };

export interface TrackClip {
  id: string;
  name: string;
  startTick: number;
  durationTicks: number;
  /** Góc xoay 3 trục [Pitch X, Yaw Y, Roll Z] theo độ (chém chéo, vòng nghiêng, hướng đạn). */
  rotationDeg?: [number, number, number];
  /** Lặp hiệu ứng định kỳ (`repeat` / `repeatInterval` MythicMobs). */
  repeatCount?: number;
  repeatIntervalTicks?: number;
  targeter: TargeterSpec;
  payload: ClipPayload;
}

export interface SkillTrack {
  id: string;
  name: string;
  kind: TrackKind;
  muted: boolean;
  locked: boolean;
  visible: boolean;
  clips: TrackClip[];
}

export interface SkillDocument {
  id: string;
  name: string;
  durationTicks: number;
  loopPlayback: boolean;
  tracks: SkillTrack[];
}

export interface LoadedWorkspace {
  projectDir: string | null;
  manifest: ProjectManifest;
  activeSkill: SkillDocument;
}

export interface ExportResult {
  target: ExportTarget;
  preset: AnimationPreset;
  filename: string;
  content: string;
  warnings: string[];
}

export interface DiscoveredPackAsset {
  name: string;
  ecosystem: string;
  sourceKind: "blockbench" | "vanilla-json" | "mythic-yaml";
  path: string;
  animationNames: string[];
}
