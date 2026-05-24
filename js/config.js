// ============================================================
//  SUPABASE CONFIGURATION
//  Replace YOUR_SUPABASE_URL and YOUR_SUPABASE_ANON_KEY
//  with your actual values from supabase.com → Project Settings → API
// ============================================================

const SUPABASE_URL      = 'YOUR_SUPABASE_URL';
const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';

// Initialize the Supabase client (SDK loaded via CDN in HTML)
const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
