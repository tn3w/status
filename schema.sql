CREATE TABLE IF NOT EXISTS samples (
  site TEXT NOT NULL,
  kind TEXT NOT NULL,
  time INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (site, kind, time)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS incidents (
  site TEXT NOT NULL,
  service TEXT NOT NULL,
  start INTEGER NOT NULL,
  end INTEGER,
  cause TEXT NOT NULL,
  PRIMARY KEY (site, service, start)
) WITHOUT ROWID;
