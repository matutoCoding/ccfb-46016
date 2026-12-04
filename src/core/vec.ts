// 纯函数三维向量工具,不依赖 three.js,便于在 node 测试中直接运行
export type { Vec3 } from './types';
import type { Vec3 } from './types';

export const v = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const clone = (a: Vec3): Vec3 => ({ x: a.x, y: a.y, z: a.z });
export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const len = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
export const dist = (a: Vec3, b: Vec3): number => len(sub(a, b));
export const norm = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});
export const UP: Vec3 = { x: 0, y: 1, z: 0 };

/** 罗德里格斯公式:绕任意单位轴旋转 */
export function rotateAxisAngle(a: Vec3, axis: Vec3, rad: number): Vec3 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const k = axis;
  const dotAK = dot(a, k);
  const crossKA = cross(k, a);
  return {
    x: a.x * c + crossKA.x * s + k.x * dotAK * (1 - c),
    y: a.y * c + crossKA.y * s + k.y * dotAK * (1 - c),
    z: a.z * c + crossKA.z * s + k.z * dotAK * (1 - c),
  };
}

/** 线段到点的最短距离 */
export function segmentPointDist(p0: Vec3, p1: Vec3, p: Vec3): number {
  const ab = sub(p1, p0);
  const l2 = dot(ab, ab);
  if (l2 < 1e-9) return dist(p0, p);
  const t = Math.min(1, Math.max(0, dot(sub(p, p0), ab) / l2));
  return dist(p, add(p0, scale(ab, t)));
}
