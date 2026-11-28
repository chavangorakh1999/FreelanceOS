'use client';

import { Check } from 'lucide-react';
import { Button } from '@/components/ui';

/** Where a draft stands: saving, saved, or not yet (with a way to save right now). Drafts save themselves. */
export function SaveState({ dirty, pending, failed, onSave }: { dirty: boolean; pending: boolean; failed: boolean; onSave: () => void }) {
  if (pending) return <span role="status" className="text-sm text-muted">Saving…</span>;
  if (dirty) return <span className="flex items-center gap-2"><span role="status" className={`text-sm ${failed ? 'text-danger' : 'text-muted'}`}>{failed ? 'Not saved' : 'Unsaved changes'}</span><Button onClick={onSave}>Save now</Button></span>;
  return <span role="status" className="flex items-center gap-1 text-sm text-ok-ink"><Check size={15} aria-hidden="true" />Draft saved</span>;
}
