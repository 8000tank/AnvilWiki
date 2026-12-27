import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';

export function runner(env, mode) {
  const start = performance.now();
  function timing(label, since) {
    console.log(`[verify:${mode}] ${label} ${((performance.now() - since) / 1000).toFixed(2)}s`);
  }
  async function run(command, ...args) {
    const label = [command, ...args].join(' ');
    const at = performance.now();
    try {
      await new Promise((resolve, reject) => {
        const child = spawn(command, args, { stdio: 'inherit', env });
        child.once('error', reject);
        child.once('close', (code, signal) => {
          if (code === 0) resolve();
          else reject(Error(`${label} failed (${signal ?? code})`));
        });
      });
    } finally {
      timing(label, at);
    }
  }
  return {
    run,
    pnpm: (...args) => run('corepack', 'pnpm', ...args),
    finish: () => timing('total', start),
  };
}

export async function independent(...tasks) {
  const results = await Promise.allSettled(tasks);
  const failures = results.filter(result => result.status === 'rejected');
  if (failures.length) throw new AggregateError(failures.map(f => f.reason), 'Required checks failed');
}
