/**
 * 「拖进书签栏」安装按钮 —— 通用 React 组件（无第三方 UI 库依赖）
 *
 * 设计原理：链接元素的文本会在被拖入浏览器书签栏时作为书签名（dragstart 时读取），
 * 因此在 mousedown 瞬间把文本设为应用名，拖入即得到「应用名 → 站点首页」的快捷书签。
 *
 * 终端行为矩阵：
 * - 桌面（fine pointer）：拖到书签栏安装；按住文案变应用名；「向上拖👆」气泡跟随光标；
 *   拖出>10px 视为安装成功并隐藏；点击未拖拽 = 复制首页地址
 * - 触屏（coarse pointer，非 iOS）：文案「添加到主屏幕」；点击优先触发
 *   beforeinstallprompt.prompt()（Android Chrome/Edge），安装成功隐藏；
 *   无安装条件则复制地址 + 操作指引气泡（3.5s 自动消失）
 * - iOS（含 iPadOS-as-MacIntel）：不渲染（Safari 无程序化安装 API）
 * - 视口 < minViewport：不渲染（顶栏布局窄屏空间不足；悬浮布局可传 0 关闭）
 *
 * 依赖：仅需 React；引入 bookmarklet-install.css 获得兜底样式与呼吸动画。
 * 样式统一：把目标系统「主操作按钮」的样式类通过 className 传入，
 * 或直接用系统的 Button 组件 asChild 包裹（见 SKILL.md 方案 A）。
 */
import { useEffect, useRef, useState } from 'react';

export interface BookmarkletInstallButtonProps {
  /** 应用名（即书签名）。缺省探测：meta[application-name|apple-mobile-web-app-title] → window.APP_NAME → document.title 首段 → '书签' */
  appName?: string;
  /** 桌面端文案，默认「拖进书签栏」 */
  label?: string;
  /** 触屏文案，默认「添加到主屏幕」 */
  touchLabel?: string;
  /** 拖拽提示气泡文案，默认「向上拖👆」 */
  hint?: string;
  /** 书签目标地址，默认 location.origin + '/' */
  href?: string;
  /** 视口小于该宽度（px）时不渲染，默认 768；传 0 关闭（悬浮布局用） */
  minViewport?: number;
  /** 附加按钮类名（建议传系统主操作按钮的样式类） */
  className?: string;
}

const COPY_FEEDBACK = '已复制，建书签时粘贴到网址栏';
const TOUCH_GUIDANCE = '已复制地址：浏览器菜单 → 添加书签，粘贴网址';

function detectAppName(explicit?: string) {
  if (explicit) return explicit;
  const m = document.querySelector('meta[name="application-name"], meta[name="apple-mobile-web-app-title"]');
  if (m && m.getAttribute('content')) return m.getAttribute('content')!.trim();
  const w = window as unknown as { APP_NAME?: string };
  if (w.APP_NAME) return String(w.APP_NAME);
  const t = (document.title || '').split(/[-|·(（]/)[0].trim();
  return t || '书签';
}

function isIOS() {
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1)
  );
}

function isTouchDevice() {
  try {
    if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) return true;
  } catch {
    /* 极老浏览器无 hover/pointer 媒体特性，走下方兜底 */
  }
  return 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function BookmarkletInstallButton({
  appName,
  label = '拖进书签栏',
  touchLabel = '添加到主屏幕',
  hint = '向上拖👆',
  href,
  minViewport = 768,
  className,
}: BookmarkletInstallButtonProps) {
  const [mounted] = useState(() => typeof window !== 'undefined' && !isIOS());
  const [hidden, setHidden] = useState(false);
  const [wide, setWide] = useState(
    () => typeof window === 'undefined' || minViewport <= 0 || window.matchMedia(`(min-width: ${minViewport}px)`).matches,
  );
  const [text, setTextState] = useState(() => (isTouchDevice() ? touchLabel : label));

  const appNameRef = useRef(detectAppName(appName));
  const baseTextRef = useRef(isTouchDevice() ? touchLabel : label);
  const textRef = useRef(text);
  const aRef = useRef<HTMLAnchorElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const pressPos = useRef<{ x: number; y: number } | null>(null);
  const dragPos = useRef<{ x: number; y: number } | null>(null);
  const installRef = useRef<BeforeInstallPromptEvent | null>(null);
  const bubbleTimer = useRef<number | null>(null);
  const textTimer = useRef<number | null>(null);

  const setText = (v: string) => {
    textRef.current = v;
    setTextState(v);
  };

  useEffect(() => {
    if (minViewport <= 0 || !window.matchMedia) return;
    const mq = window.matchMedia(`(min-width: ${minViewport}px)`);
    const fn = (e: MediaQueryListEvent) => setWide(e.matches);
    setWide(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', fn);
    else mq.addListener(fn);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', fn);
      else mq.removeListener(fn);
    };
  }, [minViewport]);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      installRef.current = e as BeforeInstallPromptEvent;
    };
    const onInstalled = () => {
      installRef.current = null;
      setHidden(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
      if (textTimer.current) window.clearTimeout(textTimer.current);
    };
  }, []);

  const positionBubbleAtButton = () => {
    const a = aRef.current;
    const b = bubbleRef.current;
    if (!a || !b) return;
    const r = a.getBoundingClientRect();
    const bw = b.offsetWidth;
    const left = Math.max(8, Math.min(r.left + r.width / 2 - bw / 2, window.innerWidth - bw - 8));
    b.style.left = `${left}px`;
    b.style.top = `${r.bottom + 12}px`;
  };

  const positionBubbleAtPoint = (x: number, y: number) => {
    const b = bubbleRef.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    const left = Math.max(8, Math.min(x - r.width / 2, window.innerWidth - r.width - 8));
    let top = y - r.height - 12;
    if (top < 8) top = y + 20;
    b.style.left = `${left}px`;
    b.style.top = `${top}px`;
  };

  const hideBubble = () => {
    if (bubbleTimer.current) {
      window.clearTimeout(bubbleTimer.current);
      bubbleTimer.current = null;
    }
    bubbleRef.current?.classList.add('bm-hidden');
  };

  const showBubble = (txt: string, autoHideMs?: number) => {
    const b = bubbleRef.current;
    if (!b) return;
    b.textContent = txt;
    b.classList.remove('bm-hidden');
    positionBubbleAtButton();
    if (autoHideMs) {
      if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
      bubbleTimer.current = window.setTimeout(hideBubble, autoHideMs);
    }
  };

  const restoreText = () => {
    if (textTimer.current) window.clearTimeout(textTimer.current);
    textTimer.current = null;
    setText(baseTextRef.current);
  };

  const targetHref = href || window.location.origin + '/';

  const copyHref = () => {
    const done = () => {
      setText(COPY_FEEDBACK);
      textTimer.current = window.setTimeout(restoreText, 1800);
    };
    const legacy = () => {
      const ta = document.createElement('textarea');
      ta.value = targetHref;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        /* ignore */
      }
      ta.remove();
      done();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(targetHref).then(done, legacy);
    } else {
      legacy();
    }
  };

  if (!mounted || hidden || !wide) return null;

  const touch = isTouchDevice();

  return (
    <>
      <a
        ref={aRef}
        href={targetHref}
        title={text}
        className={`bm-install-btn bm-breathe ${className || ''}`.trim()}
        onMouseDown={(e) => {
          if (touch) return;
          pressPos.current = { x: e.clientX, y: e.clientY };
          dragPos.current = null;
          setText(appNameRef.current);
        }}
        onMouseUp={() => {
          if (touch) return;
          if (!dragPos.current) restoreText();
        }}
        onDragStart={() => {
          if (touch) return;
          setText(appNameRef.current);
          showBubble(hint);
        }}
        onDrag={(e) => {
          if (touch) return;
          dragPos.current = { x: e.clientX, y: e.clientY };
          positionBubbleAtPoint(e.clientX, e.clientY);
        }}
        onDragEnd={() => {
          if (touch) return;
          hideBubble();
          restoreText();
          const p0 = pressPos.current;
          const p1 = dragPos.current;
          if (p0 && p1 && Math.abs(p1.x - p0.x) + Math.abs(p1.y - p0.y) > 10) {
            setHidden(true);
          }
        }}
        onClick={(e) => {
          e.preventDefault();
          restoreText();
          if (touch) {
            if (installRef.current && typeof installRef.current.prompt === 'function') {
              const evt = installRef.current;
              installRef.current = null;
              try {
                const p = evt.prompt();
                if (p && typeof p.catch === 'function') p.catch(() => {});
              } catch {
                /* prompt 失败则按普通复制流程兜底 */
              }
              if (evt.userChoice && typeof evt.userChoice.then === 'function') {
                evt.userChoice.then((choice) => {
                  if (choice && choice.outcome === 'accepted') setHidden(true);
                });
              }
            } else {
              copyHref();
              showBubble(TOUCH_GUIDANCE, 3500);
            }
          } else {
            copyHref();
          }
        }}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
        </svg>
        <span>{text}</span>
      </a>
      <div ref={bubbleRef} className="bm-install-bubble bm-hidden" />
    </>
  );
}
