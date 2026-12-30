import { readCloudTable } from './cloud-session';
import { dedupeCategories } from './catalog-validation';
import {
  DEFAULT_PRODUCT_IMAGE,
  type AttendanceSession,
  type Customer,
  type Line,
  type OwnerAccount,
  type Product,
  type Sale,
  type Settings,
  type StaffMember,
  type State,
} from '../data';

export type SupabaseConfig = {
  url: string;
  anonKey: string;
  ownerId: string;
};

export function getSupabaseConfig(): SupabaseConfig {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  return {
    url: (env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, ''),
    anonKey: env.VITE_SUPABASE_ANON_KEY ?? '',
    ownerId: env.VITE_SUPABASE_OWNER_ID ?? '',
  };
}

export function isSupabaseConfigured(): boolean {
  const cfg = getSupabaseConfig();
  return Boolean(cfg.url && cfg.anonKey);
}

/**
 * Lightweight Supabase REST / RPC helper (works without extra SDK packages,
 * or swap in `@supabase/supabase-js` createClient once installed).
 */
export async function supabaseRequest<T>(
  path: string,
  options: RequestInit & { accessToken?: string; onResponse?: (response: Response) => void } = {},
): Promise<T> {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local.',
    );
  }
  const { accessToken, headers, onResponse, ...rest } = options;
  const res = await fetch(`${url}${path}`, {
    ...rest,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken || anonKey}`,
      'Content-Type': 'application/json',
      ...headers,
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Supabase error (${res.status}) for ${path.split('?')[0]}: ${body || res.statusText}`);
  }
  onResponse?.(res);
  if (res.status === 204 || res.status === 205) return undefined as T;
  const text = await res.text();
  if (!text.trim()) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Invalid JSON response (${res.status}) from ${path.split('?')[0]}`);
  }
}

export const supabaseMappers = {
  productFromRow: (row: Record<string, any>): Product => ({
    id: String(row.id),
    name: String(row.name ?? ''),
    category: String(row.category ?? 'General'),
    brand: String(row.brand ?? ''),
    size: String(row.size ?? ''),
    color: String(row.color ?? ''),
    mrp: Number(row.mrp ?? row.price ?? 0),
    price: Number(row.mrp ?? row.price ?? 0),
    cost: Number(row.cost ?? 0),
    maxDiscount:
      row.max_discount === null || row.max_discount === undefined
        ? undefined
        : Number(row.max_discount),
    gst: Number(row.gst ?? 0),
    stock: Number(row.stock ?? 0),
    min: Number(row.min ?? 5),
    sku: String(row.sku ?? ''),
    image: String(row.image || DEFAULT_PRODUCT_IMAGE),
    supplier: String(row.supplier ?? ''),
    hsn: String(row.hsn ?? ''),
  }),

  productToRow: (p: Product, ownerId: string) => ({
    id: p.id,
    owner_id: ownerId,
    name: p.name,
    category: p.category,
    brand: p.brand,
    size: p.size,
    color: p.color,
    mrp: p.mrp,
    price: p.mrp,
    cost: p.cost,
    max_discount: p.maxDiscount ?? null,
    gst: p.gst,
    stock: p.stock,
    min: p.min,
    sku: p.sku,
    image: p.image,
    supplier: p.supplier,
    hsn: p.hsn,
  }),

  staffFromRow: (row: Record<string, any>): StaffMember => ({
    id: String(row.id),
    name: String(row.name ?? ''),
    code: String(row.code ?? ''),
    phone: String(row.phone ?? ''),
    active: Boolean(row.active ?? true),
    faceEnrolled: Boolean(row.face_enrolled ?? false),
    credentialId: row.credential_id ?? undefined,
    enrolledMode: row.enrolled_mode ?? undefined,
  }),

  attendanceFromRow: (row: Record<string, any>): AttendanceSession => ({
    id: String(row.id),
    staffId: String(row.staff_id),
    staffName: String(row.staff_name ?? ''),
    checkIn: String(row.check_in),
    checkOut: row.check_out ? String(row.check_out) : null,
    expiresAt: String(row.expires_at),
    source: row.source ?? 'face-id',
  }),

  customerFromRow: (row: Record<string, any>): Customer => ({
    id: String(row.id),
    name: String(row.name ?? ''),
    phone: String(row.phone ?? ''),
    email: String(row.email ?? ''),
    address: String(row.address ?? ''),
  }),

  ownerFromRow: (row: Record<string, any>): OwnerAccount => ({
    id: String(row.id),
    name: String(row.name ?? ''),
    storeName: String(row.store_name ?? ''),
    email: String(row.email ?? ''),
    phone: String(row.phone ?? ''),
    password: '',
  }),

  settingsFromRow: (row: Record<string, any>): Settings => ({
    name: String(row.name ?? 'Kyntrix POS'),
    address: String(row.address ?? ''),
    phone: String(row.phone ?? ''),
    gstin: String(row.gstin ?? ''),
    prefix: String(row.prefix ?? 'INV'),
    gst: Number(row.gst ?? 0),
    inclusive: Boolean(row.inclusive ?? true),
    upi: String(row.upi ?? ''),
    accent: String(row.accent ?? '#059669'),
    theme: String(row.theme ?? 'light'),
    policy: String(row.policy ?? ''),
    logo: String(row.logo ?? ''),
    printer: String(row.printer ?? '80mm'),
    currency: String(row.currency ?? 'INR'),
  }),

  saleToRow: (s: Sale, ownerId: string) => ({
    id: s.id,
    owner_id: ownerId,
    customer: s.customer,
    date: s.date,
    mrp_total: s.mrpTotal ?? s.subtotal,
    subtotal: s.subtotal,
    discount: s.discount,
    after_discount: s.afterDiscount ?? Math.max(0, s.subtotal - s.discount),
    tax: s.tax,
    total: s.total,
    payment: s.payment,
    cashier: s.cashier,
    staff_id: s.staffId ?? null,
    returned: s.returned ?? {},
  }),
};

export async function signInOwnerWithSupabase(
  email: string,
  password: string,
): Promise<{ owner: OwnerAccount; accessToken: string; refreshToken?: string }> {
  const authRes = await supabaseRequest<{
    access_token: string;
    refresh_token?: string;
    user: { id: string; email?: string; user_metadata?: Record<string, any> };
  }>('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });

  const rows = await supabaseRequest<Record<string, any>[]>(
    `/rest/v1/owners?auth_user_id=eq.${encodeURIComponent(authRes.user.id)}&limit=1`,
    { accessToken: authRes.access_token },
  );

  let row = rows?.[0];
  if (!row) {
    const meta = authRes.user.user_metadata ?? {};
    const ownerId = authRes.user.id;
    const created = await supabaseRequest<Record<string, any>[]>(
      '/rest/v1/owners?on_conflict=auth_user_id',
      {
        method: 'POST',
        accessToken: authRes.access_token,
        headers: {
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify({
          id: ownerId,
          auth_user_id: authRes.user.id,
          name: meta.name || email.split('@')[0] || 'Store Owner',
          store_name: meta.store_name || 'Kyntrix POS',
          email: authRes.user.email || email,
          phone: meta.phone || '',
        }),
      },
    );
    row = created?.[0];
    await supabaseRequest('/rest/v1/store_settings?on_conflict=owner_id', {
      method: 'POST',
      accessToken: authRes.access_token,
      headers: { Prefer: 'resolution=ignore-duplicates' },
      body: JSON.stringify({
        id: `settings-${ownerId}`,
        owner_id: ownerId,
        name: meta.store_name || 'Kyntrix POS',
        phone: meta.phone || '',
        next_sequence: 1001,
      }),
    }).catch(() => {});
  }

  return {
    accessToken: authRes.access_token,
    refreshToken: authRes.refresh_token,
    owner: row
      ? supabaseMappers.ownerFromRow(row)
      : {
          id: authRes.user.id,
          name: authRes.user.user_metadata?.name || 'Store Owner',
          storeName: authRes.user.user_metadata?.store_name || 'Kyntrix POS',
          email: authRes.user.email || email,
          phone: authRes.user.user_metadata?.phone || '',
          password: '',
        },
  };
}

export async function signUpOwnerWithSupabase(payload: {
  name: string;
  storeName: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{
  owner: OwnerAccount;
  accessToken?: string;
  refreshToken?: string;
  confirmationPending?: boolean;
}> {
  let res: {
    access_token?: string;
    refresh_token?: string;
    session?: { access_token?: string; refresh_token?: string } | null;
    user?: { id: string; email?: string } | null;
    id?: string;
    email?: string;
  };
  try {
    res = await supabaseRequest('/auth/v1/signup', {
      method: 'POST',
      body: JSON.stringify({
        email: payload.email,
        password: payload.password,
        data: {
          name: payload.name,
          store_name: payload.storeName,
          phone: payload.phone,
        },
      }),
    });
  } catch (signupErr: any) {
    const msg = String(signupErr?.message || '');
    if (/already registered|already exists/i.test(msg)) {
      try {
        const signedIn = await signInOwnerWithSupabase(
          payload.email,
          payload.password,
        );
        // Ensure owner profile & store_settings reflect submitted signup details
        await supabaseRequest('/rest/v1/owners?on_conflict=auth_user_id', {
          method: 'POST',
          accessToken: signedIn.accessToken,
          headers: { Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({
            id: signedIn.owner.id,
            auth_user_id: signedIn.owner.id,
            name: payload.name,
            store_name: payload.storeName,
            email: payload.email,
            phone: payload.phone,
          }),
        }).catch(() => {});
        await supabaseRequest('/rest/v1/store_settings?on_conflict=owner_id', {
          method: 'POST',
          accessToken: signedIn.accessToken,
          headers: { Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({
            id: `settings-${signedIn.owner.id}`,
            owner_id: signedIn.owner.id,
            name: payload.storeName,
            phone: payload.phone,
            next_sequence: 1001,
          }),
        }).catch(() => {});
        return {
          owner: {
            ...signedIn.owner,
            name: payload.name,
            storeName: payload.storeName,
            phone: payload.phone,
          },
          accessToken: signedIn.accessToken,
          refreshToken: signedIn.refreshToken,
          confirmationPending: false,
        };
      } catch {
        throw new Error(
          'This email is already registered in Supabase Auth. Use Sign In (or verify the password).',
        );
      }
    }
    throw signupErr;
  }

  const userId = res.user?.id || res.id || '';
  const token = res.access_token || res.session?.access_token;
  const refreshToken = res.refresh_token || res.session?.refresh_token;
  if (!token) {
    try {
      const signedIn = await signInOwnerWithSupabase(
        payload.email,
        payload.password,
      );
      return {
        owner: signedIn.owner,
        accessToken: signedIn.accessToken,
        refreshToken: signedIn.refreshToken,
        confirmationPending: false,
      };
    } catch (ex: any) {
      const msg = String(ex?.message || '');
      if (/email not confirmed/i.test(msg)) {
        throw new Error(
          "In Supabase Dashboard, turn OFF 'Confirm email' (Authentication -> Providers -> Email) so owners sign up without email verification.",
        );
      }
      throw ex;
    }
  }

  const rows = await supabaseRequest<Record<string, any>[]>(
    '/rest/v1/owners?on_conflict=auth_user_id',
    {
      method: 'POST',
      accessToken: token,
      headers: {
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify({
        id: userId,
        auth_user_id: userId,
        name: payload.name,
        store_name: payload.storeName,
        email: payload.email,
        phone: payload.phone,
      }),
    },
  );
  await supabaseRequest('/rest/v1/store_settings?on_conflict=owner_id', {
    method: 'POST',
    accessToken: token,
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({
      id: `settings-${userId}`,
      owner_id: userId,
      name: payload.storeName,
      phone: payload.phone,
      next_sequence: 1001,
    }),
  }).catch(() => {});

  return {
    accessToken: token,
    refreshToken,
    confirmationPending: false,
    owner: rows?.[0]
      ? supabaseMappers.ownerFromRow(rows[0])
      : {
          id: userId,
          name: payload.name,
          storeName: payload.storeName,
          email: payload.email,
          phone: payload.phone,
          password: payload.password,
        },
  };
}

export async function saveStoreSettingsToSupabase(
  ownerId: string,
  settings: Settings,
  sequence: number,
  accessToken: string,
): Promise<void> {
  await supabaseRequest('/rest/v1/store_settings?on_conflict=owner_id', {
    method: 'POST',
    accessToken,
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({
      id: `settings-${ownerId}`,
      owner_id: ownerId,
      name: settings.name,
      address: settings.address,
      phone: settings.phone,
      gstin: settings.gstin,
      prefix: settings.prefix,
      gst: settings.gst,
      inclusive: settings.inclusive,
      upi: settings.upi,
      accent: settings.accent,
      theme: settings.theme,
      policy: settings.policy,
      logo: settings.logo,
      printer: settings.printer,
      currency: settings.currency,
      next_sequence: sequence,
    }),
  });
}

export function buildSaleItemRows(
  sales: Sale[],
  validProductIds?: Set<string>,
) {
  const seenIds = new Set<string>();
  const rows: Record<string, any>[] = [];
  for (const s of sales) {
    s.items.forEach((l, idx) => {
      const pid =
        l.product.id && (!validProductIds || validProductIds.has(l.product.id))
          ? l.product.id
          : null;
      const qty = Math.max(1, Math.floor(Number(l.qty) || 1));
      const unitPrice = Number.isFinite(Number(l.product.price))
        ? Number(l.product.price)
        : 0;
      const rawMrp = Number(l.product.mrp || unitPrice);
      const unitMrp = Number.isFinite(rawMrp)
        ? Math.max(rawMrp, unitPrice)
        : unitPrice;
      const unitCost = Number.isFinite(Number(l.product.cost))
        ? Number(l.product.cost)
        : 0;
      const discount = Number.isFinite(Number(l.discount))
        ? Number(l.discount)
        : 0;
      const gst = Number.isFinite(Number(l.product.gst))
        ? Number(l.product.gst)
        : 0;
      let id = l.id || saleItemUuid(s.id, idx);
      if (seenIds.has(id)) {
        id = saleItemUuid(`${s.id}#dup#${rows.length}`, idx);
      }
      seenIds.add(id);
      rows.push({
        id,
        sale_id: s.id,
        product_id: pid,
        product_name: String(l.product.name ?? 'Item'),
        sku: String(l.product.sku ?? ''),
        size: String(l.product.size ?? ''),
        color: String(l.product.color ?? ''),
        qty,
        unit_mrp: unitMrp,
        unit_price: unitPrice,
        unit_cost: unitCost,
        discount,
        gst,
        line_total: Math.max(0, (unitPrice - discount) * qty),
      });
    });
  }
  return rows;
}

export async function saveSaleToSupabase(
  ownerId: string,
  sale: Sale,
  validProductIds: Set<string>,
  validStaffIds: Set<string>,
  accessToken: string,
  stockAfterSaleById?: Map<string, number>,
): Promise<boolean> {
  if (!isSupabaseConfigured() || !ownerId || !accessToken) return false;
  try {
    const saleRow = supabaseMappers.saleToRow(sale, ownerId);
    if (saleRow.staff_id && !validStaffIds.has(String(saleRow.staff_id))) {
      saleRow.staff_id = null;
    }
    await supabaseRequest('/rest/v1/sales?on_conflict=id', {
      method: 'POST',
      accessToken,
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify([saleRow]),
    });
    const itemRows = buildSaleItemRows([sale], validProductIds);
    if (itemRows.length) {
      await supabaseRequest('/rest/v1/sale_items?on_conflict=id', {
        method: 'POST',
        accessToken,
        headers: { Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify(itemRows),
      });
    }
    if (stockAfterSaleById?.size) {
      await Promise.all(
        Array.from(stockAfterSaleById.entries())
          .filter(([productId]) => validProductIds.has(productId))
          .map(([productId, nextStock]) =>
            supabaseRequest(
              `/rest/v1/products?owner_id=eq.${encodeURIComponent(ownerId)}&id=eq.${encodeURIComponent(productId)}`,
              {
                method: 'PATCH',
                accessToken,
                body: JSON.stringify({ stock: Math.max(0, Math.trunc(nextStock)) }),
              },
            ),
          ),
      );
    }
    return true;
  } catch {
    return false;
  }
}

export async function syncSnapshotToSupabase(
  ownerId: string,
  state: {
    products: Product[];
    staff: StaffMember[];
    attendance: AttendanceSession[];
    customers: Customer[];
    suppliers: any[];
    sales: Sale[];
    expenses: any[];
    returns: any[];
    purchases: any[];
    movements: any[];
    held: any[];
    staffCollections?: any[];
    settings: Settings;
    sequence: number;
  },
  accessToken: string,
  options?: { changedProductIds?: Set<string> },
): Promise<void> {
  await saveStoreSettingsToSupabase(
    ownerId,
    state.settings,
    state.sequence,
    accessToken,
  );

  const upsert = (table: string, rows: any[], conflict = 'id') =>
    rows.length
      ? supabaseRequest(`/rest/v1/${table}?on_conflict=${conflict}`, {
          method: 'POST',
          accessToken,
          headers: { Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify(rows),
        })
      : Promise.resolve();

  // Phase 1: independent parent entities (only upsert changed products when diffed so
  // unrelated edits on one device never overwrite fresh stock changes from another device)
  const productsToSync = options?.changedProductIds
    ? state.products.filter((p) => options.changedProductIds!.has(p.id))
    : state.products;
  await Promise.all([
    upsert(
      'products',
      productsToSync.map((p) => supabaseMappers.productToRow(p, ownerId)),
    ),
    upsert(
      'staff_members',
      state.staff.map((st) => ({
        id: st.id,
        owner_id: ownerId,
        name: st.name,
        code: st.code,
        phone: st.phone,
        active: st.active,
        face_enrolled: st.faceEnrolled,
        credential_id: st.credentialId ?? null,
        enrolled_mode: st.enrolledMode ?? null,
      })),
    ),
    upsert(
      'customers',
      state.customers.map((c) => ({
        id: c.id,
        owner_id: ownerId,
        name: c.name,
        phone: c.phone,
        email: c.email,
        address: c.address,
      })),
    ),
    upsert(
      'suppliers',
      state.suppliers.map((s) => ({
        id: s.id,
        owner_id: ownerId,
        name: s.name,
        phone: s.phone ?? '',
        company: s.company ?? '',
        address: s.address ?? '',
        gstin: s.gstin ?? '',
      })),
    ),
    upsert(
      'expenses',
      state.expenses.map((e) => ({
        id: e.id,
        owner_id: ownerId,
        name: e.name,
        category: e.category,
        amount: e.amount,
        date: e.date,
      })),
    ),
    upsert(
      'held_bills',
      [
        ...state.held.map((h) => ({
          id: h.id,
          owner_id: ownerId,
          customer: h.customer,
          items: h.items,
        })),
        {
          id: `meta-staff-collections-${ownerId}`,
          owner_id: ownerId,
          customer: '__staff_collections__',
          items: state.staffCollections ?? [],
        },
      ],
    ),
  ]);

  const validProductIds = new Set(state.products.map((p) => p.id));
  const validStaffIds = new Set(state.staff.map((st) => st.id));
  const validSaleIds = new Set(state.sales.map((s) => s.id));

  // Phase 2: parent-dependent tables; chain sale_items directly after sales so unrelated errors never block it
  const salesRows = state.sales.map((s) => {
    const row = supabaseMappers.saleToRow(s, ownerId);
    if (row.staff_id && !validStaffIds.has(String(row.staff_id))) {
      row.staff_id = null;
    }
    return row;
  });
  const saleItemRows = buildSaleItemRows(state.sales, validProductIds);

  await Promise.all([
    upsert('sales', salesRows).then(() => upsert('sale_items', saleItemRows)),
    upsert(
      'attendance_sessions',
      state.attendance
        .filter((a) => validStaffIds.has(a.staffId))
        .map((a) => ({
          id: a.id,
          owner_id: ownerId,
          staff_id: a.staffId,
          staff_name: a.staffName,
          check_in: a.checkIn,
          check_out: a.checkOut,
          expires_at: a.expiresAt,
          source: a.source,
        })),
    ),
    upsert(
      'purchases',
      state.purchases.map((p) => ({
        id: p.id,
        owner_id: ownerId,
        product_id: p.productId && validProductIds.has(p.productId) ? p.productId : null,
        product: p.product ?? '',
        supplier: p.supplier ?? '',
        quantity: Math.max(1, Math.floor(Number(p.quantity) || 1)),
        price: Number(p.price ?? 0) || 0,
        tax: Number(p.tax ?? 0) || 0,
        amount: Number(p.amount ?? p.total ?? 0) || 0,
        unpaid: Boolean(p.unpaid),
        date: p.date,
      })),
    ),
    upsert(
      'stock_movements',
      state.movements.map((m) => ({
        id: m.id,
        owner_id: ownerId,
        product_id: m.productId && validProductIds.has(m.productId) ? m.productId : null,
        product: m.product,
        quantity: Math.trunc(Number(m.quantity) || 0),
        reason: m.reason ?? '',
        date: m.date,
      })),
    ),
  ]);

  // Phase 3: returns (depends on committed sales & products)
  await upsert(
    'returns',
    state.returns
      .filter((r) => validSaleIds.has(r.invoice))
      .map((r) => ({
        id: r.id,
        owner_id: ownerId,
        invoice: r.invoice,
        date: r.date,
        product_id: r.productId && validProductIds.has(r.productId) ? r.productId : null,
        product: r.product,
        sku: r.sku ?? '',
        qty: Math.max(1, Math.floor(Number(r.qty) || 1)),
        reason: r.reason ?? '',
        refund: Number(r.refund ?? 0) || 0,
        mrp: Number(r.mrp ?? 0) || 0,
        discount: Number(r.discount ?? 0) || 0,
        sale_price: Number(r.salePrice ?? 0) || 0,
        sellable: r.sellable !== false,
        method: r.method ?? 'Cash',
      })),
  );

  // Prune any stray/duplicate sale_items rows for synced invoices whose IDs are not active
  if (saleItemRows.length) {
    const keepIdsBySale = new Map<string, string[]>();
    for (const row of saleItemRows) {
      const list = keepIdsBySale.get(row.sale_id) ?? [];
      list.push(row.id);
      keepIdsBySale.set(row.sale_id, list);
    }
    const saleIds = [...keepIdsBySale.keys()];
    for (let i = 0; i < saleIds.length; i += 40) {
      const batch = saleIds.slice(i, i + 40);
      const keepIds = batch.flatMap((sid) => keepIdsBySale.get(sid) ?? []);
      if (!keepIds.length) continue;
      const saleList = batch
        .map((id) => `"${encodeURIComponent(id.replace(/"/g, ''))}"`)
        .join(',');
      const idList = keepIds.map((id) => encodeURIComponent(id)).join(',');
      await supabaseRequest(
        `/rest/v1/sale_items?sale_id=in.(${saleList})&id=not.in.(${idList})`,
        { method: 'DELETE', accessToken },
      ).catch(() => {});
    }
  }
}

export function saleItemUuid(saleId: string, idx: number): string {
  let h = 2166136261;
  for (let i = 0; i < saleId.length; i++) {
    h ^= saleId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const prefix = (h >>> 0).toString(16).padStart(8, '0');
  return `${prefix}-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`;
}

/**
 * Remove accidental duplicate Postgres sale_items rows for the same invoice when
 * their summed MRP exceeds the recorded invoice MRP total.
 */
export function dedupeCloudSaleItems(
  saleId: string,
  rowMrpTotal: number,
  rawItems: Record<string, any>[],
): { items: Record<string, any>[]; repaired: boolean } {
  if (rawItems.length <= 1 || rowMrpTotal <= 0) {
    return { items: rawItems, repaired: false };
  }
  const itemMrp = (it: Record<string, any>) =>
    Number(it.unit_mrp ?? it.unit_price ?? 0) * Math.max(1, Number(it.qty ?? 1));
  const rawMrp = rawItems.reduce((sum, it) => sum + itemMrp(it), 0);
  if (rawMrp <= rowMrpTotal + 1) {
    return { items: rawItems, repaired: false };
  }

  const buckets = new Map<string, Record<string, any>[]>();
  for (const it of rawItems) {
    const fp = [
      String(it.product_id ?? ''),
      String(it.sku ?? ''),
      String(it.size ?? ''),
      String(it.qty ?? 1),
      String(it.unit_mrp ?? 0),
      String(it.unit_price ?? 0),
      String(it.discount ?? 0),
    ].join('::');
    const arr = buckets.get(fp) ?? [];
    arr.push(it);
    buckets.set(fp, arr);
  }

  const deduped: Record<string, any>[] = [];
  let idx = 0;
  for (const group of buckets.values()) {
    const deterministicId = saleItemUuid(saleId, idx);
    const chosen =
      group.find((g) => String(g.id ?? '') === deterministicId) ?? group[0];
    deduped.push(chosen);
    idx++;
  }

  return deduped.length < rawItems.length
    ? { items: deduped, repaired: true }
    : { items: rawItems, repaired: false };
}

export async function loadStoreFromSupabase(
  ownerId: string,
  accessToken: string,
): Promise<Partial<State> & { loadWarnings: string[]; repairedSaleItems?: boolean }> {
  const loadWarnings: string[] = [];
  const read = (path: string) => readCloudTable(path.split('?')[0], () => supabaseRequest<Record<string, any>[]>(path, { accessToken }), loadWarnings);
  const readPurchaseArchive = (path: string) => readCloudTable('/rest/v1/purchases', async () => {
    const records: Record<string, any>[] = [];
    const pageSize = 500;
    let offset = 0;
    let total: number | undefined;
    while (true) {
      const page = await supabaseRequest<Record<string, any>[]>(`${path}&limit=${pageSize}&offset=${offset}`, {
        accessToken,
        headers: offset === 0 ? { Prefer: 'count=exact' } : undefined,
        onResponse: response => {
          const count = response.headers.get('content-range')?.match(/\/(\d+)$/)?.[1];
          if (count !== undefined) total = Number(count);
        },
      });
      if (!page.length) break;
      records.push(...page);
      offset += page.length;
      // Content-Range also handles projects configured with a smaller server row cap.
      if (total !== undefined ? offset >= total : page.length < pageSize) break;
    }
    return records;
  }, loadWarnings);
  const q = `owner_id=eq.${encodeURIComponent(ownerId)}`;
  const [
    settingsRows,
    staffRows,
    attendanceRows,
    supplierRows,
    productRows,
    customerRows,
    saleRows,
    returnRows,
    expenseRows,
    purchaseRows,
    movementRows,
    heldRows,
  ] = await Promise.all([
    read(`/rest/v1/store_settings?${q}&limit=1`),
    read(`/rest/v1/staff_members?${q}&order=created_at.asc`),
    read(`/rest/v1/attendance_sessions?${q}&order=check_in.desc`),
    read(`/rest/v1/suppliers?${q}&order=created_at.asc`),
    read(`/rest/v1/products?${q}&order=created_at.asc`),
    read(`/rest/v1/customers?${q}&order=created_at.asc`),
    read(`/rest/v1/sales?${q}&select=*,sale_items(*)&order=date.desc`),
    read(`/rest/v1/returns?${q}&order=date.desc`),
    read(`/rest/v1/expenses?${q}&order=date.desc`),
    readPurchaseArchive(`/rest/v1/purchases?${q}&order=date.desc,id.asc`),
    read(`/rest/v1/stock_movements?${q}&order=date.desc`),
    read(`/rest/v1/held_bills?${q}&order=created_at.desc`),
  ]);

  const products = (productRows ?? []).map(supabaseMappers.productFromRow);
  const byId = new Map(products.map((p) => [p.id, p]));

  let repairedSaleItems = false;
  const sales: Sale[] = (saleRows ?? []).map((row) => {
    const rawItems = Array.isArray(row.sale_items) ? row.sale_items : [];
    const { items: cleanItems, repaired } = dedupeCloudSaleItems(
      String(row.id),
      Number(row.mrp_total ?? row.subtotal ?? 0),
      rawItems,
    );
    if (repaired) repairedSaleItems = true;
    return {
    id: String(row.id),
    date: String(row.date),
    customer: String(row.customer ?? 'Walk-in customer'),
    mrpTotal: Number(row.mrp_total ?? row.subtotal ?? 0),
    subtotal: Number(row.subtotal ?? 0),
    discount: Number(row.discount ?? 0),
    afterDiscount: Number(row.after_discount ?? 0),
    tax: Number(row.tax ?? 0),
    total: Number(row.total ?? 0),
    payment: String(row.payment ?? 'UPI'),
    cashier: String(row.cashier ?? ''),
    staffId: row.staff_id ?? undefined,
    returned: (row.returned as Record<string, number>) ?? {},
    items: cleanItems.map(
      (it: Record<string, any>): Line => {
        const matched = it.product_id ? byId.get(String(it.product_id)) : undefined;
        const unitPrice = Number(it.unit_price ?? it.unit_mrp ?? 0);
        const unitMrp = Number(it.unit_mrp ?? unitPrice);
        const unitCost = Number(it.unit_cost ?? 0);
        return {
          ...(it.id ? { id: String(it.id) } : {}),
          qty: Number(it.qty ?? 1),
          discount: Number(it.discount ?? 0),
          product: matched
            ? {
                ...matched,
                cost: matched.cost > 0 ? matched.cost : unitCost,
              }
            : {
            id: String(it.product_id ?? it.sku ?? it.id),
            name: String(it.product_name ?? 'Item'),
            category: 'General',
            brand: '',
            size: String(it.size ?? ''),
            color: String(it.color ?? ''),
            price: unitPrice,
            mrp: unitMrp,
            cost: unitCost,
            gst: Number(it.gst ?? 0),
            stock: 0,
            min: 0,
            sku: String(it.sku ?? ''),
            image: DEFAULT_PRODUCT_IMAGE,
            supplier: '',
            hsn: '',
          },
        };
      },
    ),
  };
  });

  const sRow = settingsRows?.[0];
  return {
    loadWarnings,
    repairedSaleItems,
    products,
    categories: dedupeCategories(products.map((p) => p.category)),
    staff: (staffRows ?? []).map(supabaseMappers.staffFromRow),
    attendance: (attendanceRows ?? []).map(supabaseMappers.attendanceFromRow),
    suppliers: (supplierRows ?? []).map((s) => ({
      id: String(s.id),
      name: String(s.name ?? ''),
      phone: String(s.phone ?? ''),
      company: String(s.company ?? ''),
      address: String(s.address ?? ''),
      gstin: String(s.gstin ?? ''),
    })),
    customers: (customerRows ?? []).map(supabaseMappers.customerFromRow),
    sales,
    returns: (returnRows ?? []).map((r) => ({
      id: String(r.id),
      invoice: String(r.invoice ?? ''),
      date: String(r.date ?? ''),
      productId: r.product_id ?? undefined,
      product: String(r.product ?? ''),
      sku: String(r.sku ?? ''),
      qty: Number(r.qty ?? 1),
      reason: String(r.reason ?? ''),
      refund: Number(r.refund ?? 0),
      mrp: Number(r.mrp ?? 0),
      discount: Number(r.discount ?? 0),
      salePrice: Number(r.sale_price ?? 0),
      sellable: Boolean(r.sellable ?? true),
      method: String(r.method ?? 'Cash'),
    })),
    expenses: (expenseRows ?? []).map((e) => ({
      id: String(e.id),
      name: String(e.name ?? ''),
      category: String(e.category ?? 'Other expenses'),
      amount: Number(e.amount ?? 0),
      date: String(e.date ?? ''),
    })),
    purchases: (purchaseRows ?? []).map((p) => {
      const qty = Number(p.quantity ?? 1);
      const unitPrice = Number(p.price ?? 0);
      const taxPct = Number(p.tax ?? 0);
      const resolvedAmount = Number(
        p.amount ?? p.total ?? qty * unitPrice * (1 + taxPct / 100),
      );
      return {
        id: String(p.id),
        productId: p.product_id ?? undefined,
        product: String(p.product ?? ''),
        supplier: String(p.supplier ?? ''),
        quantity: qty,
        price: unitPrice,
        tax: taxPct,
        amount: resolvedAmount,
        total: resolvedAmount,
        unpaid: Boolean(p.unpaid),
        date: String(p.date ?? ''),
      };
    }),
    movements: (movementRows ?? []).map((m) => ({
      id: String(m.id),
      productId: m.product_id ?? undefined,
      product: String(m.product ?? ''),
      quantity: Number(m.quantity ?? 0),
      reason: String(m.reason ?? ''),
      date: String(m.date ?? ''),
    })),
    held: (heldRows ?? [])
      .filter((h) => !String(h.id).startsWith('meta-staff-collections-'))
      .map((h) => ({
        id: String(h.id),
        customer: String(h.customer ?? 'Walk-in customer'),
        items: Array.isArray(h.items) ? h.items : [],
      })),
    staffCollections: (() => {
      const meta = (heldRows ?? []).find((h) =>
        String(h.id).startsWith('meta-staff-collections-'),
      );
      return Array.isArray(meta?.items) ? meta.items : [];
    })(),
    ...(sRow
      ? {
          settings: supabaseMappers.settingsFromRow(sRow),
          sequence: Number(sRow.next_sequence ?? 1001),
        }
      : {}),
  };
}

export async function testSupabaseConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.',
    };
  }
  try {
    await supabaseRequest('/rest/v1/store_settings?select=id&limit=1');
    return { ok: true, message: 'Connected to Supabase REST API.' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Connection failed',
    };
  }
}

export async function fetchStoreStaffPublic(
  ownerId = '',
): Promise<{
  ownerId: string;
  staff: StaffMember[];
  attendance: AttendanceSession[];
} | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const res = await supabaseRequest<{
      owner_id?: string | null;
      staff?: StaffMember[];
      attendance?: AttendanceSession[];
    }>('/rest/v1/rpc/list_staff_for_login', {
      method: 'POST',
      body: JSON.stringify({ p_owner_id: ownerId }),
    });
    if (!res?.owner_id) return null;
    return {
      ownerId: res.owner_id,
      staff: Array.isArray(res.staff) ? res.staff : [],
      attendance: Array.isArray(res.attendance) ? res.attendance : [],
    };
  } catch {
    return null;
  }
}

export async function pushStaffEnrollmentPublic(
  ownerId: string,
  staff: StaffMember,
  session?: AttendanceSession,
): Promise<{ ownerId: string; staffId: string } | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const enrolled = await supabaseRequest<{
      owner_id?: string;
      staff_id?: string;
    }>('/rest/v1/rpc/enroll_staff_from_device', {
      method: 'POST',
      body: JSON.stringify({
        p_owner_id: ownerId || '',
        p_staff_id: staff.id,
        p_name: staff.name,
        p_code: staff.code,
        p_phone: staff.phone || '',
        p_credential_id: staff.credentialId ?? null,
        p_enrolled_mode: staff.enrolledMode ?? 'demo',
      }),
    });
    const resolvedOwner = enrolled?.owner_id || ownerId;
    const resolvedStaffId = enrolled?.staff_id || staff.id;
    if (session && resolvedOwner) {
      await pushStaffAttendancePublic(resolvedOwner, {
        ...session,
        staffId: resolvedStaffId,
      });
    }
    return resolvedOwner
      ? { ownerId: resolvedOwner, staffId: resolvedStaffId }
      : null;
  } catch {
    return null;
  }
}

export async function pushStaffAttendancePublic(
  ownerId: string,
  session: AttendanceSession,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const res = await supabaseRequest<{ ok?: boolean }>(
      '/rest/v1/rpc/record_staff_attendance_from_device',
      {
        method: 'POST',
        body: JSON.stringify({
          p_owner_id: ownerId || '',
          p_session_id: session.id,
          p_staff_id: session.staffId,
          p_staff_name: session.staffName,
          p_check_in: session.checkIn,
          p_check_out: session.checkOut,
          p_expires_at: session.expiresAt,
          p_source: session.source,
        }),
      },
    );
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function refreshOwnerSessionWithSupabase(
  refreshToken: string,
): Promise<{ accessToken: string; refreshToken: string; ownerId: string } | null> {
  if (!isSupabaseConfigured() || !refreshToken) return null;
  try {
    const authRes = await supabaseRequest<{
      access_token?: string;
      refresh_token?: string;
      user?: { id?: string };
    }>('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!authRes?.access_token) return null;
    return {
      accessToken: authRes.access_token,
      refreshToken: authRes.refresh_token || refreshToken,
      ownerId: authRes.user?.id || '',
    };
  } catch {
    return null;
  }
}

export async function saveStoreAccessCodesPublic(
  ownerId: string,
  accessToken: string,
  codes: {
    ownerSecretCode?: string;
    dailyStaffCode?: string;
    dailyStaffCodeDate?: string;
  },
): Promise<boolean> {
  if (!isSupabaseConfigured() || !ownerId || !accessToken) return false;
  try {
    const res = await supabaseRequest<{ ok?: boolean }>(
      '/rest/v1/rpc/save_store_access_codes',
      {
        method: 'POST',
        accessToken,
        body: JSON.stringify({
          p_owner_id: ownerId,
          p_owner_secret_code: codes.ownerSecretCode ?? null,
          p_daily_staff_code: codes.dailyStaffCode ?? null,
          p_daily_staff_code_date: codes.dailyStaffCodeDate ?? null,
        }),
      },
    );
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function getStoreAccessCodesPublic(
  ownerId: string,
  accessToken: string,
): Promise<{
  ownerSecretCode?: string;
  dailyStaffCode?: string;
  dailyStaffCodeDate?: string;
} | null> {
  if (!isSupabaseConfigured() || !ownerId || !accessToken) return null;
  try {
    const res = await supabaseRequest<{
      ok?: boolean;
      owner_secret_code?: string;
      daily_staff_code?: string;
      daily_staff_code_date?: string;
    }>('/rest/v1/rpc/get_store_access_codes', {
      method: 'POST',
      accessToken,
      body: JSON.stringify({ p_owner_id: ownerId }),
    });
    if (!res?.ok) return null;
    return {
      ownerSecretCode: res.owner_secret_code || '',
      dailyStaffCode: res.daily_staff_code || '',
      dailyStaffCodeDate: res.daily_staff_code_date || '',
    };
  } catch {
    return null;
  }
}

export async function verifyDailyStaffCodeRemote(
  ownerId: string,
  code: string,
  dateStr: string,
): Promise<{ checked: boolean; ok: boolean; hasCustom: boolean; ownerId?: string }> {
  if (!isSupabaseConfigured()) {
    return { checked: false, ok: false, hasCustom: false };
  }
  try {
    const res = await supabaseRequest<{
      ok?: boolean;
      has_custom?: boolean;
      owner_id?: string;
    }>('/rest/v1/rpc/verify_daily_staff_code', {
      method: 'POST',
      body: JSON.stringify({
        p_owner_id: ownerId || '',
        p_code: code.trim(),
        p_date: dateStr,
      }),
    });
    return {
      checked: true,
      ok: Boolean(res?.ok),
      hasCustom: Boolean(res?.has_custom),
      ownerId: res?.owner_id,
    };
  } catch {
    return { checked: false, ok: false, hasCustom: false };
  }
}

export async function verifyOwnerSecretCodeRemote(
  ownerId: string,
  secret: string,
): Promise<{
  checked: boolean;
  ok: boolean;
  ownerId?: string;
  owner?: OwnerAccount;
}> {
  if (!isSupabaseConfigured()) {
    return { checked: false, ok: false };
  }
  try {
    const res = await supabaseRequest<{
      ok?: boolean;
      owner_id?: string;
      owner?: { id?: string; name?: string; storeName?: string; email?: string; phone?: string };
    }>('/rest/v1/rpc/verify_owner_secret_code', {
      method: 'POST',
      body: JSON.stringify({
        p_owner_id: ownerId || '',
        p_secret: secret.trim(),
      }),
    });
    return {
      checked: true,
      ok: Boolean(res?.ok),
      ownerId: res?.owner_id,
      owner: res?.owner?.id
        ? {
            id: res.owner.id,
            name: res.owner.name || 'Store Owner',
            storeName: res.owner.storeName || 'Kyntrix POS',
            email: res.owner.email || '',
            phone: res.owner.phone || '',
            password: '',
          }
        : undefined,
    };
  } catch {
    return { checked: false, ok: false };
  }
}

async function deleteRecordFromSupabase(
  table: string,
  ownerId: string,
  recordId: string,
  accessToken: string,
): Promise<boolean> {
  if (!isSupabaseConfigured() || !ownerId || !recordId || !accessToken) {
    return false;
  }
  try {
    await supabaseRequest(
      `/rest/v1/${table}?owner_id=eq.${encodeURIComponent(ownerId)}&id=eq.${encodeURIComponent(recordId)}`,
      {
        method: 'DELETE',
        accessToken,
      },
    );
    return true;
  } catch {
    return false;
  }
}

export async function deleteProductFromSupabase(
  ownerId: string,
  productId: string,
  accessToken: string,
): Promise<boolean> {
  return deleteRecordFromSupabase('products', ownerId, productId, accessToken);
}

export async function deleteStaffFromSupabase(
  ownerId: string,
  staffId: string,
  accessToken: string,
): Promise<boolean> {
  return deleteRecordFromSupabase('staff_members', ownerId, staffId, accessToken);
}

function mapCloudSalesRows(
  saleRows: any[],
  products: Product[],
): { sales: Sale[]; repairedSaleItems: boolean } {
  const byId = new Map(products.map((p) => [p.id, p]));
  let repairedSaleItems = false;
  const sales: Sale[] = (saleRows ?? []).map((row) => {
    const rawItems = Array.isArray(row.sale_items) ? row.sale_items : [];
    const { items: cleanItems, repaired } = dedupeCloudSaleItems(
      String(row.id),
      Number(row.mrp_total ?? row.mrpTotal ?? row.subtotal ?? 0),
      rawItems,
    );
    if (repaired) repairedSaleItems = true;
    return {
      id: String(row.id),
      date: String(row.date),
      customer: String(row.customer ?? 'Walk-in customer'),
      mrpTotal: Number(row.mrp_total ?? row.mrpTotal ?? row.subtotal ?? 0),
      subtotal: Number(row.subtotal ?? 0),
      discount: Number(row.discount ?? 0),
      afterDiscount: Number(row.after_discount ?? row.afterDiscount ?? 0),
      tax: Number(row.tax ?? 0),
      total: Number(row.total ?? 0),
      payment: String(row.payment ?? 'UPI'),
      cashier: String(row.cashier ?? ''),
      staffId: row.staff_id ?? row.staffId ?? undefined,
      returned: (row.returned as Record<string, number>) ?? {},
      items: cleanItems.map(
        (it: Record<string, any>): Line => {
          const matched = it.product_id ? byId.get(String(it.product_id)) : undefined;
          const unitPrice = Number(it.unit_price ?? it.unit_mrp ?? 0);
          const unitMrp = Number(it.unit_mrp ?? unitPrice);
          const unitCost = Number(it.unit_cost ?? 0);
          return {
            ...(it.id ? { id: String(it.id) } : {}),
            qty: Number(it.qty ?? 1),
            discount: Number(it.discount ?? 0),
            product: matched
              ? {
                  ...matched,
                  cost: matched.cost > 0 ? matched.cost : unitCost,
                }
              : {
                  id: String(it.product_id ?? it.sku ?? it.id),
                  name: String(it.product_name ?? 'Item'),
                  category: 'General',
                  brand: '',
                  size: String(it.size ?? ''),
                  color: String(it.color ?? ''),
                  price: unitPrice,
                  mrp: unitMrp,
                  cost: unitCost,
                  gst: Number(it.gst ?? 0),
                  stock: 0,
                  min: 0,
                  sku: String(it.sku ?? ''),
                  image: DEFAULT_PRODUCT_IMAGE,
                  supplier: '',
                  hsn: '',
                },
          };
        },
      ),
    };
  });
  return { sales, repairedSaleItems };
}

export async function loadStoreForStaffPublic(
  ownerId = '',
): Promise<(Partial<State> & { ownerId: string }) | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const res = await supabaseRequest<Record<string, any>>(
      '/rest/v1/rpc/load_store_for_staff',
      {
        method: 'POST',
        body: JSON.stringify({ p_owner_id: ownerId || '' }),
      },
    );
    if (!res?.ok || !res.owner_id) return null;
    const products: Product[] = Array.isArray(res.products)
      ? res.products.map(supabaseMappers.productFromRow)
      : [];
    const { sales } = mapCloudSalesRows(
      Array.isArray(res.sales) ? res.sales : [],
      products,
    );
    const sRow = res.settings as Record<string, any> | undefined;
    return {
      ownerId: String(res.owner_id),
      products,
      categories: dedupeCategories(products.map((p) => p.category)),
      customers: Array.isArray(res.customers)
        ? res.customers.map(supabaseMappers.customerFromRow)
        : [],
      staff: Array.isArray(res.staff)
        ? res.staff.map(supabaseMappers.staffFromRow)
        : [],
      attendance: Array.isArray(res.attendance)
        ? res.attendance.map(supabaseMappers.attendanceFromRow)
        : [],
      sales,
      returns: Array.isArray(res.returns) ? res.returns : [],
      sequence: Number(res.sequence ?? sRow?.next_sequence ?? 1001),
      ...(sRow ? { settings: supabaseMappers.settingsFromRow(sRow) } : {}),
    };
  } catch {
    return null;
  }
}

export async function recordStaffSalePublic(
  ownerId: string,
  sale: Sale,
  customer?: { id?: string; name: string; phone?: string; email?: string; address?: string },
): Promise<{ ok: boolean; ownerId?: string; saleId?: string; nextSequence?: number }> {
  if (!isSupabaseConfigured() || !sale?.staffId) {
    return { ok: false };
  }
  try {
    const res = await supabaseRequest<{
      ok?: boolean;
      owner_id?: string;
      sale_id?: string;
      next_sequence?: number;
    }>('/rest/v1/rpc/record_staff_sale_from_device', {
      method: 'POST',
      body: JSON.stringify({
        p_owner_id: ownerId || '',
        p_sale: sale,
        p_customer: customer ?? null,
      }),
    });
    return {
      ok: Boolean(res?.ok),
      ownerId: res?.owner_id,
      saleId: res?.sale_id,
      nextSequence: res?.next_sequence,
    };
  } catch {
    return { ok: false };
  }
}

export async function recordStaffReturnPublic(
  ownerId: string,
  staffId: string,
  invoiceId: string,
  returned: Record<string, number>,
  returns: any[],
  stockDeltas: Array<{ productId: string; delta: number }>,
  movements: any[],
): Promise<boolean> {
  if (!isSupabaseConfigured() || !staffId || !invoiceId) return false;
  try {
    const res = await supabaseRequest<{ ok?: boolean }>(
      '/rest/v1/rpc/record_staff_return_from_device',
      {
        method: 'POST',
        body: JSON.stringify({
          p_owner_id: ownerId || '',
          p_staff_id: staffId,
          p_invoice_id: invoiceId,
          p_returned: returned,
          p_returns: returns,
          p_stock_deltas: stockDeltas,
          p_movements: movements,
        }),
      },
    );
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

