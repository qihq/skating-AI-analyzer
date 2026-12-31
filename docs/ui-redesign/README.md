# IceBuddy 家庭复盘

2026-12-31　｜　本机 v2　｜　[导航与设置收敛](09-ui-refresh.md)，新版已部署到家庭试用入口

**[Windows 双击启动合成演示](IceBuddy-Demo.cmd)**　·　[第二轮试用、截图与 P01 至 P14 结果](07-round2.md)　·　[三种家庭用法与动效](05-family-pwa-motion.md)

点右上角的名字切换模式。先试外婆存片，再用家长模式点「查看来源」，到「练法」采纳练习，点「发布给家人」，最后切给小朋友回看。演示 PIN 为 1234，只用合成样片，不会连接家庭服务。

家庭服务候选镜像已接入跨设备提醒，用合成片和独立数据卷验证。上面的双击演示仍使用临时数据。旧服务明确返回 404 时，「今天一起练」只在本机临时展示。

| 陪练长辈 | 小朋友 | 家长 |
|---|---|---|
| ![外婆首页](screens/round2-elder.png) | ![孩子首页](screens/round2-child.png) | ![家长首页](screens/round2-parent.png) |

[手机复盘](screens/round2-review.png) · [成长](screens/round2-growth.png) · [iPad 竖屏](screens/round2-ipad-portrait.png) · [iPad 横屏](screens/round2-ipad-landscape.png) · [桌面](screens/round2-desktop.png)

## 家长版原设计稿

**[双击打开评审页](index.html)**　·　[单独打开自适应画板](board.html#review)　·　[旧版问题和优先级](01-audit.md)

建议先点手机复盘页的 F5，再看「练法」和「证据」。然后切换「动作 2」，看看没有答案时是否清楚。最后进「成长」，看上次和这次的画面能说明什么。

## 手机主稿

![今日、视频复盘和成长记录](screens/mobile.png)

[今日](screens/01-today.png)　·　[分析](screens/02-review.png)　·　[成长](screens/03-growth.png)　·　[练法](screens/07-practice.png)　·　[证据](screens/08-evidence.png)　·　[动作 2 未评价](screens/10-second-action.png)　·　[发送前预览](screens/09-preview.png)

## 桌面与 iPad

![桌面工作台，左边看视频，右边读本动作的建议](screens/04-desktop.png)

[桌面 1440×960](screens/04-desktop.png)　·　[iPad 横屏 1180×820](screens/06-ipad-landscape.png)　·　[iPad 竖屏 820×1180](screens/05-ipad-portrait.png)

## 设计说明

| 文档 | 适合查看的内容 |
|---|---|
| [01　现有体验审计](01-audit.md) | 三次提交、十张旧版截图、入口位置、问题优先级、实际走过的路径 |
| [02　页面和使用流程](02-journeys.md) | 今日、片库、课次、成长，复盘三个页签，保留的路由、家长授权和来源 |
| [03　设计系统](03-design-system.md) | 字号、颜色、触控、横竖屏变化、异常状态和动效 |
| [04　确认后的开发计划](04-delivery-plan.md) | 组件分工、现有数据契约、功能清单、回归风险、14 组 Playwright 检查、家长试用任务 |
| [05　三种家庭用法](05-family-pwa-motion.md) | 手机主屏、权限、动效、家庭任务 |
| [06　第一轮试用和检查记录](06-family-checks.md) | 第一轮实图、合成演示、Playwright、真机待查项 |
| [07　第二轮家庭协作与复盘](07-round2.md) | 试用、前后截图、家庭提醒接口、P01 至 P14 结果与真机待查项 |
| [08　第三轮家庭服务接入](08-round3.md) | 家庭服务、PWA 升级与 NAS 交接 |
| [09　设置与导航收敛](09-ui-refresh.md) | 五项主导航、分组设置、偏好样式、可选登录页与 PWA 缓存 v7 |

## 原画板的范围

- [旧版截图](audit/01-home-phone.png)来自现有前端和合成时间码视频。新版用独立 [HTML](board.html)、[样式](board.css)、[画板状态](board.js) 排版，由 Chromium 按目标尺寸导出。无需安装依赖或连接家庭服务，保留目录结构即可打开。点击用于切换示例状态；拖动、真实播放、登录、上传、保存、发送、后台分析均未接入。
- 制作原画板时没有可调用的内置 ImageGen。冰场与人物为本地程序绘制的原创合成位图，保存在 `art/`；没有调用外部付费生图接口。标志沿用项目轮廓，图标取自已安装的 Lucide React，附[许可](art/LICENSE-lucide.txt)。人物、课次、日期、台词、时间码及判断均为示例，不含家庭视频、运动学测量或真实 AI 输出。
- 原画板在 Chromium 中检查了 320、390、680、820、1000、1180、1440 七种宽度，各看今日、分析、练法、证据、发送前预览和成长，42 个场景未发现整页横向溢出。另点击检查了 13 次状态切换，包括 F5 切页保留、动作 2 收起建议、取消预览与打开成长。画板未请求外部资源。没有在实体 iPhone、iPad 或正式家庭服务验证。
