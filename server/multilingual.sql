-- Originals stay in payload. English is a replaceable, bilingual FTS projection.
ALTER TABLE listings ADD COLUMN market TEXT NOT NULL DEFAULT '';
ALTER TABLE listings ADD COLUMN language TEXT NOT NULL DEFAULT '';
ALTER TABLE listings ADD COLUMN english TEXT CHECK(english IS NULL OR json_valid(english));
UPDATE listings SET language=CASE WHEN source LIKE 'v2ex-%' THEN 'zh' ELSE 'en' END,
 market=CASE WHEN source LIKE 'v2ex-%' THEN 'China' ELSE '' END WHERE vertical='freelance';
CREATE INDEX localized ON listings(vertical,open,language,market,contact);
PRAGMA user_version=3;
