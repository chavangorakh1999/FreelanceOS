import { ESTIMATE_CATALOG, EstimateGroup, EstimateLineInput, MobilePlatform } from './estimate';

/** What was asked for, in a meeting, as a requirements document. Every requirement carries the words it came from. */
export interface MeetingRequirements {
  title: string;
  summary: string;
  goals: string[];
  people: { name: string; role: string }[];
  requirements: { area: string; text: string; priority: 'must' | 'should' | 'could'; quote: string; at: number | null }[];
  nonFunctional: { text: string; quote: string; at: number | null }[];
  outOfScope: string[];
  decisions: string[];
  openQuestions: string[];
  actionItems: { task: string; owner: string | null; due: string | null }[];
  risks: string[];
  budget: string | null;
  timeline: string | null;
}

/** The work a meeting describes, broken into estimator lines: catalogue items where one fits, your own lines otherwise. */
export interface MeetingBreakdown {
  summary: string;
  pricingSuggestion: 'HOURLY' | 'FIXED' | 'MILESTONE';
  pricingReason: string;
  mobile: MobilePlatform;
  items: { catalogId: string | null; name: string; group: EstimateGroup; qty: number; hoursEach: number | null; why: string; quote: string }[];
  assumptions: string[];
  exclusions: string[];
  questions: string[];
}

export const MEETING_GROUPS: EstimateGroup[] = ['Planning and design', 'Website', 'Accounts and payments', 'Web app', 'E-commerce', 'Mobile app', 'AI services', 'Launch'];

/**
 * Breakdown items as pricing-calculator lines. A catalogue item keeps its researched hours unless the meeting gave a
 * reason to change them; an unknown catalogue id (the catalogue changed) becomes your own line with the same name.
 */
export function breakdownToEstimateLines(b: Pick<MeetingBreakdown, 'items'>): EstimateLineInput[] {
  const known = new Set(ESTIMATE_CATALOG.map((i) => i.id));
  return b.items.filter((i) => i.qty > 0).map((i) => {
    const qty = Math.max(1, Math.round(i.qty));
    if (i.catalogId && known.has(i.catalogId)) return { itemId: i.catalogId, qty, ...(i.hoursEach != null ? { hoursEach: i.hoursEach } : {}) };
    return { name: i.name, qty, hoursEach: i.hoursEach ?? 0, group: i.group };
  });
}

const list = (title: string, items: string[]) => (items.length ? `## ${title}\n\n${items.map((x) => `- ${x}`).join('\n')}\n\n` : '');

/** The requirements as Markdown, for pasting into email, Notion or a proposal section. */
export function requirementsMarkdown(r: MeetingRequirements): string {
  const req = ['must', 'should', 'could'].map((p) => {
    const rows = r.requirements.filter((x) => x.priority === p);
    return rows.length ? `### ${p === 'must' ? 'Must have' : p === 'should' ? 'Should have' : 'Could have'}\n\n${rows.map((x) => `- **${x.area}:** ${x.text}`).join('\n')}\n` : '';
  }).filter(Boolean).join('\n');
  return `# ${r.title}\n\n${r.summary}\n\n` + list('Goals', r.goals)
    + (req ? `## Requirements\n\n${req}\n` : '')
    + list('Quality and constraints', r.nonFunctional.map((x) => x.text))
    + list('Out of scope', r.outOfScope) + list('Decisions', r.decisions) + list('Open questions', r.openQuestions)
    + list('Next steps', r.actionItems.map((a) => `${a.task}${a.owner ? ` (${a.owner}` : ''}${a.owner && a.due ? `, ${a.due})` : a.owner ? ')' : a.due ? ` (by ${a.due})` : ''}`))
    + list('Risks', r.risks)
    + (r.budget || r.timeline ? `## Budget and timeline\n\n${r.budget ? `- Budget: ${r.budget}\n` : ''}${r.timeline ? `- Timeline: ${r.timeline}\n` : ''}\n` : '');
}
