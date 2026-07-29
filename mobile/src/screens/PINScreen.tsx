// src/screens/PINScreen.tsx
import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  Animated, Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';

const PIN_KEY = 'app_user_pin';

interface Props {
  mode: 'setup' | 'verify';
  onSuccess: () => void;
  onLogout: () => void;
  userName?: string;
}

export default function PINScreen({ mode, onSuccess, onLogout, userName }: Props) {
  const [pin,        setPin]        = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [step,       setStep]       = useState<'enter' | 'confirm'>('enter');
  const [error,      setError]      = useState('');
  const shakeAnim = useRef(new Animated.Value(0)).current;

  const shake = () => {
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  };

  useEffect(() => {
    if (mode === 'setup') {
      if (step === 'enter' && pin.length === 4) {
        // Save first PIN into confirmPin, then move to confirm step
        setTimeout(() => { setConfirmPin(pin); setStep('confirm'); setPin(''); }, 150);
      } else if (step === 'confirm' && pin.length === 4) {
        if (pin === confirmPin) {
          AsyncStorage.setItem(PIN_KEY, pin).then(() => onSuccess());
        } else {
          setError('PINs do not match. Try again.');
          shake();
          setTimeout(() => { setPin(''); setStep('enter'); setConfirmPin(''); setError(''); }, 800);
        }
      }
    } else {
      // verify mode
      if (pin.length === 4) {
        AsyncStorage.getItem(PIN_KEY).then(stored => {
          if (stored === pin) {
            onSuccess();
          } else {
            setError('Incorrect PIN');
            shake();
            setTimeout(() => { setPin(''); setError(''); }, 700);
          }
        });
      }
    }
  }, [pin]);

  const press = (digit: string) => {
    if (pin.length < 4) setPin(p => p + digit);
  };
  const del = () => { if (pin.length > 0) setPin(p => p.slice(0, -1)); };

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout', style: 'destructive', onPress: async () => {
          await AsyncStorage.removeItem(PIN_KEY);
          await supabase.auth.signOut();
          onLogout();
        }
      },
    ]);
  };

  const title = mode === 'setup'
    ? (step === 'enter' ? 'Set a 4-Digit PIN' : 'Confirm Your PIN')
    : 'Enter PIN';

  const subtitle = mode === 'setup'
    ? (step === 'enter' ? 'Choose a PIN to unlock the app quickly' : 'Re-enter the same PIN to confirm')
    : (userName ? `Welcome back, ${userName}` : 'Enter your PIN to continue');

  const KEYS = ['1','2','3','4','5','6','7','8','9','','0','⌫'];

  return (
    <View style={s.root}>
      <StatusBar style="light" />

      {/* Logo */}
      <View style={s.top}>
        <View style={s.logoCircle}>
          <Text style={s.logoEmoji}>🔐</Text>
        </View>
        <Text style={s.appName}>CollectPro</Text>
        <Text style={s.title}>{title}</Text>
        <Text style={s.subtitle}>{subtitle}</Text>
      </View>

      {/* PIN Dots */}
      <Animated.View style={[s.dotsRow, { transform: [{ translateX: shakeAnim }] }]}>
        {[0, 1, 2, 3].map(i => (
          <View key={i} style={[s.dot, i < pin.length && s.dotFilled]} />
        ))}
      </Animated.View>

      {/* Error */}
      {!!error && <Text style={s.error}>{error}</Text>}

      {/* Number Pad */}
      <View style={s.pad}>
        {KEYS.map((k, i) => (
          k === '' ? <View key={i} style={s.keyEmpty} /> :
          k === '⌫' ? (
            <TouchableOpacity key={i} style={s.keyDel} onPress={del} activeOpacity={0.7}>
              <Text style={s.keyDelText}>⌫</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity key={i} style={s.key} onPress={() => press(k)} activeOpacity={0.7}>
              <Text style={s.keyText}>{k}</Text>
            </TouchableOpacity>
          )
        ))}
      </View>

      {/* Logout / Skip */}
      {mode === 'verify' && (
        <TouchableOpacity style={s.logoutBtn} onPress={handleLogout}>
          <Text style={s.logoutText}>Logout</Text>
        </TouchableOpacity>
      )}
      {mode === 'setup' && (
        <TouchableOpacity style={s.logoutBtn} onPress={onSuccess}>
          <Text style={s.logoutText}>Skip for now</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root:       { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 48, paddingHorizontal: 24 },
  top:        { alignItems: 'center', marginTop: 16 },
  logoCircle: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  logoEmoji:  { fontSize: 32 },
  appName:    { fontSize: 22, fontWeight: '800', color: colors.text, letterSpacing: -0.5, marginBottom: 20 },
  title:      { fontSize: 20, fontWeight: '700', color: colors.text, marginBottom: 6 },
  subtitle:   { fontSize: 14, color: colors.textMuted, textAlign: 'center' },

  dotsRow:    { flexDirection: 'row', gap: 20, marginVertical: 8 },
  dot:        { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.border, backgroundColor: 'transparent' },
  dotFilled:  { backgroundColor: colors.accent, borderColor: colors.accent },

  error:      { color: colors.danger, fontSize: 13, fontWeight: '600' },

  pad:        { flexDirection: 'row', flexWrap: 'wrap', width: 300, gap: 12, justifyContent: 'center' },
  key:        { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  keyText:    { fontSize: 28, fontWeight: '600', color: colors.text },
  keyDel:     { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  keyDelText: { fontSize: 22, color: colors.textMuted },
  keyEmpty:   { width: 84, height: 84 },

  logoutBtn:  { paddingVertical: 12, paddingHorizontal: 24 },
  logoutText: { color: colors.textDim, fontSize: 14, fontWeight: '600' },
});

export { PIN_KEY };
