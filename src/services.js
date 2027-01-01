const page = (id, name) => ({
  id, name, site: 'tn3w.dev', url: `https://${id}.tn3w.dev/`,
});

const randomBook = 'https://shlf.bid/api/v1/search'
  + '?sort=random&language=en&cover=true&limit=1';

export const services = [
  { ...page('www', 'Website'), contains: 'TN3W', world: '/' },
  {
    ...page('ip', 'IP lookup'),
    check: 'https://ip.tn3w.dev/country/1.1.1.1', contains: 'AU', strict: true,
    world: '/api/ip/1.1.1.1', browser: 'https://ip.tn3w.dev/ip',
  },
  {
    ...page('ua', 'User agent lookup'),
    check: 'https://ua.tn3w.dev/api?ua=curl/8.0', contains: '"name":"curl"',
    world: '/api?ua=curl/8.0', browser: 'https://ua.tn3w.dev/api?ua=curl/8.0',
  },
  {
    ...page('barcode', 'Barcode lookup'),
    check: 'https://barcode.tn3w.dev/api/gtin/3017620422003', contains: 'Nutella',
    world: '/api/gtin/3017620422003',
    browser: 'https://barcode.tn3w.dev/api/gtin/3017620422003',
  },
  {
    ...page('cl-skip', 'Challenge test'),
    challenge: true,
  },
  page('stem', 'stem'),
  page('vanguards', 'vanguards'),
  page('genom', 'genom'),
  page('flask-vouch', 'flask-Vouch'),
  page('is-protonvpn', 'Is ProtonVPN?'),
  {
    id: 'shelf', site: 'shlf.bid', name: 'Website',
    url: 'https://shlf.bid/', contains: 'Shelf', cached: true, world: '/',
  },
  {
    id: 'install', site: 'shlf.bid', name: 'Install',
    url: 'https://app.shlf.bid/', contains: 'Android', cached: true, world: '/',
  },
  {
    id: 'api', site: 'shlf.bid', name: 'API', url: 'https://shlf.bid/api',
    world: '/api/v1/search?q=dune',
    parts: [
      { url: 'https://shlf.bid/api/v1/search?q=dune', contains: 'Frank Herbert' },
      { url: 'https://shlf.bid/api/v1/works/893414', contains: 'Dune' },
    ],
    browser: randomBook,
  },
  {
    id: 'covers', site: 'shlf.bid', name: 'Covers', url: 'https://shlf.bid/random',
    world: true,
    find: async () => {
      const { results: [book] } = await (await fetch(randomBook)).json();
      return book && `https://shlf.bid/book/${book.id}/${book.language}/160.avif`;
    },
  },
  {
    id: 'downloads', site: 'shlf.bid', name: 'Downloads',
    url: 'https://dl.shlf.bid/catalogue/manifest.json', contains: '"segments"',
    world: '/catalogue/manifest.json',
    browser: 'https://dl.shlf.bid/catalogue/manifest.json',
  },
];

export const hosts = [
  'tn3w.dev', 'shlf.bid', 'www.shlf.bid',
  ...new Set(services.map(({ url }) => new URL(url).hostname)),
].filter((host, index, all) => all.indexOf(host) === index);

export const sites = ['tn3w.dev', 'shlf.bid'];

const dataOf = {
  'tn3w.dev': ['iplore', 'atlas', 'abuse', 'rdns', 'uaid', 'barcode'],
  'shlf.bid': ['catalogue', 'crawl'],
};

const pick = (object, keys) =>
  Object.fromEntries(keys.filter((key) => key in object).map((key) => [key, object[key]]));

const servicesOf = (site) =>
  services.filter((service) => service.site === site).map(({ id }) => id);

export const splitResults = (results) =>
  Object.fromEntries(sites.map((site) => [site, pick(results, servicesOf(site))]));

export const splitReport = ({ sent, data }) =>
  Object.fromEntries(sites.map((site) => [site, { sent, data: pick(data, dataOf[site]) }]));
