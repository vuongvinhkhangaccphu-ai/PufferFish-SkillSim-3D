# PufferFish SkillSim 3D

Công cụ desktop **100% Offline & Miễn phí** để thiết kế, mô phỏng 3D và kiểm thử trực quan kỹ năng Boss / Particle / Hitbox cho hệ sinh thái Minecraft (**MythicMobs**, **ModelEngine MEG3/MEG4**, **ItemsAdder**, **Nexo / Oraxen**, **BetterModel**, **Datapack**).

## Kiến trúc công nghệ
- **Desktop & Lõi xử lý:** Rust + Tauri v2 (đóng gói file cài đặt Windows `.exe` NSIS nhẹ)
- **Giao diện:** React + TypeScript + Vite + Tailwind CSS (phong cách **Studio Slate**, Tiếng Việt mặc định)
- **Viewport 3D & Mô phỏng 20 TPS:** Three.js thuần chạy ngoài vòng render React
- **Dự án cục bộ:** Thư mục dự án mở (`project.pfsim.json` + `skills/*.json`) thân thiện với Git

## Hướng dẫn chạy phát triển & đóng gói trên Windows

### Yêu cầu môi trường (Windows)
1. **Node.js** (LTS 20+) & `npm`
2. **Rust** (`rustup`, toolchain MSVC `x86_64-pc-windows-msvc`)
3. **Visual Studio Build Tools** (Desktop development with C++) & **WebView2** (có sẵn trên Windows 10/11)

### Cài đặt & Chạy thử (PowerShell / CMD trên Windows)
```powershell
cd D:\PufferFish-SkillSim-3D
npm install
npm run tauri dev
```

### Đóng gói file cài đặt Windows `.exe` (NSIS)
```powershell
npm run tauri build
```
File cài đặt `.exe` sẽ xuất tại `target/release/bundle/nsis/`.

### Chạy kiểm thử các crate lõi Rust
```powershell
cargo test --workspace
```
