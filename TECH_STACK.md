# 线上 3D 数字展厅（Web 3D）：最小可行技术栈与工程规范

> **文档定位**：面向计算机 + 测试（QA）背景开发者构建“博物馆文物/高端藏品线上 3D 数字展厅”的最小闭环技术规范。可直接作为仓库内的架构文档（`TECH_STACK.md`）提供给 Cursor、Claude Code 等 AI 编程助手读取。
> **选型原则**：零重资产投入、不从头学精细手工建模、移动端微信优先（秒开不闪退）、高视觉质感、易于 AI 辅助编码。

---

## 1. 最小技术栈总览

| 架构层级 | 推荐选型（锁定单一主力，避免选型内耗） | 本仓库落地实现说明 |
| :--- | :--- | :--- |
| **前端框架与构建** | `TypeScript` + `React 19` + `Vite 7` + `Tailwind CSS 4` | 类型安全、热更新快、完整移动端/桌面端自适应展厅叠加 UI |
| **Web 3D 渲染引擎** | `Three.js` + `@react-three/fiber (R3F)` + 轻量零冗余原语（兼容 `@react-three/drei` 演进） | 声明式编写 3D 场景，内置本地 HDRI 环境光、首帧烘焙接触阴影、3D 空间热点投影、阻尼相机控制与加载进度管理 |
| **状态管理** | `Zustand` | 极轻量管理展品选中状态、相机聚焦/瞬移目标、热点定位、一键导览状态、设备画质分级 |
| **3D 资产工程化** | `Blender` / 程序化归一化脚本 + `@gltf-transform/cli` | 内置静态光影烘焙贴图生成、模型按材质合并降 Draw Calls、底面中心归零与一键压包脚本 |
| **性能与 QA 调试** | 内置 `PerfMonitor`（兼容 `r3f-perf`）+ `npm run qa:assets` 资产预算审计 | 实时监控 Draw Calls、三角面数、显存几何体/纹理计数、FPS 与红线阈值报警 |
| **部署与静态加速** | 静态托管（Vercel / Cloudflare Pages / 阿里云 OSS）+ CDN | 本地托管 `/decoders/` WASM 解码器、`.glb`、`.hdr` 与烘焙贴图，避免国内微信端 CDN 超时 |

---

## 2. 目录结构

```text
web3d-museum/
├── docs/
│   └── ARCHITECTURE_AND_ROADMAP.md # 完整架构、视觉交互设计规范与精细化建模路线（路线1/2/3）
├── blender/
│   ├── process_ai_artifact.py      # 路线1：Blender 4.x AI 高模一键减面 + 2K 烘焙 + 材质预设
│   ├── bake_gallery_lightmap.py    # 路线3：108㎡ 展厅 Cycles 光追全局光照烘焙
│   └── WORKFLOW_ROUTE1_AND_3.md    # Blender 命令行实操手册
├── public/
│   ├── decoders/                   # 本地托管 Draco / Basis(KTX2) / Meshopt 解码器（从 node_modules/three 同步）
│   ├── hdr/                        # 本地 1K 明暗对比棚拍环境光贴图 (.hdr)
│   ├── textures/                   # 展厅静态光影烘焙贴图（Lightmap / AO）与玄武岩/艺术漆 PBR 贴图
│   └── models/                     # 6 件归一化文物 .glb + 凤冠移动端 LOD (phoenix-crown-mobile.glb)
├── scripts/
│   ├── sync-decoders.mjs           # 从 three/examples/jsm/libs 自动复制本地 WASM 解码器
│   ├── synthesize-museum-textures.py # numpy + Pillow 离线档案级博物馆 PBR 纹理合成引擎
│   ├── generate-museum-assets.mjs  # 归一化九龙九凤冠 GLB + 生成其余 5 件高精度 PBR 文物 GLB 与 1K HDRI
│   ├── build-crown-mobile-lod.py   # 凤冠空间顶点聚类移动端 LOD 生成脚本
│   ├── bake-lightmaps.mjs          # 生成展厅静态光影烘焙贴图（地面/墙面/顶棚柔和漫反射与底座 AO）
│   ├── audit-assets.mjs            # QA 资产红线自动化验收脚本（三角面/体积/纹理尺寸/首屏总包检查）
│   └── optimize-assets.mjs         # gltf-transform 生产级一键压包脚本（Meshopt + WebP / KTX2）
├── src/
│   ├── components/
│   │   ├── canvas/                 # 纯 3D 场景组件（Scene、Lights、MuseumRoom、ArtifactModel、Hotspots、CameraRig、PerfMonitor）
│   │   └── ui/                     # 2D 覆盖层 UI（LoadingScreen、TopBar、ArtifactDrawer、TourControls、MiniMap、WebGLFallback）
│   ├── hooks/                      # 自定义 Hooks（设备分级检测、WebGL Context Lost 恢复）
│   ├── stores/
│   │   └── useExhibitionStore.ts   # Zustand 全局状态与零 GC 相机遥测
│   ├── data/
│   │   └── artifacts.ts            # 6 件馆藏文物元数据（名称、年代、模型路径、相机视角、热点坐标与图文讲解）
│   ├── utils/
│   │   ├── decoders.ts             # 本地 Draco / KTX2 / Meshopt 解码器单例 + 自动 InstancedMesh 合批
│   │   ├── crownMaterials.ts       # 九龙九凤冠 Triplanar UV + 宫廷微法线与物理虹彩标定
│   │   └── dispose.ts              # 递归释放 geometry / material / texture 显存工具
│   └── App.tsx
└── TECH_STACK.md                   # 本文档（完整设计与建模路线详见 docs/ARCHITECTURE_AND_ROADMAP.md）
```

---

## 3. QA 工程级性能与兼容性红线

* **单件高清文物模型**：三角面 `2 万 ~ 10 万面`（移动端优先 `5 万面` 内），体积 `1 MB ~ 5 MB`。
* **首屏总加载体积**：展厅框架 + 1K HDRI + 烘焙贴图 + 首批展品总计控制在 **10 MB 以内**。
* **Draw Calls**：全展厅同屏控制在 **50 ~ 100 次以内**（建筑墙体/底座合并网格 + 展品按材质合并）。
* **纹理尺寸上限**：移动端单张贴图不超过 `2048 x 2048`。
* **代码级优化**：
  * 设备自适应 DPR：`<Canvas dpr={deviceTier.dpr}>`（高配 `[1, 2]`，低端机 `[1, 1.5]`）。
  * 禁用昂贵的实时动态阴影：展厅采用静态 Lightmap，底座采用首帧单次烘焙的 `<ContactShadowPlane frames={1} />`。
  * 显存严格释放：卸载或清理模型时遍历释放 `geometry.dispose()`、`material.dispose()`、`texture.dispose()`，并提供缓存清理方法。
  * WebGL 上下文丢失兜底：监听 `webglcontextlost` / `webglcontextrestored`，展示友好恢复界面并支持自动降级画质。
  * `useFrame` 零 GC 分配：禁止在帧循环中 `new THREE.Vector3()` 或调用 React `setState`。

---

## 4. 常用命令

```bash
# 同步本地 Draco / Basis(KTX2) / Meshopt 解码器到 public/decoders/
npm run sync:decoders

# 生成并归一化 3D 展品 GLB、1K HDRI 与展厅 Lightmap
npm run build:assets

# 运行 QA 资产预算红线检查（面数 / 体积 / 首屏包体 / 贴图分辨率）
npm run qa:assets

# 若本机已安装 @gltf-transform/cli，一键执行 Meshopt + WebP/KTX2 压缩
npm run optimize:assets

# 启动开发预览（支持 ?perf=1 自动开启 QA 性能监视面板）
npm run dev

# 类型检查与生产构建
npm run build
```

> **可选扩展**：在联网环境中如需接入 `@react-three/drei`、`r3f-perf` 或全局 `@gltf-transform/cli`，可直接执行：
> `npm install @react-three/drei@10 && npm install -D r3f-perf && npm install -g @gltf-transform/cli`
