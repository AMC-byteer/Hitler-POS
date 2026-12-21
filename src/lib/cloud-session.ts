import type { AttendanceSession, StaffMember, State } from '../data';

/** Prevent a fresh device from writing its empty cache before cloud hydration. */
export class CloudSession {
  generation = 0;
  ownerId = '';
  token = '';
  ready = false;

  begin(ownerId: string, token: string) {
    this.ownerId = ownerId;
    this.token = token;
    this.ready = false;
    return ++this.generation;
  }

  isCurrent(generation: number) { return generation === this.generation; }
  finish(generation: number) {
    if (!this.isCurrent(generation)) return false;
    this.ready = true;
    return true;
  }
  fail(generation: number) {
    if (this.isCurrent(generation)) this.ready = false;
  }
  invalidate() { this.begin('', ''); }
  canPush(ownerId: string, token: string) {
    return this.ready && Boolean(ownerId && token) && this.ownerId === ownerId && this.token === token;
  }
}

export function cloudErrorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/401|jwt expired|invalid jwt|token.*expired/i.test(text))
    return 'Your cloud session has expired. Sign out and sign in again with the same Owner account.';
  if (/403|permission denied|row.level security/i.test(text))
    return 'The database denied access to this store. Check the Owner account and its database permissions.';
  return `Cloud data could not be loaded or saved. ${text}`;
}

/** Retain successful tables when another table is unavailable, and surface every failure. */
export async function readCloudTable<T>(name: string, read: () => Promise<T[]>, warnings: string[]): Promise<T[]> {
  try { return await read(); }
  catch (error) {
    warnings.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

function tableFailed(loadWarnings: string[], table: string): boolean {
  const rx = new RegExp(`(^|/)${table}(:|$|\\s)`, 'i');
  return loadWarnings.some((w) => rx.test(w));
}

/**
 * Reconcile a full Supabase pull with cached local state.
 * Successfully loaded cloud tables are authoritative (even when empty, e.g. after a DB wipe);
 * only a table whose fetch warned falls back to the cached local array.
 */
export function reconcileRemoteStore(
  prev: State,
  remote: Partial<State>,
  loadWarnings: string[] = [],
  normalizeCategories: (items: string[]) => string[] = (items) => [...new Set(items)],
): State {
  const productsFailed = tableFailed(loadWarnings, 'products');
  const nextProducts = productsFailed
    ? prev.products
    : (remote.products ?? []);
  const localSalesById = new Map(prev.sales.map((s) => [s.id, s]));
  const nextSales = tableFailed(loadWarnings, 'sales')
    ? prev.sales
    : (remote.sales ?? []).map((rs) => {
        if (rs.items?.length) return rs;
        const localMatch = localSalesById.get(rs.id);
        return localMatch?.items?.length ? { ...rs, items: localMatch.items } : rs;
      });
  const nextCategories = productsFailed
    ? prev.categories
    : !loadWarnings.length && !nextProducts.length && !nextSales.length
      ? normalizeCategories(remote.categories ?? [])
      : normalizeCategories([
          ...(prev.categories ?? []),
          ...(remote.categories ?? []),
        ]);

  return {
    ...prev,
    ...remote,
    products: nextProducts,
    categories: nextCategories,
    staff: tableFailed(loadWarnings, 'staff_members')
      ? prev.staff
      : (remote.staff ?? []),
    attendance: tableFailed(loadWarnings, 'attendance_sessions')
      ? prev.attendance
      : (remote.attendance ?? []),
    suppliers: tableFailed(loadWarnings, 'suppliers')
      ? prev.suppliers
      : (remote.suppliers ?? []),
    customers: tableFailed(loadWarnings, 'customers')
      ? prev.customers
      : (remote.customers ?? []),
    sales: nextSales,
    returns: tableFailed(loadWarnings, 'returns')
      ? prev.returns
      : (remote.returns ?? []),
    expenses: tableFailed(loadWarnings, 'expenses')
      ? prev.expenses
      : (remote.expenses ?? []),
    purchases: tableFailed(loadWarnings, 'purchases')
      ? prev.purchases
      : (remote.purchases ?? []),
    movements: tableFailed(loadWarnings, 'stock_movements')
      ? prev.movements
      : (remote.movements ?? []),
    held: tableFailed(loadWarnings, 'held_bills')
      ? prev.held
      : (remote.held ?? []),
    settings: remote.settings
      ? {
          ...prev.settings,
          ...remote.settings,
          ownerSecretCode: prev.settings.ownerSecretCode || '',
          dailyStaffCode: prev.settings.dailyStaffCode || '',
          dailyStaffCodeDate: prev.settings.dailyStaffCodeDate || '',
        }
      : prev.settings,
    sequence: remote.sequence ?? prev.sequence,
  };
}

/**
 * Reconcile the public Staff Login directory against Supabase.
 * Supabase is authoritative whenever the RPC responds so cleared or deleted staff
 * are removed from local cache instead of being re-uploaded on next page load.
 */
export function reconcilePublicStaffDirectory(
  prev: State,
  remote: { staff: StaffMember[]; attendance: AttendanceSession[] },
): State {
  return {
    ...prev,
    staff: Array.isArray(remote.staff) ? remote.staff : [],
    attendance: Array.isArray(remote.attendance) ? remote.attendance : [],
  };
}
