import { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  Code2,
  Copy,
  FileInput,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import { useStudioStore } from "@/stores/useStudioStore";
import {
  exportMultiSkillCodeSync,
  generateSkillCodeSync,
} from "@/services/mythicYaml";
import type {
  AnimationPreset,
  ExportTarget,
  HitboxShape,
  ParticleShape,
  ParticleSprite,
  TargeterKind,
} from "@/types/ir";

const TARGETER_OPTIONS: { value: TargeterKind; label: string }[] = [
  { value: "self-origin", label: "@Self" },
  { value: "forward", label: "@Forward" },
  { value: "origin", label: "@Origin" },
  { value: "target", label: "@Target" },
  { value: "ring", label: "@Ring" },
  { value: "players-in-radius", label: "@PIR" },
  { value: "model-part", label: "@ModelPart (Bone)" },
];

const PARTICLE_SHAPES: ParticleShape[] = [
  "ring",
  "line",
  "helix",
  "sphere",
  "spiral",
  "orbital",
  "bezier",
  "point",
];

const SPRITE_OPTIONS: { value: ParticleSprite; label: string }[] = [
  { value: "dust", label: "Dust (Reddust)" },
  { value: "spark", label: "Spark (End Rod)" },
  { value: "flame", label: "Flame (Lửa)" },
  { value: "soul-flame", label: "Soul Flame (Lửa lam)" },
  { value: "sweep", label: "Sweep (Lưỡi chém)" },
  { value: "crit", label: "Crit (Sao)" },
];

const HITBOX_SHAPES: HitboxShape[] = ["cone", "sphere", "cylinder", "box"];
const QUICK_COLORS = ["#10b981", "#38bdf8", "#f59e0b", "#f43f5e", "#a855f7", "#ffffff"];

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onStart?: () => void;
  onChange: (val: number) => void;
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  unit = "",
  onStart,
  onChange,
}: SliderRowProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-studio-muted">{label}</span>
        <span className="font-mono font-semibold text-studio-text">
          {Number.isInteger(value) ? value : value.toFixed(2)}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={onStart}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 rounded-lg accent-emerald-500 cursor-pointer"
      />
    </div>
  );
}

interface InspectorPanelProps {
  widthPx: number;
}

export function InspectorPanel({ widthPx }: InspectorPanelProps) {
  const { t } = useI18n();
  const rightTab = useStudioStore((s) => s.rightTab);
  const setRightTab = useStudioStore((s) => s.setRightTab);

  const selection = useStudioStore((s) => s.selection);
  const skills = useStudioStore((s) => s.skills);
  const activeSkill = useStudioStore((s) => s.activeSkill);
  const dummies = useStudioStore((s) => s.dummies);
  const exportTarget = useStudioStore((s) => s.manifest.exportTarget);
  const animPreset = useStudioStore((s) => s.manifest.animationPreset);
  const loadedModel = useStudioStore((s) => s.loadedModel);

  const pushHistory = useStudioStore((s) => s.pushHistory);
  const updateClip = useStudioStore((s) => s.updateClip);
  const updateDummyById = useStudioStore((s) => s.updateDummyById);
  const duplicateSelectedClip = useStudioStore((s) => s.duplicateSelectedClip);
  const deleteSelectedClip = useStudioStore((s) => s.deleteSelectedClip);
  const setExportConfig = useStudioStore((s) => s.setExportConfig);
  const importSkillFromYaml = useStudioStore((s) => s.importSkillFromYaml);
  const importMultiSkillFromYaml = useStudioStore((s) => s.importMultiSkillFromYaml);

  const [copiedYaml, setCopiedYaml] = useState(false);
  const [exportAllSkills, setExportAllSkills] = useState(false);
  const [showQuickImport, setShowQuickImport] = useState(false);
  const [yamlDraft, setYamlDraft] = useState("");
  const [importError, setImportError] = useState<string | null>(null);

  const selectedDummy =
    selection?.kind === "dummy"
      ? dummies.find((d) => d.id === selection.dummyId) ?? dummies[0]
      : null;

  const selectedClip =
    selection?.kind === "clip"
      ? activeSkill.tracks
          .find((trk) => trk.id === selection.trackId)
          ?.clips.find((c) => c.id === selection.clipId) ?? null
      : null;

  const liveExport = useMemo(
    () =>
      exportAllSkills
        ? exportMultiSkillCodeSync(skills, exportTarget, animPreset, "BossSkills")
        : generateSkillCodeSync(activeSkill, exportTarget, animPreset),
    [exportAllSkills, skills, activeSkill, exportTarget, animPreset]
  );

  const handleCopyYaml = async () => {
    await navigator.clipboard.writeText(liveExport.content);
    setCopiedYaml(true);
    setTimeout(() => setCopiedYaml(false), 1500);
  };

  const handleApplyQuickImport = () => {
    setImportError(null);
    const multiCount = importMultiSkillFromYaml(yamlDraft);
    if (multiCount > 0) {
      setShowQuickImport(false);
      setYamlDraft("");
      return;
    }
    const report = importSkillFromYaml(yamlDraft);
    if (report.warnings.length > 0 && report.skill.tracks.length === 0) {
      setImportError(report.warnings[0]);
      return;
    }
    setShowQuickImport(false);
    setYamlDraft("");
  };

  const rotDeg = selectedClip?.rotationDeg ?? [0, 0, 0];

  return (
    <aside
      style={{ width: `${widthPx}px` }}
      className="shrink-0 bg-slatebg-panel border-l border-studio-border flex flex-col min-h-0"
    >
      {/* Thanh 2 Tab: Thuộc tính | Live YAML */}
      <div className="h-9 px-2 border-b border-studio-border bg-slatebg-elevated flex items-center gap-1 shrink-0">
        <button
          onClick={() => setRightTab("inspector")}
          className={`flex-1 h-7 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
            rightTab === "inspector"
              ? "bg-studio-accent-soft text-studio-accent border border-studio-accent/35"
              : "text-studio-muted hover:text-studio-text hover:bg-slatebg-hover"
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{t("inspector.tabInspector")}</span>
        </button>

        <button
          onClick={() => setRightTab("yaml")}
          className={`flex-1 h-7 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
            rightTab === "yaml"
              ? "bg-studio-accent-soft text-studio-accent border border-studio-accent/35"
              : "text-studio-muted hover:text-studio-text hover:bg-slatebg-hover"
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>{t("inspector.tabYaml")}</span>
        </button>
      </div>

      {rightTab === "inspector" && (
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {selection?.kind === "dummy" && selectedDummy && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-studio-text">
                  {selectedDummy.name} (0.6 × 1.8)
                </span>
                <label className="flex items-center gap-1.5 text-[11px] text-studio-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedDummy.enabled}
                    onChange={(e) =>
                      updateDummyById(
                        selectedDummy.id,
                        (d) => {
                          d.enabled = e.target.checked;
                        },
                        true
                      )
                    }
                    className="accent-violet-500"
                  />
                  <span>{t("inspector.dummyEnabled")}</span>
                </label>
              </div>
              <p className="text-[11px] text-studio-subtle leading-relaxed">
                {t("inspector.hitboxSize")}
              </p>

              <div className="space-y-3 pt-1">
                <SliderRow
                  label={t("inspector.posX")}
                  value={selectedDummy.position[0]}
                  min={-10}
                  max={10}
                  step={0.25}
                  unit="b"
                  onStart={pushHistory}
                  onChange={(val) =>
                    updateDummyById(selectedDummy.id, (d) => {
                      d.position[0] = val;
                    })
                  }
                />
                <SliderRow
                  label={t("inspector.posY")}
                  value={selectedDummy.position[1]}
                  min={0}
                  max={6}
                  step={0.25}
                  unit="b"
                  onStart={pushHistory}
                  onChange={(val) =>
                    updateDummyById(selectedDummy.id, (d) => {
                      d.position[1] = val;
                    })
                  }
                />
                <SliderRow
                  label={t("inspector.posZ")}
                  value={selectedDummy.position[2]}
                  min={-10}
                  max={12}
                  step={0.25}
                  unit="b"
                  onStart={pushHistory}
                  onChange={(val) =>
                    updateDummyById(selectedDummy.id, (d) => {
                      d.position[2] = val;
                    })
                  }
                />
                <SliderRow
                  label="Tốc độ Dummy tuần tra"
                  value={selectedDummy.patrolSpeed ?? 0}
                  min={0}
                  max={4}
                  step={0.25}
                  unit=" rad/s"
                  onStart={pushHistory}
                  onChange={(val) =>
                    updateDummyById(selectedDummy.id, (d) => {
                      d.patrolSpeed = val;
                    })
                  }
                />
              </div>
            </div>
          )}

          {selection?.kind === "clip" && selectedClip && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-studio-border">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-studio-text truncate">
                    {selectedClip.name}
                  </div>
                  <div className="text-[10px] font-mono text-studio-subtle">
                    Tick {selectedClip.startTick} →{" "}
                    {selectedClip.startTick + selectedClip.durationTicks} ({selectedClip.durationTicks}t)
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={duplicateSelectedClip}
                    className="p-1.5 rounded bg-slatebg-elevated hover:bg-slatebg-hover border border-studio-border text-studio-muted hover:text-studio-text"
                    title={t("timeline.duplicate")}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={deleteSelectedClip}
                    className="p-1.5 rounded bg-slatebg-elevated hover:bg-rose-500/15 border border-studio-border text-studio-muted hover:text-rose-400"
                    title={t("timeline.delete")}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {selectedClip.payload.type === "particle" && (
                <section className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-studio-muted">{t("inspector.shape")}</span>
                      <select
                        value={selectedClip.payload.shape}
                        onChange={(e) =>
                          updateClip(
                            selection.trackId,
                            selection.clipId,
                            (c) => {
                              if (c.payload.type === "particle") {
                                c.payload.shape = e.target.value as ParticleShape;
                              }
                            },
                            true
                          )
                        }
                        className="studio-input w-full capitalize"
                      >
                        {PARTICLE_SHAPES.map((shape) => (
                          <option key={shape} value={shape}>
                            {shape}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] text-studio-muted">Sprite MC</span>
                      <select
                        value={selectedClip.payload.sprite ?? "dust"}
                        onChange={(e) =>
                          updateClip(
                            selection.trackId,
                            selection.clipId,
                            (c) => {
                              if (c.payload.type === "particle") {
                                c.payload.sprite = e.target.value as ParticleSprite;
                              }
                            },
                            true
                          )
                        }
                        className="studio-input w-full"
                      >
                        {SPRITE_OPTIONS.map((sp) => (
                          <option key={sp.value} value={sp.value}>
                            {sp.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <SliderRow
                    label={t("inspector.radius")}
                    value={selectedClip.payload.radius}
                    min={0.2}
                    max={12}
                    step={0.2}
                    unit="b"
                    onStart={pushHistory}
                    onChange={(val) =>
                      updateClip(selection.trackId, selection.clipId, (c) => {
                        if (c.payload.type === "particle") c.payload.radius = val;
                      })
                    }
                  />

                  <SliderRow
                    label={t("inspector.height")}
                    value={selectedClip.payload.height}
                    min={0}
                    max={8}
                    step={0.1}
                    unit="b"
                    onStart={pushHistory}
                    onChange={(val) =>
                      updateClip(selection.trackId, selection.clipId, (c) => {
                        if (c.payload.type === "particle") c.payload.height = val;
                      })
                    }
                  />

                  <SliderRow
                    label={t("inspector.count")}
                    value={selectedClip.payload.count}
                    min={4}
                    max={200}
                    step={2}
                    onStart={pushHistory}
                    onChange={(val) =>
                      updateClip(selection.trackId, selection.clipId, (c) => {
                        if (c.payload.type === "particle") c.payload.count = Math.round(val);
                      })
                    }
                  />

                  <div className="space-y-1.5">
                    <span className="text-[11px] text-studio-muted">{t("inspector.color")}</span>
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        {QUICK_COLORS.map((hex) => (
                          <button
                            key={hex}
                            onClick={() =>
                              updateClip(
                                selection.trackId,
                                selection.clipId,
                                (c) => {
                                  if (c.payload.type === "particle") c.payload.colorHex = hex;
                                },
                                true
                              )
                            }
                            style={{ backgroundColor: hex }}
                            className={`w-5 h-5 rounded-full border ${
                              selectedClip.payload.type === "particle" &&
                              selectedClip.payload.colorHex.toLowerCase() === hex
                                ? "border-white scale-110"
                                : "border-white/25"
                            }`}
                          />
                        ))}
                      </div>
                      <input
                        type="color"
                        value={selectedClip.payload.colorHex}
                        onChange={(e) =>
                          updateClip(selection.trackId, selection.clipId, (c) => {
                            if (c.payload.type === "particle") c.payload.colorHex = e.target.value;
                          })
                        }
                        className="h-6 w-9 bg-transparent border border-studio-border rounded cursor-pointer"
                      />
                    </div>
                  </div>
                </section>
              )}

              {selectedClip.payload.type === "hitbox" && (
                <section className="space-y-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-studio-muted">{t("inspector.shape")}</span>
                    <select
                      value={selectedClip.payload.shape}
                      onChange={(e) =>
                        updateClip(
                          selection.trackId,
                          selection.clipId,
                          (c) => {
                            if (c.payload.type === "hitbox") {
                              c.payload.shape = e.target.value as HitboxShape;
                            }
                          },
                          true
                        )
                      }
                      className="studio-input w-full capitalize"
                    >
                      {HITBOX_SHAPES.map((shape) => (
                        <option key={shape} value={shape}>
                          {shape}
                        </option>
                      ))}
                    </select>
                  </label>

                  <SliderRow
                    label={t("inspector.radius")}
                    value={selectedClip.payload.radius}
                    min={0.5}
                    max={14}
                    step={0.25}
                    unit="b"
                    onStart={pushHistory}
                    onChange={(val) =>
                      updateClip(selection.trackId, selection.clipId, (c) => {
                        if (c.payload.type === "hitbox") c.payload.radius = val;
                      })
                    }
                  />

                  {selectedClip.payload.shape === "cone" ? (
                    <SliderRow
                      label={t("inspector.coneAngle")}
                      value={selectedClip.payload.angleDeg}
                      min={15}
                      max={360}
                      step={5}
                      unit="°"
                      onStart={pushHistory}
                      onChange={(val) =>
                        updateClip(selection.trackId, selection.clipId, (c) => {
                          if (c.payload.type === "hitbox") c.payload.angleDeg = val;
                        })
                      }
                    />
                  ) : (
                    <SliderRow
                      label={t("inspector.height")}
                      value={selectedClip.payload.height}
                      min={0.4}
                      max={8}
                      step={0.2}
                      unit="b"
                      onStart={pushHistory}
                      onChange={(val) =>
                        updateClip(selection.trackId, selection.clipId, (c) => {
                          if (c.payload.type === "hitbox") c.payload.height = val;
                        })
                      }
                    />
                  )}

                  <SliderRow
                    label={t("inspector.damage")}
                    value={selectedClip.payload.damage}
                    min={1}
                    max={100}
                    step={1}
                    unit=" DMG"
                    onStart={pushHistory}
                    onChange={(val) =>
                      updateClip(selection.trackId, selection.clipId, (c) => {
                        if (c.payload.type === "hitbox") c.payload.damage = val;
                      })
                    }
                  />
                </section>
              )}

              {selectedClip.payload.type === "projectile" && (
                <section className="space-y-3">
                  <SliderRow
                    label={t("inspector.velocity")}
                    value={selectedClip.payload.velocity}
                    min={2}
                    max={30}
                    step={0.5}
                    unit=" b/s"
                    onStart={pushHistory}
                    onChange={(val) =>
                      updateClip(selection.trackId, selection.clipId, (c) => {
                        if (c.payload.type === "projectile") c.payload.velocity = val;
                      })
                    }
                  />
                  <SliderRow
                    label={t("inspector.gravity")}
                    value={selectedClip.payload.gravity}
                    min={0}
                    max={1.5}
                    step={0.05}
                    onStart={pushHistory}
                    onChange={(val) =>
                      updateClip(selection.trackId, selection.clipId, (c) => {
                        if (c.payload.type === "projectile") c.payload.gravity = val;
                      })
                    }
                  />
                  <SliderRow
                    label={t("inspector.hitRadius")}
                    value={selectedClip.payload.hitRadius}
                    min={0.2}
                    max={3}
                    step={0.1}
                    unit="b"
                    onStart={pushHistory}
                    onChange={(val) =>
                      updateClip(selection.trackId, selection.clipId, (c) => {
                        if (c.payload.type === "projectile") c.payload.hitRadius = val;
                      })
                    }
                  />
                  <SliderRow
                    label={t("inspector.damage")}
                    value={selectedClip.payload.damage}
                    min={1}
                    max={100}
                    step={1}
                    unit=" DMG"
                    onStart={pushHistory}
                    onChange={(val) =>
                      updateClip(selection.trackId, selection.clipId, (c) => {
                        if (c.payload.type === "projectile") c.payload.damage = val;
                      })
                    }
                  />
                </section>
              )}

              {selectedClip.payload.type === "model-animation" && (
                <section className="space-y-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-studio-muted">
                      {t("inspector.animState")}
                    </span>
                    {loadedModel && loadedModel.animations.length > 0 ? (
                      <select
                        value={selectedClip.payload.stateName}
                        onChange={(e) =>
                          updateClip(
                            selection.trackId,
                            selection.clipId,
                            (c) => {
                              if (c.payload.type === "model-animation") {
                                c.payload.stateName = e.target.value;
                                c.name = e.target.value;
                              }
                            },
                            true
                          )
                        }
                        className="studio-input w-full font-mono"
                      >
                        {loadedModel.animations.map((a) => (
                          <option key={a.name} value={a.name}>
                            {a.name} ({a.lengthSec.toFixed(1)}s)
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={selectedClip.payload.stateName}
                        onChange={(e) =>
                          updateClip(selection.trackId, selection.clipId, (c) => {
                            if (c.payload.type === "model-animation") {
                              c.payload.stateName = e.target.value;
                              c.name = e.target.value;
                            }
                          })
                        }
                        className="studio-input w-full font-mono"
                      />
                    )}
                  </label>

                  <SliderRow
                    label={t("inspector.animSpeed")}
                    value={selectedClip.payload.speed}
                    min={0.2}
                    max={2.5}
                    step={0.1}
                    unit="x"
                    onStart={pushHistory}
                    onChange={(val) =>
                      updateClip(selection.trackId, selection.clipId, (c) => {
                        if (c.payload.type === "model-animation") c.payload.speed = val;
                      })
                    }
                  />
                </section>
              )}

              {selectedClip.payload.type === "custom-marker" && (
                <div className="p-2.5 rounded-lg bg-slatebg-input border border-studio-border space-y-1">
                  <div className="text-[10px] uppercase text-amber-400 font-semibold">
                    Addon / Mechanic gốc
                  </div>
                  <code className="block text-[11px] font-mono text-studio-text break-all">
                    {selectedClip.payload.rawLine}
                  </code>
                </div>
              )}

              {/* NHÓM NÂNG CAO ĐÓNG/MỞ: Góc xoay 3D, Repeat, Thời gian & Targeter */}
              <details className="group rounded-lg bg-slatebg-elevated/60 border border-studio-border">
                <summary className="px-2.5 py-2 text-[11px] font-medium text-studio-muted cursor-pointer flex items-center justify-between list-none hover:text-studio-text">
                  <span>{t("inspector.advancedSection")}</span>
                  <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" />
                </summary>

                <div className="px-2.5 pb-3 pt-1 space-y-3 border-t border-studio-border/60">
                  <label className="block space-y-1">
                    <span className="text-[10px] text-studio-subtle">{t("inspector.clipName")}</span>
                    <input
                      type="text"
                      value={selectedClip.name}
                      onChange={(e) =>
                        updateClip(selection.trackId, selection.clipId, (c) => {
                          c.name = e.target.value;
                        })
                      }
                      className="studio-input w-full"
                    />
                  </label>

                  {/* Góc xoay 3 trục (đồng bộ 2 chiều với Gizmo E) */}
                  {selectedClip.payload.type !== "model-animation" && (
                    <div className="space-y-2 pt-1">
                      <div className="text-[10px] font-semibold uppercase text-studio-subtle">
                        Góc xoay 3D (Phím E)
                      </div>
                      <SliderRow
                        label="Pitch (X)"
                        value={rotDeg[0]}
                        min={-180}
                        max={180}
                        step={5}
                        unit="°"
                        onStart={pushHistory}
                        onChange={(v) =>
                          updateClip(selection.trackId, selection.clipId, (c) => {
                            const prev = c.rotationDeg ?? [0, 0, 0];
                            c.rotationDeg = [v, prev[1], prev[2]];
                          })
                        }
                      />
                      <SliderRow
                        label="Yaw (Y)"
                        value={rotDeg[1]}
                        min={-180}
                        max={180}
                        step={5}
                        unit="°"
                        onStart={pushHistory}
                        onChange={(v) =>
                          updateClip(selection.trackId, selection.clipId, (c) => {
                            const prev = c.rotationDeg ?? [0, 0, 0];
                            c.rotationDeg = [prev[0], v, prev[2]];
                          })
                        }
                      />
                      <SliderRow
                        label="Roll (Z - Chém nghiêng)"
                        value={rotDeg[2]}
                        min={-180}
                        max={180}
                        step={5}
                        unit="°"
                        onStart={pushHistory}
                        onChange={(v) =>
                          updateClip(selection.trackId, selection.clipId, (c) => {
                            const prev = c.rotationDeg ?? [0, 0, 0];
                            c.rotationDeg = [prev[0], prev[1], v];
                          })
                        }
                      />
                    </div>
                  )}

                  {/* Repeat / RepeatInterval */}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[10px] text-studio-subtle">Số lần lặp (repeat)</span>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        value={selectedClip.repeatCount ?? 0}
                        onChange={(e) =>
                          updateClip(selection.trackId, selection.clipId, (c) => {
                            c.repeatCount = Math.max(0, parseInt(e.target.value || "0", 10));
                          })
                        }
                        className="studio-input w-full font-mono"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] text-studio-subtle">Cách nhau (ticks)</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={selectedClip.repeatIntervalTicks ?? 0}
                        onChange={(e) =>
                          updateClip(selection.trackId, selection.clipId, (c) => {
                            c.repeatIntervalTicks = Math.max(
                              0,
                              parseInt(e.target.value || "0", 10)
                            );
                          })
                        }
                        className="studio-input w-full font-mono"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[10px] text-studio-subtle">
                        {t("inspector.startTick")}
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={selectedClip.startTick}
                        onChange={(e) =>
                          updateClip(selection.trackId, selection.clipId, (c) => {
                            c.startTick = Math.max(0, parseInt(e.target.value || "0", 10));
                          })
                        }
                        className="studio-input w-full font-mono"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] text-studio-subtle">
                        {t("inspector.durationTicks")}
                      </span>
                      <input
                        type="number"
                        min={1}
                        value={selectedClip.durationTicks}
                        onChange={(e) =>
                          updateClip(selection.trackId, selection.clipId, (c) => {
                            c.durationTicks = Math.max(1, parseInt(e.target.value || "1", 10));
                          })
                        }
                        className="studio-input w-full font-mono"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-[10px] text-studio-subtle">
                      {t("inspector.targeterKind")}
                    </span>
                    <select
                      value={selectedClip.targeter.kind}
                      onChange={(e) =>
                        updateClip(
                          selection.trackId,
                          selection.clipId,
                          (c) => {
                            c.targeter.kind = e.target.value as TargeterKind;
                          },
                          true
                        )
                      }
                      className="studio-input w-full font-mono"
                    >
                      {TARGETER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  {selectedClip.targeter.kind === "model-part" && (
                    <label className="block space-y-1">
                      <span className="text-[10px] text-studio-subtle">
                        {t("inspector.boneName")}
                      </span>
                      {loadedModel && loadedModel.boneNames.length > 0 ? (
                        <select
                          value={selectedClip.targeter.boneName ?? ""}
                          onChange={(e) =>
                            updateClip(
                              selection.trackId,
                              selection.clipId,
                              (c) => {
                                c.targeter.boneName = e.target.value;
                              },
                              true
                            )
                          }
                          className="studio-input w-full font-mono"
                        >
                          <option value="">-- Chọn xương --</option>
                          {loadedModel.boneNames.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          placeholder="right_hand"
                          value={selectedClip.targeter.boneName ?? ""}
                          onChange={(e) =>
                            updateClip(selection.trackId, selection.clipId, (c) => {
                              c.targeter.boneName = e.target.value;
                            })
                          }
                          className="studio-input w-full font-mono"
                        />
                      )}
                    </label>
                  )}

                  {selectedClip.targeter.kind === "forward" && (
                    <label className="block space-y-1">
                      <span className="text-[10px] text-studio-subtle">
                        {t("inspector.forwardOffset")}
                      </span>
                      <input
                        type="number"
                        step={0.25}
                        value={selectedClip.targeter.forwardOffset}
                        onChange={(e) =>
                          updateClip(selection.trackId, selection.clipId, (c) => {
                            c.targeter.forwardOffset = parseFloat(e.target.value || "0");
                          })
                        }
                        className="studio-input w-full font-mono"
                      />
                    </label>
                  )}

                  <div className="grid grid-cols-3 gap-1.5">
                    {([0, 1, 2] as const).map((axis) => (
                      <label key={axis} className="space-y-1">
                        <span className="block text-[10px] text-studio-subtle">
                          {axis === 0
                            ? t("inspector.offsetX")
                            : axis === 1
                              ? t("inspector.offsetY")
                              : t("inspector.offsetZ")}
                        </span>
                        <input
                          type="number"
                          step={0.25}
                          value={selectedClip.targeter.offset[axis]}
                          onChange={(e) =>
                            updateClip(selection.trackId, selection.clipId, (c) => {
                              c.targeter.offset[axis] = parseFloat(e.target.value || "0");
                            })
                          }
                          className="studio-input w-full font-mono"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </details>
            </div>
          )}

          {(!selection || selection.kind === "boss") && (
            <div className="text-xs text-studio-muted leading-relaxed">
              {t("inspector.noSelection")}
            </div>
          )}
        </div>
      )}

      {rightTab === "yaml" && (
        <div className="flex-1 flex flex-col min-h-0 p-2.5 gap-2.5">
          <div className="grid grid-cols-2 gap-1.5 shrink-0">
            <select
              value={exportTarget}
              onChange={(e) => setExportConfig(e.target.value as ExportTarget, animPreset)}
              className="studio-input text-[11px]"
            >
              <option value="mythic-mobs5">MythicMobs 5.x</option>
              <option value="mythic-mobs4">MythicMobs 4.x</option>
              <option value="vanilla-datapack">Datapack</option>
            </select>

            <select
              value={animPreset}
              onChange={(e) => setExportConfig(exportTarget, e.target.value as AnimationPreset)}
              className="studio-input text-[11px]"
            >
              <option value="model-engine4">MEG 4</option>
              <option value="model-engine3">MEG 3</option>
              <option value="better-model">BetterModel</option>
              <option value="items-adder">ItemsAdder</option>
              <option value="nexo">Nexo / Oraxen</option>
            </select>
          </div>

          {skills.length > 1 && (
            <div className="grid grid-cols-2 gap-1 bg-slatebg-input border border-studio-border rounded-md p-0.5 shrink-0">
              <button
                onClick={() => setExportAllSkills(false)}
                className={`py-1 rounded text-[10px] font-medium transition-colors ${
                  !exportAllSkills ? "bg-studio-accent text-white" : "text-studio-muted"
                }`}
              >
                Skill hiện tại
              </button>
              <button
                onClick={() => setExportAllSkills(true)}
                className={`py-1 rounded text-[10px] font-medium transition-colors ${
                  exportAllSkills ? "bg-studio-accent text-white" : "text-studio-muted"
                }`}
              >
                Gộp tất cả ({skills.length})
              </button>
            </div>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={handleCopyYaml}
              className="flex-1 h-7 rounded-md bg-studio-accent hover:bg-studio-accent-hover text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              {copiedYaml ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedYaml ? t("liveYaml.copied") : t("liveYaml.copyOneClick")}</span>
            </button>

            <button
              onClick={() => {
                setShowQuickImport((v) => !v);
                setImportError(null);
              }}
              className={`h-7 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1 transition-colors ${
                showQuickImport
                  ? "bg-studio-accent-soft border-studio-accent text-studio-accent"
                  : "bg-slatebg-elevated border-studio-border text-studio-muted hover:text-studio-text"
              }`}
              title={t("liveYaml.quickImportBtn")}
            >
              <FileInput className="w-3.5 h-3.5" />
              <span>Import</span>
            </button>
          </div>

          {showQuickImport && (
            <div className="p-2 rounded-lg bg-slatebg-elevated border border-studio-accent/40 space-y-2 shrink-0">
              <textarea
                rows={6}
                value={yamlDraft}
                onChange={(e) => setYamlDraft(e.target.value)}
                placeholder={t("liveYaml.importPlaceholder")}
                className="studio-input w-full font-mono text-[11px] leading-relaxed resize-y select-text"
              />
              {importError && <div className="text-[11px] text-rose-400">{importError}</div>}
              <div className="flex items-center justify-end gap-1.5">
                <button
                  onClick={() => setShowQuickImport(false)}
                  className="h-6 px-2.5 rounded text-[11px] text-studio-muted hover:text-studio-text"
                >
                  {t("liveYaml.cancel")}
                </button>
                <button
                  onClick={handleApplyQuickImport}
                  disabled={!yamlDraft.trim()}
                  className="h-6 px-3 rounded bg-studio-accent hover:bg-studio-accent-hover disabled:opacity-40 text-white text-[11px] font-semibold"
                >
                  {t("liveYaml.applyImport")}
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 min-h-0 rounded-lg bg-slatebg-input border border-studio-border overflow-auto p-2.5">
            <pre className="text-[11px] font-mono text-studio-text leading-relaxed whitespace-pre-wrap break-all select-text">
              {liveExport.content}
            </pre>
          </div>
        </div>
      )}
    </aside>
  );
}
