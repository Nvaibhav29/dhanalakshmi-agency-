// Supabase client initialization
const SUPABASE_URL  = 'https://qfuguaeeuokhkgmuwizj.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFmdWd1YWVldW9raGtnbXV3aXpqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk2MjE0NzksImV4cCI6MjA5NTE5NzQ3OX0.v5_8ZKCD6UFMu6u3UIWmml6ybRCtnYepcQoE50k5gTg';

const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON);

// ─── Auth helpers ────────────────────────────────────────────────────────────
async function getSession() {
  const { data: { session } } = await _supabase.auth.getSession();
  return session;
}

async function getUserProfile() {
  const { data: { user } } = await _supabase.auth.getUser();
  if (!user) return null;
  const { data } = await _supabase.from('profiles').select('*').eq('id', user.id).single();
  return data;
}
