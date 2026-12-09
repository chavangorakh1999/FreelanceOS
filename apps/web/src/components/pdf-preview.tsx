'use client';

import { Download, ExternalLink, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { btnSecondary, Button, Dialog, ErrorNote, Spinner } from '@/components/ui';
import { saveBlob } from '@/lib/api';
import type { Flush } from '@/lib/unsaved';

type Fetcher = () => Promise<{ blob: Blob; name: string }>;

/**
 * Shows a generated PDF (invoice, proposal, agreement) exactly as it will be downloaded or sent, before saving it.
 * A draft's pending edits are saved first so the preview matches the screen. The file is fetched once; Download saves that same file. Browsers without a built-in PDF viewer (most phones) get
 * Open and Download instead of an empty frame.
 */
export function PdfPreview({ title, load, flush, note, onClose }: { title: string; load: Fetcher; flush?: Flush | null; note?: React.ReactNode; onClose: () => void }) {
  const [file, setFile] = useState<{ blob: Blob; name: string; url: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [canEmbed, setCanEmbed] = useState(true);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let url = '';
    let live = true;
    setCanEmbed(typeof navigator === 'undefined' || navigator.pdfViewerEnabled !== false);
    (async () => { const saved = flush ? await flush() : true; if (live) setStale(!saved); return load(); })().then(({ blob, name }) => {
      if (!live) return;
      url = URL.createObjectURL(blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' }));
      setFile({ blob, name, url });
    }).catch((e: unknown) => { if (live) setError(e); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Dialog open wide="xl" onClose={onClose} title={title}
      footer={<>
        <Button onClick={onClose}>Close</Button>
        {file && <a href={file.url} target="_blank" rel="noopener" className={btnSecondary}><ExternalLink size={16} aria-hidden="true" />Open in new tab</a>}
        <Button variant="primary" disabled={!file} onClick={() => file && saveBlob(file.blob, file.name)}><Download size={16} aria-hidden="true" />Download PDF</Button>
      </>}>
      {note && <div className="mb-3 text-sm text-ink-2">{note}</div>}
      {stale && <p className="mb-3 rounded-[14px] bg-amber-50 px-3.5 py-2.5 text-sm text-amber-ink">Some required fields are empty, so your latest edits aren’t saved yet. This shows the last saved version.</p>}
      <ErrorNote error={error} />
      {!file && !error && <div className="grid flex-1 place-items-center"><Spinner /></div>}
      {file && (canEmbed
        ? <iframe title={`Preview of ${file.name}`} src={`${file.url}#view=FitH`} className="min-h-[360px] w-full flex-1 rounded-[14px] border border-line bg-sunken" />
        : <div className="grid flex-1 place-items-center rounded-[14px] bg-sunken p-8 text-center">
            <div><FileText size={32} className="mx-auto mb-3 text-muted" aria-hidden="true" /><p className="font-medium">{file.name}</p>
              <p className="mt-1 text-sm text-ink-2">This browser can’t show PDFs inside the page. Open it in a new tab to read it, or download it.</p></div>
          </div>)}
    </Dialog>
  );
}

/** A "Preview PDF" button that opens the preview; Download lives inside it. */
export function PdfPreviewButton({ title, load, note }: { title: string; load: Fetcher; note?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button onClick={() => setOpen(true)}><FileText size={16} aria-hidden="true" />Preview PDF</Button>
    {open && <PdfPreview title={title} load={load} note={note} onClose={() => setOpen(false)} />}
  </>;
}
