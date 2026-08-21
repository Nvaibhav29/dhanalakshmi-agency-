// src/screens/LoginScreen.tsx
import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, Alert,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';

interface Props { onLoginSuccess?: () => void; }

export default function LoginScreen({ onLoginSuccess }: Props) {
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');

  const handleLogin = async () => {
    if (!email || !password) { setError('Enter email and password'); return; }
    setLoading(true); setError('');
    try {
      const { data, error: authErr } = await supabase.auth.signInWithPassword({ email, password });
      if (authErr) { setError(authErr.message === 'Invalid login credentials' ? 'Invalid email or password' : authErr.message); return; }

      const { data: profile, error: profErr } = await supabase
        .from('profiles').select('*').eq('id', data.user.id).single();
      if (profErr || !profile) { setError('Profile not found'); await supabase.auth.signOut(); return; }
      if (profile.role !== 'employee' && profile.role !== 'owner') { setError('Access denied'); await supabase.auth.signOut(); return; }

      // Notify App.tsx to proceed to PIN setup/verify
      onLoginSuccess?.();
    } catch (e: any) { setError('Connection error: ' + e.message); }
    finally { setLoading(false); }
  };

  return (
    <KeyboardAvoidingView
      style={s.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'android' ? 0 : 0}
    >
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >

        {/* Brand */}
        <View style={s.brand}>
          <View style={s.logoCircle}><Text style={s.logoEmoji}>🏪</Text></View>
          <Text style={s.appName}>CollectPro</Text>
          <Text style={s.appSub}>Collection Management</Text>
        </View>

        {/* Card */}
        <View style={s.card}>
          <Text style={s.heading}>Welcome Back</Text>
          <Text style={s.subheading}>Sign in to continue</Text>

          {!!error && <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View>}

          {/* Email */}
          <View style={s.inputWrap}>
            <Text style={s.inputLabel}>EMAIL</Text>
            <View style={s.inputRow}>
              <Text style={s.inputIcon}>✉️</Text>
              <TextInput
                style={s.input}
                placeholder="you@example.com"
                placeholderTextColor={colors.textDim}
                value={email} onChangeText={setEmail}
                keyboardType="email-address" autoCapitalize="none"
              />
            </View>
          </View>

          {/* Password */}
          <View style={s.inputWrap}>
            <Text style={s.inputLabel}>PASSWORD</Text>
            <View style={s.inputRow}>
              <Text style={s.inputIcon}>🔒</Text>
              <TextInput
                style={[s.input, { flex: 1 }]}
                placeholder="Enter your password"
                placeholderTextColor={colors.textDim}
                value={password} onChangeText={setPassword}
                secureTextEntry={!showPass}
              />
              <TouchableOpacity onPress={() => setShowPass(!showPass)} style={s.eyeBtn}>
                <Text style={s.eyeIcon}>{showPass ? '🙈' : '👁️'}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Sign In */}
          <TouchableOpacity style={[s.btn, loading && s.btnDisabled]} onPress={handleLogin} disabled={loading} activeOpacity={0.8}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Sign In</Text>}
          </TouchableOpacity>
        </View>

        <Text style={s.version}>CollectPro v2.1 · Dhanalakshmi Agency</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root:         { flex: 1, backgroundColor: colors.bg },
  scroll:       { flexGrow: 1, justifyContent: 'center', padding: 24 },
  brand:        { alignItems: 'center', marginBottom: 32 },
  logoCircle:   { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  logoEmoji:    { fontSize: 32 },
  appName:      { fontSize: 28, fontWeight: '800', color: colors.text, letterSpacing: -0.5 },
  appSub:       { fontSize: 14, color: colors.textMuted, marginTop: 2 },
  card:         { backgroundColor: colors.bgCard, borderRadius: 20, padding: 24, borderWidth: 1, borderColor: colors.border },
  heading:      { fontSize: 22, fontWeight: '700', color: colors.text, marginBottom: 4 },
  subheading:   { fontSize: 14, color: colors.textMuted, marginBottom: 20 },
  errorBox:     { backgroundColor: 'rgba(239,68,68,0.12)', borderRadius: 10, padding: 12, marginBottom: 16, borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)' },
  errorText:    { color: colors.danger, fontSize: 13 },
  inputWrap:    { marginBottom: 16 },
  inputLabel:   { fontSize: 10, fontWeight: '600', color: colors.textDim, letterSpacing: 1.2, marginBottom: 6 },
  inputRow:     { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgInput, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, height: 52 },
  inputIcon:    { fontSize: 16, marginRight: 10 },
  input:        { flex: 1, color: colors.text, fontSize: 15 },
  eyeBtn:       { padding: 4 },
  eyeIcon:      { fontSize: 16 },
  btn:          { backgroundColor: colors.accent, borderRadius: 14, height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  btnDisabled:  { opacity: 0.6 },
  btnText:      { color: '#fff', fontSize: 16, fontWeight: '700' },
  version:      { textAlign: 'center', color: colors.textDim, fontSize: 12, marginTop: 24 },
});
