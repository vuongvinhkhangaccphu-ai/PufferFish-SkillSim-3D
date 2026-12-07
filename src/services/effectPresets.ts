import type { TrackClip, TrackKind } from "@/types/ir";

export type EffectPresetId =
  | "cone-slash"
  | "aoe-ring"
  | "beam-line"
  | "helix"
  | "projectile"
  | "hitbox-sphere"
  | "boss-anim";

export interface EffectPresetMeta {
  id: EffectPresetId;
  labelVi: string;
  labelEn: string;
  descVi: string;
  descEn: string;
  trackKind: TrackKind;
  accentClass: string;
}

export const EFFECT_PRESETS: EffectPresetMeta[] = [
  {
    id: "cone-slash",
    labelVi: "Chém quạt (Cone Slash)",
    labelEn: "Cone Slash",
    descVi: "Vùng chém hình nón phía trước gây sát thương",
    descEn: "Forward sweeping cone AoE hitbox",
    trackKind: "hitbox",
    accentClass: "text-amber-400",
  },
  {
    id: "aoe-ring",
    labelVi: "Vòng nổ AoE (Ring)",
    labelEn: "AoE Ring Burst",
    descVi: "Vòng tròn hạt tụ lực / bung nổ xung quanh Boss",
    descEn: "Expanding particle ring around caster",
    trackKind: "particle",
    accentClass: "text-emerald-400",
  },
  {
    id: "beam-line",
    labelVi: "Tia thẳng (Beam / Line)",
    labelEn: "Beam / Line",
    descVi: "Tia năng lượng bắn thẳng tới phía trước",
    descEn: "Straight forward particle beam",
    trackKind: "particle",
    accentClass: "text-sky-400",
  },
  {
    id: "helix",
    labelVi: "Xoắn ốc (Helix)",
    labelEn: "Helix Spiral",
    descVi: "Cột hạt xoắn ốc dâng cao quanh mục tiêu",
    descEn: "Rising helical particle column",
    trackKind: "particle",
    accentClass: "text-purple-400",
  },
  {
    id: "projectile",
    labelVi: "Đạn bay (Projectile)",
    labelEn: "Projectile",
    descVi: "Quả cầu đạn bay có trọng lực, vệt hạt & va chạm",
    descEn: "Physics projectile with gravity, trail & hit test",
    trackKind: "projectile",
    accentClass: "text-rose-400",
  },
  {
    id: "hitbox-sphere",
    labelVi: "Hitbox sát thương (Sphere)",
    labelEn: "Damage Hitbox (Sphere)",
    descVi: "Vùng sát thương hình cầu kiểm thử chạm Dummy",
    descEn: "Spherical AoE damage region",
    trackKind: "hitbox",
    accentClass: "text-orange-400",
  },
  {
    id: "boss-anim",
    labelVi: "Hoạt ảnh Boss (Animation)",
    labelEn: "Boss Animation",
    descVi: "Phát animation từ file .bbmodel đồng bộ Timeline",
    descEn: "Play .bbmodel animation clip on timeline",
    trackKind: "model-animation",
    accentClass: "text-cyan-400",
  },
];

export function buildPresetClip(
  presetId: EffectPresetId,
  startTick: number,
  defaultAnimName = "attack_slash"
): { trackKind: TrackKind; trackName: string; clip: TrackClip } {
  const uid = `clip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  switch (presetId) {
    case "cone-slash":
      return {
        trackKind: "hitbox",
        trackName: "Chém quạt (Cone)",
        clip: {
          id: uid,
          name: "Chém quạt 75°",
          startTick,
          durationTicks: 10,
          targeter: {
            kind: "forward",
            offset: [0, 1.0, 0],
            forwardOffset: 0.8,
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
      };
    case "aoe-ring":
      return {
        trackKind: "particle",
        trackName: "Vòng nổ AoE (Ring)",
        clip: {
          id: uid,
          name: "Vòng nổ Ngọc Lục Bảo",
          startTick,
          durationTicks: 20,
          targeter: {
            kind: "self-origin",
            offset: [0, 0.3, 0],
            forwardOffset: 0,
            radius: 3.2,
            points: 36,
          },
          payload: {
            type: "particle",
            shape: "ring",
            particleId: "reddust",
            colorHex: "#10b981",
            size: 1.1,
            count: 36,
            radius: 3.2,
            height: 0.35,
            speed: 0.05,
          },
        },
      };
    case "beam-line":
      return {
        trackKind: "particle",
        trackName: "Tia năng lượng (Beam)",
        clip: {
          id: uid,
          name: "Tia thẳng 6 block",
          startTick,
          durationTicks: 14,
          targeter: {
            kind: "forward",
            offset: [0, 1.25, 0],
            forwardOffset: 0.5,
            radius: 6.0,
            points: 40,
          },
          payload: {
            type: "particle",
            shape: "line",
            particleId: "reddust",
            colorHex: "#38bdf8",
            size: 1.0,
            count: 42,
            radius: 6.0,
            height: 0.1,
            speed: 0.02,
          },
        },
      };
    case "helix":
      return {
        trackKind: "particle",
        trackName: "Cột xoắn ốc (Helix)",
        clip: {
          id: uid,
          name: "Xoắn ốc tụ lực",
          startTick,
          durationTicks: 26,
          targeter: {
            kind: "self-origin",
            offset: [0, 0.1, 0],
            forwardOffset: 0,
            radius: 1.8,
            points: 48,
          },
          payload: {
            type: "particle",
            shape: "helix",
            particleId: "reddust",
            colorHex: "#a855f7",
            size: 1.0,
            count: 48,
            radius: 1.8,
            height: 3.2,
            speed: 0.06,
          },
        },
      };
    case "projectile":
      return {
        trackKind: "projectile",
        trackName: "Đạn bay (Projectile)",
        clip: {
          id: uid,
          name: "Cầu năng lượng",
          startTick,
          durationTicks: 24,
          targeter: {
            kind: "forward",
            offset: [0, 1.35, 0],
            forwardOffset: 0.6,
            radius: 0.6,
            points: 0,
          },
          payload: {
            type: "projectile",
            velocity: 9.0,
            gravity: 0.15,
            hitRadius: 0.6,
            trailColorHex: "#f43f5e",
            damage: 12,
          },
        },
      };
    case "hitbox-sphere":
      return {
        trackKind: "hitbox",
        trackName: "Hitbox sát thương",
        clip: {
          id: uid,
          name: "Vụ nổ hình cầu",
          startTick,
          durationTicks: 10,
          targeter: {
            kind: "forward",
            offset: [0, 1.0, 0],
            forwardOffset: 3.0,
            radius: 2.2,
            points: 0,
          },
          payload: {
            type: "hitbox",
            shape: "sphere",
            radius: 2.2,
            height: 2.0,
            angleDeg: 60,
            boxSize: [2, 2, 2],
            damage: 16,
            colorHex: "#fb923c",
          },
        },
      };
    case "boss-anim":
      return {
        trackKind: "model-animation",
        trackName: "Hoạt ảnh Boss",
        clip: {
          id: uid,
          name: defaultAnimName,
          startTick,
          durationTicks: 24,
          targeter: {
            kind: "self-origin",
            offset: [0, 0, 0],
            forwardOffset: 0,
            radius: 0,
            points: 0,
          },
          payload: {
            type: "model-animation",
            stateName: defaultAnimName,
            speed: 1.0,
            lerpIn: 0.1,
            lerpOut: 0.2,
          },
        },
      };
  }
}
