# Hướng dẫn kết nối AI Agent với PufferFish SkillSim 3D (MCP Server)

**PufferFish SkillSim 3D** tích hợp sẵn **Model Context Protocol (MCP) Server** viết bằng Rust thuần (`pfsim-mcp.exe`), giúp các AI Agent (**Antigravity**, **Cursor**, **Claude Code / Desktop**, **Codex**, **Windsurf**...) đọc và chỉnh sửa trực tiếp kỹ năng Boss trong Viewport 3D & Timeline theo thời gian thực.

## 1. Biên dịch `pfsim-mcp.exe` trên Windows
Mở PowerShell tại thư mục dự án:
```powershell
cd <path-to-PufferFish-SkillSim-3D>
cargo build --release -p pfsim-mcp
```
File thực thi nhẹ (~2–3 MB, 100% offline) sẽ được xuất tại:
`<path-to-PufferFish-SkillSim-3D>\target\release\pfsim-mcp.exe`

## 2. Cấu hình MCP cho AI Client
Mở **Cài đặt** trong ứng dụng PufferFish SkillSim 3D → bấm **Copy Config**, hoặc dán cấu hình sau vào file cấu hình MCP của AI Client:

```json
{
  "mcpServers": {
    "pufferfish-skillsim-3d": {
      "command": "C:\\path\\to\\PufferFish-SkillSim-3D\\target\\release\\pfsim-mcp.exe",
      "args": ["--port", "47291"]
    }
  }
}
```

### Chế độ Headless (khi không mở cửa sổ 3D)
Bạn có thể truyền thêm `--project` để AI sửa trực tiếp thư mục dự án mở trên đĩa:
```json
"args": ["--port", "47291", "--project", "C:\\path\\to\\MyBossProject"]
```

## 3. Danh sách 11 MCP Tools hỗ trợ
| Tool | Chức năng |
| --- | --- |
| `get_workspace_state` | Đọc toàn bộ skill, tracks, clips, Dummy và xương/animation `.bbmodel` đang mở |
| `list_model_bones_and_animations` | Lấy chính xác danh sách xương (`@ModelPart`) & animation của `.bbmodel` |
| `add_effect_preset` | Thêm nhanh 1 hiệu ứng mẫu (`cone-slash`, `aoe-ring`, `beam-line`, `helix`, `projectile`) |
| `upsert_clip` | Tạo mới hoặc sửa chi tiết bất kỳ Clip nào (gồm góc xoay 3D `rotationDeg`, `repeatCount`, `targeter`, `payload`) |
| `delete_clip` | Xóa clip theo `clipId` |
| `set_dummy_config` | Di chuyển, bật/tắt hoặc cho Dummy di chuyển tuần tra (`patrolSpeed`) |
| `simulate_skill_hits` | Chạy mô phỏng va chạm 20 TPS (Rust lõi) trả về chính xác tick trúng & sát thương vào Dummy |
| `export_skill_code` | Xuất mã chuẩn MythicMobs 5.x, MythicMobs 4.x hoặc Vanilla Datapack `.mcfunction` |
| `seek_timeline` | Nhảy Playhead trên Viewport 3D tới tick mong muốn hoặc bật Play ngay cho người dùng xem |
| `scan_pack_directory` | Quét thư mục `ModelEngine/blueprints`, `ItemsAdder`, `Nexo`, `MythicMobs/Skills` |
| `save_project_dir` | Lưu dự án xuống thư mục mở (`project.pfsim.json` + `skills/*.json`) |

## 4. Ví dụ câu lệnh giao việc cho AI
- *"Hãy xem danh sách xương của model `.bbmodel` đang mở, tạo combo 2 nhát chém chéo 45° màu ngọc lục bảo ở tick 12 và tick 28, gắn tia lửa vào xương tay phải, chạy `simulate_skill_hits` đảm bảo trúng Dummy rồi bấm Play để tôi xem."*
