import { useRef, useState, type ChangeEvent } from "react";
import {
  Bone,
  Box,
  ChevronDown,
  Clock,
  Crosshair,
  Eye,
  EyeOff,
  FileCode2,
  Film,
  Flame,
  FolderSearch,
  Layers,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
} from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import { useStudioStore } from "@/stores/useStudioStore";
import { AddEffectMenu } from "@/components/shared/AddEffectMenu";
import { BOSS_SKILL_TEMPLATES } from "@/services/bossTemplates";
import {
  isTauriRuntime,
  openProjectDirByPath,
  pickAndScanPackDir,
  readTextFileFromDisk,
} from "@/services/tauriBridge";
import type { DiscoveredPackAsset, TrackKind } from "@/types/ir";

function trackIcon(kind: TrackKind) {
  switch (kind) {
    case "model-animation":
      return <Film className="w-3.5 h-3.5 text-sky-400" />;
    case "particle":
      return <Sparkles className="w-3.5 h-3.5 text-emerald-400" />;
    case "projectile":
      return <Flame className="w-3.5 h-3.5 text-rose-400" />;
    case "hitbox":
      return <Crosshair className="w-3.5 h-3.5 text-amber-400" />;
    case "timing-sound":
      return <Volume2 className="w-3.5 h-3.5 text-cyan-400" />;
    default:
      return <Box className="w-3.5 h-3.5 text-slate-400" />;
  }
}

interface OutlinerPanelProps {
  widthPx: number;
}

export function OutlinerPanel({ widthPx }: OutlinerPanelProps) {
  const { t, language } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [packQuery, setPackQuery] = useState("");

  const leftTab = useStudioStore((s) => s.leftTab);
  const setLeftTab = useStudioStore((s) => s.setLeftTab);

  const skills = useStudioStore((s) => s.skills);
  const activeSkill = useStudioStore((s) => s.activeSkill);
  const dummies = useStudioStore((s) => s.dummies);
  const dummyHitsById = useStudioStore((s) => s.dummyHitsById);
  const selection = useStudioStore((s) => s.selection);
  const loadedModel = useStudioStore((s) => s.loadedModel);
  const previewAnimName = useStudioStore((s) => s.previewAnimName);
  const packDir = useStudioStore((s) => s.packDir);
  const packAssets = useStudioStore((s) => s.packAssets);
  const recentProjects = useStudioStore((s) => s.recentProjects);

  const setSelection = useStudioStore((s) => s.setSelection);
  const selectSkill = useStudioStore((s) => s.selectSkill);
  const createNewSkill = useStudioStore((s) => s.createNewSkill);
  const deleteSkill = useStudioStore((s) => s.deleteSkill);
  const addDummy = useStudioStore((s) => s.addDummy);
  const removeDummy = useStudioStore((s) => s.removeDummy);
  const toggleTrackVisibility = useStudioStore((s) => s.toggleTrackVisibility);
  const toggleTrackMute = useStudioStore((s) => s.toggleTrackMute);
  const loadModelFromText = useStudioStore((s) => s.loadModelFromText);
  const clearLoadedModel = useStudioStore((s) => s.clearLoadedModel);
  const setPreviewAnimName = useStudioStore((s) => s.setPreviewAnimName);
  const bindBoneToSelectedClip = useStudioStore((s) => s.bindBoneToSelectedClip);
  const setPackScanResults = useStudioStore((s) => s.setPackScanResults);
  const importMultiSkillFromYaml = useStudioStore((s) => s.importMultiSkillFromYaml);
  const importSkillFromYaml = useStudioStore((s) => s.importSkillFromYaml);
  const loadTemplateSkill = useStudioStore((s) => s.loadTemplateSkill);
  const hydrateWorkspace = useStudioStore((s) => s.hydrateWorkspace);
  const setStatusMessage = useStudioStore((s) => s.setStatusMessage);

  const handleModelFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      loadModelFromText(file.name, text);
    } catch (err) {
      setStatusMessage(`Lỗi nạp model: ${String(err)}`);
    }
  };

  const handleScanPack = async () => {
    if (!isTauriRuntime()) {
      setStatusMessage(t("status.webMode"));
      return;
    }
    try {
      const res = await pickAndScanPackDir();
      if (res) setPackScanResults(res.dir, res.assets);
    } catch (err) {
      setStatusMessage(`Lỗi quét Pack: ${String(err)}`);
    }
  };

  const handleOpenPackAsset = async (asset: DiscoveredPackAsset) => {
    try {
      const text = await readTextFileFromDisk(asset.path);
      if (asset.sourceKind === "mythic-yaml") {
        const count = importMultiSkillFromYaml(text);
        if (count === 0) importSkillFromYaml(text);
        setLeftTab("scene");
      } else {
        loadModelFromText(
          `${asset.name}.${asset.sourceKind === "blockbench" ? "bbmodel" : "json"}`,
          text
        );
      }
    } catch (err) {
      setStatusMessage(`Không thể mở tệp Pack: ${String(err)}`);
    }
  };

  const handleOpenRecent = async (dirPath: string) => {
    try {
      const ws = await openProjectDirByPath(dirPath);
      if (ws) {
        hydrateWorkspace(ws);
        setLeftTab("scene");
      }
    } catch (err) {
      setStatusMessage(`Không thể mở dự án gần đây: ${String(err)}`);
    }
  };

  const filteredPack = packAssets.filter((a) =>
    a.name.toLowerCase().includes(packQuery.trim().toLowerCase())
  );

  return (
    <aside
      style={{ width: `${widthPx}px` }}
      className="shrink-0 bg-slatebg-panel border-r border-studio-border flex flex-col min-h-0"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".bbmodel,.json"
        onChange={handleModelFile}
        className="hidden"
      />

      {/* 3 Tab: Cảnh 3D | Pack | Mẫu */}
      <div className="h-9 px-1.5 border-b border-studio-border bg-slatebg-elevated flex items-center gap-1 shrink-0">
        <button
          onClick={() => setLeftTab("scene")}
          className={`flex-1 h-7 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
            leftTab === "scene"
              ? "bg-studio-accent-soft text-studio-accent border border-studio-accent/35"
              : "text-studio-muted hover:text-studio-text hover:bg-slatebg-hover"
          }`}
        >
          <Layers className="w-3 h-3" />
          <span>Cảnh 3D</span>
        </button>

        <button
          onClick={() => setLeftTab("pack")}
          className={`flex-1 h-7 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
            leftTab === "pack"
              ? "bg-studio-accent-soft text-studio-accent border border-studio-accent/35"
              : "text-studio-muted hover:text-studio-text hover:bg-slatebg-hover"
          }`}
        >
          <FolderSearch className="w-3 h-3" />
          <span>Pack</span>
        </button>

        <button
          onClick={() => setLeftTab("templates")}
          className={`flex-1 h-7 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
            leftTab === "templates"
              ? "bg-studio-accent-soft text-studio-accent border border-studio-accent/35"
              : "text-studio-muted hover:text-studio-text hover:bg-slatebg-hover"
          }`}
        >
          <Wand2 className="w-3 h-3" />
          <span>Mẫu</span>
        </button>
      </div>

      {/* TAB 1: CẢNH 3D, MULTI-SKILL & MULTI-DUMMY */}
      {leftTab === "scene" && (
        <div className="flex-1 overflow-y-auto p-2 space-y-3.5">
          {/* Danh sách Multi-Skill trong cùng 1 Boss Project */}
          <section className="space-y-1">
            <div className="px-1 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-studio-subtle">
                Chiêu của Boss ({skills.length})
              </span>
              <button
                onClick={createNewSkill}
                className="text-[10px] px-1.5 py-0.5 rounded bg-slatebg-elevated hover:bg-slatebg-hover border border-studio-border text-studio-accent font-semibold flex items-center gap-0.5"
              >
                <Plus className="w-3 h-3" />
                <span>Skill</span>
              </button>
            </div>
            <div className="space-y-0.5 max-h-28 overflow-y-auto">
              {skills.map((sk) => {
                const isActive = sk.id === activeSkill.id;
                return (
                  <div
                    key={sk.id}
                    onClick={() => selectSkill(sk.id)}
                    className={`px-2 py-1 rounded-md text-xs flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                      isActive
                        ? "bg-studio-accent-soft text-studio-accent border border-studio-accent/35 font-semibold"
                        : "hover:bg-slatebg-hover text-studio-text border border-transparent"
                    }`}
                  >
                    <span className="truncate">{sk.name}</span>
                    {skills.length > 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteSkill(sk.id);
                        }}
                        className="p-0.5 text-studio-subtle hover:text-rose-400"
                        title="Xóa chiêu này"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Boss Model .bbmodel */}
          <section className="space-y-1.5">
            <div className="p-2 rounded-lg bg-slatebg-elevated border border-studio-border space-y-2">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Box className="w-3.5 h-3.5 text-studio-accent shrink-0" />
                  <span className="text-xs font-semibold text-studio-text truncate">
                    {loadedModel ? loadedModel.name : t("outliner.bossRoot")}
                  </span>
                </div>
                {loadedModel && (
                  <button
                    onClick={clearLoadedModel}
                    className="p-1 rounded hover:bg-slatebg-hover text-studio-muted hover:text-studio-text"
                    title={t("outliner.resetModel")}
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>

              {loadedModel ? (
                <div className="space-y-2">
                  <div className="text-[10px] font-mono text-studio-subtle">
                    {Object.keys(loadedModel.cubes).length} cubes • {loadedModel.boneNames.length}{" "}
                    xương • {loadedModel.animations.length} anim
                  </div>

                  <select
                    value={previewAnimName ?? ""}
                    onChange={(e) => setPreviewAnimName(e.target.value || null)}
                    className="studio-input w-full text-[11px] font-mono"
                    disabled={loadedModel.animations.length === 0}
                  >
                    {loadedModel.animations.length === 0 ? (
                      <option value="">{t("outliner.noAnim")}</option>
                    ) : (
                      loadedModel.animations.map((anim) => (
                        <option key={anim.name} value={anim.name}>
                          {anim.name} ({anim.lengthSec.toFixed(1)}s)
                        </option>
                      ))
                    )}
                  </select>

                  {loadedModel.boneNames.length > 0 && (
                    <details className="group rounded bg-slatebg-panel border border-studio-border">
                      <summary className="px-2 py-1 text-[10px] font-medium text-studio-muted cursor-pointer flex items-center justify-between list-none">
                        <span className="flex items-center gap-1">
                          <Bone className="w-3 h-3 text-studio-accent" />
                          Xương @ModelPart ({loadedModel.boneNames.length})
                        </span>
                        <ChevronDown className="w-3 h-3 transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="max-h-28 overflow-y-auto p-1 space-y-0.5 border-t border-studio-border/60">
                        {loadedModel.boneNames.map((bone) => (
                          <button
                            key={bone}
                            onClick={() => bindBoneToSelectedClip(bone)}
                            className="w-full text-left px-1.5 py-1 rounded hover:bg-studio-accent-soft text-[10px] font-mono text-studio-text flex items-center justify-between"
                          >
                            <span className="truncate">{bone}</span>
                            <span className="text-[9px] text-studio-accent shrink-0">+Gắn</span>
                          </button>
                        ))}
                      </div>
                    </details>
                  )}

                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full h-6 rounded text-[11px] font-medium text-studio-muted hover:text-studio-text bg-slatebg-panel hover:bg-slatebg-hover border border-studio-border"
                  >
                    {t("outliner.changeModel")} (.bbmodel)
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-7 rounded-md bg-studio-accent-soft hover:bg-studio-accent/25 border border-studio-accent/40 text-studio-accent text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t("outliner.loadModelBtn")}</span>
                </button>
              )}
            </div>
          </section>

          {/* Multi-Dummy mục tiêu */}
          <section className="space-y-1">
            <div className="px-1 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-studio-subtle">
                Dummy mục tiêu ({dummies.length})
              </span>
              <button
                onClick={addDummy}
                className="text-[10px] px-1.5 py-0.5 rounded bg-slatebg-elevated hover:bg-slatebg-hover border border-studio-border text-studio-accent font-semibold flex items-center gap-0.5"
              >
                <Plus className="w-3 h-3" />
                <span>Dummy</span>
              </button>
            </div>

            <div className="space-y-1">
              {dummies.map((d) => {
                const isSelected = selection?.kind === "dummy" && selection.dummyId === d.id;
                const dmg = dummyHitsById[d.id] ?? 0;
                const isHit = d.enabled && dmg > 0;
                return (
                  <div
                    key={d.id}
                    onClick={() => setSelection({ kind: "dummy", dummyId: d.id })}
                    className={`px-2 py-1.5 rounded-md flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-studio-accent-soft text-studio-text border border-studio-accent/35"
                        : "hover:bg-slatebg-hover text-studio-text border border-transparent"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Target
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isHit ? "text-amber-400" : "text-sky-400"
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{d.name}</div>
                        <div className="text-[10px] font-mono text-studio-subtle">
                          ({d.position[0].toFixed(1)}, {d.position[1].toFixed(1)},{" "}
                          {d.position[2].toFixed(1)})
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                          isHit
                            ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                            : "bg-emerald-500/10 text-emerald-400"
                        }`}
                      >
                        {isHit ? `${dmg}` : "OK"}
                      </span>
                      {dummies.length > 1 && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeDummy(d.id);
                          }}
                          className="p-0.5 text-studio-subtle hover:text-rose-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Tracks của Skill hiện tại */}
          <section className="space-y-1.5">
            <div className="px-1 flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-studio-subtle">
                {t("outliner.tracksSection")} ({activeSkill.tracks.length})
              </span>
              <AddEffectMenu direction="down" compact />
            </div>

            <div className="space-y-1">
              {activeSkill.tracks.map((track) => {
                const isSelected =
                  selection?.kind === "clip" && selection.trackId === track.id;
                return (
                  <div
                    key={track.id}
                    onClick={() => {
                      const first = track.clips[0];
                      if (first) {
                        setSelection({ kind: "clip", trackId: track.id, clipId: first.id });
                      }
                    }}
                    className={`group px-2 py-1.5 rounded-md flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-studio-accent-soft border border-studio-accent/35"
                        : "hover:bg-slatebg-hover border border-transparent"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {trackIcon(track.kind)}
                      <span
                        className={`text-xs truncate ${
                          track.muted || !track.visible
                            ? "text-studio-subtle line-through"
                            : "text-studio-text"
                        }`}
                      >
                        {track.name}
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => toggleTrackMute(track.id)}
                        className="p-1 rounded hover:bg-slatebg-elevated text-studio-muted hover:text-studio-text"
                      >
                        {track.muted ? (
                          <VolumeX className="w-3 h-3 text-rose-400" />
                        ) : (
                          <Volume2 className="w-3 h-3" />
                        )}
                      </button>
                      <button
                        onClick={() => toggleTrackVisibility(track.id)}
                        className="p-1 rounded hover:bg-slatebg-elevated text-studio-muted hover:text-studio-text"
                      >
                        {track.visible ? (
                          <Eye className="w-3 h-3" />
                        ) : (
                          <EyeOff className="w-3 h-3 text-studio-subtle" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: PACK EXPLORER & DỰ ÁN GẦN ĐÂY */}
      {leftTab === "pack" && (
        <div className="flex-1 flex flex-col min-h-0 p-2 gap-2">
          <button
            onClick={handleScanPack}
            className="h-8 rounded-md bg-studio-accent hover:bg-studio-accent-hover text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
          >
            <FolderSearch className="w-3.5 h-3.5" />
            <span>Quét thư mục Pack / Server</span>
          </button>

          {packDir && (
            <div className="text-[10px] font-mono text-studio-subtle truncate px-1" title={packDir}>
              {packDir}
            </div>
          )}

          <input
            type="text"
            value={packQuery}
            onChange={(e) => setPackQuery(e.target.value)}
            placeholder="Tìm .bbmodel hoặc .yml..."
            className="studio-input w-full text-xs shrink-0"
          />

          <div className="flex-1 overflow-y-auto space-y-1">
            {filteredPack.length === 0 ? (
              <div className="p-3 text-center text-[11px] text-studio-subtle leading-relaxed">
                Quét thư mục <span className="font-mono">ModelEngine/blueprints</span>,{" "}
                <span className="font-mono">MythicMobs/Skills</span> (tự tách nhiều skill trong 1 file{" "}
                <span className="font-mono">.yml</span>), <span className="font-mono">ItemsAdder</span> hoặc{" "}
                <span className="font-mono">Nexo</span>.
              </div>
            ) : (
              filteredPack.map((asset) => (
                <button
                  key={asset.path}
                  onClick={() => handleOpenPackAsset(asset)}
                  className="w-full text-left px-2 py-1.5 rounded-md hover:bg-slatebg-hover border border-transparent hover:border-studio-border flex items-center gap-2 transition-colors"
                >
                  {asset.sourceKind === "mythic-yaml" ? (
                    <FileCode2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <Box className="w-3.5 h-3.5 text-studio-accent shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-studio-text truncate">
                      {asset.name}
                    </div>
                    <div className="text-[9px] font-mono text-studio-subtle uppercase">
                      {asset.ecosystem} • {asset.sourceKind}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          {recentProjects.length > 0 && (
            <div className="pt-2 border-t border-studio-border space-y-1 shrink-0">
              <div className="px-1 flex items-center gap-1 text-[10px] font-semibold uppercase text-studio-subtle">
                <Clock className="w-3 h-3" />
                <span>Dự án gần đây</span>
              </div>
              <div className="max-h-28 overflow-y-auto space-y-0.5">
                {recentProjects.map((rp) => (
                  <button
                    key={rp.path}
                    onClick={() => handleOpenRecent(rp.path)}
                    className="w-full text-left px-2 py-1 rounded hover:bg-slatebg-hover text-[11px] text-studio-text truncate"
                    title={rp.path}
                  >
                    {rp.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MẪU BOSS SKILL */}
      {leftTab === "templates" && (
        <div className="flex-1 overflow-y-auto p-2 space-y-2">
          <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-studio-subtle">
            Thư viện mẫu Boss Skill 1-Click
          </div>
          {BOSS_SKILL_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              onClick={() => loadTemplateSkill(tpl.skill)}
              className="w-full text-left p-2.5 rounded-lg bg-slatebg-elevated hover:bg-slatebg-hover border border-studio-border hover:border-studio-accent/50 space-y-1 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-studio-text">
                  {language === "vi" ? tpl.titleVi : tpl.titleEn}
                </span>
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-studio-accent-soft text-studio-accent shrink-0">
                  {tpl.badge}
                </span>
              </div>
              <p className="text-[11px] text-studio-subtle leading-snug">
                {language === "vi" ? tpl.descVi : tpl.descEn}
              </p>
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
