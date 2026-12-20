export const find = (selector) => document.querySelector(selector);

export const element = (tag, { data = {}, vars = {}, ...properties } = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), properties);
  Object.assign(node.dataset, data);
  for (const [name, value] of Object.entries(vars)) node.style.setProperty(name, value);
  node.append(...children);
  return node;
};

const svgNamespace = 'http://www.w3.org/2000/svg';

export const shape = (tag, attributes = {}, ...children) => {
  const node = document.createElementNS(svgNamespace, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
};

export const table = (head, rows) => element('div', { className: 'scroll' },
  element('table', {},
    element('thead', {}, element('tr', {},
      ...head.map(([name, className = '']) => element('th', { className }, name)))),
    element('tbody', {}, ...rows.map((cells) => element('tr', {},
      ...cells.map((cell, index) =>
        element('td', { className: head[index][1] ?? '' }, cell)))))));

const tooltip = find('#tooltip');

export const showTooltip = (event, text) => {
  tooltip.textContent = text;
  tooltip.hidden = false;
  const { width, height } = tooltip.getBoundingClientRect();
  const left = Math.min(event.clientX + 14, innerWidth - width - 8);
  const above = event.clientY - height - 12;
  tooltip.style.left = `${Math.max(8, left)}px`;
  tooltip.style.top = `${above > 8 ? above : event.clientY + 18}px`;
};

export const hideTooltip = () => { tooltip.hidden = true; };

export const withTooltip = (node, text) => {
  node.addEventListener('pointermove', (event) => showTooltip(event, text));
  node.addEventListener('pointerleave', hideTooltip);
  return node;
};
