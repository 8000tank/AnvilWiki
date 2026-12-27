import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { parse } from 'yaml';
import { commands, schedule } from '../scripts/verify.mjs';

describe('scheduled composite uses the serial contract', () => {
  it('selects exactly one mandatory path and forwards the original site URL', () => {
    const read = (name: string) => parse(fs.readFileSync('.github/actions/' + name + '/action.yml','utf8'));
    const action = read('gates');
    expect(action.inputs.schedule.default).toBe('parallel');
    const [scheduled, ...serial] = action.runs.steps;
    expect(scheduled.uses).toBe('./.github/actions/parallel-gates');
    expect(scheduled.if).toBe("inputs.schedule == 'parallel'");
    expect(scheduled.with['site-url']).toBe('${{ inputs.site-url }}');
    const steps = read('parallel-gates').runs.steps;
    expect(steps).toHaveLength(1);
    expect(steps[0].run).toBe('pnpm verify');
    expect(steps[0].env.SITE_URL).toBe('${{ inputs.site-url }}');
    expect(JSON.parse(fs.readFileSync('package.json','utf8')).scripts.verify).toBe('node scripts/verify.mjs');
    for (const step of serial) expect(step.if).toBe("inputs.schedule != 'parallel'");
    for (const step of [scheduled,...serial,...steps]) expect(step['continue-on-error']).toBeUndefined();
  });

  it('joins each lane before consumers and never ignores a failing check', async () => {
    for (const failing of [null, ...commands]) {
      const ran: string[] = [];
      const check = async (cmd: string) => {
        await Promise.resolve();
        ran.push(cmd);
        if (cmd === failing) throw Error(cmd);
      };
      if (failing) await expect(schedule(check)).rejects.toThrow();
      else await schedule(check);
      if (!failing) expect(ran.slice().sort()).toEqual(commands.slice().sort());
      if (failing && commands.indexOf(failing) <= 3) expect(ran).not.toContain('pnpm build');
      if (failing === 'pnpm build') expect(ran).not.toContain('pnpm check-links');
      if (ran.includes('pnpm build')) expect(ran.slice(0,4).sort()).toEqual(commands.slice(0,4).sort());
    }
  });
});
