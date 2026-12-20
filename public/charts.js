import { element, hideTooltip, shape, showTooltip, table } from './dom.js';

const margin = { left: 58, right: 12, top: 10, bottom: 26 };

export const niceTop = (highest) => {
  const power = 10 ** Math.floor(Math.log10(highest || 1));
  return [1, 2, 3, 4, 6, 8, 10].map((step) => step * power).find((top) => top >= highest);
};

const highestOf = (series) =>
  Math.max(0, ...series.flatMap(({ values }) => values.filter(Number.isFinite)));

const linePath = (values, x, y) => {
  let pen = 'M';
  return values.map((value, index) => {
    if (!Number.isFinite(value)) { pen = 'M'; return ''; }
    const step = `${pen}${x(index).toFixed(1)} ${y(value).toFixed(1)}`;
    pen = 'L';
    return step;
  }).join('');
};

const lonePoints = (values, color, x, y) => values.flatMap((value, index) => {
  const joined = [values[index - 1], values[index + 1]].some(Number.isFinite);
  if (!Number.isFinite(value) || joined) return [];
  const point = shape('circle', { class: 'point', cx: x(index), cy: y(value), r: 4 });
  point.style.setProperty('--color', color);
  return [point];
});

const grid = (top, width, y, format) => [0, 0.5, 1].flatMap((share) => {
  const position = y(top * share);
  return [
    shape('line', {
      class: 'axis', x1: margin.left, x2: width - margin.right, y1: position, y2: position,
    }),
    shape('text', { x: margin.left - 8, y: position + 4, 'text-anchor': 'end' },
      format(top * share)),
  ];
});

const timeLabels = (times, x, label, width, height) => {
  const last = times.length - 1;
  const shares = width < 400 ? [0, 1] : [0, 0.25, 0.5, 0.75, 1];
  const spots = [...new Set(shares.map((share) => Math.round(last * share)))];
  return spots.map((index) => {
    const anchor = { 0: 'start', [last]: 'end' }[index] ?? 'middle';
    return shape('text', { x: x(index), y: height - 4, 'text-anchor': anchor }, label(times[index]));
  });
};

const overPlot = (className, vars, height, ...children) => {
  const node = element('div', { className: `grain ${className}`, vars }, ...children);
  node.style.inset = `${margin.top}px ${margin.right}px auto ${margin.left}px`;
  node.style.height = `${height - margin.top - margin.bottom}px`;
  return node;
};

const columns = (values, top, height) => overPlot('columns', {}, height, ...values.map((value) => {
  const column = element('i');
  column.style.height = `${((value || 0) / top) * 100}%`;
  return column;
}));

const area = ({ values, color }, top, height) => {
  const node = overPlot('area', { '--color': color }, height);
  const points = values.map((value, index) =>
    `${((index + 0.5) / values.length) * 100}% ${100 - Math.min(1, (value || 0) / top) * 100}%`);
  const [first, last] = [0.5, values.length - 0.5].map((spot) => (spot / values.length) * 100);
  node.style.clipPath = `polygon(${first}% 100%, ${points.join(', ')}, ${last}% 100%)`;
  return node;
};

const draw = (node, options) => {
  const { times, series, format, label, kind, failures = [], height = 210 } = options;
  const width = Math.max(200, node.clientWidth);
  const slot = (width - margin.left - margin.right) / times.length;
  const x = (index) => margin.left + slot * (index + 0.5);
  const top = options.top ?? niceTop(highestOf(series));
  const bottom = height - margin.bottom;
  const y = (value) => bottom - Math.min(1, value / top) * (bottom - margin.top);

  const grains = kind === 'columns'
    ? [columns(series[0].values, top, height)]
    : series.map((line) => area(line, top, height)).reverse();
  const marks = kind === 'columns' ? [] : series.flatMap(({ values, color }) => {
    const path = shape('path', { class: 'curve', d: linePath(values, x, y) });
    path.style.setProperty('--color', color);
    return [path, ...lonePoints(values, color, x, y)];
  });
  const failed = failures.flatMap((count, index) => count
    ? [shape('circle', { class: 'failure', cx: x(index), cy: bottom, r: 4 })] : []);
  const cursor = shape('line', { class: 'cursor', y1: margin.top, y2: bottom });
  cursor.style.display = 'none';

  const drawing = shape('svg', { height, viewBox: `0 0 ${width} ${height}`, role: 'img' },
    ...grid(top, width, y, format), ...marks, ...failed,
    ...timeLabels(times, x, label, width, height), cursor);

  drawing.addEventListener('pointermove', (event) => {
    const offset = event.clientX - drawing.getBoundingClientRect().left - margin.left;
    const index = Math.max(0, Math.min(times.length - 1, Math.floor(offset / slot)));
    cursor.setAttribute('x1', x(index));
    cursor.setAttribute('x2', x(index));
    cursor.style.display = '';
    const lines = series.map(({ name, values }) => `${name}: ${format(values[index])}`);
    if (failures[index]) lines.push(`Failed checks: ${failures[index]}`);
    showTooltip(event, [label(times[index]), ...lines].join('\n'));
  });
  drawing.addEventListener('pointerleave', () => {
    cursor.style.display = 'none';
    hideTooltip();
  });
  node.replaceChildren(...grains, drawing);
};

const observer = new ResizeObserver((entries) => {
  for (const { target } of entries) target.redraw();
});

export const asTable = ({ times, series, format, label }) => {
  const details = element('details', {}, element('summary', {}, 'Show as table'));
  details.addEventListener('toggle', () => {
    if (details.children.length > 1) return;
    details.append(table([['Time'], ...series.map(({ name }) => [name, 'right'])],
      times.map((time, index) =>
        [label(time), ...series.map(({ values }) => format(values[index]))])));
  }, { once: true });
  return details;
};

export const legend = (entries) => element('ul', { className: 'legend' },
  ...entries.map(({ name, color }) => element('li', { vars: { '--color': color } }, name)));

export const chart = (options) => {
  if (!options.times.length) return element('p', {}, 'No data yet');
  const node = element('div', { className: 'chart' });
  node.redraw = () => draw(node, options);
  observer.observe(node);
  const key = options.series.length > 1 ? [legend(options.series)] : [];
  const numbers = options.table === false ? [] : [asTable(options)];
  return element('div', {}, ...key, node, ...numbers);
};

export const sparkline = (values) => {
  const top = niceTop(highestOf([{ values }]));
  const x = (index) => (index / Math.max(1, values.length - 1)) * 120;
  const path = shape('path', { class: 'curve', d: linePath(values, x, (v) => 28 - (v / top) * 26) });
  path.style.setProperty('--color', 'var(--ink)');
  return shape('svg', { viewBox: '0 0 120 30', height: 30, 'aria-hidden': 'true' }, path);
};
