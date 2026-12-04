// 生长冲突检测:枝条 vs 路灯/信号灯/窗户
import { segmentSegmentDist } from './lsystem';
import type { Vec3 } from './vec';
import type { Branch, Conflict, RoadElement, TreeInstance } from './types';

/** 把道路要素表达为一条(或几条)线段,世界坐标:道路沿 X 轴,横向为 Z,高为 Y */
export function elementSegments(el: RoadElement): { a: Vec3; b: Vec3 }[] {
  const base: Vec3 = { x: el.s, y: el.y, z: el.offset };
  const top: Vec3 = { x: el.s, y: el.y + el.height, z: el.offset };
  switch (el.type) {
    case 'lamp':
      // 灯杆 + 伸向路面的灯臂
      return [
        { a: base, b: top },
        {
          a: top,
          b: { x: el.s - 1.5, y: el.y + el.height - 0.3, z: el.offset - 3 },
        },
      ];
    case 'signal':
      return [
        { a: base, b: top },
        {
          a: top,
          b: { x: el.s, y: el.y + el.height, z: el.offset - 4 },
        },
      ];
    case 'window': {
      // 窗户是立面矩形,用两条竖边 + 上下边近似
      const w = el.width / 2;
      const y0 = el.y;
      const y1 = el.y + el.height;
      const pts = [
        { x: el.s - w, y: y0, z: el.offset },
        { x: el.s + w, y: y0, z: el.offset },
        { x: el.s - w, y: y1, z: el.offset },
        { x: el.s + w, y: y1, z: el.offset },
      ];
      return [
        { a: pts[0], b: pts[2] },
        { a: pts[1], b: pts[3] },
        { a: pts[0], b: pts[1] },
        { a: pts[2], b: pts[3] },
      ];
    }
    default:
      return [{ a: base, b: top }];
  }
}

export interface TreeWorld {
  tree: TreeInstance;
  branches: Branch[];
}

/** 判定阈值(米):进入该距离即标记冲突 */
const CLEARANCE: Record<string, number> = {
  lamp: 0.5,
  signal: 0.7,
  window: 0.4,
  building: 0.8,
};

export function detectConflicts(trees: TreeWorld[], elements: RoadElement[]): Conflict[] {
  const targets = elements.filter((e) => e.type !== 'tree');
  // 空间粗筛:沿路向分桶(5m),只检测树与 15m 内要素,把 O(树×要素) 降为近线性
  const buckets = new Map<number, RoadElement[]>();
  for (const el of targets) {
    const b = Math.floor(el.s / 5);
    for (let k = b - 3; k <= b + 3; k++) {
      const arr = buckets.get(k);
      if (arr) arr.push(el);
      else buckets.set(k, [el]);
    }
  }

  // 粒度:每棵树 × 每个设施只保留最近一处冲突(对应实际处置单元)
  const nearest = new Map<string, Conflict>();
  for (const tw of trees) {
    const ox = tw.tree.s;
    const nearby = buckets.get(Math.floor(ox / 5)) ?? [];
    if (nearby.length === 0) continue;
    for (const br of tw.branches) {
      if (br.cut) continue;
      const a: Vec3 = { x: br.start.x + ox, y: br.start.y, z: br.start.z + tw.tree.offset };
      const b: Vec3 = { x: br.end.x + ox, y: br.end.y, z: br.end.z + tw.tree.offset };
      // 枝条高度范围外的要素直接跳过(窗户/信号灯都在 4m 以上)
      for (const el of nearby) {
        if (el.y > b.y + 1.5) continue;
        const limit = CLEARANCE[el.type] ?? 0.6;
        let bestD = Infinity;
        for (const seg of elementSegments(el)) {
          const d = segmentSegmentDist(a, b, seg.a, seg.b);
          if (d < limit && d < bestD) bestD = d;
        }
        if (bestD === Infinity) continue;
        const key = `${tw.tree.id}:${el.id}`;
        const prev = nearest.get(key);
        if (!prev || bestD < prev.distance) {
          nearest.set(key, {
            branchId: br.id,
            treeId: tw.tree.id,
            elementId: el.id,
            elementType: el.type,
            distance: bestD,
            point: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 },
          });
        }
      }
    }
  }
  return [...nearest.values()];
}
