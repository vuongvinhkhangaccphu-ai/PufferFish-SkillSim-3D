# PufferFishRecorder — Paper/Spigot `.pfsim` Live Capture Plugin

Plugin siêu nhẹ dùng trên server test Minecraft (Paper 1.21+) để ghi lại đạn bay & sát thương thực tế theo đúng 20 TPS ra file `.pfsim`, sau đó **kéo thả thẳng file `.pfsim` vào cửa sổ 3D của PufferFish SkillSim 3D** để tua chậm từng tick.

## Build (Maven + JDK 21)
```powershell
cd server-plugin/pfsim-recorder
mvn package
```
Copy file `target/pfsim-recorder-0.1.0.jar` vào thư mục `plugins/` của server test.

## Lệnh trong game
- `/pfsim record boss_test 6` — ghi lại 6 giây (120 ticks) quanh vị trí của bạn.
- `/pfsim stop` — dừng sớm và lưu file tại `plugins/PufferFishRecorder/captures/boss_test.pfsim`.
