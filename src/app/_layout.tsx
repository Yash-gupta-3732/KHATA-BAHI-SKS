import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, AppState, AppStateStatus, StyleSheet, View } from 'react-native';

import { ConfirmDialogHost } from '@/components/ConfirmDialogHost';
import { PinLockScreen } from '@/components/PinLockScreen';
import { Palette } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ShopDataProvider } from '@/context/ShopDataContext';
import { checkAndPromptForOtaUpdate } from '@/services/otaUpdateService';

void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { uid, isLoading, isPinLocked } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const lastUpdateCheckRef = useRef(0);

  useEffect(() => {
    if (!isLoading) {
      void SplashScreen.hideAsync();
    }
  }, [isLoading]);

  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(() => {
      lastUpdateCheckRef.current = Date.now();
      void checkAndPromptForOtaUpdate(false);
    }, 2000);

    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active' && Date.now() - lastUpdateCheckRef.current > 30 * 60_000) {
        lastUpdateCheckRef.current = Date.now();
        void checkAndPromptForOtaUpdate(false);
      }
    });

    return () => {
      clearTimeout(timer);
      sub.remove();
    };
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
        name="transaction/[txId]"
        options={{ title: 'Bill Detail', headerBackTitle: 'Back' }}
      />
      <Stack.Screen
        name="payment/add"
        options={{ title: 'Paisa Jama (Installment)', presentation: 'modal' }}
      />
      <Stack.Screen
        name="girvi/new"
        options={{ title: 'Naya Girvi Entry', presentation: 'modal' }}
      />
      <Stack.Screen
        name="girvi/customer/[key]"
        options={{ title: 'Girvi Portfolio', headerBackTitle: 'Back' }}
      />
      <Stack.Screen
        name="girvi/[id]"
        options={{ title: 'Girvi Detail', headerBackTitle: 'Back' }}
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
