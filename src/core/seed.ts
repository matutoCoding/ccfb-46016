// 演示数据:200m 路段、3 个树种、40 棵树,以及路灯/信号灯/建筑窗户
import type { RoadElement, RoadSegment, Species, TreeInstance } from './types';
import { hash32 } from './rng';

export const SPECIES_SEED: Species[] = [
  {
    id: 'sp_french_plane',
    name: '悬铃木(法桐)',
    branchAngle: 42,
    angleJitter: 12,
    annualHeightGrowth: 0.85,
    annualDiameterGrowth: 1.6,
    maxHeight: 18,
    crownShape: 'oval',
    crownRatio: 0.62,
    crownWidthFactor: 0.42,
    leafColor: '#4a7c3a',
    pruneWorkMinutes: 25,
    createdAt: 0,
  },
  {
    id: 'sp_camphor',
    name: '香樟',
    branchAngle: 52,
    angleJitter: 14,
    annualHeightGrowth: 0.7,
    annualDiameterGrowth: 1.3,
    maxHeight: 15,
    crownShape: 'round',
    crownRatio: 0.68,
    crownWidthFactor: 0.5,
    leafColor: '#2f6b3f',
    pruneWorkMinutes: 22,
    createdAt: 0,
  },
  {
    id: 'sp_ginkgo',
    name: '银杏',
    branchAngle: 35,
    angleJitter: 8,
    annualHeightGrowth: 0.6,
    annualDiameterGrowth: 1.0,
    maxHeight: 14,
    crownShape: 'columnar',
    crownRatio: 0.55,
    crownWidthFactor: 0.28,
    leafColor: '#7a9a3d',
    pruneWorkMinutes: 18,
    createdAt: 0,
  },
];

const SPECIES_CYCLE = ['sp_french_plane', 'sp_camphor', 'sp_ginkgo'];

export function buildDemoRoad(): RoadSegment {
  const elements: RoadElement[] = [];

  // 路灯:每 40m 一盏,5 盏,与树穴同位(真实街道常见做法,也是投诉高发点)
  for (let i = 0; i < 5; i++) {
    const s = 25 + i * 40;
    elements.push({
      id: `lamp_${i}`,
      type: 'lamp',
      s,
      offset: 7.6,
      y: 0,
      height: 9,
      width: 0.2,
      label: `路灯 L${i + 1}`,
    });
  }

  // 信号灯:路口两处,贴近树行
  for (const s of [45, 125]) {
    elements.push({
      id: `signal_${s}`,
      type: 'signal',
      s,
      offset: 7.5,
      y: 0,
      height: 6.5,
      width: 0.3,
      label: `信号灯@${s}m`,
    });
  }

  // 建筑立面 + 二楼窗户:沿街连续建筑,窗户每 10m 一扇,贴近树冠外缘
  elements.push({
    id: 'building_main',
    type: 'building',
    s: 100,
    offset: 12.5,
    y: 0,
    height: 12,
    width: 200,
    depth: 6,
    label: '沿街建筑',
  });
  // 窗户与树穴逐一对齐:树冠扫二楼窗户是本路段主要投诉类型
  for (let s = 5; s < 200; s += 10) {
    elements.push({
      id: `window_${s}`,
      type: 'window',
      s,
      offset: 9.5,
      y: 4.6, // 二楼窗台高度
      height: 1.6,
      width: 2.2,
      label: `二楼窗户@${s}m`,
    });
  }

  return {
    id: 'road_demo_200m',
    name: '绿荫大道(演示段 K0+000~K0+200)',
    length: 200,
    roadWidth: 14,
    sidewalkWidth: 4,
    elements,
    createdAt: 0,
  };
}

export function buildDemoTrees(roadId: string): TreeInstance[] {
  const trees: TreeInstance[] = [];
  // 双侧种植,每 10m 一株,共 40 株;株距 10m
  let idx = 0;
  for (let side = 0; side < 2; side++) {
    const offset = side === 0 ? 7 : -7;
    for (let s = 5; s <= 195; s += 10) {
      const speciesId = SPECIES_CYCLE[idx % 3];
      const id = `tree_${String(idx + 1).padStart(3, '0')}`;
      trees.push({
        id,
        roadId,
        speciesId,
        seed: hash32(`${id}:${speciesId}`),
        s,
        offset,
        age: 18,
        spacing: 10,
        overrides: {},
        cuts: {},
        simYear: new Date().getFullYear(),
        createdAt: 0,
      });
      idx++;
    }
  }
  return trees;
}
