-- Both fresh installs and v1 upgrades run this once, in the open transaction.
-- Every pre-existing provider and listing remains in the jobs catalog.
ALTER TABLE sources ADD COLUMN vertical TEXT NOT NULL DEFAULT 'jobs';
ALTER TABLE listings ADD COLUMN vertical TEXT NOT NULL DEFAULT 'jobs';
ALTER TABLE listings ADD COLUMN contact TEXT NOT NULL DEFAULT '';
DROP INDEX facet_scan;
CREATE INDEX facet_scan ON listings(vertical,open,workplace,posted DESC,expires,source,category,employment,seniority,worldwide,salary,company,contact);
CREATE INDEX by_contact ON listings(vertical,contact,open);
PRAGMA user_version=2;
