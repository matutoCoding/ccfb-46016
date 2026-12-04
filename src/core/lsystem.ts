// L 系统树木生成(确定性)
// 不变量:同 (species 有效参数, age, seed, cuts) 入参,逐次生成的 Branch[] 完全一致
// 随机量全部来自 Rng(seed),不调用 Math.random / Date.now
import { Rng } from './rng';
import {
  UP,
  add,
  cross,
  norm,
  rotateAxisAngle,
  scale,
  sub,
  v,
  type Vec3,
} from './vec';
import type { Branch, CrownShape, Species } from './types';

export interface EffectiveParams {
  branchAngle: number;
  angleJitter: number;
  annualHeightGrowth: number;
  annualDiameterGrowth: number;
  maxHeight: number;
  crownShape: CrownShape;
  crownRatio: number;
  crownWidthFactor: number;
}

const MAX_DEPTH = 5;
/** 一根侧枝最多活跃的年数 */
const BRANCH_LIFE = 6;
/** 单株枝条硬上限,保护 40 树场景的实时帧率预算 */
const BRANCH_BUDGET = 2000;
const DEG = Math.PI / 180;

export function effectiveParams(
  sp: Species,
  overrides: Partial<Pick<Species, 'branchAngle' | 'annualHeightGrowth' | 'crownShape'>>,
): EffectiveParams {
  return {
    branchAngle: overrides.branchAngle ?? sp.branchAngle,
    angleJitter: sp.angleJitter,
    annualHeightGrowth: overrides.annualHeightGrowth ?? sp.annualHeightGrowth,
    annualDiameterGrowth: sp.annualDiameterGrowth,
    maxHeight: sp.maxHeight,
    crownShape: overrides.crownShape ?? sp.crownShape,
    crownRatio: sp.crownRatio,
    crownWidthFactor: sp.crownWidthFactor,
  };
}

/** 渐近生长曲线:树龄 -> 树高,苗龄 1 年时约等于年生长量 */
export function heightAtAge(p: EffectiveParams, age: number): number {
  const k = -Math.log(Math.max(0.05, 1 - p.annualHeightGrowth / p.maxHeight));
  return p.maxHeight * (1 - Math.exp(-age * k));
}

/** 当前树龄的目标冠幅半径(米) */
export function crownRadiusAtAge(p: EffectiveParams, age: number): number {
  const h = heightAtAge(p, age);
  return h * p.crownRatio * p.crownWidthFactor;
}

/**
 * 冠形包络:归一化高度 t(0=地面,1=树顶) -> 该高度允许的冠半径系数
 */
export function envelopeFactor(shape: CrownShape, t: number): number {
  const x = Math.min(1, Math.max(0, t));
  switch (shape) {
    case 'round':
      return Math.pow(Math.sin(Math.PI * x), 0.8);
    case 'oval':
      return Math.pow(Math.sin(Math.PI * x), 0.55);
    case 'columnar': {
      const low = smoothstep(0.22, 0.34, x);
      const high = 1 - smoothstep(0.82, 0.97, x);
      return low * high;
    }
    case 'vase':
      return Math.pow(Math.sin(Math.PI * x), 1.15) * (0.55 + 0.9 * x);
  }
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

interface Tip {
  pos: Vec3;
  dir: Vec3;
  depth: number;
  parentId: number | null;
  radius: number;
  birthYear: number;
}

export interface TreeGeometry {
  branches: Branch[];
  height: number;
  crownRadius: number;
  crownCenter: Vec3;
}

/**
 * 主生成入口。
 * @param cuts 枝条 id -> 修剪年份(模拟"今年剪、明年长")
 */
export function generateTree(
  p: EffectiveParams,
  age: number,
  seed: number,
  cuts: Record<number, number> = {},
): TreeGeometry {
  const rng = new Rng(seed);
  const branches: Branch[] = [];
  const H = heightAtAge(p, age);
  const R = crownRadiusAtAge(p, age);
  const crownBottom = H * (1 - p.crownRatio);

  let nextId = 0;
  const makeBranch = (
    parentId: number | null,
    depth: number,
    birthYear: number,
    start: Vec3,
    end: Vec3,
    radius: number,
  ): Branch => {
    const id = nextId++;
    const cutYear = cuts[id];
    return {
      id,
      parentId,
      depth,
      birthYear,
      start,
      end,
      radius,
      cut: cutYear !== undefined,
      cutYear,
    };
  };

  // 主干基径:胸径(1.3m 处)随树龄累积,换算成米
  const trunkBaseRadius = (p.annualDiameterGrowth * age) / 200; // cm 直径 -> m 半径
  const tips: Tip[] = [
    { pos: v(0, 0, 0), dir: { ...UP }, depth: 0, parentId: null, radius: trunkBaseRadius, birthYear: 0 },
  ];

  const perpBasis = (dir: Vec3): { b1: Vec3; b2: Vec3 } => {
    const ref = Math.abs(dir.y) > 0.9 ? v(1, 0, 0) : v(0, 0, 1);
    const b1 = norm(cross(dir, ref));
    const b2 = norm(cross(dir, b1));
    return { b1, b2 };
  };

  for (let year = 1; year <= age; year++) {
    const snapshot = [...tips];
    tips.length = 0;

    for (const tip of snapshot) {
      // 剪口枝:触发潜伏芽(萌蘖),使用独立子流,不干扰主随机序列
      const lastBranch = tip.parentId !== null ? branches[tip.parentId] : undefined;
      if (lastBranch?.cut) {
        const erng = Rng.from(seed, `epicormic:${lastBranch.id}`);
        const shoots = tip.depth === 0 ? 2 : 2;
        for (let k = 0; k < shoots; k++) {
          const az = erng.float(0, Math.PI * 2);
          const tilt = erng.float(25, 45) * DEG;
          let dir = rotateAxisAngle(UP, v(Math.cos(az), 0, Math.sin(az)), tilt);
          dir = norm(add(scale(dir, 0.7), scale(UP, 0.3)));
          tips.push({
            pos: tip.pos,
            dir,
            depth: Math.min(tip.depth + 1, MAX_DEPTH),
            parentId: tip.parentId,
            radius: tip.radius * 0.55,
            birthYear: year,
          });
        }
        continue;
      }

      const ageFactor = Math.max(0.08, 1 - tip.pos.y / Math.max(0.1, H));
      const depthFactor = tip.depth === 0 ? 1 : Math.pow(0.72, tip.depth);
      const length = p.annualHeightGrowth * depthFactor * (0.75 + 0.5 * ageFactor);

      // 冠包络约束:侧枝穿出包络后停止延长
      let dir = tip.dir;
      const end = add(tip.pos, scale(dir, length));
      const br = makeBranch(tip.parentId, tip.depth, year, tip.pos, end, tip.radius);
      branches.push(br);

      const tipAge = year - tip.birthYear;
      const insideCrown =
        tip.depth === 0 ||
        end.y <= crownBottom ||
        envelopeAllowed(p, end, H, R) >= 0.15;

      if (!insideCrown || tipAge > BRANCH_LIFE || tip.depth >= MAX_DEPTH) {
        // 顶端终止
        if (tip.depth === 0 && end.y < H * 0.97) {
          tips.push({ ...tip, pos: end, parentId: br.id });
        }
        continue;
      }

      // 顶端继续延伸(向光性:轻微向上修正 + 抖动)
      if (tip.depth > 0) {
        const jitter = rng.float(-p.angleJitter, p.angleJitter) * DEG * 0.5;
        const { b1 } = perpBasis(dir);
        dir = norm(add(rotateAxisAngle(dir, b1, jitter), scale(UP, 0.06)));
      }
      tips.push({
        ...tip,
        pos: end,
        dir,
        parentId: br.id,
        radius: tip.radius * (tip.depth === 0 ? 0.82 : 0.7),
      });

      // 分枝:主干到冠层下限以上才分枝;侧枝按概率分枝
      const canBranch =
        branches.length < BRANCH_BUDGET &&
        end.y >= crownBottom * 0.9 &&
        tip.depth < MAX_DEPTH &&
        (tip.depth === 0 ? year >= 2 : rng.next() < 0.45);
      if (!canBranch) continue;

      const childCount = tip.depth === 0 ? 2 : rng.next() < 0.25 ? 2 : 1;
      const { b1, b2 } = perpBasis(dir);
      for (let c = 0; c < childCount; c++) {
        const baseAngle = (p.branchAngle + rng.float(-p.angleJitter, p.angleJitter)) * DEG;
        const azimuth =
          tip.depth === 0
            ? (Math.PI * 2 * (c + rng.float(0.15, 0.85))) / childCount
            : rng.float(0, Math.PI * 2);
        const horiz = norm(add(scale(b1, Math.cos(azimuth)), scale(b2, Math.sin(azimuth))));
        const childDir = norm(
          add(scale(dir, Math.cos(baseAngle)), scale(horiz, Math.sin(baseAngle))),
        );
        tips.push({
          pos: end,
          dir: childDir,
          depth: tip.depth + 1,
          parentId: br.id,
          radius: tip.radius * 0.55,
          birthYear: year,
        });
      }
    }
  }

  return {
    branches,
    height: H,
    crownRadius: R,
    crownCenter: v(0, crownBottom + (H - crownBottom) * 0.55, 0),
  };
}

/** 点在冠包络内的允许度:>=1 完全在内,<=0 穿出 */
function envelopeAllowed(p: EffectiveParams, point: Vec3, H: number, R: number): number {
  const t = point.y / Math.max(0.1, H);
  const allowed = R * envelopeFactor(p.crownShape, t);
  const horiz = Math.hypot(point.x, point.z);
  return allowed < 1e-6 ? 0 : 1 - horiz / allowed;
}

/** 叶团采样点:在末端枝附近、冠包络内确定性撒点,供 InstancedMesh 使用 */
export function sampleFoliage(
  p: EffectiveParams,
  geo: TreeGeometry,
  seed: number,
  targetCount: number,
): { pos: Vec3; scale: number }[] {
  const rng = Rng.from(seed, 'foliage');
  const terminals = geo.branches.filter((b) => !b.cut && b.depth >= 2);
  if (terminals.length === 0) return [];
  const out: { pos: Vec3; scale: number }[] = [];
  const per = Math.max(1, Math.round(targetCount / terminals.length));
  for (const b of terminals) {
    for (let i = 0; i < per; i++) {
      const t = rng.float(0.2, 1);
      const base = {
        x: b.start.x + (b.end.x - b.start.x) * t,
        y: b.start.y + (b.end.y - b.start.y) * t,
        z: b.start.z + (b.end.z - b.start.z) * t,
      };
      const spread = geo.crownRadius * 0.12 * rng.float(0.5, 1.4);
      const pos = add(base, v(rng.gaussian(0, spread), rng.gaussian(0, spread * 0.7), rng.gaussian(0, spread)));
      if (envelopeAllowed(p, pos, geo.height, geo.crownRadius) > -0.1) {
        out.push({ pos, scale: rng.float(0.7, 1.25) });
      }
    }
  }
  return out.slice(0, targetCount);
}

/** 射线与椭球求交(冠层简化为椭球),返回是否相交及进入距离 */
export function rayEllipsoid(
  origin: Vec3,
  dir: Vec3,
  center: Vec3,
  radius: number,
  heightRadius: number,
): boolean {
  const ox = (origin.x - center.x) / radius;
  const oy = (origin.y - center.y) / heightRadius;
  const oz = (origin.z - center.z) / radius;
  const dx = dir.x / radius;
  const dy = dir.y / heightRadius;
  const dz = dir.z / radius;
  const a = dx * dx + dy * dy + dz * dz;
  const b = 2 * (ox * dx + oy * dy + oz * dz);
  const c = ox * ox + oy * oy + oz * oz - 1;
  return b * b - 4 * a * c >= 0;
}

/** 线段之间最短距离(碰撞检测用) */
export function segmentSegmentDist(a1: Vec3, a2: Vec3, b1: Vec3, b2: Vec3): number {
  const u = sub(a2, a1);
  const w = sub(b2, b1);
  const u2 = u.x * u.x + u.y * u.y + u.z * u.z;
  const w2 = w.x * w.x + w.y * w.y + w.z * w.z;
  const d1 = sub(a1, b1);
  const a = u2 * w2 - (u.x * w.x + u.y * w.y + u.z * w.z) ** 2;
  if (a < 1e-9) {
    // 平行退化为点-线段
    const l2 = w2 || 1;
    const tt = Math.min(1, Math.max(0, (d1.x * w.x + d1.y * w.y + d1.z * w.z) / l2));
    const bp = add(b1, scale(w, tt));
    return Math.min(
      Math.hypot(a1.x - bp.x, a1.y - bp.y, a1.z - bp.z),
      Math.hypot(a2.x - bp.x, a2.y - bp.y, a2.z - bp.z),
    );
  }
  const b = (u.x * w.x + u.y * w.y + u.z * w.z) * (d1.x * w.x + d1.y * w.y + d1.z * w.z)
    - w2 * (d1.x * u.x + d1.y * u.y + d1.z * u.z);
  const c = u2 * (d1.x * w.x + d1.y * w.y + d1.z * w.z)
    - (u.x * w.x + u.y * w.y + u.z * w.z) * (d1.x * u.x + d1.y * u.y + d1.z * u.z);
  let s = b / a;
  let t = c / a;
  s = Math.min(1, Math.max(0, s));
  t = Math.min(1, Math.max(0, t));
  const pa = add(a1, scale(u, s));
  const pb = add(b1, scale(w, t));
  return Math.hypot(pa.x - pb.x, pa.y - pb.y, pa.z - pb.z);
}
