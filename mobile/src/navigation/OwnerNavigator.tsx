// src/navigation/OwnerNavigator.tsx
import React from 'react';
import { View, Text } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';
import OwnerDashboardScreen from '../screens/OwnerDashboardScreen';
import BillsScreen          from '../screens/BillsScreen';
import PreBillScreen        from '../screens/PreBillScreen';
import OwnerStoresScreen    from '../screens/OwnerStoresScreen';
import ReportScreen         from '../screens/ReportScreen';

const Tab = createBottomTabNavigator();

function TabIcon({ emoji, focused }: { emoji: string; focused: boolean }) {
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: focused ? 28 : 26, opacity: focused ? 1 : 0.5 }}>{emoji}</Text>
    </View>
  );
}

export default function OwnerNavigator() {
  const insets = useSafeAreaInsets();
  return (
    <Tab.Navigator
      screenOptions={{
        headerStyle:          { backgroundColor: colors.bgCard },
        headerTintColor:      colors.text,
        headerTitleStyle:     { fontWeight: '700', fontSize: 17 },
        headerShadowVisible:  false,
        tabBarStyle: {
          backgroundColor: colors.bgCard,
          borderTopColor:  colors.border,
          borderTopWidth:  1,
          height:          68 + insets.bottom,
          paddingBottom:   insets.bottom + 10,
          paddingTop:      8,
        },
        tabBarActiveTintColor:   colors.accent,
        tabBarInactiveTintColor: colors.textDim,
        tabBarLabelStyle:        { fontSize: 10, fontWeight: '600' },
      }}
    >
      <Tab.Screen
        name="OwnerHome"
        options={{ title: 'Dashboard', tabBarIcon: ({ focused }) => <TabIcon emoji="🏠" focused={focused} /> }}
      >
        {() => <OwnerDashboardScreen />}
      </Tab.Screen>

      <Tab.Screen
        name="OwnerBills"
        options={{ title: 'Bills', tabBarIcon: ({ focused }) => <TabIcon emoji="📋" focused={focused} /> }}
      >
        {() => <BillsScreen isOwner />}
      </Tab.Screen>

      <Tab.Screen
        name="OwnerDBills"
        options={{ title: 'D Bills', tabBarIcon: ({ focused }) => <TabIcon emoji="📤" focused={focused} /> }}
      >
        {() => <PreBillScreen isOwner />}
      </Tab.Screen>

      <Tab.Screen
        name="OwnerStores"
        component={OwnerStoresScreen}
        options={{ title: 'Stores', tabBarIcon: ({ focused }) => <TabIcon emoji="🏪" focused={focused} /> }}
      />

      <Tab.Screen
        name="OwnerReport"
        options={{ title: 'Report', tabBarIcon: ({ focused }) => <TabIcon emoji="📈" focused={focused} /> }}
      >
        {() => <ReportScreen isOwner />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}
