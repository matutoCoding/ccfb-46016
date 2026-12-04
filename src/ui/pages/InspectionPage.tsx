import { useMemo, useState } from 'react';
import { useStore, newId } from '../../state/store';
import type { InspectionRecord } from '../../core/types';

const HEALTH_LABEL = ['', '良好', '正常', '一般', '偏差', '衰弱'];

export default function InspectionPage() {
  const roads = useStore((s) => s.roads);
  const trees = useStore((s) => s.trees);
  const species = useStore((s) => s.species);
  const inspections = useStore((s) => s.inspections);
  const saveInspection = useStore((s) => s.saveInspection);
  const deleteInspection = useStore((s) => s.deleteInspection);

  const road = roads[0] ?? null;
  const roadTrees = useMemo(
    () => (road ? trees.filter((t) => t.roadId === road.id) : []),
    [road, trees],
  );
  const [treeId, setTreeId] = useState(roadTrees[0]?.id ?? '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [inspector, setInspector] = useState('园林巡查员');
  const [health, setHealth] = useState(3);
  const [issue, setIssue] = useState('');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);

  const speciesMap = useMemo(() => new Map(species.map((s) => [s.id, s])), [species]);
  const treeRecords = useMemo(
    () => inspections.filter((r) => r.treeId === treeId).sort((a, b) => b.date.localeCompare(a.date)),
    [inspections, treeId],
  );

  const onPhotos = async (files: FileList | null): Promise<void> => {
    if (!files) return;
    const readers = [...files].slice(0, 6).map(
      (f) =>
        new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = (): void => resolve(reader.result as string);
          reader.readAsDataURL(f);
        }),
    );
    const dataUrls = await Promise.all(readers);
    // 压缩到最大宽 720,避免 IndexedDB 膨胀
    const compressed = await Promise.all(dataUrls.map(compress));
    setPhotos((prev) => [...prev, ...compressed].slice(0, 9));
  };

  const submit = (): void => {
    if (!road || !treeId) return;
    const rec: InspectionRecord = {
      id: newId('insp'),
      treeId,
      roadId: road.id,
      date,
      inspector,
      health,
      issue,
      note,
      photos,
      createdAt: Date.now(),
    };
    saveInspection(rec);
    setIssue('');
    setNote('');
    setPhotos([]);
  };

  return (
    <div className="page">
      <div className="page-head">
        <h2>巡查记录</h2>
        <span className="sub">记录按树挂接,照片压缩后以 base64 存入 IndexedDB,可离线查看</span>
      </div>
      <div className="grid-2">
        <div className="card">
          <h3>新增巡查记录</h3>
          <label className="field">
            <span>树木</span>
            <select value={treeId} onChange={(e) => setTreeId(e.target.value)}>
              {roadTrees.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.id} · {speciesMap.get(t.speciesId)?.name} · {t.s}m
                </option>
              ))}
            </select>
          </label>
          <div className="grid-2">
            <label className="field">
              <span>巡查日期</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="field">
              <span>巡查人</span>
              <input value={inspector} onChange={(e) => setInspector(e.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>健康度:{HEALTH_LABEL[health]}</span>
            <input type="range" min={1} max={5} value={health} onChange={(e) => setHealth(+e.target.value)} />
          </label>
          <label className="field">
            <span>发现问题</span>
            <select value={issue} onChange={(e) => setIssue(e.target.value)}>
              <option value="">— 选择 —</option>
              <option>枝条挡路灯</option>
              <option>枝条扫窗户</option>
              <option>遮挡信号灯</option>
              <option>病虫害</option>
              <option>枯枝断枝</option>
              <option>根系拱胀人行道</option>
            </select>
          </label>
          <label className="field">
            <span>备注</span>
            <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <label className="field">
            <span>现场照片(最多 9 张,自动压缩)</span>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => void onPhotos(e.target.files)}
            />
          </label>
          {photos.length > 0 && (
            <div className="photo-grid" style={{ marginBottom: 10 }}>
              {photos.map((p, i) => (
                <div key={i} style={{ position: 'relative' }}>
                  <img className="photo-thumb" src={p} alt={`现场${i + 1}`} />
                  <button
                    className="btn small danger"
                    style={{ position: 'absolute', top: 2, right: 2, padding: '0 5px' }}
                    onClick={() => setPhotos(photos.filter((_, idx) => idx !== i))}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          <button className="btn primary" onClick={submit}>保存记录</button>
        </div>

        <div className="card">
          <h3>{treeId} 的历史记录({treeRecords.length})</h3>
          {treeRecords.length === 0 && <div className="empty">该树暂无巡查记录</div>}
          <div className="scroll-y">
            {treeRecords.map((r) => (
              <div key={r.id} className="card" style={{ marginBottom: 10 }}>
                <div className="toolbar" style={{ marginBottom: 6 }}>
                  <b>{r.date}</b>
                  <span className={`tag ${r.health <= 2 ? 'green' : r.health === 3 ? 'blue' : 'red'}`}>
                    {HEALTH_LABEL[r.health]}
                  </span>
                  {r.issue && <span className="tag orange">{r.issue}</span>}
                  <span className="muted" style={{ fontSize: 12, marginLeft: 'auto' }}>{r.inspector}</span>
                </div>
                {r.note && <div style={{ fontSize: 13, marginBottom: 8 }}>{r.note}</div>}
                {r.photos.length > 0 && (
                  <div className="photo-grid">
                    {r.photos.map((p, i) => (
                      <a key={i} href={p} target="_blank" rel="noreferrer">
                        <img className="photo-thumb" src={p} alt={`记录照片${i + 1}`} />
                      </a>
                    ))}
                  </div>
                )}
                <button className="btn small danger" style={{ marginTop: 8 }} onClick={() => deleteInspection(r.id)}>
                  删除记录
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function compress(dataUrl: string, maxW = 720): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = (): void => {
      const scale = Math.min(1, maxW / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = (): void => resolve(dataUrl);
    img.src = dataUrl;
  });
}
