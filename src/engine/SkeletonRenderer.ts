import * as THREE from "three";
import type {
  ExprVec3,
  ParsedAnimation,
  ParsedBone,
  ParsedCube,
  ParsedKeyframe,
  ParsedMesh,
  ParsedModelAsset,
  Vec3,
} from "@/engine/bbmodelParser";
import { evaluateMolang, type MolangRuntimeContext } from "@/engine/molangEval";

const BLOCK_SCALE = 1 / 16;
const DEG2RAD = Math.PI / 180;

interface RuntimeBone {
  uuid: string;
  name: string;
  group: THREE.Group;
  restPos: THREE.Vector3;
  restRot: THREE.Euler;
}

const FACE_ORDER = ["east", "west", "up", "down", "south", "north"] as const;

/**
 * Bộ dựng khung xương 3D chuẩn công nghiệp cho `.bbmodel` (hỗ trợ cả `cube`, `mesh`,
 * `box_uv`, `mirror_uv`, `pre/post` keyframes, Molang đa câu lệnh & `@ModelPart`).
 */
export class SkeletonRenderer {
  public readonly root: THREE.Group;
  public readonly model: ParsedModelAsset;

  private bonesByUuid = new Map<string, RuntimeBone>();
  private bonesByName = new Map<string, RuntimeBone>();
  private materials: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private fallbackMat: THREE.MeshStandardMaterial;

  constructor(model: ParsedModelAsset) {
    this.model = model;
    this.root = new THREE.Group();
    this.root.name = `model_${model.name}`;
    this.root.rotation.y = Math.PI;

    this.fallbackMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.65,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    this.materials.push(this.fallbackMat);

    const loader = new THREE.TextureLoader();
    const texMaterials: THREE.MeshStandardMaterial[] = model.textures.map((t) => {
      const tex = loader.load(t.dataUrl);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.textures.push(tex);

      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.1,
        side: THREE.DoubleSide,
        roughness: 0.78,
        metalness: 0.05,
      });
      this.materials.push(mat);
      return mat;
    });

    const transparentMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.materials.push(transparentMat);

    for (const uuid of model.rootCubes) {
      const cube = model.cubes[uuid];
      if (cube && cube.visibility) {
        this.root.add(this.buildCubeObject(cube, [0, 0, 0], texMaterials, transparentMat));
      }
    }

    for (const uuid of model.rootMeshes) {
      const meshEl = model.meshes[uuid];
      if (meshEl && meshEl.visibility) {
        this.root.add(this.buildMeshObject(meshEl, [0, 0, 0], texMaterials));
      }
    }

    for (const bone of model.rootBones) {
      this.root.add(this.buildBoneGroup(bone, [0, 0, 0], texMaterials, transparentMat));
    }
  }

  private buildBoneGroup(
    bone: ParsedBone,
    parentOrigin: Vec3,
    texMaterials: THREE.MeshStandardMaterial[],
    transparentMat: THREE.Material
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = bone.name;
    group.visible = bone.visibility;

    const relPos = new THREE.Vector3(
      (bone.origin[0] - parentOrigin[0]) * BLOCK_SCALE,
      (bone.origin[1] - parentOrigin[1]) * BLOCK_SCALE,
      (bone.origin[2] - parentOrigin[2]) * BLOCK_SCALE
    );
    group.position.copy(relPos);

    group.rotation.order = "ZYX";
    const restRot = new THREE.Euler(
      bone.rotation[0] * DEG2RAD,
      bone.rotation[1] * DEG2RAD,
      bone.rotation[2] * DEG2RAD,
      "ZYX"
    );
    group.rotation.copy(restRot);

    const rtBone: RuntimeBone = {
      uuid: bone.uuid,
      name: bone.name,
      group,
      restPos: relPos.clone(),
      restRot: restRot.clone(),
    };
    this.bonesByUuid.set(bone.uuid, rtBone);
    this.bonesByName.set(bone.name.toLowerCase(), rtBone);

    for (const cubeUuid of bone.cubeUuids) {
      const cube = this.model.cubes[cubeUuid];
      if (cube && cube.visibility) {
        group.add(this.buildCubeObject(cube, bone.origin, texMaterials, transparentMat));
      }
    }

    for (const meshUuid of bone.meshUuids) {
      const meshEl = this.model.meshes[meshUuid];
      if (meshEl && meshEl.visibility) {
        group.add(this.buildMeshObject(meshEl, bone.origin, texMaterials));
      }
    }

    for (const child of bone.children) {
      group.add(this.buildBoneGroup(child, bone.origin, texMaterials, transparentMat));
    }

    return group;
  }

  private buildMeshObject(
    meshEl: ParsedMesh,
    parentOrigin: Vec3,
    texMaterials: THREE.MeshStandardMaterial[]
  ): THREE.Object3D {
    const positions: number[] = [];
    const uvs: number[] = [];
    let primaryTexIdx = 0;

    for (const face of meshEl.faces) {
      if (face.textureIndex !== null) primaryTexIdx = face.textureIndex;
      const texMeta = this.model.textures[primaryTexIdx];
      const texW = Math.max(1, texMeta?.width || this.model.textureWidth || 16);
      const texH = Math.max(1, texMeta?.height || this.model.textureHeight || 16);

      // Tam giác hóa đa giác fan (v0, vi, vi+1)
      for (let i = 1; i < face.vertexKeys.length - 1; i++) {
        const tri = [0, i, i + 1];
        for (const k of tri) {
          const v = meshEl.vertices[face.vertexKeys[k]] || [0, 0, 0];
          const uv = face.uvs[k] || [0, 0];
          positions.push(v[0] * BLOCK_SCALE, v[1] * BLOCK_SCALE, v[2] * BLOCK_SCALE);
          uvs.push(uv[0] / texW, 1 - uv[1] / texH);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    this.geometries.push(geo);

    const mat =
      texMaterials.length > 0
        ? texMaterials[Math.min(Math.max(0, primaryTexIdx), texMaterials.length - 1)]
        : this.fallbackMat;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const holder = new THREE.Group();
    holder.position.set(
      (meshEl.origin[0] - parentOrigin[0]) * BLOCK_SCALE,
      (meshEl.origin[1] - parentOrigin[1]) * BLOCK_SCALE,
      (meshEl.origin[2] - parentOrigin[2]) * BLOCK_SCALE
    );
    holder.rotation.order = "ZYX";
    holder.rotation.set(
      meshEl.rotation[0] * DEG2RAD,
      meshEl.rotation[1] * DEG2RAD,
      meshEl.rotation[2] * DEG2RAD
    );
    holder.add(mesh);
    return holder;
  }

  private buildCubeObject(
    cube: ParsedCube,
    parentOrigin: Vec3,
    texMaterials: THREE.MeshStandardMaterial[],
    transparentMat: THREE.Material
  ): THREE.Object3D {
    const inf = cube.inflate;
    const sx = Math.max(0.0005, (cube.to[0] - cube.from[0] + inf * 2) * BLOCK_SCALE);
    const sy = Math.max(0.0005, (cube.to[1] - cube.from[1] + inf * 2) * BLOCK_SCALE);
    const sz = Math.max(0.0005, (cube.to[2] - cube.from[2] + inf * 2) * BLOCK_SCALE);

    const cx = ((cube.from[0] + cube.to[0]) / 2) * BLOCK_SCALE;
    const cy = ((cube.from[1] + cube.to[1]) / 2) * BLOCK_SCALE;
    const cz = ((cube.from[2] + cube.to[2]) / 2) * BLOCK_SCALE;

    const pivotX = cube.origin[0] * BLOCK_SCALE;
    const pivotY = cube.origin[1] * BLOCK_SCALE;
    const pivotZ = cube.origin[2] * BLOCK_SCALE;

    const geo = new THREE.BoxGeometry(sx, sy, sz);
    this.geometries.push(geo);

    const hasAnyTex = texMaterials.length > 0;
    const faceMats: THREE.Material[] = [];
    const uvAttr = geo.getAttribute("uv") as THREE.BufferAttribute;

    FACE_ORDER.forEach((faceKey, faceIdx) => {
      const face = cube.faces[faceKey];
      if (!hasAnyTex) {
        faceMats.push(this.fallbackMat);
        return;
      }
      if (!face || face.textureIndex === null) {
        faceMats.push(transparentMat);
        return;
      }

      const texIdx = Math.min(Math.max(0, face.textureIndex), texMaterials.length - 1);
      faceMats.push(texMaterials[texIdx]);

      const texMeta = this.model.textures[texIdx];
      const texW = Math.max(1, texMeta?.width || this.model.textureWidth || 16);
      const texH = Math.max(1, texMeta?.height || this.model.textureHeight || 16);

      const [u1, v1, u2, v2] = face.uv;
      const uMin = u1 / texW;
      const uMax = u2 / texW;
      const vTop = 1 - v1 / texH;
      const vBot = 1 - v2 / texH;

      let corners: [number, number][] = [
        [uMin, vTop],
        [uMax, vTop],
        [uMin, vBot],
        [uMax, vBot],
      ];

      const steps = ((Math.round(face.rotation / 90) % 4) + 4) % 4;
      for (let s = 0; s < steps; s++) {
        corners = [corners[2], corners[0], corners[3], corners[1]];
      }

      const base = faceIdx * 4;
      uvAttr.setXY(base + 0, corners[0][0], corners[0][1]);
      uvAttr.setXY(base + 1, corners[1][0], corners[1][1]);
      uvAttr.setXY(base + 2, corners[2][0], corners[2][1]);
      uvAttr.setXY(base + 3, corners[3][0], corners[3][1]);
    });
    uvAttr.needsUpdate = true;

    const mesh = new THREE.Mesh(geo, hasAnyTex ? faceMats : this.fallbackMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const hasRot =
      Math.abs(cube.rotation[0]) > 1e-4 ||
      Math.abs(cube.rotation[1]) > 1e-4 ||
      Math.abs(cube.rotation[2]) > 1e-4;

    if (hasRot) {
      const pivotGroup = new THREE.Group();
      pivotGroup.position.set(
        pivotX - parentOrigin[0] * BLOCK_SCALE,
        pivotY - parentOrigin[1] * BLOCK_SCALE,
        pivotZ - parentOrigin[2] * BLOCK_SCALE
      );
      pivotGroup.rotation.order = "ZYX";
      pivotGroup.rotation.set(
        cube.rotation[0] * DEG2RAD,
        cube.rotation[1] * DEG2RAD,
        cube.rotation[2] * DEG2RAD
      );
      mesh.position.set(cx - pivotX, cy - pivotY, cz - pivotZ);
      pivotGroup.add(mesh);
      return pivotGroup;
    }

    mesh.position.set(
      cx - parentOrigin[0] * BLOCK_SCALE,
      cy - parentOrigin[1] * BLOCK_SCALE,
      cz - parentOrigin[2] * BLOCK_SCALE
    );
    return mesh;
  }

  public resetPose() {
    for (const bone of this.bonesByUuid.values()) {
      bone.group.position.copy(bone.restPos);
      bone.group.rotation.copy(bone.restRot);
      bone.group.scale.set(1, 1, 1);
    }
  }

  public applyAnimation(animName: string | null, animTimeSec: number, lifeTimeSec: number) {
    this.resetPose();
    if (!animName) return;

    const anim = this.findAnimation(animName);
    if (!anim) return;

    let t = Math.max(0, animTimeSec);
    if (anim.loopMode === "loop" && anim.lengthSec > 0) {
      t = t % anim.lengthSec;
    } else if (t > anim.lengthSec) {
      if (anim.loopMode === "hold") {
        t = anim.lengthSec;
      } else {
        return;
      }
    }

    const ctx: MolangRuntimeContext = {
      animTime: t,
      lifeTime: lifeTimeSec,
      moveSpeed: 0,
    };

    for (const ch of anim.channels) {
      const bone =
        this.bonesByUuid.get(ch.boneUuid) ||
        this.bonesByName.get(ch.boneName.toLowerCase());
      if (!bone) continue;

      if (ch.rotation.length > 0) {
        const [rx, ry, rz] = sampleTrack(ch.rotation, t, ctx, [0, 0, 0]);
        bone.group.rotation.set(
          bone.restRot.x + -rx * DEG2RAD,
          bone.restRot.y + -ry * DEG2RAD,
          bone.restRot.z + rz * DEG2RAD,
          "ZYX"
        );
      }

      if (ch.position.length > 0) {
        const [px, py, pz] = sampleTrack(ch.position, t, ctx, [0, 0, 0]);
        bone.group.position.set(
          bone.restPos.x + -px * BLOCK_SCALE,
          bone.restPos.y + py * BLOCK_SCALE,
          bone.restPos.z + pz * BLOCK_SCALE
        );
      }

      if (ch.scale.length > 0) {
        const [sx, sy, sz] = sampleTrack(ch.scale, t, ctx, [1, 1, 1]);
        bone.group.scale.set(
          Math.abs(sx) < 1e-4 ? 0.001 : sx,
          Math.abs(sy) < 1e-4 ? 0.001 : sy,
          Math.abs(sz) < 1e-4 ? 0.001 : sz
        );
      }
    }
  }

  public getBoneWorldPosition(boneName: string, out: THREE.Vector3): boolean {
    const bone = this.bonesByName.get(boneName.toLowerCase());
    if (!bone) return false;
    this.root.updateMatrixWorld(true);
    bone.group.getWorldPosition(out);
    return true;
  }

  private findAnimation(name: string): ParsedAnimation | undefined {
    const lower = name.toLowerCase();
    return (
      this.model.animations.find((a) => a.name.toLowerCase() === lower) ||
      this.model.animations.find((a) => a.name.toLowerCase().includes(lower))
    );
  }

  public dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.geometries = [];
    this.materials = [];
    this.textures = [];
  }
}

function evalVec(expr: ExprVec3, ctx: MolangRuntimeContext): Vec3 {
  return [
    evaluateMolang(expr[0], ctx),
    evaluateMolang(expr[1], ctx),
    evaluateMolang(expr[2], ctx),
  ];
}

function sampleTrack(
  keyframes: ParsedKeyframe[],
  time: number,
  ctx: MolangRuntimeContext,
  fallback: Vec3
): Vec3 {
  if (keyframes.length === 0) return fallback;
  if (keyframes.length === 1 || time <= keyframes[0].time) {
    return evalVec(keyframes[0].pre, ctx);
  }
  const last = keyframes[keyframes.length - 1];
  if (time >= last.time) {
    return evalVec(last.post, ctx);
  }

  let idx = 0;
  for (let i = 0; i < keyframes.length - 1; i++) {
    if (time >= keyframes[i].time && time <= keyframes[i + 1].time) {
      idx = i;
      break;
    }
  }

  const k1 = keyframes[idx];
  const k2 = keyframes[idx + 1];
  // Sử dụng `post` của k1 và `pre` của k2 để hỗ trợ chính xác bước nhảy đột ngột (pre/post Blockbench)
  const v1 = evalVec(k1.post, ctx);
  if (k1.interpolation === "step") {
    return v1;
  }

  const span = Math.max(1e-6, k2.time - k1.time);
  const alpha = Math.max(0, Math.min(1, (time - k1.time) / span));
  const v2 = evalVec(k2.pre, ctx);

  if (k1.interpolation === "catmullrom" || k2.interpolation === "catmullrom") {
    const k0 = keyframes[Math.max(0, idx - 1)];
    const k3 = keyframes[Math.min(keyframes.length - 1, idx + 2)];
    const v0 = evalVec(k0.post, ctx);
    const v3 = evalVec(k3.pre, ctx);
    return [
      catmullRom(v0[0], v1[0], v2[0], v3[0], alpha),
      catmullRom(v0[1], v1[1], v2[1], v3[1], alpha),
      catmullRom(v0[2], v1[2], v2[2], v3[2], alpha),
    ];
  }

  return [
    v1[0] + (v2[0] - v1[0]) * alpha,
    v1[1] + (v2[1] - v1[1]) * alpha,
    v1[2] + (v2[2] - v1[2]) * alpha,
  ];
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}
