package dev.pufferfish.recorder;

import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.Projectile;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scheduler.BukkitTask;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Plugin Paper/Spigot sieu nhe ghi lai hanh vi ky nang theo tung tick (20 TPS)
 * va xuat dinh dang .pfsim JSON de keo-tha truc tiep vao PufferFish SkillSim 3D.
 */
public final class PfsimRecorderPlugin extends JavaPlugin implements Listener, CommandExecutor {

    private BukkitTask activeTask;
    private Location origin;
    private String activeName;
    private int currentTick;
    private int maxTicks;
    private final List<String> frameJsonList = new ArrayList<>();
    private final List<String> pendingHitboxes = new ArrayList<>();

    @Override
    public void onEnable() {
        Bukkit.getPluginManager().registerEvents(this, this);
        if (getCommand("pfsim") != null) {
            getCommand("pfsim").setExecutor(this);
        }
        getLogger().info("PufferFishRecorder (.pfsim Live Capture) da san sang!");
    }

    @Override
    public void onDisable() {
        if (activeTask != null) {
            stopAndSave(Bukkit.getConsoleSender());
        }
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (args.length == 0) {
            sender.sendMessage("§d[PufferFish] §7Dung: /pfsim record <ten> [so_giay] | /pfsim stop");
            return true;
        }
        if ("record".equalsIgnoreCase(args[0])) {
            if (!(sender instanceof Player player)) {
                sender.sendMessage("Can chay lenh nay trong game de lay tam toa do.");
                return true;
            }
            if (activeTask != null) {
                sender.sendMessage("§e[PufferFish] Dang ghi roi! Dung /pfsim stop truoc.");
                return true;
            }
            activeName = (args.length >= 2 ? args[1] : "capture_" + System.currentTimeMillis())
                    .replaceAll("[^a-zA-Z0-9_-]", "_");
            int seconds = 5;
            if (args.length >= 3) {
                try {
                    seconds = Math.max(1, Math.min(30, Integer.parseInt(args[2])));
                } catch (NumberFormatException ignored) {}
            }
            startRecording(player, activeName, seconds * 20);
            sender.sendMessage("§a[PufferFish] Bat dau ghi '" + activeName + "' trong " + seconds + "s (20 TPS)...");
            return true;
        }
        if ("stop".equalsIgnoreCase(args[0])) {
            stopAndSave(sender);
            return true;
        }
        return false;
    }

    private void startRecording(Player anchor, String name, int durationTicks) {
        this.origin = anchor.getLocation().clone();
        this.activeName = name;
        this.currentTick = 0;
        this.maxTicks = durationTicks;
        this.frameJsonList.clear();
        this.pendingHitboxes.clear();

        this.activeTask = Bukkit.getScheduler().runTaskTimer(this, () -> {
            if (currentTick > maxTicks) {
                stopAndSave(anchor);
                return;
            }

            List<String> particles = new ArrayList<>();
            for (Entity entity : origin.getWorld().getNearbyEntities(origin, 16, 10, 16)) {
                if (entity instanceof Projectile) {
                    Location loc = entity.getLocation();
                    double rx = loc.getX() - origin.getX();
                    double ry = loc.getY() - origin.getY();
                    double rz = loc.getZ() - origin.getZ();
                    particles.add(String.format(
                            Locale.US,
                            "{\"particleId\":\"end_rod\",\"position\":[%.2f,%.2f,%.2f],\"colorHex\":\"#38bdf8\",\"size\":1.0}",
                            rx, ry, rz
                    ));
                }
            }

            if (!particles.isEmpty() || !pendingHitboxes.isEmpty()) {
                String frame = String.format(
                        Locale.US,
                        "{\"tick\":%d,\"particles\":[%s],\"hitboxes\":[%s]}",
                        currentTick,
                        String.join(",", particles),
                        String.join(",", pendingHitboxes)
                );
                frameJsonList.add(frame);
                pendingHitboxes.clear();
            }

            currentTick++;
        }, 0L, 1L);
    }

    @EventHandler
    public void onDamage(EntityDamageByEntityEvent event) {
        if (activeTask == null || origin == null) return;
        Location loc = event.getEntity().getLocation();
        if (!loc.getWorld().equals(origin.getWorld())) return;
        if (loc.distanceSquared(origin) > 256) return;

        double rx = loc.getX() - origin.getX();
        double ry = loc.getY() - origin.getY() + 1.0;
        double rz = loc.getZ() - origin.getZ();
        pendingHitboxes.add(String.format(
                Locale.US,
                "{\"shape\":\"sphere\",\"origin\":[%.2f,%.2f,%.2f],\"radius\":1.0,\"hitDummy\":true,\"damage\":%.1f}",
                rx, ry, rz, event.getFinalDamage()
        ));
    }

    private void stopAndSave(CommandSender sender) {
        if (activeTask == null) {
            sender.sendMessage("§7[PufferFish] Khong co phien ghi nao dang chay.");
            return;
        }
        activeTask.cancel();
        activeTask = null;

        File capturesDir = new File(getDataFolder(), "captures");
        if (!capturesDir.exists()) capturesDir.mkdirs();
        File outFile = new File(capturesDir, activeName + ".pfsim");

        String json = String.format(
                Locale.US,
                "{\n  \"formatVersion\": 1,\n  \"tps\": 20,\n  \"source\": \"PaperServer\",\n  \"skillName\": \"%s\",\n  \"frames\": [\n    %s\n  ]\n}\n",
                activeName,
                String.join(",\n    ", frameJsonList)
        );

        try {
            Files.writeString(outFile.toPath(), json, StandardCharsets.UTF_8);
            sender.sendMessage("§a[PufferFish] Da xuat: §f" + outFile.getPath() + " §7(keo-tha file nay vao PufferFish SkillSim 3D!)");
        } catch (IOException e) {
            sender.sendMessage("§c[PufferFish] Loi ghi tep .pfsim: " + e.getMessage());
        }
    }
}
