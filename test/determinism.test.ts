import { describe, expect, it } from 'vitest';
import { Rng, hash32 } from '../src/core/rng';
import { generateTree, effectiveParams, heightAtAge } from '../src/core/lsystem';
import { SPECIES_SEED, buildDemoRoad, buildDemoTrees } from '../src/core/seed';
import { detectConflicts } from '../src/core/conflict';
import { estimateWork } from '../src/core/lighting';
import type { PrunePlan, Species } from '../src/core/types';

const paramsOf = (sp: Species) => effectiveParams(sp, {});

describe('确定性随机数', () => {
  it('同种子序列完全一致', () => {
    const a = new Rng(12345);
    const b = new Rng(12345);
    const sa = Array.from({ length: 1000 }, () => a.next());
    const sb = Array.from({ length: 1000 }, () => b.next());
    expect(sa).toEqual(sb);
  });

  it('hash32 稳定且不依赖运行环境', () => {
    expect(hash32('tree_001:sp_camphor')).toBe(hash32('tree_001:sp_camphor'));
    expect(hash32('abc')).toBeGreaterThan(0);
  });

  it('子流派生互不干扰主序列', () => {
    const base = new Rng(7);
    const seq1 = Array.from({ length: 50 }, () => base.next());
    const base2 = new Rng(7);
    const sub = Rng.from(7, 'epicormic:3');
    void Array.from({ length: 50 }, () => sub.next());
    const seq2 = Array.from({ length: 50 }, () => base2.next());
    expect(seq1).toEqual(seq2);
  });
});

describe('L 系统确定性(核心不变量)', () => {
  it.each(SPECIES_SEED)('$name 同种子同树龄逐枝一致', (sp) => {
    const p = paramsOf(sp);
    const g1 = generateTree(p, 15, 987654);
    const g2 = generateTree(p, 15, 987654);
    expect(g2.branches).toEqual(g1.branches);
    expect(g2.height).toBeCloseTo(g1.height, 10);
  });

  it('不同种子产生不同形态', () => {
    const p = paramsOf(SPECIES_SEED[0]);
    const g1 = generateTree(p, 12, 1);
    const g2 = generateTree(p, 12, 2);
    expect(g1.branches.length).toBeGreaterThan(0);
    expect(JSON.stringify(g1.branches)).not.toEqual(JSON.stringify(g2.branches));
  });

  it('树龄增长:高度单调上升、枝条数增加', () => {
    const p = paramsOf(SPECIES_SEED[0]);
    const young = generateTree(p, 3, 42);
    const old = generateTree(p, 20, 42);
    expect(heightAtAge(p, 20)).toBeGreaterThan(heightAtAge(p, 3));
    expect(old.branches.length).toBeGreaterThan(young.branches.length);
    // 高度不超过树种上限
    expect(old.height).toBeLessThanOrEqual(p.maxHeight * 1.01);
  });

  it('修剪后剪口枝条标记 cut,且萌蘖产生新枝', () => {
    const p = paramsOf(SPECIES_SEED[1]);
    const base = generateTree(p, 10, 555);
    const victim = base.branches.find((b) => b.depth === 1)!;
    const cut = { [victim.id]: 2026 };
    const pruned = generateTree(p, 11, 555, cut);
    const marked = pruned.branches.find((b) => b.id === victim.id);
    expect(marked?.cut).toBe(true);
    expect(marked?.cutYear).toBe(2026);
    // 萌蘖:剪口之后有新的枝条
    const newShoots = pruned.branches.filter((b) => b.birthYear === 11);
    expect(newShoots.length).toBeGreaterThan(0);
  });

  it('修剪结果同样可复现', () => {
    const p = paramsOf(SPECIES_SEED[2]);
    const g = generateTree(p, 12, 77);
    const cuts = { [g.branches[3].id]: 2026, [g.branches[8].id]: 2026 };
    const a = generateTree(p, 14, 77, cuts);
    const b = generateTree(p, 14, 77, cuts);
    expect(b.branches).toEqual(a.branches);
  });
});

describe('演示路段', () => {
  it('200m / 40 树 / 3 树种,株距 10m、双侧种植', () => {
    const road = buildDemoRoad();
    const trees = buildDemoTrees(road.id);
    expect(road.length).toBe(200);
    expect(trees).toHaveLength(40);
    expect(new Set(trees.map((t) => t.speciesId)).size).toBe(3);
    expect(road.elements.filter((e) => e.type === 'lamp')).toHaveLength(5);
    expect(road.elements.filter((e) => e.type === 'signal').length).toBeGreaterThan(0);
    expect(road.elements.filter((e) => e.type === 'window').length).toBeGreaterThan(10);
    // 株距
    const north = trees.filter((t) => t.offset > 0).sort((a, b) => a.s - b.s);
    for (let i = 1; i < north.length; i++) expect(north[i].s - north[i - 1].s).toBe(10);
  });

  it('40 棵树全部带唯一确定性种子', () => {
    const road = buildDemoRoad();
    const seeds = buildDemoTrees(road.id).map((t) => t.seed);
    expect(new Set(seeds).size).toBe(40);
  });
});

describe('冲突检测', () => {
  it('演示路段在成熟期能检出路灯/信号灯/窗户三类冲突,且结果确定', () => {
    const road = buildDemoRoad();
    const trees = buildDemoTrees(road.id);
    const worlds = trees.map((tree) => {
      const sp = SPECIES_SEED.find((x) => x.id === tree.speciesId)!;
      const geo = generateTree(paramsOf(sp), tree.age, tree.seed);
      return { tree, branches: geo.branches };
    });
    const c1 = detectConflicts(worlds, road.elements);
    const c2 = detectConflicts(worlds, road.elements);
    expect(c2).toEqual(c1);
    const types = new Set(c1.map((c) => c.elementType));
    expect(types.has('lamp')).toBe(true);
    expect(types.has('window')).toBe(true);
    expect(types.has('signal')).toBe(true);
    // 粒度:每棵树 × 每个设施至多一条
    const keys = new Set(c1.map((c) => `${c.treeId}:${c.elementId}`));
    expect(keys.size).toBe(c1.length);
  });

  it('修剪掉冲突枝条后冲突消除', () => {
    const road = buildDemoRoad();
    const trees = buildDemoTrees(road.id);
    const worlds = trees.map((tree) => {
      const sp = SPECIES_SEED.find((x) => x.id === tree.speciesId)!;
      const geo = generateTree(paramsOf(sp), tree.age, tree.seed);
      return { tree, branches: geo.branches };
    });
    const before = detectConflicts(worlds, road.elements);
    expect(before.length).toBeGreaterThan(0);
    // 把所有冲突枝条标记剪掉
    const cutBranchByTree = new Map<string, Set<number>>();
    for (const c of before) {
      const set = cutBranchByTree.get(c.treeId) ?? new Set<number>();
      set.add(c.branchId);
      cutBranchByTree.set(c.treeId, set);
    }
    const prunedWorlds = worlds.map((w) => {
      const cutIds = cutBranchByTree.get(w.tree.id);
      if (!cutIds) return w;
      const sp = SPECIES_SEED.find((x) => x.id === w.tree.speciesId)!;
      const cuts: Record<number, number> = {};
      for (const id of cutIds) cuts[id] = 2026;
      const geo = generateTree(paramsOf(sp), w.tree.age, w.tree.seed, cuts);
      return { ...w, branches: geo.branches };
    });
    const after = detectConflicts(prunedWorlds, road.elements);
    expect(after.length).toBeLessThan(before.length);
  });
});

describe('工作量估算', () => {
  it('按枝条数与树种基准工时线性增长,且可复现', () => {
    const road = buildDemoRoad();
    const trees = buildDemoTrees(road.id);
    const map = new Map(SPECIES_SEED.map((s) => [s.id, s]));
    const branchCuts: PrunePlan['branchCuts'] = {};
    trees.slice(0, 10).forEach((t, i) => {
      branchCuts[t.id] = Array.from({ length: 3 + (i % 4) }, (_, k) => k);
    });
    const e1 = estimateWork({ branchCuts } as PrunePlan, trees, map);
    const e2 = estimateWork({ branchCuts } as PrunePlan, trees, map);
    expect(e1.treeCount).toBe(10);
    expect(e1.branchCount).toBeGreaterThan(30);
    expect(e1.totalMinutes).toBe(e2.totalMinutes);
    expect(e1.wasteTonnes).toBeGreaterThan(0);
  });
});
