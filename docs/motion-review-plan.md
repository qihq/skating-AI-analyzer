# IceBuddy 动作学习与复盘计划

调查日期 2026-12-31。实施顺序为 **Axel 单动作原型 → 五项参考动作 → P0 二维空间复盘 → P1 预计算三维回放**。P2 独立计算节点留作规划。每一阶段先交证据，再按文末批准项继续。本文中的体积、速度和设备指标均为拟议验收线。

## 1. 现在的 IceBuddy

| 调查对象 | 已核对的事实 | 对实现的影响 |
| --- | --- | --- |
| IceBuddy `v2` | 本地 `HEAD`、`origin/v2` 和本轮查询的远端 `v2` 均为 `a11cb09de5f51b4eb08f2eb4fe6e8814ac6113e1`。工作区已有 `studio-login.tsx`、`ClipReview.tsx` 两处未提交修改。 | 用 `git show HEAD:<path>` 复查基线，新阶段开隔离工作树并先核对用户改动。 |
| 家庭 Studio | `main.tsx` 有家长五项主导航，`family-views.tsx` 有简版 `/watch/:id`、`/album`、`/practice` 和长辈上传入口。`data.ts` 共用视频、档案和课次 API。家长 `workspace.tsx` 的复盘已有「教练重点／怎么练／看证据」，`record-routes.tsx`、`growth-pair.tsx` 已承担记录与成长入口。 | 在播放器区域加内容切换，复用冰蓝主题、`family-ui.tsx`、Lucide 图标和原有点按反馈。已有页签、播放位置和练习流程保留。 |
| 播放器 | `family-studio/player.tsx` 的 `StudioPlayer` 调用 `src/media/useMediaController.ts`，通过 `IceMediaPlayerHandle` 暴露播放、定位与循环。`ClipReview.tsx` 经 `clip-tools.tsx` 提供逐帧、已存修订、动作候选、阶段、`FilmTrack` 和区间。`ReviewPose.tsx`、`src/media/PoseSurface.tsx` 是身体点位的已有查看入口。 | 同一复盘继续用一个实际视频播放器和一个媒体时钟。把轨迹游标和三维重建接在该时钟上。阶段点击仅将已核实的 `seek_time` 传给播放器。 |
| 数据与部署边界 | `backend/app/routers/analysis.py` 提供分析、媒体清单、视频范围请求。跟踪、姿态、跳跃阶段及转码可在 `backend/app/services/` 找到。家庭试用的 `deploy/family-studio/{clip_review,rink_motion,studio_session,practice_today}.py` 在本机可读，整个目录被 `.gitignore` 排除，Git HEAD 不含这些文件。 | 动手前确认试用镜像来源、挂载和对应源码快照，给部署适配代码留可交接的来源。P0 优先用已保存数据，确有缺字段才加窄口径、只读接口。 |
| 依赖与缓存 | `frontend/package.json` 用 React 18、Vite 5、TypeScript、Router 6、Axios、Recharts 和现有 UI；Studio 加 `lucide-react`，用 Vite alias 共享 `src`。两个清单均无三维运行时。Studio `public/sw.js` 使用 `icebuddy-studio-offline-v7`，预缓存 `offline.html` 和 `brand.svg`，导航走网络，`/api/` 直接放行。 | 图鉴、轨迹、GLB 解析和解码分别按需加载。单独量产物和请求。继续把私人包放在受保护的 `/api/` 下。 |
| 权限 | `StudioLogin` 走 `/api/icebuddy/session`。`main.tsx` 切 View 或档案会调用 `switchToChildMode()`，View 偏好存在本机。家长操作另有 PIN，需借用 `backend/app/services/parent_access.py` 等现有服务端检查。 | View 决定页面内容。API 逐次核对 LAN 会话、档案归属、共享范围，家长指定和导入走现有 PIN。直接开 URL、下载、Range 请求也做同样检查。 |

### 在 NAS 实际看到的情况

- 正式 `27836` 与家庭试用 `27995` 的 `/review` 和 `/api/health` 都返回 `200`，两套 JS 分别为 `index-tUEf6p66.js`、`index-tosmADcK.js`。正式口的 `/api/icebuddy/session` 返回 `404`，`/api/analysis` 收到 `200` 响应。试用口的会话接口返回需要登录，匿名 `/api/analysis` 返回 `401`。正式口的 `200` 只记录状态，未检查响应记录。接入任何私人新接口前，逐口用实际路径核查访问边界。
- `27995` 提供 `studio.webmanifest` 与离线缓存 v7。电脑 Chrome 在 390px 打开 HTTP 入口，显示登录表单，页面宽度与视口同为 390px。该入口报告 `isSecureContext=false`，浏览器未提供 Service Worker。两口对一个不存在的模型路径返回 `200`，因此新模型路径需要精确的静态路由和真实的 `404` 检查。PWA 主屏与离线验收需要家庭信任的 HTTPS 实际入口。
- 用已存在的家庭试用登录在独立会话中只读核对了一个片库条目，列表、详情、媒体清单、复盘、课次和今日练习接口均返回 `200`。该条媒体可播放，清单未带源时间表。复盘有一段 61 个采样帧，暂无保存修订或阶段标记。该档案的此次课次查询为空，今日练习返回空值。只记接口形状和数量，随后退出该独立会话。
- `127.0.0.1:27881`、`:27926` 本轮未监听。现有试用部署的镜像与 Git SHA 未做逐文件比对。2026-12-31 的历史交接可辅助定位；以本节实测和未来部署清单为准。[本仓库登录交接](ui-redesign/09-ui-refresh.md)

## 2. Booca 的五项图鉴

上游 `main` 锁定为 `2936410d66c0657d5ce4e97ecfb26ba676ddc3f6`。五个 `app/a/clips/<key>.bin` 共 622,104 B，与 `app/a/pakete/eiskunstlauf.bin` 大小相同。`app/js/figur.js` 的 `clipdatei()` 在本地工作台读取单项文件，线上从 `app/a/pakete/index.json` 读取组、偏移和长度，再切出对应片段。本轮读取并逐一核对了五个动作文件与对应 Git 对象，还解析了它们的头部。固定提交只有共用人体、船筏人物和足球相关的 4 个 GLB。IceBuddy 直接分发单项产物，避免打开一项就下载整个项目。公开演示本轮遇到 TLS 连接失败，未测其交互。[固定提交](https://github.com/marcohildebrandmh-ops/booca-all-sports/tree/2936410d66c0657d5ce4e97ecfb26ba676ddc3f6) · [图鉴目录](https://github.com/marcohildebrandmh-ops/booca-all-sports/blob/2936410d66c0657d5ce4e97ecfb26ba676ddc3f6/gallery/figure-skating.md)

| IceBuddy ID | 上游动作与文件名 | 大小／帧数 | 上游阶段边界（参考秒） |
| --- | --- | --- | --- |
| `triple-toe-loop` | Triple Toe Loop · 后外点冰三周跳 · `ek_toeloop.bin` | 75,384 B／175 | 0 准备、0.45 点冰、0.783 旋转、1.357 落冰、1.85 滑出、2.90 末帧 |
| `axel` | Axel · 阿克塞尔跳 · `ek_axel.bin` | 78,188 B／175 | 0 助滑、0.34 屈膝、0.76 起跳、0.98 旋转、1.59 落冰、2.03 滑出、2.90 末帧 |
| `sit-spin` | Sit Spin · 蹲转 · `ek_sitzpirouette.bin` | 128,784 B／301 | 0 进入、0.60 下蹲、1.85 保持、3.40 起身、4.20 滑出、5.00 末帧 |
| `camel-spin` | Camel Spin · 燕式旋转 · `ek_waage.bin` | 138,960 B／325 | 0 进入、0.50 调整姿态、1.35 燕式、3.90 起身、4.70 滑出、5.40 末帧 |
| `upright-spin` | Upright Spin · 直立旋转 · `ek_stand.bin` | 200,788 B／301 | 0 进入、0.50 成形、1.60 收拢、2.50 保持、3.95 滑出、5.00 末帧 |

表中秒数来自二进制头的 `phasen`，五项头部均为 60 fps，标签是该段的中文译法。区间起点可作为参考时间轴的首版锚点，原型还要核对导出帧、时长和姿态。从表中点到的只是参考动画阶段，跳跃头部的 `kontakt` 仅为场景动画数据。保留 Axel 的上游名称，核实动画版本及圈数之前不附具体圈数。只在家长确认的动作标签与目录完全匹配时连到该项。跳跃、旋转大类可用来筛选，无法确认子类时显示「这项动作还没有参考」。

### 动画怎样生成，哪些资源可以用

| 对象 | 源码与资源 | IceBuddy 的取舍与许可 |
| --- | --- | --- |
| 动作读取与骨骼 | `app/js/figur.js` 读取 `.bin`，格式为小端头长、JSON 头、固定及逐帧关节的量化四元数、根位移及道具姿态。采样时对四元数做球面插值，对根位移做线性插值。`skelett.js` 加载共用骨骼网格，`skelett_lage.js` 做骨骼姿态映射。`app.js` 编排动作、装备、镜头与界面。 | 五项使用独立数据文件，人体 GLB 是共用资源。优先离线采样动作的根位移、关节和必要装备姿态，输出一个简洁、带衣服的共用骨架与逐项动画。原代码 Apache 2.0，数据、动作和 Booca 原创模型 CC BY 4.0。 |
| 人体、冰鞋和材质 | `app/a/muskel/muskel.glb` 约 2.44 MB，另有色图约 0.95 MB、法线图约 0.26 MB。每个动作头包含左右 `schuh2`、`kunstkufe` 和 `eisfeld`，作为与人体共同采样的道具。`schuhe.js` 另从 `app/a/kleid/` 解码鞋的几何和蒙皮，服饰由 `garderobe.js` 和 `kleidung.js` 管理。上游骨骼网格另约 0.96 MB，材质可含 TSL。 | 轻量版优先用自有简洁骨架或授权的穿衣模型，用纯色或小色图。逐件记录冰鞋、服装、共享骨架出处，以及删材质、简化网格和重定向的改动。`THIRD_PARTY.md` 将上游鞋服列为自制，骨骼及基础人体列 Blender Studio CC0。对自制资产也核对具体路径是否在 `LICENSE-DATA` 授权范围。 |
| 渲染 | `app/js/app.js` 使用 `three/webgpu` 的 `WebGPURenderer`，`?gl` 可强制其 WebGL 后端，`figur.js`、`schuhe.js`、`skelett.js` 等使用 TSL。上游捆绑 three.js r180、GLTF/KTX2 工具和其他运动相关代码。 | 家庭端优先用一套 `three` 的 WebGL 渲染与 `GLTFLoader`。离线导出时把专用 TSL 效果替换成普通 glTF 材质。拷贝上游代码时保留 Apache 许可与 `NOTICE`，并记录改动。three.js 和 KTX 解析 MIT，涉及 Zstandard 时保留其 BSD 3-Clause 与对应 MIT。 |
| 其他上游资产 | `THIRD_PARTY.md` 另列 CMU 动作库条件、Blender CC0、MediaPipe Apache 2.0、字体 OFL、马模型 CC BY 等。`NOTICE` 列品牌、Logo 及宣传影片、音乐和配音的除外条款。 | 只收实际依赖的文件，按文件列出上游路径、提交、作者、许可、修改、输出和包内署名位置。Booca 名称用于出处，使用 IceBuddy 自己的品牌与字体。参考动画静音。 |

图鉴用语采用「Booca 人工参考动画｜动作示意」。Axel 部分肌肉证据来自少量轮滑研究，画面由人工重建。其余四项的肌肉值为模型估算。关节角度如果开放，标注关节定义、参考姿势和单位，明确仅为模型角度。默认隐藏肌肉信息。图鉴用于看动作过程，禁止据此给孩子打分、判断损伤或开训练处方。[科学来源 `SOURCES.md`](https://github.com/marcohildebrandmh-ops/booca-all-sports/blob/2936410d66c0657d5ce4e97ecfb26ba676ddc3f6/SOURCES.md) · [数据许可](https://github.com/marcohildebrandmh-ops/booca-all-sports/blob/2936410d66c0657d5ce4e97ecfb26ba676ddc3f6/LICENSE-DATA) · [第三方条件](https://github.com/marcohildebrandmh-ops/booca-all-sports/blob/2936410d66c0657d5ce4e97ecfb26ba676ddc3f6/THIRD_PARTY.md) · [NOTICE](https://github.com/marcohildebrandmh-ops/booca-all-sports/blob/2936410d66c0657d5ce4e97ecfb26ba676ddc3f6/NOTICE)

### 单动作原型的选型

| 方案 | 工作量与代价 | 使用条件 |
| --- | --- | --- |
| 轻量独立组件＋离线转换 | 建一次共用骨架和转换脚本。客户端只读当前动作，P1 可用同一个渲染器。标准 GLB 容易核验；若每项都把人体塞进 GLB，会重复下载。 | **首选。** Axel 原型先产一个可独立检查的 GLB，再比较发布为「共用 GLB + 每个动作的小型骨骼轨道」与独立 GLB 的下载差异。两种发布形态都要保留原数据和转换记录。 |
| 轻量组件＋最小原格式读取 | 只提取 `.bin` 解码和姿态采样，避免烘焙后动画膨胀。需要长期维护与上游骨骼、脚部补偿、插值和版本的对应。 | GLB 烘焙未保住原动画或超预算时再比较。保留 Apache 头及 `NOTICE`。客户端只含该动作所需的纯解码。 |
| 沿用 Booca 原 viewer | 容易对照原作，`app.js` 仍串联动作目录、TSL、装备、镜头和其他运动。单独上线会增加渲染器、包体和维护入口。 | 作为开发机离线验证基准和导出参考。 |

Axel 原型以相同参考秒从前、侧、后核对原版与导出版的重心走向、左右脚、落冰脚、身体朝向、骨骼层和阶段顺序。固定首帧、起跳、腾空、落冰、滑出和末帧，检查四元数插值、父子关节、坐标换轴、比例和位移。3D 失败时给同一导出版本的阶段图及短文字。验证通过后，用同一转换路径扩展其余四项。

## 3. 空间复盘的数据和时间

### 三类资料怎样接在一起

| 来源 | 用什么定位 | 能显示什么 |
| --- | --- | --- |
| `booca_reference` · 参考动画 | `referenceId`、上游 SHA、转换版本和 `referenceSec` | 人工示意骨架、镜头、同版阶段图。教学阶段时间只对应自身动画。 |
| `icebuddy_video` · 原视频与证据 | `analysisId`、`clipKey`、`revisionId`、动作范围、源流、PTS 与可信 `seek_time` | 原视频、人工标记、可靠画面上的图像空间姿态与轨迹。单独标出模型识别、家长确认及未知。 |
| `rinkspace_reconstruction` · 三维重建 | 导入版本、数据包版本、原片绑定、`f/j/u` 三层时钟 | 模型重建的姿态和允许展示的估算。画面补段用虚线／半透明及文字标记，指标区显示未知和原因。 |

**拟议契约。** 复用已有动作范围和修订键。阶段条为 `{phaseId, label, source, state, referenceSec?, videoFrame?, captureU?, evidenceRef?}`，`state` 至少有 `confirmed`、`estimated`、`unknown`。`confirmed` 指相应来源的标记已确认，每张卡仍带来源。`videoFrame` 保存 `sourceFrameIndex`、`sourcePts`、`timeBase`、`seekSec`，保留源流、旋转、宽高、裁剪和镜像信息。跳跃沿用 `prepare/takeoff/pull-in/apex/rotation/landing/exit`，前端可把 `pull-in/apex/rotation` 收为「腾空」组。旋转使用独立的 `entry/form/hold/exit`，按实际标记给阶段。未知阶段可查看原因，不出定位按钮。

**时间联动。** 原视频为 P0/P1 主钟，优先订阅 `requestVideoFrameCallback` 的已显示媒体时间，缺少该接口时用现有播放事件，显示较粗的定位状态。暂停拖动用局部游标，提交时只调用一次原播放器的定位。播放、跳转完成、切换画质、回页和循环结束后重读实际视频时间，避免每次 React 渲染都驱动解码或双向跳转。原版没有可用时间时可查看静帧，轨迹或三维不能代替它跳转。Booca 单独播放，默认暂停。对照时点同名阶段各自跳到自己的标记，区间缺任意一侧则只动有证据的一侧，不做秒对秒或按比例对齐。

### P0 · 看原画面里的运动轨迹

- 先从选定修订的 `rows`、`timeline`、`motion_frames`、保存姿态及动作阶段字段确认每点是否有同人、同帧、同源证据。双髋均够可信才画髋中心，可显示可靠的单帧姿态；框中心如日后提供，标独立图例。只用已存结果，不调用 `/detect`、`/discover`、模型或视频重算。采样帧自带 `source_pts` 的记录仍需要合法 `seek_time` 才供跳转。
- 第一版在原画等比边界内画归一化图像坐标 `[0,1]`，左上为原点，确认原媒体旋转、裁剪和镜像。保留分段 ID 及空值。身份失锁、低置信度、镜头切换、缺帧及时间不可信都断开折线。移动镜头标注「镜头也在移动」，显示能观察到的画面位置。停在缺口时游标对应时间，轨迹标记显示「这一段看不清」。
- 首选 React 内的 SVG 折线和当前阶段按钮，点按有视频定位，也能用键盘或文字阶段列表操作。点数大时仅为显示降采样，始终保留段首尾、阶段点和每处断线。超出预算再用 Canvas 2D，保留同一套可读按钮。家长可选有可信端点的一段循环，跳过缺口只允许用户另选一个连续段。
- 物理冰场图须有固定相机范围、正确畸变处理、可追溯的场地尺寸与验证点，以及独立检查得出的误差。相机移动、缩放、切换或验证失效时退回图像空间。髋点在冰面上方，单靠冰面单应变换不能把它变成真实落点，P0 不发布米、速度或冰刀接触。导数不得跨缺失或不同身份段计算。P0 输出有 `points/segments/gaps`、坐标类型、各点观测来源、置信与有效范围，旧片字段不足时保留原视频入口。

### P1 · RinkSpace V2 预计算回放

上游 `main` 锁定为 `b10fd4e9dbb5652f6fcd597eb551524332908a17`。源码发布版本和站点节目版本分别登记。Hana Bath 重庆长节目页面声明节目版本 `8670ea8471b2`，其网页回放 GLB 6,399,988 B，遥测 484,169 B，网页还列时钟和研究 ZIP。这些数值来自页面清单，家庭短片预算独立设定。只查发布页、源码和说明，没有把节目或赛事素材用作家庭测试。[固定提交及复用说明](https://github.com/RinkScienceLab/RinkSpace/blob/b10fd4e9dbb5652f6fcd597eb551524332908a17/docs/REUSE.md) · [技术说明](https://rinksciencelab.org/technical/) · [官方示例及清单](https://rinksciencelab.org/program/bath-hana-chongqing-2026-fs/)

| 发布面 | 已核对的文件 | IceBuddy 处理 |
| --- | --- | --- |
| 研究导出 `results/` | `ice/export.py` 写 `schema.json`（`version=2`、源文件绑定、逐数组 axes/unit/dtype/shape、坐标及掩码）；写 `pose.npz`、`source_frames.csv`、`cameras.csv`、`events.json` 等。交换文件包括 `motion.glb`、`markers.json`、`scene.json`，另有 TRC/C3D。 | 只读取已获准的所需字段。`events.json` 和冰刀字段按估算处理。GLB 用于看动作，带插值及展示范围，取数从有来源和掩码的数组及筛选表走。TRC/C3D 留作上游交叉核验。 |
| 网站发布包 | `manifest.*.json`、`replay.*.glb`、`analysis.*.bin`、`telemetry.*.bin`、`clock.*.json`、`report.*.json`。Hana Bath 页把遥测标为 `rinkspace.telemetry.v1`。 | 为网站包单列适配器，只接固定 schema 与字段说明，来源、时钟、几何和指标各自验证。网站的正式赛果文件无需进入家庭服务。 |
| 逐指标筛选 | Hana Bath `8670ea8471b2` 系列看 `validation/research_usage.json` 指向的筛选列和 `validation/research_values.csv` 的非空值，用样本 `u` 对齐，保留 `research_runs.csv` 说明的有效段。Shuxian Jin Ankara `2e2e64dde820` 系列以 `schema.research` 绑定、`research_selection.csv` 的 `use_*`／`why_*`，以及 `validation/selection.json` 的 `use_interval` 控制。 | 两种筛选格式分别实现和验证。关闭、缺列、空值、无绑定或版本未知都返回该指标不可用和原因，禁止从原始数组、邻帧、网页遥测或未筛选数据补数。没有筛选表时，只有经过绑定和时钟检查且许可允许的几何预览可用。 |

**三层时钟。** `source_frames.csv` 对每个源显示帧 `f` 保存 PTS、重复标志、曝光 `j`、代表帧、物理样本 `u` 与 `motion_s`。`pose.npz` 的 `source_to_view[f]`、`view_to_capture[j]`、`time[u]`、`capture_ok[u]`、`camera_count[u]` 等字段与导出相互印证。重复显示帧可共用一次曝光，跨镜头也可能共用一次物理采样，物理时间保持严格递增。影像帧 `f` 跟原视频绑定，实际播放器定位用原片 PTS 对应的 `seekSec`。数学求导及筛选指标用 `u` 和物理秒，仅在连续有效段内计算。导入时保留三层索引、原单位与完整映射；禁止用 `帧号 ÷ FPS` 代替。起始偏移、VFR、超慢重放、重复帧、编辑截断和转码需有可验证的映射，否则降级成独立预览或原视频。对照 `ice/clocking.py`、`ice/export.py` 和站点技术说明。[导出代码](https://github.com/RinkScienceLab/RinkSpace/blob/b10fd4e9dbb5652f6fcd597eb551524332908a17/ice/export.py) · [时钟代码](https://github.com/RinkScienceLab/RinkSpace/blob/b10fd4e9dbb5652f6fcd597eb551524332908a17/ice/clocking.py)

**坐标和测量。** 科学数组为米制冰场坐标，中心冰面 `Z=0`，`+X` 沿长轴向主相机画面的右边，`+Y` 朝远端挡板，`+Z` 向上。glTF 使用 Y-up，转换为 `(X,Z,-Y)`，网页视角可能额外水平旋转 180°。适配器记录原坐标、单位、相机标定画布和变换，已转换的 GLB 只按原变换验证。用原点、三轴、左右脚、冰面与相机重投影核对。`camera_count=0`、`capture_ok=false`、`gap_inferred`、`closeup_continued` 保持缺失或纯展示，`pose_available` 本身不表示可测。单目拟合的深度有不确定性。家庭界面不推断精确冰刀受力、压力、刃角、负重或 ISU 判罚／分数。保留模型估算、允许使用的值、视觉补段和未知状态。

**IceBuddy 内部导入契约（拟议 `icebuddy.motion-result.v1`）。**

| 字段组 | 必需内容与导入检查 |
| --- | --- |
| `schemaVersion`、`producer`、`provenance` | 适配器名和版本、上游项目与 commit、节目／任务 ID 与产物版本、许可、署名、获准用途及证据说明。未知版本不能按旧格式猜测。 |
| `sourceBinding` | `analysisId/clipKey/revisionId`、动作范围、原片已存在的内容标识（上游要求时沿用其源摘要）、源流、PTS `timeBase`、显示时间偏移、已校验的时钟类型。归属、修订或源文件变化须重新核对，旧包留在原绑定。 |
| `coordinates`、`assets` | 原坐标系和单位、轴变换、范围和校准误差。记录相对文件名、类型、大小、上游完整性凭据、GLB 时钟和有效段。只允许包内文件，限压缩后及解压后大小、数组维度、顶点与材质数。拒绝路径越界、外链／外部纹理、不支持的 glTF 扩展及可执行内容。NPZ 禁用 pickle。 |
| `clock` | `frames[f] → exposure[j] → samples[u]`、PTS、`seekSec`、物理秒、重复和缺口。验证索引范围、时钟成对长度、PTS 单调或明确重复、物理时间有限且严格递增、范围与视频实帧一致，并交叉对照 CSV/NPZ/GLB 时钟。 |
| `stages`、`observations`、`displaySegments` | 按来源保存阶段，附 `f/j/u`、有效段和原因。指标只出筛选后的 `{quantity, unit, u, value, state, evidenceRef}`，未知 `value=null`。几何分别标 `estimated`、`display_only`、`missing`，用独立的段和遮罩约束 GLB 游标。 |

适配器先在开发机运行。上游 `examples/analyze.py` 可用 Python 3.11＋NumPy 读已有导出，`run.py verify` 的轻量导出环境另外依赖 SciPy、OpenCV、ezc3d、PyAV 等。冻结重导出 `refresh` 本身也会带入 PyTorch。IceBuddy NAS 不依赖上述环境，只接收离线转换器输出的小型清单、筛选数据、GLB 与关键帧。家长用现有权限确认挂接，先读入临时目标，校验全部产物后一次性登记，按数据包版本去重。播放器只有只读接口。上传中断时旧记录可用，重试不改历史课或现有教练报告。[上游复用说明](https://github.com/RinkScienceLab/RinkSpace/blob/b10fd4e9dbb5652f6fcd597eb551524332908a17/docs/REUSE.md)

RinkSpace 原创代码 MIT。模型、训练权重、节目数据和网页艺术资产的条款分开。Multi-HMR 2 受非商业条件约束，DINOv3 有用途和致谢限制，Anny 的代码和网格适用各自许可，部分检测模型独立授权。官方节目派生包限非商业研究和个人查看，需要标注 RinkSpace／RinkScience Lab、节目 ID、版本并保留 T1–T4 证据说明。PoC 用自制场地和骨架的合成包，新增真实样本时须有明确素材授权和允许本项目使用的产物许可。官方代码、模型和样例全部按实际使用路径登记。[LICENSE](https://github.com/RinkScienceLab/RinkSpace/blob/b10fd4e9dbb5652f6fcd597eb551524332908a17/LICENSE.md) · [NOTICES](https://github.com/RinkScienceLab/RinkSpace/blob/b10fd4e9dbb5652f6fcd597eb551524332908a17/docs/NOTICES.md) · [数据许可](https://rinksciencelab.org/about/#licensing)

### P2 · 未来独立计算节点

仅规划家庭 PC 上的独立离线短片任务。上游复用文档记录 Windows、Python 3.11、CUDA 12.8 和 RTX 5070 Ti 16 GB。需求中约 79 分钟是完整节目参考值，交接时须附实际命令和上游计时出处，不能拿来估算 NAS 或家庭短片。完整求解涉及 `model-lock.json` 的 13 个第三方文件、可合法使用的原片和专用冰刀 `blade_full_{124,329,647}.pt`。冰刀权重未随源码分发，锁文件也无下载地址和许可承诺。上游重训参考权重需要未公开的绑定原片；自有素材须再做标注和独立验证。还需确认机位、场地标定、画幅、鞋刀可见度、运动员泛化、显存、人工建模时间和模型用途许可。

未来 worker 可按任务登记 `queued/running/succeeded/failed/cancelled`，支持取消、超时、限量排队、重试、磁盘配额与产物校验和。只将完成并被允许的产物异步送给 NAS，通过 P1 同一契约挂接。将超时、权重缺失、许可不足和校准失败写进可读状态。家庭普通分析独立运行。本轮只规划，不在 NAS 安装或运行 RinkSpace、CUDA、PyTorch、SAM、ViTPose 或新的重型服务。

## 4. 家庭界面与资源加载

| View | 入口和阅读顺序 | 交互和权限 |
| --- | --- | --- |
| 儿童 | 今日的「看我的视频」或成长相册 → 简版回看 → 视频旁的「看参考动作」，有家长指定才出现。成长相册用现有记录。 | 大字、大播放键，默认穿衣或简洁骨架，先看自己的画面。参考侧优先给播放、慢速、前／侧／后和短阶段词。练习提示沿用已确认内容，禁止公开排名和自动评分。 |
| 陪练长辈 | 今日 → 回看视频 → 选一段。可从已分享的课次打开原视频，沿用简版 `/watch/:id`。对应视频上最多再点一次「看参考动作」。上传沿用今日 → 选视频 → 保存。 | 原视频入口最多三步。用大字和宽按钮，保留原有视频状态及成功反馈。课次入口沿用已有课次链接和权限，简版不开放家长功能。 |
| 家长 | 片库、课次或成长已有链接 → `/analysis/:id` → 原视频／参考动作／空间复盘。先在当前动作范围内对照，再用现有「教练重点／怎么练／看证据」看已有建议及证据。 | 视频默认可见。390px 这类窄屏在同一区域切换，保存实际视频位置和动作范围。iPad 横屏及宽屏可并排，只有一个 WebGL canvas，保留一个播放器。标明「原片秒」和「参考秒」，空间入口仅在有对应数据时出现。 |

家长指定参考动作按 `{skaterId, analysisId, clipKey, revisionId, actionId}` 保存。优先附到已有练习／动作范围结构，先检查现有写入是否有服务器 PIN 与归属校验。必要时用小型独立绑定记录，复用权限，原历史结构保持兼容。同一个编辑入口支持更换与撤回，更新成功后同步三种 View。切档案、View、退出、切修订和深链导航都重新计算可见范围、清除过期状态和未完成请求。没有选定动作时显示「还没有参考动作」；有已选动作但图鉴未覆盖时明确显示未支持。弱网的「看阶段图」、设备无 WebGL 的「看关键帧」、缺时间证据的「这段不能定位」都放在相应内容区。

使用现有配色和按钮、卡片、段落间距。首次打开只见所需控件。点按区至少 44 CSS px，键盘可操作拖条、阶段和视角，文本及线型一起说明缺失区间。互动使用 150–250ms 过渡，减少动态效果时停用非必要位移和自动镜头移动。三维打开前不初始化渲染器；暂停时按输入重绘。离开视口或页面后台停帧，关闭面板或销毁路由时取消请求、监听器和动画，释放纹理、几何、材质和 WebGL 上下文。遇 `webglcontextlost` 保留当前阶段和原视频，转用阶段图或二维。提供可点的恢复入口。

### 拟改文件和复用边界

| 阶段 | 现有文件入口 | 候选新增件与依赖 |
| --- | --- | --- |
| 单动作至五项 | `frontend/family-studio/{workspace,player,family-views,family-ui}.tsx`、现有 CSS 与 `vite.config.mjs`。先用隔离开发入口试一个动作。 | `frontend/family-studio/motion/` 下的面板、参考目录和共享视图；`tools/motion-review/` 下可重跑的提取／对照脚本；本地静态参考包及许可清单。按需 `import()` 一份 `three`＋GLTFLoader，锁版本并记 MIT。二维与静帧无三维依赖。 |
| P0 | `clip-tools.tsx`、`src/selfuse/ClipReview.tsx`、`src/media/{types,useMediaController}.ts`。考虑复用 `FilmTrack` 的游标和区间交互。 | 轨迹面板和短的只读数据适配层。待核对已上线复盘响应后，再决定是否需要新增 API。形状和点选用 SVG／浏览器现成控件。 |
| P1 | 既有受保护分析路由及分发、家庭试用的挂载配置、`StudioPlayer`。 | 开发机导入器加程序包和站点包各自的版本读取器；NAS 端仅挂接清单和保护资源读取。前端复用单一三维渲染器、阶段按钮与图例。导入器按实际需要保留 NumPy 等开发机依赖。 |

共享同源参考清单与组件，媒体时钟只管原视频及空间复盘。`React.lazy` 从明确用户入口加载 3D，解码、轨迹结果和模型资产按可见面板并行取用。状态按复盘范围保存，同一资源加载请求去重。逐帧位置优先用渲染引用和播放器事件，React 只更新有意义的阶段及控件。PoC 用完整的低多边形小模型与普通材质先测；超出预算再比较 `EXT_meshopt_compression`、KTX2 或缩纹理的总下载成本及 iOS 解码开销。只在净收益时带入一个对应解码器，和 three.js 一起本地打包，无 CDN 请求。

技能使用范围为现有 Studio 的组件和内容流审计（frontend-app-builder）、动态加载和播放器更新（react-best-practices）、登录页浏览器检查及后续交互检查（frontend-testing-debugging、playwright-interactive）。真实数据图只用在 P0/P1 轨迹、时间和缺失状态（data-visualization）。本机命令和已装技能目录未找到 pstack，本计划的文件影响范围、可执行验收和阶段决策在本文给出。

## 5. NAS、PWA 和拟议预算

- 公开且获准分发的五项参考素材放在 IceBuddy 同源版本路径，例如 `/motion/reference/v1/<asset-version>/…`，版本文件可以长缓存。小目录、入口、`sw.js` 保持可检查更新。阶段图首选小 WebP，提供尺寸和文本。旧版本静态产物至少保留一个发布周期，以便之前打开的页面和版本回切还能取到旧资源。无效模型路径应返回 `404`，GLB MIME 与压缩类型要实测。
- 私人 P0/P1 清单、几何、阶段图和扩展数据走受保护 `/api/`，返回 `Cache-Control: private, no-store`。保留视频 `Range` 和 `206` 行为。Service Worker 仅处理明确允许的公共资源，一期还可只用浏览器对版本化公共文件的 HTTP 缓存。旧标签页打开期间，上传或复盘中的更新交给下次导航。检查更新、清缓存、退出时不清掉当前练习、旧报告、视频和档案。单独确认家庭可信 HTTPS 的入口配置，使用原登录与家长 PIN。没有外部服务、外部 CDN、外发视频或新账号。
- NAS 按当前 Web 服务提供静态文件及已授权文件读取。临时导入目录和私人结果目录分开，记录结果 ID、体积与保留策略。起步提议每家庭最多 500 MiB 或 100 个预计算短片，先达到者限制后续导入，现有原视频不计入新配额。放开前用实际家庭短片算占用。只在开发机解码转换、产出静帧和压缩包。

| 量什么 | 拟议通过线 | 怎样量 |
| --- | --- | --- |
| 首页、普通上传／分析查看 | 首页无图鉴／3D 请求，开功能前后首屏 gzip JS 增量 ≤20 KiB。关键路由 LCP 中位数增加 ≤100 ms，原视频开播 p95 增加 ≤150 ms。 | 同一 NAS、同一素材和客户机，对基线和候选版冷、热各 10 次，报告设备／网络、p50、p95 和请求清单。取同一口的隔离对照。 |
| Booca 首次打开 | 运行时和首项模型／动作合计传输 ≤1.2 MiB，共用低模 ≤500 KiB，四项后续动作各 ≤250 KiB，首张阶段图 ≤120 KiB。家庭 Wi-Fi 冷开 p95 ≤2.5 秒，5 Mbps／80 ms 条件 p95 ≤4 秒到首个可操作画面或阶段图。 | 从点击到可播放的首帧或可操作阶段图计时，各自报出。记录实际压缩方式、网格大小、触摸控制与缓存状态。 |
| P0／P1 短片 | P0 单动作轨迹响应 ≤128 KiB。P1 15 秒样例的 GLB＋时钟＋筛选内容 ≤3 MiB；5 Mbps 时优先 2 秒内给关键帧或二维，家庭 Wi-Fi 3D 首可用画面 p95 ≤3 秒。 | 个别请求体积、端到端时间按阶段分别量。较长片按范围切块，验证切块边界不重叠或跳时。 |
| 浏览器资源 | 低端参考设备 3D 播放 30 秒中位帧率 ≥30 FPS；三维页打开相对原视频的页面内存增量 ≤100 MiB。进出三维 10 次，稳定后的增量 ≤15 MiB；后台无持续帧循环。 | 记录 Chrome／Safari 性能工具读数和页面帧间隔，能测 GPU 时另报。观察视频同时播放的掉帧和热机情况。达不到线则试低 DPR、材质简化或二维／关键帧。 |
| NAS 增量 | 2 客户端同时看相同参考／两个短复盘，服务增加 CPU ≤10 个百分点、进程与容器 RSS 增量 ≤100 MiB，原视频 `Range` p95 加时 ≤150 ms。空闲测 5 分钟、并发播放测 5 分钟。 | 相同时间窗口记录 NAS 型号、CPU、内存、容器统计、响应时间及吞吐。脱离推理队列与正在转码任务采样，再单独量一次同普通分析并存的情况。 |

预算是原型决策依据，将测得结果并入交接。若主屏、实机或 NAS 某项未实测，保留该项状态，现有服务继续按原有入口运行。

## 6. 测试矩阵与版本回切

| 检查 | 输入或动作 | 通过证据 |
| --- | --- | --- |
| Axel 单项与五项完整性 | 对照上游相同阶段，查各项 ID、帧数、完整时长、根位移、双脚、相机角度、骨骼、末帧。检查正常穿着或简洁骨架、慢速、拖动和来源。 | 每项有实际浏览器记录和阶段对照。每次打开只下载指定动作和共用资源，五项互不替代，未知动作无自动映射。 |
| P0 时间与缺口 | 合成 VFR 原片，给帧编号，设置非零 PTS、旋转元数据、遮挡、坏髋点、身份切换、移动机位、无可跳秒、旧修订。 | 视频→点位、轨迹→视频、阶段→视频、区间循环都回到正确画面，落在所标的源显示帧内。缺口断线，无跨段速度，未知阶段不可跳，换画质保留正确位置。 |
| P1 时钟、来源和导入 | 合成 `f=[0,1,2,3]`、`j=[0,0,1,2]`、`u=[0,2,3]`，其中 `u=1` 无曝光。另加一组镜头复用同一 `u`、非零 PTS 及非均匀物理时间。两种筛选格式各造开放、关闭、空值、未知。修改源绑定、轴、单位、文件名、包版本、指标表或请求权限，试中断重试。 | 重复帧和重叠镜头对到正确样本，公共阶段与视频及三维同时定位，GLB 读出的已标轴点与预期匹配。未知段只呈现合规预览，错误包无半份结果。导入同一包两次给同一结果。 |
| 权限和本地隐私 | 三个 View、退出、切档案、未登录、错误 PIN、不同档案的深链和 Range、直接资源 URL、公开缓存查看。查现有普通视频／报告和新导入权限。 | 后端执行已有家长／家庭限制；前端切换不会继续呈现上一档案。跨家庭和匿名按指定端口应拒绝。新功能没有第三方请求、儿童内容不进 Cache Storage 或公共静态路径。 |
| 既有家庭功能 | 今日练习、片库视频、原有动作分析与修订、历史报告、成长比对、备注、长辈普通上传、家长 PIN。 | 用 `checks/family.cjs`、`checks/consent.cjs`、`checks/collaboration.cjs` 选相关流程，再在隔离环境做一次真实普通上传。上传、播放、家长选参考、退出再开可见正确记录。测试素材有授权。 |
| 移动与无障碍 | 桌面 Chrome／Safari 模拟 320、390、430px，iPad 横竖屏；然后用真实 iPhone、iPad Safari 添加主屏，在家庭 HTTPS PWA 试登录、视频、两种 3D 和退出恢复。验证浅／深色、缩放、大字、键盘与减少动效。 | 截图与界面位置记录含主要控件，手指好点且无横向溢出。实体设备注明型号、系统、浏览器和启动方式。模拟器与桌面模拟结果单列。 |
| 缓存升级与设备故障 | v7→候选→旧版本；旧标签页、正在上传、后台恢复、断网、5 Mbps／80 ms、无 WebGL、掉 WebGL、GPU 挂起、模型返回 404、过期公共资产。 | 首页和原视频工作，上传与当前练习没有被刷新打断，模型失败能打开静帧或已存二维。离线明确说明可用范围。版本恢复后核对原课、视频和报告仍可读。 |
| NAS 及性能 | 同一隔离端口按上表预算跑冷／热、两客户端、低端设备、iPhone／iPad 与普通视频回归。 | 交接附浏览器录屏、请求记录、容器统计和数据开销。每项标记「实测通过」「实测未通过」或「未测」。 |

可复用的代码检查入口是 `npm --prefix frontend run test -- src/media src/selfuse/ClipReview.test.tsx`，按实际改动缩小文件范围；Studio 在隔离工作树运行 `npm --prefix frontend/family-studio run build`，再复用 `frontend/family-studio/check-browser.py` 或 Playwright 指定设备、请求和控件检查。先检查普通播放、旧复盘和隐私接口，再测新路径。新增样例只覆盖现有检查漏掉的帧映射、未知数据、两种筛选表和权限。计划阶段没有运行构建、导出、模型准确性或性能验收。

上线前记录旧镜像 ID、Compose／挂载、旧静态版本和数据库路径。在获准的隔离位置以一致快照方式备份数据库（SQLite 含 WAL 一致性）、私人媒体、报告、设置和当前练习，查备份能在隔离口恢复。预计算结果独立存放。新功能先可关闭，遇视频或权限回归就停用入口并切回上一镜像与静态目录。优先让旧版读原数据，只有实际数据损坏且获准才用备份恢复。保留两版资源和试用端口证据，恢复后查登录、已有视频 Range、旧课、成长和今日练习。镜像回切之外的数据恢复、删除和上线分别审批。

## 7. DSH 逐步执行清单

1. **批准 Axel 开工后**，读根 `AGENTS.md`，从本计划 SHA 开隔离工作树，记录分支、已有 diff、依赖与目标端口。保留当前工作区。把 Booca 和 RinkSpace 固定到表中 SHA，复核上游文件和具体许可；将源码快照、版号和资源清单放在 DSH 的隔离交接目录。核对正式与试用入口的真实部署来源、认证及 HTTPS 能力，先用虚构档案与本机样例。未经批准不上 NAS。
2. **单动作原型。** 在开发机提取 `ek_axel` 和最小骨架，逐步核对姿态、鞋刀、时钟、阶段和许可。`tools/motion-review/` 放可重复的转换入口和参数，工作树中只加入需要的组件和版本化资源。用现有 Studio 隔离入口跑前／侧／后、播放、慢放、拖动、骨架和静帧。提交给家长看可操作原型、原版对照、下载体积和署名。**家长批准画面体验、许可清单和原型预算后，才扩展五项。**
3. **五项动作及家庭入口。** 复用同一时间条和渲染器，添加其余四项，验证家长指定、长辈三步回看和儿童只见已选参考。交五项映射、阶段图、依赖大小、未知动作和版本升级记录。**批准五项体验及影响范围后，才进入 P0。**
4. **P0 二维。** 按当前试用实际返回字段核对动作范围、修订、双髋和时间质量，先做图像空间断段。补合成 VFR、缺帧与移动相机样例，检查实际播放器、各 View 样式、权限和旧片。校准版另需提供机位标定、误差证据和许可。**批准 P0 可用范围及已验证样例后，才进入 P1。**
5. **P1 预计算。** 开发机做两种版本适配器。先用合成包验证资产、时钟、轴、遮罩和两套筛选。真实素材须单独确认授权、数据用途和可见档案。接入同一播放器、现有权限和可关闭的复盘入口，给出配额、落盘与更新失败处理。**批准 P1 样例、实机证据和权限后，才申请 NAS 试用发布。**
6. **发布按环境批准。** 家长批准目标试用端口、数据范围、恢复方式后，DSH 用已确认的现有构建和部署流程，先演练恢复，再在隔离试用交接。按矩阵完成 iPhone／iPad 与 NAS 实测。正式发布另批，正式端口不接测试镜像。任何清理镜像、删文件或恢复正式数据都另获明确授权。交接附镜像／Git 标识、测试入口、许可清单、大小表、实测日志和回切命令。
7. **P2 只立任务。** 交硬件、权重、许可证、输入质量和人力成本调查清单。若之后批准，先用合法的自有短片验证 GPU 投入、离线任务生命周期与同步协议，沿用 P1 的存储和权限。

本轮完成了源码与只读服务调查。后续要补的是 Booca 站点交互与导出的一致性、导出后阶段对照和逐资产发布清单，RinkSpace 合成包映射和坐标验证，以及家庭实机与 NAS 性能。当前未给任何原型或实施阶段判定通过。
