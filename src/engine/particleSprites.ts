import * as THREE from "three";
import type { ParticleSprite } from "@/types/ir";

/**
 * Vẽ bộ sprite hạt pixel-art 16×16 kiểu Minecraft trực tiếp bằng Canvas2D (100% offline,
 * sắc nét với NearestFilter, không cần nhúng tài nguyên bản quyền).
 */
export function createParticleSpriteTextures(): Record<ParticleSprite, THREE.CanvasTexture> {
  const sprites: ParticleSprite[] = ["dust", "flame", "soul-flame", "sweep", "crit", "spark"];
  const map = {} as Record<ParticleSprite, THREE.CanvasTexture>;

  for (const kind of sprites) {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, 16, 16);

    if (kind === "dust") {
      // Hạt bụi vuông bo nhẹ kiểu Minecraft reddust
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.fillRect(3, 3, 10, 10);
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fillRect(4, 4, 8, 8);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(5, 5, 6, 6);
    } else if (kind === "flame" || kind === "soul-flame") {
      // Ngọn lửa pixel kiểu flame / soul_fire_flame
      const outer = kind === "flame" ? "#ff7b00" : "#0ea5e9";
      const mid = kind === "flame" ? "#ffbe0b" : "#38bdf8";
      const core = kind === "flame" ? "#fff7cc" : "#e0f2fe";
      ctx.fillStyle = outer;
      ctx.fillRect(5, 3, 6, 10);
      ctx.fillRect(4, 6, 8, 6);
      ctx.fillRect(6, 2, 4, 2);
      ctx.fillStyle = mid;
      ctx.fillRect(6, 5, 4, 7);
      ctx.fillRect(5, 7, 6, 4);
      ctx.fillStyle = core;
      ctx.fillRect(7, 8, 2, 3);
    } else if (kind === "sweep") {
      // Vệt lưỡi liềm chém sweep_attack
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(8, 10, 6, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(8, 11, 5, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();
    } else if (kind === "crit") {
      // Ngôi sao dấu thập crit
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(7, 2, 2, 12);
      ctx.fillRect(2, 7, 12, 2);
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.fillRect(5, 5, 6, 6);
    } else {
      // Spark / end_rod phát sáng hình thoi
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(6, 1, 4, 14);
      ctx.fillRect(1, 6, 14, 4);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(7, 3, 2, 10);
      ctx.fillRect(3, 7, 10, 2);
      ctx.fillRect(6, 6, 4, 4);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    map[kind] = tex;
  }

  return map;
}
