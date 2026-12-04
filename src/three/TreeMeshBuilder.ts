// 树木网格构建:同树枝条合并为单个 BufferGeometry(1 draw call),
// 叶团使用 InstancedMesh(1 draw call),40 棵树共约 80 个 draw call。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Branch } from '../core/types';
import type { TreeGeometry } from '../core/lsystem';
import { sampleFoliage, type EffectiveParams } from '../core/lsystem';

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const FOLIAGE_PER_TREE = 160;

export interface TreeMesh {
  group: THREE.Group;
  branchMesh: THREE.Mesh;
  foliage: THREE.InstancedMesh;
  /** 枝条 id -> 包围段,用于点选 */
  pickables: { id: number; a: THREE.Vector3; b: THREE.Vector3; radius: number }[];
  branchCount: number;
  leafCount: number;
}

function barkMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x6b513c,
    roughness: 0.95,
    metalness: 0,
  });
}

function leafMaterial(hex: string, night: boolean): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    roughness: 0.85,
    metalness: 0,
    emissive: new THREE.Color(hex),
    emissiveIntensity: night ? 0.12 : 0,
  });
}

/** 枝条 -> 锥台几何,半径过小的细枝用柱体 */
function branchGeometry(b: Branch): THREE.CylinderGeometry {
  const start = new THREE.Vector3(b.start.x, b.start.y, b.start.z);
  const end = new THREE.Vector3(b.end.x, b.end.y, b.end.z);
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  const rBottom = Math.max(0.006, b.radius);
  const rTop = Math.max(0.004, b.radius * 0.62);
  const radial = b.depth === 0 ? 7 : b.depth === 1 ? 5 : 4;
  const geo = new THREE.CylinderGeometry(rTop, rBottom, len, radial, 1, false);
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  geo.translate(mid.x, mid.y, mid.z);
  const quat = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, dir.normalize());
  geo.applyQuaternion(quat);
  return geo;
}

export function buildTreeMesh(
  params: EffectiveParams,
  geo: TreeGeometry,
  seed: number,
  cutIds: Set<number>,
  night: boolean,
  leafHex = '#3f7a3a',
): TreeMesh {
  const group = new THREE.Group();
  const pickables: TreeMesh['pickables'] = [];

  const kept = geo.branches.filter((b) => !b.cut && !cutIds.has(b.id));
  const geos: THREE.BufferGeometry[] = [];
  for (const b of kept) {
    geos.push(branchGeometry(b));
    pickables.push({
      id: b.id,
      a: new THREE.Vector3(b.start.x, b.start.y, b.start.z),
      b: new THREE.Vector3(b.end.x, b.end.y, b.end.z),
      radius: b.radius,
    });
  }

  const merged =
    geos.length > 0
      ? mergeGeometries(geos, false) ?? new THREE.BufferGeometry()
      : new THREE.BufferGeometry();
  geos.forEach((g) => g.dispose());
  const branchMesh = new THREE.Mesh(merged, barkMaterial());
  branchMesh.matrixAutoUpdate = false;
  branchMesh.updateMatrix();
  group.add(branchMesh);

  // 叶团实例
  const leafGeo = new THREE.IcosahedronGeometry(0.55, 0);
  const foliageMesh = new THREE.InstancedMesh(
    leafGeo,
    leafMaterial(leafHex, night),
    FOLIAGE_PER_TREE,
  );
  const samples = sampleFoliage(params, geo, seed, FOLIAGE_PER_TREE);
  const dummy = new THREE.Object3D();
  let i = 0;
  for (; i < samples.length; i++) {
    const s = samples[i];
    dummy.position.set(s.pos.x, s.pos.y, s.pos.z);
    dummy.scale.setScalar(s.scale);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    foliageMesh.setMatrixAt(i, dummy.matrix);
  }
  foliageMesh.count = samples.length;
  foliageMesh.instanceMatrix.needsUpdate = true;
  foliageMesh.matrixAutoUpdate = false;
  foliageMesh.updateMatrix();
  group.add(foliageMesh);

  return {
    group,
    branchMesh,
    foliage: foliageMesh,
    pickables,
    branchCount: kept.length,
    leafCount: samples.length,
  };
}

export function disposeTreeMesh(mesh: TreeMesh): void {
  mesh.branchMesh.geometry.dispose();
  (mesh.branchMesh.material as THREE.Material).dispose();
  mesh.foliage.geometry.dispose();
  (mesh.foliage.material as THREE.Material).dispose();
  mesh.foliage.dispose();
}

/** 高亮被剪枝条(预览):返回临时线段组 */
export function buildCutPreview(branches: Branch[], cutIds: Set<number>): THREE.LineSegments {
  const positions: number[] = [];
  for (const b of branches) {
    if (!cutIds.has(b.id)) continue;
    positions.push(b.start.x, b.start.y, b.start.z, b.end.x, b.end.y, b.end.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const m = new THREE.LineBasicMaterial({ color: 0xff5533, linewidth: 2 });
  return new THREE.LineSegments(g, m);
}
