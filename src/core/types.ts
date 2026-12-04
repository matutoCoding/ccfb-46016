// 全系统数据模型 —— 同时是 IndexedDB 的持久化结构

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 冠形 */
export type CrownShape = 'oval' | 'round' | 'columnar' | 'vase';

/** 树种参数(页面2 录入) */
export interface Species {
  id: string;
  name: string;
  /** 主分枝角(度),枝条偏离母枝的基准角度 */
  branchAngle: number;
  /** 分枝角随机扰动(度) */
  angleJitter: number;
  /** 年高生长量(m) */
  annualHeightGrowth: number;
  /** 年胸径增粗(cm) */
  annualDiameterGrowth: number;
  /** 最大树高(m) */
  maxHeight: number;
  /** 冠形 */
  crownShape: CrownShape;
  /** 冠高比(树冠长度/树高) */
  crownRatio: number;
  /** 冠幅相对冠长的比例系数 */
  crownWidthFactor: number;
  /** 叶色十六进制 */
  leafColor: string;
  /** 单株修剪基准工时(分钟) */
  pruneWorkMinutes: number;
  createdAt: number;
}

/** 道路环境要素 */
export type ElementType = 'lamp' | 'signal' | 'window' | 'building' | 'tree';

export interface RoadElement {
  id: string;
  type: ElementType;
  /** 沿路向坐标(m),道路起点为 0 */
  s: number;
  /** 横向偏移:道路中心线为 0,人行道为正 */
  offset: number;
  /** 底部标高(m) */
  y: number;
  /** 灯杆/建筑高度(m),window 用高度中心 */
  height: number;
  /** 窗户宽高,building 为立面宽 */
  width: number;
  depth?: number;
  /** 关联树 id(可选) */
  treeId?: string;
  label?: string;
}

/** 路段(页面1) */
export interface RoadSegment {
  id: string;
  name: string;
  /** 长度 m */
  length: number;
  /** 车行道宽 m */
  roadWidth: number;
  /** 人行道宽 m(单侧) */
  sidewalkWidth: number;
  elements: RoadElement[];
  createdAt: number;
}

/** 单根枝条 —— L 系统生成结果的最小单元,带稳定 id */
export interface Branch {
  id: number;
  parentId: number | null;
  /** 递归深度,0 = 主干 */
  depth: number;
  /** 出生年份(树龄) */
  birthYear: number;
  start: Vec3;
  end: Vec3;
  /** 末端半径(米) */
  radius: number;
  /** 是否被修剪(剪掉的枝条保留记录,生长推演用) */
  cut: boolean;
  /** 被剪掉的年份 */
  cutYear?: number;
}

/** 单棵树实例(页面3) */
export interface TreeInstance {
  id: string;
  roadId: string;
  speciesId: string;
  /** 确定性种子:同种子 + 同参数 + 同树龄 => 同一棵树 */
  seed: number;
  /** 沿路坐标 m */
  s: number;
  /** 横向偏移 m */
  offset: number;
  /** 树龄(年) */
  age: number;
  /** 株距 m(工单统计用) */
  spacing: number;
  /** 单独覆盖树种参数(可空,空则跟随树种) */
  overrides: Partial<Pick<Species, 'branchAngle' | 'annualHeightGrowth' | 'crownShape'>>;
  /** 修剪记录:枝条 id -> 剪掉年份 */
  cuts: Record<number, number>;
  /** 模拟年份,推演时递增 */
  simYear: number;
  createdAt: number;
}

/** 碰撞标记(推演输出,不持久化也可重算) */
export interface Conflict {
  branchId: number;
  treeId: string;
  elementId: string;
  elementType: ElementType;
  /** 最近距离 m */
  distance: number;
  point: Vec3;
}

/** 修剪方案 */
export interface PrunePlan {
  id: string;
  roadId: string;
  name: string;
  /** treeId -> 待剪枝条 id 列表 */
  branchCuts: Record<string, number[]>;
  /** 预估总工时(分钟) */
  estimatedMinutes: number;
  /** 预估废枝清运量(吨,按枝条量估算) */
  estimatedWasteTonnes: number;
  createdAt: number;
}

/** 巡查记录(页面7,挂到每棵树,带照片 base64) */
export interface InspectionRecord {
  id: string;
  treeId: string;
  roadId: string;
  date: string;
  inspector: string;
  /** 健康度 1-5 */
  health: number;
  issue: string;
  note: string;
  /** 照片 dataURL */
  photos: string[];
  createdAt: number;
}

/** 工单(页面8 输出) */
export interface WorkOrder {
  id: string;
  planId: string;
  roadId: string;
  title: string;
  treeCount: number;
  branchCount: number;
  totalMinutes: number;
  crew: number;
  wasteTonnes: number;
  detail: { treeId: string; branches: number; minutes: number }[];
  createdAt: number;
}

export type StoreName =
  | 'species'
  | 'roads'
  | 'trees'
  | 'plans'
  | 'inspections'
  | 'orders';
