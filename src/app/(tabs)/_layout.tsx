import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';

import { Palette } from '@/constants/theme';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: Palette.maroon },
        headerTintColor: Palette.white,
        headerTitleStyle: { fontWeight: '700' },
        tabBarActiveTintColor: Palette.maroon,
        tabBarInactiveTintColor: Palette.textMuted,
        tabBarStyle: {
          backgroundColor: Palette.white,
          borderTopColor: Palette.ivoryBorder,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dashboard',
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="stats-chart" size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="khata"
        options={{
          title: 'Khata',
          headerTitle: 'Grahak Khata Register',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="book" size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="girvi"
        options={{
          title: 'Girvi',
          headerTitle: 'Girvi Khata Register',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="shield-checkmark" size={size} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Shop & Backup',
          headerTitle: 'Shop Settings & Backup',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="settings-outline" size={size} color={color as string} />
          ),
        }}
      />
    </Tabs>
  );
}
