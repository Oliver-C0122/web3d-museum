# 云端博物 · 线上 3D 数字展厅架构、设计规范与精细化建模路线

> **文档定位**：本仓库（`web3d-museum`）及配套镇馆展品工程（`nine_dragon_phoenix_crown_3d`）的完整技术架构、视觉与交互设计规范、精细化 3D 建模生产路线（路线 1 / 2 / 3）及 QA 验收基线文档。可直接供研发、测试及 AI 编程助手（Cursor / Claude Code / Antigravity）读取复用。
> **核心原则**：零重资产投入、移动端微信优先（秒开不闪退）、博物馆级写实质感、严格 QA 预算门禁、易于 AI 辅助持续迭代。

---

## 一、系统架构设计（System Architecture）

### 1.1 技术栈锁定（单主力、零内耗）

| 架构层级 | 锁定选型与版本 | 核心职责与工程落地 |
| :--- | :--- | :--- |
| **前端框架与构建** | `TypeScript 5.9` + `React 19.2` + `Vite 7.3` + `Tailwind CSS 4.2` | 类型安全、快速热更新、桌面/移动双端自适应展厅叠加 UI |
| **Web 3D 渲染引擎** | `Three.js 0.182` + `@react-three/fiber 9.5` + 轻量零冗余原语 | 声明式 3D 场景、本地 1K HDRI、首帧烘焙接触阴影、阻尼轨道相机、3D 热点 DOM 投影 |
| **状态管理** | `Zustand 5.0` | 管理展品选中、相机聚焦/瞬移目标、热点定位、一键导览、画质分级与加载进度 |
| **色彩与光学管线** | `THREE.AgXToneMapping` + `SRGBColorSpace` + 明暗聚光 1K HDRI | 防止金属与白釉高光过曝漂白，精准还原宫廷鎏金、点翠虹彩与瓷釉温润层次 |
| **3D 资产工程化** | `Python 3 (numpy + Pillow)` + `Blender 4.x bpy` + `Node.js` + `@gltf-transform/cli` | 参数化母件建模、离线档案级 PBR 纹理合成、Cycles GI 光影烘焙、移动端 LOD 减面与压缩 |
| **性能与 QA 体系** | `PerfMonitor` + `scripts/audit-assets.mjs` + Playwright 自动化真渲染截图 | 实时监控 FPS / Draw Calls / 三角面 / 显存对象，构建前自动校验 10 MB 总包体红线 |
| **静态部署与国内加速** | 静态托管（Vercel / Cloudflare Pages / 阿里云 OSS）+ CDN | 本地自托管 `/public/decoders/` WASM 解码器，彻底规避国内微信端海外 CDN 阻塞 |

### 1.2 系统架构数据流

```mermaid
flowchart LR
  subgraph Assets["离线资产与精细化建模管线"]
    A1["路线1: AI高模 -> Blender减面烘焙"]
    A2["路线2: 开源真品扫描 -> 归一化压缩"]
    A3["路线3: 参数化高精建模 + archival PBR合成"]
    A4["build-crown-mobile-lod.py (空间顶点聚类LOD)"]
    A5["bake-lightmaps.mjs / Blender Cycles GI"]
    A1 & A2 & A3 --> G["public/models/*.glb"]
    A4 --> GL["phoenix-crown-mobile.glb"]
    A5 --> T["public/textures/ + public/hdr/"]
  end

  subgraph Runtime["前端 WebGL 渲染运行时 (R3F + Three.js)"]
    D["decoders.ts: 本地Draco/KTX2/Meshopt + 自动InstancedMesh合批"]
    M["crownMaterials.ts: Triplanar UV + 宫廷微法线与物理虹彩注入"]
    Tier["useDeviceTier: 微信/低端机自动切低DPR与Mobile LOD"]
    Guard["useWebGLContextGuard: webglcontextlost 兜底恢复"]
    G & GL --> D --> M --> S["Scene.tsx (AgX ToneMapping)"]
    T --> S
    Tier --> S
    Guard --> S
  end

  subgraph UX["展厅交互与 QA 覆盖层"]
    Cam["CameraRig: 防撞瞬移 + 抽屉感知 setViewOffset + 一键巡展"]
    Pin["HotspotsProjector: 零setState DOM投影 + 正背面半球剔除"]
    UI["ArtifactDrawer / MiniMap / TourControls / PerfHUD"]
    S --> Cam & Pin --> UI
  end
```

### 1.3 双仓库工程目录规范

```text
web3d-museum/
├── docs/
│   └── ARCHITECTURE_AND_ROADMAP.md   # 本文档：架构、设计规范与精细化建模路线
├── blender/
│   ├── process_ai_artifact.py        # 路线1：Blender 4.x AI高模一键减面+2K烘焙+材质预设脚本
│   ├── bake_gallery_lightmap.py      # 路线3：108㎡ 展厅 Cycles 光追全局光照烘焙脚本
│   └── WORKFLOW_ROUTE1_AND_3.md      # Blender 命令行操作手册
├── public/
│   ├── decoders/                     # 本地托管 Draco / Basis(KTX2) / Meshopt 解码器
│   ├── hdr/museum_studio_1k.hdr      # 本地 1K 明暗对比棚拍环境光贴图
│   ├── textures/                     # 展厅地面/墙面 Lightmap 与玄武岩/艺术漆 PBR 贴图
│   └── models/                       # 6 件馆藏文物 GLB + 凤冠移动端 LOD GLB
├── scripts/
│   ├── sync-decoders.mjs             # 同步 Three.js 本地 WASM 解码器
│   ├── synthesize-museum-textures.py # numpy + Pillow 离线档案级博物馆 PBR 纹理合成引擎
│   ├── generate-museum-assets.mjs    # 归一化主展品凤冠 + 生成 5 件 PBR 文物 GLB 与 1K HDRI
│   ├── build-crown-mobile-lod.py     # 凤冠空间顶点聚类移动端 LOD 生成器
│   ├── bake-lightmaps.mjs            # 展厅静态光影与底座 AO 离线烘焙器
│   ├── audit-assets.mjs              # QA 资产体积/面数/贴图/解码器红线审计脚本
│   └── optimize-assets.mjs           # gltf-transform Meshopt + WebP/KTX2 压包脚本
├── src/
│   ├── components/canvas/            # Scene、Lights、MuseumRoom、ArtifactModel、CameraRig、Hotspots、ContactShadowPlane、PerfMonitor
│   ├── components/ui/                # LoadingScreen、TopBar、HotspotsOverlay、ArtifactDrawer、TourControls、MiniMap、PerfHUD、WebGLFallback
│   ├── data/artifacts.ts             # 6 件馆藏元数据、展台坐标、特写机位与 3D 热点定义
│   ├── hooks/                        # useDeviceTier、useWebGLContextGuard
│   ├── stores/useExhibitionStore.ts  # Zustand 全局状态与零 GC 相机遥测对象
│   └── utils/                        # decoders.ts、crownMaterials.ts、dispose.ts
├── TECH_STACK.md                     # 精简技术栈与 AI 协作规则
└── README.md                         # 快速启动指南

nine_dragon_phoenix_crown_3d/         # 镇馆核心展品《孝端皇后九龙九凤冠》独立参数化建模工程
├── mesh_core.py                      # 四边面优先基础几何库、GLB/OBJ 导出器与材质表
├── crown_parts.py                    # 18 个精细母件构建器（九龙、九凤、博鬓、龙头扣、花钿等）
├── build_crown.py                    # 全冠分层实例化装配脚本 + 冠体/冠背珠网生成
├── parts/                            # 18 个独立归零母件（.obj + .glb）
├── nine_dragon_phoenix_crown_assembly.glb  # 最终实例化高清装配体（同步至 web3d-museum）
└── assembly_manifest.json            # Blender 链接实例重建清单
```

---

## 二、展厅空间与交互设计规范（Design Specification）

### 2.1 108㎡ 暗调博物馆空间布局

* **空间尺度**：宽 `12.0m` × 深 `9.0m` × 高 `4.6m`（108㎡），主通道步行范围 `X ∈ [-5.05, 5.05]`、`Z ∈ [-3.55, 3.85]`，人眼视高 `1.58m`。
* **建筑与光影氛围**：
  * **地面**：深灰玄武岩磨石 PBR（`terrazzo_albedo/normal/roughness`）叠加静态聚光灯衰减与展台接触 AO（`hall_floor_lightmap.png`）。
  * **墙面**：暖深灰威尼斯艺术灰泥 PBR（`plaster_albedo/normal`）叠加洗墙光影（`hall_wall_lightmap.png`）。
  * **陈列细节**：静态建筑与底座网格合并降 Draw Calls；轨道射灯阵列；中央主展台配拉丝古铜托架与高透防眩展柜铜环；6 块中英双语展签合批为单次 Draw Call。
* **6 件馆藏文物动线编排**：

| 展品编号 | 文物名称 | 时代 | 展台位置 `[x, 0, z]` | 展台形态 | 核心材质/工艺看点 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `M-01` | **孝端皇后九龙九凤冠** | 明万历 | `[0.00, 0, -0.35]` | 中央圆形主展台 + 玻璃展柜 | 累丝金龙、分叉点翠金凤、四瓣珍珠宝相结、深宝蓝镂空博鬓（含 4 处微距热点） |
| `M-02` | **兽面纹青铜方鼎** | 商代晚期 | `[-3.85, 0, -1.95]` | 西翼北区方形展台 | 高度图 1:1 饕餮纹浮雕置换、AO 腔体驱动孔雀石铜锈与黑漆古对比 |
| `M-03` | **汝窑天青釉弦纹梅瓶** | 北宋 | `[3.85, 0, -1.95]` | 东翼北区方形展台 | 天青失透乳浊釉、蟹爪冰裂开片、`KHR_materials_clearcoat` 清漆釉光 |
| `M-04` | **青花缠枝莲纹扁壶** | 明永乐 | `[-3.85, 0, 1.45]` | 西翼南区方形展台 | 苏麻离青手工晕散笔触与铁锈斑、甜白釉高光清漆 |
| `M-05` | **神人兽面纹四节玉琮** | 良渚文化 | `[3.85, 0, 1.45]` | 东翼南区方形展台 | 外方内圆真通孔、Triplanar 软玉沁色纹理与温润蜡质清漆 |
| `M-06` | **鎏金莲瓣纹熏炉** | 唐代 | `[0.00, 0, -3.20]` | 北端主轴方形展台 | 镂空穹顶缠枝盖、锤揲 22K 鎏金与氧化暗银内胆对比 |

### 2.2 材质与色彩物理标定体系

1. **Tone Mapping 与照明**：`THREE.AgXToneMapping`（`exposure = 1.0`）+ 明暗聚光棚拍 1K HDRI + 定向暖金主光 / 冷蓝轮廓补光，彻底避免传统 `ACESFilmic` 下饱和度漂移与高光发白。
2. **离线档案级 PBR 纹理合成引擎（`scripts/synthesize-museum-textures.py`）**：
   * 基于 `numpy` + `Pillow` 4× 超采样绘制与域扭曲（Domain-Warped FBM）算法，生成青铜饕餮纹、汝窑冰裂开片、永乐青花缠枝莲、良渚软玉沁色、唐代鱼子地鎏金及玄武岩/威尼斯灰泥的全套 `Albedo / ORM / Normal / Height` 贴图；
   * 使用 `float64` 显式法线计算并强制校验 `Z` 通道均值 `> 200`，规避 Python 3.14 + NumPy 临时缓冲区复用导致的法线翻转缺陷。
3. **九龙九凤冠 12 种宫廷微材质标定（`src/utils/crownMaterials.ts`）**：
   * 自动为无 UV 网格生成 Triplanar Box-Projected UV，注入 3 张程序化微法线贴图（金丝累丝纹、翠羽纤丝纹、宫廷罗纱织纹）；
   * 关键色板与物理特性：
     * `Mat_Imperial_Gold (#d9ad3f)` / `Mat_Antique_Gold (#9c7022)`：高金属度 + 累丝微法线 + 清漆层次；
     * `Mat_Bobin_Teal (#0b4d8e)`：深邃皇家孔雀宝蓝，蓝光干涉段 `[340, 420]` + `#3888d9` 丝绸光泽（零紫移）；
     * `Mat_Kingfisher_Blue (#0a68a8)` / `Mat_Kingfisher_Deep (#06326b)`：翠羽纤丝微法线 + 控频虹彩 `[330, 420]`；
     * `Mat_Bobin_VioletTrim (#6b457c)`：罗纱织纹 + 紫罗兰织锦柔光；
     * `Mat_Pearl (#ddd0b8)`：去除冲白 `sheen`，以高清漆 + 细微珠光干涉呈现温润立体的天然淡水巴洛克珍珠质感；
     * `Mat_Ruby (#b82349)` / `Mat_Sapphire (#21459a)`：`ior = 1.77`、`clearcoat = 1.0`、`roughness = 0.05` 还原鸽血红与矢车菊蓝刚玉折射光泽。

### 2.3 移动端微信优先交互设计

* **无眩晕自由漫游**：点击地面平滑瞬移（自动避开展台碰撞体与墙体边界），单指拖拽阻尼旋转、双指捏合缩放，禁用易误触的平移与虚拟摇杆。
* **抽屉感知投影居中（`PerspectiveCamera.setViewOffset`）**：进入展品特写或导览时，桌面端自动向左平滑偏移主视心避开右侧详情抽屉，移动端自动向上偏移避开底部抽屉，确保展品始终处于无遮挡视觉黄金区。
* **帧锁定 3D 空间热点与半球剔除（`Hotspots.tsx`）**：
  * `useFrame` 内直接驱动 DOM `translate3d`（零 React `setState`、零 GC 分配），并在投影前执行 `camera.updateMatrixWorld()` 消除低帧率下的 1 帧漂移；
  * 未选中热点时自动剔除展品背面被遮挡的远侧热点（点积 `< -0.58`）；聚焦具体热点特写时隐藏其余无关标签，保证微距观赏纯粹无遮挡。
* **一键导览与 2D 平面图**：支持全馆自动巡展（每站 7.5 秒微距环绕，手动触控即自动暂停）与右下角实时朝向 2D 平面导览图。

---

## 三、精细化建模路线图（Fine-Modeling Roadmap）

针对不同品类文物与预算需求，本项目沉淀了 **三条互补的精细化建模工程路线**（当前仓库已完整落地 **路线 1** 与 **路线 3** 的自动化工具链，并无缝兼容 **路线 2**）：

### 路线 1：AI 生成高模 → Blender 自动化减面烘焙 → Web 3D 上线（适合高浮雕雕塑/青铜/佛像）

* **适用场景**：人工从零精雕成本极高、但有多角度馆藏照片的复杂造型文物。
* **标准流水线**：
  1. **AI 高模生成**：使用 Hyper3D Rodin / Tripo 3D v2.5+ / 腾讯混元 3D，输入无强投影的博物馆正/侧/背白底参考图，导出高模 `.glb/.obj` 至 `raw_ai/`。
  2. **Blender 4.x 无界面一键工程化处理**（[blender/process_ai_artifact.py](../blender/process_ai_artifact.py)）：
     * 尺寸归一化 + 底面中心归零 `(0, 0, 0)`；
     * 自动减面至目标面数（`3.5万 ~ 5万` 三角面）+ Smart UV 展平；
     * Cycles 高模→低模烘焙 2K `Albedo / Normal / AO`，并按 `--preset`（`bronze / porcelain / jade / gold / lacquer / stone`）由 AO 腔体自动驱动铜锈、清漆或玉光 PBR 通道。
  3. **一键压包与 QA 验收**：运行 `npm run optimize:assets`（Meshopt + WebP/KTX2）与 `npm run qa:assets`。

### 路线 2：博物馆开源真品扫描接入（零版权风险快速扩充馆藏）

* **数据源**：
  * **Smithsonian 3D Digitization**（`3d.si.edu`，CC0 协议青铜器/雕塑/瓷器真品扫描）；
  * **Sketchfab Cultural Heritage (CC0)** 开源高精度扫描文物；
  * **Poly Haven**（`polyhaven.com/hdris`）1K 室内/棚拍 `.hdr`。
* **工程接入规范**：下载原模 → Blender 归一化归零与材质通道检查（剔除隐藏网格/冗余 UV）→ `gltf-transform optimize` 压至 `1~3 MB` → 放入 `public/models/` 并在 `src/data/artifacts.ts` 注册元数据与热点坐标。

### 路线 3：高精参数化建模 + 档案级 PBR 合成 + Cycles GI 烘焙 + 双 LOD 体系（已落地）

* **适用场景**：结构极其精密、包含大量重复礼制部件（如明代凤冠数百个龙凤、云片、花钿、珍珠与博鬓），AI 生成容易粘连失真，最适合以“**共享母件参数化精雕 + GPU 实例化合批 + 移动版空间聚类 LOD**”实现影视级精度与极致包体体积的统一。
* **核心脚本闭环**：
  * 参数化精雕母件库：`nine_dragon_phoenix_crown_3d/crown_parts.py` + `build_crown.py`；
  * 档案级 PBR 贴图合成：`python3 scripts/synthesize-museum-textures.py`；
  * 展品归一化与打包：`node scripts/generate-museum-assets.mjs`；
  * 移动端自动 LOD 减面：`python3 scripts/build-crown-mobile-lod.py`（保留 18 个共享母件与 12 种材质，仅压缩顶点密度将实例化面数缩减约 68%）；
  * 展厅真实光追 GI 烘焙：`node scripts/bake-lightmaps.mjs`（离线快速版）或 `blender --background --python blender/bake_gallery_lightmap.py -- --samples 128 --size 2048`（Cycles 光追升级版）。

---

## 四、镇馆核心展品《孝端皇后九龙九凤冠》精细化建模设计记录

独立工程 `/Users/wenxuanchen/nine_dragon_phoenix_crown_3d` 以 **18 个共享四边面母件** 实例化装配出全冠结构，运行时经 `decoders.ts` 自动合批为 `THREE.InstancedMesh`。历次对照国博高清真品微距图（图 1~图 9 及背面高清图）完成以下精雕规范：

1. **九条宫廷累丝金龙（`03_master_dragon`，4,900 顶点）**：
   * 古金暗底内芯 + `6` 股双向螺旋明金累丝网胎 + `16` 道分段鳞环；
   * 龙首两侧标志性**双股 S 形飘逸金丝长鬣**、扁长爬行龙吻、如意鼻翼、剑眉深嵌双目、张口露齿与三叉分枝鹿角；
   * 累丝缠绕四肢五爪、双层肘毛火纹与 `9` 叉卷曲火焰扫帚尾，口衔加厚红蓝宝石大珠滴。
2. **九只点翠金凤（`04_master_phoenix`，6,539 顶点）**：
   * `5` 支 S 形弯拱**分叉羽支锯齿长凤尾**（深宝蓝金边主羽轴 + 左右各 5~7 对上翘金边点翠羽枝）；
   * 双层掐丝展翅（`4` 片金丝分格覆羽鳞片 + `6` 支叠压飞羽）+ 胸顶 `7` 芒金边锯齿羽领；
   * 扁平金丝包边水滴凤首、金圈杏眼框 + 珊瑚珠眼、`9` 支扁平金边火焰凤冠与双瓣勾形金凤喙。
3. **冠体珠宝满铺与冠后精美结构（`05b_crown_pearl_lattice` + `06g_master_rear_lotus_spray` + `09_master_dragon_clasp`）**：
   * **大珠大宝满铺**：主珠网珍珠 `2.95mm`、冠前双排珍珠底边、主宝石花钿 `9.4×7.8mm`（13 颗围珠）、前后朱红口圈 `9.4×7.2mm` 大宝石与五瓣小珠花，大幅消除绿罗纱留白；
   * **冠后复原**：后中放大第九只点翠金凤、两侧 `13` 片层叠点翠如意云海与 `8` 枝宝相莲纹枝、中央**双层四瓣珍珠宝相花结** + 卷云涡纹双层珠网、双浮雕明代龙头套扣严密咬合六扇博鬓根部、后口圈上下金线滚边与红蓝宝石珠花。
4. **六扇深宝蓝真镂空博鬓与 12 条浮雕錾花金龙（`08a/08b_master_bobin_wing`，单扇 21,132 顶点）**：
   * **真镂空人字斜格网底**：`28` 组双面斜织深宝蓝（`#0b4d8e`）点翠丝带留出真实斜孔；
   * **四层博物馆包边**：粗双股螺旋拧丝金框 → 清晰紫罗兰织锦边 → 约 64 颗 `3.05mm` 天然异形大珠 → 逐颗绕珠连续波浪金丝蕾丝外缘；
   * **12 条錾花浮雕金龙（`_build_mini_bobin_dragon`）**：古金暗底 + `20` 余道明金鱼鳞拱脊、剑眉怒目卷鼻张吻龙首、三卷云鬣、明代标志性**风车五爪**手抓累丝火焰宝珠、卷云五叉火尾；配 3 颗大尺寸双层包镶红蓝宝石钿、3 组五瓣珍珠梅花簇与双层垂弧珍珠璎珞流苏。

---

## 五、QA 工程红线与最新验收基线（Verified Baseline）

### 5.1 性能与兼容性红线

| 验收指标 | 工程红线 | 当前实测基线 | 状态 |
| :--- | :--- | :--- | :--- |
| **单件高清 `.glb` 体积** | `<= 5.0 MB` | 最大件凤冠 `3.29 MB`，其余 5 件 `0.65 ~ 1.56 MB` | **PASS** |
| **桌面高清整馆总包体** | `<= 10.0 MB` | **`9.86 MB / 10.0 MB`**（含 6 件 GLB + 1K HDRI + 全部烘焙贴图） | **PASS** |
| **微信移动端整馆总包体** | `<= 10.0 MB` | **`7.48 MB / 10.0 MB`**（自动切 `phoenix-crown-mobile.glb 0.91 MB`） | **PASS** |
| **同屏 Draw Calls** | `<= 100` | `~66 ~ 75`（建筑/展签合批 + 凤冠自动 `InstancedMesh` 合批） | **PASS** |
| **单张贴图分辨率上限** | `<= 2048 × 2048` | 最大 `1024 × 1024` | **PASS** |
| **本地 WASM 解码器** | 全部自托管 | Draco / Basis(KTX2) / Meshopt 5 个文件全部就绪 | **PASS** |
| **代码构建与运行时报错** | `0` 错误 | `tsc -b && vite build` 通过，Playwright 真渲染 Console Error = **`0`** | **PASS** |

### 5.2 全量一键工作流命令速查

```bash
# 1. 修改九龙九凤冠母件/装配后，重新构建源装配体 (.glb / .obj / parts/)
cd /Users/wenxuanchen/nine_dragon_phoenix_crown_3d
python3 build_crown.py

# 2. 进入展厅工程：一键合成档案级 PBR 贴图 + 归一化全馆 6 件 GLB + 生成凤冠移动 LOD + 烘焙 Lightmap
cd /Users/wenxuanchen/web3d-museum
npm run build:assets

# 3. 同步 Three.js 本地 WASM 解码器（Draco / KTX2 / Meshopt）
npm run sync:decoders

# 4. 执行 QA 资产红线自动审计（上线前必跑）
npm run qa:assets

# 5. （可选，联网且装有 @gltf-transform/cli 时）Meshopt + WebP/KTX2 生产压缩
npm run optimize:assets

# 6. 启动本地预览（URL 加 ?perf=1 自动打开 QA 性能监视与画质切换面板）
npm run dev

# 7. TypeScript 类型检查 + 生产构建
npm run build
```

### 5.3 后续商业化演进建议（可选 Phase 2）

1. **Blender Cycles 2K 全局光烘焙**：本机安装 Blender 4.x 后运行 `blender/bake_gallery_lightmap.py`，将解析烘焙贴图无缝升级为真实光线追踪漫反射光影。
2. **真品高模替换**：用路线 1（`blender/process_ai_artifact.py`）将 AI 高模或扫描模型直接替换 `M-02 ~ M-06` 的任一展品，执行 `npm run qa:assets` 守住 10 MB 总包红线即可上线。
3. **KTX2 显存纹理压缩与 CDN 分发**：部署前开启 `npm run optimize:assets -- --mode ktx2` 将贴图转为 GPU 硬件压缩格式，进一步压低 iOS 微信 WKWebView 显存峰值。
4. **AI 语音导览增值模块（按需开启）**：在 `ArtifactDrawer` 中挂载 OpenAI 兼容 LLM 对话与流式 TTS 讲解接口，即可平滑升级为“AI 博物馆金牌讲解员”商业版。
