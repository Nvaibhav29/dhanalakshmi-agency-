-- ============================================================
--   MIGRATION: Add store_code, store_type, gst_no to stores
--   + Allow employees to add bills
--   Run this in Supabase SQL Editor
-- ============================================================

-- Change 1: Add new store fields
ALTER TABLE stores ADD COLUMN IF NOT EXISTS store_code TEXT DEFAULT '';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS store_type TEXT DEFAULT 'GS';
ALTER TABLE stores ADD COLUMN IF NOT EXISTS gst_no    TEXT DEFAULT '';

-- Change 2: Allow employees to also insert bills
DROP POLICY IF EXISTS "bills_owner_insert" ON bills;
CREATE POLICY "bills_insert_any" ON bills
  FOR INSERT TO authenticated WITH CHECK (true);

-- Done!
SELECT 'Migration complete' AS status;
