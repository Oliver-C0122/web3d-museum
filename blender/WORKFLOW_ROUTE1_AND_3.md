# 精细化建模生产工作流手册（路线 1 + 路线 3）

本目录提供与 [`web3d-museum`](../README.md) 无缝对接的 **Blender 4.x 自动化工程脚本**，用于将 AI 生成高模、实拍扫描模型或 Cycles 展厅全局光照直接接入本项目，同时严格守住微信移动端 QA 性能红线。

---

## 路线 1：AI 生成高模 → Blender 一键减面烘焙 → Web 3D 上线

适用于需要超高雕刻精度的复杂文物（商周青铜重器、佛像雕塑、镂空熏炉、复杂玉雕等）。

### 第 1 步：AI 生成高精度原始模型
推荐工具：**Hyper3D Rodin / Tripo 3D v2.5+ / 腾讯混元 3D（Hunyuan3D）/ Meshy**。
- **出图技巧**：先准备博物馆正视/侧视/背视清晰白底图（无强投影），关闭“底部底座”，优先导出带纹理的高模 `.glb` 或 `.obj`，放入 `raw_ai/` 目录。

### 第 2 步：一键运行 Blender 工程化烘焙脚本
在已安装 Blender 4.x 的 macOS / Windows 终端执行（全程无界面后台运行，Apple Silicon 自动调用 Metal GPU）：

```bash
# 示例 1：商代青铜方鼎（自动减面至 4.5 万面 + 烘焙 2K Normal/AO/Albedo + AO 驱动铜锈与金属度）
blender --background --python blender/process_ai_artifact.py -- \
  --input raw_ai/tripo_bronze_ding.glb \
  --output raw_models/bronze-ding.glb \
  --height 0.54 \
  --target-tris 45000 \
  --tex-size 2048 \
  --preset bronze

# 示例 2：宋代瓷器（自动开启 Clearcoat 清漆层）
blender --background --python blender/process_ai_artifact.py -- \
  --input raw_ai/hunyuan_celadon.glb \
  --output raw_models/celadon-meiping.glb \
  --height 0.50 \
  --target-tris 35000 \
  --tex-size 2048 \
  --preset porcelain
```

支持的 `--preset` 博物馆材质预设：
- `bronze`：AO 腔体自动驱动孔雀石铜锈（凹槽哑光非金属，凸起黑漆古金属光泽）
- `porcelain`：自动开启 `Clearcoat = 1.0` 清漆高光釉面
- `jade`：温润蜡质玉光（`Clearcoat = 0.72` + 柔和微雕凹槽压暗）
- `gold`：宫廷高纯度鎏金金属度与细腻漫反射衰减
- `lacquer`：漆器深邃高光透明清漆层
- `stone`：石刻/陶俑哑光漫反射质感

### 第 3 步：一键压包与 QA 红线验收
```bash
# 方案 A：Meshopt + WebP 快速压缩（需本机安装 @gltf-transform/cli）
npm run optimize:assets -- --mode webp

# 方案 B：生产级 Meshopt + KTX2 显存纹理压缩（防 iOS 微信闪退，需 KTX-Software toktx）
npm run optimize:assets -- --mode ktx2

# 运行 QA 自动化资产预算验收（单件 <= 5MB、全馆 <= 10MB、贴图 <= 2048px）
npm run qa:assets
```

---

## 路线 3：108㎡ 展厅 Cycles 真实全局光照烘焙（GI Lightmap）

当前仓库已内置离线解析烘焙贴图（`node scripts/bake-lightmaps.mjs`）。安装 Blender 后，可用下方命令跑一次真正的 **Cycles 光线追踪全局光照（含柔和多阶间接反弹光与精准底座遮蔽）**，直接覆盖 `public/textures/hall_floor_lightmap.png` 与 `hall_wall_lightmap.png`：

```bash
blender --background --python blender/bake_gallery_lightmap.py -- --samples 128 --size 2048
npm run qa:assets
```

---

## 路线 3 配套：九龙九凤冠双 LOD 与微材质体系

- **桌面端 / 高配机 (`qualityTier !== 'low'`)**：自动加载完整精雕版 `public/models/phoenix-crown.glb`（**3.29 MB**，含六股累丝九龙、分叉点翠九凤、四瓣珍珠宝相结、双浮雕龙头套扣与六扇真镂空博鬓及 12 条风车五爪錾花金龙），并在 [`src/utils/crownMaterials.ts`](../src/utils/crownMaterials.ts) 中动态注入累丝金纹法线、深宝蓝博鬓点翠丝光、点翠翠羽虹彩（`iridescence + sheen`）、温润珍珠珠光与红蓝宝石折射清漆层；整馆桌面总包体 **`9.86 MB / 10.0 MB`（PASS）**。
- **微信移动端 / 低端机 (`qualityTier === 'low'`)**：自动无缝切换至 [`scripts/build-crown-mobile-lod.py`](../scripts/build-crown-mobile-lod.py) 生成的轻量移动端 LOD `public/models/phoenix-crown-mobile.glb`（**0.91 MB**，实例化三角面从 `60.1 万` 降至 **`19.0 万`**，减幅 68%，整馆移动总包体 **`7.48 MB / 10.0 MB` PASS**），可在前端右上角 `QA` 面板中点击 `高 (2x)` / `低 (1.5x)` 实时切换验证。

> 完整系统架构、展厅视觉/交互设计规范与路线 1/2/3 总览请参阅 [`docs/ARCHITECTURE_AND_ROADMAP.md`](../docs/ARCHITECTURE_AND_ROADMAP.md)。
