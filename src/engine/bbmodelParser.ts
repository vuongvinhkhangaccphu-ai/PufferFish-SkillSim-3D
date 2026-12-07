/**
 * Bộ phân tích `.bbmodel` (Blockbench chuẩn công nghiệp) & Minecraft Vanilla JSON Model:
 * - Hỗ trợ đầy đủ cả Per-Face UV lẫn `box_uv` (Bedrock/MEG3/MEG4) & `mirror_uv`.
 * - Hỗ trợ cả khối `cube`, `locator` (`@ModelPart`), và phần tử `mesh` đa giác tự do.
 * - Hỗ trợ keyframe `linear`, `catmullrom`, `step`, cặp giá trị `pre`/`post` và Molang.
 */

export type Vec3 = [number, number, number];
export type ExprVec3 = [string | number, string | number, string | number];

export interface ParsedTexture {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface ParsedFaceUv {
  uv: [number, number, number, number];
  textureIndex: number | null;
  rotation: number;
}

export interface ParsedCube {
  uuid: string;
  name: string;
  from: Vec3;
  to: Vec3;
  origin: Vec3;
  rotation: Vec3;
  inflate: number;
  visibility: boolean;
  mirrorUv: boolean;
  faces: Partial<Record<"north" | "south" | "east" | "west" | "up" | "down", ParsedFaceUv>>;
}

export interface ParsedMeshFace {
  vertexKeys: string[];
  uvs: [number, number][];
  textureIndex: number | null;
}

export interface ParsedMesh {
  uuid: string;
  name: string;
  origin: Vec3;
  rotation: Vec3;
  visibility: boolean;
  vertices: Record<string, Vec3>;
  faces: ParsedMeshFace[];
}

export interface ParsedBone {
  uuid: string;
  name: string;
  origin: Vec3;
  rotation: Vec3;
  isLocator: boolean;
  visibility: boolean;
  cubeUuids: string[];
  meshUuids: string[];
  children: ParsedBone[];
}

export type InterpolationKind = "linear" | "catmullrom" | "step";

export interface ParsedKeyframe {
  time: number;
  interpolation: InterpolationKind;
  /** Giá trị pre (khi tiến vào keyframe). */
  pre: ExprVec3;
  /** Giá trị post (khi rời khỏi keyframe — dùng cho bước nhảy snap trong MEG4). */
  post: ExprVec3;
}

export interface ParsedBoneChannel {
  boneUuid: string;
  boneName: string;
  rotation: ParsedKeyframe[];
  position: ParsedKeyframe[];
  scale: ParsedKeyframe[];
}

export interface ParsedAnimation {
  name: string;
  lengthSec: number;
  loopMode: "once" | "loop" | "hold";
  channels: ParsedBoneChannel[];
}

export interface ParsedModelAsset {
  name: string;
  fileName: string;
  format: "bbmodel" | "vanilla-json";
  boxUv: boolean;
  textureWidth: number;
  textureHeight: number;
  textures: ParsedTexture[];
  cubes: Record<string, ParsedCube>;
  meshes: Record<string, ParsedMesh>;
  rootCubes: string[];
  rootMeshes: string[];
  rootBones: ParsedBone[];
  boneNames: string[];
  animations: ParsedAnimation[];
  warnings: string[];
}

function asVec3(v: unknown, fallback: Vec3 = [0, 0, 0]): Vec3 {
  if (Array.isArray(v) && v.length >= 3) {
    return [Number(v[0]) || 0, Number(v[1]) || 0, Number(v[2]) || 0];
  }
  return fallback;
}

function asExprVec3(dp: unknown, fallback: ExprVec3 = [0, 0, 0]): ExprVec3 {
  if (!dp || typeof dp !== "object") return fallback;
  const obj = dp as Record<string, unknown>;
  const pick = (k: string, idx: number): string | number => {
    const val = obj[k];
    if (typeof val === "number") return val;
    if (typeof val === "string") {
      const trimmed = val.trim();
      return trimmed === "" ? fallback[idx] : trimmed;
    }
    return fallback[idx];
  };
  return [pick("x", 0), pick("y", 1), pick("z", 2)];
}

/**
 * Tính 6 mặt UV chuẩn Bedrock/Blockbench `box_uv` từ tọa độ `uv_offset = [u, v]`
 * và kích thước khối `[dx, dy, dz]` (kèm hỗ trợ `mirror_uv`).
 */
function buildBoxUvFaces(
  from: Vec3,
  to: Vec3,
  uvOffset: [number, number],
  mirror: boolean,
  textureIndex: number
): ParsedCube["faces"] {
  const w = Math.floor(Math.abs(to[0] - from[0]) + 1e-4);
  const h = Math.floor(Math.abs(to[1] - from[1]) + 1e-4);
  const d = Math.floor(Math.abs(to[2] - from[2]) + 1e-4);
  const [u, v] = uvOffset;

  const mk = (u1: number, v1: number, u2: number, v2: number): ParsedFaceUv => ({
    uv: mirror ? [u2, v1, u1, v2] : [u1, v1, u2, v2],
    textureIndex,
    rotation: 0,
  });

  const eastFace = mk(u, v + d, u + d, v + d + h);
  const westFace = mk(u + d + w, v + d, u + d + w + d, v + d + h);

  return {
    north: mk(u + d, v + d, u + d + w, v + d + h),
    south: mk(u + d + w + d, v + d, u + d + w + d + w, v + d + h),
    east: mirror ? westFace : eastFace,
    west: mirror ? eastFace : westFace,
    up: mk(u + d + w, v + d, u + d, v),
    down: mk(u + d + w + w, v, u + d + w, v + d),
  };
}

export function parseModelFileText(fileName: string, rawText: string): ParsedModelAsset {
  const json = JSON.parse(rawText) as Record<string, unknown>;
  const isVanilla =
    !Array.isArray(json.outliner) &&
    !json.meta &&
    Array.isArray(json.elements) &&
    typeof json.textures === "object";

  if (isVanilla) {
    return parseVanillaJsonModel(fileName, json);
  }
  return parseBbModel(fileName, json);
}

function parseBbModel(fileName: string, json: Record<string, unknown>): ParsedModelAsset {
  const warnings: string[] = [];
  const name =
    (typeof json.name === "string" && json.name.trim()) ||
    fileName.replace(/\.bbmodel$/i, "");

  const meta = (json.meta ?? {}) as Record<string, unknown>;
  const globalBoxUv = Boolean(meta.box_uv);
  const resolution = (json.resolution ?? {}) as Record<string, unknown>;
  const textureWidth = Number(resolution.width) || 16;
  const textureHeight = Number(resolution.height) || 16;

  // 1. Parse textures
  const textures: ParsedTexture[] = [];
  const rawTextures = Array.isArray(json.textures) ? json.textures : [];
  rawTextures.forEach((tex, idx) => {
    if (!tex || typeof tex !== "object") return;
    const t = tex as Record<string, unknown>;
    const source = typeof t.source === "string" ? t.source : "";
    if (!source) return;
    textures.push({
      id: typeof t.id === "string" ? t.id : String(idx),
      name: typeof t.name === "string" ? t.name : `texture_${idx}`,
      dataUrl: source,
      width: Number(t.uv_width) || Number(t.width) || textureWidth,
      height: Number(t.uv_height) || Number(t.height) || textureHeight,
    });
  });

  // 2. Parse elements (cubes + meshes + locators)
  const cubes: Record<string, ParsedCube> = {};
  const meshes: Record<string, ParsedMesh> = {};
  const locatorMap = new Map<string, { name: string; position: Vec3; rotation: Vec3 }>();
  const rawElements = Array.isArray(json.elements) ? json.elements : [];

  rawElements.forEach((el, idx) => {
    if (!el || typeof el !== "object") return;
    const e = el as Record<string, unknown>;
    const uuid = typeof e.uuid === "string" ? e.uuid : `el_${idx}`;
    const elType = typeof e.type === "string" ? e.type : "cube";

    if (elType === "locator" || elType === "null_object") {
      locatorMap.set(uuid, {
        name: typeof e.name === "string" ? e.name : `locator_${idx}`,
        position: asVec3(e.position),
        rotation: asVec3(e.rotation),
      });
      return;
    }

    if (elType === "mesh") {
      const vertices: Record<string, Vec3> = {};
      const rawVerts = (e.vertices ?? {}) as Record<string, unknown>;
      for (const [vk, vv] of Object.entries(rawVerts)) {
        vertices[vk] = asVec3(vv);
      }

      const faces: ParsedMeshFace[] = [];
      const rawFaces = (e.faces ?? {}) as Record<string, unknown>;
      for (const fVal of Object.values(rawFaces)) {
        if (!fVal || typeof fVal !== "object") continue;
        const fo = fVal as Record<string, unknown>;
        const vKeys = Array.isArray(fo.vertices)
          ? fo.vertices.filter((k): k is string => typeof k === "string")
          : [];
        if (vKeys.length < 3) continue;
        const uvMap = (fo.uv ?? {}) as Record<string, unknown>;
        const uvs: [number, number][] = vKeys.map((vk) => {
          const pair = uvMap[vk];
          if (Array.isArray(pair) && pair.length >= 2) {
            return [Number(pair[0]) || 0, Number(pair[1]) || 0];
          }
          return [0, 0];
        });
        let texIdx: number | null = textures.length > 0 ? 0 : null;
        if (typeof fo.texture === "number") texIdx = fo.texture;
        else if (fo.texture === null || fo.texture === false) texIdx = null;
        faces.push({ vertexKeys: vKeys, uvs, textureIndex: texIdx });
      }

      meshes[uuid] = {
        uuid,
        name: typeof e.name === "string" ? e.name : `mesh_${idx}`,
        origin: asVec3(e.origin),
        rotation: asVec3(e.rotation),
        visibility: e.visibility !== false,
        vertices,
        faces,
      };
      return;
    }

    if (elType !== "cube") return;

    const from = asVec3(e.from);
    const to = asVec3(e.to);
    const mirrorUv = Boolean(e.mirror_uv);
    const useBoxUv = e.box_uv === true || (e.box_uv !== false && globalBoxUv);

    let faces: ParsedCube["faces"] = {};
    if (useBoxUv && Array.isArray(e.uv_offset) && e.uv_offset.length >= 2) {
      const uvOff: [number, number] = [Number(e.uv_offset[0]) || 0, Number(e.uv_offset[1]) || 0];
      // Lấy textureIndex từ mặt đầu tiên nếu có, mặc định 0
      let texIdx = 0;
      const rawFaces = (e.faces ?? {}) as Record<string, unknown>;
      for (const fVal of Object.values(rawFaces)) {
        if (fVal && typeof fVal === "object") {
          const tx = (fVal as Record<string, unknown>).texture;
          if (typeof tx === "number") {
            texIdx = tx;
            break;
          }
        }
      }
      faces = buildBoxUvFaces(from, to, uvOff, mirrorUv, texIdx);
    } else {
      const rawFaces = (e.faces ?? {}) as Record<string, unknown>;
      for (const faceKey of ["north", "south", "east", "west", "up", "down"] as const) {
        const f = rawFaces[faceKey];
        if (!f || typeof f !== "object") continue;
        const fo = f as Record<string, unknown>;
        if (fo.texture === null || fo.texture === false) continue;
        const uvArr =
          Array.isArray(fo.uv) && fo.uv.length >= 4
            ? ([
                Number(fo.uv[0]) || 0,
                Number(fo.uv[1]) || 0,
                Number(fo.uv[2]) || 0,
                Number(fo.uv[3]) || 0,
              ] as [number, number, number, number])
            : ([0, 0, textureWidth, textureHeight] as [number, number, number, number]);

        let texIdx: number | null = null;
        if (typeof fo.texture === "number") {
          texIdx = fo.texture;
        } else if (typeof fo.texture === "string" && /^\d+$/.test(fo.texture)) {
          texIdx = parseInt(fo.texture, 10);
        }

        faces[faceKey] = {
          uv: uvArr,
          textureIndex: texIdx,
          rotation: Number(fo.rotation) || 0,
        };
      }
    }

    cubes[uuid] = {
      uuid,
      name: typeof e.name === "string" ? e.name : `cube_${idx}`,
      from,
      to,
      origin: asVec3(e.origin),
      rotation: asVec3(e.rotation),
      inflate: Number(e.inflate) || 0,
      visibility: e.visibility !== false,
      mirrorUv,
      faces,
    };
  });

  // 3. Parse outliner tree
  const rootBones: ParsedBone[] = [];
  const rootCubes: string[] = [];
  const rootMeshes: string[] = [];
  const boneNames: string[] = [];
  const assignedCubes = new Set<string>();
  const assignedMeshes = new Set<string>();

  const parseOutlinerNode = (node: unknown): ParsedBone | null => {
    if (!node || typeof node !== "object") return null;
    const n = node as Record<string, unknown>;
    const uuid = typeof n.uuid === "string" ? n.uuid : `bone_${boneNames.length}`;
    const boneName = typeof n.name === "string" ? n.name : uuid;
    const bone: ParsedBone = {
      uuid,
      name: boneName,
      origin: asVec3(n.origin),
      rotation: asVec3(n.rotation),
      isLocator: false,
      visibility: n.visibility !== false,
      cubeUuids: [],
      meshUuids: [],
      children: [],
    };
    boneNames.push(boneName);

    const children = Array.isArray(n.children) ? n.children : [];
    for (const child of children) {
      if (typeof child === "string") {
        if (cubes[child]) {
          bone.cubeUuids.push(child);
          assignedCubes.add(child);
        } else if (meshes[child]) {
          bone.meshUuids.push(child);
          assignedMeshes.add(child);
        } else if (locatorMap.has(child)) {
          const loc = locatorMap.get(child)!;
          bone.children.push({
            uuid: child,
            name: loc.name,
            origin: loc.position,
            rotation: loc.rotation,
            isLocator: true,
            visibility: true,
            cubeUuids: [],
            meshUuids: [],
            children: [],
          });
          boneNames.push(loc.name);
        }
      } else {
        const sub = parseOutlinerNode(child);
        if (sub) bone.children.push(sub);
      }
    }
    return bone;
  };

  const rawOutliner = Array.isArray(json.outliner) ? json.outliner : [];
  for (const item of rawOutliner) {
    if (typeof item === "string") {
      if (cubes[item]) {
        rootCubes.push(item);
        assignedCubes.add(item);
      } else if (meshes[item]) {
        rootMeshes.push(item);
        assignedMeshes.add(item);
      }
    } else {
      const bone = parseOutlinerNode(item);
      if (bone) rootBones.push(bone);
    }
  }

  for (const uuid of Object.keys(cubes)) {
    if (!assignedCubes.has(uuid)) rootCubes.push(uuid);
  }
  for (const uuid of Object.keys(meshes)) {
    if (!assignedMeshes.has(uuid)) rootMeshes.push(uuid);
  }

  // 4. Parse animations (hỗ trợ cả pre & post data_points)
  const animations: ParsedAnimation[] = [];
  const rawAnims = Array.isArray(json.animations) ? json.animations : [];

  for (const anim of rawAnims) {
    if (!anim || typeof anim !== "object") continue;
    const a = anim as Record<string, unknown>;
    const animName = typeof a.name === "string" ? a.name : `anim_${animations.length}`;
    const lengthSec = Math.max(0.05, Number(a.length) || 1.0);
    const rawLoop = typeof a.loop === "string" ? a.loop.toLowerCase() : "once";
    const loopMode: ParsedAnimation["loopMode"] =
      rawLoop === "loop" ? "loop" : rawLoop === "hold" ? "hold" : "once";

    const channels: ParsedBoneChannel[] = [];
    const animators = (a.animators ?? {}) as Record<string, unknown>;

    for (const [boneUuid, animatorVal] of Object.entries(animators)) {
      if (!animatorVal || typeof animatorVal !== "object") continue;
      const an = animatorVal as Record<string, unknown>;
      if (an.type && an.type !== "bone") continue;

      const boneName = typeof an.name === "string" ? an.name : boneUuid;
      const rotation: ParsedKeyframe[] = [];
      const position: ParsedKeyframe[] = [];
      const scale: ParsedKeyframe[] = [];

      const kfs = Array.isArray(an.keyframes) ? an.keyframes : [];
      for (const kf of kfs) {
        if (!kf || typeof kf !== "object") continue;
        const k = kf as Record<string, unknown>;
        const channel = typeof k.channel === "string" ? k.channel : "";
        const time = Number(k.time) || 0;
        const rawInterp =
          typeof k.interpolation === "string" ? k.interpolation.toLowerCase() : "linear";
        const interpolation: InterpolationKind =
          rawInterp === "catmullrom"
            ? "catmullrom"
            : rawInterp === "step"
              ? "step"
              : "linear";

        const dps = Array.isArray(k.data_points) ? k.data_points : [];
        const fallback: ExprVec3 = channel === "scale" ? [1, 1, 1] : [0, 0, 0];
        const pre = asExprVec3(dps[0], fallback);
        const post = dps.length > 1 ? asExprVec3(dps[1], pre) : pre;

        const parsedKf: ParsedKeyframe = { time, interpolation, pre, post };

        if (channel === "rotation") rotation.push(parsedKf);
        else if (channel === "position") position.push(parsedKf);
        else if (channel === "scale") scale.push(parsedKf);
      }

      rotation.sort((x, y) => x.time - y.time);
      position.sort((x, y) => x.time - y.time);
      scale.sort((x, y) => x.time - y.time);

      if (rotation.length || position.length || scale.length) {
        channels.push({ boneUuid, boneName, rotation, position, scale });
      }
    }

    animations.push({ name: animName, lengthSec, loopMode, channels });
  }

  if (Object.keys(cubes).length === 0 && Object.keys(meshes).length === 0) {
    warnings.push("Model không có khối cube hay mesh nào trong elements.");
  }

  return {
    name,
    fileName,
    format: "bbmodel",
    boxUv: globalBoxUv,
    textureWidth,
    textureHeight,
    textures,
    cubes,
    meshes,
    rootCubes,
    rootMeshes,
    rootBones,
    boneNames: Array.from(new Set(boneNames)),
    animations,
    warnings,
  };
}

function parseVanillaJsonModel(
  fileName: string,
  json: Record<string, unknown>
): ParsedModelAsset {
  const cubes: Record<string, ParsedCube> = {};
  const rootCubes: string[] = [];
  const rawElements = Array.isArray(json.elements) ? json.elements : [];

  rawElements.forEach((el, idx) => {
    if (!el || typeof el !== "object") return;
    const e = el as Record<string, unknown>;
    const uuid = `vanilla_${idx}`;
    const rotObj = (e.rotation ?? {}) as Record<string, unknown>;
    const origin = asVec3(rotObj.origin, [8, 8, 8]);
    const angle = Number(rotObj.angle) || 0;
    const axis = typeof rotObj.axis === "string" ? rotObj.axis : "y";
    const rotation: Vec3 = [
      axis === "x" ? angle : 0,
      axis === "y" ? angle : 0,
      axis === "z" ? angle : 0,
    ];

    const from = asVec3(e.from);
    const to = asVec3(e.to);

    cubes[uuid] = {
      uuid,
      name: `element_${idx}`,
      from: [from[0] - 8, from[1], from[2] - 8],
      to: [to[0] - 8, to[1], to[2] - 8],
      origin: [origin[0] - 8, origin[1], origin[2] - 8],
      rotation,
      inflate: 0,
      visibility: true,
      mirrorUv: false,
      faces: {},
    };
    rootCubes.push(uuid);
  });

  return {
    name: fileName.replace(/\.json$/i, ""),
    fileName,
    format: "vanilla-json",
    boxUv: false,
    textureWidth: 16,
    textureHeight: 16,
    textures: [],
    cubes,
    meshes: {},
    rootCubes,
    rootMeshes: [],
    rootBones: [],
    boneNames: [],
    animations: [],
    warnings: [
      "Model Vanilla JSON không nhúng ảnh PNG trực tiếp; hiển thị hình khối mặc định.",
    ],
  };
}
