// 全局状态:IndexedDB 持久化 + 内存几何缓存
import { create } from 'zustand';
import { getAll, put, remove, uid } from '../core/db';
import {
  effectiveParams,
  generateTree,
  type EffectiveParams,
  type TreeGeometry,
} from '../core/lsystem';
import type {
  InspectionRecord,
  PrunePlan,
  RoadSegment,
  Species,
  TreeInstance,
  WorkOrder,
} from '../core/types';

interface State {
  ready: boolean;
  species: Species[];
  roads: RoadSegment[];
  trees: TreeInstance[];
  plans: PrunePlan[];
  inspections: InspectionRecord[];
  orders: WorkOrder[];
  selectedTreeId: string | null;
  /** 全局推演年份偏移(相对 simYear) */
  yearOffset: number;
  nightMode: boolean;

  hydrate: () => Promise<void>;
  saveSpecies: (s: Species) => Promise<void>;
  deleteSpecies: (id: string) => Promise<void>;
  saveRoad: (r: RoadSegment) => Promise<void>;
  deleteRoad: (id: string) => Promise<void>;
  saveTree: (t: TreeInstance) => Promise<void>;
  deleteTree: (id: string) => Promise<void>;
  savePlan: (p: PrunePlan) => Promise<void>;
  deletePlan: (id: string) => Promise<void>;
  saveInspection: (r: InspectionRecord) => Promise<void>;
  deleteInspection: (id: string) => Promise<void>;
  saveOrder: (o: WorkOrder) => Promise<void>;
  deleteOrder: (id: string) => Promise<void>;

  selectTree: (id: string | null) => void;
  setYearOffset: (n: number) => void;
  toggleNight: () => void;
  /** 按年推演:全部树龄 ±n,并把修剪方案落到 cuts 上 */
  advanceYears: (delta: number, plan?: PrunePlan) => Promise<void>;
  /** 对单棵树执行/撤销剪枝(预览态,不落库由调用方决定) */
  toggleCutLocal: (treeId: string, branchId: number) => void;
  resetData: () => Promise<void>;
}

// 几何缓存:key = treeId + age + cuts 签名;推演/修剪后自动失效重算
const geoCache = new Map<string, { params: EffectiveParams; geo: TreeGeometry; age: number }>();

export function treeParams(tree: TreeInstance, species: Species[]): EffectiveParams {
  const sp = species.find((x) => x.id === tree.speciesId);
  if (!sp) throw new Error(`树种不存在: ${tree.speciesId}`);
  return effectiveParams(sp, tree.overrides);
}

export function cutsSignature(tree: TreeInstance, extraCuts?: Record<number, number>): string {
  const merged = { ...tree.cuts, ...(extraCuts ?? {}) };
  const keys = Object.keys(merged).sort((a, b) => Number(a) - Number(b));
  return keys.map((k) => `${k}:${merged[Number(k)]}`).join('|');
}

export function getTreeGeometry(
  tree: TreeInstance,
  species: Species[],
  ageOverride?: number,
  extraCuts?: Record<number, number>,
): { params: EffectiveParams; geo: TreeGeometry } {
  const params = treeParams(tree, species);
  const age = ageOverride ?? tree.age;
  const cuts = { ...tree.cuts, ...(extraCuts ?? {}) };
  const key = `${tree.id}:${age}:${tree.seed}:${cutsSignature(tree, extraCuts)}`;
  const hit = geoCache.get(key);
  if (hit) return { params: hit.params, geo: hit.geo };
  const geo = generateTree(params, age, tree.seed, cuts);
  if (geoCache.size > 240) geoCache.delete(geoCache.keys().next().value!);
  geoCache.set(key, { params, geo, age });
  return { params, geo };
}

export function clearGeometryCache(): void {
  geoCache.clear();
}

export const useStore = create<State>((set, get) => ({
  ready: false,
  species: [],
  roads: [],
  trees: [],
  plans: [],
  inspections: [],
  orders: [],
  selectedTreeId: null,
  yearOffset: 0,
  nightMode: false,

  hydrate: async () => {
    const [species, roads, trees, plans, inspections, orders] = await Promise.all([
      getAll('species'),
      getAll('roads'),
      getAll('trees'),
      getAll('plans'),
      getAll('inspections'),
      getAll('orders'),
    ]);
    set({
      species: species as Species[],
      roads: roads as RoadSegment[],
      trees: trees as TreeInstance[],
      plans: plans as PrunePlan[],
      inspections: inspections as InspectionRecord[],
      orders: orders as WorkOrder[],
      ready: true,
    });
  },

  saveSpecies: async (s) => {
    await put('species', s);
    set((st) => ({
      species: st.species.some((x) => x.id === s.id)
        ? st.species.map((x) => (x.id === s.id ? s : x))
        : [...st.species, s],
    }));
    clearGeometryCache();
  },
  deleteSpecies: async (id) => {
    await remove('species', id);
    set((st) => ({ species: st.species.filter((x) => x.id !== id) }));
  },

  saveRoad: async (r) => {
    await put('roads', r);
    set((st) => ({
      roads: st.roads.some((x) => x.id === r.id)
        ? st.roads.map((x) => (x.id === r.id ? r : x))
        : [...st.roads, r],
    }));
  },
  deleteRoad: async (id) => {
    await remove('roads', id);
    set((st) => ({
      roads: st.roads.filter((x) => x.id !== id),
      trees: st.trees.filter((t) => t.roadId !== id),
    }));
  },

  saveTree: async (t) => {
    await put('trees', t);
    set((st) => ({
      trees: st.trees.some((x) => x.id === t.id)
        ? st.trees.map((x) => (x.id === t.id ? t : x))
        : [...st.trees, t],
    }));
  },
  deleteTree: async (id) => {
    await remove('trees', id);
    set((st) => ({
      trees: st.trees.filter((x) => x.id !== id),
      selectedTreeId: st.selectedTreeId === id ? null : st.selectedTreeId,
    }));
  },

  savePlan: async (p) => {
    await put('plans', p);
    set((st) => ({
      plans: st.plans.some((x) => x.id === p.id)
        ? st.plans.map((x) => (x.id === p.id ? p : x))
        : [...st.plans, p],
    }));
  },
  deletePlan: async (id) => {
    await remove('plans', id);
    set((st) => ({ plans: st.plans.filter((x) => x.id !== id) }));
  },

  saveInspection: async (r) => {
    await put('inspections', r);
    set((st) => ({
      inspections: st.inspections.some((x) => x.id === r.id)
        ? st.inspections.map((x) => (x.id === r.id ? r : x))
        : [...st.inspections, r],
    }));
  },
  deleteInspection: async (id) => {
    await remove('inspections', id);
    set((st) => ({ inspections: st.inspections.filter((x) => x.id !== id) }));
  },

  saveOrder: async (o) => {
    await put('orders', o);
    set((st) => ({ orders: [...st.orders, o] }));
  },
  deleteOrder: async (id) => {
    await remove('orders', id);
    set((st) => ({ orders: st.orders.filter((x) => x.id !== id) }));
  },

  selectTree: (id) => set({ selectedTreeId: id }),
  setYearOffset: (n) => set({ yearOffset: Math.max(0, n) }),
  toggleNight: () => set((st) => ({ nightMode: !st.nightMode })),

  advanceYears: async (delta, plan) => {
    const { trees, saveTree, setYearOffset } = get();
    const year = new Date().getFullYear();
    for (const tree of trees) {
      const next: TreeInstance = {
        ...tree,
        age: Math.max(1, tree.age + delta),
        simYear: tree.simYear + delta,
        cuts: { ...tree.cuts },
      };
      if (plan && delta > 0) {
        const ids = plan.branchCuts[tree.id];
        if (ids) for (const bid of ids) next.cuts[bid] = year;
      }
      await saveTree(next);
    }
    setYearOffset(0);
  },

  toggleCutLocal: (treeId, branchId) => {
    set((st) => ({
      trees: st.trees.map((t) => {
        if (t.id !== treeId) return t;
        const cuts = { ...t.cuts };
        if (cuts[branchId] !== undefined) delete cuts[branchId];
        else cuts[branchId] = new Date().getFullYear();
        return { ...t, cuts };
      }),
    }));
  },

  resetData: async () => {
    for (const storeName of ['species', 'roads', 'trees', 'plans', 'inspections', 'orders'] as const) {
      const all = await getAll(storeName);
      for (const item of all) await remove(storeName, (item as { id: string }).id);
    }
    set({
      species: [],
      roads: [],
      trees: [],
      plans: [],
      inspections: [],
      orders: [],
      selectedTreeId: null,
      yearOffset: 0,
    });
    clearGeometryCache();
  },
}));

export const newId = uid;
