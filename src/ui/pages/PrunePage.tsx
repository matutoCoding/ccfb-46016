import { useMemo, useState } from 'react';
import SceneView from '../SceneView';
import type { ScenePick } from '../../three/RoadScene';
import { getTreeGeometry, useStore, newId } from '../../state/store';
import { estimateWork } from '../../core/lighting';
import type { PrunePlan, Species } from '../../core/types';

export default function PrunePage() {
  const roads = useStore((s) => s.roads);
  const trees = useStore((s) => s.trees);
  const species = useStore((s) => s.species);
  const plans = useStore((s) => s.plans);
  const savePlan = useStore((s) => s.savePlan);
  const deletePlan = useStore((s) => s.deletePlan);

  const road = roads[0] ?? null;
  const roadTrees = useMemo(
    () => (road ? trees.filter((t) => t.roadId === road.id) : []),
    [road, trees],
  );
  const [selectedTreeId, setSelectedTreeId] = useState<string | null>(roadTrees[0]?.id ?? null);
  const [cuts, setCuts] = useState<Record<string, number[]>>({});
  const [showNextYear, setShowNextYear] = useState(false);
  const [planName, setPlanName] = useState('夏季控冠修剪方案');

  const selectedTree = roadTrees.find((t) => t.id === selectedTreeId) ?? null;

  // 当年视图:把待剪枝条作为预览剪枝(几何里移除)。
  // 翌年视图:树龄 +1,剪枝作为 extraCuts 触发潜伏芽萌蘖。
  const allCutEntries = useMemo(
    () => Object.entries(cuts).filter(([, ids]) => ids.length > 0).map(([treeId, branchIds]) => ({ treeId, branchIds })),
    [cuts],
  );

  const nextYearExtra = useMemo(() => {
    if (!showNextYear || !selectedTree) return undefined;
    const map: Record<number, number> = {};
    for (const bid of cuts[selectedTree.id] ?? []) map[bid] = new Date().getFullYear();
    return map;
  }, [showNextYear, selectedTree, cuts]);

  const branchInfo = useMemo(() => {
    if (!selectedTree) return null;
    const { geo } = getTreeGeometry(
      selectedTree,
      species,
      showNextYear ? selectedTree.age + 1 : undefined,
      nextYearExtra,
    );
    return geo;
  }, [selectedTree, species, showNextYear, nextYearExtra, trees]);

  const totalCuts = Object.values(cuts).reduce((a, b) => a + b.length, 0);

  const handlePick = (pick: ScenePick | null): void => {
    if (!pick) return;
    setSelectedTreeId(pick.treeId);
    setCuts((prev) => {
      const arr = prev[pick.treeId] ?? [];
      const next = arr.includes(pick.branchId)
        ? arr.filter((x) => x !== pick.branchId)
        : [...arr, pick.branchId];
      return { ...prev, [pick.treeId]: next };
    });
  };

  const speciesMap = useMemo(() => new Map<string, Species>(species.map((s) => [s.id, s])), [species]);
  const estimate = useMemo(
    () => estimateWork({ branchCuts: cuts } as PrunePlan, roadTrees, speciesMap),
    [cuts, roadTrees, speciesMap],
  );

  const save = (): void => {
    if (!road || totalCuts === 0) return;
    const plan: PrunePlan = {
      id: newId('plan'),
      roadId: road.id,
      name: planName,
      branchCuts: cuts,
      estimatedMinutes: estimate.totalMinutes,
      estimatedWasteTonnes: estimate.wasteTonnes,
      createdAt: Date.now(),
    };
    savePlan(plan);
  };

  return (
    <div className="page">
      <div className="page-head">
        <h2>修剪方案</h2>
        <span className="sub">在 3D 视图直接点选枝条(红虚线=待剪);切换翌年预览查看潜伏芽萌蘖再生</span>
      </div>
      <div className="layout-split">
        <div>
          <SceneView
            road={road}
            trees={roadTrees}
            onPick={handlePick}
            selectedTreeId={selectedTreeId}
            previewAgeOffset={showNextYear ? 1 : null}
            previewCuts={showNextYear ? [] : allCutEntries}
            generationCuts={showNextYear ? allCutEntries : []}
          />
          <div className="card" style={{ marginTop: 12, marginBottom: 0 }}>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <label className="btn small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={showNextYear}
                  onChange={(e) => setShowNextYear(e.target.checked)}
                />
                翌年再生预览(剪口潜伏芽)
              </label>
              <button className="btn small" onClick={() => setCuts({})}>清空选枝</button>
              <span className="tag blue">已选枝条 {totalCuts} 根 · 涉及 {Object.keys(cuts).filter((k) => cuts[k].length).length} 株</span>
            </div>
          </div>
        </div>

        <div className="side-panel">
          <h3>方案编辑</h3>
          <label className="field">
            <span>方案名称</span>
            <input value={planName} onChange={(e) => setPlanName(e.target.value)} />
          </label>
          <select value={selectedTreeId ?? ''} onChange={(e) => setSelectedTreeId(e.target.value)}>
            {roadTrees.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} · {speciesMap.get(t.speciesId)?.name}
              </option>
            ))}
          </select>

          {selectedTree && branchInfo && (
            <div style={{ marginTop: 10 }}>
              <div className="kv"><span>当前树龄 / 预览树龄</span>
                <b>{selectedTree.age} / {showNextYear ? selectedTree.age + 1 : selectedTree.age} 年</b>
              </div>
              <div className="kv"><span>{showNextYear ? '翌年' : '当前'}枝条数</span><b>{branchInfo.branches.length}</b></div>
              <div className="kv"><span>{showNextYear ? '翌年' : '当前'}树高</span><b>{branchInfo.height.toFixed(2)} m</b></div>
              <div className="kv"><span>本株待剪</span><b>{cuts[selectedTree.id]?.length ?? 0} 根</b></div>
              <button
                className="btn small danger"
                style={{ marginTop: 8, width: '100%' }}
                onClick={() => setCuts((p) => ({ ...p, [selectedTree.id]: [] }))}
              >
                清空本株选枝
              </button>
            </div>
          )}

          <h3 style={{ marginTop: 18 }}>工作量预估</h3>
          <div className="kv"><span>涉及树木</span><b>{estimate.treeCount} 株</b></div>
          <div className="kv"><span>修剪枝条</span><b>{estimate.branchCount} 根</b></div>
          <div className="kv"><span>总工时</span><b>{estimate.totalMinutes} 分钟(约 {(estimate.totalMinutes / 60).toFixed(1)} 工时)</b></div>
          <div className="kv"><span>废枝清运</span><b>{estimate.wasteTonnes} 吨</b></div>
          <button className="btn primary" style={{ width: '100%', marginTop: 10 }} disabled={totalCuts === 0} onClick={save}>
            保存修剪方案
          </button>

          <h3 style={{ marginTop: 18 }}>已存方案({plans.length})</h3>
          <div className="scroll-y" style={{ maxHeight: 200 }}>
            {plans.map((p) => (
              <div key={p.id} className="card" style={{ padding: 10, marginBottom: 8 }}>
                <div style={{ fontWeight: 600 }}>{p.name}</div>
                <div className="muted" style={{ fontSize: 12, margin: '4px 0' }}>
                  {p.estimatedMinutes} 分钟 · {p.estimatedWasteTonnes} 吨
                </div>
                <button className="btn small danger" onClick={() => deletePlan(p.id)}>删除</button>
              </div>
            ))}
            {plans.length === 0 && <div className="empty">暂无方案</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
