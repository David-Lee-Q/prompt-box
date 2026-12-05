---
name: multi-device-cloud-backup
description: 为本地优先（local-first）Web 应用实现「保存即备份」的多端数据备份/同步。同源免装单文件 Node 备份服务（scrypt 口令哈希 + token 会话 + JSON 文件存储 + 409 乐观锁）、前端服务层（防抖自动推送、409 自动合并修复、登录自动同名云端账号、差异确认弹窗、账号不一致保护）、单端口预览部署（vite 代理）与 Playwright E2E 验证模式。Use when another system needs multi-device backup or sync of locally-stored data (IndexedDB/localStorage) with a lightweight self-hosted cloud.
---

# 多端数据备份（local-first + 同名云端账号，跨系统复用技能）

给本地数据（IndexedDB/localStorage）提供「保存即备份、换机可恢复」的多端能力。
资产位于 `assets/`：`sync-server.mjs`（零依赖后端）、`syncService.ts`（客户端 API）、`syncDiff.ts`（通用差异计算）、`autoCloudSync.ts`（自动推送引擎）、`postLoginSync.ts`（登录后云端检查）、`SyncDiffDialog.tsx` + `sync-diff-dialog.css`（零 UI 库差异弹窗）。

## 核心设计决策（先读）

1. **本地优先**：本地库是唯一事实来源，云端只是「全量快照备份」，不引入 CRDT/OT 协同。
2. **同名账号免二次输入**：云端账号 = 本地用户名。本地登录成功后**静默**尝试用同一口令登录云端；失败（无账号/口令不一致/服务不可达）一律静默跳过。
3. **全量快照 + 服务端时间戳**：push = 整个 payload，服务端分配 `updatedAt`/`version`；冲突检测用客户端携带的 `baseUpdatedAt` 做乐观锁，不等则 409。
4. **冲突自愈**：409 → 拉取云端 → 按 id 集合把云端独有记录合并进本地 → force 重推；自愈失败才暂停自动备份并提示用户手动处理。
5. **恢复语义是 merge 不是 replace**：云端恢复本地时，同 id 以云端为准、本地独有记录保留不删除；「本地比云端新」的记录会丢本地改动，必须红色警示。
6. **云端故障永不阻塞本地**：任何云端异常（网络/401/超时）只降级提示，本地登录与使用不受影响。
7. **保存即备份**：任何数据变更调用 `requestAutoCloudSync()`，800ms 防抖后自动推送，用户无感；手动推送/恢复按钮仍保留在数据管理页。
8. **Payload 必须引用自洽**：`versions[].promptId ⊆ prompts[].id`、`prompts[].sceneId ⊆ scenes[].id`。整包替换语义下，一台设备推坏 payload 会污染云端、卡死所有设备的恢复。详见下文「Payload 引用完整性」。

## 架构总览

```mermaid
graph TD
    A["本地 IndexedDB（事实来源）"] --> B["autoCloudSync：800ms 防抖 + inFlight + paused"]
    B --> C["syncService：Bearer + gzip + SyncApiError"]
    C -->|"/api/sync/*（vite 代理）"| D["sync-server：127.0.0.1:3001 单文件 Node"]
    D --> E["data/sync-data.json（users + data 原子写）"]
    F["本地登录成功"] --> G["postLoginCloudCheck：静默同名云端登录"]
    G --> H{"云端有数据？"}
    H -->|本地空| I["静默自动恢复（换机迁移）"]
    H -->|有差异| J["SyncDiffDialog 差异确认弹窗"]
    H -->|无差异/无数据| K["静默跳过"]
    B -->|409| L["自动合并修复 + force 重推"]
    B -->|失败| M["Guard：登录弹窗 / 冲突 toast / 错误 toast"]
```

## 后端设计（`assets/sync-server.mjs`，零依赖）

技术选型：`node:http` + `node:crypto`(scrypt) + JSON 文件存储。无运行时依赖、单文件、`npm run server` 即可跑；只监听 `127.0.0.1`，公网流量一律经前端反向代理进来。

### 数据模型

```jsonc
{
  "users": { "<username>": { "salt", "passwordHash", "token", "createdAt" } },
  "data":  { "<username>": { "payload": {...}, "version": 1, "updatedAt": 1700000000000 } }
}
```

### API（前缀可改，默认 `/api/sync`）

| 方法 | 路径 | 认证 | 说明 |
|------|------|------|------|
| GET | /health | 无 | `{ok:true}` 探活 |
| POST | /register | 无 | `{username,password}`；用户名 2-32 字符、口令 ≥6；已存在 409 |
| POST | /login | 无 | 成功 `{token,username}`；失败统一 401「用户名或密码错误」 |
| GET | /status | Bearer | `{hasData, updatedAt, ...count}` |
| GET | /pull | Bearer | `{payload, updatedAt, version}`；无数据 404 |
| POST | /push | Bearer | `{payload, baseUpdatedAt, force}`；`entry.updatedAt !== baseUpdatedAt` 且非 force → 409 `{serverUpdatedAt}` |
| POST | /debug/capture | 无 | 前端失败时上报原始响应（排查中转代理拦截，best-effort） |

### 必须保留的实现要点

- scrypt + 16 字节随机 salt，比较用 `crypto.timingSafeEqual`（防时序攻击）。
- token = `randomBytes(32)` hex，长期有效；请求头 `Authorization: Bearer <token>`。
- 存储写入：先写 `<file>.<pid>.tmp` 再 `rename`（原子，防半截 JSON）。
- 请求体上限（默认 50MB）+ 可选 gzip（客户端 `X-Body-Encoding: gzip`，服务端 gunzip；降低大体积敏感内容被中转代理拦截的概率）。
- CORS `*` + OPTIONS 204（预览环境经代理时虽同源，独立部署时前端跨域也能用）。
- 每条请求记日志：`method path -> status user=X Nms`。
- push 的 payload 校验字段在文件头 `REQUIRED_PAYLOAD_FIELDS` 配置（如 `['scenes','prompts']`）。

### 安全边界（如实告知）

- 单 token 长期有效、无吊销：设备泄露后改口令不能废掉旧 token（个人备份场景的取舍）。
- 生产部署必须加 TLS；`127.0.0.1` 监听 + 反向代理是预览环境的形态。
- 单进程 JSON 存储，无并发写锁——单进程假设下够用。

## 前端服务层

### syncService（`assets/syncService.ts`）

- localStorage 三个 key（前缀可配）：`<prefix>-cloud-token`、`-cloud-username`、`-cloud-last-sync`。
- `clearCloudSession()`（用户退出云端：连同步基准一起清）vs `clearCloudAuth()`（token 失效：保留 last-sync 作重新登录后的基准）。
- `request()` 包装：自动 Bearer；字符串 body 用浏览器原生 `CompressionStream` 压缩；统一错误类型 `SyncApiError { status, serverUpdatedAt }`，**网络失败 = status 0**（区分「服务不可达」与「业务错误」，降级逻辑全靠它）。
- 失败时 best-effort 上报 `/debug/capture`。

### autoCloudSync（`assets/autoCloudSync.ts`，依赖注入）

状态机：`DEBOUNCE_MS=800` + `inFlight`（进行中）+ `pendingAfterFlight`（期间又来变更则补跑一次）+ `paused`（冲突自愈失败后暂停，手动同步/重新登录时 `resumeAutoCloudSync()` 恢复）。

流程：
1. 无本地会话或无 token → 事件 `need-login`
2. `cloudStatus()` 校验登录态 → 401 清会话 / 0 报「无法连接云端服务」
3. `collectPayload()` 收集全量 → `cloudPush(payload, lastSyncedAt, false)`
4. 成功 → `setLastSyncedAt(r.updatedAt)` + 事件 ok
5. **409** → `cloudPull()` → `mergeMissing(cloudPayload)`（把云端独有记录按 id 集合并入本地存储）→ 重新 collect → `cloudPush(..., force=true)`；成功当 ok，失败 → `paused=true` + 事件 conflict
6. 事件监听：`onAutoCloudSync(fn)`，由全局 Guard 组件消费：need-login → 登录引导弹窗（带 10 分钟抑制，防反复打扰）、conflict → 红色 toast 引导去数据管理页、error → 普通 toast

注入点（资产用工厂函数 `initAutoCloudSync(deps)`）：`hasSession()`、`collectPayload()`、`mergeMissing?(payload): Promise<boolean>`（**不提供时 409 直接暂停，绝不静默覆盖云端**——安全默认）、`reloadUI?()`。

调用点约定：所有数据变更（建/改/删/导入）后调 `requestAutoCloudSync()`。本项目共 10 处：PromptDetailPage、PromptEditor、HomePage、DataManagementPage。

### syncDiff（`assets/syncDiff.ts`，纯函数、零依赖）

```ts
computeSetDiff<T extends { id; name?; updatedAt? }>(local: T[], cloud: T[]):
  { cloudOnly, localOnly, cloudNewer: VersionPair[], localNewer: VersionPair[], isEmpty }
```

- 集合差：`cloudOnly`（恢复后新增）/ `localOnly`（保留本地，不受恢复影响）
- 共同 id 按 `updatedAt` 比：`cloudNewer` / **`localNewer`（= 恢复会丢本地改动的「损失风险」集合，UI 必须红色警示）**
- 多集合聚合用 `allDiffSetsEmpty([d1, d2, ...])`

### postLoginSync（`assets/postLoginSync.ts`，依赖注入）

`postLoginCloudCheck(deps, username, password, existingToken?)`：
1. 有 existingToken（注册云端成功的路径）直接用；否则静默 `cloudLogin` 同名账号 → `setCloudSession`
2. `cloudStatus`：无数据 → 返回
3. 本地空（`isLocalEmpty`）→ **静默直接恢复**（首次换机迁移，不打断）；`restorePayload` 返回 false（导入失败）时**降级到差异弹窗**，绝不静默吞掉
4. 有差异 → `onDiff(details, cloudUsername)` 打开差异弹窗
5. 整体 try/catch 吞掉一切异常——**云端异常永不阻塞本地登录**

## Payload 引用完整性（关键陷阱，务必保证）

全量快照 + 服务端整包替换意味着：**任意一台设备推一个引用不自洽的 payload，就会污染云端，之后所有设备恢复/导入都会被校验卡死**。必须保证 payload 自洽：

- `versions[].promptId` ⊆ `prompts[].id`
- `prompts[].sceneId` ⊆ `scenes[].id`

典型 bug（本项目真实踩过）：`collectPayload` 里 `prompts`/`scenes` 按 `userId` 过滤，但 `versions` 用 `db.versions.toArray()` 全量收集。结果被删提示词的孤儿版本、或其他账号名下的版本混进了 payload → 云端快照含「指向不存在提示词」的版本 → 任何设备 `importData` 校验失败、整体恢复被阻塞（用户看到「恢复成功」但本地仍是 0 条，因为没检查 `result.success` 就弹了成功 toast）。

**正确做法（三处 collect 都要）：**

```ts
const [scenes, prompts, allVersions] = await Promise.all([ /* ... */ ]);
// 只带上属于本批提示词的历史版本，避免孤儿版本进入云端 payload
const promptIds = new Set(prompts.map((p) => p.id));
const versions = allVersions.filter((v) => promptIds.has(v.promptId));
```

配套的两道防线：

1. **导入侧容错**（`validateImportData`）：孤儿版本**剔除并计数**（`droppedVersions`），不再让单个坏版本卡死整包导入；仅「提示词引用不存在场景」这类结构性错误才整体报错。导入成功消息里如实注明「已忽略 N 个缺少关联提示词的历史版本」。
2. **恢复侧检查 `result.success`**：`importData` 返回 `success:false` 时**不得**弹「恢复成功」、**不得** `setLastSyncedAt`（否则 409 合并被静默抑制）、**不得** `resumeAutoCloudSync`；应弹「恢复失败」并保留重试能力。换机自动恢复失败时降级到差异弹窗。
3. **409 合并侧同样要过滤**：`mergeMissing` 合并云端独有版本时，只合并 `promptId` 命中「本地已有 ∪ 本次补入」提示词的版本，防止被污染云端的孤儿版本反向灌回本地。

## 账号流与防误操作

- 本地登录成功（两条路径：本地用户匹配 / 注册）→ 立即 `await postLoginCloudCheck`。
- 数据管理页可登录/注册**任意**云端账号（备份到其他账号、迁移等）。若目标账号名 ≠ 当前本地用户名 → 弹显著红色警告（标题带风险说明，同时展示两个账号名），按钮「重新输入」/「我已确认，继续」；确认登录后，云端卡片**持续**显示红色不一致 banner（`cloudUser !== localUsername` 即渲染），直到退出该云端账号。
- 原因：云端数据按用户名隔离，登错账号会把该账号数据推到/拉自别的 key，必须人工确认 + 持续警示。

## UI 设计

### 云端卡片（数据管理页内，不放设置页）

未登录：账号/口令表单 + 注册/登录。已登录：账号名、最后同步时间、云端数据量、手动「上传备份」「从云端恢复」「退出云端」按钮。页面可见时（`visibilitychange`）刷新 status。

### 差异确认弹窗（`assets/SyncDiffDialog.tsx` + `.css`，零 UI 库依赖）

表现型组件，props：`open / hasLossRisk / sections[] / busy / onClose / onRestore`。section = `{ title, tone, items[] }`，tone 四级：

| tone | 用途 | 样式 |
|------|------|------|
| danger（红） | 本地比云端更新 — 恢复将覆盖这些本地改动 | 逐条「名称」本地时间 › 云端时间 |
| warning（琥珀） | 云端比本地更新 — 恢复后更新为云端版本 | 同上反向 |
| default | 云端独有 — 恢复后新增到本地 | 名称 chips（最多 12 个 + 「…等 N 项」） |
| muted（虚线灰） | 本地独有 — 保留在本地，不受恢复影响 | chips |

交互：有损失风险时标题图标 + 「从云端恢复」按钮变 destructive；busy 时禁止关闭（`onOpenChange` 守卫）+ 按钮 spinner；文案必须如实说明 merge 语义（本地独有保留）。

恢复动作链：`cloudPull()` → `importData(JSON.stringify(payload), 'overwrite', userId)`（同 id 覆盖、不删本地独有）→ **先检查 `result.success`**：失败弹「恢复失败」（不更新 lastSyncedAt、不 resumeAutoCloudSync）；成功才 `setLastSyncedAt(updatedAt)` → `resumeAutoCloudSync()` → 重新加载本地数据 → 成功 toast（剔除的孤儿版本如实注明）。

### 全局 Guard（`AutoCloudSyncGuard`，项目内参考实现）

挂 App 根部，消费 `onAutoCloudSync` 事件；need-login 弹窗带 10 分钟抑制（`suppressUntilRef`），「去登录」跳数据管理页。

## 部署（单端口预览环境是关键约束）

预览环境只暴露一个端口，后端不能单独对外：

```js
// vite.config.ts
server: {
  host: '0.0.0.0', port: 3000, allowedHosts: ['.cosmoplat.cn'],
  proxy: { '/api/sync': { target: 'http://127.0.0.1:3001', changeOrigin: true } },
}
```

`scripts/dev.mjs`：`spawn` 同时拉起 `server/index.mjs` 与 vite，任一退出则整体退出（信号转发）。

**无后端的运行环境（浏览器扩展、纯静态预览）必须优雅降级**：syncService 网络失败 = status 0 → 自动同步报「无法连接云端服务，本次变更未备份」toast；`postLoginCloudCheck` 静默跳过；无 token 时自动同步完全不触发。功能整体可缺省，核心本地功能零影响。

## E2E 验证模式（Playwright，本项目实测有效）

- **云端造数绕过 UI**：在 `page.evaluate` 里直接 `fetch('/api/sync/register|login', ...)` 拿 token，再带 `Authorization` `fetch('/api/sync/push', { body: JSON.stringify({ payload, force: true }) })`，任意构造云端状态。
- 一次性账号 `e2e_<ts>_<rand>`；**每个场景用不同账号**（云端数据按用户名隔离）。
- Radix/自定义 dialog：标题按 `getByRole('heading')`/文本断言，按钮按 `getByRole('button', {name})`；注意 `<summary>` 不解析为 button 角色，用 `dialog.locator('summary')`。
- 防抖断言：变更后 `waitForTimeout(≥800ms + 网络)` 再断言 `cloud-last-sync` 变化。
- 本地 IndexedDB 断言：`indexedDB.open(dbName)`（**不带 version 参数**，否则旧库升级回调不触发）。
- 必备场景清单：换机静默恢复（本地空）/ 完整差异弹窗 + 恢复 / 暂不处理（断言未恢复）/ 云端无数据不弹窗 / 不一致账号取消 / 不一致账号确认 + banner / 409 自动合并修复 / **云端 payload 含孤儿版本（`force` 推送构造）→ 恢复成功且剔除孤儿、下次推送后云端自愈** / 结构性损坏 → 如实「恢复失败」+ 降级差异弹窗。

## 实施清单（按序）

1. 拷贝 `assets/sync-server.mjs` → `server/`，配置端口与 `REQUIRED_PAYLOAD_FIELDS`
2. vite `proxy` + `scripts/dev.mjs`（双进程启动）
3. `assets/syncService.ts`：改存储前缀、API 前缀
4. `assets/syncDiff.ts`：纯函数，通常零改动
5. `assets/autoCloudSync.ts`：`initAutoCloudSync` 注入 `collectPayload`/`mergeMissing`/`reloadUI`/`hasSession`
6. `assets/postLoginSync.ts` 注入依赖 + 差异 store + `assets/SyncDiffDialog.tsx`（连同 css）挂到 App 根部
7. 本地登录成功路径接 `postLoginCloudCheck`
8. 数据管理页云端卡片 + 不一致确认弹窗 + banner
9. 全部数据变更点接 `requestAutoCloudSync()`
10. 全局 Guard 组件消费同步事件
11. 按 E2E 场景清单验证

## 已知取舍 / 限制

- 全量快照：payload 随数据量线性增长（服务端 50MB 上限），不适合超大数据集；大对象应放对象存储，云端只存索引。
- last-write-wins + id 集合合并：无字段级合并，同一记录两端并发改 = 后推者胜。
- 本地改口令后静默云端登录会失败（只是静默跳过，无影响）；要维持同步需重新手动登录云端。
- 同名账号方案要求本地口令 = 云端口令；想解耦需加独立云端凭据 UI（本技能不覆盖）。
