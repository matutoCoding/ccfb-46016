// three.js 场景管理:道路环境 + 树木批量渲染 + 点选 + 昼夜 + FPS
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { RoadElement, RoadSegment, Species, TreeInstance } from '../core/types';
import { getTreeGeometry } from '../state/store';
import { buildTreeMesh, disposeTreeMesh, type TreeMesh } from './TreeMeshBuilder';

export interface ScenePick {
  treeId: string;
  branchId: number;
  point: THREE.Vector3;
}

interface TreeEntry {
  tree: TreeInstance;
  mesh: TreeMesh;
  /** 世界坐标下的拾取段 */
  worldPickables: { id: number; a: THREE.Vector3; b: THREE.Vector3; r: number }[];
  conflictMarker?: THREE.LineSegments;
}

const DAY_BG = 0xbfd9e8;
const NIGHT_BG = 0x0b1220;

export class RoadScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly sun: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly lampLights = new Map<string, THREE.PointLight>();
  private treeRoot = new THREE.Group();
  private envRoot = new THREE.Group();
  private entries = new Map<string, TreeEntry>();
  private species: Species[] = [];
  private previewCuts = new Map<string, Set<number>>();
  /** 参与 L 系统再生的预览剪枝(翌年萌蘖用) */
  private generationExtraCuts = new Map<string, Record<number, number>>();
  private ageOverride: number | null = null;
  private night = false;
  private raf = 0;
  private frames = 0;
  private fpsTime = performance.now();
  private fps = 0;
  onFps?: (fps: number, drawCalls: number, triangles: number) => void;
  onPick?: (pick: ScenePick | null) => void;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private selectedHelper: THREE.BoxHelper | null = null;
  private highlightLines: THREE.LineSegments | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = false; // 40 树性能优先,关闭实时阴影
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.5, 600);
    this.camera.position.set(110, 55, 70);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(100, 6, 0);
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;

    this.hemi = new THREE.HemisphereLight(0xdfefff, 0x6a7a5a, 0.9);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff4e0, 1.6);
    this.sun.position.set(60, 90, 40);
    this.scene.add(this.sun);

    this.scene.add(this.envRoot);
    this.scene.add(this.treeRoot);
    this.scene.background = new THREE.Color(DAY_BG);
    this.scene.fog = new THREE.Fog(DAY_BG, 180, 380);

    canvas.addEventListener('pointerdown', this.handlePointer);
    window.addEventListener('resize', this.handleResize);
    this.handleResize();
    this.loop();
  }

  private handleResize = (): void => {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 600;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.frames++;
    const now = performance.now();
    if (now - this.fpsTime >= 1000) {
      this.fps = (this.frames * 1000) / (now - this.fpsTime);
      this.frames = 0;
      this.fpsTime = now;
      const info = this.renderer.info;
      this.onFps?.(this.fps, info.render.calls, info.render.triangles);
    }
  };

  setSpecies(species: Species[]): void {
    this.species = species;
  }

  setNight(night: boolean): void {
    this.night = night;
    const bg = new THREE.Color(night ? NIGHT_BG : DAY_BG);
    this.scene.background = bg;
    this.scene.fog = new THREE.Fog(night ? NIGHT_BG : DAY_BG, night ? 120 : 180, night ? 300 : 380);
    this.sun.intensity = night ? 0.15 : 1.6;
    this.hemi.intensity = night ? 0.25 : 0.9;
    for (const [, light] of this.lampLights) light.visible = night;
    this.rebuildTrees();
  }

  /** 道路环境(页面1 的几何表达) */
  setRoad(road: RoadSegment | null): void {
    this.envRoot.clear();
    this.lampLights.clear();
    if (!road) return;

    // 车行道
    const roadMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(road.length, road.roadWidth),
      new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 1 }),
    );
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.set(road.length / 2, 0, 0);
    this.envRoot.add(roadMesh);

    // 双侧人行道
    const swMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 1 });
    for (const side of [1, -1]) {
      const sw = new THREE.Mesh(
        new THREE.PlaneGeometry(road.length, road.sidewalkWidth),
        swMat,
      );
      sw.rotation.x = -Math.PI / 2;
      sw.position.set(road.length / 2, 0.01, side * (road.roadWidth / 2 + road.sidewalkWidth / 2));
      this.envRoot.add(sw);
    }

    // 车道虚线
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xf2f2f2 });
    for (let x = 4; x < road.length; x += 8) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.25), dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.02, 0);
      this.envRoot.add(dash);
    }

    for (const el of road.elements) this.envRoot.add(this.buildElement(el));
  }

  private buildElement(el: RoadElement): THREE.Object3D {
    const g = new THREE.Group();
    g.position.set(el.s, 0, el.offset);
    switch (el.type) {
      case 'lamp': {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.12, el.height, 8),
          new THREE.MeshStandardMaterial({ color: 0x3c4043, metalness: 0.6, roughness: 0.4 }),
        );
        pole.position.y = el.height / 2;
        g.add(pole);
        const arm = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 3.2, 8),
          pole.material,
        );
        arm.rotation.z = Math.PI / 2;
        arm.position.set(-1.5, el.height - 0.3, -3);
        g.add(arm);
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.28, 12, 10),
          new THREE.MeshStandardMaterial({
            color: 0xfff2c0,
            emissive: 0xffd97a,
            emissiveIntensity: this.night ? 2.2 : 0.3,
          }),
        );
        bulb.position.set(-3, el.height - 0.35, -3);
        g.add(bulb);
        const light = new THREE.PointLight(0xffe6a8, 30, 45, 1.8);
        light.position.copy(bulb.position);
        light.visible = this.night;
        g.add(light);
        this.lampLights.set(el.id, light);
        break;
      }
      case 'signal': {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.14, el.height, 8),
          new THREE.MeshStandardMaterial({ color: 0x33363a, metalness: 0.5 }),
        );
        pole.position.y = el.height / 2;
        g.add(pole);
        const head = new THREE.Mesh(
          new THREE.BoxGeometry(0.5, 1.4, 0.4),
          new THREE.MeshStandardMaterial({ color: 0x222528 }),
        );
        head.position.set(0, el.height - 0.7, -4);
        g.add(head);
        for (let i = 0; i < 3; i++) {
          const c = [0xff4444, 0xffcc33, 0x33dd66][i];
          const lamp = new THREE.Mesh(
            new THREE.SphereGeometry(0.13, 10, 8),
            new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9 }),
          );
          lamp.position.set(0, el.height - 0.25 - i * 0.42, -4.22);
          g.add(lamp);
        }
        break;
      }
      case 'building': {
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(el.width, el.height, el.depth ?? 8),
          new THREE.MeshStandardMaterial({ color: 0xb8b0a4, roughness: 0.95 }),
        );
        box.position.set(0, el.height / 2, 0);
        g.add(box);
        break;
      }
      case 'window': {
        const pane = new THREE.Mesh(
          new THREE.PlaneGeometry(el.width, el.height),
          new THREE.MeshStandardMaterial({
            color: 0x9ec7e8,
            emissive: 0x33506b,
            emissiveIntensity: this.night ? 0.8 : 0.15,
            side: THREE.DoubleSide,
          }),
        );
        pane.position.set(0, el.y + el.height / 2, 0);
        g.add(pane);
        break;
      }
      default:
        break;
    }
    return g;
  }

  setTrees(trees: TreeInstance[]): void {
    const next = new Set(trees.map((t) => t.id));
    for (const [id, entry] of this.entries) {
      if (!next.has(id)) {
        this.treeRoot.remove(entry.mesh.group);
        disposeTreeMesh(entry.mesh);
        this.entries.delete(id);
      }
    }
    for (const tree of trees) {
      if (this.entries.has(tree.id)) {
        const entry = this.entries.get(tree.id)!;
        entry.tree = tree;
      } else {
        const mesh = this.buildOne(tree);
        const entry: TreeEntry = {
          tree,
          mesh,
          worldPickables: mesh.pickables.map((p) => ({
            id: p.id,
            a: p.a.clone().add(new THREE.Vector3(tree.s, 0, tree.offset)),
            b: p.b.clone().add(new THREE.Vector3(tree.s, 0, tree.offset)),
            r: p.radius,
          })),
        };
        this.entries.set(tree.id, entry);
        this.treeRoot.add(mesh.group);
      }
    }
    this.refreshTransforms();
  }

  private buildOne(tree: TreeInstance): TreeMesh {
    const cuts = new Set<number>([
      ...Object.keys(tree.cuts).map(Number),
      ...(this.previewCuts.get(tree.id) ?? []),
    ]);
    const age = this.ageOverride === null ? undefined : tree.age + this.ageOverride;
    const { params, geo } = getTreeGeometry(tree, this.species, age, this.generationExtraCuts.get(tree.id));
    const sp = this.species.find((x) => x.id === tree.speciesId);
    const mesh = buildTreeMesh(
      params,
      geo,
      tree.seed,
      cuts,
      this.night,
      sp?.leafColor ?? '#3f7a3a',
    );
    mesh.group.position.set(tree.s, 0, tree.offset);
    mesh.group.userData.treeId = tree.id;
    return mesh;
  }

  private refreshTransforms(): void {
    for (const entry of this.entries.values()) {
      entry.mesh.group.position.set(entry.tree.s, 0, entry.tree.offset);
      entry.worldPickables = entry.mesh.pickables.map((p) => ({
        id: p.id,
        a: p.a.clone().add(new THREE.Vector3(entry.tree.s, 0, entry.tree.offset)),
        b: p.b.clone().add(new THREE.Vector3(entry.tree.s, 0, entry.tree.offset)),
        r: p.radius,
      }));
    }
  }

  private rebuildTrees(): void {
    for (const entry of this.entries.values()) {
      this.treeRoot.remove(entry.mesh.group);
      disposeTreeMesh(entry.mesh);
      const mesh = this.buildOne(entry.tree);
      entry.mesh = mesh;
      this.treeRoot.add(mesh.group);
    }
    this.refreshTransforms();
  }

  /** 推演预览年龄偏移(不落库),每棵树按自身树龄叠加 */
  setPreviewAge(ageOffset: number | null): void {
    this.ageOverride = ageOffset;
    this.rebuildTrees();
  }

  /** 修剪方案的临时选枝(页面5) */
  setPreviewCuts(treeId: string, branchIds: number[]): void {
    this.previewCuts.set(treeId, new Set(branchIds));
    this.rebuildTrees();
  }

  clearPreviewCuts(): void {
    this.previewCuts.clear();
    this.generationExtraCuts.clear();
    this.rebuildTrees();
  }

  /** 翌年再生预览:剪枝进入 L 系统生成,树龄偏移由 setPreviewAge 控制 */
  setGenerationCuts(perTree: { treeId: string; branchIds: number[] }[], year: number): void {
    this.generationExtraCuts.clear();
    for (const { treeId, branchIds } of perTree) {
      const rec: Record<number, number> = {};
      for (const id of branchIds) rec[id] = year;
      this.generationExtraCuts.set(treeId, rec);
    }
    this.rebuildTrees();
  }

  /** 冲突标记:红/橙色线段 */
  setConflicts(
    conflicts: { treeId: string; branches: { branchId: number; type: string }[] }[],
  ): void {
    for (const entry of this.entries.values()) {
      if (entry.conflictMarker) {
        entry.mesh.group.remove(entry.conflictMarker);
        entry.conflictMarker.geometry.dispose();
        (entry.conflictMarker.material as THREE.Material).dispose();
        entry.conflictMarker = undefined;
      }
    }
    for (const c of conflicts) {
      const entry = this.entries.get(c.treeId);
      if (!entry) continue;
      const positions: number[] = [];
      const ids = new Set(c.branches.map((b) => b.branchId));
      for (const wp of entry.worldPickables) {
        if (!ids.has(wp.id)) continue;
        const localA = wp.a.clone().sub(entry.mesh.group.position);
        const localB = wp.b.clone().sub(entry.mesh.group.position);
        positions.push(localA.x, localA.y, localA.z, localB.x, localB.y, localB.z);
      }
      if (positions.length === 0) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      const m = new THREE.LineBasicMaterial({
        color: c.branches.some((b) => b.type === 'window') ? 0xff8800 : 0xff3333,
      });
      entry.conflictMarker = new THREE.LineSegments(g, m);
      entry.mesh.group.add(entry.conflictMarker);
    }
  }

  highlightTree(treeId: string | null): void {
    if (this.selectedHelper) {
      this.scene.remove(this.selectedHelper);
      this.selectedHelper.geometry.dispose();
      this.selectedHelper = null;
    }
    if (this.highlightLines) {
      this.scene.remove(this.highlightLines);
      this.highlightLines.geometry.dispose();
      (this.highlightLines.material as THREE.Material).dispose();
      this.highlightLines = null;
    }
    if (!treeId) return;
    const entry = this.entries.get(treeId);
    if (!entry) return;
    this.selectedHelper = new THREE.BoxHelper(entry.mesh.group, 0x2f7fff);
    this.scene.add(this.selectedHelper);
    const positions: number[] = [];
    for (const wp of entry.worldPickables) {
      positions.push(wp.a.x, wp.a.y, wp.a.z, wp.b.x, wp.b.y, wp.b.z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.highlightLines = new THREE.LineSegments(
      g,
      new THREE.LineBasicMaterial({ color: 0x2f7fff, transparent: true, opacity: 0.85 }),
    );
    this.scene.add(this.highlightLines);
  }

  /** 点选:先射线命中树木包围盒,再在其内做线段最近距离匹配 */
  private handlePointer = (ev: PointerEvent): void => {
    if (ev.button !== 0) return;
    const canvas = this.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    let best: ScenePick | null = null;
    let bestD = 0.6; // 拾取容差(米)
    const ray = this.raycaster.ray;
    for (const [treeId, entry] of this.entries) {
      for (const wp of entry.worldPickables) {
        const d = ray.distanceSqToSegment
          ? Math.sqrt(ray.distanceSqToSegment(wp.a, wp.b))
          : Number.POSITIVE_INFINITY;
        if (d < bestD + wp.r) {
          bestD = d;
          best = {
            treeId,
            branchId: wp.id,
            point: new THREE.Vector3().copy(wp.a).lerp(wp.b, 0.5),
          };
        }
      }
    }
    this.onPick?.(best);
  };

  frameTree(treeId: string): void {
    const entry = this.entries.get(treeId);
    if (!entry) return;
    const p = entry.mesh.group.position;
    this.controls.target.set(p.x, 5, p.z);
    this.camera.position.set(p.x + 12, 9, p.z + 10);
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointer);
    this.controls.dispose();
    for (const entry of this.entries.values()) disposeTreeMesh(entry.mesh);
    this.renderer.dispose();
  }
}
