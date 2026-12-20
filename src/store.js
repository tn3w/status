const write = `INSERT INTO samples (site, kind, time, data) VALUES (?, ?, ?, ?)
  ON CONFLICT (site, kind, time) DO UPDATE SET data = excluded.data`;

export const save = (db, kind, time, dataBySite) =>
  db.batch(Object.entries(dataBySite).map(([site, data]) =>
    db.prepare(write).bind(site, kind, time, JSON.stringify(data))));

export const values = async (db, site, kind, start, end) => {
  const { results } = await db.prepare(`SELECT data FROM samples
    WHERE site = ? AND kind = ? AND time >= ? AND time < ? ORDER BY time`)
    .bind(site, kind, start, end).all();
  return results.map(({ data }) => JSON.parse(data));
};

export const latest = async (db, site, kind) => {
  const row = await db.prepare(`SELECT time, data FROM samples
    WHERE site = ? AND kind = ? ORDER BY time DESC LIMIT 1`).bind(site, kind).first();
  return row && { time: row.time, data: JSON.parse(row.data) };
};

export const rangeAsJson = async (db, site, kind, start, end) => {
  const row = await db.prepare(`SELECT json_group_object(time, json(data)) AS body
    FROM samples WHERE site = ? AND kind = ? AND time >= ? AND time < ?`)
    .bind(site, kind, start, end).first();
  return row.body;
};

export const savePage = (db, site, name, now, parts) => {
  const selects = parts.map(([key, kind, seconds]) =>
    `'${key}', json((SELECT json_group_object(time, json(data)) FROM samples
      WHERE site = '${site}' AND kind = '${kind}' AND time >= ${now - seconds}))`);
  return db.prepare(`INSERT INTO samples (site, kind, time, data)
    SELECT '${site}', 'page-${name}', 0, json_object('built', ${now}, ${selects.join(', ')})
    WHERE true
    ON CONFLICT (site, kind, time) DO UPDATE SET data = excluded.data`).run();
};

export const removeOld = (db, sites, now, days) =>
  db.batch(sites.flatMap((site) => Object.entries(days).map(([kind, age]) =>
    db.prepare('DELETE FROM samples WHERE site = ? AND kind = ? AND time < ?')
      .bind(site, kind, now - age * 86400))));
