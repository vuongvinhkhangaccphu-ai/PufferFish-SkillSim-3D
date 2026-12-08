import type {
  AnimationPreset,
  ExportResult,
  ExportTarget,
  HitboxShape,
  ParticleShape,
  ParticleSprite,
  SkillDocument,
  SkillTrack,
  TargeterSpec,
  TrackClip,
  TrackKind,
} from "@/types/ir";

function fmtNum(n: number): string {
  return Number.isInteger(n) ? String(n) : Number(n.toFixed(2)).toString();
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "_");
  return cleaned || "SkillDemo";
}

function resolveParticleId(sprite: ParticleSprite | undefined, fallbackId: string): string {
  if (fallbackId && fallbackId !== "reddust") return fallbackId;
  switch (sprite) {
    case "flame":
      return "flame";
    case "soul-flame":
      return "soul_fire_flame";
    case "sweep":
      return "sweep_attack";
    case "crit":
      return "crit";
    case "spark":
      return "end_rod";
    default:
      return "reddust";
  }
}

function formatAnimCommand(
  preset: AnimationPreset,
  stateName: string,
  speed: number,
  lerpIn: number,
  lerpOut: number
): string {
  switch (preset) {
    case "model-engine4":
      return `state{s=${stateName};sp=${fmtNum(speed)};li=${fmtNum(lerpIn)};lo=${fmtNum(lerpOut)}} @Self`;
    case "model-engine3":
      return `state{s=${stateName};speed=${fmtNum(speed)};lerpin=${fmtNum(lerpIn)};lerpout=${fmtNum(lerpOut)}} @Self`;
    case "better-model":
      return `bmstate{s=${stateName};speed=${fmtNum(speed)}} @Self`;
    case "items-adder":
      return `iaplayanim{a=${stateName}} @Self`;
    case "nexo":
      return `nexoanim{a=${stateName};speed=${fmtNum(speed)}} @Self`;
  }
}

function formatTargeter(t: TargeterSpec): string {
  const [ox, oy, oz] = t.offset;
  const hasOffset = Math.abs(ox) > 0.01 || Math.abs(oy) > 0.01 || Math.abs(oz) > 0.01;
  switch (t.kind) {
    case "self-origin":
      if (hasOffset) {
        return `@SelfLocation{yOffset=${fmtNum(oy)}${Math.abs(ox) > 0.01 ? `;sideOffset=${fmtNum(ox)}` : ""}${Math.abs(oz) > 0.01 ? `;forwardOffset=${fmtNum(oz)}` : ""}}`;
      }
      return "@Self";
    case "forward":
      return `@Forward{f=${fmtNum(t.forwardOffset + oz)};y=${fmtNum(oy)}${Math.abs(ox) > 0.01 ? `;sideOffset=${fmtNum(ox)}` : ""}}`;
    case "origin":
      return "@Origin";
    case "target":
      return "@Target";
    case "ring":
      return `@Ring{radius=${fmtNum(t.radius)};points=${t.points || 16};y=${fmtNum(oy)}}`;
    case "players-in-radius":
      return `@PIR{r=${fmtNum(t.radius || 5)}}`;
    case "model-part":
      return `@ModelPart{p=${t.boneName || "root"}}`;
  }
}

function formatRepeat(clip: TrackClip): string {
  if ((clip.repeatCount ?? 0) > 1 && (clip.repeatIntervalTicks ?? 0) > 0) {
    return `;repeat=${clip.repeatCount};repeatInterval=${clip.repeatIntervalTicks}`;
  }
  return "";
}

/**
 * Sinh mã 1:1 YAML / Vanilla Datapack tức thì theo mọi góc xoay 3D, sprite, repeat và targeter.
 */
export function generateSkillCodeSync(
  skill: SkillDocument,
  target: ExportTarget,
  preset: AnimationPreset
): ExportResult {
  const key = sanitizeId(skill.id);
  const warnings: string[] = [];

  if (target === "vanilla-datapack") {
    const lines = [
      `# PufferFish SkillSim 3D - Vanilla Datapack (.mcfunction)`,
      `# Kỹ năng: ${skill.name} (${skill.durationTicks} ticks)`,
      `# Gọi mỗi tick với scoreboard pfsim_tick tăng 0..${skill.durationTicks}`,
    ];
    for (const track of skill.tracks) {
      if (track.muted || !track.visible) continue;
      for (const clip of track.clips) {
        const [ox, oy, oz] = clip.targeter.offset;
        const fz =
          clip.targeter.kind === "forward" ? clip.targeter.forwardOffset + oz : oz;
        if (clip.payload.type === "particle") {
          const [r, g, b] = hexToRgb01(clip.payload.colorHex);
          const mcPid = resolveParticleId(clip.payload.sprite, clip.payload.particleId);
          const particleCmd =
            mcPid === "reddust"
              ? `minecraft:dust ${r} ${g} ${b} ${fmtNum(clip.payload.size)}`
              : `minecraft:${mcPid}`;
          lines.push(
            `execute if score @s pfsim_tick matches ${clip.startTick}..${clip.startTick + clip.durationTicks} run particle ${particleCmd} ^${fmtNum(ox)} ^${fmtNum(oy)} ^${fmtNum(fz)} ${fmtNum(clip.payload.radius * 0.5)} ${fmtNum(clip.payload.height * 0.5)} ${fmtNum(clip.payload.radius * 0.5)} 0 ${clip.payload.count} force`
          );
        } else if (clip.payload.type === "hitbox") {
          lines.push(
            `execute if score @s pfsim_tick matches ${clip.startTick} positioned ^${fmtNum(ox)} ^${fmtNum(oy)} ^${fmtNum(fz)} run damage @e[distance=..${fmtNum(clip.payload.radius)},type=!marker,limit=8] ${fmtNum(clip.payload.damage)} minecraft:mob_attack by @s`
          );
        } else if (clip.payload.type === "sound") {
          lines.push(
            `execute if score @s pfsim_tick matches ${clip.startTick} run playsound minecraft:${clip.payload.soundId} hostile @a ~ ~ ~ ${fmtNum(clip.payload.volume)} ${fmtNum(clip.payload.pitch)}`
          );
        }
      }
    }
    return {
      target,
      preset,
      filename: `${key}.mcfunction`,
      content: lines.join("\n"),
      warnings,
    };
  }

  const targetLabel = target === "mythic-mobs5" ? "MythicMobs 5.x" : "MythicMobs 4.x";
  const lines = [
    `# Xuất bởi PufferFish SkillSim 3D (${targetLabel})`,
    `${key}:`,
    `  Skills:`,
  ];

  const events: { tick: number; line: string }[] = [];

  for (const track of skill.tracks) {
    if (track.muted || !track.visible) continue;
    for (const clip of track.clips) {
      const targeter = formatTargeter(clip.targeter);
      const rep = formatRepeat(clip);
      const [rx, ry, rz] = clip.rotationDeg ?? [0, 0, 0];
      const hasRot = Math.abs(rx) > 0.5 || Math.abs(ry) > 0.5 || Math.abs(rz) > 0.5;
      const rotStr = hasRot
        ? `;xrot=${fmtNum(rx)};yrot=${fmtNum(ry)};zrot=${fmtNum(rz)}`
        : "";
      const p = clip.payload;
      let cmd = "";

      if (p.type === "model-animation") {
        cmd = formatAnimCommand(preset, p.stateName, p.speed, p.lerpIn, p.lerpOut);
      } else if (p.type === "particle") {
        const mechMap: Record<ParticleShape, string> = {
          ring: "particlering",
          sphere: "particlesphere",
          line: "particleline",
          orbital: "particleorbital",
          helix: "particlelinehelix",
          spiral: "particlering",
          bezier: "particleline",
          point: "particles",
        };
        const mech = mechMap[p.shape] ?? "particles";
        const mcPid = resolveParticleId(p.sprite, p.particleId);
        const colorPart =
          mcPid === "reddust" || mcPid === "dust"
            ? `;c=${p.colorHex};size=${fmtNum(p.size)}`
            : "";
        const heightPart = p.height > 0.05 ? `;h=${fmtNum(p.height)}` : "";
        cmd = `${mech}{p=${mcPid}${colorPart};a=${p.count};r=${fmtNum(p.radius)}${heightPart};sp=${fmtNum(p.speed)}${rotStr}${rep}} ${targeter}`;
      } else if (p.type === "hitbox") {
        const [ox, oy, oz] = clip.targeter.offset;
        const fz =
          clip.targeter.kind === "forward" ? clip.targeter.forwardOffset + oz : oz;
        if (p.shape === "cone") {
          cmd = `damage{a=${fmtNum(p.damage)}${rep}} @Cone{angle=${fmtNum(p.angleDeg)};range=${fmtNum(p.radius)};yOffset=${fmtNum(oy)}${Math.abs(fz) > 0.01 ? `;f=${fmtNum(fz)}` : ""}${Math.abs(ry) > 0.5 ? `;rotation=${fmtNum(ry)}` : ""}}`;
        } else {
          cmd = `damage{a=${fmtNum(p.damage)}${rep}} @EntitiesInRadius{r=${fmtNum(p.radius)};y=${fmtNum(oy)}${Math.abs(ox) > 0.01 ? `;sideOffset=${fmtNum(ox)}` : ""}${Math.abs(fz) > 0.01 ? `;forwardOffset=${fmtNum(fz)}` : ""}}`;
        }
      } else if (p.type === "projectile") {
        const pitchYaw =
          Math.abs(rx) > 0.5 || Math.abs(ry) > 0.5
            ? `;hp=${fmtNum(rx)};ho=${fmtNum(ry)}`
            : "";
        const onHit =
          (p.onHitRadius ?? 0) > 0.2
            ? `damage{a=${fmtNum(p.damage)}} @EntitiesInRadius{r=${fmtNum(p.onHitRadius!)}}`
            : `damage{a=${fmtNum(p.damage)}}`;
        cmd = `projectile{v=${fmtNum(p.velocity)};g=${fmtNum(p.gravity)};hr=${fmtNum(p.hitRadius)};md=${clip.durationTicks}${pitchYaw};oH=[ - ${onHit} ];oT=[ - particles{p=reddust;c=${p.trailColorHex};a=3} ]${rep}} ${targeter}`;
      } else if (p.type === "sound") {
        cmd = `sound{s=${p.soundId};v=${fmtNum(p.volume)};p=${fmtNum(p.pitch)}${rep}} @Self`;
      } else if (p.type === "sub-skill") {
        cmd = `skill{s=${p.skillRef};repeat=${p.repeatCount};repeatInterval=${p.repeatIntervalTicks}} ${targeter}`;
      } else if (p.type === "custom-marker") {
        cmd = p.rawLine;
      }

      if (cmd) {
        events.push({ tick: clip.startTick, line: cmd });
      }
    }
  }

  events.sort((a, b) => a.tick - b.tick);
  let cursor = 0;
  for (const ev of events) {
    if (ev.tick > cursor) {
      lines.push(`  - delay ${ev.tick - cursor}`);
      cursor = ev.tick;
    }
    lines.push(`  - ${ev.line}`);
  }

  return {
    target,
    preset,
    filename: `${key}.yml`,
    content: lines.join("\n"),
    warnings,
  };
}

function hexToRgb01(hex: string): [string, string, string] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return ["0.06", "0.72", "0.51"];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r.toFixed(2), g.toFixed(2), b.toFixed(2)];
}

export interface YamlImportReport {
  skill: SkillDocument;
  importedCount: number;
  markerCount: number;
  warnings: string[];
}

export function importMythicYamlToSkill(rawYaml: string): YamlImportReport {
  const lines = rawYaml.split(/\r?\n/);
  let skillName = "ImportedSkill";
  let cursorTick = 0;
  let importedCount = 0;
  let markerCount = 0;
  const warnings: string[] = [];

  const tracksByKind = new Map<TrackKind, SkillTrack>();

  const ensureTrack = (kind: TrackKind, label: string): SkillTrack => {
    let trk = tracksByKind.get(kind);
    if (!trk) {
      trk = {
        id: `trk_imp_${kind}`,
        name: label,
        kind,
        muted: false,
        locked: false,
        visible: true,
        clips: [],
      };
      tracksByKind.set(kind, trk);
    }
    return trk;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    if (!trimmed.startsWith("-") && trimmed.endsWith(":") && !/^skills:$/i.test(trimmed)) {
      if (skillName === "ImportedSkill") {
        skillName = trimmed.slice(0, -1).trim();
      }
      continue;
    }

    if (!trimmed.startsWith("-")) continue;
    const body = trimmed.replace(/^-\s*/, "").trim();
    if (!body) continue;

    const delayMatch = body.match(/^delay(?:\s+(\d+)|\{[^}]*?(\d+)[^}]*\})/i);
    if (delayMatch) {
      const ticks = parseInt(delayMatch[1] || delayMatch[2] || "0", 10);
      cursorTick += Math.max(0, ticks);
      continue;
    }

    const parsed = parseMythicLine(body);
    if (!parsed) continue;

    const mech = parsed.mechanic;
    const params = parsed.params;
    const targeter = parseTargeterAst(parsed.targeter);
    const rotDeg: [number, number, number] = [
      parseFloat(params.xrot || params.hp || "0") || 0,
      parseFloat(params.yrot || params.ho || "0") || 0,
      parseFloat(params.zrot || "0") || 0,
    ];
    const repeatCount = parseInt(params.repeat || "0", 10) || 0;
    const repeatIntervalTicks = parseInt(params.repeatinterval || "0", 10) || 0;
    const clipId = `clip_imp_${Date.now().toString(36)}_${importedCount + markerCount}`;

    if (["state", "modelstate", "bmstate", "iaplayanim", "nexoanim"].includes(mech)) {
      const trk = ensureTrack("model-animation", "Hoạt ảnh Boss");
      const stateName = params.s || params.state || params.a || params.anim || "attack";
      trk.clips.push({
        id: clipId,
        name: stateName,
        startTick: cursorTick,
        durationTicks: 24,
        rotationDeg: rotDeg,
        repeatCount,
        repeatIntervalTicks,
        targeter,
        payload: {
          type: "model-animation",
          stateName,
          speed: parseFloat(params.sp || params.speed || "1") || 1,
          lerpIn: parseFloat(params.li || params.lerpin || "0.1") || 0.1,
          lerpOut: parseFloat(params.lo || params.lerpout || "0.2") || 0.2,
        },
      });
      importedCount++;
    } else if (
      [
        "particles",
        "p",
        "particle",
        "effect:particles",
        "particlering",
        "e:pr",
        "effect:particlering",
        "particlesphere",
        "particleline",
        "particleorbital",
        "particlelinehelix",
      ].includes(mech)
    ) {
      const trk = ensureTrack("particle", "Hiệu ứng Hạt (Particle)");
      let shape: ParticleShape = "ring";
      if (mech.includes("sphere")) shape = "sphere";
      else if (mech.includes("helix")) shape = "helix";
      else if (mech.includes("line")) shape = "line";
      else if (mech.includes("orbital")) shape = "orbital";
      else if (mech === "particles" || mech === "p" || mech === "particle") shape = "point";

      const pid = (params.p || params.particle || params.type || "reddust").toLowerCase();
      let sprite: ParticleSprite = "dust";
      if (pid.includes("soul")) sprite = "soul-flame";
      else if (pid.includes("flame")) sprite = "flame";
      else if (pid.includes("sweep")) sprite = "sweep";
      else if (pid.includes("crit")) sprite = "crit";
      else if (pid.includes("end_rod") || pid.includes("spark")) sprite = "spark";

      const color = normalizeHexColor(params.c || params.color || params.colour || "#10b981");
      const radius = parseFloat(params.r || params.radius || "2.5") || 2.5;
      const count =
        parseInt(params.a || params.amount || params.pts || params.points || "24", 10) || 24;
      const height = parseFloat(params.h || params.height || "0.3") || 0.3;
      const size = parseFloat(params.size || params.s || "1") || 1;

      trk.clips.push({
        id: clipId,
        name: `${mech} (${pid})`,
        startTick: cursorTick,
        durationTicks: 16,
        rotationDeg: rotDeg,
        repeatCount,
        repeatIntervalTicks,
        targeter,
        payload: {
          type: "particle",
          shape,
          particleId: pid,
          sprite,
          colorHex: color,
          size,
          count,
          radius,
          height,
          speed: parseFloat(params.sp || params.speed || "0.05") || 0.05,
          lifetimeTicks: 8,
          gravity: 0,
        },
      });
      importedCount++;
    } else if (["damage", "d"].includes(mech)) {
      const trk = ensureTrack("hitbox", "Vùng sát thương (Hitbox)");
      const damage = parseFloat(params.a || params.amount || params.damage || "10") || 10;
      const isCone = (parsed.targeter || "").toLowerCase().startsWith("@cone");
      const targetParams = parseBraceParams(parsed.targeter || "");
      const shape: HitboxShape = isCone ? "cone" : "sphere";
      const radius =
        parseFloat(targetParams.range || targetParams.r || targetParams.radius || "3.5") || 3.5;
      const angleDeg = parseFloat(targetParams.angle || "75") || 75;
      const coneYaw = parseFloat(targetParams.rotation || "0") || 0;

      trk.clips.push({
        id: clipId,
        name: `Sát thương ${damage} DMG`,
        startTick: cursorTick,
        durationTicks: 10,
        rotationDeg: [0, coneYaw, 0],
        repeatCount,
        repeatIntervalTicks,
        targeter,
        payload: {
          type: "hitbox",
          shape,
          radius,
          height: 2.0,
          angleDeg,
          boxSize: [2, 2, 2],
          damage,
          colorHex: "#f59e0b",
        },
      });
      importedCount++;
    } else if (["projectile", "missile"].includes(mech)) {
      const trk = ensureTrack("projectile", "Đạn bay (Projectile)");
      const velocity = parseFloat(params.v || params.velocity || params.speed || "14") || 14;
      const gravity = parseFloat(params.g || params.gravity || "0.2") || 0.2;
      const hitRadius = parseFloat(params.hr || params.hitradius || "0.6") || 0.6;
      const maxDur = parseInt(params.md || params.maxduration || "30", 10) || 30;
      trk.clips.push({
        id: clipId,
        name: `${mech} (v=${velocity})`,
        startTick: cursorTick,
        durationTicks: Math.max(8, Math.min(120, maxDur)),
        rotationDeg: rotDeg,
        repeatCount,
        repeatIntervalTicks,
        targeter,
        payload: {
          type: "projectile",
          velocity,
          gravity,
          hitRadius,
          trailColorHex: "#f43f5e",
          damage: 10,
          onHitRadius: 1.5,
        },
      });
      importedCount++;
    } else if (mech === "sound") {
      const trk = ensureTrack("timing-sound", "Âm thanh");
      const soundId = params.s || params.sound || "entity.player.attack.sweep";
      trk.clips.push({
        id: clipId,
        name: soundId,
        startTick: cursorTick,
        durationTicks: 4,
        rotationDeg: [0, 0, 0],
        repeatCount,
        repeatIntervalTicks,
        targeter,
        payload: {
          type: "sound",
          soundId,
          volume: parseFloat(params.v || params.volume || "1") || 1,
          pitch: parseFloat(params.p || params.pitch || "1") || 1,
        },
      });
      importedCount++;
    } else {
      const trk = ensureTrack("custom-marker", "Mốc Addon / Mechanic lạ");
      trk.clips.push({
        id: clipId,
        name: mech,
        startTick: cursorTick,
        durationTicks: 6,
        rotationDeg: [0, 0, 0],
        repeatCount,
        repeatIntervalTicks,
        targeter,
        payload: {
          type: "custom-marker",
          rawLine: body,
          mechanicName: mech,
          params,
        },
      });
      markerCount++;
    }
  }

  const tracks = Array.from(tracksByKind.values());
  let maxEnd = 60;
  for (const trk of tracks) {
    for (const c of trk.clips) {
      maxEnd = Math.max(maxEnd, c.startTick + c.durationTicks + 10);
    }
  }

  if (tracks.length === 0) {
    warnings.push("Không tìm thấy dòng lệnh kỹ năng bắt đầu bằng '-' trong YAML đã dán.");
  }

  return {
    skill: {
      id: sanitizeId(skillName),
      name: skillName,
      durationTicks: maxEnd,
      loopPlayback: true,
      tracks,
    },
    importedCount,
    markerCount,
    warnings,
  };
}

function parseMythicLine(line: string): {
  mechanic: string;
  params: Record<string, string>;
  targeter: string | null;
} | null {
  let depth = 0;
  let splitIdx = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") depth = Math.max(0, depth - 1);
    else if ((ch === " " || ch === "\t") && depth === 0) {
      splitIdx = i;
      break;
    }
  }
  const mechPart = splitIdx === -1 ? line : line.slice(0, splitIdx);
  const rest = splitIdx === -1 ? "" : line.slice(splitIdx + 1).trim();

  const openBrace = mechPart.indexOf("{");
  const mechanic = (openBrace === -1 ? mechPart : mechPart.slice(0, openBrace))
    .trim()
    .toLowerCase();
  if (!mechanic) return null;

  const params = parseBraceParams(mechPart);
  let targeter: string | null = null;
  if (rest) {
    const tokens = splitTokensOutsideBraces(rest);
    targeter = tokens.find((tok) => tok.startsWith("@")) ?? null;
  }

  return { mechanic, params, targeter };
}

function splitTokensOutsideBraces(str: string): string[] {
  const out: string[] = [];
  let cur = "";
  let depth = 0;
  for (const ch of str) {
    if (ch === "{" || ch === "[") {
      depth++;
      cur += ch;
    } else if (ch === "}" || ch === "]") {
      depth = Math.max(0, depth - 1);
      cur += ch;
    } else if ((ch === " " || ch === "\t") && depth === 0) {
      if (cur) {
        out.push(cur);
        cur = "";
      }
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function parseBraceParams(part: string): Record<string, string> {
  const params: Record<string, string> = {};
  const open = part.indexOf("{");
  const close = part.lastIndexOf("}");
  if (open === -1 || close <= open) return params;
  const inner = part.slice(open + 1, close);

  let cur = "";
  let depth = 0;
  const pairs: string[] = [];
  for (const ch of inner) {
    if (ch === "[" || ch === "{") {
      depth++;
      cur += ch;
    } else if (ch === "]" || ch === "}") {
      depth = Math.max(0, depth - 1);
      cur += ch;
    } else if (ch === ";" && depth === 0) {
      pairs.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur) pairs.push(cur);

  for (const kv of pairs) {
    const eq = kv.indexOf("=");
    if (eq === -1) continue;
    const k = kv.slice(0, eq).trim().toLowerCase();
    const v = kv.slice(eq + 1).trim();
    if (k) params[k] = v;
  }
  return params;
}

function parseTargeterAst(raw: string | null): TargeterSpec {
  const base: TargeterSpec = {
    kind: "self-origin",
    offset: [0, 1, 0],
    forwardOffset: 0,
    radius: 3,
    points: 16,
  };
  if (!raw) return base;

  const lower = raw.toLowerCase();
  const params = parseBraceParams(raw);
  const ox = parseFloat(params.sideoffset || params.x || "0") || 0;
  const oy = parseFloat(params.yoffset || params.y || "1") || 1;
  const oz = parseFloat(params.forwardoffset || params.f || params.z || "0") || 0;

  if (lower.startsWith("@forward") || lower.startsWith("@f")) {
    return { ...base, kind: "forward", offset: [ox, oy, 0], forwardOffset: oz || 1.5 };
  }
  if (lower.startsWith("@target") || lower.startsWith("@t")) {
    return { ...base, kind: "target", offset: [ox, oy, oz] };
  }
  if (lower.startsWith("@origin") || lower.startsWith("@o")) {
    return { ...base, kind: "origin", offset: [ox, oy, oz] };
  }
  if (lower.startsWith("@ring") || lower.startsWith("@r")) {
    return {
      ...base,
      kind: "ring",
      offset: [ox, oy, oz],
      radius: parseFloat(params.radius || params.r || "3") || 3,
      points: parseInt(params.points || params.pts || "16", 10) || 16,
    };
  }
  if (lower.startsWith("@pir") || lower.startsWith("@playersinradius")) {
    return {
      ...base,
      kind: "players-in-radius",
      offset: [ox, oy, oz],
      radius: parseFloat(params.r || params.radius || "5") || 5,
    };
  }
  if (lower.startsWith("@modelpart") || lower.startsWith("@megpart")) {
    return {
      ...base,
      kind: "model-part",
      boneName: params.p || params.partid || params.m || "root",
      offset: [ox, 0, oz],
    };
  }
  return { ...base, kind: "self-origin", offset: [ox, oy, oz] };
}

function normalizeHexColor(val: string): string {
  const clean = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean;
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean}`;
  return "#10b981";
}

/**
 * Tách 1 file MythicMobs `.yml` chứa nhiều skill (5–30 skill) thành danh sách SkillDocument độc lập.
 */
export function parseMultiSkillYaml(rawYaml: string): SkillDocument[] {
  const lines = rawYaml.split(/\r?\n/);
  const blocks: string[] = [];
  let current: string[] = [];

  for (const line of lines) {
    // Khóa cấp 0 không thụt lề dạng `SkillName:` đánh dấu 1 skill mới
    if (/^[A-Za-z0-9_-]+:\s*(#.*)?$/.test(line) && !/^Skills:/i.test(line)) {
      if (current.length > 0) {
        blocks.push(current.join("\n"));
      }
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) {
    blocks.push(current.join("\n"));
  }

  const parsed: SkillDocument[] = [];
  for (const block of blocks) {
    const rep = importMythicYamlToSkill(block);
    if (rep.skill.tracks.length > 0) {
      parsed.push(rep.skill);
    }
  }
  return parsed;
}

/**
 * Xuất gộp toàn bộ danh sách skill của 1 Boss vào 1 file YAML / Datapack duy nhất.
 */
export function exportMultiSkillCodeSync(
  skills: SkillDocument[],
  target: ExportTarget,
  preset: AnimationPreset,
  bundleName = "BossSkills"
): ExportResult {
  if (skills.length <= 1) {
    const first = skills[0];
    if (!first) {
      return { target, preset, filename: `${bundleName}.yml`, content: "", warnings: [] };
    }
    return generateSkillCodeSync(first, target, preset);
  }

  const parts = skills.map((sk) => generateSkillCodeSync(sk, target, preset).content);
  const ext = target === "vanilla-datapack" ? "mcfunction" : "yml";
  return {
    target,
    preset,
    filename: `${sanitizeId(bundleName)}.${ext}`,
    content: parts.join("\n\n"),
    warnings: [],
  };
}
