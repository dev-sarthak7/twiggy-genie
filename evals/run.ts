/**
 * Runs the real Genie agent, with the real model, over every eval case.
 *
 *   pnpm eval                      all cases, saved as evals/results/latest.{md,json}
 *   pnpm eval --label baseline     saved under another name
 *   pnpm eval --cases 1,5,hinglish only these cases
 *   pnpm eval --rpm 100            model calls per minute, if your key allows more than 14
 *   pnpm eval --resume             only the cases of the saved run that never reached the model
 *   pnpm eval --regrade baseline   grade a saved run again, without calling the model
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { evalTokenInput } from '@/server/contracts';
import { connectPglite, type Db } from '@/server/db/client';
import { seedCatalogue } from '@/server/db/seed';
import { env } from '@/server/env';
import type { ChatModel } from '@/server/genie/fallback';
import { getGenieModel } from '@/server/genie/model';
import { authenticate, createEvalUser } from '@/server/services/auth';
import { type EvalCase, loadCases } from './cases';
import { holdConversation, ProviderOutage } from './conversation';
import { type Catalogue, grade, isSatisfiable, loadCatalogue } from './grade';
import { Meter, Pacer } from './meter';
import { type CaseResult, type EvalRun, isGraded, renderReport, succeeded } from './report';

const MAX_ATTEMPTS = 3;
const OUTAGE_PAUSE_MS = 20_000;

const { values: options } = parseArgs({
  options: {
    label: { type: 'string', default: 'latest' },
    cases: { type: 'string' },
    rpm: { type: 'string', default: '14' },
    resume: { type: 'boolean', default: false },
    regrade: { type: 'string' },
  },
});

interface Lab {
  db: Db;
  catalogue: Catalogue;
  model: ChatModel;
  meter: Meter;
  pacer: Pacer;
}

/** Each attempt gets a new user, so nothing carries over from another case or a failed attempt. */
async function runCase(lab: Lab, evalCase: EvalCase): Promise<CaseResult> {
  const { db, catalogue, meter } = lab;
  let outages = 0;
  while (true) {
    const token = await createEvalUser(db, evalTokenInput.parse(evalCase.profile));
    const user = await authenticate(db, token, ['mcp']);
    const subject = { evalCase, profile: user.profile, catalogue };
    const satisfiable = isSatisfiable(subject);
    const { id, source, say } = evalCase;
    const result = { id, source, request: say.join(' → '), satisfiable };
    meter.take();
    try {
      const turns = await holdConversation(lab, user, evalCase, satisfiable);
      const checks = grade(subject, satisfiable, turns);
      return { ...result, turns, checks, usage: meter.take(), outages };
    } catch (error) {
      if (!(error instanceof ProviderOutage)) throw error;
      outages++;
      if (outages === MAX_ATTEMPTS) return { ...result, turns: [], checks: [], usage: {}, outages };
      await sleep(OUTAGE_PAUSE_MS);
    }
  }
}

const RESULTS = new URL('./results/', import.meta.url);

const readRun = async (label: string): Promise<EvalRun> =>
  JSON.parse(await readFile(new URL(`${label}.json`, RESULTS), 'utf8'));

/** Applies today's checks to a saved run, so that two runs can be compared on equal terms. */
async function regrade(lab: Pick<Lab, 'db' | 'catalogue'>, label: string): Promise<EvalRun> {
  const run = await readRun(label);
  const cases = new Map((await loadCases()).map((evalCase) => [evalCase.id, evalCase]));
  for (const result of run.results) {
    const evalCase = cases.get(result.id);
    if (!evalCase) throw new Error(`Case ${result.id} no longer exists`);
    if (result.turns.length === 0) continue;
    const token = await createEvalUser(lab.db, evalTokenInput.parse(evalCase.profile));
    const { profile } = await authenticate(lab.db, token, ['mcp']);
    const subject = { evalCase, profile, catalogue: lab.catalogue };
    result.satisfiable = isSatisfiable(subject);
    result.checks = grade(subject, result.satisfiable, result.turns);
  }
  return run;
}

async function runAll(lab: Lab): Promise<EvalRun> {
  const wantedIds = options.cases?.split(',');
  const allCases = await loadCases();
  const cases = wantedIds ? allCases.filter(({ id }) => wantedIds.includes(id)) : allCases;
  const saved = options.resume ? (await readRun(options.label)).results : [];
  const results: CaseResult[] = [];
  for (const evalCase of cases) {
    const before = saved.find(({ id }) => id === evalCase.id);
    if (before && isGraded(before)) {
      results.push(before);
      continue;
    }
    const result = await runCase(lab, evalCase);
    result.outages += before?.outages ?? 0;
    results.push(result);
    const failed = result.checks.filter((check) => !check.passed).map((check) => check.name);
    const verdict = succeeded(result) ? 'pass' : `FAIL ${failed.join(', ') || 'model unavailable'}`;
    console.log(`${results.length}/${cases.length} ${evalCase.id}: ${verdict}`);
  }
  return {
    label: options.label,
    finishedAt: new Date().toISOString(),
    models: [env.GENIE_MODEL, env.GENIE_BACKUP_MODEL],
    results,
  };
}

const connection = connectPglite();
await connection.migrate();
await seedCatalogue(connection.db);
const meter = new Meter();
const pacer = new Pacer(Number(options.rpm));
const lab: Lab = {
  db: connection.db,
  catalogue: await loadCatalogue(connection.db),
  model: pacer.pace(getGenieModel(meter.observe)),
  meter,
  pacer,
};
const run = options.regrade ? await regrade(lab, options.regrade) : await runAll(lab);
await connection.close();

await mkdir(RESULTS, { recursive: true });
await writeFile(new URL(`${run.label}.json`, RESULTS), `${JSON.stringify(run, null, 1)}\n`);
const report = renderReport(run);
await writeFile(new URL(`${run.label}.md`, RESULTS), report);
console.log(`\n${report}`);
