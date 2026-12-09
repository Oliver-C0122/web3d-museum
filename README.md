# 云端博物 · 线上 3D 数字展厅（Web 3D Museum Template）

基于 `TECH_STACK.md` 最小可行技术栈与 QA 工程规范实现的 108㎡ 可复用线上 3D 数字展厅模板。

## 核心特性

- **108㎡ 极简建筑展厅与烘焙光影**：静态 Lightmap（地面聚光灯衰减、底座接触 AO、墙面洗墙漫反射）+ 合并建筑与展台网格，全馆 Draw Calls 远低于 100 红线。
- **6 件馆藏数字文物**：
  1. `M-01` **明万历·孝端皇后九龙九凤冠**（接入本地 `nine_dragon_phoenix_crown_assembly.glb`，底面归零归一化，运行时自动 `InstancedMesh` 合批将 ~135 个节点压缩至 ~17 次 Draw Calls）
  2. `M-02` **商晚期·兽面纹青铜方鼎**（青铜锈沁 PBR + 扉棱浮雕法线）
  3. `M-03` **北宋·汝窑天青釉弦纹梅瓶**（天青开片釉 + `KHR_materials_clearcoat` 清漆层）
  4. `M-04` **明永乐·青花缠枝莲纹扁壶**（苏麻离青缠枝莲贴图 + 甜白釉清漆层）
  5. `M-05` **良渚文化·神人兽面纹四节玉琮**（外方内圆真通孔 + 软玉沁色与蜡光）
  6. `M-06` **唐代·鎏金莲瓣纹熏炉**（镂空穹顶 + 锤揲鎏金与暗银内胆）
- **移动端微信优先交互**：
  - 点击地面平滑瞬移漫游（自动避开底座碰撞与墙体穿模，无眩晕虚拟摇杆）
  - 单指拖拽阻尼旋转 + 双指缩放
  - 点击文物或展台平滑推近特写，自动展开响应式详情卡片（移动端底部抽屉 / 桌面端侧边栏）
  - 3D 空间细节热点标注（零 `useFrame` `setState`，60fps 流畅投影）
  - 一键导览路线（自动巡展、暂停/继续、站点直达）与实时 2D 平面导览图
- **QA 工程与移动端稳定性保障**：
  - 本地托管 `/public/decoders/`（Draco WASM、Basis/KTX2 WASM、Meshopt JS），不依赖海外 CDN
  - 1K 本地棚拍 HDRI (`/public/hdr/museum_studio_1k.hdr`)
  - 设备分级自适应 DPR（低端机/微信端自动降级至 `[1, 1.5]`）
  - 显存严格释放（卸载时递归 `dispose` 几何体、材质与纹理）与 `webglcontextlost` 恢复兜底
  - 实时 QA 性能监视器（地址栏加 `?perf=1` 或点击右上角 `QA` 按钮，支持实时模拟 DPR 降级）

## 快速启动

```bash
# 启动开发服务器
npm run dev

# 开启 QA 性能监视面板访问
# http://localhost:5173/?perf=1

# 同步本地 Three.js WASM 解码器
npm run sync:decoders

# 运行 QA 资产预算红线检查（面数 / 单文件体积 / 贴图分辨率 / 总包体 <= 10MB）
npm run qa:assets

# TypeScript 类型检查 + 生产打包
npm run build
```

## 替换或新增展品模型

1. 将 Blender 导出的归一化 `.glb` 放入 `raw_models/`，在联网环境下执行 `npm run optimize:assets`（需安装 `@gltf-transform/cli`）压包至 `public/models/`。
2. 在 `src/data/artifacts.ts` 中新增或修改对应展品的 `modelUrl`、底座坐标、特写相机偏移与 `hotspots` 局部坐标。
3. 运行 `npm run qa:assets` 验收单件体积、总包体与纹理尺寸红线。
