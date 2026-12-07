// Ẩn cửa sổ console đen trên Windows khi chạy bản Release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    pufferfish_skillsim_3d_lib::run();
}
