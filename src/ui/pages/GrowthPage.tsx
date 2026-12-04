import { useMemo, useState } from 'react';
import SceneView from '../SceneView';
import { getTreeGeometry, useStore } from '../../state/store';
import { detectConflicts } from '../../core/conflict';
import type { Conflict } from '../../core/types';

export default function GrowthPage() {
  const roads = useStore((s) => s.roads);
  const trees = useStore((s) => s.trees);
  const species = useStore((s) => s.species);
  const advanceYears = useStore((s) => s.advanceYears);
  const [offset, setOffset] = useState(0);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [scanned, setScanned] = useState(false);

  const road = roads[0] ?? null;
  const roadTrees = useMemo(
    () => (road ? trees.filter((t) => t.roadId === road.id) : []),
    [road, trees],
  );

  const previewAge = (base: number): number => base + offset;

  const conflictMarkers = useMemo(() => {
    const map = new Map<string, { branchId: number; type: string }[]>();
    for (const c of conflicts) {
      const arr = map.get(c.treeId) ?? [];
      if (!arr.some((x) => x.branchId === c.branchId)) arr.push({ branchId: c.branchId, type: c.elementType });
      map.set(c.treeId, arr);
    }
    return [...map.entries()].map(([treeId, branches]) => ({ treeId, branches }));
  }, [conflicts]);

  const runDetection = (): void => {
    if (!road) return;
    const worlds = roadTrees.map((tree) => {
      const { geo } = getTreeGeometry(tree, species, tree.age + offset);
      return { tree, branches: geo.branches };
    });
    setConflicts(detectConflicts(worlds, road.elements));
    setScanned(true);
  };

  const grouped = useMemo(() => {
    const byEl = new Map<string, Conflict[]>();
    for (const c of conflicts) {
      const arr = byEl.get(c.elementId) ?? [];
      arr.push(c);
      byEl.set(c.elementId, arr);
    }
    return [...byEl.entries()];
  }, [conflicts]);

  const elementName = (id: string): string =>
    road?.elements.find((e) => e.id === id)?.label ?? id;

  return (
    <div className="page">
      <div className="page-head">
        <h2>逐年生长推演</h2>
        <span className="sub">
          预览不修改存档;「落库推进」才会写入树龄。枝条进入路灯/信号灯/窗户净空即标红
        </span>
      </div>
      <div className="layout-split">
        <div>
          <SceneView
            road={road}
            trees={roadTrees}
            previewAgeOffset={offset}
            conflicts={conflictMarkers}
          />
          <div className="card" style={{ marginTop: 12, marginBottom: 0 }}>
            <div className="toolbar" style={{ marginBottom: 4 }}>
              <b>推演年份偏移</b>
              <input
                type="range"
                min={0}
                max={15}
                value={offset}
                style={{ flex: 1 }}
                onChange={(e) => {
                  setOffset(+e.target.value);
                  setScanned(false);
                }}
              />
              <span className="tag blue">+{offset} 年(树龄 {roadTrees[0] ? previewAge(roadTrees[0].age) : '-'} 年)</span>
              <button className="btn" onClick={() => { setOffset(0); setConflicts([]); setScanned(false); }}>
                复位
              </button>
            </div>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <button className="btn primary" onClick={runDetection}>
                检测枝条碰撞
              </button>
              <button
                className="btn"
                onClick={async () => {
                  await advanceYears(offset);
                  setOffset(0);
                  setConflicts([]);
                  setScanned(false);
                }}
                disabled={offset === 0}
              >
                落库推进 +{offset} 年
              </button>
              {scanned && (
                <span className={conflicts.length ? 'tag red' : 'tag green'}>
                  {conflicts.length ? `发现 ${conflicts.length} 处冲突` : '净空充足,无冲突'}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="side-panel">
          <h3>冲突清单</h3>
          {!scanned && <div className="empty">调整年份后点击「检测枝条碰撞」</div>}
          {scanned && conflicts.length === 0 && <div className="empty">✓ 所有枝条与设施保持净空</div>}
          <div className="scroll-y">
            {grouped.map(([elId, list]) => (
              <div key={elId} className="card" style={{ padding: 10, marginBottom: 10 }}>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>
                  <span className={`tag ${list[0].elementType === 'window' ? 'orange' : 'red'}`}>
                    {list[0].elementType === 'window' ? '窗户' : list[0].elementType === 'lamp' ? '路灯' : '信号灯'}
                  </span>{' '}
                  {elementName(elId)}
                </div>
                {list.slice(0, 8).map((c) => (
                  <div key={`${c.treeId}-${c.branchId}`} className="kv">
                    <span>{c.treeId} · 枝 #{c.branchId}</span>
                    <b>{c.distance.toFixed(2)}m</b>
                  </div>
                ))}
                {list.length > 8 && <div className="muted" style={{ fontSize: 12 }}>…其余 {list.length - 8} 处</div>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
