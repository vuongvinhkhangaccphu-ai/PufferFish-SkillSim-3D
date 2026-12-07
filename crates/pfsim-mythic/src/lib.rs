//! Tolerant Static YAML Importer & Design-First 1:1 Exporter cho
//! MythicMobs 5.x, MythicMobs 4.x và Minecraft Vanilla Datapack (`.mcfunction`).

use pfsim_ir::{
    AnimationPreset, ClipPayload, ExportTarget, HitboxShape, ParticleShape, ParticleSprite,
    SkillDocument, TargeterKind, TargeterSpec, TrackClip,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Bản ghi AST chịu lỗi cho 1 dòng lệnh kỹ năng MythicMobs:
/// `mechanic{k=v;...} @Targeter ~Trigger ?Condition`
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MythicLineAst {
    pub raw: String,
    pub mechanic: String,
    pub params: BTreeMap<String, String>,
    pub targeter: Option<String>,
    pub trigger: Option<String>,
    pub conditions: Vec<String>,
    pub is_unknown_addon: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub target: ExportTarget,
    pub preset: AnimationPreset,
    pub filename: String,
    pub content: String,
    pub warnings: Vec<String>,
}

/// Phân tách chịu lỗi 1 dòng mechanic MythicMobs (không crash khi gặp cú pháp addon lạ).
pub fn parse_mythic_line_tolerant(line: &str) -> Option<MythicLineAst> {
    let trimmed = line.trim().trim_start_matches('-').trim();
    if trimmed.is_empty() || trimmed.starts_with('#') {
        return None;
    }

    let mut mechanic_part = trimmed;
    let mut targeter = None;
    let mut trigger = None;
    let mut conditions = Vec::new();

    let mut depth = 0usize;
    let mut split_idx = None;
    for (idx, ch) in trimmed.char_indices() {
        match ch {
            '{' | '[' => depth += 1,
            '}' | ']' => depth = depth.saturating_sub(1),
            ' ' | '\t' if depth == 0 => {
                split_idx = Some(idx);
                break;
            }
            _ => {}
        }
    }

    if let Some(idx) = split_idx {
        mechanic_part = &trimmed[..idx];
        let rest = trimmed[idx..].trim();
        for token in split_outside_braces(rest) {
            if token.starts_with('@') {
                targeter = Some(token);
            } else if token.starts_with('~') {
                trigger = Some(token);
            } else if token.starts_with('?') {
                conditions.push(token);
            }
        }
    }

    let (mechanic, params) = parse_call_and_params(mechanic_part);

    Some(MythicLineAst {
        raw: trimmed.to_string(),
        mechanic,
        params,
        targeter,
        trigger,
        conditions,
        is_unknown_addon: false,
    })
}

fn split_outside_braces(input: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    let mut depth = 0usize;
    for ch in input.chars() {
        match ch {
            '{' | '[' => {
                depth += 1;
                current.push(ch);
            }
            '}' | ']' => {
                depth = depth.saturating_sub(1);
                current.push(ch);
            }
            ' ' | '\t' if depth == 0 => {
                if !current.is_empty() {
                    out.push(std::mem::take(&mut current));
                }
            }
            _ => current.push(ch),
        }
    }
    if !current.is_empty() {
        out.push(current);
    }
    out
}

fn parse_call_and_params(part: &str) -> (String, BTreeMap<String, String>) {
    let mut params = BTreeMap::new();
    if let (Some(open), Some(close)) = (part.find('{'), part.rfind('}')) {
        if close > open {
            let name = part[..open].trim().to_ascii_lowercase();
            let inner = &part[open + 1..close];
            for kv in inner.split(';') {
                let kv = kv.trim();
                if kv.is_empty() {
                    continue;
                }
                if let Some((k, v)) = kv.split_once('=') {
                    params.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
                }
            }
            return (name, params);
        }
    }
    (part.trim().to_ascii_lowercase(), params)
}

fn fmt_f(v: f32) -> String {
    if (v - v.round()).abs() < 1e-4 {
        format!("{}", v.round() as i32)
    } else {
        format!("{:.2}", v)
            .trim_end_matches('0')
            .trim_end_matches('.')
            .to_string()
    }
}

fn resolve_particle_mc_id(sprite: ParticleSprite, fallback_id: &str) -> &str {
    if !fallback_id.is_empty() && fallback_id != "reddust" {
        return fallback_id;
    }
    match sprite {
        ParticleSprite::Dust => "reddust",
        ParticleSprite::Flame => "flame",
        ParticleSprite::SoulFlame => "soul_fire_flame",
        ParticleSprite::Sweep => "sweep_attack",
        ParticleSprite::Crit => "crit",
        ParticleSprite::Spark => "end_rod",
    }
}

fn format_repeat_suffix(clip: &TrackClip) -> String {
    if clip.repeat_count > 1 && clip.repeat_interval_ticks > 0 {
        format!(
            ";repeat={};repeatInterval={}",
            clip.repeat_count, clip.repeat_interval_ticks
        )
    } else {
        String::new()
    }
}

/// Xuất mã 1:1 từ Skill IR sang MythicMobs 5.x, MythicMobs 4.x hoặc Vanilla Datapack `.mcfunction`.
pub fn export_skill(
    skill: &SkillDocument,
    target: ExportTarget,
    preset: AnimationPreset,
) -> ExportResult {
    let warnings = Vec::new();
    let skill_key = sanitize_identifier(&skill.id);

    match target {
        ExportTarget::MythicMobs5 | ExportTarget::MythicMobs4 => {
            let mut lines = Vec::new();
            let label = match target {
                ExportTarget::MythicMobs5 => "MythicMobs 5.x",
                ExportTarget::MythicMobs4 => "MythicMobs 4.x",
                _ => "",
            };
            lines.push(format!("# Xuất bởi PufferFish SkillSim 3D ({label})"));
            lines.push(format!("{skill_key}:"));
            lines.push("  Skills:".to_string());

            let mut events: Vec<(u32, String)> = Vec::new();
            for track in &skill.tracks {
                if track.muted || !track.visible {
                    continue;
                }
                for clip in &track.clips {
                    let targeter_str = format_targeter(&clip.targeter, clip.rotation_deg);
                    let rep = format_repeat_suffix(clip);
                    let [rx, ry, rz] = clip.rotation_deg;
                    let has_rot = rx.abs() > 0.5 || ry.abs() > 0.5 || rz.abs() > 0.5;
                    let rot_params = if has_rot {
                        format!(";xrot={};yrot={};zrot={}", fmt_f(rx), fmt_f(ry), fmt_f(rz))
                    } else {
                        String::new()
                    };

                    let line = match &clip.payload {
                        ClipPayload::ModelAnimation {
                            state_name,
                            speed,
                            lerp_in,
                            lerp_out,
                        } => format_animation_line(preset, state_name, *speed, *lerp_in, *lerp_out),
                        ClipPayload::Particle {
                            shape,
                            particle_id,
                            sprite,
                            color_hex,
                            size,
                            count,
                            radius,
                            height,
                            speed,
                            ..
                        } => {
                            let mc_pid = resolve_particle_mc_id(*sprite, particle_id);
                            let mech = match shape {
                                ParticleShape::Ring => "particlering",
                                ParticleShape::Sphere => "particlesphere",
                                ParticleShape::Line => "particleline",
                                ParticleShape::Helix => "particlelinehelix",
                                ParticleShape::Orbital => "particleorbital",
                                _ => "particles",
                            };
                            let color_part = if mc_pid == "reddust" || mc_pid == "dust" {
                                format!(";c={color_hex};size={}", fmt_f(*size))
                            } else {
                                String::new()
                            };
                            let h_part = if *height > 0.05 {
                                format!(";h={}", fmt_f(*height))
                            } else {
                                String::new()
                            };
                            format!(
                                "{mech}{{p={mc_pid}{color_part};a={count};r={}{h_part};sp={}{rot_params}{rep}}} {targeter_str}",
                                fmt_f(*radius),
                                fmt_f(*speed)
                            )
                        }
                        ClipPayload::Hitbox {
                            shape,
                            radius,
                            angle_deg,
                            damage,
                            ..
                        } => {
                            let [ox, oy, oz] = clip.targeter.offset;
                            let fz = if clip.targeter.kind == TargeterKind::Forward {
                                clip.targeter.forward_offset + oz
                            } else {
                                oz
                            };
                            match shape {
                                HitboxShape::Cone => format!(
                                    "damage{{a={}{rep}}} @Cone{{angle={};range={};yOffset={};f={};rotation={}}}",
                                    fmt_f(*damage),
                                    fmt_f(*angle_deg),
                                    fmt_f(*radius),
                                    fmt_f(oy),
                                    fmt_f(fz),
                                    fmt_f(ry)
                                ),
                                _ => format!(
                                    "damage{{a={}{rep}}} @EntitiesInRadius{{r={};y={};sideOffset={};forwardOffset={}}}",
                                    fmt_f(*damage),
                                    fmt_f(*radius),
                                    fmt_f(oy),
                                    fmt_f(ox),
                                    fmt_f(fz)
                                ),
                            }
                        }
                        ClipPayload::Projectile {
                            velocity,
                            gravity,
                            hit_radius,
                            trail_color_hex,
                            damage,
                            on_hit_radius,
                        } => {
                            let hit_part = if *on_hit_radius > 0.2 {
                                format!(
                                    "damage{{a={}}} @EntitiesInRadius{{r={}}}",
                                    fmt_f(*damage),
                                    fmt_f(*on_hit_radius)
                                )
                            } else {
                                format!("damage{{a={}}}", fmt_f(*damage))
                            };
                            let pitch_yaw = if rx.abs() > 0.5 || ry.abs() > 0.5 {
                                format!(";hp={};ho={}", fmt_f(rx), fmt_f(ry))
                            } else {
                                String::new()
                            };
                            format!(
                                "projectile{{v={};g={};hr={};md={}{pitch_yaw};oH=[ - {hit_part} ];oT=[ - particles{{p=reddust;c={trail_color_hex};a=3}} ]{rep}}} {targeter_str}",
                                fmt_f(*velocity),
                                fmt_f(*gravity),
                                fmt_f(*hit_radius),
                                clip.duration_ticks
                            )
                        }
                        ClipPayload::Sound {
                            sound_id,
                            volume,
                            pitch,
                        } => format!(
                            "sound{{s={sound_id};v={};p={}{rep}}} @Self",
                            fmt_f(*volume),
                            fmt_f(*pitch)
                        ),
                        ClipPayload::SubSkill {
                            skill_ref,
                            repeat_count,
                            repeat_interval_ticks,
                        } => format!(
                            "skill{{s={skill_ref};repeat={repeat_count};repeatInterval={repeat_interval_ticks}}} {targeter_str}"
                        ),
                        ClipPayload::CustomMarker { raw_line, .. } => raw_line.clone(),
                    };
                    events.push((clip.start_tick, line));
                }
            }

            events.sort_by_key(|(tick, _)| *tick);
            let mut cursor_tick = 0u32;
            for (tick, cmd) in events {
                if tick > cursor_tick {
                    lines.push(format!("  - delay {}", tick - cursor_tick));
                    cursor_tick = tick;
                }
                lines.push(format!("  - {cmd}"));
            }

            ExportResult {
                target,
                preset,
                filename: format!("{skill_key}.yml"),
                content: lines.join("\n"),
                warnings,
            }
        }
        ExportTarget::VanillaDatapack => {
            let mut lines = vec![
                format!("# PufferFish SkillSim 3D - Vanilla Datapack (.mcfunction)"),
                format!("# Kỹ năng: {} ({} ticks)", skill.name, skill.duration_ticks),
                format!("# Gọi qua schedule hoặc scoreboard tick timer (0..{})", skill.duration_ticks),
            ];
            for track in &skill.tracks {
                if track.muted || !track.visible {
                    continue;
                }
                for clip in &track.clips {
                    let [ox, oy, oz] = clip.targeter.offset;
                    let fz = if clip.targeter.kind == TargeterKind::Forward {
                        clip.targeter.forward_offset + oz
                    } else {
                        oz
                    };
                    match &clip.payload {
                        ClipPayload::Particle {
                            color_hex,
                            size,
                            count,
                            radius,
                            height,
                            ..
                        } => {
                            let (r, g, b) = hex_to_rgb01(color_hex);
                            lines.push(format!(
                                "execute if score @s pfsim_tick matches {}..{} run particle minecraft:dust {:.2} {:.2} {:.2} {} ^{} ^{} ^{} {} {} {} 0 {} force",
                                clip.start_tick,
                                clip.start_tick + clip.duration_ticks,
                                r,
                                g,
                                b,
                                fmt_f(*size),
                                fmt_f(ox),
                                fmt_f(oy),
                                fmt_f(fz),
                                fmt_f(*radius * 0.5),
                                fmt_f(*height * 0.5),
                                fmt_f(*radius * 0.5),
                                count
                            ));
                        }
                        ClipPayload::Hitbox { radius, damage, .. } => {
                            lines.push(format!(
                                "execute if score @s pfsim_tick matches {} positioned ^{} ^{} ^{} run damage @e[distance=..{},type=!marker,limit=8] {} minecraft:mob_attack by @s",
                                clip.start_tick,
                                fmt_f(ox),
                                fmt_f(oy),
                                fmt_f(fz),
                                fmt_f(*radius),
                                fmt_f(*damage)
                            ));
                        }
                        ClipPayload::Sound {
                            sound_id,
                            volume,
                            pitch,
                        } => {
                            lines.push(format!(
                                "execute if score @s pfsim_tick matches {} run playsound minecraft:{sound_id} hostile @a ~ ~ ~ {} {}",
                                clip.start_tick,
                                fmt_f(*volume),
                                fmt_f(*pitch)
                            ));
                        }
                        _ => {}
                    }
                }
            }
            ExportResult {
                target,
                preset,
                filename: format!("{skill_key}.mcfunction"),
                content: lines.join("\n"),
                warnings,
            }
        }
    }
}

fn hex_to_rgb01(hex: &str) -> (f32, f32, f32) {
    let clean = hex.trim_start_matches('#');
    if clean.len() != 6 {
        return (0.06, 0.72, 0.51);
    }
    let r = u8::from_str_radix(&clean[0..2], 16).unwrap_or(16) as f32 / 255.0;
    let g = u8::from_str_radix(&clean[2..4], 16).unwrap_or(185) as f32 / 255.0;
    let b = u8::from_str_radix(&clean[4..6], 16).unwrap_or(129) as f32 / 255.0;
    (r, g, b)
}

fn format_animation_line(
    preset: AnimationPreset,
    state_name: &str,
    speed: f32,
    lerp_in: f32,
    lerp_out: f32,
) -> String {
    match preset {
        AnimationPreset::ModelEngine4 => format!(
            "state{{s={state_name};sp={};li={};lo={}}} @Self",
            fmt_f(speed),
            fmt_f(lerp_in),
            fmt_f(lerp_out)
        ),
        AnimationPreset::ModelEngine3 => format!(
            "state{{s={state_name};speed={};lerpin={};lerpout={}}} @Self",
            fmt_f(speed),
            fmt_f(lerp_in),
            fmt_f(lerp_out)
        ),
        AnimationPreset::BetterModel => {
            format!("bmstate{{s={state_name};speed={}}} @Self", fmt_f(speed))
        }
        AnimationPreset::ItemsAdder => format!("iaplayanim{{a={state_name}}} @Self"),
        AnimationPreset::Nexo => format!("nexoanim{{a={state_name};speed={}}} @Self", fmt_f(speed)),
    }
}

fn format_targeter(t: &TargeterSpec, _rot: [f32; 3]) -> String {
    let [ox, oy, oz] = t.offset;
    let has_off = ox.abs() > 0.01 || oy.abs() > 0.01 || oz.abs() > 0.01;
    match t.kind {
        TargeterKind::SelfOrigin => {
            if has_off {
                format!(
                    "@SelfLocation{{yOffset={};sideOffset={};forwardOffset={}}}",
                    fmt_f(oy),
                    fmt_f(ox),
                    fmt_f(oz)
                )
            } else {
                "@Self".to_string()
            }
        }
        TargeterKind::Forward => format!(
            "@Forward{{f={};y={};sideOffset={}}}",
            fmt_f(t.forward_offset + oz),
            fmt_f(oy),
            fmt_f(ox)
        ),
        TargeterKind::Origin => "@Origin".to_string(),
        TargeterKind::Target => "@Target".to_string(),
        TargeterKind::Ring => {
            format!("@Ring{{radius={};points={};y={}}}", fmt_f(t.radius), t.points, fmt_f(oy))
        }
        TargeterKind::PlayersInRadius => format!("@PIR{{r={}}}", fmt_f(t.radius)),
        TargeterKind::ModelPart => {
            let bone = t.bone_name.as_deref().unwrap_or("root");
            format!("@ModelPart{{p={bone}}}")
        }
    }
}

fn sanitize_identifier(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '_' || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "SkillDemo".to_string()
    } else {
        cleaned
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use pfsim_ir::create_demo_skill;

    #[test]
    fn parses_mythic_line_tolerantly() {
        let ast = parse_mythic_line_tolerant(
            "- particlering{p=reddust;c=#10b981;r=2.5} @ModelPart{p=right_hand} ~onAttack ?stance{s=rage}",
        )
        .unwrap();
        assert_eq!(ast.mechanic, "particlering");
        assert_eq!(ast.params.get("c").map(String::as_str), Some("#10b981"));
        assert_eq!(ast.targeter.as_deref(), Some("@ModelPart{p=right_hand}"));
        assert_eq!(ast.trigger.as_deref(), Some("~onAttack"));
        assert_eq!(ast.conditions, vec!["?stance{s=rage}"]);
    }

    #[test]
    fn exports_demo_skill_mm5_and_datapack() {
        let skill = create_demo_skill();
        let res = export_skill(&skill, ExportTarget::MythicMobs5, AnimationPreset::ModelEngine4);
        assert!(res.content.contains("state{s=attack_slash"));
        assert!(res.content.contains("particlering{"));
        assert!(res.content.contains("@Cone{"));

        let dp = export_skill(&skill, ExportTarget::VanillaDatapack, AnimationPreset::ModelEngine4);
        assert!(dp.content.contains("particle minecraft:dust"));
        assert!(dp.content.contains("run damage"));
    }
}
