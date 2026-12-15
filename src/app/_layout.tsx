import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ConfirmDialogHost } from '@/components/ConfirmDialogHost';
import { PinLockScreen } from '@/components/PinLockScreen';
import { Palette } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ShopDataProvider } from '@/context/ShopDataContext';

void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { uid, isLoading, isPinLocked } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading) {
      void SplashScreen.hideAsync();
    }
  }, [isLoading]);

  useEffect(() => {
    if (isLoading) return;
    const inAuthGroup = segments[0] === '(auth)';

    if (!uid && !inAuthGroup) {
      router.replace('/(auth)/login');
    } else if (uid && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [uid, isLoading, segments, router]);

  if (isLoading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={Palette.maroon} />
      </View>
    );
  }

  if (uid && isPinLocked) {
    return <PinLockScreen />;
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Palette.maroon },
        headerTintColor: Palette.white,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: Palette.ivoryBg },
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)/login" options={{ headerShown: false }} />
      <Stack.Screen
        name="customer/[id]"
        options={{ title: 'Customer Khata', headerBackTitle: 'Back' }}
      />
      <Stack.Screen
        name="customer/new"
        options={{ title: 'Naya Grahak (Customer)', presentation: 'modal' }}
      />
      <Stack.Screen
        name="transaction/add"
        options={{ title: 'Saman Jodein (Add Sale)', presentation: 'modal' }}
      />
      <Stack.Screen
        name="payment/add"
        options={{ title: 'Paisa Jama (Installment)', presentation: 'modal' }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <ShopDataProvider>
        <StatusBar style="light" />
        <RootNavigator />
        <ConfirmDialogHost />
      </ShopDataProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    backgroundColor: Palette.ivoryBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
