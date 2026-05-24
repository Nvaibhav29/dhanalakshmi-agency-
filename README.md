# 🏪 CollectPro — Distributor Collection Management System

A live, hosted web app for managing distributor store bills and daily collections.  
**Owner and Employee can access from anywhere — phone or PC.**

---

## 📦 Tech Stack (All Free)
- **Frontend**: HTML + CSS + Vanilla JS
- **Database + Auth**: Supabase (PostgreSQL + Realtime)
- **Hosting**: Netlify (live URL)

---

## 🚀 Setup Guide (Do This Once)

### Step 1 — Create Supabase Project
1. Go to [supabase.com](https://supabase.com) → Sign up free → **New Project**
2. Set a project name, DB password, pick region **Singapore** (closest to India)
3. Wait ~2 minutes for project to initialize

---

### Step 2 — Run the Database Schema

1. In Supabase dashboard → click **SQL Editor** (left sidebar) → **New Query**
2. **Copy ALL of the SQL below** and paste it into the editor:

```sql
-- ============================================================
--   DISTRIBUTOR COLLECTION MANAGEMENT — SUPABASE SCHEMA
--   Run this entire block in Supabase SQL Editor (one shot)
-- ============================================================

-- STEP 1: TABLES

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

-- Collections (daily payment entries)
CREATE TABLE IF NOT EXISTS collections (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id          UUID NOT NULL REFERENCES bills(id) ON DELETE RESTRICT,
  store_id         UUID NOT NULL REFERENCES stores(id),
  employee_id      UUID NOT NULL REFERENCES profiles(id),
  amount_collected NUMERIC(12,2) NOT NULL CHECK (amount_collected > 0),
  collected_at     TIMESTAMPTZ DEFAULT NOW(),
  notes            TEXT DEFAULT ''
);

-- STEP 2: TRIGGERS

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

-- Auto-update bill when collection is entered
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

-- STEP 3: ROW LEVEL SECURITY

ALTER TABLE profiles    ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores      ENABLE ROW LEVEL SECURITY;
ALTER TABLE bills       ENABLE ROW LEVEL SECURITY;
ALTER TABLE collections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_read"      ON profiles;
DROP POLICY IF EXISTS "profiles_insert"    ON profiles;
DROP POLICY IF EXISTS "stores_read"        ON stores;
DROP POLICY IF EXISTS "stores_owner_write" ON stores;
DROP POLICY IF EXISTS "bills_read"         ON bills;
DROP POLICY IF EXISTS "bills_owner_insert" ON bills;
DROP POLICY IF EXISTS "bills_update_any"   ON bills;
DROP POLICY IF EXISTS "collections_read"   ON collections;
DROP POLICY IF EXISTS "collections_insert" ON collections;

CREATE POLICY "profiles_read" ON profiles
  FOR SELECT TO authenticated
  USING (
    auth.uid() = id
    OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'owner')
  );

CREATE POLICY "profiles_insert" ON profiles
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "stores_read" ON stores
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "stores_owner_write" ON stores
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'owner'))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'owner'));

CREATE POLICY "bills_read" ON bills
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "bills_owner_insert" ON bills
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'owner'));

CREATE POLICY "bills_update_any" ON bills
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "collections_read" ON collections
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "collections_insert" ON collections
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = employee_id);

-- STEP 4: ENABLE REALTIME
ALTER PUBLICATION supabase_realtime ADD TABLE collections;
ALTER PUBLICATION supabase_realtime ADD TABLE bills;
```

3. Click the green **Run** button — you should see "Success. No rows returned."

---

### Step 3 — Create User Accounts

1. Supabase dashboard → **Authentication** → **Users** → **Add User** → **Create New User**
2. Create the **Owner** account first:
   - Email: `owner@yourcompany.com`, set a password
   - After creating, in **SQL Editor** run this (replace the email):
   ```sql
   UPDATE profiles SET name = 'Owner Name', role = 'owner'
   WHERE id = (SELECT id FROM auth.users WHERE email = 'owner@yourcompany.com');
   ```
3. Create the **Employee** account:
   - Email: `employee@yourcompany.com`, set a password
   - Profile is auto-created with role `employee`. Update the name:
   ```sql
   UPDATE profiles SET name = 'Employee Name'
   WHERE id = (SELECT id FROM auth.users WHERE email = 'employee@yourcompany.com');
   ```

---

### Step 4 — Add Your Supabase Keys to the App

1. Supabase dashboard → **Project Settings** (gear icon) → **API**
2. Copy these two values:
   - **Project URL** (e.g. `https://abcdefgh.supabase.co`)
   - **anon / public** key (long string starting with `eyJ...`)
3. Open `js/config.js` and replace the placeholders:

```js
const SUPABASE_URL      = 'https://abcdefgh.supabase.co';   // ← your URL
const SUPABASE_ANON_KEY = 'eyJhbGci...';                    // ← your anon key
```

---

### Step 5 — Deploy to Netlify (Get Your Live URL)

**Option A — Drag & Drop (Easiest):**
1. Go to [netlify.com](https://netlify.com) → Sign up free
2. From dashboard → **Add new site** → **Deploy manually**
3. Drag and drop the entire `col_proj` folder onto the page
4. Done! You get a live URL like `https://amazing-name-123.netlify.app`

**Option B — GitHub Auto-Deploy (Recommended):**
1. Push this repo to GitHub (see GitHub section below)
2. Netlify → **Add new site** → **Import from Git** → connect your GitHub repo
3. Every time you push code changes, Netlify auto-deploys ✨

Share the live URL with your owner and employee — they just open it in any browser!

---

## 👤 Roles

| Role | Permissions |
|---|---|
| **Owner** | Add stores, Add bills, View all collections, View outstanding balances, Live realtime dashboard |
| **Employee** | Enter daily collections, View bill history, Generate & print daily report |

---

## 🔄 How It Works

```
Owner adds Store → Owner adds Bill → Employee visits store
     → Employee enters collection amount in app
     → Balance auto-updates (₹1000 bill - ₹200 paid = ₹800 remaining)
     → Owner sees live update on dashboard
     → Employee prints daily report at end of day
```

---

## 📁 File Structure

```
col_proj/
├── index.html              ← Login page (both roles)
├── css/style.css           ← All styles (dark theme)
├── js/
│   ├── config.js           ← ⚠️ Put your Supabase keys HERE
│   └── utils.js            ← Shared helpers
├── owner/
│   ├── dashboard.html      ← Live stats + realtime updates
│   ├── stores.html         ← Add/view stores
│   ├── bills.html          ← Add bills + payment history
│   └── reports.html        ← Daily + outstanding reports
├── employee/
│   ├── dashboard.html      ← Store list with pending badges
│   ├── collect.html        ← Enter collection (main screen)
│   ├── history.html        ← Bill payment timeline
│   └── report.html         ← Daily report + print
├── supabase-schema.sql     ← SQL backup (same as above)
├── netlify.toml            ← Netlify config
└── README.md               ← This file
```

---

## 📱 Mobile Friendly
Fully responsive — employees can use it on Android/iPhone in the field.

---

## ❓ Links
- Supabase: https://supabase.com/docs
- Netlify: https://docs.netlify.com
