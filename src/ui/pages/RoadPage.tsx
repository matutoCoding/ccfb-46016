import { useMemo, useState } from 'react';
import SceneView from '../SceneView';
import { useStore, newId } from '../../state/store';
import type { ElementType, RoadElement } from '../../core/types';

const TYPE_LABEL: Record<ElementType, string> = {
  lamp: '路灯',
  signal: '信号灯',
  window: '窗户',
  building: '建筑立面',
  tree: '树',
};

export default function RoadPage() {
  const roads = useStore((s) => s.roads);
  const trees = useStore((s) => s.trees);
  const saveRoad = useStore((s) => s.saveRoad);
  const road = roads[0] ?? null;

  const [form, setForm] = useState<Omit<RoadElement, 'id'>>({
    type: 'lamp',
    s: 100,
    offset: 9,
    y: 0,
    height: 9,
    width: 0.2,
  });

  const roadTrees = useMemo(
    () => (road ? trees.filter((t) => t.roadId === road.id) : []),
    [trees, road],
  );

  if (!road) {
    return (
      <div className="page">
        <div className="empty">还没有路段数据,请点击左下角「播种演示路段」。</div>
      </div>
    );
  }

  const addElement = (): void => {
    const el: RoadElement = { ...form, id: newId('el'), label: `${TYPE_LABEL[form.type]}@${form.s}m` };
    saveRoad({ ...road, elements: [...road.elements, el] });
  };

  const removeElement = (id: string): void => {
    saveRoad({ ...road, elements: road.elements.filter((e) => e.id !== id) });
  };

  const updateDim = (patch: Partial<typeof road>): void => {
    saveRoad({ ...road, ...patch });
  };

  return (
    <div className="page">
      <div className="page-head">
        <h2>{road.name}</h2>
        <span className="sub">
          长 {road.length}m · 车行道 {road.roadWidth}m · 单侧人行道 {road.sidewalkWidth}m · 树木 {roadTrees.length} 株
        </span>
      </div>
      <div className="layout-split">
        <SceneView road={road} trees={roadTrees} />
        <div className="side-panel">
          <h3>道路参数</h3>
          <label className="field">
            <span>路段长度(m)</span>
            <input
              type="number"
              value={road.length}
              onChange={(e) => updateDim({ length: +e.target.value })}
            />
          </label>
          <label className="field">
            <span>车行道宽(m)</span>
            <input
              type="number"
              value={road.roadWidth}
              onChange={(e) => updateDim({ roadWidth: +e.target.value })}
            />
          </label>
          <label className="field">
            <span>单侧人行道宽(m)</span>
            <input
              type="number"
              value={road.sidewalkWidth}
              onChange={(e) => updateDim({ sidewalkWidth: +e.target.value })}
            />
          </label>

          <h3 style={{ marginTop: 18 }}>添加环境要素</h3>
          <label className="field">
            <span>类型</span>
            <select
              value={form.type}
              onChange={(e) => {
                const type = e.target.value as ElementType;
                setForm({
                  ...form,
                  type,
                  height: type === 'lamp' ? 9 : type === 'signal' ? 6.5 : type === 'window' ? 1.6 : 10,
                  width: type === 'window' ? 2.2 : 0.2,
                  y: type === 'window' ? 4.6 : 0,
                  offset: type === 'window' ? 10.2 : 9,
                });
              }}
            >
              {(['lamp', 'signal', 'window', 'building'] as ElementType[])
                .filter((t) => t !== 'tree')
                .map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABEL[t]}
                  </option>
                ))}
            </select>
          </label>
          <div className="grid-2">
            <label className="field">
              <span>沿路坐标 s(m)</span>
              <input type="number" value={form.s} onChange={(e) => setForm({ ...form, s: +e.target.value })} />
            </label>
            <label className="field">
              <span>横向 offset(m)</span>
              <input type="number" value={form.offset} onChange={(e) => setForm({ ...form, offset: +e.target.value })} />
            </label>
            <label className="field">
              <span>底高 y(m)</span>
              <input type="number" value={form.y} onChange={(e) => setForm({ ...form, y: +e.target.value })} />
            </label>
            <label className="field">
              <span>高度/宽(m)</span>
              <input type="number" value={form.height} onChange={(e) => setForm({ ...form, height: +e.target.value })} />
            </label>
          </div>
          <button className="btn primary" style={{ width: '100%' }} onClick={addElement}>
            添加到路段
          </button>

          <h3 style={{ marginTop: 18 }}>
            要素清单({road.elements.length})
          </h3>
          <div className="scroll-y" style={{ maxHeight: 260 }}>
            <table>
              <thead>
                <tr>
                  <th>类型</th><th>s</th><th>高</th><th></th>
                </tr>
              </thead>
              <tbody>
                {road.elements.map((el) => (
                  <tr key={el.id}>
                    <td>
                      <span className={`tag ${el.type === 'lamp' ? 'blue' : el.type === 'window' ? 'orange' : ''}`}>
                        {TYPE_LABEL[el.type]}
                      </span>
                    </td>
                    <td>{el.s}m</td>
                    <td>{el.height}m</td>
                    <td>
                      <button className="btn small danger" onClick={() => removeElement(el.id)}>
                        删
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
