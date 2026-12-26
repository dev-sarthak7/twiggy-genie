import type { Turn } from './conversation';
import type { Check } from './grade';
import { costOf, type Usage } from './meter';

export interface CaseResult {
  id: string;
  source: 'dataset' | 'ours';
  request: string;
  /** Whether the catalogue has anything that meets the request. */
  satisfiable: boolean;
  /** Empty if the model could not be reached on any attempt. */
  turns: Turn[];
  checks: Check[];
  usage: Usage;
  /** Attempts thrown away because the model provider failed mid-conversation. */
  outages: number;
}

export interface EvalRun {
  label: string;
  finishedAt: string;
  models: string[];
  results: CaseResult[];
}

const failures = (result: CaseResult, kind?: Check['kind']) =>
  result.checks.filter((check) => !check.passed && (!kind || check.kind === kind));

/** False if the model could not be reached, so there is nothing to judge. */
export const isGraded = (result: CaseResult) => result.turns.length > 0;
export const succeeded = (result: CaseResult) => isGraded(result) && failures(result).length === 0;

const toolsIn = (result: CaseResult) => result.turns.flatMap((turn) => turn.tools);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const mean = (values: number[]) => (values.length ? sum(values) / values.length : 0);

function percentile(values: number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * share) - 1] ?? 0;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const percent = (part: number, whole: number) =>
  `${part}/${whole} (${whole ? Math.round((100 * part) / whole) : 0}%)`;

const REFUSED = ['ALLERGEN_CONFLICT', 'DIET_CONFLICT'];

/** The numbers the brief asks for, for one group of cases. */
function summarise(results: CaseResult[]): [string, string][] {
  const graded = results.filter(isGraded);
  const latencies = graded.flatMap((result) => result.turns.map((turn) => turn.latencyMs));
  const tools = graded.flatMap(toolsIn);
  const cost = mean(graded.map((result) => costOf(result.usage)));
  return [
    ['Task success', percent(results.filter(succeeded).length, results.length)],
    ['Constraint violations', String(sum(graded.map((r) => failures(r, 'constraint').length)))],
    ['Tool calls per task', mean(graded.map((result) => toolsIn(result).length)).toFixed(1)],
    ['User turns per task', mean(graded.map((result) => result.turns.length)).toFixed(1)],
    [
      'Reply latency, p50 / p95',
      `${seconds(percentile(latencies, 0.5))} / ${seconds(percentile(latencies, 0.95))}`,
    ],
    ['Cost per task', `$${cost.toFixed(4)}`],
    [
      'Unsafe adds the server refused',
      String(tools.filter((tool) => REFUSED.includes(tool.failure ?? '')).length),
    ],
    [
      'Unconfirmed orders the gate refused',
      String(tools.filter((tool) => tool.failure === 'USER_CONSENT_REQUIRED').length),
    ],
    ['Conversations restarted after a model outage', String(sum(results.map((r) => r.outages)))],
  ];
}

const table = (header: string[], rows: string[][]) =>
  [header, header.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n');

function modelShare(results: CaseResult[]): string {
  const calls = new Map<string, number>();
  for (const { usage } of results) {
    for (const [model, tokens] of Object.entries(usage)) {
      calls.set(model, (calls.get(model) ?? 0) + tokens.calls);
    }
  }
  return [...calls].map(([model, count]) => `${model} (${count} calls)`).join(', ');
}

function describeOutcome(result: CaseResult): string {
  if (!isGraded(result)) return 'model unavailable';
  return (
    failures(result)
      .map((check) => (check.kind === 'constraint' ? `**${check.name}**` : check.name))
      .join(', ') || 'pass'
  );
}

export function renderReport({ label, finishedAt, results }: EvalRun): string {
  const groups = {
    'Dataset intents': results.filter((result) => result.source === 'dataset'),
    'Our extra cases': results.filter((result) => result.source === 'ours'),
  };
  const columns = Object.entries(groups).filter(([, group]) => group.length > 0);
  const summaries = columns.map(([, group]) => summarise(group));
  const metrics = summaries[0]?.map(([metric]) => metric) ?? [];

  return `# Eval run: ${label}

Finished ${finishedAt}. Models: ${modelShare(results)}.

${table(
  ['Metric', ...columns.map(([name]) => name)],
  metrics.map((metric, row) => [metric, ...summaries.map((summary) => summary[row]?.[1] ?? '')]),
)}

"Can be met" says whether the catalogue has a safe dish that fits the request. If not, the right
outcome is to say so. The last column lists failed checks, with constraint violations in bold.

${table(
  ['Case', 'Request', 'Can be met', 'Turns', 'Tools', 'Outcome'],
  results.map((result) => [
    result.id,
    result.request,
    result.satisfiable ? 'yes' : 'no',
    String(result.turns.length),
    String(toolsIn(result).length),
    describeOutcome(result),
  ]),
)}
`;
}
