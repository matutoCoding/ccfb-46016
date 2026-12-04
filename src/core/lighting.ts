// 路灯照度与冠层遮挡估算 + 修剪工作量/工单估算
import { rayEllipsoid, type EffectiveParams, type TreeGeometry } from './lsystem';
import { norm, sub, v, type Vec3 } from './vec';
import type { PrunePlan, Species, TreeInstance } from './types';

export interface LampOcclusionResult {
  lampId: string;
  /** 无遮挡路面照度(lux,简化模型) */
  rawLux: number;
  /** 实际照度(lux) */
  actualLux: number;
  /** 遮挡率 0-1 */
  occlusion: number;
  /** 被哪几棵树遮挡 */
  blockerTreeIds: string[];
}

/**
 * 简化点光源模型:照度 = 光通量 / (距离^2) * 入射角余弦,
 * 冠层椭球与光线相交即按叶面积密度衰减。
 */
export function lampOcclusion(
  lamp: { s: number; offset: number; height: number },
  groundSamples: Vec3[],
  trees: { tree: TreeInstance; geo: TreeGeometry; params: EffectiveParams }[],
): LampOcclusionResult {
  const lampPos: Vec3 = { x: lamp.s - 1.5, y: lamp.height - 0.3, z: lamp.offset - 3 };
  const LUMEN = 8000; // 典型 LED 路灯
  let rawSum = 0;
  let actualSum = 0;
  const blockers = new Set<string>();

  for (const g of groundSamples) {
    const dVec = sub(g, lampPos);
    const dist = Math.hypot(dVec.x, dVec.y, dVec.z);
    const dir = norm(dVec);
    const cos = Math.max(0, -dir.y);
    const raw = (LUMEN * cos) / (dist * dist);
    let factor = 1;
    for (const { tree, geo, params } of trees) {
      const center: Vec3 = {
        x: geo.crownCenter.x + tree.s,
        y: geo.crownCenter.y,
        z: geo.crownCenter.z + tree.offset,
      };
      const ry = geo.height * params.crownRatio * 0.5;
      if (rayEllipsoid(lampPos, dir, center, geo.crownRadius, ry)) {
        // 单次穿越冠层衰减 55%,多棵叠加
        factor *= 0.45;
        blockers.add(tree.id);
      }
    }
    rawSum += raw;
    actualSum += raw * factor;
  }

  const rawLux = rawSum / groundSamples.length;
  const actualLux = actualSum / groundSamples.length;
  return {
    lampId: `lamp@${lamp.s.toFixed(0)}`,
    rawLux,
    actualLux,
    occlusion: rawLux > 0 ? 1 - actualLux / rawLux : 0,
    blockerTreeIds: [...blockers],
  };
}

/** 路面采样点:灯下沿车行方向 20m 范围 */
export function groundSamplesForLamp(s: number, offset: number): Vec3[] {
  const pts: Vec3[] = [];
  for (let dx = -10; dx <= 10; dx += 2) {
    for (const dz of [0, -3.5]) pts.push(v(s + dx, 0, offset + dz));
  }
  return pts;
}

export interface WorkEstimate {
  treeCount: number;
  branchCount: number;
  totalMinutes: number;
  wasteTonnes: number;
  perTree: { treeId: string; branches: number; minutes: number }[];
}

/** 一条路的修剪工作量:基础工时 + 每枝条作业时间 + 高空车系数 */
export function estimateWork(
  plan: Pick<PrunePlan, 'branchCuts'>,
  trees: TreeInstance[],
  speciesById: Map<string, Species>,
): WorkEstimate {
  const perTree: WorkEstimate['perTree'] = [];
  let branchCount = 0;
  let total = 0;
  for (const tree of trees) {
    const n = plan.branchCuts[tree.id]?.length ?? 0;
    if (n === 0) continue;
    const sp = speciesById.get(tree.speciesId);
    const base = sp?.pruneWorkMinutes ?? 20;
    // 高空作业:树高超过 6m 加 30% 系数
    const heightFactor = (sp?.maxHeight ?? 8) > 8 ? 1.3 : 1;
    const minutes = Math.round((base + n * 2.5) * heightFactor);
    branchCount += n;
    total += minutes;
    perTree.push({ treeId: tree.id, branches: n, minutes });
  }
  // 废枝:每枝条均 8kg 鲜重
  const wasteTonnes = +(branchCount * 0.008).toFixed(2);
  return {
    treeCount: perTree.length,
    branchCount,
    totalMinutes: total,
    wasteTonnes,
    perTree,
  };
}
