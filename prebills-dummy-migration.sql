-- Add is_dummy column to pre_bills table
-- Run this in Supabase → SQL Editor

ALTER TABLE pre_bills ADD COLUMN IF NOT EXISTS is_dummy BOOLEAN DEFAULT FALSE;

-- Done!
SELECT 'Migration complete' AS status;
