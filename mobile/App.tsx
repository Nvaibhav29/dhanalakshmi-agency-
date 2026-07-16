// App.tsx
import { enableScreens } from 'react-native-screens';
enableScreens(); // ← Must be called before any navigator is rendered

import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { supabase } from './src/lib/supabase';
import { colors } from './src/theme/colors';
import LoginScreen  from './src/screens/LoginScreen';
import AppNavigator from './src/navigation/AppNavigator';

export default function App() {
  const [session,  setSession]  = useState<any>(undefined); // undefined = checking
  const [error,    setError]    = useState('');

  useEffect(() => {
    // Get initial session
    supabase.auth.getSession()
      .then(({ data: { session }, error }) => {
        if (error) setError(error.message);
        else setSession(session);
      })
      .catch(e => setError(e?.message || 'Startup error'));

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Still checking auth
  if (session === undefined) {
    return (
      <View style={s.splash}>
        <StatusBar style="light" />
        <Text style={s.splashLogo}>🏪</Text>
        <Text style={s.splashName}>CollectPro</Text>
        <ActivityIndicator color={colors.accent} size="large" style={{ marginTop: 32 }} />
        {!!error && <Text style={s.errorText}>{error}</Text>}
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="light" />
      {session ? (
        <NavigationContainer>
          <AppNavigator />
        </NavigationContainer>
      ) : (
        <LoginScreen />
      )}
    </GestureHandlerRootView>
  );
}

const s = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashLogo: { fontSize: 56 },
  splashName: { fontSize: 28, fontWeight: '800', color: colors.text, marginTop: 12 },
  errorText:  { color: colors.danger, fontSize: 13, marginTop: 16, paddingHorizontal: 32, textAlign: 'center' },
});
