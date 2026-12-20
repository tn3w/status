const formatter = (options) => {
  const format = new Intl.NumberFormat('en', options);
  return (value) => (value === null || value === undefined ? '–' : format.format(value));
};

export const number = formatter({ maximumFractionDigits: 1 });
export const compact = formatter({ notation: 'compact', maximumFractionDigits: 1 });
export const ms = (value) => (Number.isFinite(value) ? `${number(Math.round(value))} ms` : '–');

export const percent = (share, digits = 1) =>
  (Number.isFinite(share) ? `${(share * 100).toFixed(digits)} %` : '–');

export const uptime = (value) => {
  if (value === null) return '–';
  return value === 100 ? '100 %' : `${value.toFixed(value > 99.9 ? 3 : 2)} %`;
};

export const bytes = (value) => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const step = Math.min(Math.floor(Math.log10(Math.max(value, 1)) / 3), 4);
  return `${number(value / 1000 ** step)} ${units[step]}`;
};

export const duration = (seconds) => {
  if (seconds < 90) return `${Math.round(seconds)} seconds`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes`;
  if (seconds < 172800) return `${Math.round(seconds / 3600)} hours`;
  return `${Math.round(seconds / 86400)} days`;
};

const dateFormat = (options) => {
  const format = new Intl.DateTimeFormat('en-GB', options);
  return (time) => format.format(time * 1000);
};

export const clock = dateFormat({ hour: '2-digit', minute: '2-digit' });
export const dayName = dateFormat({ day: 'numeric', month: 'short', timeZone: 'UTC' });
export const moment = dateFormat({ dateStyle: 'medium', timeStyle: 'short' });

const regions = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
const special = { T1: 'Tor', XX: 'Unknown', other: 'Other' };

export const country = (code) => {
  if (special[code]) return special[code];
  return /^[A-Z]{2}$/.test(code) ? regions.of(code) ?? code : code;
};
