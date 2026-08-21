// src/navigation/AppNavigator.tsx
import React, { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';
import DashboardScreen from '../screens/DashboardScreen';
import CollectScreen   from '../screens/CollectScreen';
import BillsScreen     from '../screens/BillsScreen';
import PreBillScreen   from '../screens/PreBillScreen';
import ReportScreen    from '../screens/ReportScreen';
import OwnerNavigator  from './OwnerNavigator';

const Tab   = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function TabIcon({ emoji, focused }: { emoji: string; focused: boolean }) {
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: focused ? 28 : 26, opacity: focused ? 1 : 0.5 }}>{emoji}</Text>
    </View>
  );
}

function MainTabs() {
  const insets = useSafeAreaInsets();
  return (
    <Tab.Navigator
      screenOptions={{
        headerStyle:             { backgroundColor: colors.bgCard },
        headerTintColor:         colors.text,
        headerTitleStyle:        { fontWeight: '700', fontSize: 17 },
        headerShadowVisible:     false,
        tabBarStyle: {
          backgroundColor:  colors.bgCard,
          borderTopColor:   colors.border,
          borderTopWidth:   1,
          height:           68 + insets.bottom,
          paddingBottom:    insets.bottom + 10,
          paddingTop:       8,
        },
        tabBarActiveTintColor:   colors.accent,
        tabBarInactiveTintColor: colors.textDim,
        tabBarLabelStyle:        { fontSize: 10, fontWeight: '600' },
      }}
    >
      {/* Order: My Stores → D Bills → Collect → Bills → Report */}
      <Tab.Screen name="Home" component={DashboardScreen}
        options={{ title: 'My Stores', tabBarIcon: ({ focused }) => <TabIcon emoji="🏪" focused={focused} /> }}
      />
      <Tab.Screen name="PreBill" component={PreBillScreen}
        options={{ title: 'D Bills', tabBarIcon: ({ focused }) => <TabIcon emoji="📤" focused={focused} /> }}
      />
      <Tab.Screen name="Collect" component={CollectScreen}
        options={{ title: 'Collect', tabBarIcon: ({ focused }) => <TabIcon emoji="💵" focused={focused} /> }}
      />
      <Tab.Screen name="Bills" component={BillsScreen}
        options={{ title: 'Bills', tabBarIcon: ({ focused }) => <TabIcon emoji="📋" focused={focused} /> }}
      />
      <Tab.Screen name="Report" component={ReportScreen}
        options={{ title: 'Report', tabBarIcon: ({ focused }) => <TabIcon emoji="📈" focused={focused} /> }}
      />
    </Tab.Navigator>
  );
}

// ── Role-aware root ────────────────────────────────────────────────────────────
function RoleRouter() {
  const [role, setRole] = useState<'owner' | 'employee' | null>(null);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setRole('employee'); return; }
      const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single();
      setRole((data?.role === 'owner') ? 'owner' : 'employee');
    })();
  }, []);

  if (!role) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  return role === 'owner' ? <OwnerNavigator /> : <MainTabs />;
}

export default function AppNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="MainTabs" component={RoleRouter} />
    </Stack.Navigator>
  );
}
