-- ============================================================
--   DISTRIBUTOR COLLECTION MANAGEMENT — SUPABASE SCHEMA
--   Run this entire file in Supabase SQL Editor (one shot)
-- ============================================================

-- ============================================================
-- STEP 1: TABLES
-- ============================================================

-- Profiles (extends auth.users with name + role)
CREATE TABLE IF NOT EXISTS profiles (
  id        UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,
  role      TEXT NOT NULL CHECK (role IN ('owner', 'employee')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Stores
CREATE TABLE IF NOT EXISTS stores (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  route      TEXT NOT NULL DEFAULT 'General',
  phone      TEXT DEFAULT '',
  address    TEXT DEFAULT '',
  is_active  BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Bills
CREATE TABLE IF NOT EXISTS bills (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_no      TEXT NOT NULL UNIQUE,
  store_id     UUID NOT NULL REFERENCES stores(id) ON DELETE RESTRICT,
  total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount > 0),
  paid_amount  NUMERIC(12,2) DEFAULT 0 CHECK (paid_amount >= 0),
  balance      NUMERIC(12,2) DEFAULT 0,
  bill_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  status       TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'paid')),
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- Collections (payment entries)
CREATE TABLE IF NOT EXISTS collections (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id          UUID NOT NULL REFERENCES bills(id) ON DELETE RESTRICT,
  store_id         UUID NOT NULL REFERENCES stores(id),
  employee_id      UUID NOT NULL REFERENCES profiles(id),
  amount_collected NUMERIC(12,2) NOT NULL CHECK (amount_collected > 0),
  collected_at     TIMESTAMPTZ DEFAULT NOW(),
  notes            TEXT DEFAULT ''
);

-- ============================================================
-- STEP 2: TRIGGERS
-- ============================================================

-- Auto-set balance when bill is created
CREATE OR REPLACE FUNCTION set_initial_balance()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.balance := NEW.total_amount - NEW.paid_amount;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_initial_balance ON bills;
CREATE TRIGGER trigger_initial_balance
  BEFORE INSERT ON bills
  FOR EACH ROW EXECUTE FUNCTION set_initial_balance();

-- Auto-update bill paid_amount + balance + status when collection inserted
CREATE OR REPLACE FUNCTION update_bill_on_collection()
RETURNS TRIGGER SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql AS $$
DECLARE
  v_paid  NUMERIC;
  v_total NUMERIC;
BEGIN
  SELECT paid_amount + NEW.amount_collected, total_amount
  INTO v_paid, v_total
  FROM bills WHERE id = NEW.bill_id;

  UPDATE bills
  SET
    paid_amount = v_paid,
    balance     = v_total - v_paid,
    status      = CASE
                    WHEN v_paid >= v_total THEN 'paid'
                    WHEN v_paid > 0        THEN 'partial'
                    ELSE 'pending'
                  END
  WHERE id = NEW.bill_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_update_bill ON collections;
CREATE TRIGGER trigger_update_bill
  AFTER INSERT ON collections
  FOR EACH ROW EXECUTE FUNCTION update_bill_on_collection();

-- Auto-create profile when new auth user signs up
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO profiles (id, name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'role', 'employee')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ============================================================
-- STEP 3: ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE profiles   ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores     ENABLE ROW LEVEL SECURITY;
ALTER TABLE bills      ENABLE ROW LEVEL SECURITY;
ALTER TABLE collections ENABLE ROW LEVEL SECURITY;

-- Drop existing policies (safe to re-run)
DROP POLICY IF EXISTS "profiles_read"            ON profiles;
DROP POLICY IF EXISTS "profiles_insert"          ON profiles;
DROP POLICY IF EXISTS "stores_read"              ON stores;
DROP POLICY IF EXISTS "stores_owner_write"       ON stores;
DROP POLICY IF EXISTS "bills_read"               ON bills;
DROP POLICY IF EXISTS "bills_owner_insert"       ON bills;
DROP POLICY IF EXISTS "bills_update_any"         ON bills;
DROP POLICY IF EXISTS "collections_read"         ON collections;
DROP POLICY IF EXISTS "collections_insert"       ON collections;

-- PROFILES
CREATE POLICY "profiles_read" ON profiles
  FOR SELECT TO authenticated
  USING (
    auth.uid() = id
    OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'owner')
  );

CREATE POLICY "profiles_insert" ON profiles
  FOR INSERT TO authenticated WITH CHECK (true);

-- STORES
CREATE POLICY "stores_read" ON stores
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "stores_owner_write" ON stores
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'owner'))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'owner'));

-- BILLS
CREATE POLICY "bills_read" ON bills
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "bills_owner_insert" ON bills
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'owner'));

-- Allow trigger (SECURITY DEFINER) to update bills
CREATE POLICY "bills_update_any" ON bills
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- COLLECTIONS
CREATE POLICY "collections_read" ON collections
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "collections_insert" ON collections
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = employee_id);

-- ============================================================
-- STEP 4: ENABLE REALTIME
-- ============================================================
ALTER PUBLICATION supabase_realtime ADD TABLE collections;
ALTER PUBLICATION supabase_realtime ADD TABLE bills;

-- ============================================================
-- STEP 5: SEED SAMPLE ROUTES (Optional - delete if not needed)
-- ============================================================
-- After creating users via Auth dashboard, run:
-- INSERT INTO profiles (id, name, role) VALUES ('USER_UUID', 'Owner Name', 'owner');
-- The trigger above handles this automatically if you pass metadata on signup.

-- ============================================================
-- DONE! Schema is ready.
-- Next: Create users in Supabase Auth Dashboard with metadata:
--   { "name": "Owner Name", "role": "owner" }
--   { "name": "Employee Name", "role": "employee" }
-- ============================================================
