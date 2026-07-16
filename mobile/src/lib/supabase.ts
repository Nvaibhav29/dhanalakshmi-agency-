// src/lib/supabase.ts
import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SUPABASE_URL  = 'https://qfuguaeeuokhkgmuwizj.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFmdWd1YWVldW9raGtnbXV3aXpqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk2MjE0NzksImV4cCI6MjA5NTE5NzQ3OX0.v5_8ZKCD6UFMu6u3UIWmml6ybRCtnYepcQoE50k5gTg';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON, {
  auth: {
    storage:            AsyncStorage,
    autoRefreshToken:   true,
    persistSession:     true,
    detectSessionInUrl: false,
  },
});

export type Profile = {
  id:    string;
  name:  string;
  role:  'owner' | 'employee';
  email?: string;
};
