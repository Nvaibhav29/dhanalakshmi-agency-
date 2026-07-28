// src/navigation/AppNavigator.tsx
import React from 'react';
import { View, Text, Platform } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { colors } from '../theme/colors';
import DashboardScreen from '../screens/DashboardScreen';
import CollectScreen   from '../screens/CollectScreen';
import BillsScreen     from '../screens/BillsScreen';
import PreBillScreen   from '../screens/PreBillScreen';
import ReportScreen    from '../screens/ReportScreen';

const Tab   = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function TabIcon({ emoji, focused }: { emoji: string; focused: boolean }) {
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: focused ? 22 : 20, opacity: focused ? 1 : 0.5 }}>{emoji}</Text>
    </View>
  );
}

function MainTabs() {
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
          height:           Platform.OS === 'android' ? 62 : 80,
          paddingBottom:    Platform.OS === 'android' ? 8 : 20,
          paddingTop:       6,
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

export default function AppNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="MainTabs" component={MainTabs} />
    </Stack.Navigator>
  );
}
