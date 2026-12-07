mod commands;
mod mcp_bridge;

use mcp_bridge::{BridgeHub, DEFAULT_MCP_BRIDGE_PORT};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let hub = BridgeHub::new(DEFAULT_MCP_BRIDGE_PORT);
    let hub_for_setup = hub.clone();

    tauri::Builder::default()
        .manage(hub)
        .setup(move |app| {
            hub_for_setup.spawn_listener(app.handle().clone());
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            commands::get_demo_workspace,
            commands::get_mcp_bridge_status,
            commands::sync_live_state,
            commands::read_text_file,
            commands::open_project_dir,
            commands::save_project_dir,
            commands::scan_pack_dir,
            commands::export_skill_code,
            commands::eval_molang_preview,
        ])
        .run(tauri::generate_context!())
        .expect("Lỗi khi khởi chạy PufferFish SkillSim 3D");
}
