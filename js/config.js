// ============================================================
//  SUPABASE CONFIGURATION
//  Replace YOUR_SUPABASE_URL and YOUR_SUPABASE_ANON_KEY
//  with your actual values from supabase.com → Project Settings → API
// ============================================================

const SUPABASE_URL      = 'https://qfuguaeeuokhkgmuwizj.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFmdWd1YWVldW9raGtnbXV3aXpqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk2MjE0NzksImV4cCI6MjA5NTE5NzQ3OX0.v5_8ZKCD6UFMu6u3UIWmml6ybRCtnYepcQoE50k5gTg';

// Initialize the Supabase client (SDK loaded via CDN in HTML)
const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
