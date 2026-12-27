# 回声广场 Echo Square

一个**开源、非商业**的多人共享场景 + 大屏互动演示：现场把大屏投出来，观众用手机打开同一个房间，把「想法 / 需求 / 找人 / 吐槽」挂到一片共同的空地上，别人可以点亮（共鸣）、认领、组队。

- 不用注册、不装 App、不收集个人信息、不收费、不设账号与付费
- 纯静态前端 + 可选的自托管 WebSocket 服务，零第三方 CDN / 字体 / 统计 / 素材
- 原创代码与原创 SVG 场景，MIT 许可，与 Wplace / r/place / Jackbox / Gather / WorkAdventure 无任何关联

> 仓库：https://github.com/gzslqw/echo-square
>
> 在线访问（GitHub Pages 已开启）：
> 大屏 `https://gzslqw.github.io/echo-square/`
> 手机端 `https://gzslqw.github.io/echo-square/phone.html`
> 条款 `https://gzslqw.github.io/echo-square/terms.html`

---

## 30 秒体验（无需任何依赖）

1. 双击打开 `index.html`（大屏页）。
2. 在同一浏览器另开一个标签页打开 `phone.html`。
3. 在手机页写一句话、选标签，点「发到广场上」。
4. 切回大屏：卡片飞入场景、进入热榜、弹幕飘过；点卡片可共鸣或认领。

这是**演示模式**：用 `BroadcastChannel` + `localStorage` 实现同源多标签实时联动，适合本机预览与快速验收。

## 跨设备联机（方案 A 的完整形态）

静态页面只能同源联动；要真正多设备同步，需要启动随仓库提供的极简 Node 同步服务：

```bash
cd server
npm install
ADMIN_TOKEN=你自己的管理口令 npm start
# 默认 http://localhost:8080 ，WebSocket 路径 /ws
```

部署到任意支持 Node 与 WebSocket 的平台（Render / Railway / 自建服务器 / 云函数容器），然后：

- 大屏：`https://<你的 Pages 域名>/echo-square/?ws=wss://<服务域名>/ws`
- 手机：在手机页点「联机设置」填入同一个 `wss://<服务域名>/ws`，或直接访问 `phone.html?ws=wss://<服务域名>/ws`

顶栏会从「演示模式」变为「联机模式」，在场人数由服务端给出真实连接数。

服务端特性：仅内存态、进程退出即清空、不落盘、不记录 IP、不打印用户内容、事件白名单、发布限流（15 秒冷却 / 每分钟 5 条）、`ADMIN_TOKEN` 控制下架与改议题、`ALLOW_ORIGIN` 可选来源白名单、`/healthz` 健康检查。

## 玩法闭环

```
发布想法 → 上墙（卡片飞入大屏、弹幕、热榜） → 共鸣（点亮、按标签聚类）
        → 认领（组队、约时间） → 落成（线下真的发生，回写成广场上的痕迹）
```

场景分为想法树、需求集市、放映角、长椅区与共鸣池，标签决定内容落到哪个区域。

## 目录结构

```
index.html          大屏页（GitHub Pages 根路径）
phone.html          手机端页（手柄）
terms.html          使用条款与隐私说明
css/style.css       全部样式
js/core.js          合规校验 + 状态机 + 同步层（demo / live 两种模式）
js/screen.js        大屏渲染
js/phone.js         手机端交互
server/server.js    自托管 WebSocket 同步服务
server/package.json 唯一依赖 ws
SECURITY.md         安全与内容处置说明
LICENSE             MIT
.nojekyll           让 GitHub Pages 正常提供静态文件
```

## 合规设计（重点）

| 风险点 | 本项目的处理 |
|---|---|
| UGC 违法违规内容 | 长度 4–140 字、敏感词、联系方式/链接/重复字符过滤、15 秒冷却与每分钟 5 条限流；大屏每张卡有举报入口；联机模式下架需 `ADMIN_TOKEN` |
| 个人信息 | 不收集姓名/手机号/身份证/位置/头像/设备指纹；仅本机存昵称与随机 cid；服务端内存态、不记录 IP、不打印内容；一键清除本机数据 |
| XSS / 注入 | 用户文本一律转义或 `textContent` 渲染，不解析 HTML、链接与图片；WS 载荷上限 4096 字节 |
| 未成年人 | 无充值、打赏、私信、陌生人匹配、排名激励；提示监护人陪同 |
| 知识产权 | 代码原创 MIT，图形原创 SVG/CSS；无任何第三方素材；明确声明与调研中提及的商业产品无关联（描述性引用） |
| 资质与运营 | 定位为开源演示、非商业、不收费、不提供网络出版服务；`terms.html` 明确境内经营性运营需自行办理 ICP、等保、内容审核制度及相应资质，开源许可不构成合规背书 |
| 推广表述 | 文案避免「最/第一/唯一/国家级」等广告法极限词与效果承诺，不引导站外交易 |

完整条款见 `terms.html`，处置流程见 `SECURITY.md`。**基础过滤只是技术辅助措施，公开运营请自行扩充词库并建立人工审核机制。**

## 发布到 GitHub

本仓库已推送至 `gzslqw/echo-square` 并开启 GitHub Pages（main 分支 / root）。如需自行复现，步骤为：

```bash
cd echo-square
git init
git add .
git commit -m "feat: echo-square 场景大屏互动演示"
git remote add origin https://github.com/gzslqw/echo-square.git
git push -u origin main
```

然后在仓库 **Settings → Pages → Build and deployment → Deploy from a branch**，选择 `main` 分支 / `/ (root)`，保存后约 1 分钟即可访问上面的地址。也可以直接在 GitHub 网页新建仓库后用「uploading an existing file」把本目录文件拖进去。

> 若要把手机端地址做成现场可扫的二维码，请用任意**离线**二维码工具对 `phone.html` 的完整 URL 生成图片，放入 `assets/` 后自行引用；本项目默认不向任何第三方二维码服务发起请求。

## 方案背景

调研结论：真正有人玩的是共享画布（Wplace，2026-11 月访问 572 万）与大屏投屏派对（Jackbox / 国内弹幕墙 SaaS），而 r/place 连续未办、Gather 转 B2B、虚拟小镇与心愿墙类无活跃规模。因此本项目采用**方案 A**：2D 俯视共享场景 + 自托管实时同步，保留「共同改一个地方」「扫码即用、手机输入大屏呈现」「一个可以走进去的地方」，把产出换成可署名、可共鸣、可认领、可落成的想法物件；广场常驻、按季换议题，避免一次性活动清零。方案 B（Three.js 3D 多人）观感更强但移动端与投屏兼容成本显著更高，暂不采用。

## 许可

MIT License，见 `LICENSE`。使用条款与隐私说明见 `terms.html`。
