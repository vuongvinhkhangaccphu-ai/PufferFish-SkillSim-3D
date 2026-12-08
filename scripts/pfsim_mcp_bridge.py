#!/usr/bin/env python3
"""
PufferFish SkillSim 3D — MCP Server Bridge (JSON-RPC 2.0 over stdio, Python 3 stdlib only).

Dùng cho AI Agent chạy trong WSL/Linux/macOS (như Antigravity) mà không cần biên dịch binary riêng:
- Tự động kết nối tới ứng dụng PufferFish SkillSim 3D đang chạy trên 127.0.0.1:47291.
- Tự chuyển sang chế độ headless (đọc/ghi thư mục dự án mở) khi GUI chưa mở.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any

PROTOCOL_VERSION = "2024-11-05"
MINECRAFT_TPS = 20


def default_demo_skill() -> dict[str, Any]:
    return {
        "id": "boss_slash_demo",
        "name": "Nhát Chém Ngọc Lục Bảo (Mẫu)",
        "durationTicks": 60,
        "loopPlayback": True,
        "tracks": [
            {
                "id": "trk_anim",
                "name": "Hoạt ảnh Boss",
                "kind": "model-animation",
                "muted": False,
                "locked": False,
                "visible": True,
                "clips": [
                    {
                        "id": "clip_anim_1",
                        "name": "attack_slash",
                        "startTick": 0,
                        "durationTicks": 30,
                        "rotationDeg": [0, 0, 0],
                        "repeatCount": 0,
                        "repeatIntervalTicks": 0,
                        "targeter": {
                            "kind": "self-origin",
                            "offset": [0, 0, 0],
                            "forwardOffset": 0,
                            "radius": 0,
                            "points": 0,
                        },
                        "payload": {
                            "type": "model-animation",
                            "stateName": "attack_slash",
                            "speed": 1.0,
                            "lerpIn": 0.1,
                            "lerpOut": 0.2,
                        },
                    }
                ],
            },
            {
                "id": "trk_particle",
                "name": "Vòng Tụ Lực (Ring)",
                "kind": "particle",
                "muted": False,
                "locked": False,
                "visible": True,
                "clips": [
                    {
                        "id": "clip_part_1",
                        "name": "Tụ năng lượng",
                        "startTick": 4,
                        "durationTicks": 24,
                        "rotationDeg": [0, 0, 12],
                        "repeatCount": 0,
                        "repeatIntervalTicks": 0,
                        "targeter": {
                            "kind": "self-origin",
                            "offset": [0, 0.35, 0],
                            "forwardOffset": 0,
                            "radius": 2.4,
                            "points": 32,
                        },
                        "payload": {
                            "type": "particle",
                            "shape": "ring",
                            "particleId": "reddust",
                            "sprite": "spark",
                            "colorHex": "#10b981",
                            "size": 1.0,
                            "count": 32,
                            "radius": 2.4,
                            "height": 0.3,
                            "speed": 0.06,
                            "lifetimeTicks": 8,
                            "gravity": 0.0,
                        },
                    }
                ],
            },
            {
                "id": "trk_hitbox",
                "name": "Vùng Chém Hình Nón (Cone)",
                "kind": "hitbox",
                "muted": False,
                "locked": False,
                "visible": True,
                "clips": [
                    {
                        "id": "clip_hit_1",
                        "name": "Sát thương chém trước",
                        "startTick": 16,
                        "durationTicks": 10,
                        "rotationDeg": [0, 0, 0],
                        "repeatCount": 0,
                        "repeatIntervalTicks": 0,
                        "targeter": {
                            "kind": "forward",
                            "offset": [0, 1.0, 0],
                            "forwardOffset": 1.0,
                            "radius": 4.5,
                            "points": 0,
                        },
                        "payload": {
                            "type": "hitbox",
                            "shape": "cone",
                            "radius": 4.5,
                            "height": 2.0,
                            "angleDeg": 75.0,
                            "boxSize": [2.0, 2.0, 2.0],
                            "damage": 14.0,
                            "colorHex": "#f59e0b",
                        },
                    }
                ],
            },
        ],
    }


def default_manifest() -> dict[str, Any]:
    return {
        "schemaVersion": 2,
        "name": "Dự án Kỹ năng Boss mới",
        "description": "",
        "activeSkillId": "boss_slash_demo",
        "modelPath": None,
        "animationPreset": "model-engine4",
        "exportTarget": "mythic-mobs5",
        "dummy": {
            "enabled": True,
            "position": [0.0, 0.0, 4.0],
            "yawDeg": 180.0,
            "hitboxWidth": 0.6,
            "hitboxHeight": 1.8,
            "maxHealth": 20.0,
            "patrolSpeed": 0.0,
            "patrolRadius": 2.5,
        },
        "skillFiles": ["skills/boss_slash_demo.json"],
    }


def fmt_num(v: float) -> str:
    if abs(v - round(v)) < 1e-4:
        return str(int(round(v)))
    return f"{v:.2f}".rstrip("0").rstrip(".")


def simulate_hits(skill: dict[str, Any], dummy: dict[str, Any]) -> dict[str, Any]:
    hit_events: list[dict[str, Any]] = []
    unique_clips: list[str] = []
    total_damage_once = 0.0
    duration = int(skill.get("durationTicks", 60))

    if not dummy.get("enabled", True):
        return {
            "skillId": skill.get("id", "unknown"),
            "durationTicks": duration,
            "dummyPosition": dummy.get("position", [0, 0, 4]),
            "totalHitTicks": 0,
            "uniqueClipsHit": [],
            "totalDamageIfOncePerClip": 0.0,
            "hitEvents": [],
        }

    base_pos = dummy.get("position", [0.0, 0.0, 4.0])
    patrol_speed = float(dummy.get("patrolSpeed", 0.0) or 0.0)
    patrol_radius = float(dummy.get("patrolRadius", 2.5) or 2.5)
    half_w = float(dummy.get("hitboxWidth", 0.6)) * 0.5
    hb_h = float(dummy.get("hitboxHeight", 1.8))

    for tick in range(duration + 1):
        t_sec = tick / MINECRAFT_TPS
        dx_patrol = math.sin(t_sec * patrol_speed) * patrol_radius if abs(patrol_speed) > 1e-3 else 0.0
        d_pos = [base_pos[0] + dx_patrol, base_pos[1], base_pos[2]]
        d_min = [d_pos[0] - half_w, d_pos[1], d_pos[2] - half_w]
        d_max = [d_pos[0] + half_w, d_pos[1] + hb_h, d_pos[2] + half_w]

        for track in skill.get("tracks", []):
            if track.get("muted") or not track.get("visible", True):
                continue
            for clip in track.get("clips", []):
                start = int(clip.get("startTick", 0))
                end = start + max(1, int(clip.get("durationTicks", 1)))
                if tick < start or tick > end:
                    continue

                targ = clip.get("targeter", {})
                off = targ.get("offset", [0.0, 0.0, 0.0])
                tkind = targ.get("kind", "self-origin")
                ox, oy, oz = float(off[0]), float(off[1]), float(off[2])
                if tkind == "target":
                    ox += d_pos[0]
                    oy += d_pos[1]
                    oz += d_pos[2]
                elif tkind == "forward":
                    oz += float(targ.get("forwardOffset", 0.0))

                rot = clip.get("rotationDeg") or [0.0, 0.0, 0.0]
                payload = clip.get("payload", {})
                ptype = payload.get("type")
                hit_dmg = None

                if ptype == "hitbox":
                    shape = payload.get("shape", "sphere")
                    radius = float(payload.get("radius", 3.0))
                    height = max(0.2, float(payload.get("height", 2.0)))
                    cx = max(d_min[0], min(ox, d_max[0]))
                    cy = max(d_min[1], min(oy, d_max[1]))
                    cz = max(d_min[2], min(oz, d_max[2]))
                    hit = False
                    if shape == "sphere":
                        hit = math.dist((cx, cy, cz), (ox, oy, oz)) <= radius
                    elif shape == "cylinder":
                        y_ok = d_max[1] >= oy - height * 0.5 and d_min[1] <= oy + height * 0.5
                        hit = y_ok and math.hypot(cx - ox, cz - oz) <= radius
                    elif shape == "box":
                        bs = payload.get("boxSize", [2.0, 2.0, 2.0])
                        hit = (
                            d_max[0] >= ox - bs[0] * 0.5
                            and d_min[0] <= ox + bs[0] * 0.5
                            and d_max[1] >= oy - bs[1] * 0.5
                            and d_min[1] <= oy + bs[1] * 0.5
                            and d_max[2] >= oz - bs[2] * 0.5
                            and d_min[2] <= oz + bs[2] * 0.5
                        )
                    else:  # cone
                        y_ok = d_max[1] >= oy - height * 0.5 and d_min[1] <= oy + height * 0.5
                        dx = d_pos[0] - ox
                        dz = d_pos[2] - oz
                        dist = math.hypot(dx, dz)
                        if y_ok and dist <= radius + half_w:
                            if dist < 1e-3:
                                hit = True
                            else:
                                half_ang = math.radians(max(5.0, min(360.0, float(payload.get("angleDeg", 75.0))))) * 0.5
                                diff = math.atan2(dx, dz) - math.radians(float(rot[1]))
                                while diff > math.pi:
                                    diff -= math.tau
                                while diff < -math.pi:
                                    diff += math.tau
                                hit = abs(diff) <= half_ang + 0.08
                    if hit:
                        hit_dmg = float(payload.get("damage", 10.0))

                elif ptype == "projectile":
                    dt = (tick - start) / MINECRAFT_TPS
                    vel = float(payload.get("velocity", 10.0))
                    grav = float(payload.get("gravity", 0.15))
                    hr = float(payload.get("hitRadius", 0.6))
                    pitch = math.radians(float(rot[0]))
                    yaw = math.radians(float(rot[1]))
                    px = ox + math.sin(yaw) * math.cos(pitch) * vel * dt
                    py = max(0.12, oy - math.sin(pitch) * vel * dt - 0.5 * grav * 9.8 * dt * dt)
                    pz = oz + math.cos(yaw) * math.cos(pitch) * vel * dt
                    cx = max(d_min[0], min(px, d_max[0]))
                    cy = max(d_min[1], min(py, d_max[1]))
                    cz = max(d_min[2], min(pz, d_max[2]))
                    if math.dist((cx, cy, cz), (px, py, pz)) <= hr:
                        hit_dmg = float(payload.get("damage", 10.0))

                if hit_dmg is not None:
                    cid = clip.get("id", "clip")
                    if cid not in unique_clips:
                        unique_clips.append(cid)
                        total_damage_once += hit_dmg
                    hit_events.append(
                        {
                            "tick": tick,
                            "clipId": cid,
                            "clipName": clip.get("name", cid),
                            "damage": hit_dmg,
                        }
                    )

    return {
        "skillId": skill.get("id", "unknown"),
        "durationTicks": duration,
        "dummyPosition": base_pos,
        "totalHitTicks": len(hit_events),
        "uniqueClipsHit": unique_clips,
        "totalDamageIfOncePerClip": total_damage_once,
        "hitEvents": hit_events,
    }


def export_skill_local(
    skill: dict[str, Any], target: str = "mythic-mobs5", preset: str = "model-engine4"
) -> dict[str, Any]:
    key = "".join(c if (c.isalnum() or c in "_-") else "_" for c in skill.get("id", "SkillDemo")) or "SkillDemo"
    if target == "vanilla-datapack":
        lines = [f"# PufferFish SkillSim 3D - Vanilla Datapack ({skill.get('name', key)})"]
        for trk in skill.get("tracks", []):
            if trk.get("muted") or not trk.get("visible", True):
                continue
            for clip in trk.get("clips", []):
                p = clip.get("payload", {})
                if p.get("type") == "particle":
                    lines.append(
                        f"execute if score @s pfsim_tick matches {clip['startTick']}..{clip['startTick'] + clip['durationTicks']} run particle minecraft:flame ~ ~1 ~ 1 1 1 0 {p.get('count', 20)} force"
                    )
        return {"target": target, "preset": preset, "filename": f"{key}.mcfunction", "content": "\n".join(lines), "warnings": []}

    lines = [f"# Xuất bởi PufferFish SkillSim 3D ({target})", f"{key}:", "  Skills:"]
    events: list[tuple[int, str]] = []
    for trk in skill.get("tracks", []):
        if trk.get("muted") or not trk.get("visible", True):
            continue
        for clip in trk.get("clips", []):
            p = clip.get("payload", {})
            pt = p.get("type")
            t = clip.get("targeter", {})
            tk = t.get("kind", "self-origin")
            off = t.get("offset", [0, 0, 0])
            if tk == "forward":
                tstr = f"@Forward{{f={fmt_num(float(t.get('forwardOffset', 0)) + float(off[2]))};y={fmt_num(float(off[1]))}}}"
            elif tk == "model-part":
                tstr = f"@ModelPart{{p={t.get('boneName') or 'root'}}}"
            elif tk == "target":
                tstr = "@Target"
            else:
                tstr = "@Self"

            rot = clip.get("rotationDeg") or [0, 0, 0]
            rot_str = (
                f";xrot={fmt_num(rot[0])};yrot={fmt_num(rot[1])};zrot={fmt_num(rot[2])}"
                if any(abs(float(x)) > 0.5 for x in rot)
                else ""
            )

            cmd = ""
            if pt == "model-animation":
                sn = p.get("stateName", "attack")
                sp = fmt_num(float(p.get("speed", 1.0)))
                if preset == "better-model":
                    cmd = f"bmstate{{s={sn};speed={sp}}} @Self"
                elif preset == "items-adder":
                    cmd = f"iaplayanim{{a={sn}}} @Self"
                elif preset == "nexo":
                    cmd = f"nexoanim{{a={sn};speed={sp}}} @Self"
                else:
                    cmd = f"state{{s={sn};sp={sp};li={fmt_num(float(p.get('lerpIn', 0.1)))};lo={fmt_num(float(p.get('lerpOut', 0.2)))}}} @Self"
            elif pt == "particle":
                mech_map = {
                    "ring": "particlering",
                    "sphere": "particlesphere",
                    "line": "particleline",
                    "helix": "particlelinehelix",
                    "orbital": "particleorbital",
                }
                mech = mech_map.get(p.get("shape", "ring"), "particles")
                cmd = f"{mech}{{p={p.get('particleId', 'reddust')};c={p.get('colorHex', '#10b981')};a={p.get('count', 24)};r={fmt_num(float(p.get('radius', 2.5)))}{rot_str}}} {tstr}"
            elif pt == "hitbox":
                dmg = fmt_num(float(p.get("damage", 10)))
                rad = fmt_num(float(p.get("radius", 3.5)))
                if p.get("shape") == "cone":
                    cmd = f"damage{{a={dmg}}} @Cone{{angle={fmt_num(float(p.get('angleDeg', 75)))};range={rad};yOffset={fmt_num(float(off[1]))}}}"
                else:
                    cmd = f"damage{{a={dmg}}} @EntitiesInRadius{{r={rad};y={fmt_num(float(off[1]))}}}"
            elif pt == "projectile":
                cmd = f"projectile{{v={fmt_num(float(p.get('velocity', 10)))};g={fmt_num(float(p.get('gravity', 0.15)))};hr={fmt_num(float(p.get('hitRadius', 0.6)))};md={clip.get('durationTicks', 24)};oH=[ - damage{{a={fmt_num(float(p.get('damage', 12)))}}} ]}} {tstr}"
            elif pt == "sound":
                cmd = f"sound{{s={p.get('soundId', 'entity.player.attack.sweep')};v={fmt_num(float(p.get('volume', 1)))};p={fmt_num(float(p.get('pitch', 1)))}}} @Self"
            elif pt == "custom-marker":
                cmd = p.get("rawLine", "")

            if cmd:
                events.append((int(clip.get("startTick", 0)), cmd))

    events.sort(key=lambda x: x[0])
    cursor = 0
    for tk_i, cmd in events:
        if tk_i > cursor:
            lines.append(f"  - delay {tk_i - cursor}")
            cursor = tk_i
        lines.append(f"  - {cmd}")

    return {"target": target, "preset": preset, "filename": f"{key}.yml", "content": "\n".join(lines), "warnings": []}


def build_preset(preset: str, start_tick: int) -> tuple[str, str, dict[str, Any]]:
    cid = f"clip_ai_{preset.replace('-', '_')}_{start_tick}"
    if preset == "cone-slash":
        return (
            "hitbox",
            "Chém quạt (AI)",
            {
                "id": cid,
                "name": "Chém quạt 75°",
                "startTick": start_tick,
                "durationTicks": 10,
                "rotationDeg": [0, 0, 0],
                "repeatCount": 0,
                "repeatIntervalTicks": 0,
                "targeter": {"kind": "forward", "offset": [0, 1.0, 0], "forwardOffset": 0.8, "radius": 4.5, "points": 0},
                "payload": {"type": "hitbox", "shape": "cone", "radius": 4.5, "height": 2.0, "angleDeg": 75.0, "boxSize": [2, 2, 2], "damage": 14.0, "colorHex": "#f59e0b"},
            },
        )
    if preset == "beam-line":
        return (
            "particle",
            "Tia năng lượng (AI)",
            {
                "id": cid,
                "name": "Beam 6 block",
                "startTick": start_tick,
                "durationTicks": 14,
                "rotationDeg": [0, 0, 0],
                "repeatCount": 0,
                "repeatIntervalTicks": 0,
                "targeter": {"kind": "forward", "offset": [0, 1.3, 0], "forwardOffset": 0.5, "radius": 6.0, "points": 42},
                "payload": {"type": "particle", "shape": "line", "particleId": "soul_fire_flame", "sprite": "soul-flame", "colorHex": "#38bdf8", "size": 1.1, "count": 42, "radius": 6.0, "height": 0.1, "speed": 0.04, "lifetimeTicks": 6, "gravity": 0.0},
            },
        )
    if preset == "helix":
        return (
            "particle",
            "Cột xoắn ốc (AI)",
            {
                "id": cid,
                "name": "Helix lửa",
                "startTick": start_tick,
                "durationTicks": 24,
                "rotationDeg": [0, 0, 0],
                "repeatCount": 0,
                "repeatIntervalTicks": 0,
                "targeter": {"kind": "self-origin", "offset": [0, 0.2, 0], "forwardOffset": 0, "radius": 1.8, "points": 52},
                "payload": {"type": "particle", "shape": "helix", "particleId": "flame", "sprite": "flame", "colorHex": "#ff7b00", "size": 1.1, "count": 52, "radius": 1.8, "height": 3.6, "speed": 0.06, "lifetimeTicks": 8, "gravity": 0.0},
            },
        )
    if preset == "projectile":
        return (
            "projectile",
            "Đạn bay (AI)",
            {
                "id": cid,
                "name": "Cầu năng lượng",
                "startTick": start_tick,
                "durationTicks": 24,
                "rotationDeg": [0, 0, 0],
                "repeatCount": 0,
                "repeatIntervalTicks": 0,
                "targeter": {"kind": "forward", "offset": [0, 1.35, 0], "forwardOffset": 0.6, "radius": 0.65, "points": 0},
                "payload": {"type": "projectile", "velocity": 10.0, "gravity": 0.15, "hitRadius": 0.65, "trailColorHex": "#f43f5e", "damage": 14.0, "onHitRadius": 1.5},
            },
        )
    return (
        "particle",
        "Vòng nổ AoE (AI)",
        {
            "id": cid,
            "name": "Vòng Ngọc Lục Bảo",
            "startTick": start_tick,
            "durationTicks": 20,
            "rotationDeg": [0, 0, 0],
            "repeatCount": 0,
            "repeatIntervalTicks": 0,
            "targeter": {"kind": "self-origin", "offset": [0, 0.35, 0], "forwardOffset": 0, "radius": 3.0, "points": 36},
            "payload": {"type": "particle", "shape": "ring", "particleId": "reddust", "sprite": "spark", "colorHex": "#10b981", "size": 1.1, "count": 36, "radius": 3.0, "height": 0.3, "speed": 0.05, "lifetimeTicks": 8, "gravity": 0.0},
        },
    )


def scan_pack_dir_local(dir_path: str) -> list[dict[str, Any]]:
    root = Path(dir_path)
    if not root.exists():
        return []
    out: list[dict[str, Any]] = []
    for p in root.rglob("*"):
        if not p.is_file():
            continue
        ext = p.suffix.lower()
        norm = str(p).replace("\\", "/").lower()
        eco = (
            "model-engine"
            if ("modelengine" in norm or "blueprints" in norm)
            else "items-adder"
            if "itemsadder" in norm
            else "nexo-oraxen"
            if ("nexo" in norm or "oraxen" in norm)
            else "better-model"
            if "bettermodel" in norm
            else "generic"
        )
        kind = None
        if ext == ".bbmodel":
            kind = "blockbench"
        elif ext == ".json" and "/models/" in norm:
            kind = "vanilla-json"
        elif ext in (".yml", ".yaml") and ("mythicmobs" in norm or "/skills/" in norm):
            kind = "mythic-yaml"
        if kind:
            out.append({"name": p.stem, "ecosystem": eco, "sourceKind": kind, "path": str(p), "animationNames": []})
    out.sort(key=lambda x: x["name"])
    return out


TOOLS_SCHEMA = [
    {"name": "get_workspace_state", "description": "Đọc toàn bộ trạng thái PufferFish SkillSim 3D (kỹ năng, tracks, clips, Dummy, xương/animation .bbmodel).", "inputSchema": {"type": "object", "properties": {}}},
    {"name": "list_model_bones_and_animations", "description": "Liệt kê tên xương/locator (@ModelPart) và animation của file .bbmodel đang nạp.", "inputSchema": {"type": "object", "properties": {}}},
    {"name": "add_effect_preset", "description": "Thêm nhanh 1 hiệu ứng mẫu vào Timeline & Viewport 3D.", "inputSchema": {"type": "object", "properties": {"preset": {"type": "string", "enum": ["cone-slash", "aoe-ring", "beam-line", "helix", "projectile"]}, "startTick": {"type": "integer", "minimum": 0}}, "required": ["preset"]}},
    {"name": "upsert_clip", "description": "Tạo mới hoặc cập nhật 1 TrackClip (startTick, durationTicks, rotationDeg, repeatCount, targeter, payload).", "inputSchema": {"type": "object", "properties": {"trackKind": {"type": "string"}, "trackName": {"type": "string"}, "clip": {"type": "object"}}, "required": ["clip"]}},
    {"name": "delete_clip", "description": "Xóa clip khỏi Timeline theo clipId.", "inputSchema": {"type": "object", "properties": {"clipId": {"type": "string"}}, "required": ["clipId"]}},
    {"name": "set_dummy_config", "description": "Chỉnh vị trí, bật/tắt hoặc tốc độ tuần tra của Dummy (0.6 × 1.8).", "inputSchema": {"type": "object", "properties": {"enabled": {"type": "boolean"}, "position": {"type": "array", "items": {"type": "number"}}, "patrolSpeed": {"type": "number"}}}},
    {"name": "simulate_skill_hits", "description": "Chạy mô phỏng va chạm 20 TPS kiểm tra kỹ năng đánh trúng Dummy ở những tick nào và tổng sát thương.", "inputSchema": {"type": "object", "properties": {}}},
    {"name": "export_skill_code", "description": "Xuất mã MythicMobs 5.x, MythicMobs 4.x hoặc Vanilla Datapack (.mcfunction).", "inputSchema": {"type": "object", "properties": {"target": {"type": "string", "enum": ["mythic-mobs5", "mythic-mobs4", "vanilla-datapack"]}, "preset": {"type": "string", "enum": ["model-engine4", "model-engine3", "better-model", "items-adder", "nexo"]}}}},
    {"name": "seek_timeline", "description": "Nhảy playhead 3D tới 1 tick cụ thể hoặc bật/tắt Play.", "inputSchema": {"type": "object", "properties": {"tick": {"type": "number", "minimum": 0}, "playing": {"type": "boolean"}}, "required": ["tick"]}},
    {"name": "scan_pack_directory", "description": "Quét thư mục ModelEngine/ItemsAdder/Nexo/MythicMobs để liệt kê .bbmodel và .yml.", "inputSchema": {"type": "object", "properties": {"dirPath": {"type": "string"}}, "required": ["dirPath"]}},
    {"name": "save_project_dir", "description": "Lưu kỹ năng đang chỉnh xuống thư mục dự án mở (project.pfsim.json + skills/*.json).", "inputSchema": {"type": "object", "properties": {"dirPath": {"type": "string"}}}},
]


class McpBridgeServer:
    def __init__(self, port: int, project_dir: str | None) -> None:
        self.port = port
        self.project_dir = project_dir
        self.live_dir = Path(__file__).resolve().parent.parent / ".pfsim-live"
        self.state: dict[str, Any] = {
            "projectDir": project_dir,
            "manifest": default_manifest(),
            "activeSkill": default_demo_skill(),
            "modelName": None,
            "boneNames": [],
            "animationNames": [],
            "currentTick": 16.0,
        }
        if project_dir:
            self._load_project_from_disk(Path(project_dir))

    def _is_file_bridge_alive(self) -> bool:
        hb = self.live_dir / "heartbeat.json"
        if not hb.exists():
            return False
        try:
            age = time.time() - hb.stat().st_mtime
            return age <= 10.0
        except Exception:
            return False

    def _send_file_command(self, cmd: dict[str, Any]) -> bool:
        if not self._is_file_bridge_alive():
            return False
        cmd_id = uuid.uuid4().hex
        cmd["id"] = cmd_id
        tmp_path = self.live_dir / "cmd.tmp"
        cmd_path = self.live_dir / "cmd.json"
        ack_path = self.live_dir / "ack.json"
        try:
            tmp_path.write_text(json.dumps(cmd, ensure_ascii=False), encoding="utf-8")
            os.replace(tmp_path, cmd_path)
            deadline = time.time() + 1.8
            while time.time() < deadline:
                if ack_path.exists():
                    try:
                        ack = json.loads(ack_path.read_text(encoding="utf-8"))
                        if ack.get("id") == cmd_id:
                            return bool(ack.get("ok"))
                    except Exception:
                        pass
                time.sleep(0.06)
        except Exception:
            return False
        return False

    def _load_project_from_disk(self, root: Path) -> None:
        mp = root / "project.pfsim.json"
        if mp.exists():
            try:
                manifest = json.loads(mp.read_text(encoding="utf-8"))
                self.state["manifest"] = manifest
                sfiles = manifest.get("skillFiles") or []
                if sfiles and (root / sfiles[0]).exists():
                    self.state["activeSkill"] = json.loads((root / sfiles[0]).read_text(encoding="utf-8"))
            except Exception:
                pass

    def _http(self, method: str, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any] | None:
        url = f"http://127.0.0.1:{self.port}{path}"
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=0.35) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception:
            return None

    def fetch_state(self) -> tuple[dict[str, Any], bool]:
        live = self._http("GET", "/state")
        if live is not None:
            self.state = live
            return live, True
        if self._is_file_bridge_alive():
            st_file = self.live_dir / "state.json"
            if st_file.exists():
                try:
                    data = json.loads(st_file.read_text(encoding="utf-8"))
                    self.state = data
                    return data, True
                except Exception:
                    pass
        return self.state, False

    def push_update(self, skill: dict[str, Any], dummy: dict[str, Any] | None = None) -> bool:
        self.state["activeSkill"] = skill
        if dummy is not None:
            self.state["manifest"]["dummy"] = dummy
        res = self._http("POST", "/skill", {"activeSkill": skill, "dummy": dummy})
        if res is not None:
            return True
        return self._send_file_command(
            {"action": "patch_skill", "activeSkill": skill, "dummy": dummy}
        )

    def handle(self, msg: dict[str, Any]) -> dict[str, Any] | None:
        if "id" not in msg or msg["id"] is None:
            return None
        req_id = msg["id"]
        method = msg.get("method", "")
        params = msg.get("params") or {}

        try:
            if method == "initialize":
                res = {
                    "protocolVersion": PROTOCOL_VERSION,
                    "capabilities": {"tools": {"listChanged": False}, "resources": {"subscribe": False, "listChanged": False}},
                    "serverInfo": {"name": "pufferfish-skillsim-3d-mcp", "version": "0.1.0"},
                    "instructions": "MCP Server điều khiển trực tiếp PufferFish SkillSim 3D. Gọi get_workspace_state trước để xem skill/xương .bbmodel/Dummy; dùng simulate_skill_hits để kiểm thử va chạm 20 TPS.",
                }
            elif method == "ping":
                res = {}
            elif method == "tools/list":
                res = {"tools": TOOLS_SCHEMA}
            elif method == "tools/call":
                res = self._call_tool(params.get("name", ""), params.get("arguments") or {})
            elif method == "resources/list":
                res = {
                    "resources": [
                        {"uri": "pfsim://workspace/state", "name": "Trạng thái Workspace SkillSim 3D", "mimeType": "application/json"},
                        {"uri": "pfsim://workspace/yaml", "name": "Mã MythicMobs YAML trực tiếp", "mimeType": "text/yaml"},
                    ]
                }
            elif method == "resources/read":
                res = self._read_resource(params.get("uri", ""))
            else:
                return {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Method not found: {method}"}}
            return {"jsonrpc": "2.0", "id": req_id, "result": res}
        except Exception as exc:
            return {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32000, "message": str(exc)}}

    def _read_resource(self, uri: str) -> dict[str, Any]:
        snap, _ = self.fetch_state()
        if uri == "pfsim://workspace/state":
            return {"contents": [{"uri": uri, "mimeType": "application/json", "text": json.dumps(snap, ensure_ascii=False, indent=2)}]}
        if uri == "pfsim://workspace/yaml":
            exp = export_skill_local(snap["activeSkill"], snap["manifest"].get("exportTarget", "mythic-mobs5"), snap["manifest"].get("animationPreset", "model-engine4"))
            return {"contents": [{"uri": uri, "mimeType": "text/yaml", "text": exp["content"]}]}
        raise ValueError(f"Resource không tồn tại: {uri}")

    def _call_tool(self, name: str, args: dict[str, Any]) -> dict[str, Any]:
        if name == "get_workspace_state":
            snap, live = self.fetch_state()
            out: Any = {"connectedToLiveGui": live, "workspace": snap}
        elif name == "list_model_bones_and_animations":
            snap, live = self.fetch_state()
            out = {
                "connectedToLiveGui": live,
                "modelName": snap.get("modelName"),
                "boneNames": snap.get("boneNames", []),
                "animationNames": snap.get("animationNames", []),
            }
        elif name == "add_effect_preset":
            snap, _ = self.fetch_state()
            preset = str(args.get("preset", "aoe-ring"))
            start_tick = int(args.get("startTick", max(0, int(snap.get("currentTick", 0)))))
            kind, trk_name, clip = build_preset(preset, start_tick)
            skill = snap["activeSkill"]
            end_tick = clip["startTick"] + clip["durationTicks"]
            if end_tick > skill["durationTicks"]:
                skill["durationTicks"] = ((end_tick + 9) // 10) * 10
            tid = f"trk_ai_{preset.replace('-', '_')}_{len(skill['tracks']) + 1}"
            skill["tracks"].append({"id": tid, "name": trk_name, "kind": kind, "muted": False, "locked": False, "visible": True, "clips": [clip]})
            live = self.push_update(skill)
            out = {"ok": True, "syncedToLiveGui": live, "trackId": tid, "clipId": clip["id"]}
        elif name == "upsert_clip":
            snap, _ = self.fetch_state()
            clip = args.get("clip")
            if not isinstance(clip, dict) or "id" not in clip:
                raise ValueError("Thiếu đối tượng `clip` hợp lệ có trường `id`")
            skill = snap["activeSkill"]
            cid = clip["id"]
            updated = False
            for trk in skill["tracks"]:
                for idx, c in enumerate(trk["clips"]):
                    if c.get("id") == cid:
                        trk["clips"][idx] = clip
                        updated = True
                        break
                if updated:
                    break
            if not updated:
                skill["tracks"].append(
                    {
                        "id": f"trk_ai_{len(skill['tracks']) + 1}",
                        "name": args.get("trackName", "AI Track"),
                        "kind": args.get("trackKind", "particle"),
                        "muted": False,
                        "locked": False,
                        "visible": True,
                        "clips": [clip],
                    }
                )
            live = self.push_update(skill)
            out = {"ok": True, "updated": updated, "clipId": cid, "syncedToLiveGui": live}
        elif name == "delete_clip":
            snap, _ = self.fetch_state()
            cid = str(args.get("clipId", ""))
            skill = snap["activeSkill"]
            removed = False
            for trk in skill["tracks"]:
                before = len(trk["clips"])
                trk["clips"] = [c for c in trk["clips"] if c.get("id") != cid]
                if len(trk["clips"]) < before:
                    removed = True
            skill["tracks"] = [t for t in skill["tracks"] if t["clips"]]
            live = self.push_update(skill)
            out = {"ok": True, "removed": removed, "syncedToLiveGui": live}
        elif name == "set_dummy_config":
            snap, _ = self.fetch_state()
            dummy = snap["manifest"]["dummy"]
            if "enabled" in args:
                dummy["enabled"] = bool(args["enabled"])
            if "position" in args and isinstance(args["position"], list) and len(args["position"]) >= 3:
                dummy["position"] = [float(args["position"][0]), float(args["position"][1]), float(args["position"][2])]
            if "patrolSpeed" in args:
                dummy["patrolSpeed"] = float(args["patrolSpeed"])
            live = self.push_update(snap["activeSkill"], dummy)
            out = {"ok": True, "dummy": dummy, "syncedToLiveGui": live}
        elif name == "simulate_skill_hits":
            snap, live = self.fetch_state()
            out = {"connectedToLiveGui": live, "simulation": simulate_hits(snap["activeSkill"], snap["manifest"]["dummy"])}
        elif name == "export_skill_code":
            snap, _ = self.fetch_state()
            target = str(args.get("target") or snap["manifest"].get("exportTarget", "mythic-mobs5"))
            preset = str(args.get("preset") or snap["manifest"].get("animationPreset", "model-engine4"))
            out = export_skill_local(snap["activeSkill"], target, preset)
        elif name == "seek_timeline":
            tick = float(args.get("tick", 0))
            playing = args.get("playing")
            res = self._http("POST", "/seek", {"tick": tick, "playing": playing})
            if res is not None:
                synced = True
            else:
                synced = self._send_file_command({"action": "seek", "tick": tick, "playing": playing})
            out = {"ok": True, "tick": tick, "playing": playing, "syncedToLiveGui": synced}
        elif name == "scan_pack_directory":
            assets = scan_pack_dir_local(str(args.get("dirPath", "")))
            out = {"count": len(assets), "assets": assets}
        elif name == "save_project_dir":
            snap, _ = self.fetch_state()
            dir_str = args.get("dirPath") or snap.get("projectDir") or self.project_dir
            if not dir_str:
                raise ValueError("Thiếu `dirPath` và chưa có thư mục dự án đang mở")
            root = Path(dir_str)
            (root / "skills").mkdir(parents=True, exist_ok=True)
            skill = snap["activeSkill"]
            rel = f"skills/{skill['id']}.json"
            manifest = snap["manifest"]
            if rel not in manifest.get("skillFiles", []):
                manifest.setdefault("skillFiles", []).append(rel)
            manifest["activeSkillId"] = skill["id"]
            (root / "project.pfsim.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
            (root / rel).write_text(json.dumps(skill, ensure_ascii=False, indent=2), encoding="utf-8")
            out = {"ok": True, "savedDir": dir_str, "skillFile": rel}
        else:
            raise ValueError(f"Tool không tồn tại: {name}")

        return {"content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False, indent=2)}]}


def main() -> None:
    parser = argparse.ArgumentParser(description="PufferFish SkillSim 3D MCP Server (stdio)")
    parser.add_argument("--port", type=int, default=47291)
    parser.add_argument("--project", type=str, default=None)
    args = parser.parse_args()

    srv = McpBridgeServer(args.port, args.project)
    for line in sys.stdin:
        trimmed = line.strip()
        if not trimmed:
            continue
        try:
            msg = json.loads(trimmed)
        except json.JSONDecodeError:
            continue
        resp = srv.handle(msg)
        if resp is not None:
            sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
