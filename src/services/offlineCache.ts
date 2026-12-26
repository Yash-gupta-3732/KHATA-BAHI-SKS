import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  Customer,
  DEFAULT_SHOP_PROFILE,
  GirviEntry,
  JamaPayment,
  SaleTransaction,
  ShopProfile,
} from '@/types/khata';

const keys = {
  customers: (uid: string) => `khata_bahi:customers:${uid}`,
  girvi: (uid: string) => `khata_bahi:girvi:${uid}`,
  shopProfile: (uid: string) => `khata_bahi:shopProfile:${uid}`,
  ledger: (uid: string, customerId: string) => `khata_bahi:ledger:${uid}:${customerId}`,
};

const writeTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleCacheWrite(cacheKey: string, value: unknown, delayMs = 800): void {
  const prev = writeTimers.get(cacheKey);
  if (prev) clearTimeout(prev);
  const timer = setTimeout(() => {
    writeTimers.delete(cacheKey);
    void AsyncStorage.setItem(cacheKey, JSON.stringify(value)).catch(() => {
      // Ignore storage quota errors silently
    });
  }, delayMs);
  writeTimers.set(cacheKey, timer);
}

export async function readCachedCustomers(uid: string): Promise<Customer[] | null> {
  try {
    const raw = await AsyncStorage.getItem(keys.customers(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Customer[]) : null;
  } catch {
    return null;
  }
}

export async function writeCachedCustomers(uid: string, customers: Customer[]): Promise<void> {
  scheduleCacheWrite(keys.customers(uid), customers);
}

export async function readCachedGirvi(uid: string): Promise<GirviEntry[] | null> {
  try {
    const raw = await AsyncStorage.getItem(keys.girvi(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GirviEntry[]) : null;
  } catch {
    return null;
  }
}

export async function writeCachedGirvi(uid: string, entries: GirviEntry[]): Promise<void> {
  scheduleCacheWrite(keys.girvi(uid), entries);
}

export async function readCachedShopProfile(uid: string): Promise<ShopProfile> {
  try {
    const raw = await AsyncStorage.getItem(keys.shopProfile(uid));
    if (!raw) return DEFAULT_SHOP_PROFILE;
    return { ...DEFAULT_SHOP_PROFILE, ...(JSON.parse(raw) as Partial<ShopProfile>) };
  } catch {
    return DEFAULT_SHOP_PROFILE;
  }
}

export async function writeCachedShopProfile(uid: string, profile: ShopProfile): Promise<void> {
  try {
    await AsyncStorage.setItem(keys.shopProfile(uid), JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors silently
  }
}

export interface CachedCustomerLedger {
  transactions: SaleTransaction[];
  payments: JamaPayment[];
}

export async function readCachedLedger(
  uid: string,
  customerId: string
): Promise<CachedCustomerLedger | null> {
  try {
    const raw = await AsyncStorage.getItem(keys.ledger(uid, customerId));
    if (!raw) return null;
    return JSON.parse(raw) as CachedCustomerLedger;
  } catch {
    return null;
  }
}

export async function writeCachedLedger(
  uid: string,
  customerId: string,
  ledger: CachedCustomerLedger
): Promise<void> {
  try {
    await AsyncStorage.setItem(keys.ledger(uid, customerId), JSON.stringify(ledger));
  } catch {
    // Ignore storage quota errors silently
  }
}

export async function clearAllOfflineCache(): Promise<void> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const khataKeys = allKeys.filter((k) => k.startsWith('khata_bahi:'));
    if (khataKeys.length > 0) {
      await AsyncStorage.multiRemove(khataKeys);
    }
  } catch {
    // Ignore storage clear errors
  }
}
