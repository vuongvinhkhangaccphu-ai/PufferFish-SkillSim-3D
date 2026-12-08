export const MINECRAFT_TPS = 20;
export const TICK_DURATION_MS = 50;

export type ExportTarget = "mythic-mobs5" | "mythic-mobs4" | "vanilla-datapack";

export type AnimationPreset =
  | "model-engine4"
  | "model-engine3"
  | "better-model"
  | "items-adder"
  | "nexo";

export type AccentPreset = "purple" | "emerald" | "sky";

export interface DummyConfig {
  id?: string;
  name?: string;
  enabled: boolean;
  position: [number, number, number];
  yawDeg: number;
  hitboxWidth: number;
  hitboxHeight: number;
  maxHealth: number;
  patrolSpeed?: number;
  patrolRadius?: number;
}

export interface DummyEntity extends DummyConfig {
  id: string;
  name: string;
}

export interface RecentProjectEntry {
  name: string;
  path: string;
  openedAt: number;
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
  dummies?: DummyEntity[];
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
  rotationDeg?: [number, number, number];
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
  skills?: SkillDocument[];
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

/** Định dạng Live Capture `.pfsim` (v2 Replay Mode từ plugin Paper/Spigot). */
export interface PfsimCaptureTrace {
  formatVersion: number;
  tps: number;
  source: string;
  skillName: string;
  frames: PfsimTickFrame[];
}

export interface PfsimTickFrame {
  tick: number;
  particles?: {
    particleId: string;
    position: [number, number, number];
    velocity?: [number, number, number];
    colorHex?: string;
    size?: number;
  }[];
  hitboxes?: {
    shape: HitboxShape;
    origin: [number, number, number];
    radius: number;
    hitDummy: boolean;
    damage: number;
  }[];
  sounds?: string[];
  markers?: string[];
}
