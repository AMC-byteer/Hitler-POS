import type { OwnerAccount } from '../data';

const OWNER_VAULT_KEY = 'urban-pos-owner-vault-v1';
const STAFF_DAILY_UNLOCK_KEY = 'urban-pos-staff-daily-unlock-v1';

export type OwnerVault = {
  ownerId: string;
  owner: OwnerAccount;
  secretCode: string;
  refreshToken?: string;
};

export type StaffDailyUnlock = {
  staffId: string;
  date: string;
  code: string;
};

/**
 * Returns local calendar date in YYYY-MM-DD format.
 */
export function localDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Deterministic 4-digit morning code per store + date so Owner and Staff devices
 * stay in sync every day automatically, even offline.
 */
export function computeDefaultDailyCode(
  ownerId: string,
  dateStr = localDateKey(),
): string {
  const input = `${ownerId.trim() || 'kyntrix-pos'}|${dateStr}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = 1000 + ((hash >>> 0) % 9000);
  return String(num);
}

/**
 * Resolves today's active morning code (uses Owner-regenerated code for today if set,
 * otherwise falls back to the automatic daily code for today).
 */
export function getEffectiveDailyCode(
  settings: { dailyStaffCode?: string; dailyStaffCodeDate?: string },
  ownerId: string,
  dateStr = localDateKey(),
): string {
  if (
    settings.dailyStaffCodeDate === dateStr &&
    settings.dailyStaffCode &&
    settings.dailyStaffCode.trim().length >= 4
  ) {
    return settings.dailyStaffCode.trim();
  }
  return computeDefaultDailyCode(ownerId, dateStr);
}

/**
 * Generates a fresh random 4-digit daily code distinct from the current one.
 */
export function generateRandomDailyCode(excludeCode?: string): string {
  for (let i = 0; i < 12; i++) {
    const candidate = String(1000 + Math.floor(Math.random() * 9000));
    if (candidate !== excludeCode) return candidate;
  }
  return String(1000 + ((Number(excludeCode || 1000) + 137) % 9000));
}

export function matchesSecretCode(input: string, expected: string): boolean {
  const a = String(input ?? '').trim();
  const b = String(expected ?? '').trim();
  return a.length > 0 && b.length > 0 && a === b;
}

/**
 * Returns true when a staff member still needs to enter today's morning Owner code
 * after Face ID verification.
 */
export function needsMorningDailyCode(
  unlock: StaffDailyUnlock | null,
  staffId: string,
  activeDailyCode: string,
  today = localDateKey(),
): boolean {
  if (!unlock) return true;
  if (unlock.staffId !== staffId) return true;
  if (unlock.date !== today) return true;
  if (unlock.code !== activeDailyCode.trim()) return true;
  return false;
}

export function loadOwnerVault(): OwnerVault | null {
  try {
    const raw = localStorage.getItem(OWNER_VAULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.ownerId || !parsed?.owner) return null;
    return parsed as OwnerVault;
  } catch {
    return null;
  }
}

export function saveOwnerVault(vault: OwnerVault): void {
  try {
    localStorage.setItem(OWNER_VAULT_KEY, JSON.stringify(vault));
  } catch {}
}

export function loadStaffDailyUnlock(): StaffDailyUnlock | null {
  try {
    const raw = localStorage.getItem(STAFF_DAILY_UNLOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.staffId || !parsed?.date || !parsed?.code) return null;
    return parsed as StaffDailyUnlock;
  } catch {
    return null;
  }
}

export function saveStaffDailyUnlock(unlock: StaffDailyUnlock): void {
  try {
    localStorage.setItem(STAFF_DAILY_UNLOCK_KEY, JSON.stringify(unlock));
  } catch {}
}

const CLOUD_DIRTY_OWNER_KEY = 'urban-pos-cloud-dirty-owner-v1';

export function loadCloudDirtyOwner(): string {
  try {
    return localStorage.getItem(CLOUD_DIRTY_OWNER_KEY) || '';
  } catch {
    return '';
  }
}

export function markCloudDirtyOwner(ownerId: string): void {
  if (!ownerId) return;
  try {
    localStorage.setItem(CLOUD_DIRTY_OWNER_KEY, ownerId);
  } catch {}
}

export function clearCloudDirtyOwner(): void {
  try {
    localStorage.removeItem(CLOUD_DIRTY_OWNER_KEY);
  } catch {}
}

export type PendingStaffOp =
  | {
      kind: 'sale';
      id: string;
      ownerId: string;
      sale: any;
      customer?: any;
    }
  | {
      kind: 'return';
      id: string;
      ownerId: string;
      staffId: string;
      invoiceId: string;
      returned: Record<string, number>;
      returns: any[];
      stockDeltas: Array<{ productId: string; delta: number }>;
      movements: any[];
    };

const PENDING_STAFF_OPS_KEY = 'urban-pos-pending-staff-ops-v1';

export function loadPendingStaffOps(): PendingStaffOp[] {
  try {
    const raw = localStorage.getItem(PENDING_STAFF_OPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueuePendingStaffOp(op: PendingStaffOp): void {
  try {
    const existing = loadPendingStaffOps().filter(
      (item) => !(item.kind === op.kind && item.id === op.id),
    );
    existing.push(op);
    localStorage.setItem(PENDING_STAFF_OPS_KEY, JSON.stringify(existing));
  } catch {}
}

export function removePendingStaffOps(ids: Set<string>): void {
  if (!ids.size) return;
  try {
    const remaining = loadPendingStaffOps().filter((op) => !ids.has(op.id));
    if (remaining.length) {
      localStorage.setItem(PENDING_STAFF_OPS_KEY, JSON.stringify(remaining));
    } else {
      localStorage.removeItem(PENDING_STAFF_OPS_KEY);
    }
  } catch {}
}
