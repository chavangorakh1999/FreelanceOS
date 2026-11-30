/** How a project is billed. A new proposal in the project starts from a template and payment terms of the same type. */
export type PricingModel = 'FIXED' | 'MILESTONE' | 'HOURLY' | 'DAILY' | 'TIME_AND_MATERIALS' | 'RETAINER' | 'HYBRID';

/** The four everyday choices offered when creating or editing a project. */
export const BILLING_CHOICES: { value: PricingModel; label: string; hint: string }[] = [
  { value: 'FIXED', label: 'Fixed price', hint: 'One price; 50% to start, 50% on completion' },
  { value: 'MILESTONE', label: 'Milestones', hint: 'Paid as each milestone is delivered' },
  { value: 'HOURLY', label: 'Hourly', hint: 'Time worked, invoiced monthly' },
  { value: 'RETAINER', label: 'Monthly retainer', hint: 'A fixed fee each month for ongoing work' },
];

const LABELS: Record<PricingModel, string> = { FIXED: 'Fixed price', MILESTONE: 'Milestones', HOURLY: 'Hourly', DAILY: 'Daily rate', TIME_AND_MATERIALS: 'Time and materials', RETAINER: 'Monthly retainer', HYBRID: 'Mixed' };
export const billingLabel = (m: string | null | undefined) => (m ? LABELS[m as PricingModel] ?? m : 'Not set');

const CLOSE: Partial<Record<PricingModel, PricingModel[]>> = { HOURLY: ['DAILY', 'TIME_AND_MATERIALS'], DAILY: ['HOURLY', 'TIME_AND_MATERIALS'], TIME_AND_MATERIALS: ['HOURLY', 'DAILY'], HYBRID: ['FIXED'] };
/** Does a template of this pricing model suit a project billed this way? (Same rule the API uses to pick one.) */
export const suits = (project: string | null | undefined, template: string | null | undefined) =>
  !project || template === project || !!CLOSE[project as PricingModel]?.includes(template as PricingModel);
