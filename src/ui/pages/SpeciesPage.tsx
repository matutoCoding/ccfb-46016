import { useState } from 'react';
import { useStore, newId } from '../../state/store';
import type { CrownShape, Species } from '../../core/types';

const SHAPES: { value: CrownShape; label: string }[] = [
  { value: 'oval', label: '卵形' },
  { value: 'round', label: '圆头形' },
  { value: 'columnar', label: '柱形' },
  { value: 'vase', label: '杯状形' },
];

const blank = (): Species => ({
  id: newId('sp'),
  name: '',
  branchAngle: 45,
  angleJitter: 10,
  annualHeightGrowth: 0.75,
  annualDiameterGrowth: 1.2,
  maxHeight: 16,
  crownShape: 'round',
  crownRatio: 0.62,
  crownWidthFactor: 0.42,
  leafColor: '#3f7a3a',
  pruneWorkMinutes: 20,
  createdAt: Date.now(),
});

export default function SpeciesPage() {
  const species = useStore((s) => s.species);
  const saveSpecies = useStore((s) => s.saveSpecies);
  const deleteSpecies = useStore((s) => s.deleteSpecies);
  const [editing, setEditing] = useState<Species | null>(null);

  const set = <K extends keyof Species>(k: K, val: Species[K]): void =>
    setEditing((prev) => (prev ? { ...prev, [k]: val } : prev));

  return (
    <div className="page">
      <div className="page-head">
        <h2>树种参数库</h2>
        <span className="sub">分枝角、年生长量、冠形 —— 全部参与 L 系统确定性生成</span>
      </div>
      <div className="grid-2">
        <div className="card">
          <div className="toolbar">
            <button className="btn primary" onClick={() => setEditing(blank())}>
              + 新增树种
            </button>
          </div>
          <table>
            <thead>
              <tr>
                <th>名称</th><th>分枝角</th><th>年高生长</th><th>冠形</th><th>最大高</th><th></th>
              </tr>
            </thead>
            <tbody>
              {species.map((sp) => (
                <tr
                  key={sp.id}
                  className={editing?.id === sp.id ? 'selected' : 'selectable'}
                  onClick={() => setEditing(sp)}
                >
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <i style={{ width: 12, height: 12, borderRadius: 3, background: sp.leafColor, display: 'inline-block' }} />
                      {sp.name}
                    </span>
                  </td>
                  <td>{sp.branchAngle}°±{sp.angleJitter}°</td>
                  <td>{sp.annualHeightGrowth} m/年</td>
                  <td>{SHAPES.find((x) => x.value === sp.crownShape)?.label}</td>
                  <td>{sp.maxHeight}m</td>
                  <td>
                    <button
                      className="btn small danger"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteSpecies(sp.id);
                        if (editing?.id === sp.id) setEditing(null);
                      }}
                    >
                      删
                    </button>
                  </td>
                </tr>
              ))}
              {species.length === 0 && (
                <tr><td colSpan={6} className="empty">暂无树种</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="card">
          <h3>{editing ? (species.some((x) => x.id === editing.id) ? `编辑:${editing.name || '未命名'}` : '新增树种') : '选择左侧树种进行编辑'}</h3>
          {editing && (
            <>
              <label className="field">
                <span>树种名称</span>
                <input value={editing.name} onChange={(e) => set('name', e.target.value)} />
              </label>
              <div className="grid-2">
                <label className="field">
                  <span>主分枝角(°)</span>
                  <input type="number" value={editing.branchAngle} onChange={(e) => set('branchAngle', +e.target.value)} />
                </label>
                <label className="field">
                  <span>角度扰动(°)</span>
                  <input type="number" value={editing.angleJitter} onChange={(e) => set('angleJitter', +e.target.value)} />
                </label>
                <label className="field">
                  <span>年高生长量(m)</span>
                  <input type="number" step={0.05} value={editing.annualHeightGrowth} onChange={(e) => set('annualHeightGrowth', +e.target.value)} />
                </label>
                <label className="field">
                  <span>年胸径增粗(cm)</span>
                  <input type="number" step={0.1} value={editing.annualDiameterGrowth} onChange={(e) => set('annualDiameterGrowth', +e.target.value)} />
                </label>
                <label className="field">
                  <span>最大树高(m)</span>
                  <input type="number" value={editing.maxHeight} onChange={(e) => set('maxHeight', +e.target.value)} />
                </label>
                <label className="field">
                  <span>冠形</span>
                  <select value={editing.crownShape} onChange={(e) => set('crownShape', e.target.value as CrownShape)}>
                    {SHAPES.map((x) => (
                      <option key={x.value} value={x.value}>{x.label}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>冠高比(0-1)</span>
                  <input type="number" step={0.01} value={editing.crownRatio} onChange={(e) => set('crownRatio', +e.target.value)} />
                </label>
                <label className="field">
                  <span>冠幅系数</span>
                  <input type="number" step={0.01} value={editing.crownWidthFactor} onChange={(e) => set('crownWidthFactor', +e.target.value)} />
                </label>
                <label className="field">
                  <span>叶色</span>
                  <input type="color" value={editing.leafColor} onChange={(e) => set('leafColor', e.target.value)} />
                </label>
                <label className="field">
                  <span>单株基准工时(分钟)</span>
                  <input type="number" value={editing.pruneWorkMinutes} onChange={(e) => set('pruneWorkMinutes', +e.target.value)} />
                </label>
              </div>
              <button
                className="btn primary"
                disabled={!editing.name.trim()}
                onClick={() => {
                  saveSpecies(editing);
                  setEditing(null);
                }}
              >
                保存树种
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
