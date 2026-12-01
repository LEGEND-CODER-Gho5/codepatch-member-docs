-- Klique Stem rebrand: overwrite the old organization name stored in Supabase.
-- Run once in Supabase → SQL Editor. Safe to re-run.
UPDATE application_settings
SET organization_name = 'Klique Stem', updated_at = now()
WHERE id = 1;

-- Verify (should return: Klique Stem)
SELECT organization_name, chapter_name FROM application_settings WHERE id = 1;
