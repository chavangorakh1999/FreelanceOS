'use client';

import { type MutableRefObject, useEffect, useRef } from 'react';

export const UNSAVED_MESSAGE = 'You have unsaved changes. Leave this page and lose them?';

/**
 * While `dirty`, asks before the person leaves: closing or reloading the tab (the browser's own prompt) and following any
 * link inside the app. Links that open a new tab, or that stay on this page, are left alone.
 */
export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      if (!window.confirm(UNSAVED_MESSAGE)) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', onClick, true);
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', onClick, true); };
  }, [dirty]);
}

/**
 * Saves a draft by itself a moment after the person stops typing. `current` and `saved` are the serialized content;
 * `save` receives the exact text it should store, so edits made while a save is in flight stay unsaved.
 * A save the server refused is not retried until the content changes again.
 */
export function useAutosave(current: string, saved: string, save: (body: string) => void, { pending, enabled = true, delay = 1500 }: { pending: boolean; enabled?: boolean; delay?: number }) {
  const tried = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled || pending || current === saved || current === tried.current) return;
    const t = setTimeout(() => { tried.current = current; save(current); }, delay);
    return () => clearTimeout(t);
  }, [current, saved, pending, enabled, delay, save]);
}

/** True when any of these fields, anywhere in the draft, is blank: the server would refuse it, so autosave waits. */
export function blankIn(value: unknown, keys: string[]): boolean {
  if (Array.isArray(value)) return value.some((v) => blankIn(v, keys));
  if (value && typeof value === 'object') return Object.entries(value).some(([k, v]) => (keys.includes(k) && typeof v === 'string' && v.trim() === '') || blankIn(v, keys));
  return false;
}

/** Saves a draft's pending edits now (true), or reports they can't be saved yet because a required field is blank (false). */
export type Flush = () => Promise<boolean>;

/** Lets something outside a draft editor (the PDF preview) save its edits first, so the preview matches the screen. */
export function useFlushInto(ref: MutableRefObject<Flush | null> | undefined, current: string, saved: string, save: (body: string) => Promise<unknown>, blank: boolean) {
  // Kept current on every render; cleared only on unmount (a per-render cleanup would leave it empty while a sibling's effect runs).
  useEffect(() => { if (ref) ref.current = async () => { if (current === saved) return true; if (blank) return false; await save(current); return true; }; });
  useEffect(() => () => { if (ref) ref.current = null; }, [ref]);
}
