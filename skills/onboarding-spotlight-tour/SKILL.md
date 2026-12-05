---
name: onboarding-spotlight-tour
description: 给任意 Web 应用接入「首用引导」（spotlight/暗色遮罩式分步引导）。React 零依赖组件（box-shadow 开孔聚光灯、提示卡四方位自动避让不遮挡目标、目标不可见的步骤自动跳过、滚动/resize 实时跟随、点击遮罩即下一步）、localStorage 首访判别（看过一次不再弹、清缓存恢复）、data-tour 锚点约定、主题变量换肤（含 HSL 通道值变量必须 hsl() 包裹的陷阱）、Playwright E2E 验证模式。Use when another system needs a one-time onboarding tour that highlights core UI elements.
---

# 首用引导（Spotlight Tour，跨系统复用技能）

首次使用引导用户认识核心功能：暗色遮罩聚光当前元素 + 旁边弹出提示卡，3~5 步走完，localStorage 记录已看状态（**看过一次不再弹；清空缓存后恢复指引**）。组件零依赖（仅 React），遮罩/提示卡样式全量内置。

## 核心原理

- **聚光灯**：`.tour-spotlight` 是一个 `position:absolute`（挂在 `fixed inset:0` 的根上）定位到目标的元素，自身 `background: transparent`，用 `box-shadow: 0 0 0 100vmax rgba(0,0,0,0.68)` 撑满全屏形成遮罩——即「目标处开孔」；同层 primary 色描边 + `::after` 脉冲动画提示焦点。跟随滚动/resize 时重算 top/left/width/height（transition 0.3s 平滑移动）。
- **提示卡避让**（关键体验）：候选位置按 **下方 → 上方 → 右侧 → 左侧** 排序，取第一个「完整落在视口内（留 12px 边距）且与目标扩大 6px 后的包围盒不相交」的位置；全不可用则「下方 + 视口内夹取」兜底。提示卡高度用 `useLayoutEffect` 实测（描述长短不一，估高会误判放不下方）。
- **步骤推进**：点击**遮罩任意处**=下一步（提示卡内点击被 `stopPropagation` 隔离）；「跳过指引」立即结束；末步按钮文案变「开始使用」。结束后写 localStorage。
- **首访判别**：localStorage key 值非 `'1'` → 渲染引导；结束（完成或跳过）才写入。清缓存（删掉该 key）即恢复。

## 接入步骤（React，3 步）

1. 拷贝 `assets/SpotlightTour.tsx` + `assets/spotlight-tour.css` 到项目（如 `src/components/onboarding/`）。
2. 给要引导的元素加锚点（**只选核心功能，3~5 个**）：
   ```tsx
   <button data-tour="new-prompt">新建</button>
   ```
3. 在页面挂载组件。注意 **`target` 是 CSS 选择器**（推荐 `[data-tour="xxx"]`）：
   ```tsx
   import SpotlightTour from './onboarding/SpotlightTour';
   import './onboarding/spotlight-tour.css';

   <SpotlightTour
     storageKey="my-app-tour-home"   // 每页一个 key；「同一功能不同入口」可共享
     steps={[
       { target: '[data-tour="new-prompt"]', title: '新建任务', description: '点击这里创建你的第一个任务。' },
       { target: '[data-tour="filter"]',     title: '筛选',     description: '按状态快速过滤列表。' },
       { target: '[data-tour="settings"]',   title: '设置',     description: '在这里管理偏好与账号。' },
     ]}
   />
   ```
   步骤文案规范：标题 ≤6 字，描述 ≤40 字，说「点这里能做什么」。

## 主题接入（必读，一个真实踩过的坑）

资产样式经 7 个 `--tour-*` 变量换肤（`--tour-bg/fg/border/muted/muted-bg/accent/accent-fg`），默认浅色值开箱即用。按目标系统主题变量格式二选一：

**① shadcn 系（CSS 变量是 HSL 通道值，如 `--popover: 222.2 84% 4.9%`）**：
必须 `hsl(var(--x))` 包裹。裸 `var(--x)` 直接当颜色是**非法 CSS 声明，会被浏览器丢弃**——症状是提示卡背景透明、页面文字透出、看起来「提示卡与页面内容重叠」。资产文件末尾已内置覆盖块：
```css
:root, .dark {
  --tour-bg: hsl(var(--popover, 0 0% 100%));
  --tour-fg: hsl(var(--popover-foreground, 222.2 84% 4.9%));
  /* ... 共 7 个，见 assets/spotlight-tour.css 末尾 */
}
```
深色模式随 `.dark` 级联自动切换；项目变量不全时 `var(--x, 兜底通道值)` 落到合理默认。

**② 主题变量是完整色值（`#fff`/`rgb()`）的系统**：不要套 `hsl()`（`hsl(#fff)` 同样非法），直接覆盖 `--tour-*`：
```css
:root { --tour-bg: #fff; --tour-fg: #1f2937; ... }
[data-theme="dark"] { --tour-bg: #111827; --tour-fg: #f9fafb; ... }
```

**判断方法**：打印 `getComputedStyle(document.documentElement).getPropertyValue('--popover')`——带空格和 % 的是通道值（用 ①），`#`/`rgb` 开头的是完整色值（用 ②）。

## 行为细节（组件已内置）

- **启动时机**：挂载后延迟 500ms 首次探测，无可见锚点则每 400ms 重试、最多 10 次（适配异步数据/路由）；出现第一个可见锚点才启动，避免闪现即消失。
- **隐藏步骤自动跳过**：某步目标不可见（`display:none`/零尺寸/`visibility:hidden`/`opacity:0`）时 120ms 后自动跳到下一步；同一锚点桌面+移动端各渲染一份也安全（取第一个可见匹配）。步数角标 `n / 总数` 的总数含被跳过的步骤（如 3 步中间被跳过，会显示 `3 / 3` 直达末步）。
- **每步定位**：`scrollIntoView({block:'center', behavior:'smooth'})` 把目标滚到视口中央，420ms 稳定期（期间提示卡半透明 `tour-tooltip-dim`）后再精确定位。
- 遮罩 z-index `10000`，高于常规弹层（shadcn dialog 是 50）；接入方若有更高层级（如 toast）需自行调整。
- `prefers-reduced-motion` 下关闭位移动画与脉冲。
- 移动端（<768px）无需特殊处理：靠自动跳过——只在桌面渲染的锚点，移动端自动少步；全部锚点都不可见时引导静默不出现。
- localStorage 不可用（隐私模式等）时静默降级：本次会话内用内存标记兜底，不再重复弹。
- 组件访问 `window`/`localStorage`，适用于客户端渲染 SPA；SSR 页面需 `typeof window` 守卫或 `useEffect` 后渲染。

## Playwright E2E 验证模式

```js
// 首访必现（挂载后 ~500ms 启动，用 waitForSelector 即可）
await page.waitForSelector('.tour-root');
check('第1步角标', (await page.locator('.tour-counter').textContent()).includes('1 / 3'));
// 逐步推进（每步有 420ms 定位稳定期，点击后等 ~600ms 再断言）
await page.locator('.tour-btn-primary').click();
await page.waitForTimeout(600);
check('第2步', (await page.locator('.tour-counter').textContent()).includes('2 / 3'));
// 末步按钮文案
check('末步文案', (await page.locator('.tour-btn-primary').textContent()).includes('开始使用'));
await page.locator('.tour-btn-primary').click();
check('结束后遮罩消失', (await page.locator('.tour-root').count()) === 0);
check('localStorage 写入', (await page.evaluate(() => localStorage.getItem('my-app-tour-home'))) === '1');
// 已看不再弹
await page.reload();
check('刷新后不再弹', (await page.locator('.tour-root').count()) === 0);
// 清缓存恢复
await page.evaluate(() => localStorage.removeItem('my-app-tour-home'));
await page.reload();
await page.waitForSelector('.tour-root');
// 提示卡不遮挡目标（几何断言）
const ok = await page.evaluate(() => {
  const t = document.querySelector('[data-tour="new-prompt"]').getBoundingClientRect();
  const c = document.querySelector('.tour-tooltip').getBoundingClientRect();
  return !(c.left < t.right + 6 && c.right > t.left - 6 && c.top < t.bottom + 6 && c.bottom > t.top - 6);
});
// 主题断言
const bg = await page.evaluate(() => getComputedStyle(document.querySelector('.tour-tooltip')).backgroundColor);
```

配套要点（项目里其它 E2E 与引导共用浏览器上下文时）：引导是**首访**行为，会挡住其它用例的点击——登录/注册流程结束后统一抑制：
```js
async function suppressTours(page) {
  await page.evaluate(() => {
    localStorage.setItem('my-app-tour-home', '1');
    localStorage.setItem('my-app-tour-create', '1');
  });
  await page.reload();
}
```
个别用例需要「关闭引导」时：`await page.locator('.tour-btn-ghost').click()`（跳过）或点遮罩空白处推进。

## 注意事项

- **锚点选择**：只引导核心功能（创建/列表/关键入口），一步一个锚点；锚点不要选过大的容器（如整个滚动列表），否则提示卡避让空间不足——放更小的语义元素（如列表的「场景管理」标题行）。
- **每页独立 key**：不同页面（列表页 vs 新建页）各自 `storageKey`，互不干扰。
- **反馈「提示卡盖住内容」排查顺序**：① 主题变量是否漏了 `hsl()` 包裹（背景透明透出页面文字）② 目标元素是否过大 ③ 提示卡实测高度是否失准（`tour-tooltip` 里塞了过多内容）。
- 引导期间遮罩盖住一切 UI（含 toast）；如需 toast 浮于引导之上，调高 toast 层级。
- 验证深浅两色：`localStorage.setItem('主题key','dark')` 后 reload 再截图（只 `classList.add('dark')` 会被主题的 storage 同步逻辑覆盖回去）。
- `color-mix()` 需要 2023+ 现代浏览器；更老的浏览器聚光灯光晕/角标底色会缺失，主体功能不受影响。
