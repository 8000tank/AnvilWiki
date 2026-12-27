import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { runner, independent } from './timed-checks.mjs';
import { captureInputs, assertUnchanged } from './build-inputs.mjs';

const action = parse(readFileSync(new URL('../.github/actions/gates/action.yml', import.meta.url), 'utf8'));
export const commands = action.runs.steps.filter(step => step.run).map(step => step.run);
const stages = ['pnpm lint', 'pnpm typecheck', 'pnpm test', 'pnpm check-config',
  'pnpm build', 'pnpm check-content', 'pnpm check-links', 'pnpm check-i18n --strict-ui'];
if (JSON.stringify(commands) !== JSON.stringify(stages)) throw Error('Review dependencies before rescheduling gates');

export async function schedule(check) {
  // Source lint and configuration never read or write the .astro types.
  await independent(check(commands[0]), check(commands[1]), check(commands[3]));
  await check(commands[2]);
  await check(commands[4]); // includes postbuild and Pagefind
  await independent(...commands.slice(5).map(command => check(command)));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { SITE_URL, ...env } = process.env;
  const inputs = captureInputs();
  const checks = runner(env, 'template');
  const build = runner(SITE_URL ? { ...env, SITE_URL } : env, 'template');
  await schedule(command => {
    const args = command.split(' ').slice(1);
    return (command === 'pnpm build' ? build : checks).pnpm(...args);
  });
  assertUnchanged(inputs);
  checks.finish();
}
