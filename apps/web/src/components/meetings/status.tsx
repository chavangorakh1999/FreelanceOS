import { Badge } from '@/components/ui';
import type { MeetingStatus } from '@/lib/api';

export function MeetingStatusBadge({ status }: { status: MeetingStatus }) {
  if (status === 'TRANSCRIBING') return <Badge tone="info">Transcribing…</Badge>;
  if (status === 'FAILED') return <Badge tone="danger">Needs attention</Badge>;
  return <Badge tone="success">Transcript ready</Badge>;
}

export const minutes = (s: number | null) => (s == null ? '' : s < 60 ? `${s} s` : `${Math.round(s / 60)} min`);
