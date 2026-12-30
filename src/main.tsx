import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  Boxes,
  QrCode,
  Receipt,
  Users,
  Truck,
  ClipboardList,
  RotateCcw,
  Wallet,
  ChartNoAxesCombined,
  Settings,
  Search,
  Bell,
  ChevronRight,
  Plus,
  ArrowUpRight,
  MoreHorizontal,
  ScanLine,
  Minus,
  Trash2,
  Printer,
  Download,
  MessageCircle,
  Check,
  Sun,
  LogOut,
  PanelLeftClose,
  Grid2X2,
  Pause,
  Play,
  CheckCircle2,
  Flashlight,
  RefreshCw,
  User,
  ScanFace,
  Clock,
  Phone,
  ShieldCheck,
  AlertTriangle,
  KeyRound,
  Copy,
  Pencil,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import QRCode from 'qrcode';
import {
  purchaseLabelQuantities,
  labelCopyCount,
  expandLabelCopies,
  defaultLabelQuantities,
  updateLabelQuantity,
  applyQuantityToAllLabels,
} from './lib/purchase-labels';
import {
  applyProductGroupUpdate,
  cleanCatalogLabel,
  dedupeCategories,
  findDuplicateProductName,
  findDuplicateProductVariant,
  findDuplicateVariantGroups,
  mergeDuplicateProductVariants,
  normalizeCatalogLabel,
} from './lib/catalog-validation';
import {
  load,
  seed,
  money,
  totals,
  lineAmounts,
  saleAmounts,
  effectiveSaleLines,
  maxLineUnitDiscount,
  validateStaffDiscount,
  groupProductsByName,
  download,
  csv,
  createAttendanceSession,
  closeExpiredAttendance,
  activeAttendanceForStaff,
  enrollStaffFaceId,
  verifyStaffFaceId,
  formatRemaining,
  sizeRank,
  summarizeSalesCollection,
  revertStaffCollectionsForSales,
  findPriorUncollectedStaffDays,
  toLocalCalendarDateKey,
  type Product,
  type ProductGroup,
  type Line,
  type Sale,
  type StaffCollection,
  type UncollectedStaffDay,
  type State,
  type Role,
  type OwnerAccount,
  type StaffMember,
} from './data';
import { Button, Modal } from './ui';
import {
  LoginScreen,
  FaceIdReCheckInGate,
  FaceIdCameraModal,
  MorningDailyCodeModal,
  OwnerSecretCodeModal,
  OwnerRegisterStaffModal,
  StaffMobileHome,
  StaffAttendanceView,
  ThreePriceReportTables,
  ProductGroupTables,
  ProductVerifiedView,
  PurchaseEntriesView,
  CustomersTableView,
  customerMatchesSale,
  ProfileSection,
  STAFF_HIDDEN_PAGES,
} from './sections';
import {
  isSupabaseConfigured,
  loadStoreFromSupabase,
  loadStoreForStaffPublic,
  syncSnapshotToSupabase,
  testSupabaseConnection,
  fetchStoreStaffPublic,
  pushStaffEnrollmentPublic,
  pushStaffAttendancePublic,
  recordStaffSalePublic,
  recordStaffReturnPublic,
  refreshOwnerSessionWithSupabase,
  saveStoreAccessCodesPublic,
  getStoreAccessCodesPublic,
  verifyDailyStaffCodeRemote,
  deleteProductFromSupabase,
  deleteStaffFromSupabase,
  saveSaleToSupabase,
  saleItemUuid,
} from './lib/supabase';
import {
  clearCloudDirtyOwner,
  enqueuePendingStaffOp,
  generateRandomDailyCode,
  getEffectiveDailyCode,
  loadCloudDirtyOwner,
  loadOwnerVault,
  loadPendingStaffOps,
  loadStaffDailyUnlock,
  localDateKey,
  markCloudDirtyOwner,
  matchesSecretCode,
  needsMorningDailyCode,
  removePendingStaffOps,
  saveOwnerVault,
  saveStaffDailyUnlock,
} from './lib/access-codes';
import { getFaceTemplatePhoto, isCameraFaceCredential } from './lib/face-auth';
import {
  buildWhatsAppReceiptText,
  buildWhatsAppSendUrl,
  resolveSalePhone,
} from './lib/whatsapp-receipt';
import {
  buildInvoicePrintCss,
  buildLabelPrintCss,
  parseLabelDimensions,
  printElement,
  type LabelPrintLayout,
} from './lib/print';
import { BOLD_QR_OPTIONS, preloadFastQrScanner, startFastQrScanner } from './lib/fast-qr-scanner';
import './style.css';
import {
  CloudSession,
  cloudErrorMessage,
  isAuthExpiredError,
  mergePendingLocalRecords,
  nextAvailableSequence,
  reconcilePublicStaffDirectory,
  reconcileRemoteStore,
} from './lib/cloud-session';

const RecordForm = lazy(() =>
  import('./forms').then((m) => ({ default: m.RecordForm })),
);

const nav = [
  ['Dashboard', LayoutDashboard],
  ['New Billing', ShoppingBag],
  ['Products', Package],
  ['Purchase Entries', ClipboardList],
  ['Sales History', Receipt],
  ['Inventory', Boxes],
  ['Product Verified', ShieldCheck],
  ['QR Labels', QrCode],
  ['Customers', Users],
  ['Suppliers', Truck],
  ['Returns & Exchanges', RotateCcw],
  ['Expenses', Wallet],
  ['Reports', ChartNoAxesCombined],
  ['Staff & Attendance', ScanFace],
  ['Settings', Settings],
] as const;

function App() {
  const [db, setDb] = useState<State>(load);
  const [page, setPage] = useState('Dashboard');
  const [collapsed, setCollapsed] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All products');
  const [toast, setToast] = useState('');
  const [modal, setModal] = useState('');
  const [edit, setEdit] = useState<any>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    detail?: string;
    tone?: 'danger' | 'warn' | 'edit';
    confirmLabel?: string;
    onConfirm?: () => void;
  } | null>(null);

  function confirmBeforeEdit(
    title: string,
    message: string,
    detail: string | undefined,
    onProceed: () => void,
  ) {
    setConfirmDialog({
      title,
      message,
      detail,
      tone: 'edit',
      confirmLabel: 'Yes, Edit',
      onConfirm: onProceed,
    });
  }
  const [facePrompt, setFacePrompt] = useState<{
    mode: 'enroll' | 'verify';
    staff: StaffMember;
    resolve: (res: { credentialId: string; mode: 'demo' }) => void;
    reject: (err: Error) => void;
  } | null>(null);

  function promptCameraFaceId(
    mode: 'enroll' | 'verify',
    staff: StaffMember,
  ): Promise<{ credentialId: string; mode: 'demo' }> {
    return new Promise((resolve, reject) => {
      setFacePrompt({ mode, staff, resolve, reject });
    });
  }

  const [dailyCodePrompt, setDailyCodePrompt] = useState<{
    staff: StaffMember;
    resolve: () => void;
    reject: (err: Error) => void;
  } | null>(null);
  const [ownerSecretPrompt, setOwnerSecretPrompt] = useState(false);
  const [ownerRegisterStaffOpen, setOwnerRegisterStaffOpen] = useState(false);

  function promptMorningDailyCode(staff: StaffMember): Promise<void> {
    return new Promise((resolve, reject) => {
      setDailyCodePrompt({ staff, resolve, reject });
    });
  }

  const extraAuthModalsEl = (
    <>
      {dailyCodePrompt && (
        <MorningDailyCodeModal
          staffName={dailyCodePrompt.staff.name}
          onVerify={async (entered) => {
            const today = localDateKey();
            const fallbackCode = getEffectiveDailyCode(
              db.settings,
              activeOwnerId,
              today,
            );
            const remote = await verifyDailyStaffCodeRemote(
              activeOwnerId,
              entered,
              today,
            );
            const isValid = remote.hasCustom
              ? remote.ok
              : matchesSecretCode(entered, fallbackCode);
            if (!isValid) {
              return "Incorrect today's code. Ask Store Owner for the daily code shown in the Owner app.";
            }
            saveStaffDailyUnlock({
              staffId: dailyCodePrompt.staff.id,
              date: today,
              code: entered.trim(),
            });
            const p = dailyCodePrompt;
            setDailyCodePrompt(null);
            p.resolve();
            return null;
          }}
          onCancel={() => {
            const p = dailyCodePrompt;
            setDailyCodePrompt(null);
            p.reject(new Error('Morning code entry was cancelled'));
          }}
        />
      )}
      {ownerSecretPrompt && (
        <OwnerSecretCodeModal
          onVerify={async (entered) => {
            const vault = loadOwnerVault();
            const known =
              (db.settings.ownerSecretCode || '').trim() ||
              (vault?.secretCode || '').trim();
            if (!known) {
              setOwnerSecretPrompt(false);
              setOwnerSessionUnlocked(true);
              setRole('Owner');
              setPage('Settings');
              notify('Set your Permanent Owner Secret Code in Settings.');
              return null;
            }
            if (!matchesSecretCode(entered, known)) {
              return 'Incorrect Owner permanent secret code.';
            }
            setOwnerSecretPrompt(false);
            setOwnerSessionUnlocked(true);
            setRole('Owner');
            setPage('Dashboard');
            notify('Switched to Owner section');
            return null;
          }}
          onCancel={() => setOwnerSecretPrompt(false)}
        />
      )}
      {ownerRegisterStaffOpen && (
        <OwnerRegisterStaffModal
          staffCount={db.staff.length}
          existingStaff={db.staff}
          onSubmit={async (payload) => {
            setOwnerRegisterStaffOpen(false);
            await handleStaffFaceSignUp(payload, true);
          }}
          onCancel={() => setOwnerRegisterStaffOpen(false)}
        />
      )}
    </>
  );

  const faceModalEl = facePrompt ? (
    <FaceIdCameraModal
      mode={facePrompt.mode}
      staff={facePrompt.staff}
      allStaff={db.staff}
      onSuccess={(res) => {
        const p = facePrompt;
        setFacePrompt(null);
        p.resolve(res);
      }}
      onCancel={() => {
        const p = facePrompt;
        setFacePrompt(null);
        p.reject(
          new Error(
            p.mode === 'enroll'
              ? 'Camera Face ID enrollment was cancelled'
              : 'Camera Face ID verification was cancelled',
          ),
        );
      }}
    />
  ) : null;
  const [cart, setCart] = useState<Line[]>([]);
  const [customer, setCustomer] = useState('Walk-in customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discount, setDiscount] = useState(0);
  const [discountType, setDiscountType] = useState('₹');
  const [payment, setPayment] = useState('UPI');
  const [received, setReceived] = useState('');
  const [split, setSplit] = useState('');
  const [invoice, setInvoice] = useState<Sale | null>(null);
  const [returnReceipt, setReturnReceipt] = useState<any[] | null>(null);
  const returnPrintRef = useRef<HTMLDivElement>(null);
  const [waPhoneOverride, setWaPhoneOverride] = useState<string | null>(null);

  useEffect(() => {
    setWaPhoneOverride(null);
  }, [invoice?.id, modal]);
  const [mobileCart, setMobileCart] = useState(false);
  const [selectedGroupKey, setSelectedGroupKey] = useState('');
  const [billingSizeGroup, setBillingSizeGroup] = useState<ProductGroup | null>(
    null,
  );
  const [sizePickerQty, setSizePickerQty] = useState<Record<string, number>>({});
  const [period, setPeriod] = useState('This Week');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [expPeriod, setExpPeriod] = useState('All');
  const [expStartDate, setExpStartDate] = useState('');
  const [expEndDate, setExpEndDate] = useState('');
  const [expSearch, setExpSearch] = useState('');
  const [payFilter, setPayFilter] = useState('All payments');
  const [showReturnedSales, setShowReturnedSales] = useState(false);
  const [collectMode, setCollectMode] = useState<'All' | 'Cash' | 'UPI'>('All');
  const [collectNote, setCollectNote] = useState('');
  const [collectDayTarget, setCollectDayTarget] = useState<UncollectedStaffDay | null>(null);
  const priorCollectPromptedRef = useRef(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [qrQuantities, setQrQuantities] = useState<Record<string, number>>({});
  const [purchaseLabelBatch, setPurchaseLabelBatch] = useState<Record<string, number> | null>(null);
  const [labelQrLoading, setLabelQrLoading] = useState(false);
  const [labelSize, setLabelSize] = useState('50 × 25 mm');
  const [labelLayout, setLabelLayout] = useState<LabelPrintLayout>('thermal-horizontal');
  const [labelPrice, setLabelPrice] = useState(true);
  const [role, setRole] = useState<Role>(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem('urban-pos-auth-v1') || '{}');
      return s.role === 'Staff' ? 'Staff' : 'Owner';
    } catch {
      return 'Owner';
    }
  });
  const [activeOwnerId, setActiveOwnerId] = useState<string>(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem('urban-pos-auth-v1') || '{}');
      return s.ownerId || load().owners[0]?.id || '';
    } catch {
      return load().owners[0]?.id ?? '';
    }
  });
  const [activeStaffId, setActiveStaffId] = useState<string>(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem('urban-pos-auth-v1') || '{}');
      return s.staffId || load().staff[0]?.id || '';
    } catch {
      return load().staff[0]?.id ?? '';
    }
  });
  const [logged, setLogged] = useState<boolean>(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem('urban-pos-auth-v1') || '{}');
      return Boolean(s.logged);
    } catch {
      return false;
    }
  });
  const [sbToken, setSbToken] = useState<string>(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem('urban-pos-auth-v1') || '{}');
      return s.sbToken || '';
    } catch {
      return '';
    }
  });
  const [ownerSessionUnlocked, setOwnerSessionUnlocked] = useState<boolean>(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem('urban-pos-auth-v1') || '{}');
      return Boolean(s.ownerUnlocked ?? (s.logged && s.role === 'Owner'));
    } catch {
      return false;
    }
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [qrs, setQrs] = useState<Record<string, string>>({});
  const [scanError, setScanError] = useState('');
  const [stockFilter, setStockFilter] = useState('All stock');
  const [sizeFilter, setSizeFilter] = useState('All sizes');
  const [colorFilter, setColorFilter] = useState('All colours');
  const [supplierFilter, setSupplierFilter] = useState('All suppliers');
  const [sort, setSort] = useState('Name');

  const scannerBuffer = useRef({ text: '', time: 0 });
  const video = useRef<HTMLVideoElement>(null);
  const scanControl = useRef<any>(null);
  const cameraIndex = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const labelsPrintRef = useRef<HTMLDivElement>(null);
  const invoicePrintRef = useRef<HTMLDivElement>(null);
  const checkoutLock = useRef(false);
  const cloudSession = useRef(new CloudSession());
  const lastCloudSnapshot = useRef('');
  const lastSyncedProductsRef = useRef<Map<string, string>>(new Map());
  const skipNextPullRef = useRef<'adopt' | 'pulling' | null>(null);
  const refreshInFlightRef = useRef<Promise<string> | null>(null);
  const lastTokenRefreshAtRef = useRef(Date.now());
  const latestDbRef = useRef(db);
  latestDbRef.current = db;
  const [cloudStatus, setCloudStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [cloudError, setCloudError] = useState('');
  const [pendingStaffCount, setPendingStaffCount] = useState<number>(() => loadPendingStaffOps().length);
  const staffSyncInFlightRef = useRef<Promise<boolean> | null>(null);

  const notify = (s: string) => setToast(s);
  const mutate = (fn: (s: State) => State) => {
    if (
      logged &&
      role !== 'Staff' &&
      activeOwnerId &&
      !cloudSession.current.canPush(activeOwnerId, sbToken)
    ) {
      markCloudDirtyOwner(activeOwnerId);
    }
    setDb((s) => fn(s));
  };

  async function refreshCloudToken(
    skipMode: 'adopt' | 'pulling' = 'adopt',
  ): Promise<string> {
    if (refreshInFlightRef.current) return refreshInFlightRef.current;
    const job = (async () => {
      if (!isSupabaseConfigured() || !activeOwnerId) return '';
      const vault = loadOwnerVault();
      if (!vault?.refreshToken) return '';
      if (vault.ownerId && vault.ownerId !== activeOwnerId) return '';
      const refreshed = await refreshOwnerSessionWithSupabase(vault.refreshToken);
      if (!refreshed?.accessToken) return '';
      const targetOwnerId = refreshed.ownerId || activeOwnerId;
      lastTokenRefreshAtRef.current = Date.now();
      saveOwnerVault({
        ...vault,
        ownerId: targetOwnerId,
        refreshToken: refreshed.refreshToken,
      });
      skipNextPullRef.current = skipMode;
      if (skipMode === 'adopt') {
        cloudSession.current.adopt(targetOwnerId, refreshed.accessToken);
      }
      setSbToken(refreshed.accessToken);
      return refreshed.accessToken;
    })();
    refreshInFlightRef.current = job;
    try {
      return await job;
    } finally {
      if (refreshInFlightRef.current === job) refreshInFlightRef.current = null;
    }
  }

  async function retryCloudSync() {
    if (!isSupabaseConfigured() || !activeOwnerId) return false;
    try {
      let activeToken = sbToken;
      const fresh = await refreshCloudToken('pulling');
      if (fresh) activeToken = fresh;
      if (!activeToken) return false;
      const hasData = await pullFromSupabase(activeOwnerId, activeToken, false);
      if (loadCloudDirtyOwner() === activeOwnerId) {
        const latest = latestDbRef.current;
        await syncSnapshotToSupabase(activeOwnerId, latest, activeToken);
        lastCloudSnapshot.current = JSON.stringify(latest);
        clearCloudDirtyOwner();
      }
      notify('Cloud connection restored and synced');
      return hasData;
    } catch {
      return false;
    }
  }

  function snapshotProductsMap(products: Product[]): Map<string, string> {
    return new Map(products.map((p) => [p.id, JSON.stringify(p)]));
  }

  function getChangedProductIds(products: Product[]): Set<string> | undefined {
    const prev = lastSyncedProductsRef.current;
    if (!prev.size && !lastCloudSnapshot.current) return undefined;
    const changed = new Set<string>();
    for (const p of products) {
      if (prev.get(p.id) !== JSON.stringify(p)) changed.add(p.id);
    }
    return changed;
  }

  async function pullFromSupabase(
    ownerId: string,
    token: string,
    allowAuthRefresh = true,
    silent = false,
  ): Promise<boolean> {
    const request = cloudSession.current.begin(ownerId, token);
    if (!silent) {
      setCloudStatus('loading');
      setCloudError('');
    }
    try {
    const { loadWarnings, repairedSaleItems, ...remote } = await loadStoreFromSupabase(ownerId, token);
    if (!cloudSession.current.isCurrent(request)) return false;
    if (allowAuthRefresh && loadWarnings?.some(isAuthExpiredError)) {
      const freshToken = await refreshCloudToken('pulling');
      if (freshToken && cloudSession.current.isCurrent(request)) {
        return pullFromSupabase(ownerId, freshToken, false, silent);
      }
    }
    const nowMsPull = Date.now();
    const saleFp = (s: Sale) => `${String(s.date).slice(0, 19)}|${Number(s.total)}|${s.customer}`;
    const remoteSalesArr = Array.isArray(remote.sales) ? remote.sales : [];
    const remoteFps = new Set(remoteSalesArr.map(saleFp));
    const localRecentStaffSales =
      remoteSalesArr.length > 0
        ? latestDbRef.current.sales.filter((s) => {
            if (!s.staffId) return false;
            const ageMs = nowMsPull - new Date(s.date).getTime();
            return Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= 3 * 24 * 60 * 60 * 1000 && !remoteFps.has(saleFp(s));
          })
        : [];
    const hasPendingLocalChanges =
      loadCloudDirtyOwner() === ownerId ||
      loadPendingStaffOps().some((op) => !op.ownerId || op.ownerId === ownerId) ||
      localRecentStaffSales.length > 0;
    const hasRemoteData = Boolean(
      remote.products?.length ||
        remote.staff?.length ||
        remote.sales?.length ||
        remote.customers?.length ||
        remote.suppliers?.length ||
        remote.expenses?.length ||
        remote.purchases?.length ||
        remote.returns?.length,
    );
    {
      setDb((prev) => {
        const reconciled = reconcileRemoteStore(
          prev,
          remote,
          loadWarnings,
          dedupeCategories,
        );
        const baseNext = hasPendingLocalChanges
          ? mergePendingLocalRecords(prev, reconciled)
          : reconciled;
        let next = baseNext;
        if (localRecentStaffSales.length) {
          const usedIds = new Set(baseNext.sales.map((s) => s.id));
          let seqCursor = nextAvailableSequence(
            baseNext.settings.prefix,
            baseNext.sequence,
            baseNext.sales,
          );
          const extraSales: Sale[] = [];
          for (const ls of localRecentStaffSales) {
            if (!usedIds.has(ls.id)) {
              usedIds.add(ls.id);
              extraSales.push(ls);
            } else if (!baseNext.sales.some((bs) => saleFp(bs) === saleFp(ls))) {
              const newId = `${baseNext.settings.prefix}-${seqCursor}`;
              usedIds.add(newId);
              seqCursor += 1;
              extraSales.push({ ...ls, id: newId });
            }
          }
          if (extraSales.length) {
            next = {
              ...baseNext,
              sequence: nextAvailableSequence(baseNext.settings.prefix, seqCursor, [...extraSales, ...baseNext.sales]),
              sales: [...extraSales, ...baseNext.sales],
            };
          }
        }
        lastSyncedProductsRef.current = snapshotProductsMap(next.products);
        lastCloudSnapshot.current =
          repairedSaleItems || hasPendingLocalChanges ? '' : JSON.stringify(next);
        return next;
      });
    }
    const cloudCodes = await getStoreAccessCodesPublic(ownerId, token);
    if (cloudCodes && cloudSession.current.isCurrent(request)) {
      setDb((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...(cloudCodes.ownerSecretCode
            ? { ownerSecretCode: cloudCodes.ownerSecretCode }
            : {}),
          dailyStaffCode: cloudCodes.dailyStaffCode || '',
          dailyStaffCodeDate: cloudCodes.dailyStaffCodeDate || '',
        },
      }));
      const vault = loadOwnerVault();
      if (cloudCodes.ownerSecretCode && vault && vault.ownerId === ownerId) {
        saveOwnerVault({ ...vault, secretCode: cloudCodes.ownerSecretCode });
      }
    }
    // Display available tables, but never upload a partial or failed cloud snapshot.
    if (loadWarnings?.length) throw new Error(loadWarnings.join('\n'));
    // Even an intentionally empty cloud is a completed read, never an error fallback.
    cloudSession.current.finish(request);
    setCloudStatus('ready');
    return hasRemoteData;
    } catch (error) {
      if (allowAuthRefresh && isAuthExpiredError(error)) {
        const freshToken = await refreshCloudToken('pulling');
        if (freshToken && cloudSession.current.isCurrent(request)) {
          return pullFromSupabase(ownerId, freshToken, false, silent);
        }
      }
      cloudSession.current.fail(request);
      if (cloudSession.current.isCurrent(request) && !silent) {
        setCloudStatus('error');
        setCloudError(cloudErrorMessage(error));
      }
      throw error;
    }
  }

  const isStaff = role === 'Staff';
  const currentOwner =
    db.owners.find((o) => o.id === activeOwnerId) ?? db.owners[0] ?? null;
  const currentStaff =
    db.staff.find((s) => s.id === activeStaffId) ?? db.staff[0] ?? null;
  const activeShift =
    isStaff && currentStaff
      ? activeAttendanceForStaff(db.attendance, currentStaff.id, nowMs)
      : null;
  const lastStaffSession =
    isStaff && currentStaff
      ? (db.attendance.find((a) => a.staffId === currentStaff.id) ?? null)
      : null;

  useEffect(() => {
    try {
      sessionStorage.setItem(
        'urban-pos-auth-v1',
        JSON.stringify({
          logged,
          role,
          ownerId: activeOwnerId,
          staffId: activeStaffId,
          sbToken: logged ? sbToken : '',
          ownerUnlocked: logged ? ownerSessionUnlocked : false,
        }),
      );
    } catch {}
  }, [logged, role, activeOwnerId, activeStaffId, sbToken, ownerSessionUnlocked]);

  // Background sync to Supabase when authenticated
  useEffect(() => {
    if (!logged || cloudStatus !== 'ready' || !cloudSession.current.canPush(activeOwnerId, sbToken) || !isSupabaseConfigured()) return;
    const snapshot = JSON.stringify(db);
    if (snapshot === lastCloudSnapshot.current) return;
    const timer = setTimeout(() => {
      if (!cloudSession.current.canPush(activeOwnerId, sbToken)) return;
      const generation = cloudSession.current.generation;
      const changedProductIds = getChangedProductIds(db.products);
      syncSnapshotToSupabase(activeOwnerId, db, sbToken, { changedProductIds }).then(() => {
        if (cloudSession.current.isCurrent(generation)) {
          lastSyncedProductsRef.current = snapshotProductsMap(db.products);
          lastCloudSnapshot.current = snapshot;
          clearCloudDirtyOwner();
          const flushedIds = new Set(
            loadPendingStaffOps()
              .filter((op) => !op.ownerId || op.ownerId === activeOwnerId)
              .map((op) => op.id),
          );
          if (flushedIds.size) {
            removePendingStaffOps(flushedIds);
            setPendingStaffCount(loadPendingStaffOps().length);
          }
        }
      }).catch(async (error) => {
        if (isAuthExpiredError(error)) {
          const freshToken = await refreshCloudToken('adopt');
          if (freshToken) {
            try {
              const latest = latestDbRef.current;
              const retryChangedIds = getChangedProductIds(latest.products);
              await syncSnapshotToSupabase(activeOwnerId, latest, freshToken, { changedProductIds: retryChangedIds });
              lastSyncedProductsRef.current = snapshotProductsMap(latest.products);
              lastCloudSnapshot.current = JSON.stringify(latest);
              clearCloudDirtyOwner();
              const flushedIds = new Set(
                loadPendingStaffOps()
                  .filter((op) => !op.ownerId || op.ownerId === activeOwnerId)
                  .map((op) => op.id),
              );
              if (flushedIds.size) {
                removePendingStaffOps(flushedIds);
                setPendingStaffCount(loadPendingStaffOps().length);
              }
              return;
            } catch (retryError) {
              error = retryError;
            }
          }
        }
        if (activeOwnerId && !isStaff) markCloudDirtyOwner(activeOwnerId);
        cloudSession.current.fail(generation);
        if (cloudSession.current.isCurrent(generation)) {
          setCloudStatus('error');
          setCloudError(cloudErrorMessage(error));
        }
      });
    }, 900);
    return () => clearTimeout(timer);
  }, [db, logged, sbToken, activeOwnerId, cloudStatus]);

  // Keep Owner Supabase JWT fresh proactively AND silently pull fresh stock/Staff bills
  // every 45s or on focus/online whenever Owner has no unsaved local edits waiting.
  useEffect(() => {
    if (!logged || isStaff || !sbToken || !activeOwnerId || !isSupabaseConfigured()) return;
    const refreshQuietly = () => {
      void refreshCloudToken('adopt');
    };
    const silentPullIfClean = () => {
      if (
        cloudStatus === 'ready' &&
        !modal &&
        JSON.stringify(latestDbRef.current) === lastCloudSnapshot.current
      ) {
        void pullFromSupabase(activeOwnerId, sbToken, true, true).catch(() => {});
      }
    };
    const tokenInterval = window.setInterval(refreshQuietly, 40 * 60 * 1000);
    const pullInterval = window.setInterval(silentPullIfClean, 45 * 1000);
    const onFocusOrOnline = () => {
      if (document.visibilityState !== 'visible') return;
      if (cloudStatus === 'error') {
        void retryCloudSync();
      } else {
        if (Date.now() - lastTokenRefreshAtRef.current > 20 * 60 * 1000) {
          refreshQuietly();
        }
        silentPullIfClean();
      }
    };
    const onOnline = () => {
      if (cloudStatus === 'error') {
        void retryCloudSync();
      } else {
        refreshQuietly();
        silentPullIfClean();
      }
    };
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(tokenInterval);
      window.clearInterval(pullInterval);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onOnline);
    };
  }, [logged, isStaff, sbToken, activeOwnerId, cloudStatus, modal]);

  // Auto-restore Owner cloud token from vault if logged into Owner workspace without an active JWT
  useEffect(() => {
    if (!logged || isStaff || sbToken || !activeOwnerId || !isSupabaseConfigured()) return;
    const vault = loadOwnerVault();
    if (vault?.refreshToken && (!vault.ownerId || vault.ownerId === activeOwnerId)) {
      void refreshCloudToken('pulling');
    }
  }, [logged, isStaff, sbToken, activeOwnerId]);

  async function syncStaffCloud(): Promise<boolean> {
    if (!isSupabaseConfigured() || sbToken) return false;
    if (staffSyncInFlightRef.current) return staffSyncInFlightRef.current;
    const job = (async () => {
      const pending = loadPendingStaffOps();
      const succeeded = new Set<string>();
      for (const op of pending) {
        const targetOwner = op.ownerId || activeOwnerId;
        if (op.kind === 'sale') {
          const res = await recordStaffSalePublic(targetOwner, op.sale, op.customer);
          if (res.ok) {
            succeeded.add(op.id);
            if (res.saleId && res.saleId !== op.sale.id) {
              const assignedId = res.saleId;
              setDb((prev) => ({
                ...prev,
                sequence: res.nextSequence ? Math.max(prev.sequence, res.nextSequence) : prev.sequence,
                sales: prev.sales.map((s) => (s.id === op.sale.id ? { ...s, id: assignedId } : s)),
              }));
              setInvoice((inv) =>
                inv && inv.id === op.sale.id ? { ...inv, id: assignedId } : inv,
              );
            }
          }
        } else if (op.kind === 'return') {
          const ok = await recordStaffReturnPublic(
            targetOwner,
            op.staffId,
            op.invoiceId,
            op.returned,
            op.returns,
            op.stockDeltas,
            op.movements,
          );
          if (ok) succeeded.add(op.id);
        }
      }
      if (succeeded.size) {
        removePendingStaffOps(succeeded);
      }
      setPendingStaffCount(loadPendingStaffOps().length);

      let remote = await loadStoreForStaffPublic(activeOwnerId);
      if (!remote) return false;
      if (remote.ownerId && remote.ownerId !== activeOwnerId) {
        setActiveOwnerId(remote.ownerId);
      }
      const targetOwner = remote.ownerId || activeOwnerId;
      const saleFp = (s: Sale) => `${String(s.date).slice(0, 19)}|${Number(s.total)}|${s.customer}`;
      const remoteSalesArr = Array.isArray(remote.sales) ? remote.sales : [];
      const remoteFps = new Set(remoteSalesArr.map(saleFp));
      const legacyRecentStaffSales =
        remoteSalesArr.length > 0
          ? latestDbRef.current.sales.filter((s) => {
              if (!s.staffId) return false;
              const ageMs = Date.now() - new Date(s.date).getTime();
              return Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= 3 * 24 * 60 * 60 * 1000 && !remoteFps.has(saleFp(s));
            })
          : [];
      if (legacyRecentStaffSales.length) {
        let recovered = 0;
        for (const ls of legacyRecentStaffSales) {
          const matchedCust = latestDbRef.current.customers.find(
            (c) => c.name === ls.customer || (ls.customerPhone && c.phone === ls.customerPhone),
          );
          const res = await recordStaffSalePublic(targetOwner, ls, matchedCust);
          if (res.ok) recovered += 1;
        }
        if (recovered > 0) {
          notify(`Recovered & synced ${recovered} local staff ${recovered === 1 ? 'sale' : 'sales'} to cloud`);
          const refreshed = await loadStoreForStaffPublic(targetOwner);
          if (refreshed) remote = refreshed;
        }
      }
      setDb((prev) => {
        const prevCostById = new Map(prev.products.map((p) => [p.id, p.cost]));
        const next = reconcileRemoteStore(prev, remote, [], dedupeCategories);
        const withPreservedCost = {
          ...next,
          products: next.products.map((p) => ({
            ...p,
            cost: p.cost > 0 ? p.cost : (prevCostById.get(p.id) ?? 0),
          })),
        };
        return loadPendingStaffOps().length
          ? mergePendingLocalRecords(prev, withPreservedCost)
          : withPreservedCost;
      });
      return true;
    })();
    staffSyncInFlightRef.current = job;
    try {
      return await job;
    } finally {
      if (staffSyncInFlightRef.current === job) staffSyncInFlightRef.current = null;
    }
  }

  // Load authoritative staff directory + Face IDs when no Owner token is active (Staff mobile device)
  useEffect(() => {
    if (!isSupabaseConfigured() || sbToken) return;
    let active = true;
    fetchStoreStaffPublic(activeOwnerId).then((res) => {
      if (!active || !res) return;
      if (res.ownerId && res.ownerId !== activeOwnerId) {
        setActiveOwnerId(res.ownerId);
      }
      setDb((prev) => reconcilePublicStaffDirectory(prev, res));
    });
    if (logged && isStaff) {
      void syncStaffCloud();
    }
    return () => {
      active = false;
    };
  }, [sbToken, logged, isStaff]);

  // Keep Staff phone synced periodically & on focus/online when operating without an Owner JWT
  useEffect(() => {
    if (!logged || !isStaff || sbToken || !isSupabaseConfigured()) return;
    const syncNow = () => {
      void syncStaffCloud();
    };
    const interval = window.setInterval(syncNow, 35 * 1000);
    const onFocus = () => {
      if (document.visibilityState === 'visible') syncNow();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', syncNow);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', syncNow);
    };
  }, [logged, isStaff, sbToken, activeOwnerId]);

  // Load cloud data on every authenticated login, including a fresh Android installation.
  useEffect(() => {
    if (logged && sbToken && activeOwnerId && isSupabaseConfigured()) {
      if (skipNextPullRef.current) {
        const mode = skipNextPullRef.current;
        skipNextPullRef.current = null;
        if (mode === 'adopt') cloudSession.current.adopt(activeOwnerId, sbToken);
      } else {
        pullFromSupabase(activeOwnerId, sbToken).catch(() => {});
      }
    } else {
      skipNextPullRef.current = null;
      cloudSession.current.invalidate();
      setCloudStatus('idle');
    }
    return () => {
      if (!skipNextPullRef.current) cloudSession.current.invalidate();
    };
  }, [logged, sbToken, activeOwnerId]);

  // Persist store state and theme
  useEffect(() => {
    localStorage.setItem('urban-pos-v3', JSON.stringify(db));
    document.documentElement.style.setProperty('--accent', db.settings.accent);
    document.documentElement.dataset.theme =
      db.settings.theme === 'dark' ||
      (db.settings.theme === 'system' &&
        matchMedia('(prefers-color-scheme: dark)').matches)
        ? 'dark'
        : 'light';
  }, [db]);

  // Auto-close expired 5-hour Face ID attendance sessions
  useEffect(() => {
    const check = () => {
      const t = Date.now();
      setNowMs(t);
      setDb((prev) => {
        const nextAttendance = closeExpiredAttendance(prev.attendance, t);
        return nextAttendance === prev.attendance
          ? prev
          : { ...prev, attendance: nextAttendance };
      });
    };
    check();
    const timer = setInterval(check, 15000);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, []);

  // Keep Staff out of Owner-only pages, and fall back to Owner if no active staff exist
  useEffect(() => {
    if (isStaff && !currentStaff) {
      setRole('Owner');
      setPage('Dashboard');
      return;
    }
    if (isStaff && STAFF_HIDDEN_PAGES.has(page)) {
      setPage('Dashboard');
    }
  }, [isStaff, currentStaff, page]);

  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(''), 3500);
      return () => clearTimeout(t);
    }
  }, [toast]);

  useEffect(() => {
    setSearch('');
    setCategory('All products');
  }, [page]);

  const noGstCart = cart.map((l) => ({
    ...l,
    product: { ...l.product, gst: 0 },
  }));
  const raw = totals(noGstCart, 0, true);
  const billDiscount =
    discountType === '%'
      ? (raw.net * Math.min(discount, 100)) / 100
      : discount;
  const total = totals(noGstCart, billDiscount, true);
  const count = cart.reduce((s, l) => s + l.qty, 0);
  const cartForLimit = cart.map((l) => ({
    ...l,
    product: db.products.find((p) => p.id === l.product.id) ?? l.product,
  }));
  const discountCheck = validateStaffDiscount(cartForLimit, billDiscount);
  const staffDiscountBlocked = isStaff && !discountCheck.allowed;
  const hasAnyMaxDiscountCap = cartForLimit.some(
    (l) => l.product.maxDiscount !== undefined,
  );

  async function handleFaceIdCheckIn(
    staffMember: StaffMember,
    source: 'face-id' | 're-checkin',
  ) {
    let updatedMember = staffMember;
    const hasCameraFace = isCameraFaceCredential(staffMember.credentialId);
    if (!staffMember.faceEnrolled || (!hasCameraFace && staffMember.enrolledMode !== 'webauthn')) {
      const enrolled = await promptCameraFaceId('enroll', staffMember);
      updatedMember = {
        ...staffMember,
        faceEnrolled: true,
        credentialId: enrolled.credentialId,
        enrolledMode: enrolled.mode,
      };
    } else if (hasCameraFace) {
      const verified = await promptCameraFaceId('verify', staffMember);
      if (
        verified.credentialId &&
        verified.credentialId !== staffMember.credentialId
      ) {
        updatedMember = {
          ...staffMember,
          credentialId: verified.credentialId,
        };
      }
    } else {
      await verifyStaffFaceId(staffMember);
    }

    // Morning daily code check: right after Face ID verification, Staff must enter today's Owner code
    const today = localDateKey();
    const activeDailyCode = getEffectiveDailyCode(
      db.settings,
      activeOwnerId,
      today,
    );
    if (
      needsMorningDailyCode(
        loadStaffDailyUnlock(),
        updatedMember.id,
        activeDailyCode,
        today,
      )
    ) {
      await promptMorningDailyCode(updatedMember);
    }

    const now = Date.now();
    const newShift = createAttendanceSession(updatedMember, source, now);
    mutate((s) => {
      const closed = closeExpiredAttendance(s.attendance, now).map((a) =>
        a.staffId === updatedMember.id && !a.checkOut
          ? { ...a, checkOut: new Date(now).toISOString() }
          : a,
      );
      return {
        ...s,
        staff: s.staff.map((st) =>
          st.id === updatedMember.id ? updatedMember : st,
        ),
        attendance: [newShift, ...closed],
      };
    });
    setActiveStaffId(updatedMember.id);
    setOwnerSessionUnlocked(false);
    setRole('Staff');
    setLogged(true);
    setNowMs(now);
    let syncedCloud = false;
    if (isSupabaseConfigured() && !sbToken) {
      const rpcRes = await pushStaffEnrollmentPublic(
        activeOwnerId,
        updatedMember,
        newShift,
      );
      if (rpcRes?.ownerId) {
        syncedCloud = true;
        if (rpcRes.ownerId !== activeOwnerId) setActiveOwnerId(rpcRes.ownerId);
      }
    }
    notify(
      source === 're-checkin'
        ? `Face ID re-checked in for ${updatedMember.name} · valid 5 hours${syncedCloud ? ' (Synced)' : ''}`
        : `Welcome ${updatedMember.name} · Attendance started (5h Face ID${syncedCloud ? ' · Synced' : ''})`,
    );
  }

  async function handleProfileReEnrollFace(staffMember: StaffMember) {
    const enrolled = await promptCameraFaceId('enroll', staffMember);
    const updated: StaffMember = {
      ...staffMember,
      faceEnrolled: true,
      credentialId: enrolled.credentialId,
      enrolledMode: enrolled.mode,
    };
    mutate((s) => ({
      ...s,
      staff: s.staff.map((st) => (st.id === updated.id ? updated : st)),
    }));
    if (isSupabaseConfigured() && !sbToken) {
      await pushStaffEnrollmentPublic(activeOwnerId, updated);
    }
    notify(
      `Face ID ${staffMember.faceEnrolled ? 'updated' : 'enrolled'} for ${staffMember.name}`,
    );
  }

  function handleProfileResetFace(staffMember: StaffMember) {
    mutate((s) => ({
      ...s,
      staff: s.staff.map((st) =>
        st.id === staffMember.id
          ? {
              ...st,
              faceEnrolled: false,
              credentialId: undefined,
              enrolledMode: undefined,
            }
          : st,
      ),
    }));
    notify(`Face ID reset for ${staffMember.name}. Ready for fresh enrollment.`);
  }

  async function handleStaffFaceSignUp(
    payload: {
      name: string;
      code: string;
      phone: string;
    },
    stayAsOwner = false,
  ) {
    const newId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `st-${Date.now()}`;
    const draftStaff: StaffMember = {
      id: newId,
      name: payload.name,
      code: payload.code,
      phone: payload.phone,
      active: true,
      faceEnrolled: false,
    };
    const enrolled = await promptCameraFaceId('enroll', draftStaff);
    const enrolledStaff: StaffMember = {
      ...draftStaff,
      faceEnrolled: true,
      credentialId: enrolled.credentialId,
      enrolledMode: enrolled.mode,
    };
    const now = Date.now();
    const newShift = stayAsOwner
      ? undefined
      : createAttendanceSession(enrolledStaff, 'face-id', now);
    mutate((s) => ({
      ...s,
      staff: [enrolledStaff, ...s.staff],
      attendance: newShift
        ? [newShift, ...closeExpiredAttendance(s.attendance, now)]
        : s.attendance,
    }));
    if (!stayAsOwner) {
      setActiveStaffId(enrolledStaff.id);
      setOwnerSessionUnlocked(false);
      setRole('Staff');
      setLogged(true);
      setNowMs(now);
    }
    let syncedCloud = false;
    if (isSupabaseConfigured()) {
      if (sbToken && activeOwnerId) {
        syncedCloud = true;
      } else {
        const rpcRes = await pushStaffEnrollmentPublic(
          activeOwnerId,
          enrolledStaff,
          newShift,
        );
        if (rpcRes?.ownerId) {
          syncedCloud = true;
          if (rpcRes.ownerId !== activeOwnerId) setActiveOwnerId(rpcRes.ownerId);
        }
      }
    }
    notify(
      stayAsOwner
        ? `Staff ${enrolledStaff.name} registered with 5-angle Face ID ✓`
        : isSupabaseConfigured() && !syncedCloud
          ? `Created locally for ${enrolledStaff.name}. Run supabase/staff_face_rpc.sql (or sign in as Owner once) to save in database.`
          : `Staff account created & Face ID saved for ${enrolledStaff.name}`,
    );
  }

  function handleCheckOut(staffId: string) {
    const now = Date.now();
    const openSession = db.attendance.find(
      (a) => a.staffId === staffId && !a.checkOut,
    );
    mutate((s) => ({
      ...s,
      attendance: s.attendance.map((a) =>
        a.staffId === staffId && !a.checkOut
          ? { ...a, checkOut: new Date(now).toISOString() }
          : a,
      ),
    }));
    if (openSession && isSupabaseConfigured() && !sbToken) {
      void pushStaffAttendancePublic(activeOwnerId, {
        ...openSession,
        checkOut: new Date(now).toISOString(),
      });
    }
    setNowMs(now);
    notify('Checked out. Verify Face ID again to start a new shift.');
  }

  function handleSimulateFiveHourExpiry(staffId: string) {
    const now = Date.now();
    const expiredAt = new Date(now - 1000).toISOString();
    mutate((s) => ({
      ...s,
      attendance: s.attendance.map((a) =>
        a.staffId === staffId && !a.checkOut
          ? {
              ...a,
              checkIn: new Date(now - 5 * 3600000 - 1000).toISOString(),
              expiresAt: expiredAt,
              checkOut: expiredAt,
            }
          : a,
      ),
    }));
    setNowMs(now);
    notify('5-hour Face ID window expired — Face ID re-check-in required.');
  }

  useEffect(() => {
    setSizePickerQty({});
  }, [billingSizeGroup?.key]);

  function add(p: Product, requestedQty = 1) {
    const existing = cart.find((l) => l.product.id === p.id);
    const remaining = Math.max(0, p.stock - (existing?.qty || 0));
    if (remaining <= 0) return notify('Available stock limit reached');
    const qtyToAdd = Math.max(1, Math.min(remaining, Math.floor(Number(requestedQty) || 1)));
    setCart((a) =>
      existing
        ? a.map((l) =>
            l.product.id === p.id ? { ...l, qty: l.qty + qtyToAdd } : l,
          )
        : [...a, { product: p, qty: qtyToAdd, discount: 0 }],
    );
    notify(qtyToAdd > 1 ? `${p.name} × ${qtyToAdd} added to bill` : `${p.name} added to bill`);
  }

  function scan(sku: string) {
    const p = db.products.find(
      (p) => p.sku.toLowerCase() === sku.trim().toLowerCase(),
    );
    if (p) {
      add(p);
      setModal('');
      try {
        const ac = new AudioContext(),
          o = ac.createOscillator();
        o.connect(ac.destination);
        o.frequency.value = 880;
        o.start();
        o.stop(ac.currentTime + 0.08);
      } catch {}
    } else notify('Unknown SKU. Check the code and try again.');
  }

  function hold() {
    if (!cart.length) return notify('Add products before holding a bill');
    mutate((s) => ({
      ...s,
      held: [...s.held, { id: crypto.randomUUID(), items: cart, customer }],
    }));
    setCart([]);
    notify('Bill held. Resume it from Held bills.');
  }

  const normDigits = (v: string) => String(v || '').replace(/\D/g, '');
  const isValidMobile = (v: string) => normDigits(v).length >= 10;

  function selectCustomerByName(nextName: string) {
    setCustomer(nextName);
    if (nextName === 'Walk-in customer') {
      setCustomerPhone('');
    } else {
      const found = db.customers.find((c) => c.name === nextName);
      setCustomerPhone(found?.phone || '');
    }
  }

  function handleCustomerPhoneChange(nextPhone: string) {
    setCustomerPhone(nextPhone);
    const d = normDigits(nextPhone);
    if (d.length >= 10) {
      const matched = db.customers.find((c) => normDigits(c.phone || '') === d);
      if (matched) setCustomer(matched.name);
      else if (customer !== 'Walk-in customer') setCustomer('Walk-in customer');
    }
  }

  function checkout() {
    if (!cart.length) return notify('Your bill is empty');
    if (staffDiscountBlocked)
      return notify(
        discountCheck.warning || 'Discount exceeds maximum allowed limit.',
      );
    if (!customerPhone.trim() && customer !== 'Walk-in customer') {
      const found = db.customers.find((c) => c.name === customer);
      if (found?.phone) setCustomerPhone(found.phone);
    }
    setReceived('');
    setModal('checkout');
  }

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (isStaff) return;
      if (['F2', 'F3', 'F4', 'F6', 'F8', 'F9'].includes(e.key)) {
        e.preventDefault();
        if (e.key === 'F2') setPage('New Billing');
        if (e.key === 'F3') searchRef.current?.focus();
        if (e.key === 'F4') setModal('scanner');
        if (e.key === 'F6') hold();
        if (e.key === 'F8') checkout();
        if (e.key === 'F9') {
          if (modal === 'labels' && labelsPrintRef.current) {
            printElement(labelsPrintRef.current, {
              title: 'Product QR Labels',
              extraCss: buildLabelPrintCss(labelSize, labelLayout),
            });
          } else if (
            (modal === 'success' || modal === 'invoice') &&
            invoicePrintRef.current
          ) {
            printElement(invoicePrintRef.current, {
              title: invoice?.id || 'Invoice',
              extraCss: buildInvoicePrintCss(db.settings.printer),
            });
          } else {
            window.print();
          }
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  useEffect(() => {
    if (page === 'New Billing') {
      preloadFastQrScanner();
    }
  }, [page]);

  useEffect(() => {
    let disposed = false;
    if (modal === 'scanner') {
      setScanError('');
      const startWhenMounted = async () => {
        for (let i = 0; i < 20 && !video.current && !disposed; i++) {
          await new Promise<void>((r) => requestAnimationFrame(() => r()));
        }
        if (disposed || !video.current) return;
        try {
          const controls = await startFastQrScanner(
            video.current,
            cameraIndex.current,
            (text) => {
              if (!disposed) {
                disposed = true;
                scan(text);
              }
            },
          );
          if (disposed) controls.stop();
          else scanControl.current = controls;
        } catch (err: any) {
          if (!disposed) {
            setScanError(
              err?.name === 'NotAllowedError'
                ? 'Camera permission denied. Allow camera access in phone settings or browser, or enter SKU below.'
                : 'Camera unavailable or permission denied. Allow camera access or use manual SKU entry.',
            );
          }
        }
      };
      void startWhenMounted();
    }
    return () => {
      disposed = true;
      scanControl.current?.stop();
      scanControl.current = null;
    };
  }, [modal]);

  useEffect(() => {
    let active = true;
    if (page === 'QR Labels' || modal === 'labels') {
      setLabelQrLoading(true);
      Promise.all(
        db.products
          .filter((p) => selected.includes(p.id))
          .map(async (p) => [
            p.id,
            await QRCode.toDataURL(p.sku, BOLD_QR_OPTIONS),
          ]),
      ).then((entries) => { if (active) setQrs(Object.fromEntries(entries)); })
        .catch(() => { if (active) { setQrs({}); notify('QR labels could not be generated. Please reopen the preview to retry.'); } })
        .finally(() => { if (active) setLabelQrLoading(false); });
    }
    return () => { active = false; };
  }, [selected, page, modal, db.products]);

  useEffect(() => {
    if (modal === 'checkout' && payment === 'UPI')
      QRCode.toDataURL(
        `upi://pay?pa=${encodeURIComponent(db.settings.upi)}&pn=${encodeURIComponent(db.settings.name)}&am=${total.total}&cu=INR`,
        { width: 180 },
      ).then((url) => setQrs((q) => ({ ...q, upi: url })));
  }, [modal, payment, total.total, db.settings.upi]);

  function complete() {
    if (checkoutLock.current) return;
    if (staffDiscountBlocked)
      return notify(
        discountCheck.warning || 'Discount exceeds maximum allowed limit.',
      );
    if (!isValidMobile(customerPhone))
      return notify('Customer mobile number (min 10 digits) is required for checkout');
    if (payment === 'Cash' && Number(received) < total.total)
      return notify('Enter enough cash to cover the bill');
    if (
      payment === 'Split' &&
      (Number(split) <= 0 || Number(split) >= total.total)
    )
      return notify('Enter a valid cash portion');
    const soldQtyById = new Map<string, number>();
    for (const l of cart) {
      soldQtyById.set(l.product.id, (soldQtyById.get(l.product.id) ?? 0) + l.qty);
    }
    if (
      Array.from(soldQtyById.entries()).some(
        ([pid, qty]) => qty > (db.products.find((p) => p.id === pid)?.stock ?? 0),
      )
    )
      return notify('Stock changed. Review quantities.');
    const resolvedSeq = nextAvailableSequence(
      db.settings.prefix,
      db.sequence,
      db.sales,
    );
    checkoutLock.current = true;
    const cleanPhone = customerPhone.trim();
    const digits = normDigits(cleanPhone);
    const existingCustomer =
      db.customers.find((c) => normDigits(c.phone || '') === digits) ||
      (customer !== 'Walk-in customer'
        ? db.customers.find((c) => c.name === customer)
        : undefined);
    const saleCustomerName =
      existingCustomer?.name ||
      (customer !== 'Walk-in customer' ? customer : cleanPhone);
    const saleId = `${db.settings.prefix}-${resolvedSeq}`;
    const sale: Sale = {
      id: saleId,
      date: new Date().toISOString(),
      customer: saleCustomerName,
      customerPhone: cleanPhone,
      items: cart.map((l, idx) => ({
        ...l,
        id: l.id || saleItemUuid(saleId, idx),
      })),
      mrpTotal: total.mrpTotal,
      subtotal: total.subtotal,
      discount: total.totalDiscount,
      afterDiscount: total.afterDiscount,
      tax: total.tax,
      total: total.total,
      payment:
        payment === 'Split' ? `Split (cash ${money(Number(split))})` : payment,
      cashier: isStaff
        ? currentStaff?.name || 'Staff'
        : currentOwner?.name || 'Store Owner',
      staffId: isStaff ? currentStaff?.id : undefined,
    };
    if (isSupabaseConfigured() && sbToken && activeOwnerId) {
      const stockAfterSaleById = new Map<string, number>();
      for (const [pid, soldQty] of soldQtyById.entries()) {
        const prod = db.products.find((p) => p.id === pid);
        if (prod) stockAfterSaleById.set(pid, Math.max(0, prod.stock - soldQty));
      }
      void saveSaleToSupabase(
        activeOwnerId,
        sale,
        new Set(db.products.map((p) => p.id)),
        new Set(db.staff.map((st) => st.id)),
        sbToken,
        stockAfterSaleById,
      );
    } else if (isSupabaseConfigured() && !sbToken && isStaff && sale.staffId) {
      const staffCustomer = { name: saleCustomerName, phone: cleanPhone };
      enqueuePendingStaffOp({
        kind: 'sale',
        id: sale.id,
        ownerId: activeOwnerId,
        sale,
        customer: staffCustomer,
      });
      setPendingStaffCount(loadPendingStaffOps().length);
      void recordStaffSalePublic(activeOwnerId, sale, staffCustomer).then((res) => {
        if (res.ok) {
          removePendingStaffOps(new Set([sale.id]));
          setPendingStaffCount(loadPendingStaffOps().length);
          if (res.ownerId && res.ownerId !== activeOwnerId) {
            setActiveOwnerId(res.ownerId);
          }
          if (res.saleId && res.saleId !== sale.id) {
            const assignedId = res.saleId;
            setDb((prev) => ({
              ...prev,
              sequence: res.nextSequence ? Math.max(prev.sequence, res.nextSequence) : prev.sequence,
              sales: prev.sales.map((s) => (s.id === sale.id ? { ...s, id: assignedId } : s)),
            }));
            setInvoice((inv) =>
              inv && inv.id === sale.id ? { ...inv, id: assignedId } : inv,
            );
          }
        }
      });
    }
    mutate((s) => {
      const alreadySaved = s.customers.find(
        (c) =>
          normDigits(c.phone || '') === digits || c.name === saleCustomerName,
      );
      const nextCustomers = alreadySaved
        ? s.customers.map((c) =>
            c.id === alreadySaved.id && !c.phone
              ? { ...c, phone: cleanPhone }
              : c,
          )
        : [
            {
              id: crypto.randomUUID(),
              name: saleCustomerName,
              phone: cleanPhone,
              email: '',
              address: '',
            },
            ...s.customers,
          ];
      return {
        ...s,
        sequence: Math.max(s.sequence + 1, resolvedSeq + 1),
        customers: nextCustomers,
        sales: [sale, ...s.sales],
        products: s.products.map((p) => {
          const soldQty = soldQtyById.get(p.id) || 0;
          return soldQty ? { ...p, stock: Math.max(0, p.stock - soldQty) } : p;
        }),
        movements: [
          ...cart.map((l) => ({
            id: crypto.randomUUID(),
            productId: l.product.id,
            date: sale.date,
            product: l.product.name,
            quantity: -l.qty,
            reason: sale.id,
          })),
          ...s.movements,
        ],
      };
    });
    setInvoice(sale);
    setCart([]);
    setCustomer('Walk-in customer');
    setCustomerPhone('');
    setDiscount(0);
    setModal('success');
    setMobileCart(false);
    setTimeout(() => (checkoutLock.current = false), 500);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        page !== 'New Billing' ||
        modal ||
        ['INPUT', 'SELECT', 'TEXTAREA'].includes(
          (e.target as HTMLElement).tagName,
        )
      )
        return;
      const now = Date.now();
      if (e.key === 'Enter') {
        if (scannerBuffer.current.text.length >= 3) {
          e.preventDefault();
          scan(scannerBuffer.current.text);
        }
        scannerBuffer.current.text = '';
      } else if (e.key.length === 1) {
        scannerBuffer.current.text =
          (now - scannerBuffer.current.time < 100
            ? scannerBuffer.current.text
            : '') + e.key;
        scannerBuffer.current.time = now;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const filtered = db.products
    .filter(
      (p) =>
        (p.name + ' ' + p.sku + ' ' + p.category + ' ' + p.color)
          .toLowerCase()
          .includes(search.toLowerCase()) &&
        (category === 'All products' ||
          normalizeCatalogLabel(p.category) === normalizeCatalogLabel(category)) &&
        (stockFilter === 'All stock' ||
          (stockFilter === 'Low stock'
            ? p.stock > 0 && p.stock <= p.min
            : p.stock === 0)) &&
        (sizeFilter === 'All sizes' || p.size === sizeFilter) &&
        (colorFilter === 'All colours' || p.color === colorFilter) &&
        (supplierFilter === 'All suppliers' || p.supplier === supplierFilter),
    )
    .sort((a, b) =>
      sort === 'Price: low to high'
        ? a.price - b.price
        : sort === 'Stock: low to high'
          ? a.stock - b.stock
          : a.name.localeCompare(b.name),
    );

  function dateMatches(
    date: string,
    activePeriod = period,
    customStart = startDate,
    customEnd = endDate,
  ) {
    if (activePeriod === 'All') return true;
    const raw = String(date || '').trim();
    const d = /^\d{4}-\d{2}-\d{2}$/.test(raw)
      ? new Date(`${raw}T00:00:00`)
      : new Date(raw);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (activePeriod === 'Custom') {
      const start = customStart ? new Date(`${customStart}T00:00:00`) : null;
      const end = customEnd
        ? new Date(new Date(`${customEnd}T00:00:00`).getTime() + 86400000)
        : null;
      return (!start || d >= start) && (!end || d < end);
    }
    if (activePeriod === 'Today') return d >= today;
    if (activePeriod === 'Yesterday')
      return d < today && d >= new Date(+today - 86400000);
    if (activePeriod === 'This Week') return d >= new Date(+today - 6 * 86400000);
    if (activePeriod === 'This Month')
      return (
        d.getMonth() === today.getMonth() &&
        d.getFullYear() === today.getFullYear()
      );
    return d.getFullYear() === today.getFullYear();
  }

  const priorUncollectedDays = findPriorUncollectedStaffDays(
    db.sales,
    db.products,
    db.staffCollections ?? [],
    db.staff,
    db.owners,
    localDateKey(),
  );

  // Remind Owner once per session if an earlier day's Staff payment was forgotten
  useEffect(() => {
    if (!logged || role !== 'Owner' || priorCollectPromptedRef.current) return;
    if (isSupabaseConfigured() && cloudStatus !== 'ready') return;
    if (priorUncollectedDays.length > 0 && !modal) {
      priorCollectPromptedRef.current = true;
      setModal('prior-uncollected');
    } else if (priorUncollectedDays.length === 0) {
      priorCollectPromptedRef.current = true;
    }
  }, [logged, role, cloudStatus, priorUncollectedDays.length]);

  const sales = db.sales.filter((s) => dateMatches(s.date)),
    activeSales = sales.filter(
      (s) => effectiveSaleLines(s).returnStatus !== 'full',
    ),
    salesHistoryFiltered = sales.filter(
      (s) =>
        (showReturnedSales ||
          effectiveSaleLines(s).returnStatus !== 'full') &&
        (s.id + ' ' + s.customer + ' ' + s.payment)
          .toLowerCase()
          .includes(search.toLowerCase()) &&
        (payFilter === 'All payments' ||
          s.payment === payFilter ||
          (payFilter === 'Split' && s.payment.startsWith('Split'))),
    ),
    salesPaymentSummary = summarizeSalesCollection(
      salesHistoryFiltered,
      db.products,
      db.staffCollections ?? [],
      db.staff,
      db.owners,
    ),
    filteredReturns = db.returns.filter((r) => dateMatches(r.date)),
    revenue = sales.reduce(
      (a, s) => a + saleAmounts(s, db.products).payable,
      0,
    ),
    salesMrp = sales.reduce((a, s) => a + saleAmounts(s, db.products).mrp, 0),
    salesDiscount = sales.reduce(
      (a, s) => a + saleAmounts(s, db.products).discount,
      0,
    ),
    salesAfterDiscount = sales.reduce(
      (a, s) => a + saleAmounts(s, db.products).afterDiscount,
      0,
    ),
    salesPurchaseAmount = sales.reduce(
      (a, s) => a + saleAmounts(s, db.products).purchasePrice,
      0,
    ),
    soldUnitsCount = sales.reduce(
      (a, s) => a + effectiveSaleLines(s).netQty,
      0,
    ),
    purchaseEntriesSum = db.purchases
      .filter((p) => dateMatches(p.date))
      .reduce((a, p) => a + Number(p.amount ?? 0), 0),
    refunds = filteredReturns.reduce((a, r) => a + r.refund, 0),
    profit = sales.reduce(
      (a, s) => a + saleAmounts(s, db.products).profitAmount,
      0,
    ),
    expense = db.expenses
      .filter((e) => dateMatches(e.date))
      .reduce((a, e) => a + Number(e.amount), 0),
    stock = db.products.reduce((a, p) => a + p.stock, 0),
    low = db.products.filter((p) => p.stock <= p.min);

  const chart = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    const matching = sales.filter(
      (s) => new Date(s.date).toDateString() === d.toDateString(),
    );
    return {
      name: d.toLocaleDateString('en', { weekday: 'short' }),
      sales: matching.reduce(
        (a, s) => a + saleAmounts(s, db.products).payable,
        0,
      ),
      profit: matching.reduce(
        (a, s) => a + saleAmounts(s, db.products).profitAmount,
        0,
      ),
    };
  });

  const payments = ['UPI', 'Cash', 'Card', 'Credit'].map((name) => ({
    name,
    value: sales
      .filter((s) => s.payment === name)
      .reduce((a, s) => a + saleAmounts(s, db.products).payable, 0),
  }));

  const best = db.products
    .map((p) => ({
      ...p,
      sold: sales.reduce(
        (a, s) =>
          a +
          effectiveSaleLines(s)
            .lines.filter((x) => x.line.product.id === p.id)
            .reduce((n, x) => n + x.netQty, 0),
        0,
      ),
    }))
    .sort((a, b) => b.sold - a.sold)
    .slice(0, 4);

  async function exportPDF(s: Sale) {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({
      unit: 'mm',
      format: db.settings.printer === 'A4' ? 'a4' : [80, 250],
    });
    let y = 12;
    const width = doc.internal.pageSize.getWidth();
    function line(t: string, size = 10) {
      doc.setFontSize(size);
      const lines = doc.splitTextToSize(t, width - 14);
      if (y + lines.length * 5 > doc.internal.pageSize.getHeight() - 12) {
        doc.addPage();
        y = 12;
      }
      doc.text(lines, 7, y);
      y += lines.length * 5 + 3;
    }
    const amt = saleAmounts(s);
    line(db.settings.name, 16);
    line(db.settings.address, 8);
    line(db.settings.phone, 8);
    line(s.id);
    line(new Date(s.date).toLocaleString('en-IN') + ' | ' + s.cashier, 8);
    line('Customer: ' + s.customer, 8);
    s.items.forEach((l) => {
      const la = lineAmounts(l);
      line(`${l.product.name} (${l.product.size}, ${l.product.color}) x${l.qty}`, 8);
      line(
        `MRP: INR ${la.mrp} | Disc: INR ${la.discount} | After Disc: INR ${la.afterDiscount}`,
        8,
      );
    });
    line(`1. Total MRP: INR ${amt.mrp}`);
    line(`2. Total Discount: - INR ${amt.discount}`);
    line(`3. After Discount Sale Amount: INR ${amt.afterDiscount}`);
    line(`TOTAL PAYABLE: INR ${amt.payable}`, 14);
    line(s.payment);
    line(db.settings.policy, 8);
    line('Thank you for shopping with us!', 8);
    doc.save(`${s.id}.pdf`);
  }

  async function exportLabelsPDF(openPrintPreview = false) {
    const labelList = expandLabelCopies(
      db.products.filter((p) => selected.includes(p.id)),
      purchaseLabelBatch ?? defaultLabelQuantities(selected, qrQuantities),
    );
    if (!labelList.length) return;
    // Open synchronously while the click still has user activation.
    const previewWindow = openPrintPreview ? window.open('about:blank', '_blank') : null;
    const { jsPDF } = await import('jspdf');
    if (labelLayout === 'thermal-horizontal') {
      const pdf = new jsPDF({ unit: 'mm', orientation: 'landscape', format: [102, 25] });
      labelList.forEach(({ product: p }, index) => {
        if (index > 0 && index % 2 === 0) pdf.addPage([102, 25], 'landscape');
        const x = index % 2 === 0 ? 0 : 52;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        const shopName = db.settings.name.slice(0, 27);
        pdf.setFontSize(Math.min(8, 8 * 16.5 / Math.max(16.5, pdf.getTextWidth(shopName))));
        pdf.text(shopName, x + 8, 5);
        if (qrs[p.id]) pdf.addImage(qrs[p.id], 'PNG', x + 26, 2, 22, 22);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7);
        pdf.text(pdf.splitTextToSize(p.name, 16.5).slice(0, 2), x + 8, 9);
        pdf.setFontSize(6.5);
        pdf.text(pdf.splitTextToSize([p.size, p.color].filter(Boolean).join(' '), 16.5).slice(0, 1), x + 8, 15);
        if (labelPrice) pdf.text(`Rs.${p.price}`, x + 8, 18);
        pdf.setFontSize(6);
        const labelSku = p.sku.slice(0, 24);
        pdf.setFontSize(Math.min(6, 6 * 16.5 / Math.max(16.5, pdf.getTextWidth(labelSku))));
        pdf.text(labelSku, x + 8, 21);
      });
      if (previewWindow) {
        const pdfUrl = URL.createObjectURL(pdf.output('blob'));
        previewWindow.location.href = pdfUrl;
        // Keep the document available while the customer uses the PDF print dialog.
        const cleanupTimer = window.setInterval(() => {
          if (previewWindow.closed) {
            URL.revokeObjectURL(pdfUrl);
            window.clearInterval(cleanupTimer);
          }
        }, 30_000);
        notify('Print PDF at Actual size / 100% on 102 × 25 mm stock. Turn off auto-rotate.');
      } else {
        pdf.save('QR-Labels-50x25mm-2up.pdf');
        notify(openPrintPreview ? 'Preview was blocked. Open the downloaded PDF and print at Actual size.' : `Saved ${labelList.length} labels PDF (50×25mm, 2 stickers per row)`);
      }
      return;
    }
    const { width, height } = parseLabelDimensions(labelSize);
    const is2Up = labelLayout === 'thermal-2up';
    const pageW = is2Up ? width * 2 + 2 : width;
    const doc = new jsPDF({
      unit: 'mm',
      orientation: pageW >= height ? 'landscape' : 'portrait',
      format: [pageW, height],
    });
    const qrMm = height <= 32 ? 17.5 : height <= 42 ? 20.5 : 24;

    const drawLabelAt = (p: Product, ox: number) => {
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'bold');
      doc.text(db.settings.name.slice(0, 24), ox + width / 2, 3.6, {
        align: 'center',
      });
      const qrData = qrs[p.id];
      if (qrData) {
        doc.addImage(qrData, 'PNG', ox + 1.8, 5, qrMm, qrMm);
      }
      const tx = ox + qrMm + 3;
      const maxTextW = Math.max(12, width - qrMm - 4.5);
      doc.setFontSize(6.8);
      doc.setFont('helvetica', 'normal');
      const nameLines = doc.splitTextToSize(p.name, maxTextW).slice(0, 2);
      doc.text(nameLines, tx, 7.2);
      let ny = 7.2 + nameLines.length * 2.9;
      doc.setFontSize(6.2);
      doc.text(
        [p.size, p.color].filter(Boolean).join(' · ').slice(0, 20),
        tx,
        ny,
      );
      ny += 3;
      if (labelPrice) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        doc.text(`Rs.${Math.round(p.price).toLocaleString('en-IN')}`, tx, ny);
        ny += 3;
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.8);
      doc.text(p.sku.slice(0, 22), tx, Math.min(height - 1.5, ny));
    };

    if (is2Up) {
      for (let i = 0; i < labelList.length; i += 2) {
        if (i > 0) doc.addPage([pageW, height], pageW >= height ? 'landscape' : 'portrait');
        drawLabelAt(labelList[i].product, 0);
        if (labelList[i + 1]) {
          drawLabelAt(labelList[i + 1].product, width + 2);
        }
      }
    } else {
      labelList.forEach(({ product: p }, idx) => {
        if (idx > 0) doc.addPage([pageW, height], pageW >= height ? 'landscape' : 'portrait');
        drawLabelAt(p, 0);
      });
    }
    doc.save(`QR-Labels-${width}x${height}mm.pdf`);
    notify(`Saved ${labelList.length} labels PDF (${width}×${height}mm)`);
  }

  function openForm(kind: string, value: any = null) {
    setEdit(value);
    setModal(kind);
  }

  const dateFilter = (
    <div className="date-control">
      <select
        aria-label="Date range"
        value={period}
        onChange={(e) => setPeriod(e.target.value)}
      >
        {[
          'Today',
          'Yesterday',
          'This Week',
          'This Month',
          'This Year',
          'Custom',
          'All',
        ].map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      {period === 'Custom' && (
        <>
          <input
            aria-label="Start date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <input
            aria-label="End date"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </>
      )}
    </div>
  );

  function kpi(
    label: string,
    value: string,
    Icon: any,
    foot: string,
    tone = 'green',
    subFoot = 'in selected period',
  ) {
    return (
      <div className="kpi card">
        <div className="kpi-top">
          <span>{label}</span>
          <div className={`kpi-icon ${tone}`}>
            <Icon size={18} />
          </div>
        </div>
        <strong className={tone === 'red' ? 'red' : undefined}>{value}</strong>
        <div className="kpi-foot">
          <span className={tone}>{foot}</span>
          <span>{subFoot}</span>
        </div>
        <svg className={`spark ${tone}`} viewBox="0 0 100 28">
          <path
            d="M0 25L12 22L23 24L34 15L44 19L55 11L65 14L76 5L87 9L100 1"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      </div>
    );
  }

  function saleTable(list: Sale[]) {
    const saleTotals = list.reduce(
      (acc, s) => {
        const a = saleAmounts(s, db.products);
        acc.purchasePrice += a.purchasePrice;
        acc.mrp += a.mrp;
        acc.discount += a.discount;
        acc.afterDiscount += a.afterDiscount;
        acc.profitAmount += a.profitAmount;
        return acc;
      },
      {
        purchasePrice: 0,
        mrp: 0,
        discount: 0,
        afterDiscount: 0,
        profitAmount: 0,
      },
    );
    return (
      <>
        <div className="table-wrap desktop-table-only">
          <table>
            <thead>
              <tr>
                <th>Sl No</th>
                <th>Invoice</th>
                <th>Customer</th>
                <th>Date & time</th>
                {!isStaff && <th>Purchase price</th>}
                <th>MRP</th>
                <th>Discount</th>
                <th>After Discount</th>
                {!isStaff && <th>Profit amount</th>}
                <th>Payment</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {list.map((s, idx) => {
                const a = saleAmounts(s, db.products);
                const retStatus = effectiveSaleLines(s).returnStatus;
                const statusLabel =
                  retStatus === 'full'
                    ? 'Returned'
                    : retStatus === 'partial'
                      ? 'Partial return'
                      : s.payment === 'Credit'
                        ? 'Outstanding'
                        : 'Recorded';
                const statusWarn = retStatus !== 'none' || s.payment === 'Credit';
                return (
                  <tr
                    key={s.id}
                    tabIndex={0}
                    onKeyDown={(e) =>
                      e.key === 'Enter' && (setInvoice(s), setModal('invoice'))
                    }
                    onClick={() => {
                      setInvoice(s);
                      setModal('invoice');
                    }}
                  >
                    <td>
                      <span className="sale-row-count">{idx + 1}</span>
                    </td>
                    <td>
                      <span className="table-icon">
                        <Receipt size={16} />
                      </span>
                      <b>{s.id}</b>
                    </td>
                    <td>{s.customer}</td>
                    <td className="muted">
                      {new Date(s.date).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                      })}
                      <small>
                        {new Date(s.date).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </small>
                    </td>
                    {!isStaff && <td>{money(a.purchasePrice)}</td>}
                    <td>{money(a.mrp)}</td>
                    <td className="amber">− {money(a.discount)}</td>
                    <td>
                      <b className="green">{money(a.afterDiscount)}</b>
                    </td>
                    {!isStaff && (
                      <td>
                        <b className={a.profitAmount < 0 ? 'amber' : 'green'}>
                          {money(a.profitAmount)}
                        </b>
                      </td>
                    )}
                    <td>
                      <span className="payment-tag">{s.payment}</span>
                    </td>
                    <td>
                      <span
                        className={`badge ${statusWarn ? 'amber' : ''}`}
                      >
                        {statusLabel}
                      </span>
                    </td>
                    <td>
                      <ChevronRight size={16} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {list.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={4}>
                    <b>
                      All total ({list.length}{' '}
                      {list.length === 1 ? 'invoice' : 'invoices'})
                    </b>
                  </td>
                  {!isStaff && (
                    <td>
                      <b>{money(saleTotals.purchasePrice)}</b>
                    </td>
                  )}
                  <td>
                    <b>{money(saleTotals.mrp)}</b>
                  </td>
                  <td className="amber">
                    <b>− {money(saleTotals.discount)}</b>
                  </td>
                  <td>
                    <b className="green">{money(saleTotals.afterDiscount)}</b>
                  </td>
                  {!isStaff && (
                    <td>
                      <b
                        className={
                          saleTotals.profitAmount < 0 ? 'amber' : 'green'
                        }
                      >
                        {money(saleTotals.profitAmount)}
                      </b>
                    </td>
                  )}
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
          {!list.length && (
            <div className="empty">No active sales in this period.</div>
          )}
        </div>
        <div className="mobile-cards-only">
          {list.map((s, idx) => {
            const a = saleAmounts(s, db.products);
            const eff = effectiveSaleLines(s);
            const qty = eff.netQty;
            const mobileStatusLabel =
              eff.returnStatus === 'full'
                ? 'Returned'
                : eff.returnStatus === 'partial'
                  ? 'Partial return'
                  : s.payment === 'Credit'
                    ? 'Due'
                    : 'Paid';
            return (
              <button
                type="button"
                key={s.id}
                className="mobile-record-card"
                onClick={() => {
                  setInvoice(s);
                  setModal('invoice');
                }}
              >
                <div className="mobile-record-top">
                  <div className="mobile-record-title">
                    <b>
                      <span className="sale-row-count">#{idx + 1}</span> · {s.id}
                    </b>
                    <span>{s.customer}</span>
                  </div>
                  <div className="mobile-record-badges">
                    <span className="payment-tag">{s.payment}</span>
                    {!isStaff && salesPaymentSummary.staffSaleIds.has(s.id) && a.afterDiscount > 0 && (
                      <span
                        className={`badge ${salesPaymentSummary.collectedSaleIds.has(s.id) ? '' : 'amber'}`}
                      >
                        {salesPaymentSummary.collectedSaleIds.has(s.id) ? 'Collected' : 'With Staff'}
                      </span>
                    )}
                    <span
                      className={`badge ${eff.returnStatus !== 'none' || s.payment === 'Credit' ? 'amber' : ''}`}
                    >
                      {mobileStatusLabel}
                    </span>
                    <ChevronRight size={14} className="muted" />
                  </div>
                </div>
                <div className="mobile-record-sub">
                  <span>
                    {new Date(s.date).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                    })}{' '}
                    ·{' '}
                    {new Date(s.date).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <span>
                    {qty} pcs · {s.cashier}
                  </span>
                </div>
                <div className="mobile-metric-grid">
                  {!isStaff && (
                    <div>
                      <small>Purchase</small>
                      <b>{money(a.purchasePrice)}</b>
                    </div>
                  )}
                  <div>
                    <small>MRP</small>
                    <b>{money(a.mrp)}</b>
                  </div>
                  <div>
                    <small>Discount</small>
                    <b className="amber">−{money(a.discount)}</b>
                  </div>
                  <div>
                    <small>After Disc</small>
                    <b className="green">{money(a.afterDiscount)}</b>
                  </div>
                  {!isStaff && (
                    <div>
                      <small>Profit</small>
                      <b className={a.profitAmount < 0 ? 'amber' : 'green'}>
                        {money(a.profitAmount)}
                      </b>
                    </div>
                  )}
                </div>
              </button>
            );
          })}
          {list.length > 0 && (
            <div className="mobile-record-card" style={{ background: 'var(--soft)' }}>
              <div className="mobile-record-top">
                <div className="mobile-record-title">
                  <b>
                    All total ({list.length}{' '}
                    {list.length === 1 ? 'invoice' : 'invoices'})
                  </b>
                  <span>Filtered summary</span>
                </div>
              </div>
              <div className="mobile-metric-grid">
                {!isStaff && (
                  <div>
                    <small>Purchase</small>
                    <b>{money(saleTotals.purchasePrice)}</b>
                  </div>
                )}
                <div>
                  <small>MRP</small>
                  <b>{money(saleTotals.mrp)}</b>
                </div>
                <div>
                  <small>Discount</small>
                  <b className="amber">−{money(saleTotals.discount)}</b>
                </div>
                <div>
                  <small>After Disc</small>
                  <b className="green">{money(saleTotals.afterDiscount)}</b>
                </div>
                {!isStaff && (
                  <div>
                    <small>Profit</small>
                    <b className={saleTotals.profitAmount < 0 ? 'amber' : 'green'}>
                      {money(saleTotals.profitAmount)}
                    </b>
                  </div>
                )}
              </div>
            </div>
          )}
          {!list.length && (
            <div className="empty">No transactions in this period.</div>
          )}
        </div>
      </>
    );
  }

  const cartPanel = (
    <>
      <div className="cart-heading">
        <div>
          <h3>
            Current bill <span className="count">{count}</span>
          </h3>
          <p>
            {db.settings.prefix}-
            {nextAvailableSequence(db.settings.prefix, db.sequence, db.sales)}
          </p>
        </div>
        <button
          className="icon-btn"
          aria-label="Clear cart"
          onClick={() =>
            cart.length &&
            setConfirmDialog({
              title: 'Clear current bill?',
              message: `Remove all ${count} item(s) from the active bill?`,
              tone: 'danger',
              confirmLabel: 'Clear bill',
              onConfirm: () => {
                setCart([]);
                notify('Current bill cleared');
              },
            })
          }
        >
          <Trash2 size={18} />
        </button>
      </div>
      <div className="customer-select">
        <Users size={18} />
        <select
          aria-label="Customer"
          value={customer}
          onChange={(e) => selectCustomerByName(e.target.value)}
        >
          <option>Walk-in customer</option>
          {db.customers.map((c) => (
            <option key={c.id} value={c.name}>
              {c.phone && c.name !== c.phone ? `${c.name} (${c.phone})` : c.name}
            </option>
          ))}
        </select>
        <button
          className="icon-btn"
          aria-label="Add customer"
          onClick={() => openForm('customer')}
        >
          <Plus size={18} />
        </button>
      </div>
      <div
        className={`customer-phone-box ${customerPhone && !isValidMobile(customerPhone) ? 'invalid' : isValidMobile(customerPhone) ? 'valid' : ''}`}
      >
        <Phone size={15} />
        <input
          type="tel"
          inputMode="tel"
          aria-label="Customer mobile number"
          placeholder="Mobile number * (compulsory)"
          maxLength={15}
          value={customerPhone}
          onChange={(e) => handleCustomerPhoneChange(e.target.value)}
        />
        {isValidMobile(customerPhone) ? (
          <span className="phone-status good">
            {db.customers.some(
              (c) => normDigits(c.phone || '') === normDigits(customerPhone),
            )
              ? 'Saved ✓'
              : 'Auto-save ✓'}
          </span>
        ) : (
          <span className="phone-status req">Required *</span>
        )}
      </div>
      <div className="cart-items">
        {!cart.length ? (
          <div className="empty">
            <ShoppingBag size={38} />
            <h3>A fresh start</h3>
            <p>
              Add a piece from the collection
              <br />
              or scan a product label.
            </p>
          </div>
        ) : (
          cart.map((l) => {
            const la = lineAmounts(l);
            const latestProd =
              db.products.find((p) => p.id === l.product.id) ?? l.product;
            const itemOverLimit =
              latestProd.maxDiscount !== undefined &&
              l.discount > maxLineUnitDiscount(latestProd);
            return (
              <div className="cart-item" key={l.product.id}>
                <img src={l.product.image} alt="" />
                <div>
                  <b>{l.product.name}</b>
                  <small>
                    {l.product.size} · {l.product.color}
                    {latestProd.maxDiscount !== undefined &&
                      ` · Max disc ${money(maxLineUnitDiscount(latestProd))}/pc`}
                  </small>
                  <div className="cart-3price">
                    <span>MRP {money(la.mrp)}</span>
                    <span className="amber">Disc −{money(la.discount)}</span>
                    <b className="green">Sale {money(la.afterDiscount)}</b>
                  </div>
                  <div className="qty">
                    <button
                      aria-label="Decrease quantity"
                      onClick={() =>
                        setCart((a) =>
                          a.flatMap((x) =>
                            x.product.id === l.product.id
                              ? x.qty > 1
                                ? [{ ...x, qty: x.qty - 1 }]
                                : []
                              : [x],
                          ),
                        )
                      }
                    >
                      <Minus size={13} />
                    </button>
                    <span>{l.qty}</span>
                    <button
                      aria-label="Increase quantity"
                      onClick={() => add(l.product)}
                    >
                      <Plus size={13} />
                    </button>
                    <label>
                      − ₹
                      <input
                        aria-label="Item discount per unit"
                        className={
                          isStaff && itemOverLimit
                            ? 'input-limit-error'
                            : undefined
                        }
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={l.product.price}
                        value={l.discount ? l.discount : ''}
                        onChange={(e) => {
                          const rawInput = e.target.value;
                          const nextVal =
                            rawInput === ''
                              ? 0
                              : Math.max(
                                  0,
                                  Math.min(l.product.price, Number(rawInput)),
                                );
                          if (
                            isStaff &&
                            latestProd.maxDiscount !== undefined &&
                            nextVal > maxLineUnitDiscount(latestProd)
                          ) {
                            notify(
                              `Not allowed: Max discount for ${l.product.name} is ${money(maxLineUnitDiscount(latestProd))}/pc`,
                            );
                          }
                          setCart((a) =>
                            a.map((x) =>
                              x.product.id === l.product.id
                                ? { ...x, discount: nextVal }
                                : x,
                            ),
                          );
                        }}
                      />
                    </label>
                  </div>
                </div>
                <strong>{money(la.afterDiscount)}</strong>
              </div>
            );
          })
        )}
      </div>
      <div className="cart-bottom">
        <div className="summary-line">
          <span>1. Total MRP</span>
          <span>{money(total.mrpTotal)}</span>
        </div>
        <div className="summary-line">
          <span>2. Total Discount</span>
          <span className="amber">− {money(total.totalDiscount)}</span>
        </div>
        <div className="summary-line">
          <span>Staff bill discount</span>
          <div className="discount-input">
            <select
              aria-label="Discount type"
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value)}
            >
              <option>₹</option>
              <option>%</option>
            </select>
            <input
              aria-label="Bill discount"
              className={staffDiscountBlocked ? 'input-limit-error' : undefined}
              type="number"
              inputMode="decimal"
              min="0"
              placeholder="Amt"
              value={discount ? discount : ''}
              onChange={(e) => {
                const rawInput = e.target.value;
                const next =
                  rawInput === '' ? 0 : Math.max(0, Number(rawInput));
                const nextBill =
                  discountType === '%'
                    ? (raw.net * Math.min(next, 100)) / 100
                    : next;
                if (isStaff) {
                  const res = validateStaffDiscount(cartForLimit, nextBill);
                  if (!res.allowed && res.warning) notify(res.warning);
                }
                setDiscount(next);
              }}
            />
          </div>
        </div>
        {!discountCheck.allowed && isStaff && (
          <div className="discount-warning-box" role="alert">
            <AlertTriangle size={14} />
            <span>{discountCheck.warning}</span>
          </div>
        )}
        {!discountCheck.allowed && !isStaff && hasAnyMaxDiscountCap && (
          <div className="discount-warning-box soft" role="status">
            <AlertTriangle size={14} />
            <span>
              Exceeds staff limit ({money(discountCheck.maxAllowed)}) · Owner
              override active.
            </span>
          </div>
        )}
        <div className="summary-line">
          <b>3. After discount sale amount</b>
          <b className="green">{money(total.afterDiscount)}</b>
        </div>
        <div className="summary-line grand">
          <b>Total payable</b>
          <strong>{money(total.total)}</strong>
        </div>
        <div className="cart-actions">
          <Button variant="outline" onClick={hold}>
            <Pause size={16} /> Hold
          </Button>
          <Button onClick={checkout} disabled={staffDiscountBlocked}>
            Checkout <span>{money(total.total)}</span>
            <ChevronRight size={16} />
          </Button>
        </div>
        <p className="secure-note">
          Local recording · No payment gateway connected
        </p>
      </div>
    </>
  );

  const activeDailyCode = getEffectiveDailyCode(
    db.settings,
    activeOwnerId,
    localDateKey(nowMs),
  );

  function handleRegenerateDailyCode() {
    const today = localDateKey();
    const nextCode = generateRandomDailyCode(activeDailyCode);
    mutate((s) => ({
      ...s,
      settings: {
        ...s.settings,
        dailyStaffCode: nextCode,
        dailyStaffCodeDate: today,
      },
    }));
    if (sbToken && activeOwnerId) {
      void saveStoreAccessCodesPublic(activeOwnerId, sbToken, {
        dailyStaffCode: nextCode,
        dailyStaffCodeDate: today,
      });
    }
    notify(`New today's Staff morning code: ${nextCode}`);
  }

  function handleCopyDailyCode() {
    navigator.clipboard?.writeText(activeDailyCode).catch(() => {});
    notify(`Copied today's code (${activeDailyCode})`);
  }

  function syncOwnerSecretCode(nextSecret: string, showToast = false) {
    const clean = nextSecret.trim();
    mutate((s) => ({
      ...s,
      settings: {
        ...s.settings,
        ownerSecretCode: clean,
      },
    }));
    if (clean.length < 4) return;
    const existingVault = loadOwnerVault();
    if (currentOwner || existingVault) {
      saveOwnerVault({
        ownerId: activeOwnerId || existingVault?.ownerId || currentOwner?.id || '',
        owner: currentOwner ?? existingVault!.owner,
        secretCode: clean,
        refreshToken: existingVault?.refreshToken,
      });
    }
    if (sbToken && activeOwnerId) {
      void saveStoreAccessCodesPublic(activeOwnerId, sbToken, {
        ownerSecretCode: clean,
      });
    }
    if (showToast) notify('Permanent Owner Secret Code saved');
  }

  if (
    !logged ||
    (!isStaff && !currentOwner) ||
    (isStaff && !currentStaff)
  )
    return (
      <>
        <LoginScreen
          db={db}
          activeOwnerId={activeOwnerId}
          onOwnerLogin={(owner, accessToken, refreshToken) => {
            const vault = loadOwnerVault();
            const existingSecret =
              (db.settings.ownerSecretCode || '').trim() ||
              (vault?.secretCode || '').trim();
            if (owner) {
              mutate((s) => ({
                ...s,
                owners: s.owners.some((o) => o.id === owner.id)
                  ? s.owners
                  : [owner, ...s.owners],
                settings: owner.storeName
                  ? { ...s.settings, name: owner.storeName }
                  : s.settings,
              }));
              setActiveOwnerId(owner.id);
              saveOwnerVault({
                ownerId: owner.id,
                owner,
                secretCode: existingSecret,
                refreshToken: refreshToken || vault?.refreshToken,
              });
            }
            if (accessToken) {
              lastTokenRefreshAtRef.current = Date.now();
              setSbToken(accessToken);
            }
            setOwnerSessionUnlocked(true);
            setRole('Owner');
            setPage(existingSecret ? 'Dashboard' : 'Settings');
            setLogged(true);
            notify(
              existingSecret
                ? `Signed in as ${owner?.name ?? 'Owner'}`
                : `Signed in as ${owner?.name ?? 'Owner'} · Set your Permanent Secret Code below`,
            );
          }}
          onOwnerSecretLogin={async (owner, refreshToken, secretCode) => {
            let nextToken = '';
            let nextRefresh = refreshToken;
            let resolvedOwnerId = owner?.id || activeOwnerId;
            if (refreshToken && isSupabaseConfigured()) {
              const refreshed =
                await refreshOwnerSessionWithSupabase(refreshToken);
              if (refreshed?.accessToken) {
                nextToken = refreshed.accessToken;
                nextRefresh = refreshed.refreshToken;
                if (!resolvedOwnerId && refreshed.ownerId) {
                  resolvedOwnerId = refreshed.ownerId;
                }
              }
            }
            if (owner) {
              mutate((s) => ({
                ...s,
                owners: s.owners.some((o) => o.id === owner.id)
                  ? s.owners
                  : [owner, ...s.owners],
                settings: {
                  ...s.settings,
                  ...(owner.storeName ? { name: owner.storeName } : {}),
                  ...(secretCode ? { ownerSecretCode: secretCode } : {}),
                },
              }));
              setActiveOwnerId(resolvedOwnerId);
              saveOwnerVault({
                ownerId: resolvedOwnerId,
                owner,
                secretCode: secretCode || db.settings.ownerSecretCode || '',
                refreshToken: nextRefresh,
              });
            }
            if (!nextToken && isSupabaseConfigured() && !latestDbRef.current.products.length) {
              return false;
            }
            if (nextToken) {
              lastTokenRefreshAtRef.current = Date.now();
              setSbToken(nextToken);
            }
            setOwnerSessionUnlocked(true);
            setRole('Owner');
            setPage('Dashboard');
            setLogged(true);
            notify(
              !nextToken && isSupabaseConfigured()
                ? `Unlocked (${owner?.name ?? 'Owner'}) · Sign in with Email once to resume cloud sync`
                : `Owner section unlocked (${owner?.name ?? 'Owner'})`,
            );
            return true;
          }}
          onOwnerSignUp={(payload, accessToken, refreshToken) => {
            const newOwner: OwnerAccount = {
              id:
                payload.id ||
                (typeof crypto !== 'undefined' && crypto.randomUUID
                  ? crypto.randomUUID()
                  : `own-${Date.now()}`),
              name: payload.name,
              storeName: payload.storeName,
              email: payload.email,
              phone: payload.phone,
              password: payload.password,
            };
            mutate((s) => ({
              ...s,
              owners: [
                newOwner,
                ...s.owners.filter(
                  (o) =>
                    o.id !== newOwner.id &&
                    o.email.toLowerCase() !== newOwner.email.toLowerCase(),
                ),
              ],
              settings: {
                ...s.settings,
                name: payload.storeName,
                phone: payload.phone || s.settings.phone,
                ownerSecretCode: payload.secretCode,
              },
            }));
            setActiveOwnerId(newOwner.id);
            saveOwnerVault({
              ownerId: newOwner.id,
              owner: newOwner,
              secretCode: payload.secretCode,
              refreshToken,
            });
            if (accessToken) {
              setSbToken(accessToken);
              void saveStoreAccessCodesPublic(newOwner.id, accessToken, {
                ownerSecretCode: payload.secretCode,
              });
            }
            setOwnerSessionUnlocked(true);
            setRole('Owner');
            setPage('Dashboard');
            setLogged(true);
            notify(`Welcome ${newOwner.name} · Store ${newOwner.storeName} ready`);
          }}
          onStaffFaceLogin={async (s) => {
            await handleFaceIdCheckIn(s, 'face-id');
            setPage('Dashboard');
          }}
          onStaffFaceSignUp={async (payload) => {
            await handleStaffFaceSignUp(payload, true);
            notify(`Staff ${payload.name} registered · Staff can now sign in with Face ID`);
          }}
        />
        {faceModalEl}
        {extraAuthModalsEl}
      </>
    );

  const visibleBottomNav = isStaff
    ? [
        ['Dashboard', LayoutDashboard, 'Home'],
        ['New Billing', ScanLine, 'Billing'],
        ['Sales History', Receipt, 'Invoices'],
        ['Returns & Exchanges', RotateCcw, 'Returns'],
        ['More', Grid2X2, 'More'],
      ]
    : [
        ['Dashboard', LayoutDashboard, 'Home'],
        ['New Billing', ScanLine, 'Billing'],
        ['Inventory', Boxes, 'Stock'],
        ['Reports', ChartNoAxesCombined, 'Reports'],
        ['More', Grid2X2, 'More'],
      ];

  const ownerVisibleModules = nav;
  const staffMoreModules = [
    ['Inventory', Boxes],
    ['Sales History', Receipt],
    ['Returns & Exchanges', RotateCcw],
    ['Customers', Users],
    ['Profile', User],
  ] as const;

  const displayPageTitle =
    isStaff && page === 'Dashboard'
      ? 'Staff Mobile POS'
      : page === 'Dashboard'
        ? 'Your store, at a glance.'
        : page === 'New Billing'
          ? 'Let’s make a sale.'
          : page === 'Products'
            ? 'The collection.'
            : page === 'Inventory'
              ? 'Every piece, accounted for.'
              : page === 'Reports'
                ? 'Know your numbers.'
                : page;

  return (
    <div
      className={`app ${collapsed ? 'collapsed' : ''} ${isStaff ? 'staff-mobile-app' : ''}`}
    >
      {!isStaff && (
        <aside className="sidebar">
          <button className="brand" onClick={() => setPage('Dashboard')}>
            <div className="brand-mark">
              {db.settings.logo ? (
                <img src={db.settings.logo} alt="Logo" />
              ) : (
                <>
                  K<span>✦</span>
                </>
              )}
            </div>
            <span>
              {db.settings.name}
              <small>OWNER WORKSPACE</small>
            </span>
          </button>
          <span className="nav-caption" style={{ marginTop: 24 }}>
            WORKSPACE
          </span>
          <nav>
            {nav.slice(0, 11).map(([n, Icon]) => (
              <button
                key={n}
                className={page === n ? 'active' : ''}
                onClick={() => setPage(n)}
              >
                <Icon size={19} />
                <span>{n === 'Inventory' ? 'Stock' : n}</span>
                {n === 'New Billing' && <kbd>F2</kbd>}
                {n === 'Inventory' && <i>{low.length}</i>}
              </button>
            ))}
            <span className="nav-caption">BUSINESS & TEAM</span>
            {nav.slice(11).map(([n, Icon]) => (
              <button
                key={n}
                className={page === n ? 'active' : ''}
                onClick={() => setPage(n)}
              >
                <Icon size={19} />
                <span>{n}</span>
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <button className="profile" onClick={() => setPage('Profile')}>
                          <div className="avatar">
                {(currentOwner?.name ?? 'SO')
                  .split(' ')
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join('')}
              </div>
              <div>
                <b>{currentOwner?.name ?? 'Store Owner'}</b>
                <small>Store owner</small>
              </div>
              <MoreHorizontal size={19} />
            </button>
          </div>
        </aside>
      )}

      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            {!isStaff && (
              <button
                className="icon-btn desktop"
                aria-label="Collapse sidebar"
                onClick={() => setCollapsed(!collapsed)}
              >
                <PanelLeftClose size={20} />
              </button>
            )}
            <span className="mobile-brand">
              KYNTRIX<span>POS</span>
            </span>
            {!isStaff && (
              <>
                <span className="desktop">Owner</span>
                <ChevronRight className="desktop" size={14} />
              </>
            )}
            <b>
              {isStaff
                ? page === 'Dashboard'
                  ? 'Home'
                  : page === 'New Billing'
                    ? 'Billing'
                    : page === 'Sales History'
                      ? 'Invoices'
                      : page
                : page}
            </b>
          </div>
          <div className="top-actions">
            {isStaff ? (
              <button
                className={`face-pill ${activeShift ? '' : 'expired'}`}
                onClick={() => setPage('Dashboard')}
              >
                <Clock size={13} />
                <span>
                  {activeShift
                    ? formatRemaining(activeShift.expiresAt, nowMs)
                    : 'Face ID expired'}
                </span>
              </button>
            ) : (
              <span className="today-label">
                {new Date().toLocaleDateString('en-IN', {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            )}
            {(!isStaff || ownerSessionUnlocked) && (
              <button
                className="role-switch-chip"
                title="Switch between Owner and Staff preview"
                onClick={() => {
                  if (isStaff) {
                    setOwnerSecretPrompt(true);
                  } else {
                    if (!db.staff.some((s) => s.active)) {
                      setPage('Staff & Attendance');
                      return notify('Add a staff member first to open Staff App');
                    }
                    setRole('Staff');
                    setPage('Dashboard');
                    notify('Switched to Staff Mobile App section');
                  }
                }}
              >
                {isStaff ? (
                  <>
                    <ShieldCheck size={14} /> Owner
                  </>
                ) : (
                  <>
                    <ScanFace size={14} /> Staff App
                  </>
                )}
              </button>
            )}
            <button
              className="icon-btn"
              aria-label="Toggle theme"
              onClick={() =>
                mutate((s) => ({
                  ...s,
                  settings: {
                    ...s.settings,
                    theme: s.settings.theme === 'dark' ? 'light' : 'dark',
                  },
                }))
              }
            >
              <Sun size={19} />
            </button>
            {!isStaff && (
              <button
                className="icon-btn notification"
                aria-label="Notifications"
                onClick={() => setModal('notifications')}
              >
                <Bell size={19} />
                <i />
              </button>
            )}
            <button className="avatar" onClick={() => setPage('Profile')}>
              {isStaff && getFaceTemplatePhoto(currentStaff?.credentialId) ? (
                <img
                  src={getFaceTemplatePhoto(currentStaff?.credentialId)!}
                  alt={currentStaff?.name || 'Staff'}
                />
              ) : isStaff ? (
                (currentStaff?.name
                  .split(' ')
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join('') ?? 'ST')
              ) : (
                (currentOwner?.name ?? 'AM')
                  .split(' ')
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join('')
              )}
            </button>
          </div>
        </header>

        <main className={page === 'New Billing' ? 'billing-main' : ''}>
          {isSupabaseConfigured() && cloudStatus === 'loading' && (
            <div className="info-note" role="status">Loading your products, sales, and customers from the cloud. Please wait...</div>
          )}
          {logged && !isStaff && isSupabaseConfigured() && !sbToken && cloudStatus !== 'loading' && cloudStatus !== 'error' && (
            <div className="cloud-error" role="alert">
              <strong>Cloud data is not connected on this device</strong>
              <p>Sign in once with your Owner Email &amp; Password to load your store products, sales, and stock from Supabase.</p>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <Button variant="outline" onClick={() => void retryCloudSync()}>
                  Reconnect &amp; sync
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setSbToken('');
                    setLogged(false);
                  }}
                >
                  Sign in with Email
                </Button>
              </div>
            </div>
          )}
          {cloudStatus === 'error' && (
            <div className="cloud-error" role="alert">
              <strong>Cloud data is not available</strong>
              <p>{cloudError}</p>
              <p>Automatic uploads are paused. Your saved records have not been cleared.</p>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <Button variant="outline" onClick={() => void retryCloudSync()}>
                  Reconnect &amp; sync
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setSbToken('');
                    setLogged(false);
                  }}
                >
                  Sign in again
                </Button>
              </div>
            </div>
          )}
          {isStaff && !sbToken && pendingStaffCount > 0 && isSupabaseConfigured() && (
            <div className="cloud-error" role="status">
              <strong>{pendingStaffCount} staff {pendingStaffCount === 1 ? 'bill' : 'bills'} waiting to sync to Owner database</strong>
              <p>Saved safely on this device. Tap Sync now (and make sure <code>supabase/staff_pos_rpc.sql</code> is run once in Supabase SQL Editor).</p>
              <Button
                variant="outline"
                onClick={async () => {
                  const synced = await syncStaffCloud();
                  notify(synced && loadPendingStaffOps().length === 0 ? 'Staff bills synced to cloud' : 'Sync pending — check internet or run supabase/staff_pos_rpc.sql');
                }}
              >
                Sync Staff Bills Now
              </Button>
            </div>
          )}
          {isStaff && currentStaff && !activeShift ? (
            <FaceIdReCheckInGate
              staff={currentStaff}
              lastSession={lastStaffSession}
              onVerify={async () => {
                await handleFaceIdCheckIn(currentStaff, 're-checkin');
              }}
              onLogout={() => setLogged(false)}
            />
          ) : (
            <>
              {!isStaff ? (
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">
                      {page === 'Dashboard'
                        ? 'OWNER WORKSPACE'
                        : page === 'New Billing'
                          ? 'POINT OF SALE'
                          : 'STORE WORKSPACE'}
                    </div>
                    <h1>{displayPageTitle}</h1>
                    <p>
                      {page === 'Dashboard'
                        ? `Welcome back, ${(currentOwner?.name ?? 'Alex').split(' ')[0]}. Here’s how your store is doing ${period.toLowerCase()}.`
                        : page === 'New Billing'
                          ? 'Every item tracks MRP, Discount, and Discount After Sale Amount.'
                          : page === 'Product Verified'
                            ? 'Daily night individual sale cross-check & rack stock verification.'
                            : `Manage your ${page.toLowerCase()} in one place.`}
                    </p>
                  </div>
                  <div className="heading-actions">
                    {['Dashboard', 'Reports'].includes(page) ? (
                      <>
                        {dateFilter}
                        <Button onClick={() => setPage('New Billing')}>
                          <Plus size={17} /> New sale
                        </Button>
                      </>
                    ) : page === 'Products' ? (
                      <Button onClick={() => openForm('product')}>
                        <Plus size={17} /> Add product
                      </Button>
                    ) : ['Customers', 'Suppliers', 'Expenses'].includes(page) ? (
                      <Button
                        onClick={() =>
                          openForm(
                            page === 'Customers'
                              ? 'customer'
                              : page === 'Suppliers'
                                ? 'supplier'
                                : 'expense',
                          )
                        }
                      >
                        <Plus size={17} /> Add{' '}
                        {page === 'Customers'
                          ? 'customer'
                          : page === 'Suppliers'
                            ? 'supplier'
                            : 'expense'}
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : (
                page === 'Customers' && (
                  <div className="heading-actions" style={{ marginBottom: 10 }}>
                    <Button onClick={() => openForm('customer')}>
                      <Plus size={15} /> Add customer
                    </Button>
                  </div>
                )
              )}

              {page === 'Dashboard' && isStaff && currentStaff && (
                <StaffMobileHome
                  db={db}
                  staff={currentStaff}
                  activeShift={activeShift}
                  nowMs={nowMs}
                  onNavigate={setPage}
                  onCheckOut={() => handleCheckOut(currentStaff.id)}
                  onSimulateExpiry={() =>
                    handleSimulateFiveHourExpiry(currentStaff.id)
                  }
                />
              )}

              {page === 'Dashboard' && !isStaff && (
                <>
                  <div className="daily-code-card card" style={{ marginBottom: 18 }}>
                    <div className="daily-code-left">
                      <div className="live-icon">
                        <KeyRound size={20} />
                      </div>
                      <div>
                        <span className="badge">Today&apos;s Staff Morning Code</span>
                        <div className="daily-code-digits">{activeDailyCode}</div>
                        <small className="muted">
                          Staff enter this code after Face ID scan to open the POS today.
                          {!db.settings.ownerSecretCode && (
                            <>
                              {' '}
                              <button
                                type="button"
                                className="text-button"
                                style={{ display: 'inline', minHeight: 0 }}
                                onClick={() => setPage('Settings')}
                              >
                                Set Permanent Owner Secret Code →
                              </button>
                            </>
                          )}
                        </small>
                      </div>
                    </div>
                    <div className="inline-actions">
                      <Button variant="outline" onClick={handleCopyDailyCode}>
                        <Copy size={15} /> Copy
                      </Button>
                      <Button variant="outline" onClick={handleRegenerateDailyCode}>
                        <RefreshCw size={15} /> New code
                      </Button>
                    </div>
                  </div>
                  <div className="welcome-strip">
                    <div className="live-icon">
                      <ShoppingBag size={20} />
                    </div>
                    <div>
                      <b>Your next great sale is one scan away.</b>
                      <p>
                        Owner workspace on laptop & mobile · Staff mobile app
                        protected by 5-hour Face ID attendance.
                      </p>
                    </div>
                    <button onClick={() => setPage('New Billing')}>
                      Open billing <ArrowUpRight size={18} />
                    </button>
                    <div className="strip-decoration">✳</div>
                  </div>
                  <div className="kpi-grid five">
                    {kpi(
                      'Purchase amount',
                      money(salesPurchaseAmount),
                      Boxes,
                      purchaseEntriesSum > 0
                        ? `Stock bills ${money(purchaseEntriesSum)}`
                        : `${soldUnitsCount} pcs sold cost`,
                      'amber',
                    )}
                    {kpi(
                      'Total MRP',
                      money(salesMrp),
                      ShoppingBag,
                      `${activeSales.length} active${sales.length > activeSales.length ? ` · ${sales.length - activeSales.length} returned` : ''}`,
                    )}
                    {kpi(
                      'Total discount',
                      money(salesDiscount),
                      RotateCcw,
                      'Catalog + bill discounts',
                      'amber',
                    )}
                    {kpi(
                      'After discount sales',
                      money(salesAfterDiscount),
                      ChartNoAxesCombined,
                      `Payable ${money(revenue)}`,
                    )}
                    {kpi(
                      'Gross profit',
                      money(profit),
                      Wallet,
                      `Expenses ${money(expense)}`,
                      'blue',
                    )}
                  </div>
                  <div className="dashboard-grid">
                    <section className="card revenue-card">
                      <div className="section-head">
                        <div>
                          <h3>Revenue overview</h3>
                          <p>A little perspective on a good week.</p>
                        </div>
                        <span className="legend">
                          <i /> Revenue <i className="pale" /> Gross profit
                        </span>
                      </div>
                      <div className="chart-summary">
                        <strong>{money(revenue)}</strong>
                        <span className="badge">
                          {activeSales.length} bills recorded
                        </span>
                      </div>
                      <div className="chart">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart
                            data={chart}
                            margin={{ top: 12, right: 10, bottom: 0, left: 0 }}
                          >
                            <defs>
                              <linearGradient
                                id="salesFill"
                                x1="0"
                                y1="0"
                                x2="0"
                                y2="1"
                              >
                                <stop
                                  offset="0%"
                                  stopColor="#10b981"
                                  stopOpacity={0.22}
                                />
                                <stop
                                  offset="100%"
                                  stopColor="#10b981"
                                  stopOpacity={0}
                                />
                              </linearGradient>
                            </defs>
                            <CartesianGrid
                              strokeDasharray="3 4"
                              vertical={false}
                              stroke="var(--border)"
                            />
                            <XAxis
                              dataKey="name"
                              axisLine={false}
                              tickLine={false}
                              tick={{ fontSize: 12, fill: '#84918c' }}
                              dy={10}
                            />
                            <YAxis
                              tickFormatter={(n) => `₹${n / 1000}k`}
                              axisLine={false}
                              tickLine={false}
                              tick={{ fontSize: 11, fill: '#84918c' }}
                              width={48}
                            />
                            <Tooltip formatter={(v: number) => money(v)} />
                            <Area
                              type="monotone"
                              dataKey="profit"
                              stroke="#a6d9c6"
                              fill="none"
                              strokeDasharray="4 4"
                            />
                            <Area
                              type="monotone"
                              dataKey="sales"
                              stroke="#059669"
                              strokeWidth={2.5}
                              fill="url(#salesFill)"
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </section>
                    <section className="card payment-card">
                      <div className="section-head">
                        <div>
                          <h3>Payment breakdown</h3>
                          <p>The way your customers pay.</p>
                        </div>
                        <Wallet size={19} className="muted" />
                      </div>
                      <div className="donut">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={payments}
                              dataKey="value"
                              innerRadius={67}
                              outerRadius={88}
                              paddingAngle={5}
                              cornerRadius={4}
                            >
                              {payments.map((p, i) => (
                                <Cell
                                  key={p.name}
                                  fill={
                                    [
                                      '#059669',
                                      '#74c9a7',
                                      '#a7dfc9',
                                      '#d7eee4',
                                    ][i]
                                  }
                                />
                              ))}
                            </Pie>
                            <Tooltip formatter={(v: number) => money(v)} />
                          </PieChart>
                        </ResponsiveContainer>
                        <div>
                          <small>Total collected</small>
                          <strong>{money(revenue)}</strong>
                        </div>
                      </div>
                      <div className="payment-legend">
                        {payments.slice(0, 3).map((p, i) => (
                          <div key={p.name}>
                            <i
                              style={{
                                background: ['#059669', '#74c9a7', '#a7dfc9'][
                                  i
                                ],
                              }}
                            />
                            <span>{p.name}</span>
                            <b>
                              {revenue
                                ? Math.round((p.value / revenue) * 100)
                                : 0}
                              %
                            </b>
                          </div>
                        ))}
                      </div>
                    </section>
                    <section className="card transactions-card">
                      <div className="section-head">
                        <div>
                          <h3>
                            Recent transactions{' '}
                            <span className="count">{sales.length}</span>
                          </h3>
                          <p>MRP, discount & after-discount sale amount.</p>
                        </div>
                        <button
                          className="text-button"
                          onClick={() => setPage('Sales History')}
                        >
                          View all <ChevronRight size={15} />
                        </button>
                      </div>
                      {saleTable(sales.slice(0, 5))}
                    </section>
                    <section className="card best-card">
                      <div className="section-head">
                        <div>
                          <h3>The crowd favourites</h3>
                          <p>Your best-selling pieces.</p>
                        </div>
                        <button
                          className="icon-btn"
                          aria-label="View product reports"
                          onClick={() => setPage('Reports')}
                        >
                          <MoreHorizontal size={20} />
                        </button>
                      </div>
                      {best.map((p, i) => (
                        <div className="best-product" key={p.id}>
                          <span className="rank">0{i + 1}</span>
                          <img src={p.image} alt={p.name} />
                          <div>
                            <b>{p.name}</b>
                            <small>
                              {p.category} · {p.size}
                            </small>
                          </div>
                          <div>
                            <b>{money(p.price * p.sold)}</b>
                            <small>{p.sold} sold</small>
                          </div>
                        </div>
                      ))}
                      <button
                        className="bottom-link"
                        onClick={() => setPage('Products')}
                      >
                        Explore your collection <ChevronRight size={16} />
                      </button>
                    </section>
                  </div>
                  <div className="inventory-strip card">
                    <div className="stock-mini">
                      <Boxes size={22} />
                      <div>
                        <b>
                          {stock.toLocaleString()} <span>pieces in stock</span>
                        </b>
                        <p>Your collection, ready for its next chapter.</p>
                      </div>
                    </div>
                    <div>
                      <span className="amber">
                        {low.length} products need attention
                      </span>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setPage('Inventory');
                          setStockFilter('Low stock');
                        }}
                      >
                        Review inventory <ChevronRight size={15} />
                      </Button>
                    </div>
                  </div>
                </>
              )}

              {page === 'New Billing' && (
                <div className="pos-layout">
                  <section className="catalog">
                    <div className="catalog-tools">
                      <div className="search-box">
                        <Search size={19} />
                        <input
                          ref={searchRef}
                          placeholder="Search collection or scan SKU…"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && scan(search)}
                        />
                        <kbd>F3</kbd>
                      </div>
                      <Button
                        variant="outline"
                        onClick={() => setModal('scanner')}
                      >
                        <ScanLine size={19} />
                        <span>Scan</span>
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => setModal('held')}
                      >
                        <Pause size={16} />
                        {db.held.length}
                      </Button>
                    </div>
                    <div className="categories">
                      {[
                        'All products',
                        ...dedupeCategories([
                          ...(db.categories ?? []),
                          ...db.products.map((p) => p.category),
                        ]),
                      ].map((c) => (
                        <button
                          className={c === category ? 'selected' : ''}
                          key={c}
                          onClick={() => setCategory(c)}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                    <div className="catalog-meta">
                      <span>{filtered.length} pieces in the collection</span>
                    </div>
                    <div className="product-grid">
                      {groupProductsByName(filtered).map((g) => {
                        const single =
                          g.variants.length === 1 ? g.variants[0] : null;
                        return (
                          <button
                            key={g.key}
                            className="product-card"
                            disabled={!g.totalStock}
                            onClick={() => {
                              if (single) {
                                const mrp = Math.max(
                                  single.mrp || single.price,
                                  single.price,
                                );
                                add({ ...single, mrp, price: mrp });
                              } else {
                                setBillingSizeGroup(g);
                              }
                            }}
                          >
                            <div className="product-image">
                              <img
                                loading="lazy"
                                src={g.image}
                                alt={g.name}
                              />
                              <span
                                className={`product-stock ${!g.totalStock || g.hasLowOrEmpty ? 'low' : ''}`}
                              >
                                {g.totalStock
                                  ? `${g.totalStock} in stock`
                                  : 'Sold out'}
                              </span>
                              <span className="add-product">
                                <Plus size={19} />
                              </span>
                            </div>
                            <div className="product-info">
                              <span>{g.brand || g.category}</span>
                              <h3>{g.name}</h3>
                              <p>
                                {single
                                  ? [single.color, single.size]
                                      .filter(Boolean)
                                      .join(' · ')
                                  : g.variants
                                      .map((v) => `${v.size}:${v.stock}`)
                                      .join(' · ')}
                              </p>
                              <div>
                                <b>
                                  {g.minMrp === g.maxMrp
                                    ? money(g.minMrp)
                                    : `${money(g.minMrp)}–${money(g.maxMrp)}`}
                                </b>
                                <small className="muted">
                                  {g.variants.length > 1
                                    ? `${g.variants.length} sizes · Tap to pick`
                                    : single?.maxDiscount !== undefined
                                      ? `Max disc ${money(single.maxDiscount)}`
                                      : 'MRP · No pre-discount'}
                                </small>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {!filtered.length && (
                      <div className="empty">No matching products.</div>
                    )}
                  </section>
                  <aside className="cart-panel card">{cartPanel}</aside>
                  <button
                    className="mobile-cart"
                    onClick={() => setMobileCart(true)}
                  >
                    <ShoppingBag size={20} />
                    <span>{count} items · View bill</span>
                    <strong>{money(total.total)}</strong>
                    <ChevronRight size={18} />
                  </button>
                </div>
              )}

              {(page === 'Inventory' || (page === 'Products' && !isStaff)) && (
                <>
                  <div className="kpi-grid">
                    {kpi(
                      'Product count',
                      String(groupProductsByName(db.products).length),
                      Package,
                      'Unique products',
                    )}
                    {kpi(
                      'Available stock',
                      String(stock),
                      Boxes,
                      'Pieces on hand',
                    )}
                    {kpi(
                      'Low / out of stock',
                      `${low.filter((p) => p.stock > 0).length} / ${low.filter((p) => !p.stock).length}`,
                      Bell,
                      'Needs a restock',
                      'amber',
                    )}
                    {kpi(
                      'Stock retail value',
                      money(
                        db.products.reduce((a, p) => a + p.stock * p.price, 0),
                      ),
                      Wallet,
                      isStaff
                        ? 'MRP retail value'
                        : 'Cost ' +
                            money(
                              db.products.reduce(
                                (a, p) => a + p.stock * p.cost,
                                0,
                              ),
                            ),
                    )}
                  </div>
                  <div className="toolbar card">
                    <div className="search-box">
                      <Search size={18} />
                      <input
                        placeholder="Search product, SKU, colour…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <select
                      aria-label="Category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                    >
                      {[
                        'All products',
                        ...dedupeCategories([
                          ...(db.categories ?? []),
                          ...db.products.map((p) => p.category),
                        ]),
                      ].map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                    {page === 'Inventory' && (
                      <select
                        aria-label="Stock status"
                        value={stockFilter}
                        onChange={(e) => setStockFilter(e.target.value)}
                      >
                        <option>All stock</option>
                        <option>Low stock</option>
                        <option>Out of stock</option>
                      </select>
                    )}
                    <select
                      aria-label="Sort products"
                      value={sort}
                      onChange={(e) => setSort(e.target.value)}
                    >
                      <option>Name</option>
                      <option>Price: low to high</option>
                      <option>Stock: low to high</option>
                    </select>
                    {page === 'Inventory' && (
                      <>
                        <select
                          aria-label="Size filter"
                          value={sizeFilter}
                          onChange={(e) => setSizeFilter(e.target.value)}
                        >
                          {[
                            'All sizes',
                            ...[
                              ...new Set(
                                db.products
                                  .map((p) => p.size.trim())
                                  .filter(Boolean),
                              ),
                            ].sort(
                              (a, b) =>
                                sizeRank(a) - sizeRank(b) || a.localeCompare(b),
                            ),
                          ].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Colour filter"
                          value={colorFilter}
                          onChange={(e) => setColorFilter(e.target.value)}
                        >
                          {[
                            'All colours',
                            ...new Set(db.products.map((p) => p.color)),
                          ].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Supplier filter"
                          value={supplierFilter}
                          onChange={(e) => setSupplierFilter(e.target.value)}
                        >
                          {[
                            'All suppliers',
                            ...new Set(db.products.map((p) => p.supplier)),
                          ].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      </>
                    )}
                    {!isStaff && (
                      <Button
                        variant="outline"
                        onClick={() => csv(filtered, 'inventory.csv')}
                      >
                        <Download size={16} /> Export
                      </Button>
                    )}
                  </div>
                  <ProductGroupTables
                    mode={page === 'Inventory' ? 'Inventory' : 'Products'}
                    readOnly={isStaff}
                    groups={groupProductsByName(filtered)}
                    selectedKey={selectedGroupKey}
                    onSelectKey={setSelectedGroupKey}
                    onAddSize={(sample) =>
                      openForm('product', {
                        __addingSizeFor: sample.name,
                        name: sample.name,
                        category: sample.category,
                        brand: sample.brand,
                        color: sample.color,
                        cost: sample.cost,
                        mrp: sample.mrp,
                        maxDiscount: sample.maxDiscount,
                        gst: 0,
                        min: sample.min,
                        hsn: sample.hsn,
                        supplier: sample.supplier,
                        image: sample.image,
                        size: '',
                        stock: 10,
                        sku: `KYN-${Date.now().toString().slice(-6)}`,
                      })
                    }
                    onAdjustStock={(p) => openForm('stock', p)}
                    onEdit={(p) =>
                      confirmBeforeEdit(
                        `Edit ${p.name} (${p.size || 'Std'})?`,
                        'Are you sure you want to edit this item? You can change price, details, and stock quantity.',
                        `SKU: ${p.sku} · Current stock: ${p.stock} pcs`,
                        () => openForm('product', p),
                      )
                    }
                    onEditGroup={(group) =>
                      confirmBeforeEdit(
                        `Edit ${group.name} (all ${group.variants.length} sizes)?`,
                        'Are you sure you want to edit all sizes and stock quantities for this product?',
                        `Current total stock: ${group.totalStock} pcs across ${group.variants.map((v) => `${v.size || 'Std'}:${v.stock}`).join(', ')}`,
                        () => openForm('product-group', group),
                      )
                    }
                    onDuplicate={(p) =>
                      openForm('product', {
                        ...p,
                        __addingSizeFor: p.name,
                        id: undefined,
                        size: '',
                        sku: `KYN-${Date.now().toString().slice(-6)}`,
                      })
                    }
                    onMergeDuplicates={(groupName) => {
                      const groupVariants = db.products.filter(
                        (p) =>
                          normalizeCatalogLabel(p.name) ===
                          normalizeCatalogLabel(groupName),
                      );
                      const dupGroups = findDuplicateVariantGroups(groupVariants);
                      if (!dupGroups.length) return;
                      const detailLines = dupGroups
                        .map(
                          (d) =>
                            `Size ${d.size || 'Std'}: combine ${[d.keep, ...d.duplicates].map((x) => `${x.stock} (${x.sku})`).join(' + ')} = ${d.combinedStock} pcs into SKU ${d.keep.sku}`,
                        )
                        .join(' · ');
                      setConfirmDialog({
                        title: `Merge duplicate ${dupGroups.map((d) => d.size).join(', ')} for ${groupName}?`,
                        message:
                          'Stock from duplicate size rows will be combined into one row and the extra row(s) will be removed.',
                        detail: detailLines,
                        tone: 'warn',
                        confirmLabel: 'Merge & combine stock',
                        onConfirm: () => {
                          const { nextState, removedIds } =
                            mergeDuplicateProductVariants(db, groupName);
                          setDb(nextState);
                          if (
                            removedIds.length &&
                            isSupabaseConfigured() &&
                            sbToken &&
                            activeOwnerId
                          ) {
                            for (const rid of removedIds) {
                              void deleteProductFromSupabase(
                                activeOwnerId,
                                rid,
                                sbToken,
                              );
                            }
                          }
                          notify(`Merged duplicate size rows for ${groupName}`);
                        },
                      });
                    }}
                    onDelete={(p) => {
                      if (p.stock > 0) {
                        return setConfirmDialog({
                          title: 'Cannot delete product',
                          message: `${p.name} (${p.size}) still has ${p.stock} in stock.`,
                          detail:
                            'Delete is only allowed when stock is 0. Reduce stock to 0 in Inventory first.',
                          tone: 'warn',
                        });
                      }
                      setConfirmDialog({
                        title: `Delete ${p.name} (${p.size})?`,
                        message:
                          'This size variant has 0 stock and will be permanently removed from your catalog.',
                        detail: `SKU: ${p.sku}`,
                        tone: 'danger',
                        confirmLabel: 'Delete size',
                        onConfirm: () => {
                          mutate((s) => ({
                            ...s,
                            products: s.products.filter((x) => x.id !== p.id),
                          }));
                          if (
                            isSupabaseConfigured() &&
                            sbToken &&
                            activeOwnerId
                          ) {
                            void deleteProductFromSupabase(
                              activeOwnerId,
                              p.id,
                              sbToken,
                            );
                          }
                          notify(`${p.name} (${p.size}) deleted`);
                        },
                      });
                    }}
                  />
                </>
              )}

              {page === 'QR Labels' && !isStaff && (
                <>
                  <section className="card label-controls">
                    <div>
                      <h3>Small label. Smarter checkout.</h3>
                      <p>
                        Every code links to a unique SKU. Prices come from your
                        local catalog.
                      </p>
                    </div>
                    <div className="toolbar">
                      <select
                        aria-label="Label size"
                        value={labelSize}
                        onChange={(e) => setLabelSize(e.target.value)}
                      >
                        <option>39.79 × 19.05 mm</option>
                        <option>50 × 30 mm</option>
                        <option>70 × 40 mm</option>
                        <option>100 × 50 mm</option>
                      </select>
                      <label className="check-label">
                        <input
                          type="checkbox"
                          checked={labelPrice}
                          onChange={(e) => setLabelPrice(e.target.checked)}
                        />{' '}
                        Show price
                      </label>
                      <Button
                        variant="outline"
                        onClick={() =>
                          setSelected(
                            selected.length === db.products.length
                              ? []
                              : db.products.map((p) => p.id),
                          )
                        }
                      >
                        {selected.length === db.products.length
                          ? 'Deselect'
                          : 'Select'}{' '}
                        all
                      </Button>
                      <Button
                        onClick={() => {
                          if (!selected.length) return notify('Select at least one product');
                          setPurchaseLabelBatch(defaultLabelQuantities(selected, qrQuantities));
                          setModal('labels');
                        }}
                      >
                        <Printer size={17} /> Print labels ({labelCopyCount(defaultLabelQuantities(selected, qrQuantities))})
                      </Button>
                    </div>
                  </section>
                  <div className="management-grid">
                    {db.products.map((p) => {
                      const isChecked = selected.includes(p.id);
                      const cardQty = qrQuantities[p.id] ?? 1;
                      return (
                      <div
                        key={p.id}
                        className={`card qr-product ${isChecked ? 'checked' : ''}`}
                      >
                        <label className="check-label">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() =>
                              setSelected((a) =>
                                a.includes(p.id)
                                  ? a.filter((id) => id !== p.id)
                                  : [...a, p.id],
                              )
                            }
                          />
                          <b>{p.name}</b>
                        </label>
                        <small>
                          {p.sku} · {p.size} · {p.color}
                        </small>
                        {qrs[p.id] && (
                          <img
                            src={qrs[p.id]}
                            alt={`QR code for ${p.sku}`}
                          />
                        )}
                        {isChecked && (
                          <div className="qr-qty-row">
                            <span>Copies</span>
                            <div className="label-qty-stepper">
                              <button
                                type="button"
                                aria-label={`Decrease QR copies for ${p.name}`}
                                onClick={() =>
                                  setQrQuantities((q) => updateLabelQuantity(q, p.id, cardQty - 1))
                                }
                              >
                                <Minus size={13} />
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={500}
                                aria-label={`QR copies for ${p.name}`}
                                value={cardQty}
                                onChange={(e) =>
                                  setQrQuantities((q) =>
                                    updateLabelQuantity(q, p.id, Number(e.target.value)),
                                  )
                                }
                              />
                              <button
                                type="button"
                                aria-label={`Increase QR copies for ${p.name}`}
                                onClick={() =>
                                  setQrQuantities((q) => updateLabelQuantity(q, p.id, cardQty + 1))
                                }
                              >
                                <Plus size={13} />
                              </button>
                            </div>
                          </div>
                        )}
                        <Button
                          variant="outline"
                          onClick={async () => {
                            const a = document.createElement('a');
                            a.href = await QRCode.toDataURL(p.sku, BOLD_QR_OPTIONS);
                            a.download = p.sku + '.png';
                            a.click();
                          }}
                        >
                          <Download size={15} /> Download QR
                        </Button>
                      </div>
                      );
                    })}
                  </div>
                </>
              )}

              {page === 'Sales History' && (() => {
                const returnedCount = sales.filter(
                  (s) => effectiveSaleLines(s).returnStatus === 'full',
                ).length;
                const filteredSales = salesHistoryFiltered;
                const lastCollection = (db.staffCollections ?? [])[0];
                const defaultCollectMode: 'All' | 'Cash' | 'UPI' =
                  payFilter === 'Cash'
                    ? 'Cash'
                    : payFilter === 'UPI'
                      ? 'UPI'
                      : 'All';
                const quickCollectAmount =
                  defaultCollectMode === 'Cash'
                    ? salesPaymentSummary.staffPendingCash
                    : defaultCollectMode === 'UPI'
                      ? salesPaymentSummary.staffPendingUpi
                      : salesPaymentSummary.staffPendingTotal;
                return (
                <>
                <section className="card">
                  <div className="toolbar">
                    <div className="search-box">
                      <Search size={18} />
                      <input
                        placeholder="Search invoice or customer"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    {dateFilter}
                    <select
                      aria-label="Payment filter"
                      value={payFilter}
                      onChange={(e) => setPayFilter(e.target.value)}
                    >
                      {[
                        'All payments',
                        'UPI',
                        'Cash',
                        'Card',
                        'Credit',
                        'Split',
                        'Exchange',
                      ].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                    {returnedCount > 0 && (
                      <label className="check-label">
                        <input
                          type="checkbox"
                          checked={showReturnedSales}
                          onChange={(e) =>
                            setShowReturnedSales(e.target.checked)
                          }
                        />{' '}
                        Show returned ({returnedCount})
                      </label>
                    )}
                    <Button
                      variant="outline"
                      disabled={!filteredSales.length}
                      onClick={() =>
                        csv(
                          filteredSales.map((s, idx) => {
                            const a = saleAmounts(s, db.products);
                            return {
                              Sl_No: idx + 1,
                              Invoice: s.id,
                              Date: s.date,
                              Customer: s.customer,
                              ...(!isStaff ? { Purchase_Price: a.purchasePrice } : {}),
                              MRP: a.mrp,
                              Discount: a.discount,
                              After_Discount_Sale_Amount: a.afterDiscount,
                              ...(!isStaff ? { Profit_Amount: a.profitAmount } : {}),
                              Payment: s.payment,
                            };
                          }),
                          'sales.csv',
                        )
                      }
                    >
                      <Download size={16} /> Export
                    </Button>
                  </div>
                  {saleTable(filteredSales)}
                </section>
                <section className="card payment-collection-card" aria-label="UPI and Cash payment collection summary">
                  <div className="payment-collection-head">
                    <div>
                      <h3>UPI &amp; Cash Summary</h3>
                      <p className="muted">
                        Filtered ({period} · {payFilter}
                        {search.trim() ? ` · "${search.trim()}"` : ''}) · {filteredSales.length}{' '}
                        {filteredSales.length === 1 ? 'invoice' : 'invoices'}
                      </p>
                    </div>
                    <strong className="green payment-collection-total">
                      {money(salesPaymentSummary.totalAmount)}
                    </strong>
                  </div>

                  <div className="payment-mode-grid">
                    <button
                      type="button"
                      className={`payment-mode-tile ${payFilter === 'UPI' ? 'active' : ''}`}
                      onClick={() =>
                        setPayFilter(payFilter === 'UPI' ? 'All payments' : 'UPI')
                      }
                    >
                      <div className="payment-mode-top">
                        <span>UPI</span>
                        <small>{salesPaymentSummary.upiCount} bills</small>
                      </div>
                      <strong className="green">
                        {money(salesPaymentSummary.upiAmount)}
                      </strong>
                      {!isStaff && salesPaymentSummary.staffPendingUpi > 0 && (
                        <small className="amber">
                          Staff pending: {money(salesPaymentSummary.staffPendingUpi)}
                        </small>
                      )}
                    </button>

                    <button
                      type="button"
                      className={`payment-mode-tile ${payFilter === 'Cash' ? 'active' : ''}`}
                      onClick={() =>
                        setPayFilter(payFilter === 'Cash' ? 'All payments' : 'Cash')
                      }
                    >
                      <div className="payment-mode-top">
                        <span>Cash</span>
                        <small>{salesPaymentSummary.cashCount} bills</small>
                      </div>
                      <strong className="green">
                        {money(salesPaymentSummary.cashAmount)}
                      </strong>
                      {!isStaff && salesPaymentSummary.staffPendingCash > 0 && (
                        <small className="amber">
                          Staff pending: {money(salesPaymentSummary.staffPendingCash)}
                        </small>
                      )}
                    </button>

                    {salesPaymentSummary.otherAmount > 0 && (
                      <div className="payment-mode-tile static">
                        <div className="payment-mode-top">
                          <span>Card / Other</span>
                          <small>{salesPaymentSummary.otherCount} bills</small>
                        </div>
                        <strong>{money(salesPaymentSummary.otherAmount)}</strong>
                      </div>
                    )}
                  </div>

                  {!isStaff && (
                    <div className="staff-handover-bar">
                      <div className="staff-handover-meta">
                        <div className="staff-handover-line">
                          <span>Staff → Owner pending</span>
                          <b className={salesPaymentSummary.staffPendingTotal > 0 ? 'amber' : 'green'}>
                            {money(salesPaymentSummary.staffPendingTotal)}
                          </b>
                        </div>
                        <small className="muted">
                          {salesPaymentSummary.staffPendingCount} pending bills (Cash{' '}
                          {money(salesPaymentSummary.staffPendingCash)} · UPI{' '}
                          {money(salesPaymentSummary.staffPendingUpi)}) · Collected:{' '}
                          {money(salesPaymentSummary.staffCollectedTotal)} ({salesPaymentSummary.staffCollectedCount})
                        </small>
                        {lastCollection && (
                          <small className="muted">
                            Last collected {money(lastCollection.amount)} ({lastCollection.paymentMode}) on{' '}
                            {new Date(lastCollection.collectedAt).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </small>
                        )}
                      </div>
                      <div className="staff-handover-actions">
                        <Button
                          className={
                            salesPaymentSummary.staffPendingTotal <= 0
                              ? 'all-collected-btn'
                              : undefined
                          }
                          disabled={salesPaymentSummary.staffPendingTotal <= 0}
                          onClick={() => {
                            const pendingDatesInView = salesHistoryFiltered
                              .filter((s) => salesPaymentSummary.pendingAllSaleIds.includes(s.id))
                              .map((s) => toLocalCalendarDateKey(s.date))
                              .filter(Boolean)
                              .sort();
                            const cutoffForView =
                              period === 'Today'
                                ? localDateKey()
                                : period === 'Custom' && startDate
                                  ? startDate
                                  : pendingDatesInView[0] || localDateKey();
                            const earlierUncollected = findPriorUncollectedStaffDays(
                              db.sales,
                              db.products,
                              db.staffCollections ?? [],
                              db.staff,
                              db.owners,
                              cutoffForView,
                            );
                            setCollectMode(defaultCollectMode);
                            setCollectNote('');
                            if (earlierUncollected.length > 0) {
                              setCollectDayTarget(earlierUncollected[0]);
                              setModal('prior-uncollected');
                            } else {
                              setCollectDayTarget(null);
                              setModal('collect-payment');
                            }
                          }}
                        >
                          <Wallet size={16} />{' '}
                          {salesPaymentSummary.staffPendingTotal > 0
                            ? `Get payment · ${money(quickCollectAmount > 0 ? quickCollectAmount : salesPaymentSummary.staffPendingTotal)}`
                            : 'All collected ✓'}
                        </Button>
                        {salesPaymentSummary.staffCollectedCount > 0 && (
                          <Button
                            variant="outline"
                            className="danger-outline"
                            onClick={() =>
                              setConfirmDialog({
                                title: 'Cancel collected payment?',
                                message: `Undo Owner collection of ${money(salesPaymentSummary.staffCollectedTotal)} across ${salesPaymentSummary.staffCollectedCount} ${salesPaymentSummary.staffCollectedCount === 1 ? 'bill' : 'bills'}?`,
                                detail: 'These bills will move back to Staff → Owner pending so you can collect them again later.',
                                tone: 'warn',
                                confirmLabel: `Get cancel · ${money(salesPaymentSummary.staffCollectedTotal)}`,
                                onConfirm: () => {
                                  const revertSet = salesPaymentSummary.collectedInViewSaleIds;
                                  const revertedTotal = salesPaymentSummary.staffCollectedTotal;
                                  const revertedCount = salesPaymentSummary.staffCollectedCount;
                                  mutate((s) => ({
                                    ...s,
                                    staffCollections: revertStaffCollectionsForSales(
                                      s.staffCollections ?? [],
                                      revertSet,
                                      (id) => {
                                        const match = s.sales.find((x) => x.id === id);
                                        return match ? saleAmounts(match, s.products).afterDiscount : 0;
                                      },
                                    ),
                                  }));
                                  notify(`Cancelled collection of ${money(revertedTotal)} (${revertedCount} bills restored to pending)`);
                                },
                              })
                            }
                          >
                            <RotateCcw size={15} /> Get cancel · {money(salesPaymentSummary.staffCollectedTotal)}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </section>
                </>
                );
              })()}

              {page === 'Customers' && (
                <CustomersTableView
                  customers={db.customers}
                  sales={db.sales}
                  onEditCustomer={(c) =>
                    confirmBeforeEdit(
                      `Edit customer ${c.name || c.phone}?`,
                      'Are you sure you want to edit this customer record?',
                      c.phone ? `Mobile: ${c.phone}` : undefined,
                      () => openForm('customer', c),
                    )
                  }
                  onViewHistory={(c) => {
                    setEdit(c);
                    setModal('customer-history');
                  }}
                  onDeleteCustomer={(c) =>
                    setConfirmDialog({
                      title: `Delete ${c.phone || c.name}?`,
                      message:
                        'Remove this customer profile from your directory?',
                      tone: 'danger',
                      confirmLabel: 'Delete',
                      onConfirm: () => {
                        mutate((s) => ({
                          ...s,
                          customers: s.customers.filter((x) => x.id !== c.id),
                        }));
                        notify(`${c.phone || c.name} deleted`);
                      },
                    })
                  }
                />
              )}

              {page === 'Suppliers' && !isStaff && (
                <>
                  <div className="toolbar card">
                    <div className="search-box">
                      <Search size={18} />
                      <input
                        placeholder="Search suppliers"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <span className="muted">
                      {db.suppliers.length} profiles
                    </span>
                  </div>
                  <div className="people-grid">
                    {db.suppliers
                      .filter((c) =>
                        (c.name + c.phone)
                          .toLowerCase()
                          .includes(search.toLowerCase()),
                      )
                      .map((c) => (
                        <article className="card person-card" key={c.id}>
                          <div className="person-top">
                            <div className="avatar large">
                              {c.name
                                .split(' ')
                                .map((n: string) => n[0])
                                .slice(0, 2)
                                .join('')}
                            </div>
                            <button
                              className="icon-btn"
                              aria-label="Edit profile"
                              onClick={() =>
                                confirmBeforeEdit(
                                  `Edit supplier ${c.name}?`,
                                  'Are you sure you want to edit this supplier record?',
                                  c.company || undefined,
                                  () => openForm('supplier', c),
                                )
                              }
                            >
                              <MoreHorizontal size={22} />
                            </button>
                          </div>
                          <h3>{c.name}</h3>
                          <p>{c.company}</p>
                          <p>{c.phone}</p>
                          <small>{c.address}</small>
                          <div className="person-stats">
                            <div>
                              <small>Purchases</small>
                              <b>
                                {
                                  db.purchases.filter(
                                    (p) => p.supplier === c.name,
                                  ).length
                                }
                              </b>
                            </div>
                            <div>
                              <small>Outstanding</small>
                              <b>
                                {money(
                                  db.purchases
                                    .filter(
                                      (p) => p.supplier === c.name && p.unpaid,
                                    )
                                    .reduce((a, p) => a + (p.total || 0), 0),
                                )}
                              </b>
                            </div>
                          </div>
                          <div className="manage-actions">
                            <Button
                              variant="outline"
                              onClick={() =>
                                confirmBeforeEdit(
                                  `Edit supplier ${c.name}?`,
                                  'Are you sure you want to edit this supplier record?',
                                  c.company || undefined,
                                  () => openForm('supplier', c),
                                )
                              }
                            >
                              Edit profile
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() => {
                                setEdit(c);
                                setModal('supplier-history');
                              }}
                            >
                              History
                            </Button>
                            <button
                              className="icon-btn"
                              aria-label="Delete profile"
                              onClick={() =>
                                setConfirmDialog({
                                  title: `Delete ${c.name}?`,
                                  message:
                                    'Remove this supplier profile from your directory?',
                                  tone: 'danger',
                                  confirmLabel: 'Delete',
                                  onConfirm: () => {
                                    mutate((s) => ({
                                      ...s,
                                      suppliers: s.suppliers.filter(
                                        (x) => x.id !== c.id,
                                      ),
                                    }));
                                    notify(`${c.name} deleted`);
                                  },
                                })
                              }
                            >
                              <Trash2 size={17} />
                            </button>
                          </div>
                        </article>
                      ))}
                  </div>
                </>
              )}

              {page === 'Purchase Entries' && !isStaff && (
                <PurchaseEntriesView
                  products={db.products}
                  purchases={db.purchases}
                  period={period}
                  setPeriod={setPeriod}
                  startDate={startDate}
                  setStartDate={setStartDate}
                  endDate={endDate}
                  setEndDate={setEndDate}
                  dateMatches={dateMatches}
                  onNewPurchase={() => openForm('purchase')}
                  onTogglePaid={(pur) => {
                    mutate((s) => ({
                      ...s,
                      purchases: s.purchases.map((x) =>
                        x.id === pur.id ? { ...x, unpaid: !x.unpaid } : x,
                      ),
                    }));
                    notify(
                      pur.unpaid
                        ? `${pur.id} marked as Paid`
                        : `${pur.id} marked as Unpaid`,
                    );
                  }}
                  onDeletePurchase={(pur) => {
                    setConfirmDialog({
                      title: `Delete ${pur.id}?`,
                      message: `Remove purchase entry for ${pur.product} (${pur.quantity} pcs)?`,
                      detail:
                        'Stock counts remain unchanged. Adjust stock in Inventory if needed.',
                      confirmLabel: 'Delete entry',
                      tone: 'danger',
                      onConfirm: () => {
                        mutate((s) => ({
                          ...s,
                          purchases: s.purchases.filter((x) => x.id !== pur.id),
                        }));
                        notify(`Deleted ${pur.id}`);
                      },
                    });
                  }}
                />
              )}

              {page === 'Returns & Exchanges' && (
                <>
                  <section className="card return-intro">
                    <RotateCcw size={32} />
                    <h2>A thoughtful second chance.</h2>
                    <p>
                      Find the original invoice by search or date to return or
                      exchange eligible pieces.
                    </p>
                    <div
                      style={{
                        display: 'flex',
                        gap: 10,
                        flexWrap: 'wrap',
                        justifyContent: 'center',
                        alignItems: 'center',
                        width: '100%',
                        marginTop: 12,
                      }}
                    >
                      <div className="search-box" style={{ marginTop: 0, flex: '1 1 260px' }}>
                        <Search size={18} />
                        <input
                          placeholder="Invoice number, customer name, or mobile"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                      </div>
                      {dateFilter}
                    </div>
                  </section>
                  <section className="card section-space">
                    {saleTable(
                      db.sales
                        .filter(
                          (s) =>
                            dateMatches(s.date) &&
                            (s.id + s.customer)
                              .toLowerCase()
                              .includes(search.toLowerCase()),
                        )
                        .slice(0, 50),
                    )}
                  </section>
                  <section className="card transactions-card section-space">
                    <div className="section-head">
                      <div>
                        <h3>Recorded returns</h3>
                        <p>
                          Returns &amp; exchanges for selected date range (
                          {
                            db.returns.filter(
                              (r) =>
                                dateMatches(r.date) &&
                                `${r.invoice} ${r.product} ${r.reason ?? ''}`
                                  .toLowerCase()
                                  .includes(search.toLowerCase()),
                            ).length
                          }{' '}
                          entries)
                        </p>
                      </div>
                    </div>
                    {(() => {
                      const shownReturns = db.returns.filter(
                        (r) =>
                          dateMatches(r.date) &&
                          `${r.invoice} ${r.product} ${r.reason ?? ''}`
                            .toLowerCase()
                            .includes(search.toLowerCase()),
                      );
                      return (
                        <>
                          <div className="table-wrap desktop-table-only">
                            <table>
                              <thead>
                                <tr>
                                  <th>Sl No</th>
                                  <th>Invoice</th>
                                  <th>Date &amp; time</th>
                                  <th>Product</th>
                                  <th>Qty</th>
                                  <th>Reason</th>
                                  <th>Method</th>
                                  <th>Refund</th>
                                  <th>Receipt</th>
                                </tr>
                              </thead>
                              <tbody>
                                {shownReturns.map((r, idx) => (
                                  <tr key={r.id}>
                                    <td className="muted">
                                      <b>{idx + 1}</b>
                                    </td>
                                    <td>
                                      <b>{r.invoice}</b>
                                    </td>
                                    <td>
                                      {new Date(r.date).toLocaleDateString('en-IN', {
                                        day: '2-digit',
                                        month: 'short',
                                      })}
                                      <small>
                                        {new Date(r.date).toLocaleTimeString('en-IN', {
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })}
                                      </small>
                                    </td>
                                    <td>
                                      <b>{r.product}</b>
                                      {r.exchange && (
                                        <small className="green">
                                          Exchanged for {r.exchange}
                                        </small>
                                      )}
                                    </td>
                                    <td>
                                      <span className="badge stock-badge">
                                        {r.qty}
                                      </span>
                                    </td>
                                    <td>{r.reason}</td>
                                    <td>
                                      <span className="payment-tag">
                                        {r.method || 'Cash'}
                                      </span>
                                    </td>
                                    <td>
                                      <b>{money(r.refund)}</b>
                                    </td>
                                    <td><Button variant="outline" onClick={() => setReturnReceipt([r])}><Printer size={14} /> Print</Button></td>
                                  </tr>
                                ))}
                              </tbody>
                              {shownReturns.length > 0 && (
                                <tfoot>
                                  <tr>
                                    <td colSpan={4}>
                                      <b>All total ({shownReturns.length} returns)</b>
                                    </td>
                                    <td>
                                      <b>
                                        {shownReturns.reduce((s, r) => s + r.qty, 0)}
                                      </b>
                                    </td>
                                    <td colSpan={2} />
                                    <td>
                                      <b>
                                        {money(
                                          shownReturns.reduce(
                                            (s, r) => s + (r.refund || 0),
                                            0,
                                          ),
                                        )}
                                      </b>
                                    </td>
                                    <td />
                                  </tr>
                                </tfoot>
                              )}
                            </table>
                          </div>
                          <div className="mobile-cards-only" style={{ padding: '12px 15px' }}>
                            {shownReturns.map((r, idx) => (
                              <div key={r.id} className="mobile-record-card">
                                <div className="mobile-record-top">
                                  <div className="mobile-record-title">
                                    <b>
                                      #{idx + 1} · {r.invoice}
                                    </b>
                                    <span>
                                      {r.product} × {r.qty}
                                    </span>
                                  </div>
                                  <div className="mobile-record-right">
                                    <b>{money(r.refund)}</b>
                                    <span className="badge">{r.reason}</span>
                                    <Button variant="outline" onClick={() => setReturnReceipt([r])}><Printer size={14} /> Print receipt</Button>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                          {!shownReturns.length && (
                            <p className="empty">No returns recorded in this date range.</p>
                          )}
                        </>
                      );
                    })()}
                  </section>
                </>
              )}

              {page === 'Expenses' && !isStaff && (() => {
                const allExpensesSum = db.expenses.reduce(
                  (sum, e) => sum + Number(e.amount || 0),
                  0,
                );
                const allAfterDiscount = db.sales.reduce(
                  (sum, s) => sum + saleAmounts(s, db.products).afterDiscount,
                  0,
                );
                const allGrossProfit = db.sales.reduce(
                  (sum, s) => sum + saleAmounts(s, db.products).profitAmount,
                  0,
                );
                const allSalesAfterExpenses = allAfterDiscount - allExpensesSum;
                const allProfitAfterExpenses = allGrossProfit - allExpensesSum;
                const filteredExpenses = db.expenses
                  .filter(
                    (e) =>
                      dateMatches(e.date, expPeriod, expStartDate, expEndDate) &&
                      `${e.name} ${e.category} ${e.date}`
                        .toLowerCase()
                        .includes(expSearch.toLowerCase()),
                  )
                  .sort((a, b) => String(b.date).localeCompare(String(a.date)));
                const filteredExpenseSum = filteredExpenses.reduce(
                  (sum, e) => sum + Number(e.amount || 0),
                  0,
                );
                return (
                <>
                  <div className="kpi-grid">
                    {kpi(
                      'Recorded expenses',
                      money(filteredExpenseSum),
                      Wallet,
                      `All-time exp: ${money(allExpensesSum)}`,
                      'amber',
                      expPeriod === 'All' ? 'all dates' : 'in selected period',
                    )}
                    {kpi(
                      'Expense entries',
                      String(filteredExpenses.length),
                      Receipt,
                      `Total entries: ${db.expenses.length}`,
                      'green',
                      expPeriod === 'All' ? 'all dates' : 'in selected period',
                    )}
                    {kpi(
                      'After discount sales',
                      money(allSalesAfterExpenses),
                      ShoppingBag,
                      `Sales ${money(allAfterDiscount)} − Exp ${money(allExpensesSum)}`,
                      allSalesAfterExpenses < 0 ? 'red' : 'green',
                      'shop open to current (all-time)',
                    )}
                    {kpi(
                      'Profit',
                      money(allProfitAfterExpenses),
                      ChartNoAxesCombined,
                      `Profit ${money(allGrossProfit)} − Exp ${money(allExpensesSum)}`,
                      allProfitAfterExpenses < 0 ? 'red' : 'green',
                      'shop open to current (all-time)',
                    )}
                  </div>
                  <div className="card toolbar">
                    <div className="search-box">
                      <Search size={18} />
                      <input
                        placeholder="Search expense description or category"
                        value={expSearch}
                        onChange={(e) => setExpSearch(e.target.value)}
                      />
                    </div>
                    <div className="date-control">
                      <select
                        aria-label="Expense date range"
                        value={expPeriod}
                        onChange={(e) => setExpPeriod(e.target.value)}
                      >
                        {[
                          'All',
                          'Today',
                          'Yesterday',
                          'This Week',
                          'This Month',
                          'This Year',
                          'Custom',
                        ].map((s) => (
                          <option key={s} value={s}>
                            {s === 'All' ? 'All dates' : s}
                          </option>
                        ))}
                      </select>
                      {expPeriod === 'Custom' && (
                        <>
                          <input
                            aria-label="Expense start date"
                            type="date"
                            value={expStartDate}
                            onChange={(e) => setExpStartDate(e.target.value)}
                          />
                          <input
                            aria-label="Expense end date"
                            type="date"
                            value={expEndDate}
                            onChange={(e) => setExpEndDate(e.target.value)}
                          />
                        </>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      disabled={!filteredExpenses.length}
                      onClick={() =>
                        csv(
                          filteredExpenses.map((e, idx) => ({
                            Sl_No: idx + 1,
                            Description: e.name,
                            Category: e.category,
                            Date: e.date,
                            Amount: Number(e.amount || 0),
                          })),
                          'expenses.csv',
                        )
                      }
                    >
                      <Download size={16} /> Export
                    </Button>
                  </div>
                  <section className="card transactions-card">
                    <div className="section-head">
                      <div>
                        <h3>Expenses Table</h3>
                        <p>
                          Recorded operating expenses ({filteredExpenses.length}{' '}
                          {filteredExpenses.length === 1 ? 'entry' : 'entries'})
                        </p>
                      </div>
                    </div>
                    <div className="table-wrap desktop-table-only">
                      <table>
                        <thead>
                          <tr>
                            <th>Sl No</th>
                            <th>Description</th>
                            <th>Category</th>
                            <th>Date</th>
                            <th>Amount</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredExpenses.map((e, idx) => (
                            <tr key={e.id}>
                              <td className="muted">
                                <b>{idx + 1}</b>
                              </td>
                              <td>
                                <b>{e.name}</b>
                              </td>
                              <td>
                                <span className="payment-tag">{e.category}</span>
                              </td>
                              <td>{e.date}</td>
                              <td>
                                <b>{money(Number(e.amount))}</b>
                              </td>
                              <td>
                                <div className="size-row-actions">
                                  <Button
                                    variant="outline"
                                    onClick={() =>
                                      confirmBeforeEdit(
                                        `Edit expense "${e.name}"?`,
                                        'Are you sure you want to edit this expense entry?',
                                        `${money(Number(e.amount))} · ${e.category}`,
                                        () => openForm('expense', e),
                                      )
                                    }
                                  >
                                    Edit
                                  </Button>
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    aria-label="Delete expense"
                                    onClick={() =>
                                      setConfirmDialog({
                                        title: 'Delete expense?',
                                        message: `Remove "${e.name}" (${money(Number(e.amount))})?`,
                                        tone: 'danger',
                                        confirmLabel: 'Delete expense',
                                        onConfirm: () => {
                                          mutate((s) => ({
                                            ...s,
                                            expenses: s.expenses.filter(
                                              (x) => x.id !== e.id,
                                            ),
                                          }));
                                          notify('Expense deleted');
                                        },
                                      })
                                    }
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        {filteredExpenses.length > 0 && (
                          <tfoot>
                            <tr>
                              <td colSpan={4}>
                                <b>
                                  All total ({filteredExpenses.length}{' '}
                                  {filteredExpenses.length === 1
                                    ? 'entry'
                                    : 'entries'}
                                  )
                                </b>
                              </td>
                              <td>
                                <b>{money(filteredExpenseSum)}</b>
                              </td>
                              <td />
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>
                    <div
                      className="mobile-cards-only"
                      style={{ padding: '12px 15px' }}
                    >
                      {filteredExpenses.map((e, idx) => (
                        <div key={e.id} className="mobile-record-card">
                          <div className="mobile-record-top">
                            <div className="mobile-record-title">
                              <b>
                                #{idx + 1} · {e.name}
                              </b>
                              <span>
                                {e.category} · {e.date}
                              </span>
                            </div>
                            <div className="mobile-record-right">
                              <b>{money(Number(e.amount))}</b>
                            </div>
                          </div>
                          <div className="size-row-actions" style={{ marginTop: 8 }}>
                            <Button
                              variant="outline"
                              onClick={() =>
                                confirmBeforeEdit(
                                  `Edit expense "${e.name}"?`,
                                  'Are you sure you want to edit this expense entry?',
                                  `${money(Number(e.amount))} · ${e.category}`,
                                  () => openForm('expense', e),
                                )
                              }
                            >
                              Edit
                            </Button>
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label="Delete expense"
                              onClick={() =>
                                setConfirmDialog({
                                  title: 'Delete expense?',
                                  message: `Remove "${e.name}" (${money(Number(e.amount))})?`,
                                  tone: 'danger',
                                  confirmLabel: 'Delete expense',
                                  onConfirm: () => {
                                    mutate((s) => ({
                                      ...s,
                                      expenses: s.expenses.filter(
                                        (x) => x.id !== e.id,
                                      ),
                                    }));
                                    notify('Expense deleted');
                                  },
                                })
                              }
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    {!filteredExpenses.length && (
                      <div className="empty">
                        <Wallet size={36} />
                        <h3>No expenses in this period</h3>
                        <p>Add an expense or switch date filter to All dates.</p>
                      </div>
                    )}
                  </section>
                </>
                );
              })()}

              {page === 'Product Verified' && !isStaff && (
                <ProductVerifiedView
                  ownerId={activeOwnerId}
                  ownerName={currentOwner?.name ?? 'Store Owner'}
                  products={db.products}
                  sales={db.sales}
                  purchases={db.purchases}
                  returns={db.returns}
                  onNotify={notify}
                />
              )}

              {page === 'Reports' && !isStaff && (
                <>
                  <div className="kpi-grid five">
                    {kpi(
                      'Purchase amount',
                      money(salesPurchaseAmount),
                      Boxes,
                      purchaseEntriesSum > 0
                        ? `Stock bills ${money(purchaseEntriesSum)}`
                        : `${soldUnitsCount} pcs sold cost`,
                      'amber',
                    )}
                    {kpi(
                      '1. Total MRP',
                      money(salesMrp),
                      ShoppingBag,
                      `${activeSales.length} active${sales.length > activeSales.length ? ` · ${sales.length - activeSales.length} returned` : ''}`,
                    )}
                    {kpi(
                      '2. Total discount',
                      money(salesDiscount),
                      RotateCcw,
                      'MRP to sale savings',
                      'amber',
                    )}
                    {kpi(
                      '3. After discount sale amount',
                      money(salesAfterDiscount),
                      ChartNoAxesCombined,
                      refunds > 0
                        ? `Returns refunded ${money(refunds)}`
                        : 'Net billed after discount',
                    )}
                    {kpi(
                      'Estimated net profit',
                      money(profit - expense),
                      Wallet,
                      `${activeSales.length} active invoices`,
                      'blue',
                    )}
                  </div>
                  <ThreePriceReportTables
                    products={db.products}
                    sales={sales}
                    returns={filteredReturns}
                    period={period}
                    setPeriod={setPeriod}
                    startDate={startDate}
                    setStartDate={setStartDate}
                    endDate={endDate}
                    setEndDate={setEndDate}
                    onSelectSale={(s) => {
                      setInvoice(s);
                      setModal('invoice');
                    }}
                  />
                  <div className="report-grid section-space">
                    <section className="card">
                      <div className="section-head">
                        <h3>Daily revenue</h3>
                      </div>
                      <div className="chart">
                        <ResponsiveContainer>
                          <BarChart data={chart}>
                            <CartesianGrid
                              vertical={false}
                              stroke="var(--border)"
                            />
                            <XAxis dataKey="name" />
                            <YAxis
                              tickFormatter={(v) => `${v / 1000}k`}
                              width={45}
                            />
                            <Tooltip formatter={(v: number) => money(v)} />
                            <Bar
                              dataKey="sales"
                              fill="#059669"
                              radius={[5, 5, 0, 0]}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </section>
                    <section className="card">
                      <div className="section-head">
                        <h3>Category performance</h3>
                      </div>
                      <div className="chart">
                        <ResponsiveContainer>
                          <BarChart
                            layout="vertical"
                            data={dedupeCategories(db.products.map((p) => p.category))
                              .map((c) => ({
                                name: c,
                                total: sales.reduce(
                                  (a, s) =>
                                    a +
                                    s.items
                                      .filter(
                                        (l) =>
                                          normalizeCatalogLabel(l.product.category) ===
                                          normalizeCatalogLabel(c),
                                      )
                                      .reduce(
                                        (n, l) => n + l.product.price * l.qty,
                                        0,
                                      ),
                                  0,
                                ),
                              }))
                              .filter((c) => c.total)
                              .slice(0, 7)}
                          >
                            <XAxis type="number" hide />
                            <YAxis
                              dataKey="name"
                              type="category"
                              width={100}
                              tick={{ fontSize: 12 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip formatter={(v: number) => money(v)} />
                            <Bar
                              dataKey="total"
                              fill="#74c9a7"
                              radius={[0, 5, 5, 0]}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </section>
                    <section className="card">
                      <div className="section-head">
                        <h3>Monthly sales</h3>
                      </div>
                      <div className="chart">
                        <ResponsiveContainer>
                          <AreaChart
                            data={Array.from({ length: 12 }, (_, i) => ({
                              name: new Date(
                                new Date().getFullYear(),
                                i,
                              ).toLocaleString('en', { month: 'short' }),
                              sales: sales
                                .filter(
                                  (s) => new Date(s.date).getMonth() === i,
                                )
                                .reduce((a, s) => a + s.total, 0),
                            }))}
                          >
                            <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                            <YAxis width={45} />
                            <Tooltip />
                            <Area
                              dataKey="sales"
                              stroke="#059669"
                              fill="#c9eddf"
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </section>
                    <section className="card">
                      <div className="section-head">
                        <h3>Product performance</h3>
                      </div>
                      <div className="record-list">
                        {best.map((p) => (
                          <div key={p.id}>
                            <b>{p.name}</b>
                            <span>{p.sold} sold</span>
                            <b>{money(p.sold * p.price)}</b>
                          </div>
                        ))}
                        <div>
                          <b>Slow-moving variants</b>
                          <span>
                            {
                              db.products.filter(
                                (p) =>
                                  !sales.some((s) =>
                                    s.items.some((l) => l.product.id === p.id),
                                  ),
                              ).length
                            }
                          </span>
                        </div>
                        <div>
                          <b>Stock valuation (cost)</b>
                          <b>
                            {money(
                              db.products.reduce(
                                (a, p) => a + p.cost * p.stock,
                                0,
                              ),
                            )}
                          </b>
                        </div>
                      </div>
                    </section>
                  </div>
                </>
              )}

              {(page === 'Staff & Attendance' || page === 'Attendance') && (
                <StaffAttendanceView
                  db={db}
                  isOwner={!isStaff}
                  currentStaff={currentStaff}
                  nowMs={nowMs}
                  onAddStaff={() => openForm('staff')}
                  onEditStaff={(s) =>
                    confirmBeforeEdit(
                      `Edit staff ${s.name}?`,
                      'Are you sure you want to edit this staff profile?',
                      `${s.code} · ${s.phone}`,
                      () => openForm('staff', s),
                    )
                  }
                  onDeleteStaff={(st) =>
                    setConfirmDialog({
                      title: `Remove ${st.name}?`,
                      message: `Remove staff member ${st.name} (${st.code}) from Staff & Attendance?`,
                      tone: 'danger',
                      confirmLabel: 'Remove staff',
                      onConfirm: () => {
                        mutate((s) => ({
                          ...s,
                          staff: s.staff.filter((x) => x.id !== st.id),
                          attendance: s.attendance.filter(
                            (a) => a.staffId !== st.id,
                          ),
                        }));
                        if (isSupabaseConfigured() && sbToken && activeOwnerId) {
                          void deleteStaffFromSupabase(activeOwnerId, st.id, sbToken);
                        }
                        notify(`${st.name} removed`);
                      },
                    })
                  }
                  onResetFace={(st) => {
                    mutate((s) => ({
                      ...s,
                      staff: s.staff.map((x) =>
                        x.id === st.id
                          ? {
                              ...x,
                              faceEnrolled: false,
                              credentialId: undefined,
                              enrolledMode: undefined,
                            }
                          : x,
                      ),
                    }));
                    notify(`Face ID reset for ${st.name}`);
                  }}
                  onFaceCheckIn={handleFaceIdCheckIn}
                  onCheckOut={handleCheckOut}
                  onSimulateExpiry={handleSimulateFiveHourExpiry}
                  dailyCode={activeDailyCode}
                  onCopyDailyCode={handleCopyDailyCode}
                  onRegenerateDailyCode={handleRegenerateDailyCode}
                  onRegisterStaffWithFace={() => setOwnerRegisterStaffOpen(true)}
                />
              )}

              {page === 'Settings' && !isStaff && (
                <form
                  className="settings-layout"
                  onSubmit={(e) => {
                    e.preventDefault();
                    notify('Store settings saved on this device');
                  }}
                >
                  <section className="card settings-card">
                    <h3>Make it your own.</h3>
                    <p className="muted">
                      Your store’s identity, on every screen and every invoice.
                    </p>
                    <div className="form-grid">
                      {(
                        [
                          ['name', 'Shop name'],
                          ['address', 'Shop address'],
                          ['phone', 'Phone number'],
                          ['prefix', 'Invoice prefix'],
                          ['upi', 'UPI ID'],
                          ['policy', 'Return policy'],
                        ] as const
                      ).map(([key, label]) => (
                        <label key={key}>
                          {label}
                          <input
                            value={db.settings[key]}
                            onChange={(e) =>
                              mutate((s) => ({
                                ...s,
                                settings: {
                                  ...s.settings,
                                  [key]: e.target.value,
                                },
                              }))
                            }
                          />
                        </label>
                      ))}
                      <label>
                        Permanent Owner Secret Code (quick login)
                        <input
                          type="password"
                          minLength={4}
                          placeholder="Min 4 digits/chars (e.g. 2580)"
                          value={db.settings.ownerSecretCode || ''}
                          onChange={(e) =>
                            syncOwnerSecretCode(e.target.value, false)
                          }
                          onBlur={(e) => {
                            if (e.target.value.trim().length >= 4) {
                              syncOwnerSecretCode(e.target.value, true);
                            }
                          }}
                        />
                      </label>
                      <label>
                        Next invoice number
                        <input
                          type="number"
                          min="1"
                          value={db.sequence}
                          onChange={(e) =>
                            mutate((s) => ({
                              ...s,
                              sequence: Math.max(1, Number(e.target.value)),
                            }))
                          }
                        />
                      </label>
                      <label>
                        Brand accent
                        <input
                          type="color"
                          value={db.settings.accent}
                          onChange={(e) =>
                            mutate((s) => ({
                              ...s,
                              settings: {
                                ...s.settings,
                                accent: e.target.value,
                              },
                            }))
                          }
                        />
                      </label>
                      <label>
                        Appearance
                        <select
                          value={db.settings.theme}
                          onChange={(e) =>
                            mutate((s) => ({
                              ...s,
                              settings: {
                                ...s.settings,
                                theme: e.target.value,
                              },
                            }))
                          }
                        >
                          <option value="light">Light</option>
                          <option value="dark">Dark</option>
                          <option value="system">System</option>
                        </select>
                      </label>
                      <label>
                        Invoice size
                        <select
                          value={db.settings.printer}
                          onChange={(e) =>
                            mutate((s) => ({
                              ...s,
                              settings: {
                                ...s.settings,
                                printer: e.target.value,
                              },
                            }))
                          }
                        >
                          <option>58mm</option>
                          <option>80mm</option>
                          <option value="TVS RP 3230">TVS RP 3230 · 80 mm receipt roll</option>
                          <option>A4</option>
                        </select>
                      </label>
                      <label>
                        Shop logo
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              const r = new FileReader();
                              r.onload = () =>
                                mutate((s) => ({
                                  ...s,
                                  settings: {
                                    ...s.settings,
                                    logo: String(r.result),
                                  },
                                }));
                              r.readAsDataURL(f);
                            }
                          }}
                        />
                      </label>
                    </div>
                    <Button type="submit">
                      <Check size={17} /> Save settings
                    </Button>
                  </section>
                  <section className="card settings-card">
                    <h3>Your data, in your hands.</h3>
                    <p className="muted">
                      All store data is saved in this browser. Export backups
                      regularly.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        download(
                          'urban-pos-backup.json',
                          JSON.stringify(db, null, 2),
                          'application/json',
                        )
                      }
                    >
                      <Download size={17} /> Export JSON backup
                    </Button>
                    <label className="file-label">
                      Restore backup
                      <input
                        type="file"
                        accept="application/json"
                        onChange={async (e) => {
                          try {
                            const value = JSON.parse(
                              await e.target.files![0].text(),
                            );
                            if (
                              !Array.isArray(value.products) ||
                              !Array.isArray(value.sales) ||
                              !value.settings ||
                              !Array.isArray(value.customers) ||
                              !Array.isArray(value.held) ||
                              !value.sequence
                            )
                              throw Error();
                            setConfirmDialog({
                              title: 'Restore backup?',
                              message:
                                'Replace your current store data with this JSON backup file?',
                              tone: 'warn',
                              confirmLabel: 'Restore backup',
                              onConfirm: () => {
                                setDb({ ...seed(), ...value });
                                setCart([]);
                                notify('Backup restored');
                              },
                            });
                          } catch {
                            notify(
                              'Invalid backup. Choose a Kyntrix POS JSON export.',
                            );
                          }
                        }}
                      />
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={async () => {
                        if (!isSupabaseConfigured()) {
                          return notify(
                            'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env and restart Vite.',
                          );
                        }
                        if (!sbToken || !activeOwnerId) {
                          const probe = await testSupabaseConnection();
                          return notify(
                            probe.ok
                              ? 'Supabase reachable — Sign Out and Sign In with your Supabase Owner account to sync.'
                              : probe.message,
                          );
                        }
                        try {
                          const pulled = await pullFromSupabase(
                            activeOwnerId,
                            sbToken,
                          );
                          notify(
                            pulled
                              ? 'Loaded the latest store data from Supabase'
                              : 'Cloud loaded successfully. No records were found for this Owner account.',
                          );
                        } catch (ex: any) {
                          notify(ex?.message || 'Supabase sync failed');
                        }
                      }}
                    >
                      <RefreshCw size={17} /> Sync with Supabase
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      onClick={() =>
                        setConfirmDialog({
                          title: 'Clear all store data?',
                          message:
                            'All local products, sales, customers, and staff records will be cleared.',
                          detail:
                            'Only your Owner login remains. This cannot be undone.',
                          tone: 'danger',
                          confirmLabel: 'Clear all data',
                          onConfirm: () => {
                            clearCloudDirtyOwner();
                            setDb(seed());
                            setCart([]);
                            notify('All store records cleared');
                          },
                        })
                      }
                    >
                      <RotateCcw size={17} /> Clear all store data
                    </Button>
                    <div className="info-note">
                      {isSupabaseConfigured()
                        ? sbToken
                          ? cloudStatus === 'ready'
                            ? 'Cloud data loaded · automatic sync active.'
                            : cloudStatus === 'loading'
                              ? 'Loading your cloud records...'
                              : cloudError || 'Cloud data is not loaded. Retry cloud load before making changes.'
                          : 'Supabase env detected · Sign out and Sign in via Supabase Auth to activate DB sync.'
                        : 'Local store workspace · Set VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY in .env and restart Vite.'}
                    </div>
                  </section>
                </form>
              )}

              {page === 'Profile' && (
                <ProfileSection
                  db={db}
                  isStaff={isStaff}
                  canSwitchToOwner={ownerSessionUnlocked}
                  currentStaff={currentStaff}
                  currentOwner={currentOwner}
                  activeShift={activeShift}
                  nowMs={nowMs}
                  onReEnrollStaffFace={handleProfileReEnrollFace}
                  onResetStaffFace={handleProfileResetFace}
                  onSwitchRole={() => {
                    if (isStaff) {
                      setOwnerSecretPrompt(true);
                    } else {
                      if (!db.staff.some((s) => s.active)) {
                        setPage('Staff & Attendance');
                        return notify('Add a staff member first to open Staff App');
                      }
                      setRole('Staff');
                      setPage('Dashboard');
                    }
                  }}
                  onOpenStaffAttendance={() => setPage('Staff & Attendance')}
                  onSignOut={() => {
                    setSbToken('');
                    setOwnerSessionUnlocked(false);
                    setLogged(false);
                    setPage('Dashboard');
                  }}
                />
              )}

              {page === 'More' && (
                <div className="more-grid">
                  {(isStaff
                    ? staffMoreModules
                    : ownerVisibleModules.filter(
                        ([n]) =>
                          ![
                            'Dashboard',
                            'New Billing',
                            'Inventory',
                            'Reports',
                          ].includes(n),
                      )
                  ).map(([n, Icon]) => (
                    <button
                      className="card"
                      key={n}
                      onClick={() => setPage(n)}
                    >
                      <Icon size={23} />
                      <span>{n === 'Inventory' ? 'Stock' : n}</span>
                      <ChevronRight size={18} />
                    </button>
                  ))}
                  {!isStaff && (
                    <button
                      className="card"
                      onClick={() => setPage('Profile')}
                    >
                      <User size={23} />
                      <span>Profile</span>
                      <ChevronRight size={18} />
                    </button>
                  )}
                </div>
              )}

              <footer className="app-footer">
                <span>
                  Kyntrix POS ·{' '}
                  {isStaff
                    ? 'Staff mobile POS · 5h Face ID attendance'
                    : 'Owner laptop & mobile workspace'}
                </span>
                <span>● Kyntrix POS workspace</span>
              </footer>
            </>
          )}
        </main>
      </div>

      {(!isStaff || activeShift) && (
        <nav className="bottom-nav">
          {visibleBottomNav.map(([n, Icon, label]: any) => (
            <button
              key={n}
              className={`${page === n ? 'active' : ''} ${n === 'New Billing' ? 'primary-nav' : ''}`}
              onClick={() => setPage(n)}
            >
              <Icon size={21} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      )}

      {toast && (
        <div role="status" className="toast">
          <CheckCircle2 size={19} />
          {toast}
        </div>
      )}

      {mobileCart && (
        <Modal title="Current bill" onClose={() => setMobileCart(false)}>
          <div className="mobile-cart-content">{cartPanel}</div>
        </Modal>
      )}

      {modal === 'checkout' && (
        <Modal
          title="A great choice. Let’s wrap it up."
          onClose={() => setModal('')}
          wide
        >
          <div className="checkout-grid">
            <div>
              <div className="checkout-total">
                <small>TOTAL PAYABLE</small>
                <strong>{money(total.total)}</strong>
                <p>
                  {count} pieces ·{' '}
                  {customerPhone.trim() || customer}
                </p>
              </div>
              <div className="checkout-phone-card">
                <label>
                  Customer mobile number * (only required field)
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    autoFocus={!isValidMobile(customerPhone)}
                    className={
                      !isValidMobile(customerPhone)
                        ? 'input-limit-error'
                        : undefined
                    }
                    placeholder="Enter 10-digit mobile number"
                    maxLength={15}
                    value={customerPhone}
                    onChange={(e) => handleCustomerPhoneChange(e.target.value)}
                  />
                </label>
                {!isValidMobile(customerPhone) ? (
                  <small className="amber">
                    Enter 10-digit mobile number to complete sale (auto-saves to Customers)
                  </small>
                ) : (
                  <small className="green">
                    {db.customers.some(
                      (c) =>
                        normDigits(c.phone || '') === normDigits(customerPhone),
                    )
                      ? `Linked to customer: ${customer}`
                      : 'New customer mobile — will save automatically in Customers table'}
                  </small>
                )}
              </div>
              <div className="payment-options">
                {['Cash', 'UPI', 'Card', 'Split', 'Credit'].map((p) => (
                  <button
                    className={payment === p ? 'selected' : ''}
                    key={p}
                    onClick={() => setPayment(p)}
                  >
                    <Wallet size={20} />
                    {p}
                    {payment === p && <Check size={16} />}
                  </button>
                ))}
              </div>
              {payment === 'Cash' && (
                <>
                  <label>
                    Amount received
                    <input
                      type="number"
                      inputMode="decimal"
                      autoFocus={isValidMobile(customerPhone)}
                      value={received}
                      onChange={(e) => setReceived(e.target.value)}
                    />
                  </label>
                  <div className="quick-cash">
                    {[
                      total.total,
                      Math.ceil(total.total / 500) * 500,
                      Math.ceil(total.total / 1000) * 1000,
                    ].map((v, i) => (
                      <Button
                        variant="outline"
                        key={i}
                        onClick={() => setReceived(String(v))}
                      >
                        {money(v)}
                      </Button>
                    ))}
                  </div>
                  <p>
                    Change:{' '}
                    <b>{money(Math.max(0, Number(received) - total.total))}</b>
                  </p>
                </>
              )}
              {payment === 'UPI' && (
                <div className="upi-preview">
                  {qrs.upi && <img src={qrs.upi} alt="UPI payment QR" />}
                  <b>{db.settings.upi}</b>
                  <p>
                    Check payment manually in your UPI app before recording.
                  </p>
                </div>
              )}
              {payment === 'Split' && (
                <>
                  <label>
                    Cash portion
                    <input
                      type="number"
                      inputMode="decimal"
                      value={split}
                      onChange={(e) => setSplit(e.target.value)}
                    />
                  </label>
                  <p>
                    Card / UPI portion:{' '}
                    {money(Math.max(0, total.total - Number(split)))}
                  </p>
                </>
              )}
              {payment === 'Credit' && (
                <label>
                  Customer
                  <select
                    value={customer}
                    onChange={(e) => selectCustomerByName(e.target.value)}
                  >
                    <option>Walk-in customer</option>
                    {db.customers.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.phone && c.name !== c.phone ? `${c.name} (${c.phone})` : c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {payment === 'Card' && (
                <div className="info-note">
                  Process the payment on your card terminal and confirm it
                  manually before recording this sale.
                </div>
              )}
            </div>
            <div className="checkout-summary">
              <h3>Bill summary</h3>
              {cart.map((l) => {
                const la = lineAmounts(l);
                return (
                  <div className="summary-line" key={l.product.id}>
                    <span>
                      {l.qty} × {l.product.name}
                      <small>
                        {l.product.size} · MRP {money(la.mrp)} · Disc −
                        {money(la.discount)}
                      </small>
                    </span>
                    <b>{money(la.afterDiscount)}</b>
                  </div>
                );
              })}
              <hr />
              <div className="summary-line">
                <span>Add discount (Staff)</span>
                <div className="discount-input">
                  <select
                    aria-label="Checkout discount type"
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value)}
                  >
                    <option>₹</option>
                    <option>%</option>
                  </select>
                  <input
                    aria-label="Checkout discount amount"
                    className={
                      staffDiscountBlocked ? 'input-limit-error' : undefined
                    }
                    type="number"
                    inputMode="decimal"
                    min="0"
                    placeholder="Amt"
                    value={discount ? discount : ''}
                    onChange={(e) => {
                      const rawInput = e.target.value;
                      const next =
                        rawInput === '' ? 0 : Math.max(0, Number(rawInput));
                      const nextBill =
                        discountType === '%'
                          ? (raw.net * Math.min(next, 100)) / 100
                          : next;
                      if (isStaff) {
                        const res = validateStaffDiscount(cartForLimit, nextBill);
                        if (!res.allowed && res.warning) notify(res.warning);
                      }
                      setDiscount(next);
                    }}
                  />
                </div>
              </div>
              {!discountCheck.allowed && isStaff && (
                <div className="discount-warning-box" role="alert">
                  <AlertTriangle size={14} />
                  <span>{discountCheck.warning}</span>
                </div>
              )}
              {!discountCheck.allowed && !isStaff && hasAnyMaxDiscountCap && (
                <div className="discount-warning-box soft" role="status">
                  <AlertTriangle size={14} />
                  <span>
                    Exceeds staff limit ({money(discountCheck.maxAllowed)}) ·
                    Owner override active.
                  </span>
                </div>
              )}
              <div className="summary-line">
                <span>1. Total MRP</span>
                <b>{money(total.mrpTotal)}</b>
              </div>
              <div className="summary-line">
                <span>2. Total discounts</span>
                <b className="amber">− {money(total.totalDiscount)}</b>
              </div>
              <div className="summary-line">
                <span>3. After discount sale amount</span>
                <b className="green">{money(total.afterDiscount)}</b>
              </div>
              <div className="summary-line grand">
                <b>Grand total</b>
                <strong>{money(total.total)}</strong>
              </div>
              <Button
                onClick={complete}
                className="pay-now"
                disabled={staffDiscountBlocked}
              >
                <CheckCircle2 size={18} /> Record{' '}
                {payment === 'Credit' ? 'credit sale' : 'payment'} ·{' '}
                {money(total.total)}
              </Button>
              <small className="muted">
                Local payment recording. No real payment is verified
                automatically.
              </small>
            </div>
          </div>
        </Modal>
      )}

      {(modal === 'success' || modal === 'invoice') && invoice && (
        <Modal
          title={
            modal === 'success'
              ? 'Sale recorded. Looking good.'
              : 'Invoice details'
          }
          onClose={() => setModal('')}
        >
          <>
            {modal === 'success' && (
              <div className="success-icon">
                <Check size={30} />
              </div>
            )}
            <div ref={invoicePrintRef}>
              <Invoice sale={invoice} db={db} />
            </div>
            {(() => {
              const activeWaPhone =
                waPhoneOverride !== null
                  ? waPhoneOverride
                  : resolveSalePhone(invoice, db.customers);
              return (
                <div className="invoice-send-panel">
                  <label className="invoice-wa-box">
                    <span>
                      <Phone size={13} /> Customer mobile (WhatsApp)
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      placeholder="10-digit mobile number"
                      value={activeWaPhone}
                      onChange={(e) => setWaPhoneOverride(e.target.value)}
                    />
                  </label>
                  <div className="invoice-actions invoice-actions-two">
                    <Button
                      variant="outline"
                      onClick={() =>
                        printElement(invoicePrintRef.current, {
                          title: invoice.id,
                          extraCss: buildInvoicePrintCss(db.settings.printer),
                        })
                      }
                    >
                      <Printer size={16} /> Print
                    </Button>
                    <Button
                      className="wa-send-btn"
                      onClick={() => {
                        const text = buildWhatsAppReceiptText(
                          invoice,
                          db.settings,
                          saleAmounts(invoice),
                        );
                        const waUrl = buildWhatsAppSendUrl(
                          activeWaPhone,
                          text,
                        );
                        if (!waUrl) {
                          return notify(
                            'Enter a valid 10-digit customer mobile number for WhatsApp',
                          );
                        }
                        window.open(waUrl, '_blank', 'noopener,noreferrer');
                        notify(`Opening WhatsApp for ${activeWaPhone.trim()}`);
                      }}
                    >
                      <MessageCircle size={16} /> WhatsApp
                    </Button>
                  </div>
                </div>
              );
            })()}
            {modal === 'success' ? (
              <Button
                className="full"
                onClick={() => {
                  setModal('');
                  setPage('New Billing');
                }}
              >
                <Plus size={17} /> Start a new sale
              </Button>
            ) : (
              <Button
                className="full"
                variant="outline"
                onClick={() => {
                  setEdit(invoice);
                  setModal('return');
                }}
              >
                <RotateCcw size={16} /> Return or exchange
              </Button>
            )}
          </>
        </Modal>
      )}

      {modal === 'scanner' && (
        <Modal title="Scan a product" onClose={() => setModal('')}>
          <div className="scanner">
            <video ref={video} autoPlay muted playsInline />
            <div className="scan-frame" />
            <p>Position a QR code or barcode inside the frame</p>
          </div>
          {scanError && (
            <p role="alert" className="info-note">
              {scanError}
            </p>
          )}
          <div className="toolbar">
            <Button
              variant="outline"
              onClick={() => {
                cameraIndex.current++;
                setModal('');
                setTimeout(() => setModal('scanner'), 100);
              }}
            >
              <RefreshCw size={16} /> Switch camera
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  const stream = video.current?.srcObject as MediaStream;
                  if (!stream) throw Error();
                  await stream.getVideoTracks()[0].applyConstraints({
                    advanced: [{ torch: true } as any],
                  });
                  notify('Flashlight enabled');
                } catch {
                  notify('Flashlight is not supported by this camera');
                }
              }}
            >
              <Flashlight size={16} /> Light
            </Button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              scan(String(new FormData(e.currentTarget).get('sku')));
            }}
          >
            <label>
              Or enter a SKU
              <input
                name="sku"
                placeholder="e.g. URB-0001"
                required
              />
            </label>
            <Button type="submit" className="full">
              Find & add product
            </Button>
          </form>
        </Modal>
      )}

      {modal === 'held' && (
        <Modal title="Held bills" onClose={() => setModal('')}>
          <div className="record-list">
            {db.held.map((h) => (
              <div key={h.id}>
                <div>
                  <b>{h.customer}</b>
                  <small>{h.items.reduce((a, l) => a + l.qty, 0)} items</small>
                </div>
                <Button
                  onClick={() => {
                    if (cart.length)
                      return notify('Hold or clear the current bill first');
                    setCart(
                      h.items.map((l) => ({
                        ...l,
                        product:
                          db.products.find((p) => p.id === l.product.id) ||
                          l.product,
                      })),
                    );
                    selectCustomerByName(h.customer);
                    mutate((s) => ({
                      ...s,
                      held: s.held.filter((x) => x.id !== h.id),
                    }));
                    setModal('');
                  }}
                >
                  <Play size={15} /> Resume
                </Button>
                <button
                  className="icon-btn"
                  aria-label="Delete held bill"
                  onClick={() =>
                    setConfirmDialog({
                      title: 'Delete held bill?',
                      message: `Discard held bill for ${h.customer}?`,
                      tone: 'danger',
                      confirmLabel: 'Delete held bill',
                      onConfirm: () => {
                        mutate((s) => ({
                          ...s,
                          held: s.held.filter((x) => x.id !== h.id),
                        }));
                        notify('Held bill removed');
                      },
                    })
                  }
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            {!db.held.length && (
              <p className="empty">
                No held bills. Press F6 to hold your current sale.
              </p>
            )}
          </div>
        </Modal>
      )}

      {modal === 'prior-uncollected' && (() => {
        const activeEarlierDays = priorUncollectedDays;
        const firstDay = collectDayTarget
          ? (activeEarlierDays.find((d) => d.dateKey === collectDayTarget.dateKey) ?? activeEarlierDays[0])
          : activeEarlierDays[0];
        if (!firstDay) return null;
        return (
          <Modal
            title={`Pending Payment from ${firstDay.label}`}
            onClose={() => {
              setCollectDayTarget(null);
              setModal('');
            }}
          >
            <div className="collect-modal-body">
              <div className="prior-uncollected-alert" role="alert">
                <AlertTriangle size={20} />
                <div>
                  <b>Please collect {firstDay.label} amount first</b>
                  <p>
                    Today is {localDateKey().split('-').reverse().join('/')}, and{' '}
                    <b>{firstDay.label}</b> still has uncollected Staff payment of{' '}
                    <b>{money(firstDay.totalAmount)}</b> ({firstDay.billCount}{' '}
                    {firstDay.billCount === 1 ? 'bill' : 'bills'}).
                  </p>
                </div>
              </div>

              <div className="prior-day-list">
                {activeEarlierDays.map((d) => (
                  <div key={d.dateKey} className="prior-day-row">
                    <div>
                      <b>{d.label}</b>
                      <small className="muted">
                        {d.billCount} {d.billCount === 1 ? 'bill' : 'bills'} · Cash{' '}
                        {money(d.cashAmount)} · UPI {money(d.upiAmount)}
                      </small>
                    </div>
                    <div className="prior-day-right">
                      <strong className="green">{money(d.totalAmount)}</strong>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setCollectDayTarget(d);
                          setCollectMode('All');
                          setCollectNote('');
                          setModal('collect-payment');
                        }}
                      >
                        Get payment
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="confirm-actions">
                <Button
                  variant="outline"
                  onClick={() => {
                    setPeriod('Custom');
                    setStartDate(firstDay.dateKey);
                    setEndDate(firstDay.dateKey);
                    setPayFilter('All payments');
                    setPage('Sales History');
                    setCollectDayTarget(null);
                    setModal('');
                  }}
                >
                  View {firstDay.label} bills
                </Button>
                <Button
                  onClick={() => {
                    setCollectDayTarget(firstDay);
                    setCollectMode('All');
                    setCollectNote('');
                    setModal('collect-payment');
                  }}
                >
                  <Wallet size={16} /> Collect {firstDay.label} · {money(firstDay.totalAmount)}
                </Button>
              </div>
              <button
                type="button"
                className="text-button auth-switch-link"
                onClick={() => {
                  setCollectDayTarget(null);
                  setModal('collect-payment');
                }}
              >
                Skip reminder &amp; collect {period} anyway →
              </button>
            </div>
          </Modal>
        );
      })()}

      {modal === 'collect-payment' && (() => {
        const scopedDay = collectDayTarget;
        const targetIds = scopedDay
          ? collectMode === 'Cash'
            ? scopedDay.cashSaleIds
            : collectMode === 'UPI'
              ? scopedDay.upiSaleIds
              : scopedDay.saleIds
          : collectMode === 'Cash'
            ? salesPaymentSummary.pendingCashSaleIds
            : collectMode === 'UPI'
              ? salesPaymentSummary.pendingUpiSaleIds
              : salesPaymentSummary.pendingAllSaleIds;
        const allPendingAmt = scopedDay
          ? scopedDay.totalAmount
          : salesPaymentSummary.staffPendingTotal;
        const cashPendingAmt = scopedDay
          ? scopedDay.cashAmount
          : salesPaymentSummary.staffPendingCash;
        const upiPendingAmt = scopedDay
          ? scopedDay.upiAmount
          : salesPaymentSummary.staffPendingUpi;
        const collectAmt =
          collectMode === 'Cash'
            ? cashPendingAmt
            : collectMode === 'UPI'
              ? upiPendingAmt
              : allPendingAmt;
        const targetLabel = scopedDay ? scopedDay.label : `${period} · ${payFilter}`;
        return (
          <Modal
            title={
              scopedDay
                ? `Collect ${scopedDay.label} (Staff → Owner)`
                : 'Collect payment (Staff → Owner)'
            }
            onClose={() => {
              setCollectDayTarget(null);
              setModal('');
            }}
          >
            <div className="collect-modal-body">
              <p className="muted">
                Record Cash and UPI sales amounts handed over from Staff to Owner for ({targetLabel}).
              </p>
              <div className="collect-mode-tabs" role="tablist" aria-label="Collection mode">
                {(
                  [
                    ['All', `All pending · ${money(allPendingAmt)}`, allPendingAmt],
                    ['Cash', `Cash · ${money(cashPendingAmt)}`, cashPendingAmt],
                    ['UPI', `UPI · ${money(upiPendingAmt)}`, upiPendingAmt],
                  ] as const
                ).map(([mode, label, amt]) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={amt <= 0}
                    className={collectMode === mode ? 'active' : ''}
                    onClick={() => setCollectMode(mode)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="collect-amount-box">
                <span>Amount collecting from Staff</span>
                <strong className="green">{money(collectAmt)}</strong>
                <small className="muted">
                  Covers {targetIds.length} {targetIds.length === 1 ? 'invoice' : 'invoices'}
                </small>
              </div>
              <label>
                Collection note (optional)
                <input
                  value={collectNote}
                  onChange={(e) => setCollectNote(e.target.value)}
                  placeholder="e.g. Cash received & UPI verified"
                />
              </label>
              <div className="confirm-actions">
                <Button
                  variant="outline"
                  onClick={() => {
                    setCollectDayTarget(null);
                    setModal('');
                  }}
                >
                  Cancel
                </Button>
                <Button
                  disabled={collectAmt <= 0 || !targetIds.length}
                  onClick={() => {
                    const entry: StaffCollection = {
                      id: `col-${Date.now()}`,
                      collectedAt: new Date().toISOString(),
                      collectedBy: currentOwner?.name || 'Store Owner',
                      paymentMode: collectMode,
                      amount: collectAmt,
                      saleIds: targetIds,
                      ...(collectNote.trim() ? { note: collectNote.trim() } : {}),
                    };
                    mutate((s) => ({
                      ...s,
                      staffCollections: [entry, ...(s.staffCollections ?? [])],
                    }));
                    setCollectDayTarget(null);
                    setModal('');
                    notify(`Collected ${money(collectAmt)} from Staff (${targetIds.length} bills)`);
                  }}
                >
                  <CheckCircle2 size={16} /> Get payment · {money(collectAmt)}
                </Button>
              </div>
            </div>
          </Modal>
        );
      })()}

      {modal === 'notifications' && (
        <Modal title="Store notifications" onClose={() => setModal('')}>
          <p className="muted">{low.length} variants need your attention.</p>
          <div className="record-list">
            {low.map((p) => (
              <div key={p.id}>
                <b>
                  {p.name}
                  <small>
                    {p.size} · {p.sku}
                  </small>
                </b>
                <span className="badge amber">{p.stock} left</span>
              </div>
            ))}
          </div>
          <Button
            className="full"
            onClick={() => {
              setModal('');
              setPage('Inventory');
              setStockFilter('Low stock');
            }}
          >
            Review stock
          </Button>
        </Modal>
      )}

      {modal === 'labels' && (() => {
        const selectedProducts = db.products.filter((p) => selected.includes(p.id));
        const activeLabelCounts =
          purchaseLabelBatch ?? defaultLabelQuantities(selected, qrQuantities);
        const totalLabelCount = labelCopyCount(activeLabelCounts);
        const setSingleLabelCount = (productId: string, qty: number) => {
          setPurchaseLabelBatch((prev) =>
            updateLabelQuantity(prev ?? activeLabelCounts, productId, qty),
          );
          setQrQuantities((prev) => updateLabelQuantity(prev, productId, qty));
        };
        const setAllLabelCounts = (qty: number) => {
          const next = applyQuantityToAllLabels(selected, qty);
          setPurchaseLabelBatch(next);
          setQrQuantities((prev) => ({ ...prev, ...next }));
        };
        return (
        <Modal
          title="Print-ready product labels"
          onClose={() => setModal('')}
          wide
        >
          <p className="muted">
            {labelSize} · {totalLabelCount} {totalLabelCount === 1 ? 'label' : 'labels'} · Select <b>TVS LP 46 NEO</b> in print dialog with 100% scale.
          </p>
          {labelLayout === 'thermal-horizontal' && (
            <p className="muted">QR sticker: <b>50 × 25 mm each</b> · Two stickers per row · Full row paper: <b>102 × 25 mm</b> (2 mm gap). Print the PDF at <b>Actual size / 100%</b>, with auto-rotate off. Select the LP 46 NEO label printer.</p>
          )}
          <div className="label-print-controls">
            <label>
              Label size
              <select
                value={labelSize}
                onChange={(e) => setLabelSize(e.target.value)}
              >
                <option>39.79 × 19.05 mm</option>
                <option>50 × 25 mm</option>
                <option>50 × 30 mm</option>
                <option>70 × 40 mm</option>
                <option>100 × 50 mm</option>
              </select>
            </label>
            <label>
              Printer roll / paper
              <select
                value={labelLayout}
                onChange={(e) =>
                  setLabelLayout(e.target.value as LabelPrintLayout)
                }
              >
                <option value="thermal-horizontal">50 × 25 mm · Horizontal (2 stickers per row)</option><option value="thermal-reference">Sample PDF size (110 × 25 mm, 2 per row)</option>
                <option value="thermal-1up">
                  TVS LP 46 NEO (1 sticker per row)
                </option>
                <option value="thermal-2up">
                  TVS LP 46 NEO (2-Up dual sticker roll)
                </option>
                <option value="a4">A4 Sheet (Multiple per page)</option>
              </select>
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={labelPrice}
                onChange={(e) => setLabelPrice(e.target.checked)}
              />{' '}
              Show selling price
            </label>
          </div>
          {selectedProducts.length > 0 && (
            <div className="label-qty-editor">
              <div className="label-qty-head">
                <strong>Label quantities ({totalLabelCount} total)</strong>
                <div className="label-qty-presets">
                  <span>Set all:</span>
                  {[1, 2, 5, 10, 20].map((preset) => (
                    <button
                      type="button"
                      key={preset}
                      onClick={() => setAllLabelCounts(preset)}
                    >
                      × {preset}
                    </button>
                  ))}
                </div>
              </div>
              <div className="label-qty-list">
                {selectedProducts.map((product) => {
                  const qty = activeLabelCounts[product.id] ?? 1;
                  return (
                    <div className="label-qty-row" key={product.id}>
                      <div>
                        <b>{product.name}</b>
                        <small>
                          {[product.size || 'Std', product.color, product.sku]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </div>
                      <div className="label-qty-stepper">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${product.name}`}
                          onClick={() => setSingleLabelCount(product.id, qty - 1)}
                        >
                          <Minus size={14} />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={500}
                          aria-label={`Label quantity for ${product.name}`}
                          value={qty}
                          onChange={(e) =>
                            setSingleLabelCount(product.id, Number(e.target.value))
                          }
                        />
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${product.name}`}
                          onClick={() => setSingleLabelCount(product.id, qty + 1)}
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="labels-print" ref={labelsPrintRef}>
            {(() => {
              const { widthMm, minHeightMm } = parseLabelDimensions(labelSize);
              const labels = expandLabelCopies(
                selectedProducts,
                activeLabelCounts,
              ).map(({ product: p, copy }) => (
                <div
                  className="print-label"
                  style={{
                    width: widthMm,
                    minHeight: minHeightMm,
                  }}
                  key={`${p.id}-${copy}`}
                >
                  <div className="label-content"><b>{db.settings.name}</b>
                  <div>
                    <img src={qrs[p.id]} alt={p.sku} />
                    <span>
                      <strong className="label-product-name">{p.name}</strong>
                      <small>
                        {p.size} · {p.color}
                      </small>
                      {labelPrice && <b>{money(p.price)}</b>}
                      <small>{p.sku}</small>
                    </span>
                  </div>
                  </div>
                </div>
              ));
              return labelLayout === 'thermal-horizontal'
                ? Array.from({ length: Math.ceil(labels.length / 2) }, (_, row) => (
                    <div className="label-print-row" key={row}>{labels.slice(row * 2, row * 2 + 2)}</div>
                  ))
                : labels;
            })()}
          </div>
          <div className="label-print-actions">
            <Button
              disabled={
                labelQrLoading ||
                !selected.length ||
                selected.some((id) => !qrs[id])
              }
              onClick={() =>
                labelLayout === 'thermal-horizontal' && !(window as Window & { __KYNTRIX_ANDROID_BUNDLED__?: boolean }).__KYNTRIX_ANDROID_BUNDLED__
                ? void exportLabelsPDF(true)
                : printElement(labelsPrintRef.current, {
                  title: 'Product QR Labels',
                  extraCss: buildLabelPrintCss(labelSize, labelLayout),
                })
              }
            >
              <Printer size={17} />{' '}
              {labelQrLoading
                ? 'Preparing QR labels…'
                : `Print ${totalLabelCount} ${totalLabelCount === 1 ? 'label' : 'labels'}`}
            </Button>
            <Button
              variant="outline"
              disabled={
                labelQrLoading ||
                !selected.length ||
                selected.some((id) => !qrs[id])
              }
              onClick={() => void exportLabelsPDF()}
            >
              <Download size={16} /> Save PDF
            </Button>
          </div>
        </Modal>
        );
      })()}

      {modal === 'customer-history' && (
        <Modal
          title={`${edit.phone ? `${edit.phone}${edit.name && edit.name !== edit.phone ? ` · ${edit.name}` : ''}` : edit.name} · Purchase history`}
          onClose={() => setModal('')}
        >
          {saleTable(db.sales.filter((s) => customerMatchesSale(edit, s.customer)))}
        </Modal>
      )}

      {modal === 'supplier-history' && (
        <Modal
          title={`${edit.name} · Purchase history`}
          onClose={() => setModal('')}
        >
          <div className="record-list">
            {db.purchases
              .filter((p) => p.supplier === edit.name)
              .map((p) => (
                <div key={p.id}>
                  <b>
                    {p.product} × {p.quantity}
                  </b>
                  <span>{money(p.total)}</span>
                </div>
              ))}
            {!db.purchases.some((p) => p.supplier === edit.name) && (
              <p className="empty">No purchases recorded.</p>
            )}
          </div>
        </Modal>
      )}

      {[
        'product',
        'product-group',
        'customer',
        'supplier',
        'expense',
        'stock',
        'purchase',
        'return',
        'staff',
      ].includes(modal) && (
        <Modal
          title={
            modal === 'product'
              ? edit?.id
                ? 'Edit product'
                : 'Add a new piece'
              : modal === 'product-group'
                ? `Edit all sizes · ${edit?.name || 'Product'}`
                : modal === 'stock'
                ? 'Adjust stock'
                : modal === 'purchase'
                  ? 'Record a purchase'
                  : modal === 'return'
                    ? 'Return or exchange'
                    : `${edit ? 'Edit' : 'Add'} ${modal}`
          }
          onClose={() => setModal('')}
          wide={modal === 'product' || modal === 'product-group' || modal === 'purchase' || modal === 'return'}
        >
          <Suspense fallback={<div className="empty">Loading form…</div>}>
            <RecordForm
              kind={modal}
              value={edit}
              db={db}
              onSave={(data: any) => {
                if (modal === 'product-group' && data?.__editGroup) {
                  const res = applyProductGroupUpdate(db, data.payload);
                  if (res.error) return notify(res.error);
                  setDb(res.nextState);
                  setSelectedGroupKey(
                    cleanCatalogLabel(data.payload.name).toLowerCase(),
                  );
                  setModal('');
                  notify(
                    `Updated ${cleanCatalogLabel(data.payload.name)} (${data.payload.variants.length} sizes${res.changedQtyCount ? ` · ${res.changedQtyCount} qty changed` : ''})`,
                  );
                  return;
                } else if (modal === 'product') {
                  const allowedGroupName = edit?.id
                    ? edit.name
                    : edit?.__addingSizeFor;
                  if (data?.__multiSizes && Array.isArray(data.items)) {
                    const items: Product[] = data.items;
                    const dupProduct = findDuplicateProductName(
                      items[0]?.name || '',
                      db.products,
                      { editingId: edit?.id, allowedGroupName },
                    );
                    if (dupProduct)
                      return notify(`Product "${dupProduct}" already exists`);
                    const dupVariant = items.find((it) =>
                      findDuplicateProductVariant(
                        it.name,
                        it.size,
                        it.color,
                        db.products,
                      ),
                    );
                    if (dupVariant)
                      return notify(
                        `Size "${dupVariant.size}" already exists for "${dupVariant.name}"`,
                      );
                    const dupSku = items.find((it) =>
                      db.products.some(
                        (p) =>
                          normalizeCatalogLabel(p.sku) ===
                          normalizeCatalogLabel(it.sku),
                      ),
                    );
                    if (dupSku)
                      return notify(`SKU ${dupSku.sku} already exists`);
                    mutate((s) => ({
                      ...s,
                      categories: dedupeCategories([
                        ...(s.categories ?? []),
                        items[0]?.category,
                      ]),
                      products: [...items, ...s.products],
                    }));
                    setSelectedGroupKey(
                      items[0]?.name.trim().toLowerCase() || '',
                    );
                  } else {
                    const cleanName = cleanCatalogLabel(data.name || '');
                    const dupProduct = findDuplicateProductName(
                      cleanName,
                      db.products,
                      { editingId: edit?.id, allowedGroupName },
                    );
                    if (dupProduct)
                      return notify(`Product "${dupProduct}" already exists`);
                    const dupVariant = findDuplicateProductVariant(
                      cleanName,
                      data.size || '',
                      data.color || '',
                      db.products,
                      { editingId: edit?.id },
                    );
                    if (dupVariant)
                      return notify(
                        `Size "${dupVariant.size}" already exists for "${dupVariant.name}"`,
                      );
                    if (
                      db.products.some(
                        (p) =>
                          normalizeCatalogLabel(p.sku) ===
                            normalizeCatalogLabel(data.sku || '') &&
                          p.id !== edit?.id,
                      )
                    )
                      return notify('This SKU already exists');
                    const stockDelta =
                      edit?.id
                        ? (Number(data.stock) || 0) - (Number(edit.stock) || 0)
                        : 0;
                    mutate((s) => ({
                      ...s,
                      categories: dedupeCategories([
                        ...(s.categories ?? []),
                        data.category,
                      ]),
                      products: edit?.id
                        ? s.products.map((p) => (p.id === edit.id ? data : p))
                        : [data, ...s.products],
                      movements:
                        edit?.id && stockDelta !== 0
                          ? [
                              {
                                id: crypto.randomUUID(),
                                productId: edit.id,
                                date: new Date().toISOString(),
                                product: `${cleanName} (${data.size})`,
                                quantity: stockDelta,
                                reason: 'Edit product quantity',
                              },
                              ...s.movements,
                            ]
                          : s.movements,
                    }));
                    setSelectedGroupKey(
                      cleanName.toLowerCase(),
                    );
                  }
                } else if (
                  modal === 'customer' ||
                  modal === 'supplier' ||
                  modal === 'expense' ||
                  modal === 'staff'
                ) {
                  const key =
                    modal === 'customer'
                      ? 'customers'
                      : modal === 'supplier'
                        ? 'suppliers'
                        : modal === 'staff'
                          ? 'staff'
                          : 'expenses';
                  mutate((s) => ({
                    ...s,
                    [key]: edit
                      ? s[key].map((c: any) => (c.id === edit.id ? data : c))
                      : [data, ...s[key]],
                  }));
                  if (modal === 'customer' && !edit) {
                    setCustomer(data.name);
                    setCustomerPhone(data.phone || '');
                  }
                } else if (modal === 'stock') {
                  const delta =
                    data.reason === 'Damaged stock'
                      ? -Math.abs(data.quantity)
                      : data.quantity;
                  if (edit.stock + delta < 0)
                    return notify('Stock cannot fall below zero');
                  mutate((s) => ({
                    ...s,
                    products: s.products.map((p) =>
                      p.id === edit.id ? { ...p, stock: p.stock + delta } : p,
                    ),
                    movements: [
                      {
                        id: crypto.randomUUID(),
                        date: new Date().toISOString(),
                        product: edit.name,
                        quantity: delta,
                        reason: data.reason,
                      },
                      ...s.movements,
                    ],
                  }));
                } else if (modal === 'purchase') {
                  if (data.__multiPurchase && Array.isArray(data.items)) {
                    const baseStamp = Date.now();
                    const newEntries = data.items.map((item: any, idx: number) => {
                      const rowTotal =
                        item.quantity * item.price * (1 + (item.tax || 0) / 100);
                      return {
                        id: `PUR-${baseStamp}-${idx + 1}`,
                        productId: item.productId,
                        product: item.size
                          ? `${item.productName} (${item.size})`
                          : item.productName,
                        supplier: item.supplier || '',
                        quantity: item.quantity,
                        price: item.price,
                        tax: item.tax || 0,
                        amount: rowTotal,
                        total: rowTotal,
                        unpaid: Boolean(item.unpaid),
                        date: item.date || new Date().toISOString(),
                      };
                    });
                    const stockDeltaById = new Map<
                      string,
                      { qty: number; price: number }
                    >();
                    data.items.forEach((item: any) => {
                      stockDeltaById.set(item.productId, {
                        qty:
                          (stockDeltaById.get(item.productId)?.qty ?? 0) +
                          item.quantity,
                        price: item.price,
                      });
                    });
                    const newMovements = newEntries.map((entry: any) => ({
                      id: crypto.randomUUID(),
                      date: entry.date,
                      productId: entry.productId,
                      product: entry.product,
                      quantity: entry.quantity,
                      reason: entry.id,
                    }));
                    mutate((s) => ({
                      ...s,
                      purchases: [...newEntries, ...s.purchases],
                      products: s.products.map((x) => {
                        const delta = stockDeltaById.get(x.id);
                        return delta
                          ? {
                              ...x,
                              stock: x.stock + delta.qty,
                              cost: delta.price,
                            }
                          : x;
                      }),
                      movements: [...newMovements, ...s.movements],
                    }));
                    if (data.printLabels) {
                      const counts = purchaseLabelQuantities(data.items);
                      setPurchaseLabelBatch(counts);
                      setSelected(Object.keys(counts));
                      setModal('labels');
                    } else setModal('');
                    setEdit(null);
                    const totalQty = data.items.reduce(
                      (sum: number, i: any) => sum + i.quantity,
                      0,
                    );
                    notify(
                      `Added ${newEntries.length} size ${newEntries.length === 1 ? 'entry' : 'entries'} (${totalQty} pcs)`,
                    );
                    return;
                  }
                  const p = db.products.find((p) => p.id === data.product)!;
                  const entryTotal = data.quantity * data.price * (1 + data.tax / 100);
                  const entry = {
                    ...data,
                    id: 'PUR-' + Date.now(),
                    productId: p.id,
                    product: p.size ? `${p.name} (${p.size})` : p.name,
                    amount: entryTotal,
                    total: entryTotal,
                    date: new Date().toISOString(),
                  };
                  mutate((s) => ({
                    ...s,
                    purchases: [entry, ...s.purchases],
                    products: s.products.map((x) =>
                      x.id === p.id
                        ? {
                            ...x,
                            stock: x.stock + data.quantity,
                            cost: data.price,
                          }
                        : x,
                    ),
                    movements: [
                      {
                        id: crypto.randomUUID(),
                        date: entry.date,
                        productId: p.id,
                        product: p.name,
                        quantity: data.quantity,
                        reason: entry.id,
                      },
                      ...s.movements,
                    ],
                  }));
                } else if (modal === 'return') {
                  const sale = db.sales.find((s) => s.id === edit.id)!;
                  const reqItems: { productId: string; qty: number }[] =
                    data.__multiReturn && Array.isArray(data.items)
                      ? data.items
                      : [{ productId: data.product, qty: Number(data.qty) || 0 }];

                  if (!reqItems.length)
                    return notify('Select at least one product to return');

                  const totalPaidAfterLine = Math.max(
                    1,
                    sale.items.reduce(
                      (a, x) => a + (x.product.price - x.discount) * x.qty,
                      0,
                    ),
                  );
                  const saleAmt = saleAmounts(
                    { ...sale, returned: {} },
                    db.products,
                  );
                  const nowIso = new Date().toISOString();

                  const replacement = db.products.find(
                    (p) => p.id === data.exchange,
                  );
                  if (replacement && !replacement.stock)
                    return notify('Exchange product is out of stock');

                  const returnEntries: any[] = [];
                  const stockDeltaById = new Map<string, number>();
                  const returnedPatch: Record<string, number> = {
                    ...(sale.returned ?? {}),
                  };
                  const retMovements: any[] = [];

                  for (const req of reqItems) {
                    const matchingLines = sale.items.filter(
                      (x) => x.product.id === req.productId,
                    );
                    if (!matchingLines.length) continue;
                    const primaryLine = matchingLines[0];
                    const billedQty = matchingLines.reduce((s, x) => s + x.qty, 0);
                    const already = returnedPatch[req.productId] || 0;
                    if (req.qty <= 0 || req.qty > billedQty - already) {
                      return notify(
                        `Return quantity for ${primaryLine.product.name} exceeds remaining sold quantity`,
                      );
                    }
                    const lineAfterSum = matchingLines.reduce(
                      (s, x) => s + (x.product.price - x.discount) * x.qty,
                      0,
                    );
                    const weight = lineAfterSum / totalPaidAfterLine;
                    const refund =
                      Math.round(
                        ((sale.total * weight) / billedQty) * req.qty * 100,
                      ) / 100;
                    const retMrp =
                      Math.max(
                        primaryLine.product.mrp || primaryLine.product.price,
                        primaryLine.product.price,
                      ) * req.qty;
                    const retSalePrice =
                      Math.round(
                        ((saleAmt.afterDiscount * weight) / billedQty) *
                          req.qty *
                          100,
                      ) / 100;

                    returnEntries.push({
                      id: crypto.randomUUID(),
                      invoice: sale.id,
                      date: nowIso,
                      productId: primaryLine.product.id,
                      product: primaryLine.product.name,
                      sku: primaryLine.product.sku,
                      qty: req.qty,
                      reason: data.reason,
                      refund,
                      mrp: retMrp,
                      discount: Math.max(
                        0,
                        Math.round((retMrp - retSalePrice) * 100) / 100,
                      ),
                      salePrice: retSalePrice,
                      sellable: data.sellable,
                      method: data.method,
                      exchange: replacement?.name,
                      difference: 0,
                    });

                    returnedPatch[req.productId] = already + req.qty;
                    if (data.sellable) {
                      stockDeltaById.set(
                        req.productId,
                        (stockDeltaById.get(req.productId) ?? 0) + req.qty,
                      );
                    }
                    retMovements.push({
                      id: crypto.randomUUID(),
                      productId: primaryLine.product.id,
                      date: nowIso,
                      product: primaryLine.product.name,
                      quantity: data.sellable ? req.qty : 0,
                      reason: 'Return ' + sale.id,
                    });
                  }

                  if (!returnEntries.length)
                    return notify('No valid return items selected');

                  const totalRefund = returnEntries.reduce(
                    (s, e) => s + e.refund,
                    0,
                  );
                  const repTotals = replacement
                    ? totals(
                        [{ product: { ...replacement, gst: 0 }, qty: 1, discount: 0 }],
                        0,
                        true,
                      )
                    : null;
                  const exchangeDiff =
                    replacement && repTotals ? repTotals.total - totalRefund : 0;
                  if (replacement) {
                    returnEntries[0].difference = exchangeDiff;
                    stockDeltaById.set(
                      replacement.id,
                      (stockDeltaById.get(replacement.id) ?? 0) - 1,
                    );
                    retMovements.push({
                      id: crypto.randomUUID(),
                      productId: replacement.id,
                      date: nowIso,
                      product: replacement.name,
                      quantity: -1,
                      reason: 'Exchange ' + sale.id,
                    });
                  }

                  mutate((s) => {
                    const exchangeSeq = nextAvailableSequence(
                      s.settings.prefix,
                      s.sequence,
                      s.sales,
                    );
                    return {
                      ...s,
                      returns: [...returnEntries, ...s.returns],
                      sequence: replacement ? exchangeSeq + 1 : s.sequence,
                      sales: [
                        ...(replacement && repTotals
                          ? [
                              {
                                id: s.settings.prefix + '-' + exchangeSeq,
                              date: nowIso,
                              customer: sale.customer,
                              items: [
                                { product: replacement, qty: 1, discount: 0 },
                              ],
                              mrpTotal: repTotals.mrpTotal,
                              subtotal: repTotals.subtotal,
                              discount: repTotals.totalDiscount,
                              afterDiscount: repTotals.afterDiscount,
                              tax: repTotals.tax,
                              total: repTotals.total,
                              payment: 'Exchange',
                              cashier: isStaff
                                ? currentStaff?.name || 'Staff'
                                : currentOwner?.name || 'Store Owner',
                              staffId: isStaff ? currentStaff?.id : undefined,
                            },
                          ]
                        : []),
                      ...s.sales.map((x) =>
                        x.id === sale.id
                          ? { ...x, returned: returnedPatch }
                          : x,
                      ),
                    ],
                    products: s.products.map((p) => {
                      const delta = stockDeltaById.get(p.id);
                      return delta ? { ...p, stock: Math.max(0, p.stock + delta) } : p;
                    }),
                    movements: [...retMovements, ...s.movements],
                  };
                  });
                  if (isSupabaseConfigured() && !sbToken && isStaff && currentStaff?.id) {
                    const retOpId = `ret-${sale.id}-${Date.now()}`;
                    const stockDeltas = Array.from(stockDeltaById.entries()).map(([productId, delta]) => ({ productId, delta }));
                    enqueuePendingStaffOp({
                      kind: 'return',
                      id: retOpId,
                      ownerId: activeOwnerId,
                      staffId: currentStaff.id,
                      invoiceId: sale.id,
                      returned: returnedPatch,
                      returns: returnEntries,
                      stockDeltas,
                      movements: retMovements,
                    });
                    setPendingStaffCount(loadPendingStaffOps().length);
                    void recordStaffReturnPublic(
                      activeOwnerId,
                      currentStaff.id,
                      sale.id,
                      returnedPatch,
                      returnEntries,
                      stockDeltas,
                      retMovements,
                    ).then((ok) => {
                      if (ok) {
                        removePendingStaffOps(new Set([retOpId]));
                        setPendingStaffCount(loadPendingStaffOps().length);
                      }
                    });
                  }
                  const totalReturnedQty = returnEntries.reduce(
                    (sum, e) => sum + e.qty,
                    0,
                  );
                  notify(
                    replacement
                      ? `Exchange recorded (${returnEntries.length} items). Difference due: ${money(exchangeDiff)}`
                      : `Return recorded for ${returnEntries.length} ${returnEntries.length === 1 ? 'item' : 'items'} (${totalReturnedQty} pcs) · Refund: ${money(totalRefund)}`,
                  );
                  setReturnReceipt(returnEntries);
                }
                setModal('');
                if (modal !== 'return') notify('Saved successfully');
              }}
            />
          </Suspense>
        </Modal>
      )}

      {billingSizeGroup && (
        <Modal
          title={`${billingSizeGroup.name} · Select Size`}
          onClose={() => setBillingSizeGroup(null)}
        >
          <div className="size-picker-list">
            <p className="muted" style={{ marginBottom: 10 }}>
              Choose size and quantity to add ({billingSizeGroup.totalStock} pcs available across {billingSizeGroup.variants.length} sizes).
            </p>
            <div className="size-picker-cards">
              {billingSizeGroup.variants.map((v) => {
                const mrp = Math.max(v.mrp || v.price, v.price);
                const inCart = cart.find((l) => l.product.id === v.id)?.qty || 0;
                const remaining = Math.max(0, v.stock - inCart);
                const chosenQty = Math.max(
                  1,
                  Math.min(Math.max(1, remaining), sizePickerQty[v.id] ?? 1),
                );
                return (
                  <div
                    key={v.id}
                    className={`size-picker-row${remaining <= 0 ? ' out' : ''}`}
                  >
                    <div className="size-picker-info">
                      <span className="size-badge">{v.size || 'Std'}</span>
                      <div className="size-picker-meta">
                        <div className="size-picker-top">
                          <b>{money(mrp)}</b>
                          <span
                            className={`badge stock-badge ${v.stock <= v.min ? 'amber' : ''}`}
                          >
                            {remaining} left
                          </span>
                        </div>
                        <small>
                          {v.color || 'Standard'}
                          {inCart > 0 ? ` · ${inCart} in bill` : ''}
                        </small>
                      </div>
                    </div>
                    <div className="size-picker-controls">
                      {remaining > 0 ? (
                        <>
                          <div className="size-qty-stepper">
                            <button
                              type="button"
                              aria-label={`Decrease quantity for ${v.size || 'size'}`}
                              disabled={chosenQty <= 1}
                              onClick={() =>
                                setSizePickerQty((prev) => ({
                                  ...prev,
                                  [v.id]: Math.max(1, (prev[v.id] ?? 1) - 1),
                                }))
                              }
                            >
                              −
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={remaining}
                              aria-label={`Quantity for ${v.size || 'size'}`}
                              value={chosenQty}
                              onChange={(e) => {
                                const parsed = Math.max(
                                  1,
                                  Math.min(
                                    remaining,
                                    Math.floor(Number(e.target.value) || 1),
                                  ),
                                );
                                setSizePickerQty((prev) => ({
                                  ...prev,
                                  [v.id]: parsed,
                                }));
                              }}
                            />
                            <button
                              type="button"
                              aria-label={`Increase quantity for ${v.size || 'size'}`}
                              disabled={chosenQty >= remaining}
                              onClick={() =>
                                setSizePickerQty((prev) => ({
                                  ...prev,
                                  [v.id]: Math.min(
                                    remaining,
                                    (prev[v.id] ?? 1) + 1,
                                  ),
                                }))
                              }
                            >
                              +
                            </button>
                          </div>
                          <Button
                            onClick={() => {
                              add({ ...v, mrp, price: mrp }, chosenQty);
                              setBillingSizeGroup(null);
                            }}
                          >
                            <Plus size={14} /> Add
                          </Button>
                        </>
                      ) : (
                        <span className="badge amber">Out of stock</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </Modal>
      )}

      {confirmDialog && (
        <Modal
          title={confirmDialog.title}
          onClose={() => setConfirmDialog(null)}
        >
          <div className="confirm-dialog">
            <div
              className={`confirm-icon-ring ${confirmDialog.tone || 'danger'}`}
            >
              {confirmDialog.tone === 'edit' ? (
                <Pencil size={24} />
              ) : confirmDialog.tone === 'warn' ? (
                <AlertTriangle size={24} />
              ) : (
                <Trash2 size={24} />
              )}
            </div>
            <p className="confirm-message">{confirmDialog.message}</p>
            {confirmDialog.detail && (
              <div className="confirm-detail">{confirmDialog.detail}</div>
            )}
            <div className="confirm-actions">
              {confirmDialog.onConfirm ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConfirmDialog(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    className={
                      confirmDialog.tone === 'warn' ||
                      confirmDialog.tone === 'edit'
                        ? ''
                        : 'danger-solid'
                    }
                    onClick={() => {
                      const run = confirmDialog.onConfirm;
                      setConfirmDialog(null);
                      run?.();
                    }}
                  >
                    {confirmDialog.confirmLabel || 'Confirm'}
                  </Button>
                </>
              ) : (
                <Button type="button" onClick={() => setConfirmDialog(null)}>
                  Got it
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {returnReceipt && returnReceipt.length > 0 && (
        <Modal title="Sales return receipt" onClose={() => setReturnReceipt(null)}>
          <div ref={returnPrintRef}>
            <article className="invoice" style={{ maxWidth: db.settings.printer === 'A4' ? '100%' : db.settings.printer === '58mm' ? '48mm' : '72mm' }}>
              <div className="invoice-brand">
                <h2>{db.settings.name}</h2>
                <small>{db.settings.address}<br />{db.settings.phone}</small>
              </div>
              <hr />
              <h4>{returnReceipt.some((r) => r.exchange) ? 'RETURN / EXCHANGE RECEIPT' : 'SALES RETURN RECEIPT'}</h4>
              <p className="receipt-meta">Original invoice: <b>{returnReceipt[0].invoice}</b><br />
                {new Date(returnReceipt[0].date).toLocaleString('en-IN')}<br />
                Customer: {db.sales.find((s) => s.id === returnReceipt[0].invoice)?.customer || 'Walk-in customer'}</p>
              {returnReceipt.map((r) => (
                <div className="invoice-item" key={r.id}>
                  <b>{r.product}</b><small>{r.sku}</small>
                  <div className="summary-line"><span>Returned qty: {r.qty}</span><b>{money(r.refund)}</b></div>
                  <small>Reason: {r.reason || 'Return'}<br />Method: {r.method || 'Cash'}</small>
                  {r.exchange && <small>Exchanged for: {r.exchange}</small>}
                  <small>Return ref: {r.id}</small>
                </div>
              ))}
              <hr />
              <div className="summary-line grand"><b>{returnReceipt.some((r) => r.exchange) ? 'Return value' : 'Refund total'}</b>
                <strong>{money(returnReceipt.reduce((sum, r) => sum + (Number(r.refund) || 0), 0))}</strong></div>
              {returnReceipt.filter((r) => r.exchange).map((r) => (
                <div className="summary-line" key={r.id}><span>{r.difference >= 0 ? 'Exchange balance due' : 'Exchange refund due'}</span><b>{money(Math.abs(r.difference || 0))}</b></div>
              ))}
              <small className="receipt-footer">Please retain this return receipt.<br />Thank you for shopping with us.</small>
            </article>
          </div>
          <div className="invoice-actions">
            <Button onClick={() => printElement(returnPrintRef.current, { title: 'Sales return receipt', extraCss: buildInvoicePrintCss(db.settings.printer) })}><Printer size={16} /> Print return receipt</Button>
          </div>
        </Modal>
      )}
      {faceModalEl}
      {extraAuthModalsEl}
    </div>
  );
}

function Invoice({ sale: s, db }: { sale: Sale; db: State }) {
  const amt = saleAmounts(s);
  return (
    <article
      className="invoice"
      style={{
        maxWidth: db.settings.printer === 'A4' ? '100%' : db.settings.printer === '58mm' ? '48mm' : '72mm',
      }}
    >
      <div className="invoice-brand">
        {db.settings.logo && <img src={db.settings.logo} alt="Shop logo" />}
        <h2>{db.settings.name}</h2>
        <small>
          {db.settings.address}
          <br />
          {db.settings.phone}
        </small>
      </div>
      <hr />
      <div className="summary-line">
        <b>{s.id}</b>
        <span>{new Date(s.date).toLocaleDateString('en-IN')}</span>
      </div>
      <small>
        {new Date(s.date).toLocaleTimeString()} · {s.cashier}
      </small>
      <p>
        Bill to: <b>{s.customer}</b>
        {(() => {
          const billPhone = resolveSalePhone(s, db.customers);
          return billPhone && billPhone !== s.customer ? ` · ${billPhone}` : '';
        })()}
      </p>
      <div className="invoice-3col-head">
        <span>Item</span>
        <span>MRP</span>
        <span>Disc</span>
        <span>Final</span>
      </div>
      {s.items.map((l, idx) => {
        const la = lineAmounts(l);
        return (
          <div key={`${l.product.id}-${idx}`} className="invoice-item">
            <b>
              {l.product.name} × {l.qty}
            </b>
            <small>
              {[l.product.size, l.product.color].filter(Boolean).join(' · ')}
            </small>
            <div className="invoice-3col-row">
              <span>{l.qty} pcs</span>
              <span>{money(la.mrp)}</span>
              <span className="amber">−{money(la.discount)}</span>
              <b>{money(la.afterDiscount)}</b>
            </div>
          </div>
        );
      })}
      <hr />
      <div className="summary-line">
        <span>1. Total MRP</span>
        <b>{money(amt.mrp)}</b>
      </div>
      <div className="summary-line">
        <span>2. Total Discount</span>
        <b className="amber">− {money(amt.discount)}</b>
      </div>
      <div className="summary-line">
        <b>3. Discount after sale amount</b>
        <b className="green">{money(amt.afterDiscount)}</b>
      </div>
      <div className="summary-line grand">
        <b>Grand total</b>
        <strong>{money(amt.payable)}</strong>
      </div>
      <p>Payment: {s.payment} · Locally recorded</p>
      <hr />
      <small>{db.settings.policy}</small>
      <h4>Good style looks great on you.</h4>
      <small>Thank you for shopping with us.</small>
    </article>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
if ('serviceWorker' in navigator && !(window as Window & { __KYNTRIX_ANDROID_BUNDLED__?: boolean }).__KYNTRIX_ANDROID_BUNDLED__) {
  window.addEventListener('load', () => {
    const isDev = Boolean(
      (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV,
    );
    if (isDev) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
      if ('caches' in window) {
        caches
          .keys()
          .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
          .catch(() => {});
      }
      return;
    }
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
