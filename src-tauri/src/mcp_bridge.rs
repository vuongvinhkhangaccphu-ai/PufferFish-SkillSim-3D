//! Cầu nối cục bộ cho phép AI Agents (`pfsim-mcp` / `pfsim_mcp_bridge.py`)
//! đọc & chỉnh sửa trực tiếp kỹ năng đang mở trong PufferFish SkillSim 3D theo thời gian thực:
//! 1. Loopback HTTP (`127.0.0.1:47291`) cho AI chạy trực tiếp trên Windows.
//! 2. Shared Live Channel (`.pfsim-live/`) cho AI chạy trong WSL2 kết nối trực tiếp tới app Windows
//!    mà không cần mở tường lửa hay sửa `.wslconfig`.

use pfsim_ir::{
    create_demo_skill, simulate_skill_hits, AnimationPreset, DummyConfig, ExportTarget,
    ProjectManifest, SkillDocument,
};
use pfsim_mythic::export_skill;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

pub const DEFAULT_MCP_BRIDGE_PORT: u16 = 47291;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveBridgeSnapshot {
    pub project_dir: Option<String>,
    pub manifest: ProjectManifest,
    pub active_skill: SkillDocument,
    pub model_name: Option<String>,
    pub bone_names: Vec<String>,
    pub animation_names: Vec<String>,
    pub current_tick: f32,
}

impl Default for LiveBridgeSnapshot {
    fn default() -> Self {
        Self {
            project_dir: None,
            manifest: ProjectManifest::default(),
            active_skill: create_demo_skill(),
            model_name: None,
            bone_names: Vec::new(),
            animation_names: Vec::new(),
            current_tick: 16.0,
        }
    }
}

#[derive(Clone)]
pub struct BridgeHub {
    pub state: Arc<Mutex<LiveBridgeSnapshot>>,
    pub port: u16,
    pub active: Arc<Mutex<bool>>,
    pub live_dir: PathBuf,
}

impl BridgeHub {
    pub fn new(port: u16) -> Self {
        let live_dir = resolve_live_channel_dir();
        let _ = fs::create_dir_all(&live_dir);
        Self {
            state: Arc::new(Mutex::new(LiveBridgeSnapshot::default())),
            port,
            active: Arc::new(Mutex::new(false)),
            live_dir,
        }
    }

    pub fn write_state_file(&self) {
        if let Ok(guard) = self.state.lock() {
            if let Ok(json) = serde_json::to_string_pretty(&*guard) {
                write_replace(&self.live_dir.join("state.json"), &json);
            }
        }
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let hb = serde_json::json!({
            "ok": true,
            "port": self.port,
            "updatedAtMs": now_ms
        })
        .to_string();
        write_replace(&self.live_dir.join("heartbeat.json"), &hb);
    }

    pub fn spawn_listener(&self, app_handle: AppHandle) {
        // 1. Kênh HTTP Loopback (127.0.0.1:47291)
        {
            let state = Arc::clone(&self.state);
            let active_flag = Arc::clone(&self.active);
            let port = self.port;
            let live_dir = self.live_dir.clone();
            let app_http = app_handle.clone();

            thread::spawn(move || {
                let addr = format!("127.0.0.1:{port}");
                let listener = match TcpListener::bind(&addr) {
                    Ok(l) => {
                        if let Ok(mut a) = active_flag.lock() {
                            *a = true;
                        }
                        l
                    }
                    Err(_) => return,
                };

                for stream in listener.incoming().flatten() {
                    let st = Arc::clone(&state);
                    let ah = app_http.clone();
                    let ld = live_dir.clone();
                    thread::spawn(move || {
                        handle_http_connection(stream, st, ah, port, &ld);
                    });
                }
            });
        }

        // 2. Kênh Shared Live File Channel (.pfsim-live/) cho WSL2 <-> Windows
        {
            let hub = self.clone();
            let app_file = app_handle;
            thread::spawn(move || {
                hub.write_state_file();
                let mut tick_count = 0u32;
                loop {
                    thread::sleep(Duration::from_millis(120));
                    tick_count = tick_count.wrapping_add(1);

                    // Cập nhật heartbeat định kỳ mỗi ~2 giây
                    if tick_count % 16 == 0 {
                        hub.write_state_file();
                    }

                    let cmd_path = hub.live_dir.join("cmd.json");
                    if !cmd_path.exists() {
                        continue;
                    }
                    let Ok(raw) = fs::read_to_string(&cmd_path) else {
                        continue;
                    };
                    let _ = fs::remove_file(&cmd_path);

                    if let Ok(cmd) = serde_json::from_str::<FileBridgeCommand>(&raw) {
                        let ok = process_file_command(&hub, &app_file, &cmd);
                        let ack = serde_json::json!({
                            "id": cmd.id,
                            "ok": ok
                        })
                        .to_string();
                        write_replace(&hub.live_dir.join("ack.json"), &ack);
                        hub.write_state_file();
                    }
                }
            });
        }
    }
}

fn resolve_live_channel_dir() -> PathBuf {
    if let Ok(custom) = std::env::var("PFSIM_LIVE_DIR") {
        if !custom.trim().is_empty() {
            return PathBuf::from(custom);
        }
    }
    if let Ok(mut cur) = std::env::current_dir() {
        for _ in 0..4 {
            if cur.join("package.json").exists() && cur.join("Cargo.toml").exists() {
                return cur.join(".pfsim-live");
            }
            if !cur.pop() {
                break;
            }
        }
    }
    std::env::temp_dir().join("pfsim-live")
}

fn write_replace(target: &Path, content: &str) {
    let tmp = target.with_extension("tmp");
    if fs::write(&tmp, content).is_ok() {
        let _ = fs::remove_file(target);
        if fs::rename(&tmp, target).is_err() {
            let _ = fs::write(target, content);
            let _ = fs::remove_file(&tmp);
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FileBridgeCommand {
    id: String,
    action: String,
    active_skill: Option<SkillDocument>,
    dummy: Option<DummyConfig>,
    tick: Option<f32>,
    playing: Option<bool>,
}

fn process_file_command(hub: &BridgeHub, app: &AppHandle, cmd: &FileBridgeCommand) -> bool {
    match cmd.action.as_str() {
        "patch_skill" => {
            let Some(skill) = cmd.active_skill.clone() else {
                return false;
            };
            {
                if let Ok(mut guard) = hub.state.lock() {
                    guard.active_skill = skill.clone();
                    if let Some(d) = cmd.dummy.clone() {
                        guard.manifest.dummy = d;
                    }
                }
            }
            let _ = app.emit(
                "mcp-state-patch",
                McpPatchEvent {
                    active_skill: skill,
                    dummy: cmd.dummy.clone(),
                },
            );
            true
        }
        "seek" => {
            let tick = cmd.tick.unwrap_or(0.0);
            if let Ok(mut guard) = hub.state.lock() {
                guard.current_tick = tick;
            }
            let _ = app.emit(
                "mcp-seek",
                McpSeekEvent {
                    tick,
                    playing: cmd.playing,
                },
            );
            true
        }
        _ => false,
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PatchSkillRequest {
    active_skill: SkillDocument,
    dummy: Option<DummyConfig>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SeekRequest {
    tick: f32,
    playing: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportRequest {
    target: Option<ExportTarget>,
    preset: Option<AnimationPreset>,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct McpPatchEvent {
    active_skill: SkillDocument,
    dummy: Option<DummyConfig>,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct McpSeekEvent {
    tick: f32,
    playing: Option<bool>,
}

fn handle_http_connection(
    mut stream: TcpStream,
    state: Arc<Mutex<LiveBridgeSnapshot>>,
    app: AppHandle,
    port: u16,
    live_dir: &Path,
) {
    let mut raw = Vec::new();
    let mut buf = [0u8; 4096];
    let mut content_length = 0usize;
    let mut header_end = None;

    loop {
        match stream.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => {
                raw.extend_from_slice(&buf[..n]);
                if header_end.is_none() {
                    if let Some(pos) = find_header_end(&raw) {
                        header_end = Some(pos);
                        let header_str = String::from_utf8_lossy(&raw[..pos]);
                        for line in header_str.lines() {
                            if let Some((k, v)) = line.split_once(':') {
                                if k.eq_ignore_ascii_case("content-length") {
                                    content_length = v.trim().parse().unwrap_or(0);
                                }
                            }
                        }
                    }
                }
                if let Some(end) = header_end {
                    if raw.len() >= end + 4 + content_length {
                        break;
                    }
                }
                if raw.len() > 8 * 1024 * 1024 {
                    break;
                }
            }
            Err(_) => return,
        }
    }

    let Some(end) = header_end else {
        return;
    };

    let header_str = String::from_utf8_lossy(&raw[..end]);
    let mut first_line = header_str.lines().next().unwrap_or("").split_whitespace();
    let method = first_line.next().unwrap_or("GET");
    let path = first_line.next().unwrap_or("/");
    let body_bytes = &raw[end + 4..raw.len().min(end + 4 + content_length)];
    let body_str = String::from_utf8_lossy(body_bytes);

    let (status, resp_json) = match (method, path) {
        ("GET", "/health") => (
            "200 OK",
            serde_json::json!({
                "ok": true,
                "app": "PufferFish SkillSim 3D",
                "port": port
            })
            .to_string(),
        ),
        ("GET", "/state") => {
            let guard = state.lock().unwrap();
            ("200 OK", serde_json::to_string(&*guard).unwrap_or_else(|_| "{}".into()))
        }
        ("POST", "/skill") => match serde_json::from_str::<PatchSkillRequest>(&body_str) {
            Ok(req) => {
                {
                    let mut guard = state.lock().unwrap();
                    guard.active_skill = req.active_skill.clone();
                    if let Some(d) = req.dummy.clone() {
                        guard.manifest.dummy = d;
                    }
                    if let Ok(json) = serde_json::to_string_pretty(&*guard) {
                        write_replace(&live_dir.join("state.json"), &json);
                    }
                }
                let _ = app.emit(
                    "mcp-state-patch",
                    McpPatchEvent {
                        active_skill: req.active_skill,
                        dummy: req.dummy,
                    },
                );
                ("200 OK", serde_json::json!({ "ok": true }).to_string())
            }
            Err(e) => (
                "400 Bad Request",
                serde_json::json!({ "error": format!("JSON không hợp lệ: {e}") }).to_string(),
            ),
        },
        ("POST", "/seek") => match serde_json::from_str::<SeekRequest>(&body_str) {
            Ok(req) => {
                {
                    let mut guard = state.lock().unwrap();
                    guard.current_tick = req.tick;
                }
                let _ = app.emit(
                    "mcp-seek",
                    McpSeekEvent {
                        tick: req.tick,
                        playing: req.playing,
                    },
                );
                ("200 OK", serde_json::json!({ "ok": true }).to_string())
            }
            Err(e) => (
                "400 Bad Request",
                serde_json::json!({ "error": format!("JSON không hợp lệ: {e}") }).to_string(),
            ),
        },
        ("POST", "/simulate") => {
            let guard = state.lock().unwrap();
            let report = simulate_skill_hits(&guard.active_skill, &guard.manifest.dummy);
            ("200 OK", serde_json::to_string(&report).unwrap_or_else(|_| "{}".into()))
        }
        ("POST", "/export") => {
            let req = serde_json::from_str::<ExportRequest>(&body_str).unwrap_or(ExportRequest {
                target: None,
                preset: None,
            });
            let guard = state.lock().unwrap();
            let target = req.target.unwrap_or(guard.manifest.export_target);
            let preset = req.preset.unwrap_or(guard.manifest.animation_preset);
            let exported = export_skill(&guard.active_skill, target, preset);
            ("200 OK", serde_json::to_string(&exported).unwrap_or_else(|_| "{}".into()))
        }
        _ => (
            "404 Not Found",
            serde_json::json!({ "error": "Không tìm thấy endpoint" }).to_string(),
        ),
    };

    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{resp_json}",
        resp_json.len()
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
}

fn find_header_end(data: &[u8]) -> Option<usize> {
    data.windows(4).position(|w| w == b"\r\n\r\n")
}
