import {
  Timestamp,
  Unsubscribe,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

import { getFirebaseDb } from '@/config/firebase';
import { commitFast } from '@/services/khataService';
import { writeCachedGirvi } from '@/services/offlineCache';
import {
  CustomerRelation,
  GirviEntry,
  GirviMetal,
  GirviStatus,
  PaymentMode,
  RelationType,
} from '@/types/khata';
import {
  normalizeVillage,
  resolveRelationType,
  sanitizeAadhaar,
  sanitizeAlternatePhones,
  sanitizeIndianPhone,
  sanitizeRelations,
  stripRelationPrefix,
  toEpochMs,
} from '@/utils/format';
import { roundMoney } from '@/utils/ledger';

export interface GirviInput {
  customerName: string;
  relationType?: RelationType;
  fatherName: string;
  relations?: CustomerRelation[];
  village: string;
  paraMohalla?: string;
  landmark?: string;
  phone: string;
  alternatePhones?: string[];
  aadhaarNo?: string;
  packetNo?: string;
  itemName: string;
  metal: GirviMetal;
  purity?: string;
  weightGrams: number | null;
  principalAmount: number;
  interestRateMonthly: number;
  girviDate: number;
  commitmentDate?: number | null;
  commitmentNote?: string;
  notes: string;
  hardCopyAdded?: boolean;
}

export interface GirviReleaseInput {
  releaseDate: number;
  releaseInterestAmount: number;
  releaseTotalPaid: number;
  releaseMode: PaymentMode;
  releaseNotes?: string;
  hardCopyAdded?: boolean;
}

function assertSafeSegment(segment: string, label: string): string {
  const cleaned = segment.trim();
  if (!cleaned || cleaned.includes('/') || cleaned.includes('..') || cleaned.length > 128) {
    throw new Error(`Invalid ${label} identifier.`);
  }
  return cleaned;
}

function girviCollectionRef(uid: string) {
  return collection(getFirebaseDb(), 'users', assertSafeSegment(uid, 'user'), 'girvi');
}

function girviDocRef(uid: string, girviId: string) {
  return doc(
    getFirebaseDb(),
    'users',
    assertSafeSegment(uid, 'user'),
    'girvi',
    assertSafeSegment(girviId, 'girvi')
  );
}

function mapGirviDoc(id: string, data: Record<string, unknown>): GirviEntry {
  const rawFather = String(data.fatherName ?? '');
  const rawRel =
    data.relationType === 'W/O' ||
    data.relationType === 'D/O' ||
    data.relationType === 'Putra' ||
    data.relationType === 'S/O'
      ? data.relationType
      : undefined;
  const rawRelations = Array.isArray(data.relations)
    ? (data.relations as CustomerRelation[])
    : undefined;
  const relations = sanitizeRelations(rawRelations, rawRel, rawFather);
  const metal: GirviMetal =
    data.metal === 'Silver' || data.metal === 'Other' ? data.metal : 'Gold';
  const status: GirviStatus = data.status === 'RELEASED' ? 'RELEASED' : 'ACTIVE';

  const cleanPhone = sanitizeIndianPhone(String(data.phone ?? ''));
  return {
    id,
    customerName: String(data.customerName ?? ''),
    relationType:
      relations[0]?.type ??
      resolveRelationType({ relationType: rawRel, fatherName: rawFather }),
    fatherName: relations[0]?.name ?? stripRelationPrefix(rawFather),
    relations,
    village: normalizeVillage(String(data.village ?? '')),
    paraMohalla: data.paraMohalla ? String(data.paraMohalla).trim() : '',
    landmark: data.landmark ? String(data.landmark).trim() : '',
    phone: cleanPhone,
    alternatePhones: sanitizeAlternatePhones(
      Array.isArray(data.alternatePhones) ? data.alternatePhones.map(String) : [],
      cleanPhone
    ),
    aadhaarNo: sanitizeAadhaar(String(data.aadhaarNo ?? '')),
    packetNo: data.packetNo ? String(data.packetNo).trim() : '',
    itemName: String(data.itemName ?? ''),
    metal,
    purity: data.purity ? String(data.purity).trim() : '',
    weightGrams:
      data.weightGrams !== null && data.weightGrams !== undefined && Number(data.weightGrams) > 0
        ? Number(data.weightGrams)
        : null,
    principalAmount: roundMoney(Number(data.principalAmount ?? 0)),
    interestRateMonthly: Number(data.interestRateMonthly ?? 2),
    girviDate: toEpochMs(data.girviDate, toEpochMs(data.createdAt)),
    commitmentDate:
      data.commitmentDate !== null && data.commitmentDate !== undefined
        ? toEpochMs(data.commitmentDate)
        : null,
    commitmentNote: data.commitmentNote ? String(data.commitmentNote).trim() : '',
    notes: String(data.notes ?? ''),
    hardCopyAdded: Boolean(data.hardCopyAdded ?? false),
    status,
    releaseDate:
      data.releaseDate !== null && data.releaseDate !== undefined
        ? toEpochMs(data.releaseDate)
        : null,
    releaseInterestAmount:
      data.releaseInterestAmount !== null && data.releaseInterestAmount !== undefined
        ? roundMoney(Number(data.releaseInterestAmount))
        : null,
    releaseTotalPaid:
      data.releaseTotalPaid !== null && data.releaseTotalPaid !== undefined
        ? roundMoney(Number(data.releaseTotalPaid))
        : null,
    releaseMode: (data.releaseMode as PaymentMode | null) ?? null,
    releaseNotes: data.releaseNotes ? String(data.releaseNotes).trim() : '',
    createdAt: toEpochMs(data.createdAt),
    updatedAt: toEpochMs(data.updatedAt, toEpochMs(data.createdAt)),
  };
}

export function subscribeGirviEntries(
  uid: string,
  onData: (entries: GirviEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    girviCollectionRef(uid),
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapGirviDoc(d.id, d.data()));
      list.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'ACTIVE' ? -1 : 1;
        return b.girviDate - a.girviDate || b.createdAt - a.createdAt;
      });
      void writeCachedGirvi(uid, list);
      onData(list);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function createGirviEntry(uid: string, input: GirviInput): Promise<string> {
  const newRef = doc(girviCollectionRef(uid));
  const now = Timestamp.now();
  const relations = sanitizeRelations(
    input.relations,
    input.relationType,
    input.fatherName
  );
  const primaryRel = relations[0];
  const relationType = primaryRel
    ? primaryRel.type
    : resolveRelationType({
        relationType: input.relationType,
        fatherName: input.fatherName,
      });
  const fatherName = primaryRel ? primaryRel.name : stripRelationPrefix(input.fatherName);
  const commitmentDateMs =
    input.commitmentDate && Number.isFinite(input.commitmentDate)
      ? input.commitmentDate
      : null;

  await commitFast(
    setDoc(newRef, {
      customerName: input.customerName.trim(),
      relationType,
      fatherName,
      relations,
      village: normalizeVillage(input.village),
      paraMohalla: (input.paraMohalla || '').trim(),
      landmark: (input.landmark || '').trim(),
      phone: sanitizeIndianPhone(input.phone),
      alternatePhones: sanitizeAlternatePhones(input.alternatePhones, input.phone),
      aadhaarNo: sanitizeAadhaar(input.aadhaarNo || ''),
      packetNo: (input.packetNo || '').trim(),
      itemName: input.itemName.trim(),
      metal: input.metal,
      purity: (input.purity || '').trim(),
      weightGrams:
        input.weightGrams !== null && input.weightGrams > 0 ? input.weightGrams : null,
      principalAmount: roundMoney(input.principalAmount),
      interestRateMonthly: Number(input.interestRateMonthly),
      girviDate: Timestamp.fromMillis(input.girviDate),
      commitmentDate: commitmentDateMs ? Timestamp.fromMillis(commitmentDateMs) : null,
      commitmentNote: commitmentDateMs ? (input.commitmentNote || '').trim().slice(0, 300) : '',
      notes: input.notes.trim(),
      hardCopyAdded: Boolean(input.hardCopyAdded ?? false),
      status: 'ACTIVE' as const,
      releaseDate: null,
      releaseInterestAmount: null,
      releaseTotalPaid: null,
      releaseMode: null,
      releaseNotes: '',
      createdAt: now,
      updatedAt: now,
    }),
    'Girvi Sync Error'
  );
  return newRef.id;
}

export async function updateGirviEntry(
  uid: string,
  girviId: string,
  input: GirviInput
): Promise<void> {
  const relations = sanitizeRelations(
    input.relations,
    input.relationType,
    input.fatherName
  );
  const primaryRel = relations[0];
  const relationType = primaryRel
    ? primaryRel.type
    : resolveRelationType({
        relationType: input.relationType,
        fatherName: input.fatherName,
      });
  const fatherName = primaryRel ? primaryRel.name : stripRelationPrefix(input.fatherName);
  const commitmentDateMs =
    input.commitmentDate && Number.isFinite(input.commitmentDate)
      ? input.commitmentDate
      : null;

  await updateDoc(girviDocRef(uid, girviId), {
    customerName: input.customerName.trim(),
    relationType,
    fatherName,
    relations,
    village: normalizeVillage(input.village),
    paraMohalla: (input.paraMohalla || '').trim(),
    landmark: (input.landmark || '').trim(),
    phone: sanitizeIndianPhone(input.phone),
    alternatePhones: sanitizeAlternatePhones(input.alternatePhones, input.phone),
    aadhaarNo: sanitizeAadhaar(input.aadhaarNo || ''),
    packetNo: (input.packetNo || '').trim(),
    itemName: input.itemName.trim(),
    metal: input.metal,
    purity: (input.purity || '').trim(),
    weightGrams:
      input.weightGrams !== null && input.weightGrams > 0 ? input.weightGrams : null,
    principalAmount: roundMoney(input.principalAmount),
    interestRateMonthly: Number(input.interestRateMonthly),
    girviDate: Timestamp.fromMillis(input.girviDate),
    commitmentDate: commitmentDateMs ? Timestamp.fromMillis(commitmentDateMs) : null,
    commitmentNote: commitmentDateMs ? (input.commitmentNote || '').trim().slice(0, 300) : '',
    notes: input.notes.trim(),
    hardCopyAdded: Boolean(input.hardCopyAdded ?? false),
    updatedAt: Timestamp.now(),
  });
}

export async function releaseGirviEntry(
  uid: string,
  girviId: string,
  input: GirviReleaseInput
): Promise<void> {
  const updatePayload: Record<string, unknown> = {
    status: 'RELEASED' as const,
    releaseDate: Timestamp.fromMillis(input.releaseDate),
    releaseInterestAmount: roundMoney(input.releaseInterestAmount),
    releaseTotalPaid: roundMoney(input.releaseTotalPaid),
    releaseMode: input.releaseMode,
    releaseNotes: (input.releaseNotes || '').trim(),
    updatedAt: Timestamp.now(),
  };
  if (input.hardCopyAdded !== undefined) {
    updatePayload.hardCopyAdded = Boolean(input.hardCopyAdded);
  }
  await updateDoc(girviDocRef(uid, girviId), updatePayload);
}

export async function reopenGirviEntry(uid: string, girviId: string): Promise<void> {
  await updateDoc(girviDocRef(uid, girviId), {
    status: 'ACTIVE' as const,
    releaseDate: null,
    releaseInterestAmount: null,
    releaseTotalPaid: null,
    releaseMode: null,
    releaseNotes: '',
    updatedAt: Timestamp.now(),
  });
}

export async function setGirviHardCopyAdded(
  uid: string,
  girviId: string,
  added: boolean
): Promise<void> {
  await updateDoc(girviDocRef(uid, girviId), {
    hardCopyAdded: added,
    updatedAt: Timestamp.now(),
  });
}

export async function deleteGirviEntry(uid: string, girviId: string): Promise<void> {
  await deleteDoc(girviDocRef(uid, girviId));
}
