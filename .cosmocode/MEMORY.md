# 用户指令记忆

本文件记录了用户的指令、偏好和教导，用于在未来的交互中提供参考。

## 格式

### 用户指令条目
用户指令条目应遵循以下格式：

[用户指令摘要]
- Date: [YYYY-MM-DD]
- Context: [提及的场景或时间]
- Instructions:
  - [用户教导或指示的内容，逐行描述]

### 项目知识条目
Agent 在任务执行过程中发现的条目应遵循以下格式：

[项目知识摘要]
- Date: [YYYY-MM-DD]
- Context: Agent 在执行 [具体任务描述] 时发现
- Category: [运维部署|构建方法|测试方法|排错调试|工作流协作|环境配置]
- Instructions:
  - [具体的知识点，逐行描述]

## 去重策略
- 添加新条目前，检查是否存在相似或相同的指令
- 若发现重复，跳过新条目或与已有条目合并
- 合并时，更新上下文或日期信息
- 这有助于避免冗余条目，保持记忆文件整洁

## 条目

[技能沉淀工作流：skills/ 目录 + 独立冒烟验证]
- Date: 2026-12-05
- Context: Agent 在沉淀「首用引导 Spotlight Tour」为可复用技能时发现（此前已有 bookmarklet-install-button、multi-device-cloud-backup 两个技能）
- Category: 工作流协作
- Instructions:
  - 仓库内 `skills/<name>/{SKILL.md, assets/}` 是技能唯一来源；创建后需把整目录复制到 `/root/.claude/skills/<name>/` 安装到运行时。SKILL.md frontmatter 需 `name` + `description`（description 用英文并带 "Use when ..." 触发句）。
  - 资产文件必须通用化（去掉项目专属逻辑，如把 shadcn 硬编码主题变量抽象成 `--tour-*` 变量层 + 默认值），SKILL.md 需覆盖：核心原理、接入步骤、主题/配置接入、行为细节、Playwright E2E 模式、注意事项（含真实踩过的坑）。
  - 沉淀前在 /tmp/opencode 独立环境冒烟验证资产：React 组件用 `/workspace/node_modules/.bin/esbuild entry.jsx --bundle --format=iife --jsx=automatic` 打包（css 自动产出同目录 bundle.css），`python3 -m http.server` 起临时端口 + playwright 脚本断言；`/tmp/opencode/node_modules` 是指向 `/workspace/node_modules` 的软链，ESM 才能解析到 playwright。

[E2E 测试方法：/tmp/opencode 独立脚本模式]
- Date: 2026-12-05
- Context: Agent 在执行「提示词/场景加密」与「书签按钮/同步差异」功能 E2E 验证时发现
- Category: 测试方法
- Instructions:
  - 仓库 `tests/` 下的 Playwright spec 是旧版（早于登录体系，不处理 AuthGuard，不能直接用）；实际可用的 E2E 是 `/tmp/opencode/` 下的独立 Node 脚本，基于 `playwright` 库 + 公共助手 `/tmp/opencode/e2e-helpers.mjs`（BASE=http://localhost:3000，`setupTestAccount` 注册一次性账号 e2e_<时间戳> 并建场景，`check/finish` 统计 PASS/FAIL，`createDialogAcceptor` 自动接受 window.confirm）。
  - 新写 E2E 时复制 `encryption-test.mjs` 这类现成脚本改：先 `setupTestAccount`，用 `dbTable(page, 'prompts'|'versions'|'scenes')` 方式直接读 IndexedDB 校验落盘数据。
  - 注意：整页刷新（page.goto）会清掉前端内存态（如会话密钥缓存），SPA 内跳转（点击）不会；断言前用 `document.body.innerText` 检查 CodeMirror 内文本（CM 会把文本拆成碎片 span，getByText 可能匹配不到）。
  - 窄屏（<768px）下「新建场景」等侧边栏按钮在抽屉里，`setupTestAccount` 会超时；只需登录态的断言用仅注册流程（填注册表单→waitForURL('/')），不建场景。
  - 模拟 HTML5 拖拽：对元素依次派发合成 `mousedown`/`dragstart`/`drag`/`dragend` 事件即可；React 中 `dragend` 是连续事件，状态更新异步，断言「已隐藏」前需 `setTimeout` 等 ~150ms。
  - 剪贴板断言：`ctx.grantPermissions(['clipboard-read','clipboard-write'], { origin: BASE })` 后 `navigator.clipboard.readText()`；`getComputedStyle` 的 height/width 是字符串（如 "32px"），比较前用 `parseFloat`。
  - 云端 API 可直接用 `page.evaluate` 内 fetch `/api/sync/*`（register/login/push 等）造数，无需走前端 UI；push 带 `force:true` 可跳过 baseUpdatedAt 冲突校验。

[版本号与 CHANGELOG 维护规范]
- Date: 2026-09-01
- Context: 用户指示「版本更新按照时间排序，今天更新的内容作为 V2.3.1」
- Category: 工作流协作
- Instructions:
  - CHANGELOG 按时间排序：最新版本在最上面，逐版本向下排列（新 → 旧）。
  - 版本条目按「工作发生日期」划分：同一天的改动归入同一版本条目，条目日期用该天日期（如 `## v2.3.1 (2026-09-01)`）。不同天的改动拆成不同版本。
  - 升版本时同步四处保持一致：`package.json` 的 `version`（驱动前端状态栏 `__APP_VERSION__`）、`public-ext/manifest.json`、`CHANGELOG.md`、`README.md` 顶部「版本：vX.Y.Z」。改完 `package.json` 后需重启 dev 服务，状态栏版本才会更新。
  - 前端状态栏版本号取自 `package.json`；README 里「（vX.Y 新增）」这类小节标注沿用次版本号（如 v2.3），不用改。

[部署拓扑：同步后端 + 前端反代]
- Date: 2026-08-29
- Context: Agent 在执行「云端同步/备份跨设备」功能开发时发现
- Category: 运维部署
- Instructions:
  - 本项目为前端（Vite/React）+ 零依赖 Node 同步后端。启动命令 `npm run dev` 由 `scripts/dev.mjs` 同时拉起两个进程：同步后端 `server/index.mjs`（监听 127.0.0.1:3001）与 Vite 前端（监听 0.0.0.0:3000）。
  - 预览环境只暴露前端端口 3000；前端通过 `vite.config.ts` 的 `server.proxy` 将 `/api/sync` 反代到 127.0.0.1:3001（符合单端口预览约束）。后端不直接对外暴露。
  - 同步数据（用户账号 + 各用户数据快照）持久化在 `server/data/sync-data.json`，该目录已加入 .gitignore，属环境本地数据，随容器保留、不随代码提交。重建/迁移环境时需另行保留此文件以保留云端账号数据。

[稳定预览地址访问方式]
- Date: 2026-08-29
- Context: Agent 在执行「云端同步/备份跨设备」功能部署验证时发现
- Category: 排错调试
- Instructions:
  - 稳定预览地址 `https://code.cosmoplat.cn/api/v1/p/{taskId}/{port}` 必须以「不带末尾斜杠」的形式访问：无斜杠时平台返回 302 跳转到真实预览（200 正常）。
  - 若手动在末尾加了 `/`（如 `.../3000/`），平台 nginx 网关会返回 400「请求错误」。这不是应用问题，自动化校验脚本测试该地址时应使用不带斜杠的形式。

[同步服务排错与数据文件维护]
- Date: 2026-08-29
- Context: Agent 在排查「账号注册没有持久化」问题时发现
- Category: 排错调试
- Instructions:
  - 同步后端会对每个请求输出日志（格式 `[sync-server] <时间> <方法> <路径> -> <状态码> user=<用户名> <耗时>`），日志位于运行 `npm run dev` 的后台终端输出文件中。排查跨设备同步/登录问题时，先读该文件确认用户设备实际发出了哪些请求、返回了什么状态码。
  - 直接修改 `server/data/sync-data.json`（重置密码、清理测试账号等）前必须先停掉 dev 服务（kill 对应后台终端），修改完成后再重新 `npm run dev` 启动；不停服务时内存中的状态会在下次写入时覆盖文件里的修改。

[单元测试运行方式与已知基线失败]
- Date: 2026-12-19
- Context: Agent 在实现「导出技能」功能运行单测时发现
- Category: 测试方法
- Instructions:
  - package.json 无 test 脚本，单测用 `npx vitest run`（在 /workspace 下执行，vitest 经 npx 缓存解析）。
  - 全量跑存在已知基线失败，非回归：tests/ 下 5 个旧 Playwright spec（phase2/regression/v2-ai/v2-p1/v2-quality-analysis）被 vitest 拾取报「test.describe() 不应在此调用」，以及 use-keyboard-shortcuts.test.ts 1 例 KeyboardEvent undefined。评估回归时以「通过数 = 基线 + 新增」为准。
