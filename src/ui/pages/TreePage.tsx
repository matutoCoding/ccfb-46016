import { useMemo, useState } from 'react';
import SceneView from '../SceneView';
import { getTreeGeometry, useStore } from '../../state/store';
import { hash32 } from '../../core/rng';
import type { TreeInstance } from '../../core/types';

export default function TreePage() {
  const roads = useStore((s) => s.roads);
  const trees = useStore((s) => s.trees);
  const species = useStore((s) => s.species);
  const saveTree = useStore((s) => s.saveTree);
  const deleteTree = useStore((s) => s.deleteTree);
  const [filter, setFilter] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);

  const road = roads[0] ?? null;
  const roadTrees = useMemo(
    () => (road ? trees.filter((t) => t.roadId === road.id) : []),
    [road, trees],
  );
  const [selectedId, setSelectedId] = useState<string | null>(roadTrees[0]?.id ?? null);
  const selected = roadTrees.find((t) => t.id === selectedId) ?? null;

  const geoInfo = useMemo(() => {
    if (!selected) return null;
    const { geo, params } = getTreeGeometry(selected, species);
    return {
      branches: geo.branches.length,
      kept: geo.branches.filter((b) => !b.cut).length,
      height: geo.height,
      crown: geo.crownRadius * 2,
      shape: params.crownShape,
    };
  }, [selected, species, trees]);

  const viewTrees = onlySelected && selected ? [selected] : roadTrees;
  const filtered = roadTrees.filter((t) => {
    const sp = species.find((x) => x.id === t.speciesId);
    return !filter || t.id.includes(filter) || sp?.name.includes(filter);
  });

  const patch = (p: Partial<TreeInstance>): void => {
    if (!selected) return;
    saveTree({ ...selected, ...p });
  };

  return (
    <div className="page">
      <div className="page-head">
        <h2>树木建模</h2>
        <span className="sub">
          每棵树按树龄由 L 系统生成枝干与树冠;种子 + 树种参数 + 树龄唯一决定形态
        </span>
      </div>
      <div className="layout-split">
        <div>
          <SceneView
            road={road}
            trees={viewTrees}
            selectedTreeId={onlySelected ? selectedId : null}
          />
          <div className="toolbar" style={{ marginTop: 10 }}>
            <label className="btn small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                style={{ width: 'auto' }}
                checked={onlySelected}
                onChange={(e) => setOnlySelected(e.target.checked)}
              />
              只看选中树
            </label>
            {selected && (
              <button className="btn small" onClick={() => patch({ seed: hash32(`${selected.id}:${Date.now()}`) })}>
                换一个种子(重新掷形态)
              </button>
            )}
          </div>
        </div>

        <div className="side-panel">
          <h3>树木清单({filtered.length})</h3>
          <input
            placeholder="按编号/树种筛选"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{ marginBottom: 8 }}
          />
          <div className="scroll-y" style={{ maxHeight: 240 }}>
            <table>
              <thead>
                <tr><th>编号</th><th>树种</th><th>树龄</th><th>位置</th></tr>
              </thead>
              <tbody>
                {filtered.map((t) => {
                  const sp = species.find((x) => x.id === t.speciesId);
                  return (
                    <tr
                      key={t.id}
                      className={t.id === selectedId ? 'selected' : 'selectable'}
                      onClick={() => setSelectedId(t.id)}
                    >
                      <td>{t.id}</td>
                      <td>{sp?.name ?? '?'}</td>
                      <td>{t.age}年</td>
                      <td>{t.s}m/{t.offset > 0 ? '北' : '南'}侧</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selected && (
            <>
              <h3 style={{ marginTop: 16 }}>单株调整 — {selected.id}</h3>
              <div className="kv"><span>确定性种子</span><b>{selected.seed}</b></div>
              <label className="field" style={{ marginTop: 10 }}>
                <span>树龄:{selected.age} 年</span>
                <input
                  type="range"
                  min={1}
                  max={40}
                  value={selected.age}
                  onChange={(e) => patch({ age: +e.target.value })}
                />
              </label>
              <label className="field">
                <span>分枝角覆盖(°),空=跟随树种</span>
                <input
                  type="number"
                  value={selected.overrides.branchAngle ?? ''}
                  placeholder="跟随树种"
                  onChange={(e) =>
                    patch({
                      overrides: { ...selected.overrides, branchAngle: e.target.value === '' ? undefined : +e.target.value },
                    })
                  }
                />
              </label>
              <label className="field">
                <span>年生长量覆盖(m/年)</span>
                <input
                  type="number"
                  step={0.05}
                  value={selected.overrides.annualHeightGrowth ?? ''}
                  placeholder="跟随树种"
                  onChange={(e) =>
                    patch({
                      overrides: {
                        ...selected.overrides,
                        annualHeightGrowth: e.target.value === '' ? undefined : +e.target.value,
                      },
                    })
                  }
                />
              </label>
              <label className="field">
                <span>冠形覆盖</span>
                <select
                  value={selected.overrides.crownShape ?? ''}
                  onChange={(e) =>
                    patch({
                      overrides: {
                        ...selected.overrides,
                        crownShape: (e.target.value || undefined) as TreeInstance['overrides']['crownShape'],
                      },
                    })
                  }
                >
                  <option value="">跟随树种</option>
                  <option value="oval">卵形</option>
                  <option value="round">圆头形</option>
                  <option value="columnar">柱形</option>
                  <option value="vase">杯状形</option>
                </select>
              </label>

              {geoInfo && (
                <div style={{ background: '#f6f9fc', borderRadius: 8, padding: 10, marginTop: 8 }}>
                  <div className="kv"><span>生成枝条数</span><b>{geoInfo.branches}(现存 {geoInfo.kept})</b></div>
                  <div className="kv"><span>树高</span><b>{geoInfo.height.toFixed(2)} m</b></div>
                  <div className="kv"><span>冠幅</span><b>{geoInfo.crown.toFixed(2)} m</b></div>
                  <div className="kv"><span>冠形</span><b>{geoInfo.shape}</b></div>
                </div>
              )}
              <button className="btn danger small" style={{ marginTop: 10, width: '100%' }} onClick={() => {
                deleteTree(selected.id);
                setSelectedId(null);
              }}>
                删除该树
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
