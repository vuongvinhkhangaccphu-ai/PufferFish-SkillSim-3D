use crate::mcp_bridge::{BridgeHub, LiveBridgeSnapshot};
use pfsim_ir::{
    create_demo_skill, AnimationPreset, ExportTarget, ProjectManifest, SkillDocument,
};
use pfsim_model::{scan_pack_directory, DiscoveredModelAsset};
use pfsim_molang::{eval_expr, parse_molang, MolangContext};
use pfsim_mythic::{export_skill, ExportResult};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedWorkspace {
    pub project_dir: Option<String>,
    pub manifest: ProjectManifest,
    pub active_skill: SkillDocument,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MolangPreviewResult {
    pub value: f64,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpBridgeStatus {
    pub active: bool,
    pub port: u16,
}

#[tauri::command]
pub fn get_demo_workspace() -> LoadedWorkspace {
    LoadedWorkspace {
        project_dir: None,
        manifest: ProjectManifest::default(),
        active_skill: create_demo_skill(),
    }
}

#[tauri::command]
pub fn get_mcp_bridge_status(hub: State<'_, BridgeHub>) -> McpBridgeStatus {
    let active = hub.active.lock().map(|g| *g).unwrap_or(false);
    McpBridgeStatus {
        active,
        port: hub.port,
    }
}

#[tauri::command]
pub fn sync_live_state(
    hub: State<'_, BridgeHub>,
    snapshot: LiveBridgeSnapshot,
) -> Result<(), String> {
    {
        let mut guard = hub.state.lock().map_err(|e| e.to_string())?;
        *guard = snapshot;
    }
    hub.write_state_file();
    Ok(())
}

#[tauri::command]
pub fn read_text_file(file_path: String) -> Result<String, String> {
    fs::read_to_string(&file_path).map_err(|e| format!("Không thể đọc tệp '{file_path}': {e}"))
}

#[tauri::command]
pub fn open_project_dir(dir_path: String) -> Result<LoadedWorkspace, String> {
    let root = PathBuf::from(&dir_path);
    let manifest_path = root.join("project.pfsim.json");

    if !manifest_path.exists() {
        return Err("Thư mục được chọn chưa có tệp project.pfsim.json".to_string());
    }

    let manifest_raw = fs::read_to_string(&manifest_path)
        .map_err(|e| format!("Không thể đọc project.pfsim.json: {e}"))?;
    let manifest: ProjectManifest = serde_json::from_str(&manifest_raw)
        .map_err(|e| format!("Lỗi định dạng project.pfsim.json: {e}"))?;

    let skill_rel = manifest
        .skill_files
        .first()
        .cloned()
        .unwrap_or_else(|| "skills/boss_slash_demo.json".to_string());
    let skill_path = root.join(skill_rel);

    let active_skill = if skill_path.exists() {
        let raw = fs::read_to_string(&skill_path)
            .map_err(|e| format!("Không thể đọc tệp kỹ năng: {e}"))?;
        serde_json::from_str(&raw).map_err(|e| format!("Lỗi định dạng JSON kỹ năng: {e}"))?
    } else {
        create_demo_skill()
    };

    Ok(LoadedWorkspace {
        project_dir: Some(dir_path),
        manifest,
        active_skill,
    })
}

#[tauri::command]
pub fn save_project_dir(
    dir_path: String,
    mut manifest: ProjectManifest,
    active_skill: SkillDocument,
) -> Result<String, String> {
    let root = PathBuf::from(&dir_path);
    let skills_dir = root.join("skills");
    fs::create_dir_all(&skills_dir)
        .map_err(|e| format!("Không thể tạo thư mục skills/: {e}"))?;

    let skill_rel = format!("skills/{}.json", active_skill.id);
    if !manifest.skill_files.contains(&skill_rel) {
        manifest.skill_files.push(skill_rel.clone());
    }
    manifest.active_skill_id = Some(active_skill.id.clone());

    let manifest_json = serde_json::to_string_pretty(&manifest)
        .map_err(|e| format!("Lỗi tuần tự hóa manifest: {e}"))?;
    let skill_json = serde_json::to_string_pretty(&active_skill)
        .map_err(|e| format!("Lỗi tuần tự hóa kỹ năng: {e}"))?;

    fs::write(root.join("project.pfsim.json"), manifest_json)
        .map_err(|e| format!("Không thể ghi project.pfsim.json: {e}"))?;
    fs::write(root.join(&skill_rel), skill_json)
        .map_err(|e| format!("Không thể ghi {skill_rel}: {e}"))?;

    Ok(dir_path)
}

#[tauri::command]
pub fn scan_pack_dir(dir_path: String) -> Vec<DiscoveredModelAsset> {
    scan_pack_directory(&PathBuf::from(dir_path))
}

#[tauri::command]
pub fn export_skill_code(
    skill: SkillDocument,
    target: ExportTarget,
    preset: AnimationPreset,
) -> ExportResult {
    export_skill(&skill, target, preset)
}

#[tauri::command]
pub fn eval_molang_preview(expr: String, anim_time: f64) -> Result<MolangPreviewResult, String> {
    let parsed = parse_molang(&expr).map_err(|e| e.to_string())?;
    let ctx = MolangContext {
        anim_time,
        life_time: anim_time,
        modified_move_speed: 0.0,
        variables: Default::default(),
    };
    let out = eval_expr(&parsed, &ctx);
    Ok(MolangPreviewResult {
        value: out.value,
        warnings: out.warnings,
    })
}
