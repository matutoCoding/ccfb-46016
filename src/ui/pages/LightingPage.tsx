import { useMemo, useState } from 'react';
import SceneView from '../SceneView';
import { getTreeGeometry, useStore } from '../../state/store';
import { groundSamplesForLamp, lampOcclusion, type LampOcclusionResult } from '../../core/lighting';

export default function LightingPage() {
  const roads = useStore((s) => s.roads);
  const trees = useStore((s) => s.trees);
  const species = useStore((s) => s.species);
  const nightMode = useStore((s) => s.nightMode);
  const toggleNight = useStore((s) => s.toggleNight);
  const [ageOffset, setAgeOffset] = useState(0);
  const [trimmed, setTrimmed] = useState(false);

  const road = roads[0] ?? null;
  const roadTrees = useMemo(
    () => (road ? trees.filter((t) => t.roadId === road.id) : []),
    [road, trees],
  );

  const treeGeos = useMemo(
    () =>
      roadTrees.map((tree) => {
        // 修剪态:把已落库的 cuts 作用到几何(自然由 getTreeGeometry 处理)
        const { params, geo } = getTreeGeometry(tree, species, tree.age + ageOffset);
        return { tree, geo, params };
      }),
    [roadTrees, species, ageOffset, trees],
  );

  const lamps = useMemo(() => road?.elements.filter((e) => e.type === 'lamp') ?? [], [road]);

  const results: LampOcclusionResult[] = useMemo(() => {
    if (!road) return [];
    return lamps.map((lamp) => {
      const samples = groundSamplesForLamp(lamp.s, lamp.offset);
      const geos = trimmed
        ? treeGeos.map((g) => ({
            ...g,
            // 修剪模拟:冠半径按 0.7 折减,代表控冠修剪后的冠层
            geo: { ...g.geo, crownRadius: g.geo.crownRadius * 0.7 },
          }))
        : treeGeos;
      return lampOcclusion(
        { s: lamp.s, offset: lamp.offset, height: lamp.height },
        samples,
        geos,
      );
    });
  }, [lamps, treeGeos, trimmed, road]);

  const avgOcclusion = results.length
    ? results.reduce((a, r) => a + r.occlusion, 0) / results.length
    : 0;
  const avgLux = results.length ? results.reduce((a, r) => a + r.actualLux, 0) / results.length : 0;

  return (
    <div className="page">
      <div className="page-head">
        <h2>路灯照度与冠层遮挡</h2>
        <span className="sub">点光源模型 + 冠层椭球射线求交;遮挡率 = 1 − 实际照度/无遮挡照度</span>
      </div>
      <div className="toolbar">
        <button className="btn primary" onClick={toggleNight}>
          {nightMode ? '☀ 切回白天' : '🌙 进入夜间预览'}
        </button>
        <label className="btn" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          生长 +{ageOffset} 年
          <input
            type="range"
            min={0}
            max={15}
            value={ageOffset}
            style={{ width: 140 }}
            onChange={(e) => setAgeOffset(+e.target.value)}
          />
        </label>
        <label className="btn" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={trimmed} onChange={(e) => setTrimmed(e.target.checked)} />
          控冠修剪后对比(冠幅 −30%)
        </label>
      </div>

      <div className="grid-3" style={{ marginBottom: 14 }}>
        <div className="stat">
          <div className="num">{(avgOcclusion * 100).toFixed(1)}%</div>
          <div className="lbl">平均冠层遮挡率{trimmed ? '(修剪态)' : ''}</div>
        </div>
        <div className="stat">
          <div className="num">{avgLux.toFixed(1)}</div>
          <div className="lbl">平均路面照度(lux)</div>
        </div>
        <div className="stat">
          <div className="num">{results.filter((r) => r.occlusion > 0.4).length}/{lamps.length}</div>
          <div className="lbl">遮挡超 40% 的路灯数</div>
        </div>
      </div>

      <div className="layout-split narrow">
        <SceneView road={road} trees={roadTrees} previewAgeOffset={ageOffset} />
        <div className="side-panel">
          <h3>逐灯计算结果</h3>
          <table>
            <thead>
              <tr><th>路灯</th><th>无遮挡 lux</th><th>实际 lux</th><th>遮挡率</th></tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.lampId}>
                  <td>{r.lampId}</td>
                  <td>{r.rawLux.toFixed(1)}</td>
                  <td>{r.actualLux.toFixed(1)}</td>
                  <td>
                    <span className={`tag ${r.occlusion > 0.4 ? 'red' : r.occlusion > 0.2 ? 'orange' : 'green'}`}>
                      {(r.occlusion * 100).toFixed(1)}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="muted" style={{ fontSize: 12, marginTop: 12, lineHeight: 1.7 }}>
            判读建议:城市支路夜间路面照度维持值建议 ≥10 lux。
            遮挡率超过 40% 的灯位应纳入修剪工单,优先剪除灯臂与冠层相交的枝条。
          </div>
        </div>
      </div>
    </div>
  );
}
