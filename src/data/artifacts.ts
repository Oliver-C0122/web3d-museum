export type Vec3 = [number, number, number];

export interface ArtifactHotspot {
  id: string;
  label: string;
  shortTag: string;
  /** Position in artifact-local coordinates (meters, origin at bottom-center of model) */
  localPosition: Vec3;
  /** Camera offset relative to hotspot world position when zoomed in */
  cameraOffset: Vec3;
  title: string;
  description: string;
  craftNote: string;
}

export interface PedestalConfig {
  shape: 'cylinder' | 'box';
  position: Vec3; // floor position [x, 0, z]
  width: number;  // diameter for cylinder, width for box
  depth: number;  // diameter for cylinder, depth for box
  height: number; // height of plinth top surface
  yaw: number;    // exhibit facing rotation around Y (radians)
  hasGlassVitrine?: boolean;
}

export interface ArtifactItem {
  id: string;
  order: number;
  code: string;
  name: string;
  englishName: string;
  dynasty: string;
  category: string;
  dimensions: string;
  material: string;
  collection: string;
  modelUrl: string;
  /** Optional mobile-decimated LOD model automatically loaded on low-end / WeChat tier */
  mobileModelUrl?: string;
  /** Priority artifacts load immediately on first frame; secondary stream gracefully */
  priority: 'hero' | 'standard';
  modelHeight: number;
  pedestal: PedestalConfig;
  /** Ideal close-up focus offset relative to exhibit top-center */
  focusCameraOffset: Vec3;
  focusTargetYOffset: number;
  summary: string;
  curatorNotes: string[];
  accentColor: string;
  hotspots: ArtifactHotspot[];
}

export const GALLERY_BOUNDS = {
  width: 12.0,
  depth: 9.0,
  height: 4.6,
  walkMinX: -5.05,
  walkMaxX: 5.05,
  walkMinZ: -3.55,
  walkMaxZ: 3.85,
  eyeHeight: 1.58,
} as const;

export const ENTRANCE_CAMERA: { position: Vec3; target: Vec3 } = {
  position: [0, 1.66, 3.65],
  target: [0, 1.18, -0.35],
};

export const OVERVIEW_CAMERA: { position: Vec3; target: Vec3 } = {
  position: [0.0, 4.05, 4.32],
  target: [0.0, 0.68, -1.15],
};

const BASE = import.meta.env.BASE_URL;

export const ARTIFACTS: ArtifactItem[] = [
  {
    id: 'phoenix-crown',
    order: 1,
    code: 'M-01',
    name: '孝端皇后九龙九凤冠',
    englishName: 'Nine-Dragon & Nine-Phoenix Empress Crown',
    dynasty: '明万历（1573—1620）',
    category: '金银珠宝礼冠',
    dimensions: '高 48.5 cm · 冠口径 23.7 cm',
    material: '金累丝 · 点翠 · 红蓝宝石 · 天然珍珠',
    collection: '中央主展台 · 镇馆核心展品',
    modelUrl: `${BASE}models/phoenix-crown.glb`,
    mobileModelUrl: `${BASE}models/phoenix-crown-mobile.glb`,
    priority: 'hero',
    modelHeight: 0.56,
    pedestal: {
      shape: 'cylinder',
      position: [0, 0, -0.35],
      width: 1.24,
      depth: 1.24,
      height: 0.96,
      yaw: 0,
      hasGlassVitrine: true,
    },
    focusCameraOffset: [0.32, 0.2, 0.94],
    focusTargetYOffset: 0.29,
    summary:
      '明代定陵出土皇后礼冠巅峰之作，全冠以漆竹丝为胎、金丝累丝为骨，缀饰九条金龙、九只点翠金凤及百余颗红蓝宝石与数千颗珍珠，尽显宫廷造办绝艺。',
    curatorNotes: [
      '采用花丝镶嵌（累丝）与点翠工艺结合，翠鸟羽毛随视角流转呈现幽深宝蓝光泽。',
      '冠前九龙口衔珠滴，下排点翠金凤与如意云片层叠呼应，左右饰六扇博鬓。',
      '数字化复原模型保留完整多层装配结构，并采用 GPU 实例化合批以保障移动端流畅度。',
    ],
    accentColor: '#d4a34a',
    hotspots: [
      {
        id: 'crown-dragons',
        label: '顶冠九龙',
        shortTag: '01',
        localPosition: [0.0, 0.48, 0.09],
        cameraOffset: [0.22, 0.09, 0.34],
        title: '顶冠九条累丝金龙',
        description:
          '冠顶正中与两侧盘踞九条昂首行龙，采用六股螺旋累丝鳞甲网胎与双股飘逸长鬣工艺，张口露齿衔红蓝宝石大珠滴，龙尾九叉火焰冲天而生。',
        craftNote: '工艺重点：宫廷镂空累丝鳞甲、双股金丝长鬣、五爪龙爪与九叉火焰尾',
      },
      {
        id: 'crown-phoenixes',
        label: '点翠金凤',
        shortTag: '02',
        localPosition: [-0.03, 0.37, 0.14],
        cameraOffset: [-0.14, 0.05, 0.36],
        title: '点翠金凤与如意云片',
        description:
          '凤身以金丝掐丝勾勒羽格与分叉锯齿长尾羽，内嵌天然翠鸟羽片，凤首饰九芒金边火焰羽冠与珊瑚珠眼，口衔大颗红蓝宝石珠滴，与饱满珍珠花钿交相辉映。',
        craftNote: '工艺重点：分叉羽支点翠凤尾、覆羽金丝格、九芒凤冠与珊瑚点睛',
      },
      {
        id: 'crown-bobin',
        label: '六扇博鬓',
        shortTag: '03',
        localPosition: [0.14, 0.12, -0.13],
        cameraOffset: [0.39, 0.03, 0.09],
        title: '双龙头扣与六扇博鬓',
        description:
          '冠后左右各伸出三扇点翠镂空斜格博鬓，内嵌双股拧丝金框、紫罗兰丝缎与绕珠波浪金丝蕾丝边，缀饰高浮雕金龙、双层累丝红蓝宝石钿、五瓣珍珠梅花簇与多层垂弧珠链。',
        craftNote: '工艺重点：镂空人字斜格点翠、绕珠波浪金丝、浮雕五爪金龙与珍珠璎珞',
      },
      {
        id: 'crown-rear',
        label: '冠后珠网',
        shortTag: '04',
        localPosition: [0.0, 0.27, -0.13],
        cameraOffset: [0.0, 0.03, -0.78],
        title: '冠后独凤、四瓣珠结与双龙头扣',
        description:
          '冠背正中栖第九只点翠金凤，两侧层叠点翠如意云海与宝相莲纹枝；下方以双层珍珠四出宝相花结为核心，舒展卷草涡纹珍珠璎珞网，下承双浮雕金龙头套扣与红蓝宝石朱红后口圈，六扇博鬓自龙口垂落生姿。',
        craftNote: '工艺重点：四瓣珍珠穿网结、卷云涡纹珠链、双浮雕龙头套扣与后口圈珠花',
      },
    ],
  },
  {
    id: 'bronze-ding',
    order: 2,
    code: 'M-02',
    name: '兽面纹青铜方鼎',
    englishName: 'Ritual Bronze Fangding with Taotie Motif',
    dynasty: '商代晚期（约公元前 13—11 世纪）',
    category: '青铜礼器',
    dimensions: '通高 54.0 cm · 口长 42.0 cm',
    material: '铜锡铅合金 · 范铸法 · 孔雀石锈沁',
    collection: '西翼北区 · 礼乐重器单元',
    modelUrl: `${BASE}models/bronze-ding.glb`,
    priority: 'standard',
    modelHeight: 0.54,
    pedestal: {
      shape: 'box',
      position: [-3.85, 0, -1.95],
      width: 0.88,
      depth: 0.88,
      height: 0.92,
      yaw: 0.52,
    },
    focusCameraOffset: [0.42, 0.26, 0.82],
    focusTargetYOffset: 0.26,
    summary:
      '商代王室宗庙祭祀重器，方腹折沿、双立耳、四柱足，器身四角与中线出厚重扉棱，腹部满饰高浮雕兽面纹与细密云雷纹地，威严凝重。',
    curatorNotes: [
      '采用多块陶范合铸成型，器壁转角扉棱既遮盖范线又强化青铜礼器的雕塑张力。',
      '表面历经三千年地下埋藏形成青绿孔雀石锈与黑漆古包浆，金属光泽与哑光铜锈自然交融。',
    ],
    accentColor: '#5fa38b',
    hotspots: [
      {
        id: 'ding-ears',
        label: '双立耳',
        shortTag: '01',
        localPosition: [0.16, 0.48, 0.0],
        cameraOffset: [0.36, 0.14, 0.42],
        title: '折沿厚壁双立耳',
        description:
          '立耳宽厚挺拔，供祭祀仪典中穿入木杠抬举，耳脊与内侧以阴刻纹饰收边，比例沉稳端庄。',
        craftNote: '工艺重点：二次浑铸接耳工艺',
      },
      {
        id: 'ding-taotie',
        label: '兽面扉棱',
        shortTag: '02',
        localPosition: [0.0, 0.30, 0.14],
        cameraOffset: [0.16, 0.1, 0.52],
        title: '高浮雕兽面纹与扉棱',
        description:
          '以中线扉棱为鼻梁，左右对称排布凸目双角兽面，地纹填满回旋云雷纹，代表商代青铜装饰艺术的成熟范式。',
        craftNote: '工艺重点：三层花浮雕法线与铜锈粗糙度分布',
      },
      {
        id: 'ding-legs',
        label: '四柱足',
        shortTag: '03',
        localPosition: [-0.12, 0.14, 0.09],
        cameraOffset: [-0.34, 0.04, 0.46],
        title: '兽首纹圆柱足',
        description:
          '四根圆柱足上粗下收，足上部饰双道凸弦纹与兽面浮雕，既承担器身重量又增添下部节奏感。',
        craftNote: '工艺重点：泥芯空腔减重铸造',
      },
    ],
  },
  {
    id: 'celadon-meiping',
    order: 3,
    code: 'M-03',
    name: '汝窑天青釉弦纹梅瓶',
    englishName: 'Ru Ware Sky-Blue Celadon Meiping Vase',
    dynasty: '北宋（960—1127）',
    category: '御窑瓷器',
    dimensions: '高 50.0 cm · 腹径 28.4 cm',
    material: '香灰胎 · 玛瑙入釉 · 天青开片釉',
    collection: '东翼北区 · 宋韵雅瓷单元',
    modelUrl: `${BASE}models/celadon-meiping.glb`,
    priority: 'standard',
    modelHeight: 0.5,
    pedestal: {
      shape: 'box',
      position: [3.85, 0, -1.95],
      width: 0.88,
      depth: 0.88,
      height: 0.92,
      yaw: -0.52,
    },
    focusCameraOffset: [-0.38, 0.22, 0.78],
    focusTargetYOffset: 0.25,
    summary:
      '北宋极简美学典范。小口短颈、丰肩敛腰，通体施“雨过天青云破处”般温润天青釉，肩腹间饰三道纤细弦纹，釉面布满若隐若现的金丝开片。',
    curatorNotes: [
      '釉料掺入玛瑙末，在侧光下呈现含蓄如玉的柔和漫反射与清漆（Clearcoat）双层光泽。',
      '圈足露香灰胎色，无多余繁饰，仅靠饱满流畅的拉坯轮廓与光影线条取胜。',
    ],
    accentColor: '#7db7c4',
    hotspots: [
      {
        id: 'celadon-mouth',
        label: '小口丰肩',
        shortTag: '01',
        localPosition: [0.0, 0.46, 0.04],
        cameraOffset: [0.24, 0.14, 0.4],
        title: '梯形小口与饱满高肩',
        description:
          '梅瓶以口小仅容梅枝得名，肩部弧线由颈根骤然饱满外展，形成宋瓷最具识别度的挺拔肩线。',
        craftNote: '工艺重点：分段拉坯修胎与清漆层高光过渡',
      },
      {
        id: 'celadon-glaze',
        label: '天青开片',
        shortTag: '02',
        localPosition: [0.09, 0.31, 0.1],
        cameraOffset: [0.34, 0.08, 0.42],
        title: '玛瑙天青釉与弦纹开片',
        description:
          '胎釉膨胀系数差异自然形成细密鱼鳞与金丝开片，釉层在弦纹凸起处略薄显出浅淡胎影。',
        craftNote: '工艺重点：KHR_materials_clearcoat 釉面双层反射',
      },
    ],
  },
  {
    id: 'blue-white-moonflask',
    order: 4,
    code: 'M-04',
    name: '青花缠枝莲纹扁壶',
    englishName: 'Ming Yongle Blue-and-White Porcelain Moonflask',
    dynasty: '明永乐（1403—1424）',
    category: '青花御瓷',
    dimensions: '高 48.0 cm · 腹宽 33.2 cm',
    material: '景德镇甜白釉 · 进口苏麻离青料',
    collection: '西翼南区 · 丝路交融单元',
    modelUrl: `${BASE}models/blue-white-moonflask.glb`,
    priority: 'standard',
    modelHeight: 0.48,
    pedestal: {
      shape: 'box',
      position: [-3.85, 0, 1.55],
      width: 0.88,
      depth: 0.88,
      height: 0.92,
      yaw: 1.08,
    },
    focusCameraOffset: [0.16, 0.16, 0.86],
    focusTargetYOffset: 0.24,
    summary:
      '融合西亚金属扁壶造型与中国青花瓷艺的永乐官窑名品。壶腹扁圆如满月（又称抱月瓶），中心微凸，颈肩饰对称如意双耳，满绘深沉浓艳的苏麻离青缠枝莲纹。',
    curatorNotes: [
      '采用郑和下西洋带回的低锰高铁进口“苏麻离青”钴料，烧成后发色深邃并带自然铁锈斑韵味。',
      '釉面莹润如脂，扁平壶腹便于从正反双面集中展示青花几何锦纹与花卉卷草构图。',
    ],
    accentColor: '#4c79c7',
    hotspots: [
      {
        id: 'flask-handles',
        label: '如意双耳',
        shortTag: '01',
        localPosition: [0.12, 0.37, 0.02],
        cameraOffset: [0.34, 0.12, 0.42],
        title: '对称 S 形如意耳',
        description:
          '自蒜头细颈婉转垂落至高肩，末端以如意云头贴塑收束，兼顾实用系绳与柔美轮廓平衡。',
        craftNote: '工艺重点：手捏贴塑衔接与甜白釉满施',
      },
      {
        id: 'flask-medallion',
        label: '青花团莲',
        shortTag: '02',
        localPosition: [0.0, 0.21, 0.09],
        cameraOffset: [0.12, 0.06, 0.48],
        title: '中心凸脐与缠枝莲纹',
        description:
          '壶腹中央圆脐饰八瓣宝相莲花，外环多层缠枝卷草与波涛纹边饰，笔触苍翠晕散，浓淡相宜。',
        craftNote: '工艺重点：釉下青花发色层次与透明釉玻璃质感',
      },
    ],
  },
  {
    id: 'jade-cong',
    order: 5,
    code: 'M-05',
    name: '神人兽面纹四节玉琮',
    englishName: 'Liangzhu Ceremonial Nephrite Jade Cong',
    dynasty: '新石器时代·良渚文化（约公元前 3300—2300）',
    category: '史前玉礼器',
    dimensions: '高 42.0 cm · 射径 17.6 cm',
    material: '透闪石软玉 · 鸡骨白与黄沁包浆',
    collection: '东翼南区 · 玉魂国魄单元',
    modelUrl: `${BASE}models/jade-cong.glb`,
    priority: 'standard',
    modelHeight: 0.42,
    pedestal: {
      shape: 'box',
      position: [3.85, 0, 1.55],
      width: 0.88,
      depth: 0.88,
      height: 0.92,
      yaw: -1.08,
    },
    focusCameraOffset: [-0.36, 0.24, 0.72],
    focusTargetYOffset: 0.21,
    summary:
      '中国史前礼制“以苍璧礼天，以黄琮礼地”的象征重器。外方内圆、上大下微敛，四面中轴开竖槽，以转角为中线分节浅浮雕神人兽面纹饰。',
    curatorNotes: [
      '中空圆筒以管钻两面对钻打通，上下保留突出的“射口”圆唇，展现五千年前精湛治玉技艺。',
      '玉质温润细腻，表面因土壤矿物质沁蚀形成温雅的鸡骨白与蜜黄沁色过渡。',
    ],
    accentColor: '#c9be97',
    hotspots: [
      {
        id: 'jade-bore',
        label: '外方内圆',
        shortTag: '01',
        localPosition: [0.0, 0.39, 0.05],
        cameraOffset: [0.22, 0.26, 0.36],
        title: '圆唇射口与中空玉璧通道',
        description:
          '外方象征大地四隅，内圆象征苍穹天柱，上下射口微微高出方体，寄托先民通天彻地的宇宙观。',
        craftNote: '工艺重点：竹管解玉砂对钻成型',
      },
      {
        id: 'jade-tiers',
        label: '转角节纹',
        shortTag: '02',
        localPosition: [0.11, 0.21, 0.11],
        cameraOffset: [0.36, 0.08, 0.38],
        title: '四节转角神徽浮雕',
        description:
          '四道竖向直槽将玉琮划分为四个转角单元，每节以微凸横棱与细阴线勾勒神人羽冠与兽面双目。',
        craftNote: '工艺重点：燧石微雕阴刻与蜡质玉光打磨',
      },
    ],
  },
  {
    id: 'gilt-censer',
    order: 6,
    code: 'M-06',
    name: '鎏金莲瓣纹熏炉',
    englishName: 'Tang Dynasty Gilt-Bronze Lotus Petal Censer',
    dynasty: '盛唐（618—907）',
    category: '金银香具',
    dimensions: '通高 52.0 cm · 炉径 31.0 cm',
    material: '青铜鎏金 · 錾刻鱼子纹 · 暗银内胆',
    collection: '北端神龛展区 · 盛唐华彩单元',
    modelUrl: `${BASE}models/gilt-censer.glb`,
    priority: 'standard',
    modelHeight: 0.52,
    pedestal: {
      shape: 'box',
      position: [0, 0, -3.45],
      width: 1.06,
      depth: 0.92,
      height: 0.98,
      yaw: 0,
    },
    focusCameraOffset: [0.38, 0.22, 0.84],
    focusTargetYOffset: 0.26,
    summary:
      '盛唐宫廷与佛寺礼香珍品。覆莲喇叭形高足托举仰莲炉腹，顶盖采用十二道镂空鎏金花肋穹顶与宝珠钮设计，燃香时轻烟自金丝穹顶袅袅逸出。',
    curatorNotes: [
      '通体采用汞齐火镀金工艺，并在局部以暗银内胆与錾刻鱼子地纹拉开明暗金属质感层次。',
      '陈列于北墙轴线内凹石质壁龛中，与中央九龙九凤冠构成南北呼应的仪式感视觉焦点。',
    ],
    accentColor: '#e0b354',
    hotspots: [
      {
        id: 'censer-dome',
        label: '镂空穹顶',
        shortTag: '01',
        localPosition: [0.0, 0.44, 0.08],
        cameraOffset: [0.26, 0.14, 0.44],
        title: '镂空花肋炉盖与宝珠钮',
        description:
          '十二条弧形鎏金花肋向顶部莲蕾宝珠聚拢，既便于香烟均匀透散，又在灯光下投射出精致的金属轮廓。',
        craftNote: '工艺重点：鎏金焊接与氧化银内衬对比',
      },
      {
        id: 'censer-lotus',
        label: '仰覆莲座',
        shortTag: '02',
        localPosition: [0.11, 0.26, 0.08],
        cameraOffset: [0.38, 0.06, 0.42],
        title: '捶揲仰莲炉腹与束腰高足',
        description:
          '炉腹与底座分饰饱满仰覆莲瓣，中段束腰加饰联珠节环，集中体现盛唐金银器雍容华美的体量美学。',
        craftNote: '工艺重点：捶揲浮雕与鱼子纹细錾',
      },
    ],
  },
];

export function getArtifactById(id: string | null): ArtifactItem | undefined {
  if (!id) return undefined;
  return ARTIFACTS.find((a) => a.id === id);
}

/**
 * Compute world-space coordinates of an exhibit's local point (accounting for pedestal top & yaw).
 */
export function artifactLocalToWorld(artifact: ArtifactItem, local: Vec3): Vec3 {
  const [px, py, pz] = artifact.pedestal.position;
  const yaw = artifact.pedestal.yaw;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const wx = px + local[0] * cos + local[2] * sin;
  const wy = py + artifact.pedestal.height + local[1];
  const wz = pz - local[0] * sin + local[2] * cos;
  return [wx, wy, wz];
}

/**
 * Compute world-space focus camera position & target for an exhibit (rotated with its pedestal yaw).
 */
export function getArtifactFocusPose(artifact: ArtifactItem): { position: Vec3; target: Vec3 } {
  const target = artifactLocalToWorld(artifact, [0, artifact.focusTargetYOffset, 0]);
  const [ox, oy, oz] = artifact.focusCameraOffset;
  const yaw = artifact.pedestal.yaw;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const wx = target[0] + ox * cos + oz * sin;
  const wy = target[1] + oy;
  const wz = target[2] - ox * sin + oz * cos;
  return {
    position: [wx, wy, wz],
    target,
  };
}

/**
 * Compute world-space hotspot zoom camera position & target.
 */
export function getHotspotFocusPose(
  artifact: ArtifactItem,
  hotspot: ArtifactHotspot
): { position: Vec3; target: Vec3 } {
  const target = artifactLocalToWorld(artifact, hotspot.localPosition);
  const [ox, oy, oz] = hotspot.cameraOffset;
  const yaw = artifact.pedestal.yaw;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return {
    position: [
      target[0] + ox * cos + oz * sin,
      target[1] + oy,
      target[2] - ox * sin + oz * cos,
    ],
    target,
  };
}
