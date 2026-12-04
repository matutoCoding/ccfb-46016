import { useEffect, useRef, useState } from 'react';
import { RoadScene, type ScenePick } from '../three/RoadScene';
import { useStore } from '../state/store';
import type { RoadSegment, TreeInstance } from '../core/types';

interface Props {
  road: RoadSegment | null;
  trees: TreeInstance[];
  height?: number | string;
  onPick?: (pick: ScenePick | null) => void;
  previewAgeOffset?: number | null;
  previewCuts?: { treeId: string; branchIds: number[] }[];
  generationCuts?: { treeId: string; branchIds: number[] }[];
  conflicts?: { treeId: string; branches: { branchId: number; type: string }[] }[];
  selectedTreeId?: string | null;
  registerScene?: (s: RoadScene) => void;
}

export default function SceneView({
  road,
  trees,
  height = '100%',
  onPick,
  previewAgeOffset = null,
  previewCuts = [],
  generationCuts = [],
  conflicts = [],
  selectedTreeId = null,
  registerScene,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<RoadScene | null>(null);
  const species = useStore((s) => s.species);
  const nightMode = useStore((s) => s.nightMode);
  const [fps, setFps] = useState(0);
  const [drawCalls, setDrawCalls] = useState(0);
  const [tris, setTris] = useState(0);

  useEffect(() => {
    if (!canvasRef.current) return;
    const scene = new RoadScene(canvasRef.current);
    sceneRef.current = scene;
    scene.onFps = (f, calls, triangles) => {
      setFps(f);
      setDrawCalls(calls);
      setTris(triangles);
    };
    scene.onPick = (p) => onPick?.(p);
    registerScene?.(scene);
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.setSpecies(species);
  }, [species]);
  useEffect(() => {
    sceneRef.current?.setRoad(road);
  }, [road]);
  useEffect(() => {
    sceneRef.current?.setTrees(trees);
  }, [trees]);
  useEffect(() => {
    sceneRef.current?.setNight(nightMode);
  }, [nightMode]);
  useEffect(() => {
    sceneRef.current?.setPreviewAge(previewAgeOffset);
  }, [previewAgeOffset]);
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    s.clearPreviewCuts();
    for (const c of previewCuts) s.setPreviewCuts(c.treeId, c.branchIds);
  }, [previewCuts]);
  useEffect(() => {
    sceneRef.current?.setGenerationCuts(generationCuts, new Date().getFullYear());
  }, [generationCuts]);
  useEffect(() => {
    sceneRef.current?.setConflicts(conflicts);
  }, [conflicts]);
  useEffect(() => {
    sceneRef.current?.highlightTree(selectedTreeId);
  }, [selectedTreeId]);

  return (
    <div className="viewport" style={{ height }}>
      <canvas ref={canvasRef} />
      <div className="hud">
        <span className={`chip ${fps >= 30 ? 'ok' : 'warn'}`}>
          FPS {fps.toFixed(0)} {fps >= 30 ? '✓ ≥30' : '✗ <30'}
        </span>
        <span className="chip">Draw {drawCalls}</span>
        <span className="chip">三角面 {(tris / 1000).toFixed(1)}k</span>
        <span className="chip">树 {trees.length}</span>
        {nightMode && <span className="chip">夜间模式</span>}
      </div>
    </div>
  );
}
