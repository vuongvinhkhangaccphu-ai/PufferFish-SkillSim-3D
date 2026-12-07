//! Biểu diễn trung gian thống nhất (Unified Skill IR), bộ mô phỏng va chạm 20 TPS
//! không giao diện (dùng cho MCP AI) và định dạng `.pfsim` cho PufferFish SkillSim 3D.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Tốc độ tick chuẩn của Minecraft (20 TPS = 50ms / tick).
pub const MINECRAFT_TPS: u32 = 20;
pub const TICK_DURATION_MS: f64 = 50.0;

/// Tệp cấu hình gốc `project.pfsim.json` của một thư mục dự án mở.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectManifest {
    pub schema_version: u32,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub active_skill_id: Option<String>,
    #[serde(default)]
    pub model_path: Option<String>,
    #[serde(default)]
    pub animation_preset: AnimationPreset,
    #[serde(default)]
    pub export_target: ExportTarget,
    #[serde(default)]
    pub dummy: DummyConfig,
    #[serde(default)]
    pub skill_files: Vec<String>,
}

impl Default for ProjectManifest {
    fn default() -> Self {
        Self {
            schema_version: 2,
            name: "Dự án Kỹ năng Boss mới".to_string(),
            description: String::new(),
            active_skill_id: Some("boss_slash_demo".to_string()),
            model_path: None,
            animation_preset: AnimationPreset::ModelEngine4,
            export_target: ExportTarget::MythicMobs5,
            dummy: DummyConfig::default(),
            skill_files: vec!["skills/boss_slash_demo.json".to_string()],
        }
    }
}

/// Cấu hình Dummy mục tiêu chuẩn Minecraft (`0.6 × 1.8` block), hỗ trợ di chuyển tuần tra.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DummyConfig {
    pub enabled: bool,
    pub position: [f32; 3],
    pub yaw_deg: f32,
    pub hitbox_width: f32,
    pub hitbox_height: f32,
    pub max_health: f32,
    #[serde(default)]
    pub patrol_speed: f32,
    #[serde(default = "default_patrol_radius")]
    pub patrol_radius: f32,
}

fn default_patrol_radius() -> f32 {
    2.5
}

impl Default for DummyConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            position: [0.0, 0.0, 4.0],
            yaw_deg: 180.0,
            hitbox_width: 0.6,
            hitbox_height: 1.8,
            max_health: 20.0,
            patrol_speed: 0.0,
            patrol_radius: 2.5,
        }
    }
}

/// Nền tảng đích khi xuất mã từ Design-First Exporter.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum ExportTarget {
    #[default]
    MythicMobs5,
    MythicMobs4,
    VanillaDatapack,
}

/// Preset lệnh gọi animation cho các plugin model phổ biến.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum AnimationPreset {
    #[default]
    ModelEngine4,
    ModelEngine3,
    BetterModel,
    ItemsAdder,
    Nexo,
}

/// Tài liệu mô tả 1 kỹ năng hoàn chỉnh trên Timeline 20 TPS.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillDocument {
    pub id: String,
    pub name: String,
    pub duration_ticks: u32,
    #[serde(default)]
    pub loop_playback: bool,
    #[serde(default)]
    pub tracks: Vec<SkillTrack>,
}

/// Loại track đồng bộ trên Timeline.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TrackKind {
    ModelAnimation,
    Particle,
    Projectile,
    Hitbox,
    TimingSound,
    CustomMarker,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillTrack {
    pub id: String,
    pub name: String,
    pub kind: TrackKind,
    #[serde(default)]
    pub muted: bool,
    #[serde(default)]
    pub locked: bool,
    #[serde(default = "default_true")]
    pub visible: bool,
    pub clips: Vec<TrackClip>,
}

fn default_true() -> bool {
    true
}

/// Một mốc/đoạn hiệu ứng nằm trên track theo đơn vị tick (1 tick = 50ms).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackClip {
    pub id: String,
    pub name: String,
    pub start_tick: u32,
    pub duration_ticks: u32,
    /// Góc xoay 3 trục [Pitch X, Yaw Y, Roll Z] theo độ (dùng cho chém chéo, vòng nghiêng, hướng đạn).
    #[serde(default)]
    pub rotation_deg: [f32; 3],
    /// Lặp hiệu ứng theo chu kỳ (tương ứng `repeat` & `repeatInterval` của MythicMobs).
    #[serde(default)]
    pub repeat_count: u32,
    #[serde(default)]
    pub repeat_interval_ticks: u32,
    pub targeter: TargeterSpec,
    pub payload: ClipPayload,
}

/// Định vị gốc hiệu ứng theo Targeter MythicMobs hoặc Bone/Locator model.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TargeterSpec {
    pub kind: TargeterKind,
    #[serde(default)]
    pub bone_name: Option<String>,
    #[serde(default)]
    pub offset: [f32; 3],
    #[serde(default)]
    pub forward_offset: f32,
    #[serde(default)]
    pub radius: f32,
    #[serde(default)]
    pub points: u32,
}

impl Default for TargeterSpec {
    fn default() -> Self {
        Self {
            kind: TargeterKind::SelfOrigin,
            bone_name: None,
            offset: [0.0, 1.0, 0.0],
            forward_offset: 0.0,
            radius: 3.0,
            points: 16,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TargeterKind {
    SelfOrigin,
    Forward,
    Origin,
    Target,
    Ring,
    PlayersInRadius,
    ModelPart,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ParticleShape {
    Point,
    Line,
    Ring,
    Sphere,
    Spiral,
    Helix,
    Bezier,
    Orbital,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum ParticleSprite {
    #[default]
    Dust,
    Flame,
    SoulFlame,
    Sweep,
    Crit,
    Spark,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum HitboxShape {
    Sphere,
    Cylinder,
    Cone,
    Box,
}

fn default_lifetime() -> u32 {
    8
}

/// Dữ liệu chi tiết cho từng loại clip trên Timeline.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case", rename_all_fields = "camelCase")]
pub enum ClipPayload {
    ModelAnimation {
        state_name: String,
        speed: f32,
        lerp_in: f32,
        lerp_out: f32,
    },
    Particle {
        shape: ParticleShape,
        particle_id: String,
        #[serde(default)]
        sprite: ParticleSprite,
        color_hex: String,
        size: f32,
        count: u32,
        radius: f32,
        height: f32,
        speed: f32,
        #[serde(default = "default_lifetime")]
        lifetime_ticks: u32,
        #[serde(default)]
        gravity: f32,
    },
    Projectile {
        velocity: f32,
        gravity: f32,
        hit_radius: f32,
        trail_color_hex: String,
        damage: f32,
        #[serde(default)]
        on_hit_radius: f32,
    },
    Hitbox {
        shape: HitboxShape,
        radius: f32,
        height: f32,
        angle_deg: f32,
        box_size: [f32; 3],
        damage: f32,
        color_hex: String,
    },
    Sound {
        sound_id: String,
        volume: f32,
        pitch: f32,
    },
    SubSkill {
        skill_ref: String,
        repeat_count: u32,
        repeat_interval_ticks: u32,
    },
    CustomMarker {
        raw_line: String,
        mechanic_name: String,
        #[serde(default)]
        params: BTreeMap<String, String>,
    },
}

/// Định dạng Live Capture `.pfsim` (chuẩn bị sẵn cho v2 Server Recorder & Replay Mode).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PfsimCaptureTrace {
    pub format_version: u32,
    pub tps: u32,
    pub source: String,
    pub skill_name: String,
    pub frames: Vec<TickFrame>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TickFrame {
    pub tick: u32,
    #[serde(default)]
    pub bone_transforms: Vec<BoneTransformEvent>,
    #[serde(default)]
    pub particles: Vec<ParticleSpawnEvent>,
    #[serde(default)]
    pub hitboxes: Vec<HitboxSampleEvent>,
    #[serde(default)]
    pub sounds: Vec<String>,
    #[serde(default)]
    pub markers: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoneTransformEvent {
    pub bone_name: String,
    pub position: [f32; 3],
    pub rotation_deg: [f32; 3],
    pub scale: [f32; 3],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParticleSpawnEvent {
    pub particle_id: String,
    pub position: [f32; 3],
    pub velocity: [f32; 3],
    pub color_hex: String,
    pub size: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HitboxSampleEvent {
    pub shape: HitboxShape,
    pub origin: [f32; 3],
    pub radius: f32,
    pub hit_dummy: bool,
    pub damage: f32,
}

/// Kết quả mô phỏng va chạm 20 TPS không cần GUI (phục vụ kiểm thử tự động & AI MCP Server).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimulationHitEvent {
    pub tick: u32,
    pub clip_id: String,
    pub clip_name: String,
    pub damage: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillSimulationSummary {
    pub skill_id: String,
    pub duration_ticks: u32,
    pub dummy_position: [f32; 3],
    pub total_hit_ticks: usize,
    pub unique_clips_hit: Vec<String>,
    pub total_damage_if_once_per_clip: f32,
    pub hit_events: Vec<SimulationHitEvent>,
}

/// Chạy mô phỏng kiểm thử va chạm 20 TPS cho toàn bộ kỹ năng trên Rust lõi.
pub fn simulate_skill_hits(skill: &SkillDocument, dummy: &DummyConfig) -> SkillSimulationSummary {
    let mut hit_events = Vec::new();
    let mut unique_clips = Vec::new();
    let mut total_damage_once = 0.0f32;

    if !dummy.enabled {
        return SkillSimulationSummary {
            skill_id: skill.id.clone(),
            duration_ticks: skill.duration_ticks,
            dummy_position: dummy.position,
            total_hit_ticks: 0,
            unique_clips_hit: unique_clips,
            total_damage_if_once_per_clip: 0.0,
            hit_events,
        };
    }

    for tick in 0..=skill.duration_ticks {
        let t_sec = tick as f32 / MINECRAFT_TPS as f32;
        let d_pos = [
            dummy.position[0]
                + if dummy.patrol_speed.abs() > 0.001 {
                    (t_sec * dummy.patrol_speed).sin() * dummy.patrol_radius
                } else {
                    0.0
                },
            dummy.position[1],
            dummy.position[2],
        ];
        let half_w = dummy.hitbox_width * 0.5;
        let d_min = [d_pos[0] - half_w, d_pos[1], d_pos[2] - half_w];
        let d_max = [d_pos[0] + half_w, d_pos[1] + dummy.hitbox_height, d_pos[2] + half_w];

        for track in &skill.tracks {
            if track.muted || !track.visible {
                continue;
            }
            for clip in &track.clips {
                let end = clip.start_tick + clip.duration_ticks.max(1);
                if tick < clip.start_tick || tick > end {
                    continue;
                }

                let origin = resolve_origin(&clip.targeter, d_pos);
                let hit_dmg = match &clip.payload {
                    ClipPayload::Hitbox {
                        shape,
                        radius,
                        height,
                        angle_deg,
                        box_size,
                        damage,
                        ..
                    } => {
                        let yaw_rad = clip.rotation_deg[1].to_radians();
                        let is_hit = test_hitbox_aabb(
                            *shape,
                            origin,
                            *radius,
                            *height,
                            *angle_deg,
                            *box_size,
                            yaw_rad,
                            d_pos,
                            d_min,
                            d_max,
                            dummy.hitbox_width,
                        );
                        if is_hit { Some(*damage) } else { None }
                    }
                    ClipPayload::Projectile {
                        velocity,
                        gravity,
                        hit_radius,
                        damage,
                        ..
                    } => {
                        let dt = (tick - clip.start_tick) as f32 / MINECRAFT_TPS as f32;
                        let yaw = clip.rotation_deg[1].to_radians();
                        let pitch = clip.rotation_deg[0].to_radians();
                        let dir_x = yaw.sin() * pitch.cos();
                        let dir_y = -pitch.sin();
                        let dir_z = yaw.cos() * pitch.cos();
                        let px = origin[0] + dir_x * velocity * dt;
                        let py = (origin[1] + dir_y * velocity * dt - 0.5 * gravity * 9.8 * dt * dt)
                            .max(0.12);
                        let pz = origin[2] + dir_z * velocity * dt;
                        let cx = px.clamp(d_min[0], d_max[0]);
                        let cy = py.clamp(d_min[1], d_max[1]);
                        let cz = pz.clamp(d_min[2], d_max[2]);
                        let dist = ((cx - px).powi(2) + (cy - py).powi(2) + (cz - pz).powi(2)).sqrt();
                        if dist <= *hit_radius { Some(*damage) } else { None }
                    }
                    _ => None,
                };

                if let Some(dmg) = hit_dmg {
                    if !unique_clips.contains(&clip.id) {
                        unique_clips.push(clip.id.clone());
                        total_damage_once += dmg;
                    }
                    hit_events.push(SimulationHitEvent {
                        tick,
                        clip_id: clip.id.clone(),
                        clip_name: clip.name.clone(),
                        damage: dmg,
                    });
                }
            }
        }
    }

    SkillSimulationSummary {
        skill_id: skill.id.clone(),
        duration_ticks: skill.duration_ticks,
        dummy_position: dummy.position,
        total_hit_ticks: hit_events.len(),
        unique_clips_hit: unique_clips,
        total_damage_if_once_per_clip: total_damage_once,
        hit_events,
    }
}

fn resolve_origin(t: &TargeterSpec, dummy_pos: [f32; 3]) -> [f32; 3] {
    let mut base = [0.0f32; 3];
    match t.kind {
        TargeterKind::Target => base = dummy_pos,
        TargeterKind::Forward => base[2] = t.forward_offset,
        _ => {}
    }
    [base[0] + t.offset[0], base[1] + t.offset[1], base[2] + t.offset[2]]
}

#[allow(clippy::too_many_arguments)]
fn test_hitbox_aabb(
    shape: HitboxShape,
    origin: [f32; 3],
    radius: f32,
    height: f32,
    angle_deg: f32,
    box_size: [f32; 3],
    yaw_rad: f32,
    dummy_pos: [f32; 3],
    d_min: [f32; 3],
    d_max: [f32; 3],
    dummy_w: f32,
) -> bool {
    let cx = origin[0].clamp(d_min[0], d_max[0]);
    let cy = origin[1].clamp(d_min[1], d_max[1]);
    let cz = origin[2].clamp(d_min[2], d_max[2]);
    match shape {
        HitboxShape::Sphere => {
            ((cx - origin[0]).powi(2) + (cy - origin[1]).powi(2) + (cz - origin[2]).powi(2)).sqrt()
                <= radius
        }
        HitboxShape::Cylinder => {
            let h = height.max(0.2);
            let y_ok = d_max[1] >= origin[1] - h * 0.5 && d_min[1] <= origin[1] + h * 0.5;
            y_ok && ((cx - origin[0]).powi(2) + (cz - origin[2]).powi(2)).sqrt() <= radius
        }
        HitboxShape::Box => {
            d_max[0] >= origin[0] - box_size[0] * 0.5
                && d_min[0] <= origin[0] + box_size[0] * 0.5
                && d_max[1] >= origin[1] - box_size[1] * 0.5
                && d_min[1] <= origin[1] + box_size[1] * 0.5
                && d_max[2] >= origin[2] - box_size[2] * 0.5
                && d_min[2] <= origin[2] + box_size[2] * 0.5
        }
        HitboxShape::Cone => {
            let h = height.max(0.2);
            let y_ok = d_max[1] >= origin[1] - h * 0.5 && d_min[1] <= origin[1] + h * 0.5;
            let dx = dummy_pos[0] - origin[0];
            let dz = dummy_pos[2] - origin[2];
            let dist = (dx * dx + dz * dz).sqrt();
            if !y_ok || dist > radius + dummy_w * 0.5 {
                return false;
            }
            if dist < 0.001 {
                return true;
            }
            let half = angle_deg.clamp(5.0, 360.0).to_radians() * 0.5;
            let mut diff = dx.atan2(dz) - yaw_rad;
            while diff > std::f32::consts::PI {
                diff -= std::f32::consts::TAU;
            }
            while diff < -std::f32::consts::PI {
                diff += std::f32::consts::TAU;
            }
            diff.abs() <= half + 0.08
        }
    }
}

/// Tạo kỹ năng mẫu ban đầu để người dùng thử nghiệm ngay khi mở ứng dụng.
pub fn create_demo_skill() -> SkillDocument {
    SkillDocument {
        id: "boss_slash_demo".to_string(),
        name: "Nhát Chém Ngọc Lục Bảo (Mẫu)".to_string(),
        duration_ticks: 60,
        loop_playback: true,
        tracks: vec![
            SkillTrack {
                id: "trk_anim".to_string(),
                name: "Hoạt ảnh Boss".to_string(),
                kind: TrackKind::ModelAnimation,
                muted: false,
                locked: false,
                visible: true,
                clips: vec![TrackClip {
                    id: "clip_anim_1".to_string(),
                    name: "attack_slash".to_string(),
                    start_tick: 0,
                    duration_ticks: 30,
                    rotation_deg: [0.0, 0.0, 0.0],
                    repeat_count: 0,
                    repeat_interval_ticks: 0,
                    targeter: TargeterSpec::default(),
                    payload: ClipPayload::ModelAnimation {
                        state_name: "attack_slash".to_string(),
                        speed: 1.0,
                        lerp_in: 0.1,
                        lerp_out: 0.2,
                    },
                }],
            },
            SkillTrack {
                id: "trk_particle".to_string(),
                name: "Vòng Tụ Lực (Ring)".to_string(),
                kind: TrackKind::Particle,
                muted: false,
                locked: false,
                visible: true,
                clips: vec![TrackClip {
                    id: "clip_part_1".to_string(),
                    name: "Tụ năng lượng".to_string(),
                    start_tick: 4,
                    duration_ticks: 24,
                    rotation_deg: [0.0, 0.0, 12.0],
                    repeat_count: 0,
                    repeat_interval_ticks: 0,
                    targeter: TargeterSpec {
                        kind: TargeterKind::SelfOrigin,
                        offset: [0.0, 0.35, 0.0],
                        ..TargeterSpec::default()
                    },
                    payload: ClipPayload::Particle {
                        shape: ParticleShape::Ring,
                        particle_id: "reddust".to_string(),
                        sprite: ParticleSprite::Spark,
                        color_hex: "#10b981".to_string(),
                        size: 1.0,
                        count: 32,
                        radius: 2.4,
                        height: 0.3,
                        speed: 0.06,
                        lifetime_ticks: 8,
                        gravity: 0.0,
                    },
                }],
            },
            SkillTrack {
                id: "trk_hitbox".to_string(),
                name: "Vùng Chém Hình Nón (Cone)".to_string(),
                kind: TrackKind::Hitbox,
                muted: false,
                locked: false,
                visible: true,
                clips: vec![TrackClip {
                    id: "clip_hit_1".to_string(),
                    name: "Sát thương chém trước".to_string(),
                    start_tick: 16,
                    duration_ticks: 10,
                    rotation_deg: [0.0, 0.0, 0.0],
                    repeat_count: 0,
                    repeat_interval_ticks: 0,
                    targeter: TargeterSpec {
                        kind: TargeterKind::Forward,
                        offset: [0.0, 1.0, 0.0],
                        forward_offset: 1.0,
                        ..TargeterSpec::default()
                    },
                    payload: ClipPayload::Hitbox {
                        shape: HitboxShape::Cone,
                        radius: 4.5,
                        height: 2.0,
                        angle_deg: 75.0,
                        box_size: [2.0, 2.0, 2.0],
                        damage: 14.0,
                        color_hex: "#f59e0b".to_string(),
                    },
                }],
            },
            SkillTrack {
                id: "trk_sound".to_string(),
                name: "Âm thanh & Mốc thời gian".to_string(),
                kind: TrackKind::TimingSound,
                muted: false,
                locked: false,
                visible: true,
                clips: vec![TrackClip {
                    id: "clip_snd_1".to_string(),
                    name: "entity.player.attack.sweep".to_string(),
                    start_tick: 16,
                    duration_ticks: 4,
                    rotation_deg: [0.0, 0.0, 0.0],
                    repeat_count: 0,
                    repeat_interval_ticks: 0,
                    targeter: TargeterSpec::default(),
                    payload: ClipPayload::Sound {
                        sound_id: "entity.player.attack.sweep".to_string(),
                        volume: 1.0,
                        pitch: 0.85,
                    },
                }],
            },
        ],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn demo_skill_hits_default_dummy() {
        let skill = create_demo_skill();
        let dummy = DummyConfig::default();
        let report = simulate_skill_hits(&skill, &dummy);
        assert!(report.total_hit_ticks > 0);
        assert_eq!(report.total_damage_if_once_per_clip, 14.0);
    }
}
