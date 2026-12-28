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
  GirviLineItem,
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
  customerGroupKey?: string;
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
  items?: GirviLineItem[];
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
  // Optional release fields when recording an already-released girvi from form
  status?: GirviStatus;
  releaseDate?: number | null;
  releaseInterestAmount?: number | null;
  releaseTotalPaid?: number | null;
  releaseMode?: PaymentMode | null;
  releaseNotes?: string;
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
  const rawItems = Array.isArray(data.items) ? data.items : null;
  const items: GirviLineItem[] | undefined = rawItems
    ? rawItems
        .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
        .map((it) => ({
          name: String(it.name ?? '').trim() || 'Item',
          metal: (it.metal === 'Silver' || it.metal === 'Other' ? it.metal : 'Gold') as GirviMetal,
          purity: it.purity ? String(it.purity).trim() : '',
          weightGrams:
            it.weightGrams !== null && it.weightGrams !== undefined && Number(it.weightGrams) > 0
              ? Number(it.weightGrams)
              : null,
        }))
    : undefined;

  return {
    id,
    customerGroupKey: data.customerGroupKey ? String(data.customerGroupKey).trim() : undefined,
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
    items,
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

  const normalizedItems: GirviLineItem[] = (
    input.items && input.items.length > 0
      ? input.items
      : [
          {
            name: input.itemName.trim(),
            metal: input.metal,
            purity: (input.purity || '').trim(),
            weightGrams: input.weightGrams,
          },
        ]
  ).map((it) => ({
    name: it.name.trim(),
    metal: it.metal,
    purity: (it.purity || '').trim(),
    weightGrams:
      it.weightGrams !== null && it.weightGrams !== undefined && it.weightGrams > 0
        ? it.weightGrams
        : null,
  }));
  const derivedItemName = (
    input.itemName.trim() || normalizedItems.map((i) => i.name).join(', ')
  ).slice(0, 200);
  const totalWeight = normalizedItems.reduce((sum, it) => sum + (it.weightGrams ?? 0), 0);
  const isReleased = input.status === 'RELEASED' && Boolean(input.releaseDate);

  await commitFast(
    setDoc(newRef, {
      ...(input.customerGroupKey?.trim()
        ? { customerGroupKey: input.customerGroupKey.trim().slice(0, 180) }
        : {}),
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
      itemName: derivedItemName,
      items: normalizedItems,
      metal: normalizedItems[0]?.metal ?? input.metal,
      purity: normalizedItems[0]?.purity ?? (input.purity || '').trim(),
      weightGrams: totalWeight > 0 ? roundMoney(totalWeight) : null,
      principalAmount: roundMoney(input.principalAmount),
      interestRateMonthly: Number(input.interestRateMonthly),
      girviDate: Timestamp.fromMillis(input.girviDate),
      commitmentDate: commitmentDateMs ? Timestamp.fromMillis(commitmentDateMs) : null,
      commitmentNote: commitmentDateMs ? (input.commitmentNote || '').trim().slice(0, 300) : '',
      notes: input.notes.trim(),
      hardCopyAdded: Boolean(input.hardCopyAdded ?? false),
      status: isReleased ? ('RELEASED' as const) : ('ACTIVE' as const),
      releaseDate: isReleased && input.releaseDate ? Timestamp.fromMillis(input.releaseDate) : null,
      releaseInterestAmount:
        isReleased && input.releaseInterestAmount !== null && input.releaseInterestAmount !== undefined
          ? roundMoney(input.releaseInterestAmount)
          : null,
      releaseTotalPaid:
        isReleased && input.releaseTotalPaid !== null && input.releaseTotalPaid !== undefined
          ? roundMoney(input.releaseTotalPaid)
          : null,
      releaseMode: isReleased ? input.releaseMode ?? 'Cash' : null,
      releaseNotes: isReleased ? (input.releaseNotes || '').trim() : '',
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

  const normalizedItems: GirviLineItem[] = (
    input.items && input.items.length > 0
      ? input.items
      : [
          {
            name: input.itemName.trim(),
            metal: input.metal,
            purity: (input.purity || '').trim(),
            weightGrams: input.weightGrams,
          },
        ]
  ).map((it) => ({
    name: it.name.trim(),
    metal: it.metal,
    purity: (it.purity || '').trim(),
    weightGrams:
      it.weightGrams !== null && it.weightGrams !== undefined && it.weightGrams > 0
        ? it.weightGrams
        : null,
  }));
  const derivedItemName = (
    input.itemName.trim() || normalizedItems.map((i) => i.name).join(', ')
  ).slice(0, 200);
  const totalWeight = normalizedItems.reduce((sum, it) => sum + (it.weightGrams ?? 0), 0);
  const updateData: Record<string, unknown> = {
    ...(input.customerGroupKey?.trim()
      ? { customerGroupKey: input.customerGroupKey.trim().slice(0, 180) }
      : {}),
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
    itemName: derivedItemName,
    items: normalizedItems,
    metal: normalizedItems[0]?.metal ?? input.metal,
    purity: normalizedItems[0]?.purity ?? (input.purity || '').trim(),
    weightGrams: totalWeight > 0 ? roundMoney(totalWeight) : null,
    principalAmount: roundMoney(input.principalAmount),
    interestRateMonthly: Number(input.interestRateMonthly),
    girviDate: Timestamp.fromMillis(input.girviDate),
    commitmentDate: commitmentDateMs ? Timestamp.fromMillis(commitmentDateMs) : null,
    commitmentNote: commitmentDateMs ? (input.commitmentNote || '').trim().slice(0, 300) : '',
    notes: input.notes.trim(),
    hardCopyAdded: Boolean(input.hardCopyAdded ?? false),
    updatedAt: Timestamp.now(),
  };

  if (input.status === 'RELEASED' && input.releaseDate) {
    updateData.status = 'RELEASED';
    updateData.releaseDate = Timestamp.fromMillis(input.releaseDate);
    updateData.releaseInterestAmount =
      input.releaseInterestAmount !== null && input.releaseInterestAmount !== undefined
        ? roundMoney(input.releaseInterestAmount)
        : null;
    updateData.releaseTotalPaid =
      input.releaseTotalPaid !== null && input.releaseTotalPaid !== undefined
        ? roundMoney(input.releaseTotalPaid)
        : null;
    updateData.releaseMode = input.releaseMode ?? 'Cash';
    updateData.releaseNotes = (input.releaseNotes || '').trim();
  } else if (input.status === 'ACTIVE') {
    updateData.status = 'ACTIVE';
    updateData.releaseDate = null;
    updateData.releaseInterestAmount = null;
    updateData.releaseTotalPaid = null;
    updateData.releaseMode = null;
    updateData.releaseNotes = '';
  }

  await commitFast(updateDoc(girviDocRef(uid, girviId), updateData), 'Girvi Sync Error');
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
