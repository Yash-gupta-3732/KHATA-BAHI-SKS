import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const PIN_KEY_PREFIX = 'khata_bahi_pin_';
const ATTEMPTS_KEY_PREFIX = 'khata_bahi_pin_attempts_';
const HASH_PREFIX = 'sha256v1:';
const HASH_ROUNDS = 2000;
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 30_000;

interface PinAttemptState {
  failures: number;
  lockedUntil: number;
}

export interface PinVerifyResult {
  valid: boolean;
  lockedRemainingMs: number;
  attemptsRemaining: number;
}

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

function sha256Hex(input: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }

  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while ((bytes.length + 8) % 64 !== 0) {
    bytes.push(0);
  }
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  bytes.push(
    (highBits >>> 24) & 0xff,
    (highBits >>> 16) & 0xff,
    (highBits >>> 8) & 0xff,
    highBits & 0xff,
    (lowBits >>> 24) & 0xff,
    (lowBits >>> 16) & 0xff,
    (lowBits >>> 8) & 0xff,
    lowBits & 0xff
  );

  const hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const w = new Array<number>(64);

  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      const idx = offset + i * 4;
      w[i] =
        ((bytes[idx] << 24) | (bytes[idx + 1] << 16) | (bytes[idx + 2] << 8) | bytes[idx + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }

  return hash.map((word) => word.toString(16).padStart(8, '0')).join('');
}

function hashPin(uid: string, pin: string): string {
  const salt = `khata_bahi:${uid}`;
  let digest = `${salt}:${pin}`;
  for (let i = 0; i < HASH_ROUNDS; i += 1) {
    digest = sha256Hex(`${digest}:${salt}:${i}`);
  }
  return `${HASH_PREFIX}${digest}`;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function pinStorageKey(uid: string): string {
  // SecureStore keys allow alphanumeric, '.', '-', '_'
  const safeUid = uid.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${PIN_KEY_PREFIX}${safeUid}`;
}

function attemptsStorageKey(uid: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${ATTEMPTS_KEY_PREFIX}${safeUid}`;
}

async function readAttemptState(uid: string): Promise<PinAttemptState> {
  try {
    const raw = await AsyncStorage.getItem(attemptsStorageKey(uid));
    if (!raw) return { failures: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<PinAttemptState>;
    return {
      failures: Number(parsed.failures || 0),
      lockedUntil: Number(parsed.lockedUntil || 0),
    };
  } catch {
    return { failures: 0, lockedUntil: 0 };
  }
}

async function writeAttemptState(uid: string, state: PinAttemptState): Promise<void> {
  try {
    await AsyncStorage.setItem(attemptsStorageKey(uid), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export async function getPinLockoutRemainingMs(uid: string): Promise<number> {
  const state = await readAttemptState(uid);
  const remaining = state.lockedUntil - Date.now();
  return remaining > 0 ? remaining : 0;
}

export async function getAppPin(uid: string): Promise<string | null> {
  const key = pinStorageKey(uid);
  try {
    if (Platform.OS === 'web') {
      return await AsyncStorage.getItem(key);
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export async function setAppPin(uid: string, pin: string): Promise<void> {
  if (!/^\d{4}$/.test(pin)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  const key = pinStorageKey(uid);
  const hashed = hashPin(uid, pin);
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(key, hashed);
  } else {
    await SecureStore.setItemAsync(key, hashed, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  }
  await writeAttemptState(uid, { failures: 0, lockedUntil: 0 });
}

export async function clearAppPin(uid: string): Promise<void> {
  const key = pinStorageKey(uid);
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(key);
  } else {
    await SecureStore.deleteItemAsync(key);
  }
  await writeAttemptState(uid, { failures: 0, lockedUntil: 0 });
}

export async function verifyAppPinDetailed(uid: string, attempt: string): Promise<PinVerifyResult> {
  const state = await readAttemptState(uid);
  const now = Date.now();
  if (state.lockedUntil > now) {
    return {
      valid: false,
      lockedRemainingMs: state.lockedUntil - now,
      attemptsRemaining: 0,
    };
  }

  const saved = await getAppPin(uid);
  if (!saved) {
    return { valid: true, lockedRemainingMs: 0, attemptsRemaining: MAX_PIN_ATTEMPTS };
  }

  let matched = false;
  if (saved.startsWith(HASH_PREFIX)) {
    const attemptHash = hashPin(uid, attempt);
    matched = constantTimeEqual(saved, attemptHash);
  } else {
    // Legacy plaintext PIN migration
    matched = constantTimeEqual(saved, attempt);
    if (matched && /^\d{4}$/.test(attempt)) {
      await setAppPin(uid, attempt);
    }
  }

  if (matched) {
    await writeAttemptState(uid, { failures: 0, lockedUntil: 0 });
    return { valid: true, lockedRemainingMs: 0, attemptsRemaining: MAX_PIN_ATTEMPTS };
  }

  const nextFailures = state.failures + 1;
  if (nextFailures >= MAX_PIN_ATTEMPTS) {
    await writeAttemptState(uid, { failures: 0, lockedUntil: now + PIN_LOCKOUT_MS });
    return {
      valid: false,
      lockedRemainingMs: PIN_LOCKOUT_MS,
      attemptsRemaining: 0,
    };
  }

  await writeAttemptState(uid, { failures: nextFailures, lockedUntil: 0 });
  return {
    valid: false,
    lockedRemainingMs: 0,
    attemptsRemaining: MAX_PIN_ATTEMPTS - nextFailures,
  };
}

export async function verifyAppPin(uid: string, attempt: string): Promise<boolean> {
  const res = await verifyAppPinDetailed(uid, attempt);
  return res.valid;
}
