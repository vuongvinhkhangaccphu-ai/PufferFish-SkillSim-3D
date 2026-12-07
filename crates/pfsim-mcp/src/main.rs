//! PufferFish SkillSim 3D — MCP Server (Model Context Protocol, JSON-RPC 2.0 over stdio).
//!
//! Kết nối trực tiếp tới ứng dụng desktop đang chạy trên `127.0.0.1:47291` để AI Agent
//! (Cursor, Claude Code, Antigravity, Codex...) sửa kỹ năng 3D & Timeline theo thời gian thực,
//! đồng thời tự chuyển sang chế độ headless (đọc/ghi thư mục dự án mở) khi GUI không bật.

use pfsim_ir::{
    create_demo_skill, simulate_skill_hits, AnimationPreset, ClipPayload, DummyConfig,
    ExportTarget, HitboxShape, ParticleShape, ParticleSprite, ProjectManifest, SkillDocument,
    SkillTrack, TargeterKind, TargeterSpec, TrackClip, TrackKind,
};
use pfsim_model::scan_pack_directory;
use pfsim_mythic::export_skill;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::{self, BufRead, Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::time::Duration;

const PROTOCOL_VERSION: &str = "2024-11-05";
const DEFAULT_PORT: u16 = 47291;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BridgeSnapshot {
    project_dir: Option<String>,
    manifest: ProjectManifest,
    active_skill: SkillDocument,
    model_name: Option<String>,
    bone_names: Vec<String>,
    animation_names: Vec<String>,
    current_tick: f32,
}

struct McpServer {
    port: u16,
    fallback_project: Option<PathBuf>,
    local_state: BridgeSnapshot,
}

impl McpServer {
    fn new(port: u16, fallback_project: Option<PathBuf>) -> Self {
        let mut local_state = BridgeSnapshot {
            project_dir: fallback_project.as_ref().map(|p| p.to_string_lossy().to_string()),
            manifest: ProjectManifest::default(),
            active_skill: create_demo_skill(),
            model_name: None,
            bone_names: Vec::new(),
            animation_names: Vec::new(),
            current_tick: 16.0,
        };

        if let Some(ref dir) = fallback_project {
            if let Ok(raw) = fs::read_to_string(dir.join("project.pfsim.json")) {
                if let Ok(manifest) = serde_json::from_str::<ProjectManifest>(&raw) {
                    if let Some(first_skill) = manifest.skill_files.first() {
                        if let Ok(sraw) = fs::read_to_string(dir.join(first_skill)) {
                            if let Ok(skill) = serde_json::from_str::<SkillDocument>(&sraw) {
                                local_state.active_skill = skill;
                            }
                        }
                    }
                    local_state.manifest = manifest;
                }
            }
        }

        Self {
            port,
            fallback_project,
            local_state,
        }
    }

    fn http_request(&self, method: &str, path: &str, body: Option<&str>) -> Option<String> {
        let addr = format!("127.0.0.1:{}", self.port);
        let mut stream = TcpStream::connect_timeout(
            &addr.parse().ok()?,
            Duration::from_millis(250),
        )
        .ok()?;
        let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
        let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));

        let body_bytes = body.unwrap_or("").as_bytes();
        let req = format!(
            "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            self.port,
            body_bytes.len()
        );
        stream.write_all(req.as_bytes()).ok()?;
        if !body_bytes.is_empty() {
            stream.write_all(body_bytes).ok()?;
        }
        stream.flush().ok()?;

        let mut resp = Vec::new();
        stream.read_to_end(&mut resp).ok()?;
        let header_end = resp.windows(4).position(|w| w == b"\r\n\r\n")?;
        let body_str = String::from_utf8_lossy(&resp[header_end + 4..]).to_string();
        Some(body_str)
    }

    fn fetch_snapshot(&mut self) -> (BridgeSnapshot, bool) {
        if let Some(body) = self.http_request("GET", "/state", None) {
            if let Ok(snap) = serde_json::from_str::<BridgeSnapshot>(&body) {
                self.local_state = snap.clone();
                return (snap, true);
            }
        }
        (self.local_state.clone(), false)
    }

    fn push_skill_update(&mut self, skill: SkillDocument, dummy: Option<DummyConfig>) -> bool {
        self.local_state.active_skill = skill.clone();
        if let Some(ref d) = dummy {
            self.local_state.manifest.dummy = d.clone();
        }
        let payload = json!({
            "activeSkill": skill,
            "dummy": dummy,
        })
        .to_string();
        self.http_request("POST", "/skill", Some(&payload)).is_some()
    }

    fn handle_jsonrpc(&mut self, msg: &Value) -> Option<Value> {
        let id = msg.get("id").cloned();
        let method = msg.get("method").and_then(|v| v.as_str()).unwrap_or("");
        let params = msg.get("params").cloned().unwrap_or(Value::Null);

        // Notifications (không có `id`) không trả về response
        if id.is_none() {
            return None;
        }
        let id = id.unwrap();

        let result = match method {
            "initialize" => Ok(json!({
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {
                    "tools": { "listChanged": false },
                    "resources": { "subscribe": false, "listChanged": false }
                },
                "serverInfo": {
                    "name": "pufferfish-skillsim-3d-mcp",
                    "version": env!("CARGO_PKG_VERSION")
                },
                "instructions": "MCP Server điều khiển trực tiếp PufferFish SkillSim 3D. Hãy gọi get_workspace_state trước để xem các track, clip, xương .bbmodel và vị trí Dummy hiện tại; dùng simulate_skill_hits để kiểm tra kỹ năng có đánh trúng Dummy hay không."
            })),
            "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({ "tools": list_tool_definitions() })),
            "tools/call" => self.call_tool(&params),
            "resources/list" => Ok(json!({
                "resources": [
                    {
                        "uri": "pfsim://workspace/state",
                        "name": "Trạng thái Workspace SkillSim 3D",
                        "description": "JSON toàn bộ kỹ năng, track, clip, Dummy và xương .bbmodel đang mở",
                        "mimeType": "application/json"
                    },
                    {
                        "uri": "pfsim://workspace/yaml",
                        "name": "Mã MythicMobs YAML trực tiếp",
                        "description": "Bản xuất MythicMobs 5.x YAML của kỹ năng đang mở",
                        "mimeType": "text/yaml"
                    }
                ]
            })),
            "resources/read" => self.read_resource(&params),
            _ => Err((-32601, format!("Phương thức không được hỗ trợ: {method}"))),
        };

        match result {
            Ok(res) => Some(json!({ "jsonrpc": "2.0", "id": id, "result": res })),
            Err((code, message)) => Some(json!({
                "jsonrpc": "2.0",
                "id": id,
                "error": { "code": code, "message": message }
            })),
        }
    }

    fn read_resource(&mut self, params: &Value) -> Result<Value, (i32, String)> {
        let uri = params
            .get("uri")
            .and_then(|v| v.as_str())
            .ok_or((-32602, "Thiếu tham số uri".to_string()))?;
        let (snap, _) = self.fetch_snapshot();

        match uri {
            "pfsim://workspace/state" => Ok(json!({
                "contents": [{
                    "uri": uri,
                    "mimeType": "application/json",
                    "text": serde_json::to_string_pretty(&snap).unwrap_or_default()
                }]
            })),
            "pfsim://workspace/yaml" => {
                let res = export_skill(
                    &snap.active_skill,
                    snap.manifest.export_target,
                    snap.manifest.animation_preset,
                );
                Ok(json!({
                    "contents": [{
                        "uri": uri,
                        "mimeType": "text/yaml",
                        "text": res.content
                    }]
                }))
            }
            _ => Err((-32602, format!("Resource không tồn tại: {uri}"))),
        }
    }

    fn call_tool(&mut self, params: &Value) -> Result<Value, (i32, String)> {
        let name = params
            .get("name")
            .and_then(|v| v.as_str())
            .ok_or((-32602, "Thiếu tên tool".to_string()))?;
        let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));

        let output_value = match name {
            "get_workspace_state" => {
                let (snap, live) = self.fetch_snapshot();
                json!({ "connectedToLiveGui": live, "workspace": snap })
            }
            "list_model_bones_and_animations" => {
                let (snap, live) = self.fetch_snapshot();
                json!({
                    "connectedToLiveGui": live,
                    "modelName": snap.model_name,
                    "boneNames": snap.bone_names,
                    "animationNames": snap.animation_names
                })
            }
            "add_effect_preset" => {
                let (mut snap, _) = self.fetch_snapshot();
                let preset = args
                    .get("preset")
                    .and_then(|v| v.as_str())
                    .unwrap_or("aoe-ring");
                let start_tick = args
                    .get("startTick")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(snap.current_tick.max(0.0) as u64) as u32;

                let (kind, trk_name, clip) = build_mcp_preset(preset, start_tick);
                let clip_id = clip.id.clone();
                let track_id = format!("trk_ai_{}_{}", preset.replace('-', "_"), snap.active_skill.tracks.len() + 1);
                let end_tick = clip.start_tick + clip.duration_ticks;
                if end_tick > snap.active_skill.duration_ticks {
                    snap.active_skill.duration_ticks = ((end_tick + 9) / 10) * 10;
                }
                snap.active_skill.tracks.push(SkillTrack {
                    id: track_id.clone(),
                    name: trk_name,
                    kind,
                    muted: false,
                    locked: false,
                    visible: true,
                    clips: vec![clip],
                });
                let live = self.push_skill_update(snap.active_skill, None);
                json!({ "ok": true, "syncedToLiveGui": live, "trackId": track_id, "clipId": clip_id })
            }
            "upsert_clip" => {
                let (mut snap, _) = self.fetch_snapshot();
                let track_kind: TrackKind = args
                    .get("trackKind")
                    .cloned()
                    .and_then(|v| serde_json::from_value(v).ok())
                    .unwrap_or(TrackKind::Particle);
                let track_name = args
                    .get("trackName")
                    .and_then(|v| v.as_str())
                    .unwrap_or("AI Track")
                    .to_string();
                let clip_val = args
                    .get("clip")
                    .ok_or((-32602, "Thiếu đối tượng `clip`".to_string()))?;
                let clip: TrackClip = serde_json::from_value(clip_val.clone())
                    .map_err(|e| (-32602, format!("Sai định dạng TrackClip: {e}")))?;

                let clip_id = clip.id.clone();
                let end_tick = clip.start_tick + clip.duration_ticks;
                if end_tick > snap.active_skill.duration_ticks {
                    snap.active_skill.duration_ticks = ((end_tick + 9) / 10) * 10;
                }

                let mut updated = false;
                for trk in &mut snap.active_skill.tracks {
                    if let Some(existing) = trk.clips.iter_mut().find(|c| c.id == clip_id) {
                        *existing = clip.clone();
                        updated = true;
                        break;
                    }
                }
                if !updated {
                    let track_id = format!("trk_ai_{}", snap.active_skill.tracks.len() + 1);
                    snap.active_skill.tracks.push(SkillTrack {
                        id: track_id,
                        name: track_name,
                        kind: track_kind,
                        muted: false,
                        locked: false,
                        visible: true,
                        clips: vec![clip],
                    });
                }
                let live = self.push_skill_update(snap.active_skill, None);
                json!({ "ok": true, "updated": updated, "clipId": clip_id, "syncedToLiveGui": live })
            }
            "delete_clip" => {
                let (mut snap, _) = self.fetch_snapshot();
                let clip_id = args
                    .get("clipId")
                    .and_then(|v| v.as_str())
                    .ok_or((-32602, "Thiếu `clipId`".to_string()))?;
                let mut removed = false;
                for trk in &mut snap.active_skill.tracks {
                    let before = trk.clips.len();
                    trk.clips.retain(|c| c.id != clip_id);
                    if trk.clips.len() < before {
                        removed = true;
                    }
                }
                snap.active_skill.tracks.retain(|t| !t.clips.is_empty());
                let live = self.push_skill_update(snap.active_skill, None);
                json!({ "ok": true, "removed": removed, "syncedToLiveGui": live })
            }
            "set_dummy_config" => {
                let (mut snap, _) = self.fetch_snapshot();
                if let Some(en) = args.get("enabled").and_then(|v| v.as_bool()) {
                    snap.manifest.dummy.enabled = en;
                }
                if let Some(pos) = args.get("position").and_then(|v| v.as_array()) {
                    if pos.len() >= 3 {
                        snap.manifest.dummy.position = [
                            pos[0].as_f64().unwrap_or(0.0) as f32,
                            pos[1].as_f64().unwrap_or(0.0) as f32,
                            pos[2].as_f64().unwrap_or(4.0) as f32,
                        ];
                    }
                }
                if let Some(ps) = args.get("patrolSpeed").and_then(|v| v.as_f64()) {
                    snap.manifest.dummy.patrol_speed = ps as f32;
                }
                let dummy = snap.manifest.dummy.clone();
                let live = self.push_skill_update(snap.active_skill, Some(dummy.clone()));
                json!({ "ok": true, "dummy": dummy, "syncedToLiveGui": live })
            }
            "simulate_skill_hits" => {
                let (snap, live) = self.fetch_snapshot();
                let report = simulate_skill_hits(&snap.active_skill, &snap.manifest.dummy);
                json!({ "connectedToLiveGui": live, "simulation": report })
            }
            "export_skill_code" => {
                let (snap, _) = self.fetch_snapshot();
                let target: ExportTarget = args
                    .get("target")
                    .cloned()
                    .and_then(|v| serde_json::from_value(v).ok())
                    .unwrap_or(snap.manifest.export_target);
                let preset: AnimationPreset = args
                    .get("preset")
                    .cloned()
                    .and_then(|v| serde_json::from_value(v).ok())
                    .unwrap_or(snap.manifest.animation_preset);
                let exported = export_skill(&snap.active_skill, target, preset);
                serde_json::to_value(exported).unwrap_or(Value::Null)
            }
            "seek_timeline" => {
                let tick = args.get("tick").and_then(|v| v.as_f64()).unwrap_or(0.0) as f32;
                let playing = args.get("playing").and_then(|v| v.as_bool());
                let body = json!({ "tick": tick, "playing": playing }).to_string();
                let live = self.http_request("POST", "/seek", Some(&body)).is_some();
                json!({ "ok": true, "tick": tick, "playing": playing, "syncedToLiveGui": live })
            }
            "scan_pack_directory" => {
                let dir = args
                    .get("dirPath")
                    .and_then(|v| v.as_str())
                    .ok_or((-32602, "Thiếu `dirPath`".to_string()))?;
                let assets = scan_pack_directory(&PathBuf::from(dir));
                json!({ "count": assets.len(), "assets": assets })
            }
            "save_project_dir" => {
                let (mut snap, _) = self.fetch_snapshot();
                let dir_str = args
                    .get("dirPath")
                    .and_then(|v| v.as_str())
                    .map(String::from)
                    .or(snap.project_dir.clone())
                    .or_else(|| {
                        self.fallback_project
                            .as_ref()
                            .map(|p| p.to_string_lossy().to_string())
                    })
                    .ok_or((-32602, "Thiếu `dirPath` và chưa có thư mục dự án đang mở".to_string()))?;
                let root = PathBuf::from(&dir_str);
                fs::create_dir_all(root.join("skills"))
                    .map_err(|e| (-32000, format!("Không thể tạo thư mục skills/: {e}")))?;
                let rel = format!("skills/{}.json", snap.active_skill.id);
                if !snap.manifest.skill_files.contains(&rel) {
                    snap.manifest.skill_files.push(rel.clone());
                }
                snap.manifest.active_skill_id = Some(snap.active_skill.id.clone());
                fs::write(
                    root.join("project.pfsim.json"),
                    serde_json::to_string_pretty(&snap.manifest).unwrap_or_default(),
                )
                .map_err(|e| (-32000, format!("Lỗi ghi project.pfsim.json: {e}")))?;
                fs::write(
                    root.join(&rel),
                    serde_json::to_string_pretty(&snap.active_skill).unwrap_or_default(),
                )
                .map_err(|e| (-32000, format!("Lỗi ghi {rel}: {e}")))?;
                json!({ "ok": true, "savedDir": dir_str, "skillFile": rel })
            }
            _ => return Err((-32602, format!("Tool không tồn tại: {name}"))),
        };

        Ok(json!({
            "content": [{
                "type": "text",
                "text": serde_json::to_string_pretty(&output_value).unwrap_or_default()
            }]
        }))
    }
}

fn build_mcp_preset(preset: &str, start_tick: u32) -> (TrackKind, String, TrackClip) {
    let id = format!("clip_ai_{}_{start_tick}", preset.replace('-', "_"));
    match preset {
        "cone-slash" => (
            TrackKind::Hitbox,
            "Chém quạt (AI)".to_string(),
            TrackClip {
                id,
                name: "Chém quạt 75°".to_string(),
                start_tick,
                duration_ticks: 10,
                rotation_deg: [0.0, 0.0, 0.0],
                repeat_count: 0,
                repeat_interval_ticks: 0,
                targeter: TargeterSpec {
                    kind: TargeterKind::Forward,
                    offset: [0.0, 1.0, 0.0],
                    forward_offset: 0.8,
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
            },
        ),
        "beam-line" => (
            TrackKind::Particle,
            "Tia năng lượng (AI)".to_string(),
            TrackClip {
                id,
                name: "Beam 6 block".to_string(),
                start_tick,
                duration_ticks: 14,
                rotation_deg: [0.0, 0.0, 0.0],
                repeat_count: 0,
                repeat_interval_ticks: 0,
                targeter: TargeterSpec {
                    kind: TargeterKind::Forward,
                    offset: [0.0, 1.3, 0.0],
                    forward_offset: 0.5,
                    ..TargeterSpec::default()
                },
                payload: ClipPayload::Particle {
                    shape: ParticleShape::Line,
                    particle_id: "soul_fire_flame".to_string(),
                    sprite: ParticleSprite::SoulFlame,
                    color_hex: "#38bdf8".to_string(),
                    size: 1.1,
                    count: 42,
                    radius: 6.0,
                    height: 0.1,
                    speed: 0.04,
                    lifetime_ticks: 6,
                    gravity: 0.0,
                },
            },
        ),
        "helix" => (
            TrackKind::Particle,
            "Cột xoắn ốc (AI)".to_string(),
            TrackClip {
                id,
                name: "Helix lửa".to_string(),
                start_tick,
                duration_ticks: 24,
                rotation_deg: [0.0, 0.0, 0.0],
                repeat_count: 0,
                repeat_interval_ticks: 0,
                targeter: TargeterSpec::default(),
                payload: ClipPayload::Particle {
                    shape: ParticleShape::Helix,
                    particle_id: "flame".to_string(),
                    sprite: ParticleSprite::Flame,
                    color_hex: "#ff7b00".to_string(),
                    size: 1.1,
                    count: 52,
                    radius: 1.8,
                    height: 3.6,
                    speed: 0.06,
                    lifetime_ticks: 8,
                    gravity: 0.0,
                },
            },
        ),
        "projectile" => (
            TrackKind::Projectile,
            "Đạn bay (AI)".to_string(),
            TrackClip {
                id,
                name: "Cầu năng lượng".to_string(),
                start_tick,
                duration_ticks: 24,
                rotation_deg: [0.0, 0.0, 0.0],
                repeat_count: 0,
                repeat_interval_ticks: 0,
                targeter: TargeterSpec {
                    kind: TargeterKind::Forward,
                    offset: [0.0, 1.35, 0.0],
                    forward_offset: 0.6,
                    ..TargeterSpec::default()
                },
                payload: ClipPayload::Projectile {
                    velocity: 10.0,
                    gravity: 0.15,
                    hit_radius: 0.65,
                    trail_color_hex: "#f43f5e".to_string(),
                    damage: 14.0,
                    on_hit_radius: 1.5,
                },
            },
        ),
        _ => (
            TrackKind::Particle,
            "Vòng nổ AoE (AI)".to_string(),
            TrackClip {
                id,
                name: "Vòng Ngọc Lục Bảo".to_string(),
                start_tick,
                duration_ticks: 20,
                rotation_deg: [0.0, 0.0, 0.0],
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
                    size: 1.1,
                    count: 36,
                    radius: 3.0,
                    height: 0.3,
                    speed: 0.05,
                    lifetime_ticks: 8,
                    gravity: 0.0,
                },
            },
        ),
    }
}

fn list_tool_definitions() -> Vec<Value> {
    vec![
        json!({
            "name": "get_workspace_state",
            "description": "Đọc toàn bộ trạng thái hiện tại của PufferFish SkillSim 3D (kỹ năng đang mở, các track/clip, vị trí Dummy, danh sách xương/animation .bbmodel).",
            "inputSchema": { "type": "object", "properties": {} }
        }),
        json!({
            "name": "list_model_bones_and_animations",
            "description": "Liệt kê chính xác tên xương/locator (@ModelPart) và tên animation từ file .bbmodel đang nạp trong Viewport 3D.",
            "inputSchema": { "type": "object", "properties": {} }
        }),
        json!({
            "name": "add_effect_preset",
            "description": "Thêm nhanh 1 hiệu ứng mẫu vào Timeline & Viewport 3D (cone-slash, aoe-ring, beam-line, helix, projectile).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "preset": { "type": "string", "enum": ["cone-slash", "aoe-ring", "beam-line", "helix", "projectile"] },
                    "startTick": { "type": "integer", "minimum": 0 }
                },
                "required": ["preset"]
            }
        }),
        json!({
            "name": "upsert_clip",
            "description": "Tạo mới hoặc cập nhật chi tiết 1 TrackClip (gồm startTick, durationTicks, rotationDeg [pitch,yaw,roll], repeatCount, targeter và payload particle/hitbox/projectile/model-animation).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "trackKind": { "type": "string", "enum": ["model-animation", "particle", "projectile", "hitbox", "timing-sound", "custom-marker"] },
                    "trackName": { "type": "string" },
                    "clip": { "type": "object" }
                },
                "required": ["clip"]
            }
        }),
        json!({
            "name": "delete_clip",
            "description": "Xóa một clip khỏi Timeline theo clipId.",
            "inputSchema": {
                "type": "object",
                "properties": { "clipId": { "type": "string" } },
                "required": ["clipId"]
            }
        }),
        json!({
            "name": "set_dummy_config",
            "description": "Di chuyển, bật/tắt hoặc cho Dummy mục tiêu (0.6 × 1.8) di chuyển tuần tra để kiểm thử va chạm.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "enabled": { "type": "boolean" },
                    "position": { "type": "array", "items": { "type": "number" }, "minItems": 3, "maxItems": 3 },
                    "patrolSpeed": { "type": "number" }
                }
            }
        }),
        json!({
            "name": "simulate_skill_hits",
            "description": "Chạy mô phỏng va chạm 20 TPS cho toàn bộ kỹ năng để kiểm tra chính xác kỹ năng đánh trúng Dummy ở những tick nào và tổng sát thương bao nhiêu.",
            "inputSchema": { "type": "object", "properties": {} }
        }),
        json!({
            "name": "export_skill_code",
            "description": "Xuất mã sạch chuẩn cho MythicMobs 5.x, MythicMobs 4.x hoặc Vanilla Datapack (.mcfunction).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "target": { "type": "string", "enum": ["mythic-mobs5", "mythic-mobs4", "vanilla-datapack"] },
                    "preset": { "type": "string", "enum": ["model-engine4", "model-engine3", "better-model", "items-adder", "nexo"] }
                }
            }
        }),
        json!({
            "name": "seek_timeline",
            "description": "Nhảy playhead của ứng dụng 3D tới 1 tick cụ thể hoặc bật/tắt Play để người dùng xem ngay hiệu ứng AI vừa chỉnh.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "tick": { "type": "number", "minimum": 0 },
                    "playing": { "type": "boolean" }
                },
                "required": ["tick"]
            }
        }),
        json!({
            "name": "scan_pack_directory",
            "description": "Quét thư mục ModelEngine/blueprints, ItemsAdder, Nexo, MythicMobs/Skills để liệt kê danh sách .bbmodel và .yml.",
            "inputSchema": {
                "type": "object",
                "properties": { "dirPath": { "type": "string" } },
                "required": ["dirPath"]
            }
        }),
        json!({
            "name": "save_project_dir",
            "description": "Lưu kỹ năng đang chỉnh xuống thư mục dự án mở (project.pfsim.json + skills/*.json).",
            "inputSchema": {
                "type": "object",
                "properties": { "dirPath": { "type": "string" } }
            }
        }),
    ]
}

fn main() {
    let mut port = DEFAULT_PORT;
    let mut project_dir: Option<PathBuf> = None;

    let args: Vec<String> = std::env::args().collect();
    let mut i = 1;
    while i < args.len() {
        if args[i] == "--port" && i + 1 < args.len() {
            port = args[i + 1].parse().unwrap_or(DEFAULT_PORT);
            i += 2;
        } else if args[i] == "--project" && i + 1 < args.len() {
            project_dir = Some(PathBuf::from(&args[i + 1]));
            i += 2;
        } else {
            i += 1;
        }
    }

    let mut server = McpServer::new(port, project_dir);
    let stdin = io::stdin();
    let mut stdout = io::stdout();

    for line in stdin.lock().lines().flatten() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let msg: Value = match serde_json::from_str(trimmed) {
            Ok(v) => v,
            Err(_) => continue,
        };
        if let Some(resp) = server.handle_jsonrpc(&msg) {
            let _ = writeln!(stdout, "{}", resp);
            let _ = stdout.flush();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mcp_initialize_and_simulate_headless() {
        let mut srv = McpServer::new(59999, None);
        let init = srv
            .handle_jsonrpc(&json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize" }))
            .unwrap();
        assert_eq!(init["result"]["protocolVersion"], PROTOCOL_VERSION);

        let sim = srv
            .handle_jsonrpc(&json!({
                "jsonrpc": "2.0",
                "id": 2,
                "method": "tools/call",
                "params": { "name": "simulate_skill_hits", "arguments": {} }
            }))
            .unwrap();
        let text = sim["result"]["content"][0]["text"].as_str().unwrap();
        assert!(text.contains("\"totalHitTicks\""));
    }
}
