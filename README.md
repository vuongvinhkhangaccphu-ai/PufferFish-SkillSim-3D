<div align="center">

<img src="public/logo.png" alt="PufferFish SkillSim 3D" width="120" />

<h1>PufferFish SkillSim 3D by khang0811</h1>

<p>
  Ứng dụng desktop dựng, xem trước 3D và canh timing kỹ năng boss Minecraft 20 TPS (MythicMobs, ModelEngine, Datapack) — chạy 100% offline trên Windows, lưu dự án dạng thư mục mở để tiện quản lý bằng Git.
</p>

<p>
  <a href="https://github.com/vuongvinhkhangaccphu-ai/PufferFish-SkillSim-3D/releases/latest/download/PufferFish-SkillSim-3D-Setup.exe">
    <img src="https://img.shields.io/badge/T%E1%BA%A2I%20V%E1%BB%80%20CHO%20WINDOWS%20(.EXE)-4ea96e?style=for-the-badge" alt="Tải về cho Windows (.exe)" />
  </a>
</p>

<p>
  <sub>
    Phiên bản mới nhất · Windows 10/11 (64-bit) · 100% Offline · Không cần cài Java ·
    <a href="https://github.com/vuongvinhkhangaccphu-ai/PufferFish-SkillSim-3D/releases">Xem tất cả bản phát hành</a>
  </sub>
</p>

</div>

---

## Đang làm được gì

- **Nạp model `.bbmodel` & Vanilla JSON:** kéo thả thẳng file vào khung 3D; đọc được cube, mesh, `box_uv`/`mirror_uv`, texture PNG, cây xương `outliner`, keyframe `linear`/`catmullrom`/`step` (`pre`/`post`) và tập con Molang. Chọn xương để gắn `@ModelPart`.
- **Mô phỏng 20 TPS:** lưới sân đấu `1×1`, Dummy chuẩn `0.6 × 1.8` (có chế độ di chuyển tuần tra) báo trúng sát thương trực tiếp, sprite hạt pixel kiểu Minecraft, projectile có trọng lực và âm thanh WebAudio để nghe nhịp.
- **Chỉnh trực quan:** thêm nhanh hiệu ứng từ bộ preset, kéo trượt & co giãn 2 đầu clip trên Timeline (có zoom, `Ctrl+Z`/`Ctrl+Y`), bấm `W`/`E` để kéo vị trí hoặc xoay góc trực tiếp trong 3D.
- **Live YAML & Pack Explorer:** vừa kéo chỉnh vừa xem mã MythicMobs 5.x / 4.x / `.mcfunction` cập nhật ngay ở cột phải, dán nhanh YAML có sẵn để xem lại, hoặc quét cả thư mục pack (`ModelEngine/blueprints`, `MythicMobs/Skills`, `ItemsAdder`, `Nexo`).
- **MCP Server (`pfsim-mcp`):** chạy qua stdio JSON-RPC nối vào bridge nội bộ `127.0.0.1:47291` để AI agent đọc xương model, sửa clip, chạy test va chạm Dummy và xuất YAML trực tiếp. Xem thêm ở [docs/MCP_GUIDE.md](docs/MCP_GUIDE.md).

## Phím tắt hay dùng

| Phím | Tác dụng |
| --- | --- |
| `Space` | Phát / Dừng Timeline |
| `←` / `→` | Lùi / Tiến 1 tick (50ms) |
| `W` / `E` | Chuyển Gizmo 3D giữa Di chuyển và Xoay |
| `Ctrl+Z` / `Ctrl+Y` | Hoàn tác / Làm lại |
| `Ctrl+D` / `Del` | Nhân bản / Xóa clip đang chọn |
| `Ctrl+Cuộn chuột` | Phóng to / Thu nhỏ Timeline |

## Cấu trúc repo

```text
crates/
  pfsim-ir/       # Định nghĩa dự án, skill IR, .pfsim và bộ test va chạm 20 TPS
  pfsim-molang/   # Parser & evaluator Molang (góc tính theo độ)
  pfsim-model/    # Quét thư mục pack & đọc model phía Rust
  pfsim-mythic/   # Parser AST chịu lỗi & bộ xuất YAML / Datapack
  pfsim-mcp/      # Binary MCP server (stdio) cho AI client
src-tauri/        # Vỏ desktop Tauri v2, lệnh IPC và bridge nội bộ 127.0.0.1:47291
src/              # Giao diện React/TS và engine Three.js thuần (src/engine/)
schemas/          # Bảng ánh xạ alias MythicMobs & preset animation dạng JSON
```

## Chạy và build trên Windows

Cần cài sẵn Node.js 20+, Rust (MSVC toolchain) và Visual Studio C++ Build Tools.

```powershell
# Cài gói frontend
npm install

# Chạy dev
npm run tauri dev

# Kiểm tra TypeScript và test Rust
npm run typecheck
cargo test --workspace

# Build bộ cài Windows (.exe NSIS -> target/release/bundle/nsis/)
npm run tauri build

# Build riêng MCP server (-> target/release/pfsim-mcp.exe)
cargo build --release -p pfsim-mcp
```
