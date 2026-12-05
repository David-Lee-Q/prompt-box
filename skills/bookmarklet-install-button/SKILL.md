---
name: bookmarklet-install-button
description: Embed a "drag to bookmark bar" install button (拖进书签栏) in any web app. Covers the terminal design matrix (desktop drag / Android one-tap PWA / iOS hidden / narrow-screen hidden), two placements (header-inline unified with the primary action button, or floating), React component and vanilla JS assets, breathing micro-animation, and E2E verification patterns. Use when another system needs this install-entry feature.
---

# 「拖进书签栏」安装按钮（跨系统复用技能）

给 Web 应用提供「安装到浏览器」入口。核心原理：**链接元素被拖入书签栏时，浏览器把链接文本存为书签名**（在 `dragstart` 时读取）。因此在按下（`mousedown`）瞬间把链接文本设为应用名，用户拖入书签栏即得到「应用名 → 站点首页」的快捷书签，全程无需后端。

## 终端设计矩阵（本技能已内置全部判定与行为）

| 终端 | 判定 | 文案 | 交互行为 |
|------|------|------|---------|
| 桌面（鼠标/触控板） | 非触屏 | 拖进书签栏 | 按住→文案变应用名（=书签名）；拖拽出现「向上拖👆」气泡并跟随光标；拖出位移>10px 判定安装成功，按钮隐藏；点击未拖拽→复制首页地址（1.8s 反馈后恢复文案） |
| Android 等触屏 | `(hover:none) and (pointer:coarse)` 且非 iOS | 添加到主屏幕 | 点击优先触发 `beforeinstallprompt.prompt()` 一键安装弹窗（需 PWA 条件，见下）；安装成功（`appinstalled` 或 userChoice=accepted）→隐藏；无安装条件→复制地址+操作指引气泡（3.5s 自动消失） |
| iOS（iPhone/iPad，含 iPadOS 以 MacIntel 自报） | `isIOS()` UA 判定 | — | **不渲染**。Safari 无程序化安装 API，点一下无法保存到主屏，按钮只会误导用户 |
| 窄屏（<768px，仅顶栏布局） | 视口宽度 | — | **不渲染**。实测 390px 顶栏标题后仅剩约 30px，放不下任何按钮；悬浮布局不受此限 |

判定代码（两个资产内置，单独用时参考）：

```js
function isIOS() {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
}
function isTouchDevice() {
  try {
    if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) return true;
  } catch (e) {}
  return 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
}
```

## 布局方案 A：顶栏内嵌（推荐）

放在顶部导航**系统名称之后**，与主操作按钮并排。优点：不占用内容区、视觉属于工具栏一部分、与「新建」类主操作按钮天然成组。

**设计规范（三条硬要求）：**
1. **样式统一**：按钮必须与目标系统的「主操作按钮」（如新建/保存按钮）完全同规格——同主色背景、同圆角、同高度、同字号、同阴影，仅图标+文案不同。做法：把系统主按钮的样式类传给组件 `className`；shadcn 项目直接用 `<Button asChild>` 包裹。
2. **呼吸微动画**：`scale 1→1.04`、2.4s ease-in-out 无限循环，提示「可拖拽」；必须在 `@media (prefers-reduced-motion: no-preference)` 内（CSS 已内置 `.bm-breathe`）。
3. **间距**：与标题 `ml-2/ml-3`（8/12px）；按钮内图标 16px、`mr-1`。

**React 接入（assets/BookmarkletInstallButton.tsx，仅需 React）：**

```tsx
import BookmarkletInstallButton from './BookmarkletInstallButton';
import './bookmarklet-install.css'; // 兜底样式+呼吸动画+气泡

// 顶栏中，紧跟系统名称：
<header>
  <h1>我的系统</h1>
  <BookmarkletInstallButton className="你的主操作按钮样式类" />
</header>
```

Props：`appName`（书签名，缺省从 `meta[name=application-name|apple-mobile-web-app-title]` → `window.APP_NAME` → `document.title` 首段探测）、`label`/`touchLabel`/`hint`（文案）、`href`（默认 `location.origin + '/'`）、`minViewport`（默认 768，传 0 关闭窄屏隐藏）、`className`。

**shadcn/Tailwind 项目（与主按钮像素级统一的推荐写法）：**

```tsx
import { Button } from '@/components/ui/button';
import { Bookmark } from 'lucide-react';

<Button asChild variant="default" size="sm"
  className="bm-breathe cursor-grab select-none h-10 px-3 sm:h-8 sm:px-4 hidden md:inline-flex ml-2 sm:ml-3"
  title={text}>
  <a ref={aRef} href={location.origin + '/'} /* ...同组件内的事件处理器 */ >
    <Bookmark className="h-4 w-4 mr-1" />
    {text}
  </a>
</Button>
```

（完整事件处理器逻辑见 `assets/BookmarkletInstallButton.tsx`，可直接整文件拷入。）

**顶栏空间测量**（接入前必做）：用 Playwright 量出「标题右边缘 → 下一个可见元素左边缘」的像素差，小于按钮预估宽（文字约 90~110px / 纯图标 40px）就把 `minViewport` 调到放得下的断点：

```js
const m = await page.evaluate(() => {
  const h1 = document.querySelector('header h1');
  const leftDiv = h1.parentElement;
  const next = leftDiv.nextElementSibling; // 找到下一个可见元素
  return { slack: Math.round(next.getBoundingClientRect().left - h1.getBoundingClientRect().right) };
});
```

## 布局方案 B：悬浮（任意技术栈，vanilla JS）

`assets/bookmarklet-install.js` 单文件、零依赖，默认悬浮**右上角**胶囊按钮，**主色自动跟随页面**（CSS 变量 → `meta[name=theme-color]` → 兜底 `#004baa`，自动黑/白文字对比）。终端行为矩阵与方案 A 完全一致（触屏 PWA 流程、iOS 隐藏均已内置）。

```html
<!-- 可选：自定义书签目标（javascript: 代码或完整 URL），缺省=本站首页 -->
<script id="bm-code" type="text/plain">(function(){/* ... */})();</script>
<!-- 可选：配置 -->
<script>window.BM_INSTALLER_OPTS = { position: 'top-center', top: 64, appName: '我的系统' };</script>
<script src="/js/bookmarklet-install.js"></script>
```

`BM_INSTALLER_OPTS`：`source`（bm-code 元素 id）、`url`、`label`（桌面文案）、`touchLabel`、`hint`、`position`（`top-right`|`top-left`|`top-center`）、`top`/`right`/`left`、`appName`、`primary`（强制主色）。API：`BookmarkletInstaller.mount(opts)`（幂等重挂）、`BookmarkletInstaller.reset()`（清除已安装隐藏状态）。

## 已安装隐藏策略（两方案一致）

- 安装成功判定：桌面=dragend 位移>10px；触屏=`appinstalled`/userChoice=accepted。
- 隐藏**只存在于当前页面内存**，不写任何持久化状态；刷新即恢复显示（浏览器无法读取书签栏，属预期）。

## Android 一键安装的前置条件（PWA）

`beforeinstallprompt` 只在满足以下条件时派发，否则触屏点击自动降级为「复制+指引气泡」（功能不坏，只是少一键）：

- `manifest.json`：`name`/`short_name`、`display: standalone`（或 fullscreen）、icons 含 192px 与 512px（`purpose: any`）、`start_url`
- 注册 Service Worker（哪怕只处理 fetch 透传）
- HTTPS（localhost 除外）
- 浏览器支持（Android Chrome/Edge；Firefox 不支持）

## E2E 验证模式（Playwright）

拖拽无法用鼠标模拟，直接派发合成事件；注意 **React 中 `dragend` 是连续事件，状态更新异步，断言「已隐藏」前需等 ~150ms**：

```js
await page.evaluate(async (sel) => {
  const a = document.querySelector(sel);
  a.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 200, clientY: 30 }));
  a.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
  a.dispatchEvent(new MouseEvent('drag', { bubbles: true, cancelable: true, clientX: 200, clientY: 60 }));
  a.dispatchEvent(new Event('dragend', { bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 150));
}, SEL);
check('拖出后隐藏', await page.locator(SEL).count() === 0);
```

其他要点：
- 剪贴板断言：`await ctx.grantPermissions(['clipboard-read','clipboard-write'], { origin })` 后 `navigator.clipboard.readText()`。
- 设备判定：用 Playwright `devices` 描述符（iPhone 13 / Pixel 7 / iPad (gen 7)），其 UA+touch 特征正确触发 `isIOS()`/`isTouchDevice()`；Android 安装流程用 Pixel + 宽视口（≥minViewport）模拟。
- mock 安装弹窗：`dispatchEvent(new Event('beforeinstallprompt'))` 并挂 `prompt`/`userChoice`（`then` 手动 resolve `{outcome:'accepted'}`），断言 `prompt()` 被调用后按钮消失。
- 样式统一断言：`getComputedStyle` 对比本按钮与主操作按钮的 `backgroundColor`/`borderRadius`/`height`（`height` 是字符串，用 `parseFloat`）。
- 呼吸动画断言：`getComputedStyle(el).animationName` 含 `bm-breathe`。

## 注意事项

- 拖拽安装依赖书签栏可见（`Ctrl+Shift+B` / `Cmd+Shift+B`）；书签栏不可见时拖入会丢失，属浏览器行为，可在气泡文案中提示用户。
- 「书签名=应用名」依赖浏览器以链接**文本**命名书签；个别浏览器/版本可能取 `title`，两资产已同时设置两者，若仍不符请显式传 `appName` 并实测。
- `bookmarklet-install.js` 的 `#bm-code` 若用于 `javascript:` 书签代码，必须单行压缩（换行导致书签无效）；纯 URL 首页书签无此限制（本技能默认即首页 URL 书签，无该问题）。
- React 组件在 `mounted` 初值中访问 `window`，仅适用于客户端渲染的 SPA；SSR 页面请放入 `useEffect` 后渲染或加 `typeof window` 守卫。
- 应用名探测发生在挂载时；SPA 动态改 `document.title` 不生效，需要时显式传 `appName`。
- 主色探测支持变量名：`--primary-color`、`--color-primary`、`--primary`、`--brand-color`、`--theme-color`、`--main-color`、`--el-color-primary`、`--ant-primary-color`。
- 呼吸动画的 transform 不影响布局；若按钮所在容器有 `overflow:hidden` 且贴边，scale 1.04 可能被裁剪，可去掉 `.bm-breathe` 类。
