// App.tsx
import { enableScreens } from 'react-native-screens';
enableScreens();

import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './src/lib/supabase';
import { colors } from './src/theme/colors';
import LoginScreen  from './src/screens/LoginScreen';
import AppNavigator from './src/navigation/AppNavigator';
import PINScreen, { PIN_KEY } from './src/screens/PINScreen';

// Auth states
// 'loading'   → checking session + PIN
// 'login'     → no session, show login
// 'pinSetup'  → logged in but no PIN set yet
// 'pin'       → logged in + PIN set, ask for PIN
// 'app'       → fully authenticated, show app
type AuthState = 'loading' | 'login' | 'pinSetup' | 'pin' | 'app';

export default function App() {
  const [authState, setAuthState] = useState<AuthState>('loading');
  const [session,   setSession]   = useState<any>(null);
  const [userName,  setUserName]  = useState('');

  const checkAuth = async (sess: any) => {
    if (!sess) { setAuthState('login'); return; }

    // Get user name for greeting
    try {
      const { data } = await supabase.from('profiles').select('name').eq('id', sess.user.id).single();
      if (data?.name) setUserName(data.name.split(' ')[0]);
    } catch {}

    // Check if PIN is already set
    const storedPin = await AsyncStorage.getItem(PIN_KEY);
    if (storedPin) {
      setAuthState('pin');
    } else {
      setAuthState('pinSetup');
    }
  };

  useEffect(() => {
    // Initial session check
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      checkAuth(session);
    }).catch(() => setAuthState('login'));

    // Listen for auth changes (login / logout)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, sess) => {
      setSession(sess);
      if (!sess) {
        // Logged out
        setAuthState('login');
      }
      // On login, checkAuth is called from LoginScreen via onLoginSuccess
    });
    return () => subscription.unsubscribe();
  }, []);

  if (authState === 'loading') {
    return (
      <View style={s.splash}>
        <StatusBar style="light" />
        <Text style={s.splashLogo}>🏪</Text>
        <Text style={s.splashName}>CollectPro</Text>
        <ActivityIndicator color={colors.accent} size="large" style={{ marginTop: 32 }} />
      </View>
    );
  }

  if (authState === 'login') {
    return (
      <LoginScreen
        onLoginSuccess={async () => {
          const { data: { session } } = await supabase.auth.getSession();
          setSession(session);
          await checkAuth(session);
        }}
      />
    );
  }

  if (authState === 'pinSetup') {
    return (
      <PINScreen
        mode="setup"
        onSuccess={() => setAuthState('app')}
        onLogout={async () => {
          await AsyncStorage.removeItem(PIN_KEY);
          await supabase.auth.signOut();
          setAuthState('login');
        }}
      />
    );
  }

  if (authState === 'pin') {
    return (
      <PINScreen
        mode="verify"
        userName={userName}
        onSuccess={() => setAuthState('app')}
        onLogout={() => setAuthState('login')}
      />
    );
  }

  // authState === 'app'
  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar style="light" />
        <NavigationContainer>
          <AppNavigator />
        </NavigationContainer>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  splash: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  splashLogo: { fontSize: 56 },
  splashName: { fontSize: 28, fontWeight: '800', color: colors.text, marginTop: 12 },
});
