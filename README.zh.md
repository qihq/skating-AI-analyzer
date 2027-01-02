# Skating Analyzer — V2

[English](./README.md) | **中文**

一个以证据为先的花样滑冰分析管线，基于 FastAPI、React、MediaPipe、YOLO/ByteTrack 和 Docker 构建。
V2 **与稳定的 `v5.2.x` 管线并行运行**：legacy 管线仍是产品对外权威，V2 在同一仓库内构建自己的、
可重建、带版本号的证据产物，并与冻结的评测基线做对照。

[贡献指南](./CONTRIBUTING.md) | [许可证](./LICENSE) | [群晖部署指南](./SYNOLOGY_STEP_BY_STEP.md) | [Golden A/B 运行手册](./docs/golden-eval-ab-runbook.md)

---

## 这个分支是什么

`v2` 分支包含 V2 分析管线及其工具链。它**不替代** `v5.2.x` 产品管线——两者位于同一仓库，
共用同一套数据库、模型和 Docker 打包方式。

| | Legacy（`v5.2.x`） | V2 |
|---|---|---|
| 对外权威 | 是——所有用户可见的报告 | 否——`public_authority = "legacy"` |
| 写入用户数据 | 是 | 否——`writes_user_data = false` |
| 产出 | 报告、计划、档案 | 隔离运行时下的带版本 JSON 产物 |
| 运行时 | 常规应用运行时 | 隔离 shadow 运行时，有界本地队列 |
| 目的 | 已交付产品 | 可被证据门禁约束、可度量的管线 |

切换管线是配置变更，而不是分叉：

```env
SKATING_ANALYSIS_PIPELINE=legacy   # legacy | shadow | v2
```

## 设计原则

以下原则在代码中强制执行，不只是文档约定。

- **阶段顺序即契约。** 一个阶段只能消费位于其左侧阶段的产物。任一阶段失效，其所有下游阶段
  随之失效，因此陈旧缓存无法悄悄喂给下游结论。
- **不就地修改。** 已完成的 legacy 分析作为**不可变输入**传入 shadow 运行。一次 shadow 运行
  就是一个可重建、带版本号的 JSON 产物。
- **结论之前先有证据。** 报告只被允许解释已经融合好的 claim；无法引用其输入证据的 claim
  不允许被打印出来。
- **拒绝是合法结果。** 旋转、身份和关键时刻估计器在证据不足时返回显式拒绝或不足标记，
  而不是一个没有限定的数字。
- **失败即关闭。** 试用门禁、运行时预检和污染哨兵在前置条件不满足时默认拒绝。

## 分析管线

阶段顺序在 `SHADOW_STAGE_ORDER` 中只定义一次，且属于契约：

```
timebase → observations → candidates → identity → pose → events → moments → rotation → path_reviews → claims
```

| 阶段 | 确立什么 | 主要模块 |
|---|---|---|
| `timebase` | 请求时间、解码帧与媒体之间精确的源 PTS 映射 | `timebase.py` |
| `observations` | 有界解码观测流，保留空洞与不连续点 | `detection.py`、`pose_observations.py` |
| `candidates` | 带资格判定与排除规则的人物跟踪候选 | `detection.py`、`tracking_states.py` |
| `identity` | 身份时间线、冲突区间、人工锚点与分段重锚 | `identity.py`、`evaluation/identity_anchor.py`、`services/segment_reanchor.py` |
| `pose` | 经身份授权的姿态样本，含逐点质量 | `pose_v2.py`、`services/pose_quality.py`、`services/pose_geometry.py` |
| `events` | 按 profile 划分的事件提案与带修订的动作标签事实 | `event_proposals.py`、`event_label_facts.py`、`action_classification.py` |
| `moments` | 带修订、事件作用域的起跳 / 腾空 / 落冰提案 | `profile_moments.py`、`moment_selectors.py`、`event_moment_facts.py` |
| `rotation` | 基于精确源 PTS 的保守多线索投影转体估计 | `rotation.py`、`rotation_facts.py`、`services/jump_rotation.py` |
| `path_reviews` | 对 legacy 视觉载荷的有界语义复核适配层 | `path_review.py`、`fusion_inputs.py` |
| `claims` | 确定性 claim 融合，以及解释这些 claim 的报告边界 | `claim_fusion.py`、`claim_report.py`、`facts.py` |

`claims` 之后的一切——呈现层与分析体验——都是消费者而非生产者：
`presentation.py`、`fact_consumers.py`、`comparison.py`。

### 分析体验（`analysis-experience.v2`）

V2 面向用户的产物是结构化的、带版本号的载荷，而不是自由文本：包含摘要、分区正文、
"更多"区域和报告视图。它由 `GET /api/analysis/{analysis_id}/experience-v2` 提供，
由 `frontend/src/analysis-v2/` 下的组件渲染。能力发现接口会声明某个部署支持哪些体验，
因此界面会优雅降级，而不是靠猜测。

### 家庭训练室

`frontend/family-studio/` 是第二个独立的 Vite 应用，用来在家里回看训练视频。它通过
`@family` 别名复用 `frontend/src` 里的播放器、课次和报告组件，并打包成可安装的 PWA，
自带 service worker 和断线页。它读取同一套 `/api` 接口，是另一层外壳，不是另一个后端。

```bash
npm --prefix frontend ci
npm --prefix frontend/family-studio ci
npm --prefix frontend/family-studio run build   # → deliverables/family-studio/site
```

`frontend/family-studio/launch/` 里的启动文件会拉起本地容器并打开
`http://127.0.0.1:27881/review`。容器名可以用 `STUDIO_CONTAINER` 覆盖。手机和平板访问
需要手动开启，走 Tailscale 私有网络，不向公网开端口。

手机或平板上，顶栏可以在「小朋友」「陪练长辈」「家长」三种展示之间切换。三种首页共用同一个
孩子档案和已保存的原片：小朋友只看、收藏和今日练习；陪练长辈多出从相册选片或拍摄、保存到
家庭片库；家长保留完整工作台。切换展示模式不会解锁家长模式，采纳或更正练法仍要家长 PIN。
家长可以把商定好的练习压成一句话「发布给家人」，也可以更新或撤回。短句接口
（`/api/skaters/{who}/practice-today`）已经在家庭部署里实现，并用独立数据卷和合成片核对
过；这个公开仓库仍然只带前端和合成检查，家庭后端、模型和容器镜像留在私有环境。

合成演示完全在本机运行：

```powershell
node frontend/family-studio/checks/synthetic.cjs    # 或双击 docs/ui-redesign/IceBuddy-Demo.cmd
node frontend/family-studio/checks/family.cjs       # Playwright 检查，需要 Playwright
node frontend/family-studio/checks/collaboration.cjs
node frontend/family-studio/checks/consent.cjs
```

设计说明在 [docs/ui-redesign](./docs/ui-redesign/README.md)：05 讲三种用法和动效，06 是
第一轮检查记录，07 是第二轮的家庭协作，08 是第三轮的家庭服务接入、PWA 升级和 NAS 交接，
09 记录 2026-12-31 的导航与设置收敛。演示里的人物、短片和判断都是合成的。

最新一轮界面把训练室收成「今日、片库、课次、成长、设置」五个入口，设置页改成简短的分组
目录：家庭档案、家长 PIN、API 设置、数据管理、分析服务、外观与主屏幕、隐私与授权，高级
工具折叠在下面。偏好和 PIN 页面统一使用浅色／深色样式，常用触控区至少 44 像素，并支持
减少动态效果。训练室还带一个登录页，部署启用服务端会话后显示；家庭局域网试用已经启用：
HTTPS 入口使用 `__Host-` Secure cookie，局域网 HTTP 回退到 HttpOnly 同站 cookie，仓库里
不带任何登录凭据。跳跃分解在原有阶段外补上准备和滑出两格，离线缓存在换新版本时会清理
全部已知旧缓存。

复盘页拆成 `studio-review.tsx`、`studio-coach.tsx`、`studio-keyframes.tsx`，共用样式放在
`review.css`。`frontend/src/selfuse/` 现在保存训练室共用的复盘模型（`review-model.ts`）、
教练类型和自用文案，clip-review 和教练历史接口没有变化。

外婆保存新片后，其他已打开的家庭页面切回前台就会刷新相册，不打断正在播放、选片或保存。
旧对比链接会按两个指定视频编号和档案核对，即使它们不在首屏，缺片或归属不符也不会拿别的
视频顶替。家庭 PWA 的 service worker 升级时换新缓存版本，清理全部已知旧缓存。

训练室围绕已保存的证据工作，材料没确认之前不会外发：

- **一段动作一个片段。** 一节课里可以有多次跳跃。用「动作范围」设起点和终点，或采用自动
  发现的动作区间。每个片段各自保存回答，切换片段或改动范围都不会覆盖以前的回答。课次历史
  会连同当时送出的原帧一起打开。
- **两种评价方式。** 「看视频」送短片，「看顺序图」送顺序帧，也可以勾选「同时请图片模型
  对照」两路一起看，两路各用一次订阅。视频原话会标出原速或半速并链接回原片帧，最终依据
  仍是原帧。视频还可以准备半速副本再评（「准备半速视频复评」）。
- **练法与采纳。** 「AI 练法」列出做了什么、做得好、下次先关注、上冰怎么练、怎么看练对了，
  每条都能回到对应原帧。家长可以把某一条标为「这句看错了」；采纳为下次训练重点需要家长
  模式，采纳后仍标为 AI 建议，人工更正后才改标。也可以只用已确认的原画生成练法，复看时
  最多再用同一批图片一次。动作还认不准时，页面会直说，并只列出原画能支持的部分；对齐冰面
  背景的抬高前后对照能看出髋部抬高再回落，不判断冰鞋是否接触。
- **跳跃逐帧对照。** 显示原帧、阶段候选和髋中点投影。每张画面会标出依据来源；不是跳跃的
  片段在人工确认所选画面后，也能手动生成分解图。投影没有消除镜头移动，阶段只用来找画面。
- **教练历史**按片段、修订和范围隔离，第二跳看不到第一跳的回答。
- **复盘室。** 胶片条最多预览 12 张有可信时间的原帧，拖动只预览、松手才定位；时间轴、倍速、
  画质和原有手选工具保留。成长页只在同一档案、同一动作、当前修订和同一人工阶段都相同时
  并排两张原帧，新建对比需要确认。片库每页 24 条、缩略图靠近可视区才读取，搜索只覆盖已
  加载的部分。

`scripts/` 里有两个只读检查：`check_family_action_focus.py <base-url> <course-id>` 用
Playwright 驱动 Chrome 并模拟教练历史读取，`check_coach_lesson_scope.py <base-url>
<lesson-a> <lesson-b>` 在运行中的家庭服务上核对历史作用域。

这些面板调用的 `/api/analysis/{analysis_id}/clip-review/…` 接口由家庭部署提供，不在本仓库
的后端里。

#### 动作原型

`frontend/family-studio/motion/` 是一个独立的 Vite 原型，用来做动作回看实验。它不进入默认
构建，需要时单独构建或启动：

```bash
npm --prefix frontend/family-studio run build:motion   # → deliverables/family-studio/motion-prototype/site
npm --prefix frontend/family-studio run dev:motion
```

原型用 three.js 0.180.0 画一个三维参考人形和 Axel 的动作阶段时间轴。参考数据来自
[Booca All Sports](https://github.com/marcohildebrandmh-ops/booca-all-sports) 的固定提交
（数据 CC BY 4.0，上游代码 Apache 2.0）；署名和逐文件说明在
`motion/public/motion/reference/v1/ATTRIBUTION.md` 与 `licenses.json`。`motion/public/`
里的原型素材是合成的。`tools/motion-review/` 放转换、渲染、检查和预览脚本，以及生成的
`out/axel.glb`；完整计划在 [docs/motion-review-plan.md](./docs/motion-review-plan.md)。

## 仓库结构

```
backend/app/analysis_v2/     V2 管线：契约、阶段、编排、呈现
backend/app/analysis_v2/evaluation/
                             golden 存储、门禁策略、G2/G8/G9 评测器、适配层
backend/app/services/        共享服务，含 V2 跟踪 / 姿态 / 跳跃辅助模块
backend/app/trial.py         失败即关闭的试用门禁（见"试用模式"）
backend/app/routers/         analysis_v2.py、segment_reanchor.py、manual_pose_diagnostic.py
                             及 legacy 路由
frontend/src/analysis-v2/    分析体验、golden 工作台、shadow 工作台
frontend/src/components/     V2 面板：跳跃阶段回放、旋转、分段重锚、单帧诊断、试用
frontend/src/selfuse/        共用的复盘模型、教练类型与自用文案
frontend/family-studio/      冰上训练室：可安装的家庭复盘应用、动作原型与启动文件
docker/allinone/             all-in-one 镜像（标准、analysis、trial）
docs/                        架构说明、评测手册、计划与设计
scripts/                     发布、校验、模型溯源与只读界面检查
tools/motion-review/         动作参考数据的转换、渲染与原型检查
```

## API 概览

V2 路由挂载在三个前缀下：`/api/analysis`（分析体验与带修订的事实）、
`/api/shadow`（shadow 编排运行）、`/api/golden/v2`（golden 评测）。
运行时能力由 `/api/capabilities` 报告。

下表所有路由均位于 `/api/analysis` 之下。

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/{analysis_id}/experience-v2` | 带版本号的分析体验载荷 |
| GET | `/{analysis_id}/experience-v2/diagnostic` | 同一体验的诊断视图 |
| POST | `/growth-admission` | 判定一次分析能否进入成长记录 |
| GET | `/{analysis_id}/event-proposals` | 按 profile 划分的事件提案 |
| POST | `/{analysis_id}/event-proposals/mutate` | 修订事件提案 |
| GET/POST | `/{analysis_id}/events/{event_id}/label-facts` | 读取 / 提出动作标签事实 |
| POST | `/{analysis_id}/events/{event_id}/label-facts/{revision}/apply` | 应用某个标签修订 |
| POST | `/{analysis_id}/events/{event_id}/label-facts/{revision}/dismiss` | 驳回某个标签修订 |
| GET/POST | `/{analysis_id}/events/{event_id}/moment-proposals` | 读取 / 提出 T/A/L 关键时刻 |
| POST | `/{analysis_id}/events/{event_id}/moment-proposals/{revision}/apply` | 应用某个关键时刻修订 |
| POST | `/{analysis_id}/events/{event_id}/moment-proposals/{revision}/dismiss` | 驳回某个关键时刻修订 |
| GET | `/{analysis_id}/source-frames/{index}/image` | 与某个观测绑定的源帧图像 |
| GET | `/{analysis_id}/observations` | 解码观测流 |
| GET | `/{analysis_id}/identity` | 身份时间线与冲突区间 |
| GET | `/{analysis_id}/pose-v2/detail` | 带质量元数据的姿态样本 |
| POST | `/{analysis_id}/identity/anchors/preview` | 预览人工身份锚点 |
| POST | `/{analysis_id}/identity/anchors/confirm` | 确认人工身份锚点 |
| GET | `/pilot12-detection`、`/pilot12-event-proposals`、`/pilot14-action-classification` | 冻结的 pilot 评测输入 |

人工分段重锚嵌套在同一前缀下：

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/{analysis_id}/identity/segments` | 基于已保存证据的分段候选 |
| GET | `/{analysis_id}/identity/segments/images/{observation_index}` | 候选图像 |
| POST | `/{analysis_id}/identity/segments/preview` | 预览重锚后的分段 |
| POST | `/{analysis_id}/identity/segments/confirm` | 确认重锚后的分段 |
| GET | `/{analysis_id}/identity/segments/revisions/{revision}` | 读取已保存的修订 |
| GET | `/{analysis_id}/identity/segments/revisions/{revision}/pose` | 该修订的姿态 |
| GET | `/{analysis_id}/identity/segments/revisions/{revision}/images/{filename}` | 该修订的图像 |

重锚**只使用已保存证据**。它不会重跑检测器、不会恢复已删除媒体，也不会凭空生成已保存观测
无法支撑的分段。单独一帧可以独立加载，所以校验某一张原帧时，不必依赖整段跟踪窗口。

手选单帧骨架诊断建立在已保存观测之上：

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/{analysis_id}/identity/segments/pose-diagnostics` | 该分析下已保存的诊断 |
| POST | `/{analysis_id}/identity/segments/pose-diagnostics/preview` | 校验人工选帧并返回预览摘要 |
| POST | `/{analysis_id}/identity/segments/pose-diagnostics/generate` | 占用一次静态推理并保存结果 |
| GET | `/{analysis_id}/identity/segments/pose-diagnostics/{diagnostic_id}` | 读取某条已保存结果 |
| GET | `/{analysis_id}/identity/segments/pose-diagnostics/{diagnostic_id}/image` | 产出该结果的那张裁剪图 |

路由由家长 PIN 保护，且只读已保存证据：它只解码一张存下来的 JPEG，不评估任何跟踪边。
每条结果都标注为人工单帧诊断——`continuous_identity_verified = false`、
`video_overlay_allowed = false`——因此不会被误认为身份时间线。模型接线只能由受信的服务端
装配；没有获批运行时接口会拒绝，不会临时下载权重或初始化模型，已占用的运行也不会被悄悄重试。

Shadow 编排运行位于 `/api/shadow`，golden 存储、评测器状态与 G2 基线位于 `/api/golden/v2`。

## Golden 评测

V2 只有可度量才有意义，因此评测是一等子系统，而不是测试夹具。

- **冻结的 golden 存储**（`evaluation/golden_store.py`、`golden_schema.py`）——带版本号的
  标注样本，含源媒体身份与内容哈希。
- **门禁策略**（`evaluation/gate_policy.py`）——`golden-gate-policy.v2` 定义候选必须通过的
  阈值与容差。策略带版本号，因此任何结果都能追溯到判定它的那份策略。
- **指标族**——`g2_baseline.py`（基线回归）、`g8_moments.py`（防泄漏的关键时刻聚合）、
  `g9_rotation.py`（约定安全、能识别拒绝的旋转评分）。
- **Pilot 评测器**（`evaluation/pilot_evaluator.py`）配合适配层，仅从源观测构建提案，
  因此评测器看不到已解出的标注。

工作流见 [docs/golden-eval-ab-runbook.md](./docs/golden-eval-ab-runbook.md)。

## 试用模式

`backend/app/trial.py` 为隔离试用部署实现失败即关闭的门禁。profile 可以被烘焙进镜像
（`/etc/skating-trial-profile`），从而无法在运行时用环境变量改动：

| Profile | 行为 |
|---|---|
| `off` | 常规安装；全部功能可用 |
| `web-preview` | 只读预览；禁止上传视频与分析 |
| `legacy-analysis-preview` | 仅既有 legacy 本地分析；新诊断、shadow、受控评测和外部 AI 全部关闭 |

`docker/allinone/Dockerfile.trial` 用固定且带哈希锁的依赖
（`requirements-trial-web.lock`、`requirements-trial-analysis.lock`）构建试用镜像，
因此试用安装不会悄悄解析到不同的依赖版本。

试用部署在其能力载荷中报告 `target_nas_verified=false` 与 `new_diagnostics=false`，
直到有人在目标硬件上真正验证过。系统不会因为一次构建成功就推断验证已通过。

## 部署

### All-in-one Docker

```bash
docker run -d \
  --name skating-allinone \
  -p 8080:80 \
  -v /path/to/data:/data \
  -v /path/to/backups:/backups \
  -v /path/to/.env:/workspace/.env:ro \
  skating-analyzer-allinone:latest
```

### Docker Compose

```bash
docker compose up -d
```

`.env` 至少需要：

```env
SECRET_KEY=your-random-secret
```

完整变量见 [.env.example](./.env.example)；隔离 V2 开发布局见
[.env.v2.example](./.env.v2.example)。切勿把 V2 的路径指向生产数据。

群晖分步部署见 [SYNOLOGY_STEP_BY_STEP.md](./SYNOLOGY_STEP_BY_STEP.md)。

## 开发

```bash
# 后端
cd backend
pip install -r requirements.txt
PYTHONPATH=backend uvicorn app.main:app --reload

# 前端
cd frontend
npm install
npm run dev
```

若要隔离运行 V2，把 `.env.v2.example` 复制为 `.env.v2.local`，将所有路径指向独立的运行时
目录，并设置 `SKATING_ANALYSIS_PIPELINE=shadow`。

## 测试

```bash
# 后端——193 个测试模块，其中 55 个位于 tests/analysis_v2/
cd backend
pip install -r requirements-test.txt
python -m pytest tests -q -n 4 --dist loadfile

# 前端——78 个测试模块（Vitest）
cd frontend
npm test
```

## 隐私与数据处理

- 上传的视频、抽帧图片、数据库和备份都属于运行时数据，永不提交。`.gitignore` 排除
  `data/`、`backups/`、`models/`、`deliverables/`、`*.pt` 以及镜像归档。
- API 密钥加密存储，且不会完整写入日志。
- V2 shadow 运行只写入自己的隔离运行时目录。污染哨兵（`contamination_inventory.py`）
  在运行前后对家庭状态做快照，从而**检测**到意外写入，而不是假定它不存在。
- 单帧骨架诊断只保存一张人工选定的 JPEG 裁剪图和结果，不保存源视频副本。
- 家庭训练室只提供源码。它的启动文件和交接说明不含任何记录编号、家庭成员姓名或真实家庭
  的部署细节。
- 本仓库不包含家庭媒体、真实训练视频或任何个人数据。

## 许可证

MIT License——见 [LICENSE](./LICENSE)。

可选的动森风格界面参考并适配自
[guokaigdg/animal-island-ui](https://github.com/guokaigdg/animal-island-ui)，
原仓库使用 CC BY-NC 4.0 许可证；本适配仅供个人非商业使用，并保留原作者署名。

家庭训练室使用 [Lucide](https://lucide.dev) 图标（ISC 许可证），许可证文本随应用一起发布，
位于 `frontend/family-studio/public/lucide-LICENSE.txt`。

动作原型使用 [three.js](https://threejs.org) 0.180.0（MIT），参考动作数据来自
[Booca All Sports](https://github.com/marcohildebrandmh-ops/booca-all-sports) 的提交
`2936410d66c0`（数据 CC BY 4.0，上游代码 Apache 2.0）。逐文件署名见
`frontend/family-studio/motion/public/motion/reference/v1/licenses.json`。
