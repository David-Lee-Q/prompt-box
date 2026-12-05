# Changelog

## v2.3.4 (2026-12-05)

### 修复

- 修复移动端保存提示词后自动云端备份被中转代理拦截（403）的问题：同步请求体改用 gzip 压缩后传输（体积约为原来的 1/5，且内容不可被明文检查），后端自动解压；不支持压缩的浏览器自动回退为明文传输
- 云端请求失败时自动上报原始响应到同步后端用于排查（debug capture），不展示、不影响使用

## v2.3.3 (2026-12-04)

### 修复

- 修复「云端自动备份」遇到云端冲突（409）时直接暂停、之后不再自动推送的问题：现在会自动拉取云端、合并其他设备新增的提示词/场景/版本到本地，并强制推送本次改动，保证两边数据都不丢、备份不中断
- 提示词回滚、删除历史版本、切换版本保护开关等操作也会触发自动云端备份

## v2.3.2 (2026-12-04)

### 云端自动备份

- 提示词/场景发生修改、新增、删除（含标签、场景归属变更）后，自动同步到云端备份（800ms 防抖，与手动同步共用同一套推送逻辑）
- 自动备份前先校验云端登录态：失效或未登录时弹窗提示，可一键跳转「数据管理」重新登录；重新登录后自动补推最新数据
- 云端存在比本地上次同步更新的数据时，自动备份暂停并提示（避免覆盖其他设备改动），在「数据管理」手动同步后自动恢复
- 云端不可达等失败场景以 toast 提示，不影响本地操作

### 修复

- 修复登录后从云端自动恢复数据时未记录「上次同步时间」，导致该设备首次推送（手动或自动）报云端冲突（409）的问题
- 修复云端登录态过期时把同步基准一并清除，重新登录后推送仍报冲突的问题（过期仅清凭据，保留同步基准；切换账号退出仍全清）

### 编辑体验

- 新建提示词保存后同样自动回到提示词列表页（此前进入新提示词详情页）

## v2.3.1 (2026-09-01)

### 品牌与技能导入

- 应用名称改为中文「AI提示词管理器」（页面标题、顶栏、登录页、PWA/扩展 manifest、README）
- 新建提示词支持上传技能文件（.zip 技能包 / SKILL.md），自动解析技能名称与描述填入表单，正文作为提示词内容
- 提示词新增「描述」字段并展示在卡片上（优先于内容摘要）；技能解析优先采用中文命名（正文一级标题 / frontmatter），名称与描述须为中文，否则阻止保存并提示

### 编辑体验

- 技能文件上传按钮改为蓝色主色
- 提示词详情页保存按钮在内容未修改时置灰不可点，对名称/描述/内容做实质修改后变蓝可点击（Ctrl+S 同步受此约束）
- 详情页保存提示词后自动返回列表页（场景切换等其他操作不受影响）

### Web 快捷入口

- Web 端新增顶部居中悬浮「按住，拖进书签栏」按钮：拖拽到浏览器书签栏即可创建「AI提示词管理器」首页快捷书签（仅 Web 端，浏览器扩展不含）；按钮颜色跟随主题主色，触屏设备可点击按钮复制地址后手动建书签；拖拽出现「向上拖👆」引导气泡，安装后自动隐藏

### 移动端体验

- 全局悬浮"+"新建按钮（右下角，适配安全区）
- 未选场景新建时弹出场景选择对话框，选中后直达该场景新建页
- 场景抽屉点选后自动收起；移动端场景操作按钮常驻可见，规避触屏粘滞 hover 误触

### 修复

- HTML 预览中 `<script>` 块与 HTML 注释之前会整段消失（DOMPurify 删除 script 标签、Markdown 渲染器丢弃注释节点），现预览时 script 自动转为可见的 HTML 代码块（原文完整保留、不执行），注释转为可见文本；围栏内的代码示例保持原样，源码视图不受影响
- 技能提示词 HTML 预览修复：正文开头的 YAML frontmatter 之前被当普通 Markdown 渲染（`---` 变隐形分隔线、`name:`/`description:` 行糊成一段），现预览时自动转为两列表格展示；嵌套结构（如 arguments）保留为 YAML 代码块，Markdown 源码视图保留原始内容
- AI 连接失败提示清洗：服务端返回非 JSON 错误响应（如 nginx HTML 错误页）时显示可读消息，替代原始 HTML 堆栈
- 修复非扩展环境下「测试连接」点击无反应的问题（chrome 全局未定义导致异常中断）

### 文档与版本

- README 更新至 v2.3（功能特性、项目结构、部署说明）
- 版本号对齐（package.json / 扩展 manifest / 前端状态栏版本）

---

## v2.3.0 (2026-08-29)

### 云端同步

- 账号体系：注册/登录，本地账号仅当前设备有效，云端账号跨设备登录
- 新设备用同一云端账号登录且本地为空时自动恢复云端数据
- 数据管理页（`/data`）：本地统计、全量 JSON 备份/导入、同步到云端/从云端恢复、云端更新时间
- 冲突处理：Last-Write-Wins，云端存在更新版本时覆盖需人工确认
- 零依赖同步后端（Node 原生 HTTP，JSON 文件存储，`SYNC_PORT` 可配），`pnpm dev` 并发拉起前端 + 后端
- 无同步后端时自动降级为纯本地模式

### 修复

- 数据管理页切换页面焦点后自动刷新云端状态
- 统一登录认证：本地账号登录失败时回退云端账号登录

---

## v2.2.1 (2026-06-26)

### 修复

- Tab 键在提示词编辑器中改为光标处插入缩进，而非始终在行首缩进（自定义 `smartTab` 键绑定）

---

## v2.2.0 (2026-06-13)

### 安全加固

- `host_permissions` 从 `<all_urls>` 收缩为 13 个具体域名，自定义 API 域名动态申请
- 快照从 localStorage 迁移至 IndexedDB（Dexie v3），含旧数据自动迁移
- Content Script 消息增加 `sender.id` 校验

### 插入可靠性重写

- Content Script 使用 MutationObserver 等待动态输入框（替代一次性 querySelector）
- Service Worker 监听 CONTENT_SCRIPT_READY 信号，维护就绪状态表
- `chrome.tabs.onUpdated` 替代固定延时等待，已有标签页强制导航到聊天 URL
- Shadow DOM 递归搜索 + 启发式定位（底部最大可见元素）
- 输入事件改用 `InputEvent('insertText', composed: true)` 兼容 React 合成事件

### AI 模型管理增强

- Provider Pool 替代全局单例，支持多 Provider 并行调用
- 统一 `AIError` 错误类型，用户友好错误提示
- testConnection 内置 20s 超时，`savePrompt` 校验 sceneId 有效性
- thinkFilter 扩展至 13 条规则，覆盖未闭合标签
- Anthropic SDK 添加 `thinking: disabled` 从源头禁思考输出
- 流中断时返回已累积内容（非空时）

### 健壮性改进

- `useKeyboardShortcuts` 改为 ref 模式，消除每帧重注册
- `savePrompt` 内容不变时不写 DB 不生成版本
- deleteVersion 添加 Dexie 事务保护，PromptCard 消除 N+1 查询
- 多 Tab 状态同步（storage 事件 + visibilitychange）
- 快照创建加锁防止多窗口并发
- `parseCandidates` 多策略分割适配不同模型输出格式

### 功能改进

- AI 设置对话框滚动优化 + 编辑区表单视觉区分
- 提示词编辑框支持拖拽调整高度（120-1200px）
- 标签推荐移至标签行内单行展示
- API Key 输入框密码可视切换
- 场景删除确认逻辑修正（按场景过滤 prompts 而非全局判断）
- 只读版本显示更新说明
- CodeMirror 字体调大至 14px

### 安全修复

- 移除 `console.log` 暴露 API URL
- 13 个 host_permissions 域名替换 `<all_urls>`
- 测试连接前动态域名权限申请

### 技术变更

- TypeScript target 升级至 ES2021，lib 同步
- 删除未使用死代码（useAIStream、maxTokens/temperature）
- `.dockerignore` 减少 Docker 构建上下文
- Nginx 添加 HSTS/CSP/Permissions-Policy 安全头
- E2E 测试从 41 扩展到 46 个，新增回归测试套件
- 3 轮四路并行专家代码审查 + 安全审查，修复 50+ 项问题

---

## v2.1.0 (2026-06-11)

### Chrome 扩展支持

- 点击扩展图标打开 960×720 独立窗口（单例聚焦）
- 扩展环境 API 直连（`host_permissions` 绕过 CORS，无需代理）
- 双构建命令：`pnpm build`（Web）+ `pnpm build:ext`（扩展），产物隔离
- 搜索框自适应：宽屏内嵌搜索栏，窄屏图标 + 下拉面板
- 扩展图标 16/32/48/128 四尺寸 PNG（SVG 生成脚本）

### 修复

- 主题切换时 CodeMirror 编辑框实时跟随（事件驱动 `useTheme`）
- 深色模式边框对比度优化（`--border` 17.5% → 28%）
- 快捷键空值保护（`e.key || ''`）

### 技术变更

- 新增 `src/utils/env.ts` — 环境检测（`isExtension` / `shouldUseProxy`）
- 新增 `src/hooks/use-theme.ts` — 事件驱动主题同步（CustomEvent）
- 新增 `public-ext/` — 扩展静态资源（manifest、icons、sw.js、theme-init.js）
- 新增 `src/sidepanel.tsx` / `src/options.tsx` — 扩展 TSX 入口
- 新增 `scripts/generate-icons.mjs` — SVG → PNG 图标生成
- `src/App.tsx` 条件路由（HashRouter/BrowserRouter）
- `vite.config.ts` 双模式构建（`mode === 'extension'`）

---

## v2.0.0 (2026-06-10)

### 新增功能

#### AI 辅助
- **多 Provider 配置**：支持 OpenAI 兼容和 Anthropic 兼容 API，可配置多个 Provider 并切换
- **AI 提示词生成**：根据需求描述自动生成 2-3 个候选方案，支持采纳和编辑
- **AI 提示词优化**：6 种快捷预设（提取变量/更具体/更简洁/丰富约束/强化角色/优化结构）+ 5 维度质量诊断联动，流式展示 diff 结果
- **质量分析引擎**：纯本地 5 维度诊断引擎（明确性 30%、可操作性 25%、Token 效率 20%、可读性 15%、安全性 10%），加权评分 + 优先级建议
- **单模型测试**：流式运行提示词，输出保存到版本记录，支持评分
- **多模型对比**：并行运行多个 Provider，对比延迟和输出结果
- **Think 块过滤**：自动过滤 DeepSeek R1 (`<\think>`)、Claude (`<thinking>`)、通用 (`[THINKING]`/`【思考】`) 等 5 种推理标签

#### 变量模板
- `{{name}}` 语法支持 6 种变量类型：text / textarea / number / boolean / select
- 类型感知的表单控件（number 带 min/max、select 下拉选项、boolean 复选框）
- `{{name:number:1,100}}` / `{{lang:select:英文,日文}}` 等内联类型标注语法
- 实时模板渲染预览 + 一键复制渲染结果

#### 版本管理增强
- 点击版本卡片预览历史内容（只读模式，带"返回当前版本"横幅）
- 版本选中态高亮（区别于"当前版本"样式）

#### 多视图切换
- 卡片视图（响应式网格，1/2/3 列）
- 表格视图（可排序列：名称/版本/更新时间，内容预览，标签列）
- 视图偏好持久化到 localStorage

#### 标签增强
- 保存后自动推荐标签（基于关键词匹配 + 已有标签复用）
- 推荐标签可选择性应用，5 秒自动消失

#### 数据管理
- 搜索历史（localStorage 保存最近 10 条，可清除）
- 提示词按场景、标签、日期范围组合筛选
- 每日自动快照上限 3 份

### 修复

- 质量分析引擎：修复中文 `\b` 正则边界问题（JS 不认中文为 `\w`），重写所有 specificity/hasSteps/hasIOBoundary/hasEdgeCases 检测
- 质量分析：移除 `应该`（实为指令非模糊）、`需要`（过于宽泛）等误判关键词
- 质量分析：收紧角色定义检测（移除宽泛的 `作为`/`角色`/`身份`）
- 质量分析：修复 `hasSteps` 中文顿号格式不检测的问题（`1、步骤一`）
- 质量分析：修复 `hasIOBoundary` 单行 I/O 定义不检测的问题
- 质量分析：修复 `savedChars` 算术错误（10 处）
- 质量分析：CJK 长句阈值从 40 提升至 80
- 质量分析：注入检测扣分加上限（50），PII 正则加 `\b`，IP 正则做八位组校验
- AI 优化：重写 system prompt 从机械关键词堆砌改为原则引导 + 诊断参考
- AI 优化：维度勾选/取消时自动注入/清除 findings 到指令输入框
- 表视图：收藏操作不改变排序位置（移除 `updatedAt` 更新）
- Logo 点击返回首页时清除场景筛选

### 技术变更

- 新增 `src/services/promptAnalyzer.ts` — 553 行 5 维度质量分析引擎
- 新增 `src/services/ai/` — AI Provider 抽象层（OpenAI/Anthropic）+ Think 过滤 + CORS 代理
- 新增 `src/store/settingsStore.ts` — AI 设置独立 Store + 3 种旧格式迁移
- 新增 `src/components/ai/` — 14 个 AI 相关组件
- 新增 `src/components/settings/` — AI 设置对话框
- 新增 `src/hooks/useVariables.ts` — 变量提取 + 模板渲染
- 新增 `src/hooks/use-toast.ts` — Toast 通知系统
- 新增 `src/utils/variables.ts` — 类型感知变量解析
- 状态管理从单 Store 拆分为 `useAppStore` + `settingsStore`
- 92 项单元测试（+63 from v1.0.0）
- 4 套 Playwright E2E 测试（35 项）
- Docker 构建（node:22-alpine）+ 容器固定名 + 端口 8082
- 状态栏添加版本号（v2.0.0）+ Builder 署名（dorstar）
- 新增 `docs/chrome-extension-migration-plan.md` — Chrome 扩展改造规划

---

## v1.0.0 (2026-05-14)

### 初始版本

- 场景 CRUD（颜色标记、排序）
- 提示词 CRUD（CodeMirror 6 编辑器、标签、收藏、备注）
- 版本管理（自动 patch 递增、内容未变不生成版本、回滚、保护/删除、diff 对比）
- 标签系统（自动补全、筛选）
- 搜索（名称+内容模糊搜索、关键词高亮）
- 导入导出（全量/场景/提示词三级、JSON 格式、冲突检测三种策略）
- 数据安全（每日快照、存储监控、导出提醒）
- 暗色模式 + 响应式布局 + PWA
- 键盘快捷键（Ctrl+S/F/E/D）
- 草稿自动保存（30s 定时 + beforeunload）
