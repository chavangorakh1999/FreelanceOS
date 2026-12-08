import { PricingModel } from '@prisma/client';

export type TermBody = { label: string; kind: 'UPFRONT' | 'MILESTONE' | 'ON_COMPLETION' | 'NET_DAYS'; percentageBps?: number; dueInDays?: number };

/** Payment terms that fit each way of billing a project; a new proposal in that project starts with them. */
export function termsFor(model: PricingModel | null | undefined, milestones: string[] = []): TermBody[] {
  switch (model) {
    case 'MILESTONE':
      // One payment per project milestone (each becomes its own invoice), after a 20% kickoff; shares total exactly 100%.
      if (milestones.length > 0) {
        const n = milestones.length; const each = Math.floor(8000 / n);
        return [
          { label: 'Kickoff', kind: 'UPFRONT', percentageBps: 2000 },
          ...milestones.map((m, i): TermBody => ({ label: `${m} delivered`.slice(0, 200), kind: i === n - 1 ? 'ON_COMPLETION' : 'MILESTONE', percentageBps: i === n - 1 ? 8000 - each * (n - 1) : each })),
        ];
      }
      return [
        { label: 'Kickoff', kind: 'UPFRONT', percentageBps: 2000 },
        { label: 'Milestone 1 delivered', kind: 'MILESTONE', percentageBps: 3000 },
        { label: 'Milestone 2 delivered', kind: 'MILESTONE', percentageBps: 3000 },
        { label: 'Final delivery', kind: 'ON_COMPLETION', percentageBps: 2000 },
      ];
    case 'HOURLY': case 'DAILY': case 'TIME_AND_MATERIALS':
      return [{ label: 'Invoiced monthly for time worked', kind: 'NET_DAYS', dueInDays: 15 }];
    case 'RETAINER':
      return [{ label: 'Monthly fee, invoiced at the start of each month', kind: 'NET_DAYS', dueInDays: 7 }];
    default:
      return [{ label: 'On acceptance', kind: 'UPFRONT', percentageBps: 5000 }, { label: 'On completion', kind: 'ON_COMPLETION', percentageBps: 5000 }];
  }
}

const FAMILY: Partial<Record<PricingModel, PricingModel[]>> = {
  HOURLY: ['DAILY', 'TIME_AND_MATERIALS'], DAILY: ['HOURLY', 'TIME_AND_MATERIALS'], TIME_AND_MATERIALS: ['HOURLY', 'DAILY'], HYBRID: ['FIXED'],
};
/** How well a template's pricing model fits the project's: 2 same, 1 close (hourly and daily), 0 different. */
export function fit(project: PricingModel, template: string | undefined): number {
  if (template === project) return 2;
  return FAMILY[project]?.includes(template as PricingModel) ? 1 : 0;
}
