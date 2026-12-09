'use client';

import { useQuery } from '@tanstack/react-query';
import { Mic } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { MeetingStatusBadge, minutes } from '@/components/meetings/status';
import { NewMeetingDialog } from '@/components/meetings/new-meeting';
import { Button, Card, EmptyState, ErrorNote, PageHeader, RowLink, Spinner, Table, Td, Th } from '@/components/ui';
import { api, MeetingSummary } from '@/lib/api';
import { fmtDate } from '@/lib/format';

export default function MeetingsPage() { return <Suspense fallback={<Spinner />}><MeetingsView /></Suspense>; }

const SOURCE = { RECORDED: 'Recorded', UPLOADED: 'Uploaded', PASTED: 'Transcript' } as const;

function MeetingsView() {
  const params = useSearchParams();
  const router = useRouter();
  const preset = { clientId: params.get('clientId') ?? undefined, projectId: params.get('projectId') ?? undefined, engagementId: params.get('engagementId') ?? undefined };
  const list = useQuery({
    queryKey: ['meetings', preset], queryFn: () => api<MeetingSummary[]>('/meetings', { query: preset }),
    refetchInterval: (q) => (q.state.data?.some((m) => m.status === 'TRANSCRIBING' || m.drafts.some((d) => d.status === 'GENERATING')) ? 4000 : false),
  });
  const qs = (extra: Record<string, string>) => '?' + new URLSearchParams({ ...Object.fromEntries(Object.entries(preset).filter(([, v]) => v)) as Record<string, string>, ...extra }).toString();
  return (
    <>
      <title>Meetings, FreelanceOS</title>
      <PageHeader title="Meetings" subtitle="Record or paste a client call. AI drafts the requirements and a priced breakdown for you to check."
        actions={<Button variant="primary" onClick={() => router.replace(`/meetings${qs({ new: '1' })}`)}><Mic size={16} aria-hidden="true" />New meeting</Button>} />
      <Card className="py-6" aria-label="Meetings">
        <ErrorNote error={list.error} />
        {list.isLoading ? <Spinner /> : list.data?.length === 0
          ? <EmptyState title="No meetings yet" body="Record a discovery call in the browser, upload a recording, or paste a transcript from Zoom, Meet or Teams. You get a requirements document and a breakdown you can price in the calculator."
              action={<Button variant="primary" onClick={() => router.replace(`/meetings${qs({ new: '1' })}`)}><Mic size={16} aria-hidden="true" />New meeting</Button>} />
          : (
            <Table minWidth={720}>
              <thead><tr><Th>Meeting</Th><Th>For</Th><Th>When</Th><Th>Status</Th><Th>Drafts</Th></tr></thead>
              <tbody>{list.data?.map((m) => (
                <tr key={m.id} className="border-t border-line">
                  <Td><RowLink href={`/meetings/${m.id}`} className="font-medium">{m.title}</RowLink><span className="block text-[13px] text-muted">{SOURCE[m.source]}{m.durationSec ? `, ${minutes(m.durationSec)}` : ''}</span></Td>
                  <Td className="text-ink-2">{m.project?.name ?? m.engagement?.title ?? m.client?.name ?? <span className="text-muted">Not linked</span>}</Td>
                  <Td className="text-ink-2">{fmtDate(m.occurredAt)}</Td>
                  <Td><MeetingStatusBadge status={m.status} /></Td>
                  <Td className="text-ink-2">{m.drafts.filter((d) => d.status === 'READY').map((d) => (d.kind === 'REQUIREMENTS' ? 'Requirements' : 'Breakdown')).join(', ') || <span className="text-muted">None yet</span>}</Td>
                </tr>))}
              </tbody>
            </Table>)}
      </Card>
      <NewMeetingDialog open={params.get('new') === '1'} preset={preset} onClose={() => router.replace(`/meetings${qs({})}`.replace(/\?$/, ''))} />
    </>
  );
}
