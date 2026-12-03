import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/** Expand the existing drawing so its camera, focus and selected step are preserved. */
export function useExpandedGraph() {
  const panelRef = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(false);
  const toggle = useCallback(() => setExpanded(open => !open), []);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!expanded || !panel) return;
    const formerFocus = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const siblings: HTMLElement[] = [];
    let branch: HTMLElement | null = panel;
    while (branch && branch !== document.body) {
      const parent: HTMLElement | null = branch.parentElement;
      if (!parent) break;
      for (const other of parent.children) {
        if (other !== branch && other instanceof HTMLElement && !other.inert) {
          other.inert = true;
          siblings.push(other);
        }
      }
      branch = parent;
    }
    const focusable = () => Array.from(panel.querySelectorAll<HTMLElement>(
      'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex="0"]'
    )).filter(el => el.getClientRects().length);
    if (!panel.contains(document.activeElement)) focusable()[0]?.focus({ preventScroll: true });
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setExpanded(false);
      } else if (event.key === 'Tab') {
        const items = focusable();
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault(); last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first?.focus();
        }
      }
    }
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      for (const el of siblings) el.inert = false;
      document.body.style.overflow = overflow;
      if (formerFocus instanceof HTMLElement && formerFocus.isConnected) formerFocus.focus({ preventScroll: true });
    };
  }, [expanded]);

  return { expanded, toggle, panelRef };
}
