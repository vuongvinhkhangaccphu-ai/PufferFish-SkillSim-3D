//! Universal 3D Model & Animation Loader cho `.bbmodel` (Blockbench),
//! Minecraft Vanilla JSON Model và Pack Directory Adapter (MEG / IA / Nexo / BetterModel).

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use thiserror::Error;
use walkdir::WalkDir;

#[derive(Debug, Error)]
pub enum ModelError {
    #[error("Không thể đọc tệp model: {0}")]
    Io(#[from] std::io::Error),
    #[error("Lỗi phân tích JSON model: {0}")]
    Json(#[from] serde_json::Error),
    #[error("Định dạng model không được hỗ trợ: {0}")]
    UnsupportedFormat(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ModelSourceKind {
    Blockbench,
    VanillaJson,
    MythicYaml,
}

/// Cấu trúc Model chuẩn hóa (1 đơn vị = 1 block Minecraft, +Y hướng lên).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedModel {
    pub name: String,
    pub source_kind: ModelSourceKind,
    pub texture_width: u32,
    pub texture_height: u32,
    pub textures: Vec<ModelTexture>,
    pub cubes: Vec<ModelCube>,
    pub root_bones: Vec<ModelBone>,
    pub animations: Vec<ModelAnimation>,
    #[serde(default)]
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelTexture {
    pub id: String,
    pub name: String,
    pub data_url: String,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelCube {
    pub uuid: String,
    pub name: String,
    /// Tọa độ theo đơn vị block (đã chia 16 từ pixel Blockbench).
    pub from: [f32; 3],
    pub to: [f32; 3],
    pub origin: [f32; 3],
    pub rotation_deg: [f32; 3],
    pub inflate: f32,
    pub faces: BTreeMap<String, CubeFaceUv>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CubeFaceUv {
    pub uv: [f32; 4],
    pub texture_index: Option<usize>,
    pub rotation: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelBone {
    pub uuid: String,
    pub name: String,
    pub origin: [f32; 3],
    pub rotation_deg: [f32; 3],
    pub is_locator: bool,
    pub cube_uuids: Vec<String>,
    pub children: Vec<ModelBone>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum InterpolationMode {
    Linear,
    Catmullrom,
    Step,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelAnimation {
    pub name: String,
    pub length_sec: f32,
    pub loop_mode: String,
    pub bone_tracks: BTreeMap<String, Vec<BoneKeyframe>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoneKeyframe {
    pub channel: String,
    pub time_sec: f32,
    pub interpolation: InterpolationMode,
    /// Biểu thức hoặc giá trị số cho [x, y, z] (có thể chứa Molang).
    pub expr: [String; 3],
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PackEcosystem {
    ModelEngine,
    ItemsAdder,
    NexoOraxen,
    BetterModel,
    Generic,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredModelAsset {
    pub name: String,
    pub ecosystem: PackEcosystem,
    pub source_kind: ModelSourceKind,
    pub path: PathBuf,
    pub animation_names: Vec<String>,
}

/// Quét thư mục pack (ModelEngine/blueprints, ItemsAdder/contents, Nexo/pack, BetterModel...)
/// để nhận diện nhanh danh sách `.bbmodel` và Vanilla JSON model.
pub fn scan_pack_directory(root: &Path) -> Vec<DiscoveredModelAsset> {
    let mut assets = Vec::new();
    for entry in WalkDir::new(root)
        .follow_links(false)
        .max_depth(8)
        .into_iter()
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();

        let normalized_path = path.to_string_lossy().replace('\\', "/").to_ascii_lowercase();
        let ecosystem = if normalized_path.contains("modelengine") || normalized_path.contains("blueprints") {
            PackEcosystem::ModelEngine
        } else if normalized_path.contains("itemsadder") {
            PackEcosystem::ItemsAdder
        } else if normalized_path.contains("nexo") || normalized_path.contains("oraxen") {
            PackEcosystem::NexoOraxen
        } else if normalized_path.contains("bettermodel") {
            PackEcosystem::BetterModel
        } else {
            PackEcosystem::Generic
        };

        let source_kind = match ext.as_str() {
            "bbmodel" => Some(ModelSourceKind::Blockbench),
            "json" if normalized_path.contains("/models/") => Some(ModelSourceKind::VanillaJson),
            "yml" | "yaml"
                if normalized_path.contains("mythicmobs")
                    || normalized_path.contains("/skills/") =>
            {
                Some(ModelSourceKind::MythicYaml)
            }
            _ => None,
        };

        if let Some(kind) = source_kind {
            let name = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("unnamed")
                .to_string();
            assets.push(DiscoveredModelAsset {
                name,
                ecosystem,
                source_kind: kind,
                path: path.to_path_buf(),
                animation_names: Vec::new(),
            });
        }
    }
    assets.sort_by(|a, b| a.name.cmp(&b.name));
    assets
}

/// Kiểm tra sơ bộ siêu dữ liệu tệp `.bbmodel` (sẽ mở rộng parse đầy đủ bone/UV/animation ở Mốc 1).
pub fn inspect_bbmodel_summary(raw_json: &str) -> Result<NormalizedModel, ModelError> {
    let value: serde_json::Value = serde_json::from_str(raw_json)?;
    let name = value
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Unnamed Model")
        .to_string();
    let tex_w = value
        .pointer("/resolution/width")
        .and_then(|v| v.as_u64())
        .unwrap_or(16) as u32;
    let tex_h = value
        .pointer("/resolution/height")
        .and_then(|v| v.as_u64())
        .unwrap_or(16) as u32;

    let mut animations = Vec::new();
    if let Some(arr) = value.get("animations").and_then(|v| v.as_array()) {
        for anim in arr {
            let anim_name = anim
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("unnamed")
                .to_string();
            let length_sec = anim
                .get("length")
                .and_then(|v| v.as_f64())
                .unwrap_or(1.0) as f32;
            let loop_mode = anim
                .get("loop")
                .and_then(|v| v.as_str())
                .unwrap_or("once")
                .to_string();
            animations.push(ModelAnimation {
                name: anim_name,
                length_sec,
                loop_mode,
                bone_tracks: BTreeMap::new(),
            });
        }
    }

    Ok(NormalizedModel {
        name,
        source_kind: ModelSourceKind::Blockbench,
        texture_width: tex_w,
        texture_height: tex_h,
        textures: Vec::new(),
        cubes: Vec::new(),
        root_bones: Vec::new(),
        animations,
        warnings: Vec::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_bbmodel_basic_summary() {
        let sample = r#"{
            "name": "emerald_golem",
            "resolution": { "width": 64, "height": 64 },
            "animations": [
                { "name": "idle", "length": 2.0, "loop": "loop" },
                { "name": "attack_slash", "length": 1.5, "loop": "once" }
            ]
        }"#;
        let model = inspect_bbmodel_summary(sample).unwrap();
        assert_eq!(model.name, "emerald_golem");
        assert_eq!(model.texture_width, 64);
        assert_eq!(model.animations.len(), 2);
        assert_eq!(model.animations[1].name, "attack_slash");
    }
}
