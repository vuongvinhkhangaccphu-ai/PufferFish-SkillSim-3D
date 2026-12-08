import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import {
  MINECRAFT_TPS,
  type DummyEntity,
  type ParticleSprite,
  type PfsimCaptureTrace,
  type SkillDocument,
  type TargeterSpec,
  type TrackClip,
} from "@/types/ir";
import {
  useStudioStore,
  type CameraPreset,
  type GizmoMode,
  type SelectionTarget,
  type ThemeMode,
} from "@/stores/useStudioStore";
import { SkeletonRenderer } from "@/engine/SkeletonRenderer";
import { createParticleSpriteTextures } from "@/engine/particleSprites";
import { soundSynth } from "@/engine/soundSynth";

const MAX_POINTS_PER_SPRITE = 3072;
const SPRITE_KINDS: ParticleSprite[] = [
  "dust",
  "flame",
  "soul-flame",
  "sweep",
  "crit",
  "spark",
];
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

interface SpriteLayer {
  points: THREE.Points;
  positions: Float32Array;
  colors: Float32Array;
  count: number;
}

interface DummyRigInstance {
  id: string;
  group: THREE.Group;
  hitboxWire: THREE.LineSegments;
  bodyMat: THREE.MeshStandardMaterial;
}

/**
 * Bộ điều khiển Viewport 3D viết bằng Three.js thuần:
 * - Multi-Dummy (0.6 × 1.8) với va chạm độc lập & click chọn kéo Gizmo X/Y/Z.
 * - Gizmo TransformControls 2 chế độ: W (Di chuyển) & E (Xoay 3 trục).
 * - Hệ thống hạt Sprite pixel-art Minecraft + .pfsim Live Capture Replay.
 * - Tích hợp chụp ảnh PNG & quay video WebM 60 FPS trực tiếp từ Canvas.
 */
export class ViewportController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private transformControls: TransformControls;
  private transformHelper: THREE.Object3D;
  private gizmoAnchor: THREE.Object3D;
  private resizeObserver: ResizeObserver;

  private gridPrimary: THREE.GridHelper;
  private gridFine: THREE.GridHelper;
  private floorMesh: THREE.Mesh;

  private placeholderBossGroup: THREE.Group;
  private bossRightArmPivot: THREE.Group;
  private bossCoreMesh: THREE.Mesh;

  private skeletonRenderer: SkeletonRenderer | null = null;
  private lastModelVersion = -1;

  // Multi-Dummy container
  private dummiesContainer: THREE.Group;
  private dummyRigs = new Map<string, DummyRigInstance>();

  // 6 lớp Sprite Particle pixel-art Minecraft
  private spriteTextures: Record<ParticleSprite, THREE.CanvasTexture>;
  private spriteLayers: Record<ParticleSprite, SpriteLayer>;
  private tempColor = new THREE.Color();
  private tempVec = new THREE.Vector3();
  private tempEuler = new THREE.Euler();

  private dynamicGroup: THREE.Group;
  private anchorHandlesGroup: THREE.Group;

  private raycaster = new THREE.Raycaster();
  private pointerDownPos = new THREE.Vector2();
  private isDraggingGizmo = false;
  private activeGizmoTarget: SelectionTarget = null;

  // Trạng thái quay video WebM showcase
  private mediaRecorder: MediaRecorder | null = null;
  private recordingStopCallback: (() => void) | null = null;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private lastTheme: ThemeMode | null = null;
  private lastCameraSeq = -1;
  private lastSnap = -1;
  private lastGizmoMode: GizmoMode | null = null;
  private lastSoundTick = -1;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private disposed = false;

  constructor(container: HTMLElement) {
    this.container = container;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#0b0e14");

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 200);
    this.camera.position.set(6.5, 5.2, 7.5);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 1.1, 1.8);
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 52.0;
    this.controls.update();

    this.gizmoAnchor = new THREE.Object3D();
    this.gizmoAnchor.rotation.order = "YXZ";
    this.scene.add(this.gizmoAnchor);

    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setMode("translate");
    this.transformControls.setSize(0.85);
    this.transformHelper = this.transformControls.getHelper();
    this.scene.add(this.transformHelper);

    this.transformControls.addEventListener("dragging-changed", (ev) => {
      const dragging = Boolean((ev as { value?: unknown }).value);
      this.isDraggingGizmo = dragging;
      this.controls.enabled = !dragging;
      if (dragging) {
        useStudioStore.getState().pushHistory();
      }
    });

    this.transformControls.addEventListener("objectChange", () => {
      if (!this.isDraggingGizmo) return;
      this.pushGizmoTransformToStore();
    });

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
    dirLight.position.set(8, 14, 9);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    this.scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0x8b5cf6, 0.38);
    rimLight.position.set(-7, 6, -8);
    this.scene.add(rimLight);

    const floorGeo = new THREE.PlaneGeometry(24, 24);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0f141e,
      roughness: 0.92,
      metalness: 0.05,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.y = -0.004;
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);

    this.gridFine = new THREE.GridHelper(24, 24, 0x8b5cf6, 0x1e293b);
    this.gridFine.position.y = 0.001;
    this.scene.add(this.gridFine);

    this.gridPrimary = new THREE.GridHelper(24, 6, 0x8b5cf6, 0x334155);
    this.gridPrimary.position.y = 0.002;
    this.scene.add(this.gridPrimary);

    const axes = new THREE.AxesHelper(1.2);
    axes.position.set(0, 0.02, 0);
    this.scene.add(axes);

    const bossBuilt = this.buildPlaceholderBossRig();
    this.placeholderBossGroup = bossBuilt.group;
    this.bossRightArmPivot = bossBuilt.rightArmPivot;
    this.bossCoreMesh = bossBuilt.coreMesh;
    this.scene.add(this.placeholderBossGroup);

    this.dummiesContainer = new THREE.Group();
    this.scene.add(this.dummiesContainer);

    this.spriteTextures = createParticleSpriteTextures();
    this.spriteLayers = {} as Record<ParticleSprite, SpriteLayer>;
    for (const kind of SPRITE_KINDS) {
      const positions = new Float32Array(MAX_POINTS_PER_SPRITE * 3);
      const colors = new Float32Array(MAX_POINTS_PER_SPRITE * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geo.setDrawRange(0, 0);

      const mat = new THREE.PointsMaterial({
        size: kind === "sweep" ? 0.58 : kind === "flame" || kind === "soul-flame" ? 0.36 : 0.28,
        map: this.spriteTextures[kind],
        vertexColors: true,
        transparent: true,
        alphaTest: 0.08,
        depthWrite: false,
        sizeAttenuation: true,
      });

      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      this.scene.add(points);
      this.spriteLayers[kind] = { points, positions, colors, count: 0 };
    }

    this.dynamicGroup = new THREE.Group();
    this.scene.add(this.dynamicGroup);

    this.anchorHandlesGroup = new THREE.Group();
    this.scene.add(this.anchorHandlesGroup);

    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTimestamp = performance.now();
    this.loop(this.lastTimestamp);
  }

  /** Chụp ảnh PNG tức thì từ Viewport 3D. */
  public captureScreenshotPng(skillName: string) {
    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.renderer.domElement.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${skillName.replace(/[^a-zA-Z0-9_-]/g, "_")}_preview.png`;
    a.click();
    useStudioStore.getState().setStatusMessage("Đã chụp ảnh PNG xem trước chiêu thức!");
  }

  /** Quay 1 vòng Showcase WebM 60 FPS sạch sẽ (tự chạy từ tick 0 -> hết skill). */
  public startShowcaseRecording(onStateChange: (recording: boolean) => void) {
    if (this.mediaRecorder && this.mediaRecorder.state === "recording") {
      this.mediaRecorder.stop();
      return;
    }

    const canvas = this.renderer.domElement;
    if (typeof canvas.captureStream !== "function" || typeof MediaRecorder === "undefined") {
      useStudioStore
        .getState()
        .setStatusMessage("Trình duyệt/WebView hiện tại không hỗ trợ MediaRecorder.");
      return;
    }

    const stream = canvas.captureStream(60);
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";

    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
    this.mediaRecorder = recorder;

    const state = useStudioStore.getState();
    const skillName = state.activeSkill.id || "skill_showcase";
    const durationMs = Math.max(
      1200,
      (state.activeSkill.durationTicks / (MINECRAFT_TPS * state.playbackSpeed)) * 1000
    );

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${skillName}_showcase.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      this.mediaRecorder = null;
      this.recordingStopCallback = null;
      onStateChange(false);
      useStudioStore.getState().setStatusMessage(`Đã xuất video Showcase: ${skillName}_showcase.webm`);
    };

    state.setCurrentTick(0);
    state.setPlaying(true);
    recorder.start(100);
    onStateChange(true);
    useStudioStore.getState().setStatusMessage("Đang quay video Showcase 60 FPS...");

    const timer = window.setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, durationMs + 120);

    this.recordingStopCallback = () => {
      window.clearTimeout(timer);
      if (recorder.state === "recording") recorder.stop();
    };
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.button !== 0 || this.isDraggingGizmo) return;
    const dist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y
    );
    if (dist > 5) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    const anchorHits = this.raycaster.intersectObjects(this.anchorHandlesGroup.children, false);
    if (anchorHits.length > 0) {
      const data = anchorHits[0].object.userData as { trackId?: string; clipId?: string };
      if (data.trackId && data.clipId) {
        useStudioStore
          .getState()
          .setSelection({ kind: "clip", trackId: data.trackId, clipId: data.clipId });
        return;
      }
    }

    // Kiểm tra click chọn bất kỳ Dummy nào trong Multi-Dummy
    for (const rig of this.dummyRigs.values()) {
      if (!rig.group.visible) continue;
      if (this.raycaster.intersectObject(rig.group, true).length > 0) {
        useStudioStore.getState().setSelection({ kind: "dummy", dummyId: rig.id });
        return;
      }
    }
  };

  private pushGizmoTransformToStore() {
    const state = useStudioStore.getState();
    const sel = this.activeGizmoTarget;
    if (!sel) return;

    if (state.gizmoMode === "rotate" && sel.kind === "clip") {
      state.setClipRotationDeg(sel.trackId, sel.clipId, [
        this.gizmoAnchor.rotation.x * RAD2DEG,
        this.gizmoAnchor.rotation.y * RAD2DEG,
        this.gizmoAnchor.rotation.z * RAD2DEG,
      ]);
      return;
    }

    const p = this.gizmoAnchor.position;
    const snap = state.snapIncrement;
    const q = (v: number) =>
      snap > 0 ? Math.round(v / snap) * snap : Math.round(v * 100) / 100;

    if (sel.kind === "dummy") {
      const ny = Math.max(0, q(p.y));
      p.y = ny;
      state.updateDummyById(sel.dummyId, (d) => {
        d.position = [q(p.x), ny, q(p.z)];
      });
    } else if (sel.kind === "clip") {
      state.setClipWorldOrigin(sel.trackId, sel.clipId, [q(p.x), q(p.y), q(p.z)]);
    }
  }

  private pushParticlePoint(
    kind: ParticleSprite,
    x: number,
    y: number,
    z: number,
    r: number,
    g: number,
    b: number
  ) {
    const layer = this.spriteLayers[kind] || this.spriteLayers.dust;
    if (layer.count >= MAX_POINTS_PER_SPRITE) return;
    const i3 = layer.count * 3;
    layer.positions[i3] = x;
    layer.positions[i3 + 1] = y;
    layer.positions[i3 + 2] = z;
    layer.colors[i3] = r;
    layer.colors[i3 + 1] = g;
    layer.colors[i3 + 2] = b;
    layer.count++;
  }

  private buildPlaceholderBossRig() {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.25 });
    const darkArmorMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.4 });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x8b5cf6,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.15,
    });

    const legGeo = new THREE.BoxGeometry(0.32, 0.85, 0.32);
    const leftLeg = new THREE.Mesh(legGeo, darkArmorMat);
    leftLeg.position.set(0.2, 0.425, 0);
    leftLeg.castShadow = true;
    const rightLeg = new THREE.Mesh(legGeo, darkArmorMat);
    rightLeg.position.set(-0.2, 0.425, 0);
    rightLeg.castShadow = true;
    group.add(leftLeg, rightLeg);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.95, 0.46), bodyMat);
    torso.position.set(0, 1.32, 0);
    torso.castShadow = true;
    group.add(torso);

    const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), crystalMat);
    coreMesh.position.set(0, 1.38, 0.24);
    group.add(coreMesh);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), darkArmorMat);
    head.position.set(0, 2.08, 0);
    head.castShadow = true;
    group.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.04), crystalMat);
    visor.position.set(0, 2.1, 0.28);
    group.add(visor);

    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.85, 0.28), bodyMat);
    leftArm.position.set(0.6, 1.34, 0);
    leftArm.castShadow = true;
    group.add(leftArm);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(-0.6, 1.72, 0);

    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.85, 0.28), bodyMat);
    rightArm.position.set(0, -0.38, 0);
    rightArm.castShadow = true;
    rightArmPivot.add(rightArm);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.45, 0.18), crystalMat);
    blade.position.set(0, -0.78, 0.72);
    blade.rotation.x = Math.PI / 2.2;
    blade.castShadow = true;
    rightArmPivot.add(blade);
    group.add(rightArmPivot);

    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.58, 32),
      new THREE.MeshBasicMaterial({ color: 0x8b5cf6, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.01;
    group.add(baseRing);

    return { group, rightArmPivot, coreMesh };
  }

  private createDummyRig(id: string): DummyRigInstance {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65, metalness: 0.1 });

    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.24), bodyMat);
    legs.position.set(0, 0.36, 0);
    legs.castShadow = true;

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.26), bodyMat);
    chest.position.set(0, 1.03, 0);
    chest.castShadow = true;

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), bodyMat);
    head.position.set(0, 1.56, 0);
    head.castShadow = true;
    group.add(legs, chest, head);

    const hbGeo = new THREE.BoxGeometry(0.6, 1.8, 0.6);
    const edges = new THREE.EdgesGeometry(hbGeo);
    hbGeo.dispose();
    const hitboxWire = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x38bdf8 }));
    hitboxWire.position.set(0, 0.9, 0);
    group.add(hitboxWire);

    return { id, group, hitboxWire, bodyMat };
  }

  private syncDummyRigs(dummies: DummyEntity[]) {
    const validIds = new Set(dummies.map((d) => d.id));
    for (const [id, rig] of this.dummyRigs.entries()) {
      if (!validIds.has(id)) {
        this.dummiesContainer.remove(rig.group);
        rig.group.traverse((obj) => {
          if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
          const m = (obj as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else if (m) m.dispose();
        });
        this.dummyRigs.delete(id);
      }
    }
    for (const d of dummies) {
      if (!this.dummyRigs.has(d.id)) {
        const rig = this.createDummyRig(d.id);
        this.dummyRigs.set(d.id, rig);
        this.dummiesContainer.add(rig.group);
      }
    }
  }

  private syncLoadedModel() {
    const state = useStudioStore.getState();
    if (state.modelVersion === this.lastModelVersion) return;
    this.lastModelVersion = state.modelVersion;

    if (this.skeletonRenderer) {
      this.scene.remove(this.skeletonRenderer.root);
      this.skeletonRenderer.dispose();
      this.skeletonRenderer = null;
    }

    if (state.loadedModel) {
      this.skeletonRenderer = new SkeletonRenderer(state.loadedModel);
      this.scene.add(this.skeletonRenderer.root);
      this.placeholderBossGroup.visible = false;
    } else {
      this.placeholderBossGroup.visible = true;
    }
  }

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private applyTheme(theme: ThemeMode) {
    if (this.lastTheme === theme) return;
    this.lastTheme = theme;
    if (theme === "dark") {
      this.scene.background = new THREE.Color("#0b0e14");
      (this.floorMesh.material as THREE.MeshStandardMaterial).color.set("#0f141e");
      this.updateGridColors(this.gridFine, 0x8b5cf6, 0x1c2536);
      this.updateGridColors(this.gridPrimary, 0x8b5cf6, 0x2b3952);
    } else {
      this.scene.background = new THREE.Color("#eef2f6");
      (this.floorMesh.material as THREE.MeshStandardMaterial).color.set("#e2e8f0");
      this.updateGridColors(this.gridFine, 0x8b5cf6, 0xcbd5e1);
      this.updateGridColors(this.gridPrimary, 0x7c3aed, 0x94a3b8);
    }
  }

  private updateGridColors(grid: THREE.GridHelper, centerHex: number, gridHex: number) {
    const colors = grid.geometry.getAttribute("color");
    if (!colors) return;
    const cCenter = new THREE.Color(centerHex);
    const cGrid = new THREE.Color(gridHex);
    const half = colors.count / 2;
    for (let i = 0; i < colors.count; i++) {
      const col = Math.abs(i - half) < 4 ? cCenter : cGrid;
      colors.setXYZ(i, col.r, col.g, col.b);
    }
    colors.needsUpdate = true;
  }

  private applyCameraPreset(preset: CameraPreset) {
    switch (preset) {
      case "front":
        this.camera.position.set(0, 2.5, 10.5);
        this.controls.target.set(0, 1.2, 1.8);
        break;
      case "top":
        this.camera.position.set(0, 13.5, 1.81);
        this.controls.target.set(0, 0, 1.8);
        break;
      case "side":
        this.camera.position.set(10.5, 2.8, 2.0);
        this.controls.target.set(0, 1.2, 2.0);
        break;
      case "orbit":
      default:
        this.camera.position.set(6.5, 5.2, 7.5);
        this.controls.target.set(0, 1.1, 1.8);
        break;
    }
    this.controls.update();
  }

  private resolveDummyLivePos(dummy: DummyEntity, tick: number): [number, number, number] {
    const patrol = dummy.patrolSpeed ?? 0;
    if (Math.abs(patrol) < 0.01) return dummy.position;
    const tSec = tick / MINECRAFT_TPS;
    const rad = dummy.patrolRadius ?? 2.5;
    return [
      dummy.position[0] + Math.sin(tSec * patrol) * rad,
      dummy.position[1],
      dummy.position[2],
    ];
  }

  private resolveTargeterOrigin(
    t: TargeterSpec,
    primaryDummyPos: [number, number, number]
  ): THREE.Vector3 {
    const base = new THREE.Vector3(0, 0, 0);
    if (t.kind === "model-part" && t.boneName && this.skeletonRenderer) {
      this.skeletonRenderer.getBoneWorldPosition(t.boneName, base);
    } else if (t.kind === "target") {
      base.set(primaryDummyPos[0], primaryDummyPos[1], primaryDummyPos[2]);
    } else if (t.kind === "forward") {
      base.set(0, 0, t.forwardOffset);
    }
    base.x += t.offset[0];
    base.y += t.offset[1];
    base.z += t.offset[2];
    return base;
  }

  private disposeGroupChildren(group: THREE.Group) {
    while (group.children.length > 0) {
      const child = group.children.pop()!;
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    }
  }

  private renderCaptureReplay(trace: PfsimCaptureTrace, tick: number) {
    const tInt = Math.round(tick);
    for (const frame of trace.frames) {
      if (Math.abs(frame.tick - tInt) > 2) continue;
      const fade = 1 - Math.abs(frame.tick - tInt) * 0.3;
      for (const p of frame.particles ?? []) {
        this.tempColor.set(p.colorHex || "#38bdf8");
        this.pushParticlePoint(
          "spark",
          p.position[0],
          p.position[1],
          p.position[2],
          this.tempColor.r * fade,
          this.tempColor.g * fade,
          this.tempColor.b * fade
        );
      }
      if (frame.tick === tInt) {
        for (const hb of frame.hitboxes ?? []) {
          const geo = new THREE.SphereGeometry(Math.max(0.2, hb.radius), 16, 12);
          const edges = new THREE.EdgesGeometry(geo);
          geo.dispose();
          const wire = new THREE.LineSegments(
            edges,
            new THREE.LineBasicMaterial({ color: hb.hitDummy ? 0xef4444 : 0x38bdf8 })
          );
          wire.position.set(hb.origin[0], hb.origin[1], hb.origin[2]);
          this.dynamicGroup.add(wire);
        }
      }
    }
  }

  private evaluateSimulation(
    skill: SkillDocument,
    tick: number,
    dummies: DummyEntity[],
    selection: SelectionTarget,
    previewAnimName: string | null,
    captureTrace: PfsimCaptureTrace | null,
    isPlaying: boolean,
    soundEnabled: boolean
  ) {
    this.syncDummyRigs(dummies);

    // 1. Tính vị trí thời gian thực của tất cả Dummy
    const liveDummyMap = new Map<string, [number, number, number]>();
    for (const d of dummies) {
      const pos = this.resolveDummyLivePos(d, tick);
      liveDummyMap.set(d.id, pos);
      const rig = this.dummyRigs.get(d.id);
      if (rig) {
        rig.group.visible = d.enabled;
        rig.group.position.set(pos[0], pos[1], pos[2]);
        rig.group.rotation.y = THREE.MathUtils.degToRad(d.yawDeg);
      }
    }
    const primaryDummyPos =
      (dummies[0] && liveDummyMap.get(dummies[0].id)) || ([0, 0, 4] as [number, number, number]);

    // 2. Animation Boss
    let armSwingX = -0.15;
    let armSwingY = 0;
    let corePulse = 1.0;
    let activeBbAnim: { name: string; localTimeSec: number } | null = null;

    for (const track of skill.tracks) {
      if (!track.visible || track.muted || track.kind !== "model-animation") continue;
      for (const clip of track.clips) {
        if (clip.payload.type !== "model-animation") continue;
        const endTick = clip.startTick + Math.max(1, clip.durationTicks);
        if (tick < clip.startTick || tick > endTick) continue;

        const elapsedSec = ((tick - clip.startTick) / MINECRAFT_TPS) * clip.payload.speed;
        activeBbAnim = { name: clip.payload.stateName, localTimeSec: elapsedSec };

        const progress =
          clip.durationTicks > 0 ? (tick - clip.startTick) / clip.durationTicks : 0;
        if (progress < 0.45) {
          const p = progress / 0.45;
          armSwingX = THREE.MathUtils.lerp(-0.15, -2.15, p);
          armSwingY = THREE.MathUtils.lerp(0, -0.45, p);
          corePulse = 1.0 + p * 0.35;
        } else if (progress < 0.72) {
          const p = (progress - 0.45) / 0.27;
          armSwingX = THREE.MathUtils.lerp(-2.15, 0.75, p * p);
          armSwingY = THREE.MathUtils.lerp(-0.45, 0.55, p);
          corePulse = 1.35;
        } else {
          const p = (progress - 0.72) / 0.28;
          armSwingX = THREE.MathUtils.lerp(0.75, -0.15, p);
          armSwingY = THREE.MathUtils.lerp(0.55, 0, p);
          corePulse = THREE.MathUtils.lerp(1.35, 1.0, p);
        }
      }
    }

    if (this.skeletonRenderer) {
      const lifeSec = tick / MINECRAFT_TPS;
      if (activeBbAnim) {
        this.skeletonRenderer.applyAnimation(activeBbAnim.name, activeBbAnim.localTimeSec, lifeSec);
      } else if (previewAnimName) {
        this.skeletonRenderer.applyAnimation(previewAnimName, lifeSec, lifeSec);
      } else {
        this.skeletonRenderer.resetPose();
      }
    } else {
      this.bossRightArmPivot.rotation.set(armSwingX, armSwingY, 0);
      this.bossCoreMesh.scale.setScalar(corePulse);
      this.bossCoreMesh.rotation.y = tick * 0.12;
    }

    // 3. Reset nhóm động & 6 lớp Sprite
    for (const kind of SPRITE_KINDS) {
      this.spriteLayers[kind].count = 0;
    }
    this.disposeGroupChildren(this.dynamicGroup);
    this.disposeGroupChildren(this.anchorHandlesGroup);

    // Chế độ v2 Live Capture Replay (.pfsim)
    if (captureTrace) {
      this.renderCaptureReplay(captureTrace, tick);
    }

    const hitsById: Record<string, number> = {};
    let totalDamage = 0;
    let selectedClipOrigin: THREE.Vector3 | null = null;
    let selectedClipRot: [number, number, number] = [0, 0, 0];
    let selectedClipDraggable = false;

    const wholeTick = Math.floor(tick);
    const shouldFireSound = isPlaying && soundEnabled && wholeTick !== this.lastSoundTick;
    if (isPlaying) this.lastSoundTick = wholeTick;
    else this.lastSoundTick = -1;

    for (const track of skill.tracks) {
      if (!track.visible || track.muted) continue;

      for (const clip of track.clips) {
        const origin = this.resolveTargeterOrigin(clip.targeter, primaryDummyPos);
        const rotDeg = clip.rotationDeg ?? [0, 0, 0];
        const isSelected =
          selection?.kind === "clip" &&
          selection.trackId === track.id &&
          selection.clipId === clip.id;

        if (isSelected) {
          selectedClipOrigin = origin.clone();
          selectedClipRot = rotDeg;
          selectedClipDraggable =
            clip.payload.type !== "model-animation" && clip.targeter.kind !== "model-part";
        }

        if (clip.payload.type !== "model-animation") {
          const anchorMesh = new THREE.Mesh(
            new THREE.OctahedronGeometry(isSelected ? 0.16 : 0.11, 0),
            new THREE.MeshBasicMaterial({
              color: isSelected ? 0x8b5cf6 : 0x94a3b8,
              transparent: true,
              opacity: isSelected ? 0.95 : 0.65,
            })
          );
          anchorMesh.position.copy(origin);
          anchorMesh.userData = { trackId: track.id, clipId: clip.id };
          this.anchorHandlesGroup.add(anchorMesh);
        }

        if (shouldFireSound && clip.payload.type === "sound" && wholeTick === clip.startTick) {
          soundSynth.play(clip.payload.soundId, clip.payload.volume, clip.payload.pitch);
        }

        const endTick = clip.startTick + Math.max(1, clip.durationTicks);
        if (tick < clip.startTick || tick > endTick) continue;

        const progress =
          clip.durationTicks > 0 ? (tick - clip.startTick) / clip.durationTicks : 0;

        if (clip.payload.type === "particle") {
          this.emitParticleLifecycle(clip, origin, primaryDummyPos, rotDeg, progress, tick);
        } else if (clip.payload.type === "hitbox") {
          const hitIds = this.renderAndTestHitboxMulti(clip, origin, rotDeg, dummies, liveDummyMap);
          for (const did of hitIds) {
            hitsById[did] = (hitsById[did] ?? 0) + clip.payload.damage;
            totalDamage += clip.payload.damage;
          }
        } else if (clip.payload.type === "projectile") {
          const hitIds = this.renderAndTestProjectileMulti(
            clip,
            origin,
            rotDeg,
            dummies,
            liveDummyMap,
            tick
          );
          for (const did of hitIds) {
            hitsById[did] = (hitsById[did] ?? 0) + clip.payload.damage;
            totalDamage += clip.payload.damage;
          }
        }
      }
    }

    // 4. Đồng bộ Gizmo TransformControls cho Dummy được chọn hoặc Clip được chọn
    if (selection?.kind === "dummy") {
      const targetDummy = dummies.find((d) => d.id === selection.dummyId);
      if (targetDummy && targetDummy.enabled) {
        this.activeGizmoTarget = selection;
        if (!this.isDraggingGizmo) {
          this.gizmoAnchor.position.set(
            targetDummy.position[0],
            targetDummy.position[1],
            targetDummy.position[2]
          );
          this.gizmoAnchor.rotation.set(0, 0, 0);
        }
        if (this.transformControls.object !== this.gizmoAnchor) {
          this.transformControls.attach(this.gizmoAnchor);
        }
      } else if (this.transformControls.object) {
        this.transformControls.detach();
      }
    } else if (selection?.kind === "clip" && selectedClipOrigin && selectedClipDraggable) {
      this.activeGizmoTarget = selection;
      if (!this.isDraggingGizmo) {
        this.gizmoAnchor.position.copy(selectedClipOrigin);
        this.gizmoAnchor.rotation.set(
          selectedClipRot[0] * DEG2RAD,
          selectedClipRot[1] * DEG2RAD,
          selectedClipRot[2] * DEG2RAD,
          "YXZ"
        );
      }
      if (this.transformControls.object !== this.gizmoAnchor) {
        this.transformControls.attach(this.gizmoAnchor);
      }
    } else {
      this.activeGizmoTarget = null;
      if (this.transformControls.object) {
        this.transformControls.detach();
      }
    }

    // 5. Commit 6 lớp Sprite lên GPU
    let totalParticles = 0;
    for (const kind of SPRITE_KINDS) {
      const layer = this.spriteLayers[kind];
      layer.points.geometry.setDrawRange(0, layer.count);
      layer.points.geometry.attributes.position.needsUpdate = true;
      layer.points.geometry.attributes.color.needsUpdate = true;
      totalParticles += layer.count;
    }

    // 6. Highlight từng Dummy độc lập khi trúng đòn
    for (const d of dummies) {
      const rig = this.dummyRigs.get(d.id);
      if (!rig) continue;
      const isHit = d.enabled && (hitsById[d.id] ?? 0) > 0;
      const hbMat = rig.hitboxWire.material as THREE.LineBasicMaterial;
      if (isHit) {
        rig.bodyMat.color.setHex(0xef4444);
        rig.bodyMat.emissive.setHex(0x7f1d1d);
        hbMat.color.setHex(0xf59e0b);
      } else {
        rig.bodyMat.color.setHex(0x64748b);
        rig.bodyMat.emissive.setHex(0x000000);
        hbMat.color.setHex(
          selection?.kind === "dummy" && selection.dummyId === d.id ? 0xa78bfa : 0x38bdf8
        );
      }
    }

    const anyHit = Object.keys(hitsById).length > 0;
    useStudioStore.getState().setDummyHitTelemetry(anyHit, totalDamage, hitsById);
    return totalParticles;
  }

  private emitParticleLifecycle(
    clip: TrackClip,
    origin: THREE.Vector3,
    primaryDummyPos: [number, number, number],
    rotDeg: [number, number, number],
    progress: number,
    tick: number
  ) {
    if (clip.payload.type !== "particle") return;
    const { shape, count, radius, height, colorHex, speed, sprite, lifetimeTicks, gravity } =
      clip.payload;

    const spriteKind: ParticleSprite = sprite || "dust";
    const isSelfColored = spriteKind === "flame" || spriteKind === "soul-flame";
    this.tempColor.set(isSelfColored ? "#ffffff" : colorHex || "#10b981");
    this.tempEuler.set(rotDeg[0] * DEG2RAD, rotDeg[1] * DEG2RAD, rotDeg[2] * DEG2RAD, "YXZ");

    const n = Math.max(1, Math.min(400, count));
    const life = Math.max(1, lifetimeTicks ?? 8);
    const grav = gravity ?? 0;
    const trailLayers = life >= 6 ? 3 : 1;

    for (let layerIdx = 0; layerIdx < trailLayers; layerIdx++) {
      const ageFrac = layerIdx / trailLayers;
      const ageSec = (ageFrac * life) / MINECRAFT_TPS;
      const fade = 1 - ageFrac * 0.55;
      const r = this.tempColor.r * fade;
      const g = this.tempColor.g * fade;
      const b = this.tempColor.b * fade;
      const pEval = Math.max(0, progress - ageFrac * 0.12);

      for (let i = 0; i < n; i++) {
        const frac = n > 1 ? i / (n - 1) : 0;
        let lx = 0;
        let ly = 0;
        let lz = 0;

        if (shape === "ring") {
          const angle = (i / n) * Math.PI * 2 + pEval * Math.PI * 1.5;
          const rad = radius * (0.85 + 0.15 * Math.sin(pEval * Math.PI)) + speed * ageSec * 3;
          lx = Math.cos(angle) * rad;
          lz = Math.sin(angle) * rad;
          ly = Math.sin(angle * 3 + tick * 0.22) * 0.08 + height * pEval;
        } else if (shape === "sphere") {
          const phi = Math.acos(1 - 2 * ((i + 0.5) / n));
          const theta = Math.PI * (1 + Math.sqrt(5)) * i + pEval * 2.0;
          const rad = radius + speed * ageSec * 4;
          lx = rad * Math.sin(phi) * Math.cos(theta);
          ly = rad * Math.cos(phi);
          lz = rad * Math.sin(phi) * Math.sin(theta);
        } else if (shape === "spiral" || shape === "helix") {
          const angle = frac * Math.PI * 6 + pEval * Math.PI * 2.5;
          const rad = shape === "spiral" ? radius * frac : radius;
          lx = Math.cos(angle) * rad;
          lz = Math.sin(angle) * rad;
          ly = frac * Math.max(1.2, height);
        } else if (shape === "line") {
          lz = frac * Math.max(1.0, radius);
          ly = Math.sin(frac * Math.PI * 4 - tick * 0.4) * 0.05;
        } else if (shape === "orbital") {
          const angle = (i / n) * Math.PI * 2 + pEval * Math.PI * 4;
          lx = Math.cos(angle) * radius;
          lz = Math.sin(angle) * radius;
          ly = Math.sin(angle * 2) * Math.max(0.3, height);
        } else if (shape === "bezier") {
          const p2x = primaryDummyPos[0] - origin.x;
          const p2y = primaryDummyPos[1] + 1.0 - origin.y;
          const p2z = primaryDummyPos[2] - origin.z;
          const p1x = p2x * 0.5 + radius * 0.45;
          const p1y = Math.max(0, p2y) + Math.max(1.2, height);
          const p1z = p2z * 0.5;
          const inv = 1 - frac;
          lx = 2 * inv * frac * p1x + frac * frac * p2x;
          ly = 2 * inv * frac * p1y + frac * frac * p2y;
          lz = 2 * inv * frac * p1z + frac * frac * p2z;
        } else {
          const angle = (i / n) * Math.PI * 2;
          const spread = Math.min(0.6, radius * 0.25) * (0.3 + 0.7 * pEval) + speed * ageSec * 2;
          lx = Math.cos(angle) * spread;
          lz = Math.sin(angle) * spread;
          ly = Math.sin(i * 1.7 + pEval * Math.PI) * spread;
        }

        this.tempVec.set(lx, ly, lz).applyEuler(this.tempEuler);
        const wy = this.tempVec.y + origin.y - 0.5 * grav * 9.8 * ageSec * ageSec;
        this.pushParticlePoint(
          spriteKind,
          this.tempVec.x + origin.x,
          Math.max(0.03, wy),
          this.tempVec.z + origin.z,
          r,
          g,
          b
        );
      }
    }
  }

  private renderAndTestProjectileMulti(
    clip: TrackClip,
    origin: THREE.Vector3,
    rotDeg: [number, number, number],
    dummies: DummyEntity[],
    liveDummyMap: Map<string, [number, number, number]>,
    tick: number
  ): string[] {
    if (clip.payload.type !== "projectile") return [];
    const { velocity, gravity, hitRadius, trailColorHex, onHitRadius } = clip.payload;
    const dt = Math.max(0, (tick - clip.startTick) / MINECRAFT_TPS);

    const pitch = rotDeg[0] * DEG2RAD;
    const yaw = rotDeg[1] * DEG2RAD;
    const dirX = Math.sin(yaw) * Math.cos(pitch);
    const dirY = -Math.sin(pitch);
    const dirZ = Math.cos(yaw) * Math.cos(pitch);

    const pos = new THREE.Vector3(
      origin.x + dirX * velocity * dt,
      Math.max(0.12, origin.y + dirY * velocity * dt - 0.5 * gravity * 9.8 * dt * dt),
      origin.z + dirZ * velocity * dt
    );

    const coreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(0.14, hitRadius * 0.45), 14, 10),
      new THREE.MeshBasicMaterial({ color: trailColorHex || "#f43f5e" })
    );
    coreMesh.position.copy(pos);

    const hrGeo = new THREE.SphereGeometry(Math.max(0.2, hitRadius), 14, 10);
    const hrEdges = new THREE.EdgesGeometry(hrGeo);
    hrGeo.dispose();
    const hrWire = new THREE.LineSegments(
      hrEdges,
      new THREE.LineBasicMaterial({ color: trailColorHex || "#f43f5e", transparent: true, opacity: 0.6 })
    );
    hrWire.position.copy(pos);
    this.dynamicGroup.add(coreMesh, hrWire);

    this.tempColor.set(trailColorHex || "#f43f5e");
    for (let i = 1; i <= 16; i++) {
      const tBack = Math.max(0, dt - i * 0.032);
      const fade = 1 - i / 20;
      this.pushParticlePoint(
        "spark",
        origin.x + dirX * velocity * tBack,
        Math.max(0.12, origin.y + dirY * velocity * tBack - 0.5 * gravity * 9.8 * tBack * tBack),
        origin.z + dirZ * velocity * tBack,
        this.tempColor.r * fade,
        this.tempColor.g * fade,
        this.tempColor.b * fade
      );
    }

    const hitIds: string[] = [];
    for (const d of dummies) {
      if (!d.enabled) continue;
      const dp = liveDummyMap.get(d.id) ?? d.position;
      const cx = THREE.MathUtils.clamp(pos.x, dp[0] - d.hitboxWidth / 2, dp[0] + d.hitboxWidth / 2);
      const cy = THREE.MathUtils.clamp(pos.y, dp[1], dp[1] + d.hitboxHeight);
      const cz = THREE.MathUtils.clamp(pos.z, dp[2] - d.hitboxWidth / 2, dp[2] + d.hitboxWidth / 2);
      if (Math.hypot(cx - pos.x, cy - pos.y, cz - pos.z) <= hitRadius) {
        hitIds.push(d.id);
      }
    }

    if (hitIds.length > 0 && (onHitRadius ?? 0) > 0.25) {
      const blastGeo = new THREE.SphereGeometry(onHitRadius!, 16, 12);
      const blastEdges = new THREE.EdgesGeometry(blastGeo);
      blastGeo.dispose();
      const blastWire = new THREE.LineSegments(
        blastEdges,
        new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85 })
      );
      blastWire.position.copy(pos);
      this.dynamicGroup.add(blastWire);
    }

    return hitIds;
  }

  private renderAndTestHitboxMulti(
    clip: TrackClip,
    origin: THREE.Vector3,
    rotDeg: [number, number, number],
    dummies: DummyEntity[],
    liveDummyMap: Map<string, [number, number, number]>
  ): string[] {
    if (clip.payload.type !== "hitbox") return [];
    const { shape, radius, height, angleDeg, boxSize, colorHex } = clip.payload;

    let geometry: THREE.BufferGeometry;
    if (shape === "sphere") {
      geometry = new THREE.SphereGeometry(Math.max(0.2, radius), 20, 14);
    } else if (shape === "cylinder") {
      geometry = new THREE.CylinderGeometry(radius, radius, Math.max(0.2, height), 24);
    } else if (shape === "box") {
      geometry = new THREE.BoxGeometry(boxSize[0], boxSize[1], boxSize[2]);
    } else {
      const h = Math.max(0.2, height);
      const halfAngleRad = THREE.MathUtils.degToRad(Math.max(5, Math.min(360, angleDeg)) / 2);
      const shape2d = new THREE.Shape();
      shape2d.moveTo(0, 0);
      for (let i = 0; i <= 20; i++) {
        const a = -halfAngleRad + (i / 20) * (halfAngleRad * 2);
        shape2d.lineTo(Math.sin(a) * radius, Math.cos(a) * radius);
      }
      shape2d.closePath();
      geometry = new THREE.ExtrudeGeometry(shape2d, { depth: h, bevelEnabled: false });
      geometry.rotateX(Math.PI / 2);
      geometry.translate(0, h / 2, 0);
    }

    const hitIds: string[] = [];
    for (const d of dummies) {
      if (!d.enabled) continue;
      const dp = liveDummyMap.get(d.id) ?? d.position;
      const dMinX = dp[0] - d.hitboxWidth / 2;
      const dMaxX = dp[0] + d.hitboxWidth / 2;
      const dMinY = dp[1];
      const dMaxY = dp[1] + d.hitboxHeight;
      const dMinZ = dp[2] - d.hitboxWidth / 2;
      const dMaxZ = dp[2] + d.hitboxWidth / 2;

      const cx = THREE.MathUtils.clamp(origin.x, dMinX, dMaxX);
      const cy = THREE.MathUtils.clamp(origin.y, dMinY, dMaxY);
      const cz = THREE.MathUtils.clamp(origin.z, dMinZ, dMaxZ);
      let isHit = false;

      if (shape === "sphere") {
        isHit = Math.hypot(cx - origin.x, cy - origin.y, cz - origin.z) <= radius;
      } else if (shape === "cylinder") {
        const h = Math.max(0.2, height);
        isHit =
          dMaxY >= origin.y - h / 2 &&
          dMinY <= origin.y + h / 2 &&
          Math.hypot(cx - origin.x, cz - origin.z) <= radius;
      } else if (shape === "box") {
        isHit =
          dMaxX >= origin.x - boxSize[0] / 2 &&
          dMinX <= origin.x + boxSize[0] / 2 &&
          dMaxY >= origin.y - boxSize[1] / 2 &&
          dMinY <= origin.y + boxSize[1] / 2 &&
          dMaxZ >= origin.z - boxSize[2] / 2 &&
          dMinZ <= origin.z + boxSize[2] / 2;
      } else {
        const h = Math.max(0.2, height);
        const halfAngleRad = THREE.MathUtils.degToRad(Math.max(5, Math.min(360, angleDeg)) / 2);
        const dx = dp[0] - origin.x;
        const dz = dp[2] - origin.z;
        const horizDist = Math.hypot(dx, dz);
        const yOverlap = dMaxY >= origin.y - h / 2 && dMinY <= origin.y + h / 2;
        if (yOverlap && horizDist <= radius + d.hitboxWidth / 2) {
          if (horizDist < 0.001) {
            isHit = true;
          } else {
            let diff = Math.atan2(dx, dz) - rotDeg[1] * DEG2RAD;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            isHit = Math.abs(diff) <= halfAngleRad + 0.08;
          }
        }
      }

      if (isHit) hitIds.push(d.id);
    }

    const anyHit = hitIds.length > 0;
    const baseColor = anyHit ? "#ef4444" : colorHex || "#f59e0b";
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: baseColor,
        transparent: true,
        opacity: anyHit ? 0.24 : 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    mesh.position.copy(origin);
    mesh.rotation.order = "YXZ";
    mesh.rotation.set(rotDeg[0] * DEG2RAD, rotDeg[1] * DEG2RAD, rotDeg[2] * DEG2RAD);

    const edges = new THREE.EdgesGeometry(geometry);
    const wire = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: baseColor, transparent: true, opacity: 0.85 })
    );
    wire.position.copy(origin);
    wire.rotation.copy(mesh.rotation);
    this.dynamicGroup.add(mesh, wire);

    return hitIds;
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dtSec = Math.min((now - this.lastTimestamp) / 1000, 0.1);
    this.lastTimestamp = now;

    const state = useStudioStore.getState();
    this.applyTheme(state.theme);
    this.syncLoadedModel();

    if (state.gizmoMode !== this.lastGizmoMode) {
      this.lastGizmoMode = state.gizmoMode;
      this.transformControls.setMode(state.gizmoMode);
    }

    if (state.snapIncrement !== this.lastSnap) {
      this.lastSnap = state.snapIncrement;
      this.transformControls.setTranslationSnap(
        state.snapIncrement > 0 ? state.snapIncrement : null
      );
      this.transformControls.setRotationSnap(state.snapIncrement > 0 ? 15 * DEG2RAD : null);
    }

    if (state.cameraRequest.seq !== this.lastCameraSeq) {
      this.lastCameraSeq = state.cameraRequest.seq;
      this.applyCameraPreset(state.cameraRequest.preset);
    }

    let tick = state.currentTick;
    if (state.isPlaying) {
      const nextTick = tick + dtSec * MINECRAFT_TPS * state.playbackSpeed;
      const maxTick = Math.max(1, state.activeSkill.durationTicks);
      if (nextTick >= maxTick) {
        if (state.activeSkill.loopPlayback) {
          tick = nextTick % maxTick;
          state.setCurrentTick(tick);
        } else {
          tick = maxTick;
          state.setCurrentTick(tick);
          state.setPlaying(false);
        }
      } else {
        tick = nextTick;
        state.setCurrentTick(tick);
      }
    }

    const activeParticles = this.evaluateSimulation(
      state.activeSkill,
      tick,
      state.dummies,
      state.selection,
      state.previewAnimName,
      state.captureTrace,
      state.isPlaying,
      state.soundEnabled
    );

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    this.fpsAccum += dtSec;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      const fps = Math.round(this.fpsFrames / this.fpsAccum);
      state.setPerfTelemetry(fps, activeParticles);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }
  };

  public dispose() {
    this.disposed = true;
    if (this.recordingStopCallback) this.recordingStopCallback();
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    this.resizeObserver.disconnect();
    this.transformControls.detach();
    this.transformControls.dispose();
    this.controls.dispose();
    if (this.skeletonRenderer) this.skeletonRenderer.dispose();
    this.disposeGroupChildren(this.dynamicGroup);
    this.disposeGroupChildren(this.anchorHandlesGroup);
    for (const kind of SPRITE_KINDS) {
      this.spriteLayers[kind].points.geometry.dispose();
      (this.spriteLayers[kind].points.material as THREE.Material).dispose();
      this.spriteTextures[kind].dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
