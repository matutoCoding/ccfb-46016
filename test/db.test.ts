import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { clearAll, getAll, getByIndex, put, putAll, remove } from '../src/core/db';
import { SPECIES_SEED, buildDemoRoad, buildDemoTrees } from '../src/core/seed';
import type { TreeInstance } from '../src/core/types';

describe('IndexedDB 持久化层', () => {
  it('演示数据完整写入并按索引查询', async () => {
    await clearAll();
    const road = buildDemoRoad();
    const trees = buildDemoTrees(road.id);
    await putAll('species', SPECIES_SEED);
    await putAll('roads', [road]);
    await putAll('trees', trees);

    expect((await getAll('species'))).toHaveLength(3);
    expect((await getAll('roads'))).toHaveLength(1);
    const allTrees = await getAll('trees');
    expect(allTrees).toHaveLength(40);

    const byRoad = await getByIndex('trees', 'roadId', road.id);
    expect(byRoad).toHaveLength(40);

    const first = allTrees[0] as TreeInstance;
    const fetched = (await getByIndex('trees', 'roadId', road.id)) as TreeInstance[];
    expect(fetched.find((t) => t.id === first.id)?.seed).toBe(first.seed);
  });

  it('单条更新与删除', async () => {
    const road = buildDemoRoad();
    const trees = buildDemoTrees(road.id);
    const t0 = trees[0];
    await put('trees', { ...t0, age: 99 });
    const updated = (await getAll('trees')) as TreeInstance[];
    expect(updated.find((t) => t.id === t0.id)?.age).toBe(99);

    await remove('trees', t0.id);
    const after = (await getAll('trees')) as TreeInstance[];
    expect(after.some((t) => t.id === t0.id)).toBe(false);
  });

  it('巡查记录含 base64 照片可存取', async () => {
    const rec = {
      id: 'insp_test_1',
      treeId: 'tree_001',
      roadId: 'road_demo_200m',
      date: '2026-12-05',
      inspector: '测试员',
      health: 2,
      issue: '枝条挡路灯',
      note: '净空不足 0.4m',
      photos: ['data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAASABIAAD/'],
      createdAt: 1,
    };
    await put('inspections', rec);
    const list = await getByIndex('inspections', 'treeId', 'tree_001');
    expect(list).toHaveLength(1);
    expect((list[0] as typeof rec).photos[0].startsWith('data:image')).toBe(true);
  });
});
