//! Cầu nối cục bộ Loopback (`127.0.0.1:47291`) cho phép `pfsim-mcp` (AI Agents)
//! đọc & chỉnh sửa trực tiếp kỹ năng đang mở trong ứng dụng PufferFish SkillSim 3D theo thời gian thực.

use pfsim_ir::{
    create_demo_skill, simulate_skill_hits, AnimationPreset, DummyConfig, ExportTarget,
    ProjectManifest, SkillDocument,
};
use pfsim_mythic::export_skill;
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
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
}

impl BridgeHub {
    pub fn new(port: u16) -> Self {
        Self {
            state: Arc::new(Mutex::new(LiveBridgeSnapshot::default())),
            port,
            active: Arc::new(Mutex::new(false)),
        }
    }

    pub fn spawn_listener(&self, app_handle: AppHandle) {
        let state = Arc::clone(&self.state);
        let active_flag = Arc::clone(&self.active);
        let port = self.port;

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
                let ah = app_handle.clone();
                thread::spawn(move || {
                    handle_http_connection(stream, st, ah, port);
                });
            }
        });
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
