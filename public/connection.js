import { element, find, table } from './dom.js';
import { ms } from './format.js';
import { middle } from './numbers.js';

const rounds = 10;

const ask = async (address) => {
  const started = performance.now();
  try {
    const response = await fetch(address, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    await response.arrayBuffer();
    return response.ok ? performance.now() - started : null;
  } catch {
    return null;
  }
};

const measure = async ({ name, browser }) => {
  await ask(browser);
  const times = [];
  for (let round = 0; round < rounds; round++) times.push(await ask(browser));
  const good = times.filter(Number.isFinite);
  const steps = good.slice(1).map((time, index) => Math.abs(time - good[index]));
  const jitter = steps.reduce((sum, step) => sum + step, 0) / steps.length;
  return [name, `${good.length} of ${rounds}`, ms(middle(good)),
    ms(good.length ? Math.max(...good) : null), ms(jitter)];
};

const readTrace = async () => {
  const response = await fetch('/cdn-cgi/trace', { cache: 'no-store' });
  if (!response.ok) return null;
  return Object.fromEntries((await response.text()).trim().split('\n').map((line) => line.split('=')));
};

const describe = (trace) => {
  if (!trace?.colo) return '';
  return `Connected to ${trace.colo} over ${trace.http}`;
};

export const testConnection = async (services, button) => {
  button.disabled = true;
  find('#mine').textContent = 'Testing …';
  const rows = [];
  for (const service of services.filter(({ browser }) => browser)) rows.push(await measure(service));
  const trace = await readTrace().catch(() => null);
  find('#mine').replaceChildren(
    table([['Service'], ['Answered', 'right'], ['Median', 'right'], ['Slowest', 'right'],
      ['Variation', 'right']], rows),
    element('p', {}, describe(trace)));
  button.textContent = 'Test again';
  button.disabled = false;
};
