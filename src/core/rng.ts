// 确定性伪随机数:全部树结构仅依赖种子,禁用 Math.random / Date.now
// mulberry32 —— 32 位种子,跨浏览器、跨 Node 版本结果一致

export function hash32(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  private readonly gen: () => number;

  constructor(seed: number) {
    this.gen = mulberry32(seed);
  }

  /** 原始 [0,1) 随机值 */
  next(): number {
    return this.gen();
  }

  /** 从主种子派生独立子流,salt 命名固定即可保证可复现 */
  static from(seed: number, salt: string | number): Rng {
    return new Rng(hash32(`${seed}:${salt}`));
  }

  float(min = 0, max = 1): number {
    return min + (max - min) * this.next();
  }

  int(min: number, maxExclusive: number): number {
    return min + Math.floor(this.next() * (maxExclusive - min));
  }

  /** Box-Muller 高斯随机 */
  gaussian(mean = 0, std = 1): number {
    const u = Math.max(1e-12, this.next());
    const v = this.next();
    return mean + std * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  pick<T>(arr: readonly T[]): T {
    return arr[this.int(0, arr.length)];
  }
}
