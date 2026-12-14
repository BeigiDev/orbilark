-- Schema v1. A job retains its identity when its preferred source changes.
CREATE TABLE sources (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, homepage TEXT NOT NULL,
  interval INTEGER NOT NULL, lastAttempt TEXT, lastSuccess TEXT, next TEXT, error TEXT,
  enabled INTEGER NOT NULL DEFAULT 1
) STRICT;
CREATE TABLE runs (
  id INTEGER PRIMARY KEY, source TEXT NOT NULL REFERENCES sources,
  started TEXT NOT NULL, finished TEXT, received INTEGER, accepted INTEGER, error TEXT
) STRICT;
CREATE INDEX runs_source_started ON runs(source, started DESC);
CREATE TABLE jobs (
  id INTEGER PRIMARY KEY, preferred INTEGER REFERENCES listings DEFERRABLE INITIALLY DEFERRED,
  firstSeen TEXT NOT NULL, saved INTEGER NOT NULL DEFAULT 0 CHECK(saved IN (0,1)),
  stage TEXT NOT NULL DEFAULT '' CHECK(stage IN ('','Applied','Interview','Offer','Rejected','Withdrawn')),
  notes TEXT NOT NULL DEFAULT '', updated TEXT NOT NULL DEFAULT ''
) STRICT;
CREATE TABLE listings (
  id INTEGER PRIMARY KEY, job INTEGER NOT NULL REFERENCES jobs,
  source TEXT NOT NULL REFERENCES sources, externalId TEXT NOT NULL,
  urlKey TEXT NOT NULL, signature TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)),
  company TEXT AS (payload->>'company') STORED,
  title TEXT AS (payload->>'title') STORED,
  workplace TEXT AS (payload->>'workplace') STORED,
  employment TEXT AS (payload->>'employment') STORED,
  seniority TEXT AS (payload->>'seniority') STORED,
  category TEXT AS (payload->>'category') STORED,
  worldwide INTEGER AS (payload->>'worldwide') STORED,
  salary TEXT AS (payload->>'salary') STORED,
  posted TEXT AS (payload->>'postedAt') STORED,
  expires TEXT AS (payload->>'expiresAt') STORED,
  lastSeen TEXT NOT NULL, open INTEGER NOT NULL DEFAULT 1 CHECK(open IN (0,1)),
  UNIQUE(source,externalId)
) STRICT;
CREATE INDEX by_url ON listings(urlKey);
CREATE INDEX by_signature ON listings(signature);
CREATE INDEX by_job ON listings(job,open);
CREATE INDEX by_preferred ON jobs(preferred);
CREATE INDEX by_date ON listings(open,posted DESC,id DESC);
CREATE INDEX by_workplace ON listings(open,workplace,posted DESC);
CREATE INDEX by_saved ON jobs(saved,updated DESC);
CREATE TABLE countries (
  listing INTEGER NOT NULL REFERENCES listings ON DELETE CASCADE,
  country TEXT NOT NULL, PRIMARY KEY(listing,country)
) WITHOUT ROWID, STRICT;
CREATE INDEX by_country ON countries(country,listing);
CREATE VIRTUAL TABLE keywords USING fts5(title,company,location,tags,metadata,description,
  tokenize="unicode61 remove_diacritics 2 tokenchars '+#'", prefix='2 3');
CREATE TRIGGER remove_keywords AFTER DELETE ON listings
BEGIN DELETE FROM keywords WHERE rowid=old.id; END;
PRAGMA user_version=1;
-- Keep faceted reads off the much larger JSON payload and overflow pages.
CREATE INDEX facet_scan ON listings(open,workplace,posted DESC,expires,source,category,employment,seniority,worldwide,salary,company);
CREATE INDEX source_health ON listings(source,open,expires);
