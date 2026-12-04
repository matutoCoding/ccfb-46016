import { describe, expect, it } from 'vitest';
import { generateTree, effectiveParams } from '../src/core/lsystem';
import { SPECIES_SEED, buildDemoRoad, buildDemoTrees } from '../src/core/seed';

describe('40 树渲染性能基线(节点侧,模拟构建负载)', () => {
  it('40 棵树几何生成总耗时低于 500ms,单树枝条数受控', () => {
    const road = buildDemoRoad();
    const trees = buildDemoTrees(road.id);
    const start = performance.now();
    let totalBranches = 0;
    for (const tree of trees) {
      const sp = SPECIES_SEED.find((x) => x.id === tree.speciesId)!;
      const geo = generateTree(effectiveParams(sp, {}), tree.age, tree.seed);
      totalBranches += geo.branches.length;
      // 单树枝条上限:保证合并几何后三角面可控(细枝 4 边截面,约 16 三角面/枝)
      expect(geo.branches.length).toBeLessThan(2000);
    }
    const elapsed = performance.now() - start;
    // CI 机器较慢,阈值放宽;本地通常在 100ms 内
    expect(elapsed).toBeLessThan(500);
    expect(totalBranches).toBeGreaterThan(1000);
    // 全场景枝条总量闸:对应渲染三角面 < 100 万
    expect(totalBranches).toBeLessThan(40000);
  });

  it('推演 10 年后 40 树重新生成仍在预算内', () => {
    const road = buildDemoRoad();
    const trees = buildDemoTrees(road.id);
    const start = performance.now();
    for (const tree of trees) {
      const sp = SPECIES_SEED.find((x) => x.id === tree.speciesId)!;
      generateTree(effectiveParams(sp, {}), tree.age + 10, tree.seed);
    }
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
