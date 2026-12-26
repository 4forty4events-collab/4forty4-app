import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

// The on-screen keyboard, on the web. Two kinds of phone:
//   Android   the page itself shrinks (interactive-widget=resizes-content in index.html)
//   iPhone    the page keeps its size and the keyboard slides over it; only visualViewport
//             says how much is left. The body is then fitted into that space, and holds fixed
//             things too (sheets, dialogs, the call screen), so all of them sit above it.
// Either way <html data-kb> is set while it is open: styles in index.html hide the tab bar and
// drop the home-indicator gap under a composer. Native apps are handled by KeyboardAwareView.
const TYPES = /^(text|search|email|tel|url|number|password|date|time|)$/;
const editable = (el) => !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && TYPES.test(el.type)));
let open = false; const subs = new Set();

export function startKeyboard() {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.visualViewport || window.__kb) return;
  window.__kb = true;
  const vv = window.visualViewport; const html = document.documentElement; const body = document.body;
  let tallest = window.innerHeight; let width = window.innerWidth; let pending = 0;
  const reveal = () => {
    const el = document.activeElement; if (!editable(el)) return;
    // The part of the screen it can be seen in: every scrolling box around it, so a button bar
    // pinned below the form counts as covering it.
    let { top, bottom } = body.getBoundingClientRect();
    for (let n = el.parentElement; n && n !== body; n = n.parentElement) {
      if (/auto|scroll|hidden/.test(getComputedStyle(n).overflowY)) { const b = n.getBoundingClientRect(); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
    }
    const r = el.getBoundingClientRect();
    if (r.top < top - 1 || (r.bottom > bottom + 1 && r.top > top + 40)) el.scrollIntoView({ block: 'center' });
  };
  const measure = () => {
    pending = 0;
    if (Math.abs(vv.scale - 1) > 0.05) return; // pinched in: leave the page alone
    if (window.innerWidth !== width) { width = window.innerWidth; tallest = window.innerHeight; } // turned round
    tallest = Math.max(tallest, window.innerHeight);
    const typing = editable(document.activeElement); const over = window.innerHeight - vv.height > 120;
    // A coarse pointer, so narrowing a desktop window is never taken for a keyboard.
    const now = typing && matchMedia('(pointer: coarse)').matches && (over || tallest - window.innerHeight > 120);
    if (over && typing) {
      html.setAttribute('data-kb-over', ''); body.style.top = `${vv.offsetTop}px`; body.style.height = `${vv.height}px`;
    } else if (html.hasAttribute('data-kb-over')) {
      html.removeAttribute('data-kb-over'); body.style.top = ''; body.style.height = ''; window.scrollTo(0, 0);
    }
    html.toggleAttribute('data-kb', now);
    if (now !== open) { open = now; subs.forEach((f) => f()); }
    if (now) requestAnimationFrame(() => requestAnimationFrame(reveal));
  };
  const soon = () => { if (!pending) pending = requestAnimationFrame(measure); };
  vv.addEventListener('resize', soon); vv.addEventListener('scroll', soon); window.addEventListener('resize', soon);
  document.addEventListener('focusin', soon);
  document.addEventListener('focusout', () => setTimeout(soon, 60)); // moving to the next field isn't closing it
}
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const useKeyboardOpen = () => useSyncExternalStore(subscribe, () => open, () => false);

// Pressing a button beside the field must not take the focus: that would close the keyboard.
export const keepFocus = Platform.OS === 'web' ? { onMouseDown: (e) => e.preventDefault() } : {};
