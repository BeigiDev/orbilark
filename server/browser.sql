-- Keep sorted facet reads away from multi-page job descriptions. The indexed title
-- expression matches the translated title used for the specialty calculation.
CREATE INDEX browse_newest ON listings(vertical,open,posted DESC,id DESC,
  expires,workplace,employment,seniority,category,source,contact,market,language,
  worldwide,salary,coalesce(english->>'title',title));
PRAGMA user_version=4;
