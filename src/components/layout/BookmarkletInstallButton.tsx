import { useEffect, useRef, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { Button } from '@/components/ui/button';

const APP_NAME = 'AI提示词管理器';
const LABEL_DESKTOP = '拖进书签栏';
const LABEL_TOUCH = '添加到主屏幕';
const DRAG_HINT = '向上拖👆';
const COPY_FEEDBACK = '已复制，建书签时粘贴到网址栏';
const TOUCH_GUIDANCE = '已复制地址：浏览器菜单 → 添加书签，粘贴网址';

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

/**
 * 书签快捷安装按钮（头部，紧跟系统名称之后）
 * - 桌面端：把链接拖到浏览器书签栏即创建「AI提示词管理器」首页快捷书签，
 *   拖拽时出现「向上拖👆」气泡并跟随光标，拖出明显位移即视为安装成功并隐藏；
 *   点击（未拖拽）复制首页地址
 * - 触屏（非 iOS）：点击优先触发浏览器「添加到主屏幕」安装弹窗
 *   （Android Chrome/Edge 的 beforeinstallprompt），无则复制地址并弹操作指引
 * - iOS：Safari 无程序化安装 API，不渲染
 */
export default function BookmarkletInstallButton() {
  const [mounted] = useState(() => !isIOS());
  const [hidden, setHidden] = useState(false);
  const [label, setLabelState] = useState(() => (isTouchDevice() ? LABEL_TOUCH : LABEL_DESKTOP));
  const baseLabel = useRef(isTouchDevice() ? LABEL_TOUCH : LABEL_DESKTOP).current;
  const labelRef = useRef(label);
  const aRef = useRef<HTMLAnchorElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const pressPos = useRef<{ x: number; y: number } | null>(null);
  const dragPos = useRef<{ x: number; y: number } | null>(null);
  const installRef = useRef<BeforeInstallPromptEvent | null>(null);
  const bubbleTimer = useRef<number | null>(null);
  const labelTimer = useRef<number | null>(null);

  const setLabel = (v: string) => {
    labelRef.current = v;
    setLabelState(v);
  };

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
      if (labelTimer.current) window.clearTimeout(labelTimer.current);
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

  const showBubble = (text: string, autoHideMs?: number) => {
    const b = bubbleRef.current;
    if (!b) return;
    b.textContent = text;
    b.classList.remove('hidden');
    positionBubbleAtButton();
    if (autoHideMs) {
      if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
      bubbleTimer.current = window.setTimeout(hideBubble, autoHideMs);
    }
  };

  const hideBubble = () => {
    if (bubbleTimer.current) {
      window.clearTimeout(bubbleTimer.current);
      bubbleTimer.current = null;
    }
    bubbleRef.current?.classList.add('hidden');
  };

  const restoreLabel = () => {
    if (labelTimer.current) window.clearTimeout(labelTimer.current);
    labelTimer.current = null;
    setLabel(baseLabel);
  };

  const copyHref = () => {
    const full = window.location.origin + '/';
    const done = () => {
      setLabel(COPY_FEEDBACK);
      labelTimer.current = window.setTimeout(restoreLabel, 1800);
    };
    const legacy = () => {
      const ta = document.createElement('textarea');
      ta.value = full;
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
      navigator.clipboard.writeText(full).then(done, legacy);
    } else {
      legacy();
    }
  };

  if (!mounted || hidden) return null;

  const touch = isTouchDevice();
  const href = window.location.origin + '/';

  return (
    <>
      <Button
        asChild
        variant="default"
        size="sm"
        className="bm-breathe cursor-grab select-none active:cursor-grabbing h-10 px-3 sm:h-8 sm:px-4 hidden md:inline-flex ml-2 sm:ml-3"
        title={label}
      >
        <a
          ref={aRef}
          href={href}
          onMouseDown={(e) => {
            if (touch) return;
            pressPos.current = { x: e.clientX, y: e.clientY };
            dragPos.current = null;
            setLabel(APP_NAME);
          }}
          onMouseUp={() => {
            if (touch) return;
            if (!dragPos.current) restoreLabel();
          }}
          onDragStart={(e) => {
            if (touch) {
              e.preventDefault();
              return;
            }
            setLabel(APP_NAME);
            showBubble(DRAG_HINT);
          }}
          onDrag={(e) => {
            if (touch) return;
            dragPos.current = { x: e.clientX, y: e.clientY };
            positionBubbleAtPoint(e.clientX, e.clientY);
          }}
          onDragEnd={() => {
            if (touch) return;
            hideBubble();
            restoreLabel();
            const p0 = pressPos.current;
            const p1 = dragPos.current;
            if (p0 && p1 && Math.abs(p1.x - p0.x) + Math.abs(p1.y - p0.y) > 10) {
              setHidden(true);
            }
          }}
          onClick={(e) => {
            e.preventDefault();
            restoreLabel();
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
          <Bookmark className="h-4 w-4 mr-1" />
          {label}
        </a>
      </Button>
      <div
        ref={bubbleRef}
        className="hidden fixed z-[10000] bg-gray-900 text-white text-xs px-2.5 py-1.5 rounded-lg shadow-lg pointer-events-none whitespace-nowrap"
      />
    </>
  );
}
