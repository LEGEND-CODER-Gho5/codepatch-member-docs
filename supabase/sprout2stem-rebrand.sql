-- Sprout2STEM rebrand: overwrite the old organization name stored in Supabase
-- (Code Patch STEM, then Klique Stem). The portal shows Sprout2STEM whatever this
-- says (src/lib/server/settings.ts); this keeps Admin -> Settings showing it too.
-- Run once in Supabase -> SQL Editor. Safe to re-run.
UPDATE application_settings
SET organization_name = 'Sprout2STEM', updated_at = now()
WHERE id = 1;

-- Verify (should return: Sprout2STEM)
SELECT organization_name, chapter_name FROM application_settings WHERE id = 1;
