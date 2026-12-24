import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { tooltipPosition } from './tooltipPosition';

/** How long the pointer rests on something before its tooltip shows (#781). Keyboard focus shows it at once. */
const HOVER_DELAY_MS = 400;
const TIP_ID = 'game-tooltip';

interface Shown {
  el: HTMLElement;
  text: string;
}

/**
 * The game's own tooltip (#781). Every `title` in the game is a tooltip: while the pointer or the focus is on the
 * element, its title is moved to `data-tip` so the system's tooltip never shows, and put back when it leaves.
 * Mounted once, so no screen has to know about it.
 */
export function TooltipLayer() {
  const [shown, setShown] = useState<Shown | null>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active: HTMLElement | null = null;
    let timer = 0;
    let watcher: MutationObserver | null = null;
    let lastProbe = 0;
    let namedByTitle = false;

    // Moves the title away. A re-render may write it again while the element is held: that is taken over too.
    const take = (el: HTMLElement) => {
      const title = el.getAttribute('title');
      if (title === null) return;
      el.dataset.tip = title;
      el.removeAttribute('title');
      if (title && !el.hasAttribute('aria-label') && !el.textContent?.trim()) {
        el.setAttribute('aria-label', title);
        namedByTitle = true;
      }
    };

    const release = () => {
      window.clearTimeout(timer);
      watcher?.disconnect();
      watcher = null;
      const el = active;
      active = null;
      setShown(null);
      setAt(null);
      if (!el) return;
      el.removeAttribute('aria-describedby');
      if (namedByTitle) el.removeAttribute('aria-label');
      namedByTitle = false;
      const tip = el.dataset.tip;
      delete el.dataset.tip;
      if (tip !== undefined && !el.hasAttribute('title')) el.setAttribute('title', tip);
    };

    const hold = (el: HTMLElement, delay: number) => {
      if (el === active) return;
      release();
      if (!el.getAttribute('title')) return;
      active = el;
      take(el);
      watcher = new MutationObserver(() => {
        if (!el.isConnected) return release();
        const written = el.getAttribute('title');
        if (written !== null) {
          take(el);
          setShown((now) => (now && now.el === el ? { el, text: el.dataset.tip ?? now.text } : now));
        }
      });
      watcher.observe(el, { attributes: true, attributeFilter: ['title'] });
      const text = el.dataset.tip ?? '';
      const show = () => {
        if (!el.isConnected) return release();
        el.setAttribute('aria-describedby', TIP_ID);
        setShown({ el, text });
      };
      if (delay > 0) timer = window.setTimeout(show, delay);
      else show();
    };

    const titled = (target: EventTarget | null): HTMLElement | null =>
      target instanceof Element ? (target.closest('[title]:not([title=""])') as HTMLElement | null) : null;

    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = titled(e.target);
      if (el) hold(el, HOVER_DELAY_MS);
      else if (active && !(e.target instanceof Node && active.contains(e.target))) release();
    };

    // A disabled button may not get pointer events of its own: the one under the pointer is found by position.
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const now = performance.now();
      if (now - lastProbe < 100) return;
      lastProbe = now;
      if (active && e.target instanceof Node && active.contains(e.target)) return;
      if (titled(e.target)) return;
      const hit = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el instanceof HTMLElement && el.matches(':disabled[title]:not([title=""])'));
      if (hit) hold(hit as HTMLElement, HOVER_DELAY_MS);
      else if (active) release();
    };

    const out = (e: PointerEvent) => {
      if (!active) return;
      const to = e.relatedTarget;
      if (to instanceof Node && active.contains(to)) return;
      release();
    };

    const focus = (e: FocusEvent) => {
      const el = titled(e.target);
      if (el && el.matches(':focus-visible')) hold(el, 0);
    };

    const blur = () => release();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && active && release();

    document.addEventListener('pointerover', over);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerout', out);
    document.addEventListener('pointerdown', blur, true);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', blur);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', blur, true);
    window.addEventListener('blur', blur);
    return () => {
      release();
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerout', out);
      document.removeEventListener('pointerdown', blur, true);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', blur);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', blur, true);
      window.removeEventListener('blur', blur);
    };
  }, []);

  useLayoutEffect(() => {
    if (!shown || !tipRef.current) return;
    const rect = shown.el.getBoundingClientRect();
    const tip = tipRef.current.getBoundingClientRect();
    setAt(tooltipPosition({ left: rect.left, top: rect.top, width: rect.width, height: rect.height }, { width: tip.width, height: tip.height }, { width: window.innerWidth, height: window.innerHeight }));
  }, [shown]);

  if (!shown) return null;
  return (
    <div ref={tipRef} id={TIP_ID} className="tooltip" role="tooltip" style={at ? { left: at.left, top: at.top } : { left: 0, top: 0, visibility: 'hidden' }}>
      {shown.text}
    </div>
  );
}
