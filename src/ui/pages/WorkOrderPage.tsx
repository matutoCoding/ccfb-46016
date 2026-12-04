import { useMemo, useState } from 'react';
import { useStore, newId } from '../../state/store';
import { estimateWork } from '../../core/lighting';
import type { PrunePlan, Species, WorkOrder } from '../../core/types';

export default function WorkOrderPage() {
  const roads = useStore((s) => s.roads);
  const trees = useStore((s) => s.trees);
  const species = useStore((s) => s.species);
  const plans = useStore((s) => s.plans);
  const orders = useStore((s) => s.orders);
  const saveOrder = useStore((s) => s.saveOrder);
  const deleteOrder = useStore((s) => s.deleteOrder);

  const road = roads[0] ?? null;
  const roadTrees = useMemo(
    () => (road ? trees.filter((t) => t.roadId === road.id) : []),
    [road, trees],
  );
  const speciesMap = useMemo(() => new Map<string, Species>(species.map((s) => [s.id, s])), [species]);
  const [planId, setPlanId] = useState(plans[0]?.id ?? '');
  const [crew, setCrew] = useState(4);
  const [toast, setToast] = useState('');

  const plan: PrunePlan | undefined = plans.find((p) => p.id === planId);
  const estimate = useMemo(
    () => (plan ? estimateWork(plan, roadTrees, speciesMap) : null),
    [plan, roadTrees, speciesMap],
  );

  const issueOrder = (): void => {
    if (!plan || !estimate || !road) return;
    const order: WorkOrder = {
      id: newId('wo'),
      planId: plan.id,
      roadId: road.id,
      title: `${road.name} — ${plan.name} 施工工单`,
      treeCount: estimate.treeCount,
      branchCount: estimate.branchCount,
      totalMinutes: estimate.totalMinutes,
      crew,
      wasteTonnes: estimate.wasteTonnes,
      detail: estimate.perTree,
      createdAt: Date.now(),
    };
    saveOrder(order);
    setToast('工单已生成并入库');
    setTimeout(() => setToast(''), 2200);
  };

  const exportCsv = (o: WorkOrder): void => {
    const rows = [
      ['工单编号', o.id],
      ['标题', o.title],
      ['树木数', o.treeCount],
      ['枝条数', o.branchCount],
      ['总工时(分钟)', o.totalMinutes],
      ['作业人数', o.crew],
      ['预计工期(天)', Math.ceil(o.totalMinutes / (o.crew * 420))],
      ['废枝(吨)', o.wasteTonnes],
      [],
      ['树木编号', '修剪枝条数', '工时(分钟)'],
      ...o.detail.map((d) => [d.treeId, String(d.branches), String(d.minutes)]),
    ];
    const csv = '﻿' + rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${o.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page">
      <div className="page-head">
        <h2>修剪工作量与工单</h2>
        <span className="sub">按树种基准工时 + 枝条数 + 高空系数估算,可直接导出 CSV 工单</span>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3>生成工单</h3>
          {plans.length === 0 && <div className="empty">请先在「⑤ 修剪方案」保存方案</div>}
          {plans.length > 0 && (
            <>
              <label className="field">
                <span>选择修剪方案</span>
                <select value={planId} onChange={(e) => setPlanId(e.target.value)}>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>作业班组人数</span>
                <input type="number" min={1} max={20} value={crew} onChange={(e) => setCrew(+e.target.value)} />
              </label>
              {estimate && (
                <div style={{ background: '#f6f9fc', borderRadius: 8, padding: 12 }}>
                  <div className="kv"><span>涉及树木</span><b>{estimate.treeCount} 株 / 共 {roadTrees.length} 株</b></div>
                  <div className="kv"><span>修剪枝条</span><b>{estimate.branchCount} 根</b></div>
                  <div className="kv"><span>总工时</span><b>{estimate.totalMinutes} 分钟 ≈ {(estimate.totalMinutes / 60).toFixed(1)} 工时</b></div>
                  <div className="kv"><span>预计工期</span><b>{Math.ceil(estimate.totalMinutes / (crew * 420))} 天(每人每天 420 分钟有效作业)</b></div>
                  <div className="kv"><span>废枝清运</span><b>{estimate.wasteTonnes} 吨</b></div>
                </div>
              )}
              <button className="btn primary" style={{ marginTop: 12 }} disabled={!plan} onClick={issueOrder}>
                生成施工工单
              </button>
            </>
          )}
        </div>

        <div className="card">
          <h3>工单档案({orders.length})</h3>
          {orders.length === 0 && <div className="empty">暂无工单</div>}
          <div className="scroll-y">
            {orders.map((o) => (
              <div key={o.id} className="card" style={{ marginBottom: 10 }}>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>{o.title}</div>
                <div className="pill-row" style={{ marginBottom: 8 }}>
                  <span className="tag blue">{o.treeCount} 株</span>
                  <span className="tag">{o.branchCount} 根枝</span>
                  <span className="tag">{o.totalMinutes} 分钟</span>
                  <span className="tag">{o.crew} 人</span>
                  <span className="tag orange">{o.wasteTonnes} 吨</span>
                </div>
                <div className="toolbar" style={{ marginBottom: 0 }}>
                  <button className="btn small" onClick={() => exportCsv(o)}>导出 CSV</button>
                  <button className="btn small danger" onClick={() => deleteOrder(o.id)}>删除</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
