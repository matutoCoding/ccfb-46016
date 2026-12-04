import { useEffect, useState } from 'react';
import { useStore } from '../state/store';
import { putAll } from '../core/db';
import { buildDemoRoad, buildDemoTrees, SPECIES_SEED } from '../core/seed';
import RoadPage from './pages/RoadPage';
import SpeciesPage from './pages/SpeciesPage';
import TreePage from './pages/TreePage';
import GrowthPage from './pages/GrowthPage';
import PrunePage from './pages/PrunePage';
import LightingPage from './pages/LightingPage';
import InspectionPage from './pages/InspectionPage';
import WorkOrderPage from './pages/WorkOrderPage';

const PAGES = [
  { key: 'road', label: '① 路段', comp: RoadPage },
  { key: 'species', label: '② 树种', comp: SpeciesPage },
  { key: 'tree', label: '③ 树木建模', comp: TreePage },
  { key: 'growth', label: '④ 生长推演', comp: GrowthPage },
  { key: 'prune', label: '⑤ 修剪方案', comp: PrunePage },
  { key: 'lighting', label: '⑥ 照度/夜间', comp: LightingPage },
  { key: 'inspection', label: '⑦ 巡查记录', comp: InspectionPage },
  { key: 'order', label: '⑧ 工单估算', comp: WorkOrderPage },
] as const;

type PageKey = (typeof PAGES)[number]['key'];

export default function App() {
  const hydrate = useStore((s) => s.hydrate);
  const ready = useStore((s) => s.ready);
  const speciesCount = useStore((s) => s.species.length);
  const nightMode = useStore((s) => s.nightMode);
  const toggleNight = useStore((s) => s.toggleNight);
  const [page, setPage] = useState<PageKey>('road');
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const seedDemo = async (): Promise<void> => {
    setSeeding(true);
    const road = buildDemoRoad();
    const trees = buildDemoTrees(road.id);
    await putAll('species', SPECIES_SEED);
    await putAll('roads', [road]);
    await putAll('trees', trees);
    await hydrate();
    setSeeding(false);
  };

  if (!ready) return <div className="empty">正在加载 IndexedDB…</div>;

  const Current = PAGES.find((p) => p.key === page)!.comp;

  return (
    <div className="app">
      <nav className="sidebar">
        <h1>行道树生长与<br />修剪推演系统</h1>
        {PAGES.map((p) => (
          <button
            key={p.key}
            className={`nav-btn ${page === p.key ? 'active' : ''}`}
            onClick={() => setPage(p.key)}
          >
            {p.label}
          </button>
        ))}
        <div className="spacer" />
        <div style={{ padding: '0 16px 10px' }}>
          <button className="btn small" style={{ width: '100%' }} onClick={toggleNight}>
            {nightMode ? '☀ 切回白天' : '🌙 夜间预览'}
          </button>
        </div>
        <div className="seed-note">
          {speciesCount === 0 ? (
            <button className="btn primary small" style={{ width: '100%' }} disabled={seeding} onClick={seedDemo}>
              {seeding ? '播种中…' : '播种演示路段(200m/40树/3树种)'}
            </button>
          ) : (
            <>
              确定性保证:同树种参数 + 同树龄 + 同种子,生成结果逐枝一致。
              <br />
              <button className="btn small" style={{ marginTop: 8, width: '100%' }} disabled={seeding} onClick={seedDemo}>
                重置为演示数据
              </button>
            </>
          )}
        </div>
      </nav>
      <main className="main">
        <Current />
      </main>
    </div>
  );
}
