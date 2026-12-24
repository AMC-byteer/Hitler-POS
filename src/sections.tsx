import { Fragment, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Camera,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Copy,
  Download,
  Eye,
  KeyRound,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  ScanFace,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  activeAttendanceForStaff,
  buildItemReturnsReport,
  buildItemSalesReport,
  canUsePlatformFaceId,
  csv,
  effectiveSaleLines,
  FACE_ID_EXPIRY_MS,
  formatRemaining,
  formatWorked,
  money,
  saleAmounts,
  sizeRank,
  workedMinutes,
  type AttendanceSession,
  type OwnerAccount,
  type Product,
  type ProductGroup,
  type Role,
  type Sale,
  type StaffMember,
  type State,
} from './data';
import {
  isSupabaseConfigured,
  signInOwnerWithSupabase,
  signUpOwnerWithSupabase,
  verifyOwnerSecretCodeRemote,
} from './lib/supabase';
import {
  loadOwnerVault,
  matchesSecretCode,
} from './lib/access-codes';
import {
  dedupeCategories,
  findDuplicateVariantGroups,
  normalizeCatalogLabel,
} from './lib/catalog-validation';
import { Button, Modal } from './ui';
import {
  analyzeVideoFrame,
  attachPhotoToFaceTemplate,
  captureFaceThumbnail,
  ENROLL_POSE_STEPS,
  getFaceTemplatePhoto,
  isCameraFaceCredential,
  serializeFaceTemplate,
  verifyAgainstStoredTemplate,
  VERIFY_POSE_STEPS,
} from './lib/face-auth';
import { PurchaseCalendar } from './PurchaseCalendar';
import { purchaseDateKey, purchaseMatchesRange } from './lib/purchase-calendar';

function isLegacyDemoStaff(s: StaffMember): boolean {
  return (
    /^st-00[1-3]$/.test(s.id) &&
    !isCameraFaceCredential(s.credentialId) &&
    s.enrolledMode !== 'webauthn'
  );
}

export function LoginScreen({
  db,
  activeOwnerId,
  onOwnerLogin,
  onOwnerSecretLogin,
  onOwnerSignUp,
  onStaffFaceLogin,
  onStaffFaceSignUp,
}: {
  db: State;
  activeOwnerId: string;
  onOwnerLogin: (
    owner: OwnerAccount,
    accessToken?: string,
    refreshToken?: string,
  ) => void;
  onOwnerSecretLogin: (
    owner: OwnerAccount | null,
    refreshToken?: string,
    secretCode?: string,
  ) => Promise<boolean>;
  onOwnerSignUp: (
    payload: {
      id?: string;
      name: string;
      storeName: string;
      email: string;
      phone: string;
      password: string;
      secretCode: string;
    },
    accessToken?: string,
    refreshToken?: string,
  ) => void;
  onStaffFaceLogin: (staff: StaffMember) => Promise<void>;
  onStaffFaceSignUp: (payload: {
    name: string;
    code: string;
    phone: string;
  }) => Promise<void>;
}) {
  const activeStaff = db.staff.filter((s) => s.active && !isLegacyDemoStaff(s));
  const initialOwnerPortal =
    typeof window !== 'undefined' &&
    (window.location.hash === '#owner' ||
      new URLSearchParams(window.location.search).get('owner') === '1');
  const [ownerPortal, setOwnerPortal] = useState(initialOwnerPortal);
  const [ownerSubTab, setOwnerSubTab] = useState<
    'unlock' | 'owner-signup' | 'staff-signup'
  >('unlock');
  const [useEmailLogin, setUseEmailLogin] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);

  // Staff sign in & Owner-managed Staff Face ID sign up state
  const [selectedId, setSelectedId] = useState(activeStaff[0]?.id ?? '');
  const [staffName, setStaffName] = useState('');
  const [staffCode, setStaffCode] = useState(
    `STAFF-${String(db.staff.length + 1).padStart(3, '0')}`,
  );
  const [staffPhone, setStaffPhone] = useState('');
  const [staffApproveSecret, setStaffApproveSecret] = useState('');
  const [facePhase, setFacePhase] = useState<'idle' | 'scanning' | 'verified'>(
    'idle',
  );

  // Owner secret unlock, email sign in & sign up state
  const [ownerSecretInput, setOwnerSecretInput] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [signupOwnerName, setSignupOwnerName] = useState('');
  const [signupStoreName, setSignupStoreName] = useState(
    db.settings.name || 'Kyntrix POS',
  );
  const [signupOwnerEmail, setSignupOwnerEmail] = useState('');
  const [signupOwnerPhone, setSignupOwnerPhone] = useState('');
  const [signupOwnerPass, setSignupOwnerPass] = useState('');
  const [signupOwnerConfirm, setSignupOwnerConfirm] = useState('');
  const [signupOwnerSecret, setSignupOwnerSecret] = useState('');

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [webAuthnReady, setWebAuthnReady] = useState<boolean | null>(null);

  const vault = loadOwnerVault();
  const knownLocalSecret =
    (db.settings.ownerSecretCode || '').trim() ||
    (vault?.secretCode || '').trim();

  useEffect(() => {
    void canUsePlatformFaceId().then(setWebAuthnReady);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        setOwnerPortal((v) => !v);
        setErr('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const currentStaff =
    activeStaff.find((s) => s.id === selectedId) ?? activeStaff[0] ?? null;

  async function runFaceAnimation(action: () => Promise<void>) {
    setErr('');
    setBusy(true);
    setFacePhase('scanning');
    try {
      await action();
      setFacePhase('verified');
    } catch (e: any) {
      setFacePhase('idle');
      setErr(e?.message || 'Face ID verification failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleFaceLogin() {
    if (!currentStaff) return;
    await runFaceAnimation(() => onStaffFaceLogin(currentStaff));
  }

  async function handleFaceSignUp(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = staffName.trim();
    const cleanCode = staffCode.trim().toUpperCase();
    const cleanPhone = staffPhone.trim();
    if (cleanName.length < 2) return setErr('Enter staff full name');
    if (cleanCode.length < 3) return setErr('Enter a valid staff code');
    if (db.staff.some((s) => s.code.toUpperCase() === cleanCode))
      return setErr(`Staff code ${cleanCode} already exists`);
    if (cleanPhone.length < 8) return setErr('Enter a valid mobile number');

    // Require Owner Permanent Secret Code when enrolling new staff from Owner Portal
    const cleanApproval = staffApproveSecret.trim();
    if (knownLocalSecret) {
      if (!matchesSecretCode(cleanApproval, knownLocalSecret)) {
        return setErr('Enter valid Owner Permanent Secret Code to register staff');
      }
    } else if (isSupabaseConfigured()) {
      setBusy(true);
      try {
        const remoteCheck = await verifyOwnerSecretCodeRemote(
          activeOwnerId,
          cleanApproval,
        );
        if (remoteCheck.checked && !remoteCheck.ok) {
          setBusy(false);
          return setErr(
            'Enter valid Owner Permanent Secret Code (set it in Owner Settings first)',
          );
        }
      } finally {
        setBusy(false);
      }
    }

    await runFaceAnimation(() =>
      onStaffFaceSignUp({
        name: cleanName,
        code: cleanCode,
        phone: cleanPhone,
      }),
    );
  }

  async function handleOwnerSecretUnlock(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const entered = ownerSecretInput.trim();
    if (entered.length < 4) {
      return setErr('Enter your permanent Owner secret code');
    }

    if (knownLocalSecret && matchesSecretCode(entered, knownLocalSecret)) {
      const matchedOwner =
        vault?.owner ?? db.owners[0] ?? null;
      setBusy(true);
      try {
        const opened = await onOwnerSecretLogin(matchedOwner, vault?.refreshToken, entered);
        if (!opened) {
          if (!ownerEmail && matchedOwner?.email) setOwnerEmail(matchedOwner.email);
          setUseEmailLogin(true);
          setErr('Secret code verified! Enter your Owner Email & Password once on this device to load your store products and sales from the cloud.');
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    if (isSupabaseConfigured()) {
      setBusy(true);
      try {
        const remote = await verifyOwnerSecretCodeRemote(activeOwnerId, entered);
        if (remote.ok) {
          const matchedOwner =
            remote.owner ?? vault?.owner ?? db.owners[0] ?? null;
          const opened = await onOwnerSecretLogin(
            matchedOwner,
            vault?.refreshToken,
            entered,
          );
          if (!opened) {
            if (!ownerEmail && matchedOwner?.email) setOwnerEmail(matchedOwner.email);
            setUseEmailLogin(true);
            setErr('Secret code verified! Enter your Owner Email & Password once on this device to load your store products and sales from the cloud.');
          }
          return;
        }
      } finally {
        setBusy(false);
      }
    }

    if (!knownLocalSecret) {
      return setErr(
        'No permanent secret code saved yet. Tap "Use Email & Password" once to sign in and set your permanent secret code.',
      );
    }
    return setErr('Incorrect Owner secret code');
  }

  async function handleOwnerSignIn(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const email = ownerEmail.trim().toLowerCase();
    if (isSupabaseConfigured()) {
      setBusy(true);
      try {
        const { owner, accessToken, refreshToken } =
          await signInOwnerWithSupabase(email, ownerPassword);
        onOwnerLogin(
          { ...owner, password: ownerPassword },
          accessToken,
          refreshToken,
        );
        return;
      } catch (ex: any) {
        setErr(ex?.message || 'Database owner login failed');
        setBusy(false);
        return;
      }
    }
    if (!db.owners.length) {
      return setErr(
        'No owner account configured yet. Connect Supabase in .env.local or open Owner Sign Up.',
      );
    }
    const found = db.owners.find(
      (o) =>
        o.email.toLowerCase() === email && o.password === ownerPassword,
    );
    if (!found) {
      return setErr('Invalid owner email or password');
    }
    onOwnerLogin(found);
  }

  async function handleOwnerCreate(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const name = signupOwnerName.trim();
    const storeName = signupStoreName.trim();
    const email = signupOwnerEmail.trim().toLowerCase();
    const phone = signupOwnerPhone.trim();
    const secretCode = signupOwnerSecret.trim();
    if (name.length < 2) return setErr('Enter owner full name');
    if (storeName.length < 2) return setErr('Enter your store name');
    if (!email.includes('@')) return setErr('Enter a valid email address');
    if (
      !isSupabaseConfigured() &&
      db.owners.some((o) => o.email.toLowerCase() === email)
    )
      return setErr('An owner account with this email already exists');
    if (signupOwnerPass.length < 6)
      return setErr('Password must be at least 6 characters');
    if (signupOwnerPass !== signupOwnerConfirm)
      return setErr('Passwords do not match');
    if (secretCode.length < 4)
      return setErr('Set a permanent Owner secret code (min 4 digits/characters)');
    let supabaseId: string | undefined;
    let supabaseToken: string | undefined;
    let supabaseRefresh: string | undefined;
    if (isSupabaseConfigured()) {
      setBusy(true);
      try {
        const signed = await signUpOwnerWithSupabase({
          name,
          storeName,
          email,
          phone,
          password: signupOwnerPass,
        });
        supabaseId = signed.owner.id;
        supabaseToken = signed.accessToken;
        supabaseRefresh = signed.refreshToken;
      } catch (ex: any) {
        setBusy(false);
        return setErr(ex?.message || 'Unable to register owner in Supabase');
      } finally {
        setBusy(false);
      }
    }
    onOwnerSignUp(
      {
        id: supabaseId,
        name,
        storeName,
        email,
        phone,
        password: signupOwnerPass,
        secretCode,
      },
      supabaseToken,
      supabaseRefresh,
    );
  }

  const biometricBadge = webAuthnReady
    ? 'Live Camera 5-Angle + Device Biometric Ready'
    : 'Live Camera 5-Angle Biometric Ready';

  return (
    <div className="login">
      <div className="login-art">
        <div className="brand-mark">
          K<span>✦</span>
        </div>
        <h1>
          Retail,
          <br />
          refined.
        </h1>
        <p>
          Complete store management for Owners on laptop & mobile, and fast
          mobile POS for Staff with Face ID attendance.
        </p>
        <div className="login-features">
          <div>
            <ShieldCheck size={18} />
            <div>
              <b>Owner Laptop & Mobile</b>
              <small>Inventory tables, 3-price reports & staff control</small>
            </div>
          </div>
          <div>
            <ScanFace size={18} />
            <div>
              <b>Staff Face ID Sign Up & Login</b>
              <small>Automatic attendance check-in with 5-hour expiry</small>
            </div>
          </div>
          <div>
            <Sparkles size={18} />
            <div>
              <b>MRP · Discount · Sale Price</b>
              <small>Staff-entered checkout discounts across every bill</small>
            </div>
          </div>
        </div>
      </div>

      <div className="login-form">
        <div className="auth-header-row">
          <div className="brand">
            <div className="brand-mark">
              K<span>✦</span>
            </div>
            {db.settings.name}
          </div>
          <span className="badge">
            {ownerPortal ? 'Owner Portal' : 'Mobile POS'}
          </span>
        </div>

        {!ownerPortal ? (
          <>
            <div>
              <h2>Staff Face ID Sign In</h2>
              <p className="muted" style={{ marginTop: 4 }}>
                Verify Face ID and enter today&apos;s Owner code to open Mobile POS.
              </p>
            </div>

            <div className="face-login-box">
              {activeStaff.length ? (
                <>
                  <div className="staff-picker-list">
                    {activeStaff.map((s) => {
                      const selected = s.id === currentStaff?.id;
                      const shiftActive = !!activeAttendanceForStaff(
                        db.attendance,
                        s.id,
                      );
                      return (
                        <button
                          type="button"
                          key={s.id}
                          className={`staff-picker-item ${selected ? 'selected' : ''}`}
                          onClick={() => {
                            setSelectedId(s.id);
                            setErr('');
                            setFacePhase('idle');
                          }}
                        >
                          <div className="avatar">
                            {getFaceTemplatePhoto(s.credentialId) ? (
                              <img
                                src={getFaceTemplatePhoto(s.credentialId)!}
                                alt={s.name}
                              />
                            ) : (
                              s.name
                                .split(' ')
                                .map((n) => n[0])
                                .slice(0, 2)
                                .join('')
                            )}
                          </div>
                          <div className="staff-picker-meta">
                            <b>{s.name}</b>
                            <small>
                              {s.code} · {s.phone}
                            </small>
                          </div>
                          <span
                            className={`badge ${s.faceEnrolled ? '' : 'amber'}`}
                          >
                            {shiftActive
                              ? 'On shift'
                              : s.faceEnrolled
                                ? 'Face ID'
                                : 'Setup Face ID'}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className={`face-card ${facePhase}`}>
                    <div className={`face-icon-ring ${facePhase}`}>
                      {facePhase === 'verified' ? (
                        <CheckCircle2 size={32} />
                      ) : (
                        <ScanFace size={32} />
                      )}
                      {facePhase === 'scanning' && <span className="face-scan-line" />}
                    </div>
                    <b>
                      {facePhase === 'scanning'
                        ? 'Scanning Face ID…'
                        : facePhase === 'verified'
                          ? 'Face ID Verified'
                          : currentStaff?.faceEnrolled
                            ? `Ready for ${currentStaff.name}`
                            : `First-time Face ID setup for ${currentStaff?.name}`}
                    </b>
                    <p className="muted">
                      Face ID sign-in opens Mobile POS for <b>5 hours</b> after
                      morning code verification.
                    </p>
                    <span className="biometric-pill">{biometricBadge}</span>
                  </div>

                  {err && (
                    <p role="alert" className="info-note auth-error">
                      {err}
                    </p>
                  )}

                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleFaceLogin()}
                  >
                    <ScanFace size={17} />
                    {busy
                      ? 'Verifying Face ID…'
                      : currentStaff?.faceEnrolled
                        ? 'Verify Face ID & Sign In'
                        : 'Enroll Face ID & Sign In'}
                  </Button>
                </>
              ) : (
                <div className="face-card">
                  <p className="muted">
                    No active staff enrolled yet. Ask the Store Owner to register
                    your profile inside the Owner section.
                  </p>
                </div>
              )}
            </div>

            <div className="auth-footer-bar">
              <small className="auth-footer-note">
                Staff Mobile POS · 5h Face ID &amp; Morning Code
              </small>
              <button
                type="button"
                className="owner-portal-link"
                title="Store Admin Access"
                onClick={() => {
                  setOwnerPortal(true);
                  setOwnerSubTab('unlock');
                  setErr('');
                }}
              >
                <Lock size={12} /> Admin
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="owner-portal-head">
              <div>
                <h2>
                  {ownerSubTab === 'unlock'
                    ? useEmailLogin
                      ? 'Owner Email Sign In'
                      : 'Owner Secret Code'
                    : ownerSubTab === 'owner-signup'
                      ? 'Create Owner Account'
                      : 'Register Staff Face ID'}
                </h2>
                <p className="muted" style={{ marginTop: 4 }}>
                  {ownerSubTab === 'unlock'
                    ? useEmailLogin
                      ? 'First-time device link using your Owner email & password.'
                      : 'Enter your permanent Owner secret code to open the Owner section.'
                    : ownerSubTab === 'owner-signup'
                      ? 'Set up your store owner account & permanent secret code.'
                      : 'Enroll a new staff member and capture their 5-angle Face ID.'}
                </p>
              </div>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setOwnerPortal(false);
                  setUseEmailLogin(false);
                  setErr('');
                }}
              >
                ← Staff Login
              </button>
            </div>

            <div className="owner-sub-tabs" role="tablist" aria-label="Owner Portal options">
              <button
                type="button"
                role="tab"
                aria-selected={ownerSubTab === 'unlock'}
                className={ownerSubTab === 'unlock' ? 'active' : ''}
                onClick={() => {
                  setOwnerSubTab('unlock');
                  setErr('');
                }}
              >
                <KeyRound size={14} /> Secret Code
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={ownerSubTab === 'owner-signup'}
                className={ownerSubTab === 'owner-signup' ? 'active' : ''}
                onClick={() => {
                  setOwnerSubTab('owner-signup');
                  setErr('');
                }}
              >
                <ShieldCheck size={14} /> Owner Sign Up
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={ownerSubTab === 'staff-signup'}
                className={ownerSubTab === 'staff-signup' ? 'active' : ''}
                onClick={() => {
                  setOwnerSubTab('staff-signup');
                  setErr('');
                }}
              >
                <UserPlus size={14} /> Staff Sign Up
              </button>
            </div>

            {ownerSubTab === 'unlock' && !useEmailLogin && (
              <form
                className="owner-login-form"
                onSubmit={handleOwnerSecretUnlock}
              >
                <label>
                  Permanent Owner Secret Code
                  <input
                    required
                    autoFocus
                    minLength={4}
                    type={passwordVisible ? 'text' : 'password'}
                    value={ownerSecretInput}
                    onChange={(e) => setOwnerSecretInput(e.target.value)}
                    placeholder="Enter your permanent secret code"
                  />
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={passwordVisible}
                    onChange={(e) => setPasswordVisible(e.target.checked)}
                  />{' '}
                  Show secret code
                </label>
                {err && (
                  <p role="alert" className="info-note auth-error">
                    {err}
                  </p>
                )}
                <Button type="submit" disabled={busy}>
                  <KeyRound size={16} />{' '}
                  {busy ? 'Opening Owner Section…' : 'Open Owner Section'}
                </Button>
                <button
                  type="button"
                  className="text-button auth-switch-link"
                  onClick={() => {
                    setUseEmailLogin(true);
                    setErr('');
                  }}
                >
                  First time on this device? Use Email &amp; Password →
                </button>
              </form>
            )}

            {ownerSubTab === 'unlock' && useEmailLogin && (
              <form className="owner-login-form" onSubmit={handleOwnerSignIn}>
                <label>
                  Owner email
                  <input
                    required
                    type="email"
                    autoComplete="username"
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    placeholder="Enter owner email"
                  />
                </label>
                <label>
                  Password
                  <input
                    required
                    minLength={4}
                    type={passwordVisible ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={ownerPassword}
                    onChange={(e) => setOwnerPassword(e.target.value)}
                    placeholder="Enter password"
                  />
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={passwordVisible}
                    onChange={(e) => setPasswordVisible(e.target.checked)}
                  />{' '}
                  Show password
                </label>
                {err && (
                  <p role="alert" className="info-note auth-error">
                    {err}
                  </p>
                )}
                <Button type="submit" disabled={busy}>
                  {busy ? 'Signing in…' : 'Sign In as Owner'}
                </Button>
                <button
                  type="button"
                  className="text-button auth-switch-link"
                  onClick={() => {
                    setUseEmailLogin(false);
                    setErr('');
                  }}
                >
                  ← Back to Permanent Secret Code login
                </button>
              </form>
            )}

            {ownerSubTab === 'owner-signup' && (
              <form className="owner-login-form" onSubmit={handleOwnerCreate}>
                <div className="owner-switch-strip">
                  <span>Want to register staff instead?</span>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setOwnerSubTab('staff-signup');
                      setErr('');
                    }}
                  >
                    Switch to Staff Sign Up →
                  </button>
                </div>
                <div className="auth-two-col">
                  <label>
                    Owner name
                    <input
                      required
                      value={signupOwnerName}
                      onChange={(e) => setSignupOwnerName(e.target.value)}
                      placeholder="Enter owner name"
                    />
                  </label>
                  <label>
                    Store name
                    <input
                      required
                      value={signupStoreName}
                      onChange={(e) => setSignupStoreName(e.target.value)}
                      placeholder="Enter store name"
                    />
                  </label>
                </div>
                <div className="auth-two-col">
                  <label>
                    Owner email
                    <input
                      required
                      type="email"
                      value={signupOwnerEmail}
                      onChange={(e) => setSignupOwnerEmail(e.target.value)}
                      placeholder="Enter owner email"
                    />
                  </label>
                  <label>
                    Mobile number
                    <input
                      required
                      type="tel"
                      value={signupOwnerPhone}
                      onChange={(e) => setSignupOwnerPhone(e.target.value)}
                      placeholder="Enter mobile number"
                    />
                  </label>
                </div>
                <div className="auth-two-col">
                  <label>
                    Password
                    <input
                      required
                      minLength={6}
                      type={passwordVisible ? 'text' : 'password'}
                      value={signupOwnerPass}
                      onChange={(e) => setSignupOwnerPass(e.target.value)}
                      placeholder="Min 6 characters"
                    />
                  </label>
                  <label>
                    Confirm password
                    <input
                      required
                      minLength={6}
                      type={passwordVisible ? 'text' : 'password'}
                      value={signupOwnerConfirm}
                      onChange={(e) => setSignupOwnerConfirm(e.target.value)}
                      placeholder="Re-enter password"
                    />
                  </label>
                </div>
                <label>
                  Permanent Owner Secret Code (for daily quick login)
                  <input
                    required
                    minLength={4}
                    type={passwordVisible ? 'text' : 'password'}
                    value={signupOwnerSecret}
                    onChange={(e) => setSignupOwnerSecret(e.target.value)}
                    placeholder="e.g. 2580 (min 4 characters)"
                  />
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={passwordVisible}
                    onChange={(e) => setPasswordVisible(e.target.checked)}
                  />{' '}
                  Show passwords &amp; secret code
                </label>
                {err && (
                  <p role="alert" className="info-note auth-error">
                    {err}
                  </p>
                )}
                <Button type="submit" disabled={busy}>
                  <UserPlus size={16} />{' '}
                  {busy ? 'Creating Owner Account…' : 'Create Owner Account'}
                </Button>
              </form>
            )}

            {ownerSubTab === 'staff-signup' && (
              <form className="face-login-box" onSubmit={handleFaceSignUp}>
                <div className="owner-switch-strip">
                  <span>Creating an Owner account?</span>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setOwnerSubTab('owner-signup');
                      setErr('');
                    }}
                  >
                    Switch to Owner Sign Up →
                  </button>
                </div>
                <div className="signup-steps">
                  <span className="active">1. Owner Verify</span>
                  <span className={facePhase !== 'idle' ? 'active' : ''}>
                    2. Staff Face ID
                  </span>
                  <span className={facePhase === 'verified' ? 'active' : ''}>
                    3. Ready
                  </span>
                </div>
                {(knownLocalSecret || isSupabaseConfigured()) && (
                  <label>
                    Owner Permanent Secret Code
                    <input
                      required={Boolean(knownLocalSecret)}
                      type="password"
                      value={staffApproveSecret}
                      onChange={(e) => setStaffApproveSecret(e.target.value)}
                      placeholder="Enter Owner secret code to approve"
                    />
                  </label>
                )}
                <label>
                  Staff full name
                  <input
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="Enter full name"
                  />
                </label>
                <div className="auth-two-col">
                  <label>
                    Staff code
                    <input
                      required
                      value={staffCode}
                      onChange={(e) => setStaffCode(e.target.value)}
                      placeholder="STAFF-001"
                    />
                  </label>
                  <label>
                    Mobile number
                    <input
                      required
                      type="tel"
                      value={staffPhone}
                      onChange={(e) => setStaffPhone(e.target.value)}
                      placeholder="Enter mobile number"
                    />
                  </label>
                </div>
                {err && (
                  <p role="alert" className="info-note auth-error">
                    {err}
                  </p>
                )}
                <Button type="submit" disabled={busy}>
                  <ScanFace size={17} />
                  {busy ? 'Enrolling Face ID…' : 'Register Staff & Enroll Face ID'}
                </Button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function FaceIdReCheckInGate({
  staff,
  lastSession,
  onVerify,
  onLogout,
}: {
  staff: StaffMember;
  lastSession: AttendanceSession | null;
  onVerify: () => Promise<void>;
  onLogout: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const expired =
    lastSession &&
    lastSession.checkOut === lastSession.expiresAt &&
    Date.now() >= Date.parse(lastSession.expiresAt);

  return (
    <div className="recheckin-gate">
      <div className="card recheckin-card">
        <div className="face-icon-ring">
          <ScanFace size={36} />
        </div>
        <span className="badge amber">
          {expired ? '5-Hour Face ID Expired' : 'Face ID Check-In Required'}
        </span>
        <h2>
          {expired
            ? 'Verify Face ID to continue'
            : 'Start your attendance shift'}
        </h2>
        <p className="muted">
          {expired
            ? `${staff.name}, your 5-hour Face ID attendance window ended at ${new Date(lastSession!.expiresAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}. Complete Face ID check-in once more to start a new 5-hour session.`
            : `${staff.name}, verify Face ID to record your attendance check-in and unlock mobile billing for 5 hours.`}
        </p>
        {lastSession && (
          <div className="info-note">
            Last shift: {new Date(lastSession.checkIn).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}{' '}
            →{' '}
            {lastSession.checkOut
              ? new Date(lastSession.checkOut).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
              : 'Active'}{' '}
            ({formatWorked(workedMinutes(lastSession))})
          </div>
        )}
        {err && (
          <p role="alert" className="info-note">
            {err}
          </p>
        )}
        <Button
          disabled={busy}
          onClick={async () => {
            setErr('');
            setBusy(true);
            try {
              await onVerify();
            } catch (e: any) {
              setErr(e?.message || 'Face ID check-in failed');
            } finally {
              setBusy(false);
            }
          }}
        >
          <ScanFace size={18} />
          {busy
            ? 'Checking Face ID…'
            : expired
              ? 'Face ID Re-Check-In (Start Next 5h)'
              : 'Check In with Face ID'}
        </Button>
        <Button variant="outline" onClick={onLogout}>
          <LogOut size={16} /> Sign out
        </Button>
      </div>
    </div>
  );
}

export function StaffMobileHome({
  db,
  staff,
  activeShift,
  nowMs,
  onNavigate,
  onCheckOut,
  onSimulateExpiry,
}: {
  db: State;
  staff: StaffMember;
  activeShift: AttendanceSession | null;
  nowMs: number;
  onNavigate: (page: string) => void;
  onCheckOut: () => void;
  onSimulateExpiry: () => void;
}) {
  const todayStr = new Date(nowMs).toDateString();
  const myTodaySales = db.sales.filter(
    (s) =>
      new Date(s.date).toDateString() === todayStr &&
      (s.staffId === staff.id || s.cashier === staff.name),
  );
  const summary = myTodaySales.reduce(
    (acc, s) => {
      const a = saleAmounts(s);
      return {
        mrp: acc.mrp + a.mrp,
        discount: acc.discount + a.discount,
        afterDiscount: acc.afterDiscount + a.afterDiscount,
        payable: acc.payable + a.payable,
      };
    },
    { mrp: 0, discount: 0, afterDiscount: 0, payable: 0 },
  );

  const staffPhoto = getFaceTemplatePhoto(staff.credentialId);
  const staffInitials = staff.name
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="staff-home">
      <div className="card shift-hero">
        <div className="shift-hero-top">
          <div className="staff-dir-person">
            <div className={`staff-face-thumb ${staffPhoto ? 'has-photo' : ''}`}>
              {staffPhoto ? (
                <img src={staffPhoto} alt={staff.name} />
              ) : (
                <span>{staffInitials || 'ST'}</span>
              )}
            </div>
            <div>
              <span className="badge">
                {activeShift ? 'Face ID Checked In' : 'Not Checked In'}
              </span>
              <h3>{staff.name}</h3>
              <small>{staff.code} · Mobile POS</small>
            </div>
          </div>
          <div className="face-pill">
            <Clock size={12} />
            <b>
              {activeShift
                ? formatRemaining(activeShift.expiresAt, nowMs)
                : 'Expired'}
            </b>
          </div>
        </div>
        {activeShift && (
          <div className="shift-meta">
            <div>
              <small>Check-in</small>
              <b>
                {new Date(activeShift.checkIn).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </b>
            </div>
            <div>
              <small>5h Expiry</small>
              <b>
                {new Date(activeShift.expiresAt).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </b>
            </div>
            <div>
              <small>Worked</small>
              <b>{formatWorked(workedMinutes(activeShift, nowMs))}</b>
            </div>
          </div>
        )}
        <div className="shift-actions-grid">
          <Button onClick={() => onNavigate('New Billing')}>
            <ShoppingBag size={15} /> New Bill
          </Button>
          <Button variant="outline" onClick={onCheckOut}>
            <LogOut size={14} /> Check out
          </Button>
        </div>
        <button
          type="button"
          className="text-button test-expiry-link"
          onClick={onSimulateExpiry}
        >
          <Clock size={12} /> Test 5h Face ID expiry
        </button>
      </div>

      <div className="kpi-grid">
        <div className="kpi card">
          <div className="kpi-top">
            <span>My bills today</span>
            <Receipt size={16} />
          </div>
          <strong>{String(myTodaySales.length).padStart(2, '0')}</strong>
          <small className="muted">Payable {money(summary.payable)}</small>
        </div>
        <div className="kpi card">
          <div className="kpi-top">
            <span>Total MRP</span>
            <ShoppingBag size={16} />
          </div>
          <strong>{money(summary.mrp)}</strong>
          <small className="muted">Before discounts</small>
        </div>
        <div className="kpi card">
          <div className="kpi-top">
            <span>Total discount</span>
            <RotateCcw size={16} />
          </div>
          <strong className="amber">{money(summary.discount)}</strong>
          <small className="muted">Catalog + bill off</small>
        </div>
        <div className="kpi card">
          <div className="kpi-top">
            <span>After discount</span>
            <CheckCircle2 size={16} />
          </div>
          <strong className="green">{money(summary.afterDiscount)}</strong>
          <small className="muted">Net sale amount</small>
        </div>
      </div>

      <div className="more-grid">
        <button className="card" onClick={() => onNavigate('New Billing')}>
          <ShoppingBag size={22} />
          <span>New Billing</span>
        </button>
        <button className="card" onClick={() => onNavigate('Inventory')}>
          <Boxes size={22} />
          <span>Stock</span>
        </button>
        <button className="card" onClick={() => onNavigate('Sales History')}>
          <Receipt size={22} />
          <span>Invoices</span>
        </button>
        <button
          className="card"
          onClick={() => onNavigate('Returns & Exchanges')}
        >
          <RotateCcw size={22} />
          <span>Sales Return</span>
        </button>
        <button className="card" onClick={() => onNavigate('Customers')}>
          <Users size={22} />
          <span>Customers</span>
        </button>
      </div>
    </div>
  );
}

export function StaffAttendanceView({
  db,
  isOwner,
  currentStaff,
  nowMs,
  dailyCode,
  onRegenerateDailyCode,
  onCopyDailyCode,
  onRegisterStaffWithFace,
  onAddStaff,
  onEditStaff,
  onDeleteStaff,
  onResetFace,
  onFaceCheckIn,
  onCheckOut,
  onSimulateExpiry,
}: {
  db: State;
  isOwner: boolean;
  currentStaff: StaffMember | null;
  nowMs: number;
  dailyCode?: string;
  onRegenerateDailyCode?: () => void;
  onCopyDailyCode?: () => void;
  onRegisterStaffWithFace?: () => void;
  onAddStaff: () => void;
  onEditStaff: (s: StaffMember) => void;
  onDeleteStaff?: (s: StaffMember) => void;
  onResetFace: (s: StaffMember) => void;
  onFaceCheckIn: (s: StaffMember, source: 'face-id' | 're-checkin') => Promise<void>;
  onCheckOut: (staffId: string) => void;
  onSimulateExpiry: (staffId: string) => void;
}) {
  const [staffFilter, setStaffFilter] = useState('All staff');
  const [busy, setBusy] = useState(false);
  const [previewFaceStaff, setPreviewFaceStaff] = useState<StaffMember | null>(
    null,
  );

  const visibleStaff = db.staff.filter((s) => !isLegacyDemoStaff(s));
  const hiddenDemoIds = new Set(
    db.staff.filter(isLegacyDemoStaff).map((s) => s.id),
  );

  const visibleSessions = db.attendance.filter((a) =>
    hiddenDemoIds.has(a.staffId)
      ? false
      : isOwner
        ? staffFilter === 'All staff' || a.staffId === staffFilter
        : a.staffId === currentStaff?.id,
  );

  const activeCount = visibleStaff.filter(
    (s) => !!activeAttendanceForStaff(db.attendance, s.id, nowMs),
  ).length;

  const totalMinutesLogged = visibleSessions.reduce(
    (sum, a) => sum + workedMinutes(a, nowMs),
    0,
  );

  const myActive = currentStaff
    ? activeAttendanceForStaff(db.attendance, currentStaff.id, nowMs)
    : null;

  const myPhoto = currentStaff ? getFaceTemplatePhoto(currentStaff.credentialId) : null;
  const myInitials = (currentStaff?.name || 'ST')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="attendance-page">
      {!isOwner && currentStaff && (
        <section className="card shift-hero">
          <div className="shift-hero-top">
            <div className="staff-dir-person">
              <div className={`staff-face-thumb ${myPhoto ? 'has-photo' : ''}`}>
                {myPhoto ? (
                  <img src={myPhoto} alt={currentStaff.name} />
                ) : (
                  <span>{myInitials}</span>
                )}
              </div>
              <div>
                <span className={`badge ${myActive ? '' : 'amber'}`}>
                  {myActive ? 'On shift · Face ID active' : 'Re-check-in needed'}
                </span>
                <h3>{currentStaff.name}</h3>
                <small>
                  5-hour Face ID attendance cycle · Auto-closes at 5h expiry
                </small>
              </div>
            </div>
            <div className="face-pill">
              <Clock size={14} />
              <b>
                {myActive
                  ? formatRemaining(myActive.expiresAt, nowMs)
                  : 'Session ended'}
              </b>
            </div>
          </div>
          {myActive && (
            <div className="shift-meta">
              <div>
                <small>Check-in</small>
                <b>
                  {new Date(myActive.checkIn).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </b>
              </div>
              <div>
                <small>5h Expiry</small>
                <b>
                  {new Date(myActive.expiresAt).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </b>
              </div>
              <div>
                <small>Worked</small>
                <b>{formatWorked(workedMinutes(myActive, nowMs))}</b>
              </div>
            </div>
          )}
          <div className="shift-actions">
            {myActive ? (
              <>
                <Button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onFaceCheckIn(currentStaff, 're-checkin');
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <RefreshCw size={15} /> Face ID Re-Check-In
                </Button>
                <Button
                  variant="outline"
                  onClick={() => onCheckOut(currentStaff.id)}
                >
                  Check out
                </Button>
                <Button
                  variant="outline"
                  onClick={() => onSimulateExpiry(currentStaff.id)}
                >
                  Test 5h expiry
                </Button>
              </>
            ) : (
              <Button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onFaceCheckIn(currentStaff, 're-checkin');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <ScanFace size={16} /> Check in with Face ID
              </Button>
            )}
          </div>
        </section>
      )}

      {isOwner && (
        <>
          <div className="kpi-grid">
            <div className="kpi card">
              <div className="kpi-top">
                <span>Staff members</span>
                <Users size={17} />
              </div>
              <strong>{String(visibleStaff.length).padStart(2, '0')}</strong>
              <small className="muted">
                {visibleStaff.filter((s) => s.active).length} active accounts
              </small>
            </div>
            <div className="kpi card">
              <div className="kpi-top">
                <span>Currently on shift</span>
                <UserCheck size={17} />
              </div>
              <strong className="green">
                {String(activeCount).padStart(2, '0')}
              </strong>
              <small className="muted">Active 5h Face ID sessions</small>
            </div>
            <div className="kpi card">
              <div className="kpi-top">
                <span>Face ID enrolled</span>
                <ScanFace size={17} />
              </div>
              <strong>
                {String(visibleStaff.filter((s) => s.faceEnrolled).length).padStart(
                  2,
                  '0',
                )}
              </strong>
              <small className="muted">Biometric ready</small>
            </div>
            <div className="kpi card">
              <div className="kpi-top">
                <span>Total hours logged</span>
                <Clock size={17} />
              </div>
              <strong>{formatWorked(totalMinutesLogged)}</strong>
              <small className="muted">
                {visibleSessions.length} attendance shifts
              </small>
            </div>
          </div>

          {dailyCode && (
            <div className="daily-code-card card">
              <div className="daily-code-left">
                <div className="live-icon">
                  <KeyRound size={20} />
                </div>
                <div>
                  <span className="badge">Today&apos;s Staff Morning Code</span>
                  <div className="daily-code-digits">{dailyCode}</div>
                  <small className="muted">
                    Staff must enter this code after Face ID verification to open
                    the Mobile POS today.
                  </small>
                </div>
              </div>
              <div className="inline-actions">
                {onCopyDailyCode && (
                  <Button variant="outline" onClick={onCopyDailyCode}>
                    <Copy size={15} /> Copy code
                  </Button>
                )}
                {onRegenerateDailyCode && (
                  <Button variant="outline" onClick={onRegenerateDailyCode}>
                    <RefreshCw size={15} /> New code
                  </Button>
                )}
              </div>
            </div>
          )}

          <section className="card">
            <div className="section-head">
              <div>
                <h3>Staff directory & Face ID status</h3>
                <p>
                  Staff sign in through the mobile POS using Face ID. Sessions
                  expire every 5 hours.
                </p>
              </div>
              <div className="inline-actions">
                {onRegisterStaffWithFace && (
                  <Button onClick={onRegisterStaffWithFace}>
                    <ScanFace size={16} /> Register Staff (Face ID)
                  </Button>
                )}
                <Button variant={onRegisterStaffWithFace ? 'outline' : 'default'} onClick={onAddStaff}>
                  <Plus size={16} /> Add staff
                </Button>
              </div>
            </div>
            <div className="table-wrap desktop-table-only">
              <table>
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th>Code & phone</th>
                    <th>Face ID</th>
                    <th>Current shift</th>
                    <th>Total worked</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleStaff.map((s) => {
                    const active = activeAttendanceForStaff(
                      db.attendance,
                      s.id,
                      nowMs,
                    );
                    const totalMin = db.attendance
                      .filter((a) => a.staffId === s.id)
                      .reduce((sum, a) => sum + workedMinutes(a, nowMs), 0);
                    const facePhoto = getFaceTemplatePhoto(s.credentialId);
                    const initials = s.name
                      .split(' ')
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase();
                    return (
                      <tr key={s.id}>
                        <td>
                          <div className="staff-dir-person">
                            <button
                              type="button"
                              className={`staff-face-thumb ${facePhoto ? 'has-photo' : ''}`}
                              disabled={!facePhoto}
                              title={
                                facePhoto
                                  ? `View ${s.name}'s enrolled Face ID photo`
                                  : 'Face photo captured on scan'
                              }
                              onClick={() => facePhoto && setPreviewFaceStaff(s)}
                            >
                              {facePhoto ? (
                                <img src={facePhoto} alt={`${s.name} face`} />
                              ) : (
                                <span>{initials || 'ST'}</span>
                              )}
                            </button>
                            <div>
                              <b>{s.name}</b>
                              <small>{s.active ? 'Active' : 'Inactive'}</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          {s.code}
                          <small>{s.phone}</small>
                        </td>
                        <td>
                          <span
                            className={`badge ${s.faceEnrolled ? '' : 'amber'}`}
                          >
                            {s.faceEnrolled
                              ? isCameraFaceCredential(s.credentialId)
                                ? 'Camera Face ID ✓'
                                : s.enrolledMode === 'webauthn'
                                  ? 'Device Face ID'
                                  : 'Setup Camera ID'
                              : 'Not enrolled'}
                          </span>
                        </td>
                        <td>
                          {active ? (
                            <span className="badge">
                              On shift · {formatRemaining(active.expiresAt, nowMs)}
                            </span>
                          ) : (
                            <span className="muted">Off shift</span>
                          )}
                        </td>
                        <td>
                          <b>{formatWorked(totalMin)}</b>
                        </td>
                        <td>
                          <div className="inline-actions">
                            <Button
                              variant="outline"
                              onClick={() => onEditStaff(s)}
                            >
                              Edit
                            </Button>
                            {s.faceEnrolled && (
                              <Button
                                variant="outline"
                                onClick={() => onResetFace(s)}
                              >
                                Reset Face ID
                              </Button>
                            )}
                            {onDeleteStaff && (
                              <button
                                type="button"
                                className="icon-btn"
                                aria-label={`Delete ${s.name}`}
                                onClick={() => onDeleteStaff(s)}
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!visibleStaff.length && (
                    <tr>
                      <td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                        No staff members enrolled yet. Click <b>+ Add staff</b> or use <b>Face ID Sign Up</b> to enroll with live camera.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="mobile-cards-only">
              {visibleStaff.map((s) => {
                const active = activeAttendanceForStaff(
                  db.attendance,
                  s.id,
                  nowMs,
                );
                const totalMin = db.attendance
                  .filter((a) => a.staffId === s.id)
                  .reduce((sum, a) => sum + workedMinutes(a, nowMs), 0);
                const facePhoto = getFaceTemplatePhoto(s.credentialId);
                const initials = s.name
                  .split(' ')
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase();
                return (
                  <div key={s.id} className="mobile-record-card">
                    <div className="mobile-record-top">
                      <div className="staff-dir-person">
                        <button
                          type="button"
                          className={`staff-face-thumb ${facePhoto ? 'has-photo' : ''}`}
                          disabled={!facePhoto}
                          onClick={() => facePhoto && setPreviewFaceStaff(s)}
                        >
                          {facePhoto ? (
                            <img src={facePhoto} alt={`${s.name} face`} />
                          ) : (
                            <span>{initials || 'ST'}</span>
                          )}
                        </button>
                        <div className="mobile-record-title">
                          <b>{s.name}</b>
                          <span>
                            {s.code} · {s.phone}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`badge ${s.faceEnrolled ? '' : 'amber'}`}
                      >
                        {s.faceEnrolled ? 'Face ID' : 'Unenrolled'}
                      </span>
                    </div>
                    <div className="mobile-record-sub">
                      <span>
                        {active
                          ? `On shift · ${formatRemaining(active.expiresAt, nowMs)}`
                          : 'Off shift'}
                      </span>
                      <b>Worked {formatWorked(totalMin)}</b>
                    </div>
                    <div className="inline-actions">
                      <Button variant="outline" onClick={() => onEditStaff(s)}>
                        Edit
                      </Button>
                      {s.faceEnrolled && (
                        <Button
                          variant="outline"
                          onClick={() => onResetFace(s)}
                        >
                          Reset Face ID
                        </Button>
                      )}
                      {onDeleteStaff && (
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Delete ${s.name}`}
                          onClick={() => onDeleteStaff(s)}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {!visibleStaff.length && (
                <div className="empty">
                  No staff members enrolled yet. Add staff or use Face ID Sign Up.
                </div>
              )}
            </div>
          </section>
        </>
      )}

      <section className="card section-space">
        <div className="section-head">
          <div>
            <h3>Attendance calculation log (5-hour Face ID cycle)</h3>
            <p>
              Each Face ID check-in opens a 5-hour shift. Expired sessions
              automatically cap at 5h 00m until the next Face ID check-in.
            </p>
          </div>
          {isOwner && (
            <div className="inline-actions">
              <select
                aria-label="Filter by staff"
                value={staffFilter}
                onChange={(e) => setStaffFilter(e.target.value)}
              >
                <option value="All staff">All staff</option>
                {visibleStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <Button
                variant="outline"
                onClick={() =>
                  csv(
                    visibleSessions.map((a) => ({
                      Staff: a.staffName,
                      CheckIn: a.checkIn,
                      CheckOut: a.checkOut ?? '',
                      ExpiresAt: a.expiresAt,
                      Method: a.source,
                      Worked: formatWorked(workedMinutes(a, nowMs)),
                    })),
                    'attendance.csv',
                  )
                }
              >
                <Download size={15} /> Export
              </Button>
            </div>
          )}
        </div>
        <div className="table-wrap desktop-table-only">
          <table>
            <thead>
              <tr>
                <th>Staff</th>
                <th>Check-in</th>
                <th>5h Expiry / Check-out</th>
                <th>Method</th>
                <th>Worked</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {visibleSessions.map((a) => {
                const isOpen = !a.checkOut && nowMs < Date.parse(a.expiresAt);
                const expiredAuto =
                  a.checkOut === a.expiresAt ||
                  (!a.checkOut && nowMs >= Date.parse(a.expiresAt));
                return (
                  <tr key={a.id}>
                    <td>
                      <b>{a.staffName}</b>
                      <small>
                        {new Date(a.checkIn).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </small>
                    </td>
                    <td>
                      {new Date(a.checkIn).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td>
                      {new Date(a.checkOut ?? a.expiresAt).toLocaleTimeString(
                        'en-IN',
                        {
                          hour: '2-digit',
                          minute: '2-digit',
                        },
                      )}
                      <small>
                        {a.checkOut
                          ? expiredAuto
                            ? 'Auto-closed at 5h expiry'
                            : 'Checked out'
                          : formatRemaining(a.expiresAt, nowMs)}
                      </small>
                    </td>
                    <td>
                      <span className="payment-tag">
                        {a.source === 're-checkin'
                          ? 'Face ID Re-Check-In'
                          : a.source === 'face-id'
                            ? 'Face ID Login'
                            : 'Manual'}
                      </span>
                    </td>
                    <td>
                      <b>{formatWorked(workedMinutes(a, nowMs))}</b>
                    </td>
                    <td>
                      <span
                        className={`badge ${isOpen ? '' : expiredAuto ? 'amber' : ''}`}
                      >
                        {isOpen
                          ? 'On shift'
                          : expiredAuto
                            ? '5h Expired'
                            : 'Completed'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!visibleSessions.length && (
            <div className="empty">No attendance sessions recorded yet.</div>
          )}
        </div>
        <div className="mobile-cards-only">
          {visibleSessions.map((a) => {
            const isOpen = !a.checkOut && nowMs < Date.parse(a.expiresAt);
            const expiredAuto =
              a.checkOut === a.expiresAt ||
              (!a.checkOut && nowMs >= Date.parse(a.expiresAt));
            return (
              <div key={a.id} className="mobile-record-card">
                <div className="mobile-record-top">
                  <div className="mobile-record-title">
                    <b>{a.staffName}</b>
                    <span>
                      {new Date(a.checkIn).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </span>
                  </div>
                  <div className="mobile-record-badges">
                    <span className="payment-tag">
                      {a.source === 're-checkin'
                        ? 'Re-Check-In'
                        : a.source === 'face-id'
                          ? 'Face ID'
                          : 'Manual'}
                    </span>
                    <span
                      className={`badge ${isOpen ? '' : expiredAuto ? 'amber' : ''}`}
                    >
                      {isOpen
                        ? 'On shift'
                        : expiredAuto
                          ? '5h Expired'
                          : 'Completed'}
                    </span>
                  </div>
                </div>
                <div className="mobile-metric-grid">
                  <div>
                    <small>Check-in</small>
                    <b>
                      {new Date(a.checkIn).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </b>
                  </div>
                  <div>
                    <small>{a.checkOut ? 'Check-out' : '5h Expiry'}</small>
                    <b>
                      {new Date(a.checkOut ?? a.expiresAt).toLocaleTimeString(
                        'en-IN',
                        {
                          hour: '2-digit',
                          minute: '2-digit',
                        },
                      )}
                    </b>
                  </div>
                  <div>
                    <small>Worked</small>
                    <b className="green">
                      {formatWorked(workedMinutes(a, nowMs))}
                    </b>
                  </div>
                </div>
              </div>
            );
          })}
          {!visibleSessions.length && (
            <div className="empty">No attendance sessions recorded yet.</div>
          )}
        </div>
      </section>

      {previewFaceStaff && getFaceTemplatePhoto(previewFaceStaff.credentialId) && (
        <Modal
          title={`${previewFaceStaff.name} · Enrolled Face ID`}
          onClose={() => setPreviewFaceStaff(null)}
        >
          <div className="staff-face-preview-modal">
            <img
              src={getFaceTemplatePhoto(previewFaceStaff.credentialId)!}
              alt={`${previewFaceStaff.name} enrolled face`}
            />
            <div>
              <b>{previewFaceStaff.name}</b>
              <p className="muted">
                {previewFaceStaff.code} · {previewFaceStaff.phone}
              </p>
              <span className="badge">Camera Face ID ✓</span>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function ThreePriceReportTables({
  products,
  sales,
  returns,
  period,
  setPeriod,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  onSelectSale,
}: {
  products: Product[];
  sales: Sale[];
  returns: any[];
  period: string;
  setPeriod: (p: string) => void;
  startDate: string;
  setStartDate: (d: string) => void;
  endDate: string;
  setEndDate: (d: string) => void;
  onSelectSale: (s: Sale) => void;
}) {
  const [itemQuery, setItemQuery] = useState('');
  const [soldOnly, setSoldOnly] = useState(true);

  const isToday = period === 'Today';
  const soldColLabel = isToday ? 'Today sold stock' : 'Sold stock';
  const returnColLabel = isToday ? 'Today return stock' : 'Return stock';

  const itemSales = buildItemSalesReport(products, sales);
  const filteredItemRows = itemSales.rows.filter(
    (r) =>
      (!soldOnly || r.soldQty > 0) &&
      `${r.name} ${r.sku} ${r.size} ${r.color}`
        .toLowerCase()
        .includes(itemQuery.toLowerCase()),
  );
  const filteredItemTotals = filteredItemRows.reduce(
    (acc, r) => ({
      stock: acc.stock + r.stock,
      soldQty: acc.soldQty + r.soldQty,
      remainingStock: acc.remainingStock + r.remainingStock,
      mrp: acc.mrp + r.mrp,
      discount: acc.discount + r.discount,
      salePrice: acc.salePrice + r.salePrice,
      purchasePrice: acc.purchasePrice + r.purchasePrice,
      profitAmount: acc.profitAmount + r.profitAmount,
    }),
    {
      stock: 0,
      soldQty: 0,
      remainingStock: 0,
      mrp: 0,
      discount: 0,
      salePrice: 0,
      purchasePrice: 0,
      profitAmount: 0,
    },
  );

  const itemReturns = buildItemReturnsReport(products, returns);
  const filteredReturnRows = itemReturns.rows.filter((r) =>
    `${r.name} ${r.sku} ${r.details}`
      .toLowerCase()
      .includes(itemQuery.toLowerCase()),
  );
  const filteredReturnTotals = filteredReturnRows.reduce(
    (acc, r) => ({
      stock: acc.stock + r.stock,
      returnQty: acc.returnQty + r.returnQty,
      remainingStock: acc.remainingStock + r.remainingStock,
      mrp: acc.mrp + r.mrp,
      discount: acc.discount + r.discount,
      salePrice: acc.salePrice + r.salePrice,
      purchasePrice: acc.purchasePrice + r.purchasePrice,
      profitAmount: acc.profitAmount + r.profitAmount,
    }),
    {
      stock: 0,
      returnQty: 0,
      remainingStock: 0,
      mrp: 0,
      discount: 0,
      salePrice: 0,
      purchasePrice: 0,
      profitAmount: 0,
    },
  );

  const prodCostById = new Map(products.map((p) => [p.id, p.cost ?? 0]));
  const activeReportSales = sales.filter(
    (s) => effectiveSaleLines(s).returnStatus !== 'full',
  );
  const invoiceCost = (s: Sale) =>
    Math.round(
      effectiveSaleLines(s).lines.reduce(
        (sum, { line: l, netQty }) =>
          sum + (prodCostById.get(l.product.id) ?? l.product.cost ?? 0) * netQty,
        0,
      ),
    );

  const invoiceTotals = activeReportSales.reduce(
    (acc, s) => {
      const a = saleAmounts(s, products);
      const qty = effectiveSaleLines(s).netQty;
      const purchasePrice = a.purchasePrice || invoiceCost(s);
      const profitAmount = Math.round(a.afterDiscount - purchasePrice);
      return {
        qty: acc.qty + qty,
        mrp: acc.mrp + a.mrp,
        discount: acc.discount + a.discount,
        afterDiscount: acc.afterDiscount + a.afterDiscount,
        purchasePrice: acc.purchasePrice + purchasePrice,
        profitAmount: acc.profitAmount + profitAmount,
      };
    },
    {
      qty: 0,
      mrp: 0,
      discount: 0,
      afterDiscount: 0,
      purchasePrice: 0,
      profitAmount: 0,
    },
  );

  const periods = [
    'Today',
    'Yesterday',
    'This Week',
    'This Month',
    'This Year',
    'Custom',
    'All',
  ];

  return (
    <>
      <section className="card report-filter-bar">
        <div className="report-filter-top">
          <div>
            <h3>Day & period filter</h3>
            <small>
              Filter stock sales and sales return tables by day or date range.
            </small>
          </div>
          <div className="period-pills">
            {periods.map((pName) => (
              <button
                key={pName}
                type="button"
                className={period === pName ? 'active' : ''}
                onClick={() => setPeriod(pName)}
              >
                {pName}
              </button>
            ))}
          </div>
        </div>
        <div className="report-filter-controls">
          <div className="search-box">
            <Search size={16} />
            <input
              placeholder="Search item, SKU, size, colour…"
              value={itemQuery}
              onChange={(e) => setItemQuery(e.target.value)}
            />
          </div>
          {period === 'Custom' && (
            <div className="date-control">
              <input
                aria-label="Report start date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
              <input
                aria-label="Report end date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          )}
          <label className="check-label">
            <input
              type="checkbox"
              checked={soldOnly}
              onChange={(e) => setSoldOnly(e.target.checked)}
            />{' '}
            Sold items only
          </label>
        </div>
      </section>

      <section className="card section-space">
        <div className="section-head">
          <div>
            <h3>
              Item-wise stock & sales report · {period}
            </h3>
            <p>
              Items, Stock, {soldColLabel}, Remaining stock, Purchase price,
              MRP, Discount, Sale price & Profit amount (with totals row).
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() =>
              csv(
                filteredItemRows.map((r, idx) => ({
                  Sl_No: idx + 1,
                  Item: r.name,
                  SKU: r.sku,
                  Size: r.size,
                  Colour: r.color,
                  Stock: r.stock,
                  [soldColLabel]: r.soldQty,
                  Remaining_Stock: r.remainingStock,
                  Purchase_Price: r.purchasePrice,
                  MRP: r.mrp,
                  Discount: r.discount,
                  Sale_Price: r.salePrice,
                  Profit_Amount: r.profitAmount,
                })),
                'item-sales-stock-report.csv',
              )
            }
          >
            <Download size={15} /> Export Sales CSV
          </Button>
        </div>
        <div className="table-wrap desktop-table-only">
          <table>
            <thead>
              <tr>
                <th>Sl No</th>
                <th>Items</th>
                <th>Stock</th>
                <th>{soldColLabel}</th>
                <th>Remaining stock</th>
                <th>Purchase price</th>
                <th>MRP</th>
                <th>Discount</th>
                <th>Sale price</th>
                <th>Profit amount</th>
              </tr>
            </thead>
            <tbody>
              {filteredItemRows.map((r, idx) => (
                <tr key={r.id}>
                  <td className="muted">
                    <b>{idx + 1}</b>
                  </td>
                  <td>
                    <b>{r.name}</b>
                    <small>
                      {r.size} · {r.color} · {r.sku} · MRP{' '}
                      {money(r.unitMrp)} · Cost {money(r.unitCost)}
                    </small>
                  </td>
                  <td>{r.stock}</td>
                  <td>
                    <span
                      className={`badge stock-badge ${r.soldQty > 0 ? '' : 'neutral'}`}
                    >
                      {r.soldQty}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`badge stock-badge ${r.remainingStock <= 5 ? 'amber' : ''}`}
                    >
                      {r.remainingStock}
                    </span>
                  </td>
                  <td>{money(r.purchasePrice)}</td>
                  <td>{money(r.mrp)}</td>
                  <td className="amber">− {money(r.discount)}</td>
                  <td>
                    <b className="green">{money(r.salePrice)}</b>
                  </td>
                  <td>
                    <b className={r.profitAmount < 0 ? 'amber' : 'green'}>
                      {money(r.profitAmount)}
                    </b>
                  </td>
                </tr>
              ))}
            </tbody>
            {filteredItemRows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={2}>
                    <b>All total ({filteredItemRows.length} items)</b>
                  </td>
                  <td>
                    <b>{filteredItemTotals.stock}</b>
                  </td>
                  <td>
                    <b>{filteredItemTotals.soldQty}</b>
                  </td>
                  <td>
                    <b>{filteredItemTotals.remainingStock}</b>
                  </td>
                  <td>
                    <b>{money(filteredItemTotals.purchasePrice)}</b>
                  </td>
                  <td>
                    <b>{money(filteredItemTotals.mrp)}</b>
                  </td>
                  <td className="amber">
                    <b>− {money(filteredItemTotals.discount)}</b>
                  </td>
                  <td className="green">
                    <b>{money(filteredItemTotals.salePrice)}</b>
                  </td>
                  <td
                    className={
                      filteredItemTotals.profitAmount < 0 ? 'amber' : 'green'
                    }
                  >
                    <b>{money(filteredItemTotals.profitAmount)}</b>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
          {!filteredItemRows.length && (
            <div className="empty">
              No items match this day/filter. Try selecting Today, This Week, or
              All.
            </div>
          )}
        </div>
        <div className="mobile-cards-only">
          {filteredItemRows.map((r, idx) => (
            <div key={r.id} className="mobile-record-card">
              <div className="mobile-record-top">
                <div className="mobile-record-title">
                  <b>
                    #{idx + 1} · {r.name}
                  </b>
                  <span>
                    {r.size} · {r.color} · {r.sku}
                  </span>
                </div>
                <span className="badge">{r.soldQty} sold</span>
              </div>
              <div className="mobile-record-sub">
                <span>Stock {r.stock}</span>
                <span>Rem {r.remainingStock}</span>
              </div>
              <div className="mobile-metric-grid">
                <div>
                  <small>MRP</small>
                  <b>{money(r.mrp)}</b>
                </div>
                <div>
                  <small>Discount</small>
                  <b className="amber">−{money(r.discount)}</b>
                </div>
                <div>
                  <small>Sale</small>
                  <b className="green">{money(r.salePrice)}</b>
                </div>
                <div>
                  <small>Purchase</small>
                  <b>{money(r.purchasePrice)}</b>
                </div>
                <div>
                  <small>Profit</small>
                  <b className={r.profitAmount < 0 ? 'amber' : 'green'}>
                    {money(r.profitAmount)}
                  </b>
                </div>
              </div>
            </div>
          ))}
          {filteredItemRows.length > 0 && (
            <div className="mobile-record-card mobile-total-card">
              <b>All total ({filteredItemRows.length} items)</b>
              <div className="mobile-metric-grid">
                <div>
                  <small>Sold / Rem</small>
                  <b>
                    {filteredItemTotals.soldQty} /{' '}
                    {filteredItemTotals.remainingStock}
                  </b>
                </div>
                <div>
                  <small>MRP</small>
                  <b>{money(filteredItemTotals.mrp)}</b>
                </div>
                <div>
                  <small>Discount</small>
                  <b className="amber">−{money(filteredItemTotals.discount)}</b>
                </div>
                <div>
                  <small>Sale</small>
                  <b className="green">{money(filteredItemTotals.salePrice)}</b>
                </div>
                <div>
                  <small>Purchase</small>
                  <b>{money(filteredItemTotals.purchasePrice)}</b>
                </div>
                <div>
                  <small>Profit</small>
                  <b
                    className={
                      filteredItemTotals.profitAmount < 0 ? 'amber' : 'green'
                    }
                  >
                    {money(filteredItemTotals.profitAmount)}
                  </b>
                </div>
              </div>
            </div>
          )}
          {!filteredItemRows.length && (
            <div className="empty">
              No items match this day/filter. Try selecting Today, This Week, or
              All.
            </div>
          )}
        </div>
      </section>

      <section className="card section-space">
        <div className="section-head">
          <div>
            <h3>Sales return report · {period}</h3>
            <p>
              Items, Stock, {returnColLabel}, Remaining stock, Purchase price,
              MRP, Discount, Sale price & Profit amount (with totals row).
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() =>
              csv(
                filteredReturnRows.map((r, idx) => ({
                  Sl_No: idx + 1,
                  Item: r.name,
                  SKU: r.sku,
                  Details: r.details,
                  Stock: r.stock,
                  [returnColLabel]: r.returnQty,
                  Remaining_Stock: r.remainingStock,
                  Purchase_Price: r.purchasePrice,
                  MRP: r.mrp,
                  Discount: r.discount,
                  Sale_Price: r.salePrice,
                  Profit_Amount: r.profitAmount,
                })),
                'sales-return-report.csv',
              )
            }
          >
            <Download size={15} /> Export Return CSV
          </Button>
        </div>
        <div className="table-wrap desktop-table-only">
          <table>
            <thead>
              <tr>
                <th>Sl No</th>
                <th>Items</th>
                <th>Stock</th>
                <th>{returnColLabel}</th>
                <th>Remaining stock</th>
                <th>Purchase price</th>
                <th>MRP</th>
                <th>Discount</th>
                <th>Sale price</th>
                <th>Profit amount</th>
              </tr>
            </thead>
            <tbody>
              {filteredReturnRows.map((r, idx) => (
                <tr key={r.id}>
                  <td className="muted">
                    <b>{idx + 1}</b>
                  </td>
                  <td>
                    <b>{r.name}</b>
                    <small>
                      {r.size} · {r.color} · {r.sku}
                      {r.details ? ` · ${r.details}` : ''}
                    </small>
                  </td>
                  <td>{r.stock}</td>
                  <td>
                    <span className="badge stock-badge amber">
                      {r.returnQty}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`badge stock-badge ${r.remainingStock <= 5 ? 'amber' : ''}`}
                    >
                      {r.remainingStock}
                    </span>
                  </td>
                  <td>{money(r.purchasePrice)}</td>
                  <td>{money(r.mrp)}</td>
                  <td className="amber">− {money(r.discount)}</td>
                  <td>
                    <b>{money(r.salePrice)}</b>
                  </td>
                  <td>
                    <b className={r.profitAmount < 0 ? 'amber' : ''}>
                      {money(r.profitAmount)}
                    </b>
                  </td>
                </tr>
              ))}
            </tbody>
            {filteredReturnRows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={2}>
                    <b>All total ({filteredReturnRows.length} items)</b>
                  </td>
                  <td>
                    <b>{filteredReturnTotals.stock}</b>
                  </td>
                  <td>
                    <b>{filteredReturnTotals.returnQty}</b>
                  </td>
                  <td>
                    <b>{filteredReturnTotals.remainingStock}</b>
                  </td>
                  <td>
                    <b>{money(filteredReturnTotals.purchasePrice)}</b>
                  </td>
                  <td>
                    <b>{money(filteredReturnTotals.mrp)}</b>
                  </td>
                  <td className="amber">
                    <b>− {money(filteredReturnTotals.discount)}</b>
                  </td>
                  <td>
                    <b>{money(filteredReturnTotals.salePrice)}</b>
                  </td>
                  <td>
                    <b>{money(filteredReturnTotals.profitAmount)}</b>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
          {!filteredReturnRows.length && (
            <div className="empty">No sales returns recorded in {period}.</div>
          )}
        </div>
        <div className="mobile-cards-only">
          {filteredReturnRows.map((r, idx) => (
            <div key={r.id} className="mobile-record-card">
              <div className="mobile-record-top">
                <div className="mobile-record-title">
                  <b>
                    #{idx + 1} · {r.name}
                  </b>
                  <span>
                    {r.size} · {r.sku}
                  </span>
                </div>
                <span className="badge amber">{r.returnQty} ret</span>
              </div>
              {r.details && (
                <div className="mobile-record-sub">
                  <span>{r.details}</span>
                  <span>Rem {r.remainingStock}</span>
                </div>
              )}
              <div className="mobile-metric-grid">
                <div>
                  <small>MRP</small>
                  <b>{money(r.mrp)}</b>
                </div>
                <div>
                  <small>Discount</small>
                  <b className="amber">−{money(r.discount)}</b>
                </div>
                <div>
                  <small>Sale</small>
                  <b>{money(r.salePrice)}</b>
                </div>
                <div>
                  <small>Purchase</small>
                  <b>{money(r.purchasePrice)}</b>
                </div>
                <div>
                  <small>Profit</small>
                  <b>{money(r.profitAmount)}</b>
                </div>
              </div>
            </div>
          ))}
          {!filteredReturnRows.length && (
            <div className="empty">No sales returns recorded in {period}.</div>
          )}
        </div>
      </section>

      <section className="card section-space">
        <div className="section-head">
          <div>
            <h3>Invoice-wise 3-price report · {period}</h3>
            <p>
              MRP, Discount, After-discount amount, Purchase price & Profit
              amount per invoice.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() =>
              csv(
                activeReportSales.map((s, idx) => {
                  const a = saleAmounts(s, products);
                  const purchasePrice = a.purchasePrice || invoiceCost(s);
                  const profitAmount = Math.round(
                    a.afterDiscount - purchasePrice,
                  );
                  return {
                    Sl_No: idx + 1,
                    Invoice: s.id,
                    Date: s.date,
                    Customer: s.customer,
                    Purchase_Price: purchasePrice,
                    Qty: effectiveSaleLines(s).netQty,
                    MRP: a.mrp,
                    Discount: a.discount,
                    After_Discount_Sale_Amount: a.afterDiscount,
                    Profit_Amount: profitAmount,
                    Payment: s.payment,
                  };
                }),
                'sales-3price-report.csv',
              )
            }
          >
            <Download size={15} /> Export Invoice CSV
          </Button>
        </div>
        <div className="three-price-strip five">
          <div>
            <small>1. PURCHASE PRICE</small>
            <strong>{money(invoiceTotals.purchasePrice)}</strong>
          </div>
          <div>
            <small>2. TOTAL MRP</small>
            <strong>{money(invoiceTotals.mrp)}</strong>
          </div>
          <div>
            <small>3. TOTAL DISCOUNT</small>
            <strong className="amber">− {money(invoiceTotals.discount)}</strong>
          </div>
          <div>
            <small>4. AFTER DISCOUNT AMOUNT</small>
            <strong className="green">
              {money(invoiceTotals.afterDiscount)}
            </strong>
          </div>
          <div>
            <small>5. PROFIT AMOUNT</small>
            <strong
              className={invoiceTotals.profitAmount < 0 ? 'amber' : 'green'}
            >
              {money(invoiceTotals.profitAmount)}
            </strong>
          </div>
        </div>
        <div className="table-wrap desktop-table-only">
          <table>
            <thead>
              <tr>
                <th>Sl No</th>
                <th>Invoice</th>
                <th>Customer & date</th>
                <th>Purchase price</th>
                <th>Qty</th>
                <th>MRP</th>
                <th>Discount</th>
                <th>After Discount Amount</th>
                <th>Profit amount</th>
              </tr>
            </thead>
            <tbody>
              {activeReportSales.slice(0, 50).map((s, idx) => {
                const a = saleAmounts(s, products);
                const qty = effectiveSaleLines(s).netQty;
                const purchasePrice = a.purchasePrice || invoiceCost(s);
                const profitAmount = Math.round(
                  a.afterDiscount - purchasePrice,
                );
                return (
                  <tr key={s.id} onClick={() => onSelectSale(s)}>
                    <td className="muted">
                      <b>{idx + 1}</b>
                    </td>
                    <td>
                      <b>{s.id}</b>
                      <small>
                        {s.cashier} · {s.payment}
                      </small>
                    </td>
                    <td>
                      {s.customer}
                      <small>
                        {new Date(s.date).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </small>
                    </td>
                    <td>{money(purchasePrice)}</td>
                    <td>{qty}</td>
                    <td>{money(a.mrp)}</td>
                    <td className="amber">− {money(a.discount)}</td>
                    <td>
                      <b className="green">{money(a.afterDiscount)}</b>
                    </td>
                    <td>
                      <b className={profitAmount < 0 ? 'amber' : 'green'}>
                        {money(profitAmount)}
                      </b>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {activeReportSales.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={3}>
                    <b>Total ({activeReportSales.length} invoices)</b>
                  </td>
                  <td>
                    <b>{money(invoiceTotals.purchasePrice)}</b>
                  </td>
                  <td>
                    <b>{invoiceTotals.qty}</b>
                  </td>
                  <td>
                    <b>{money(invoiceTotals.mrp)}</b>
                  </td>
                  <td className="amber">
                    <b>− {money(invoiceTotals.discount)}</b>
                  </td>
                  <td className="green">
                    <b>{money(invoiceTotals.afterDiscount)}</b>
                  </td>
                  <td
                    className={
                      invoiceTotals.profitAmount < 0 ? 'amber' : 'green'
                    }
                  >
                    <b>{money(invoiceTotals.profitAmount)}</b>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
          {!activeReportSales.length && (
            <div className="empty">No sales recorded in this period.</div>
          )}
        </div>
        <div className="mobile-cards-only">
          {activeReportSales.slice(0, 50).map((s, idx) => {
            const a = saleAmounts(s, products);
            const qty = effectiveSaleLines(s).netQty;
            const purchasePrice = a.purchasePrice || invoiceCost(s);
            const profitAmount = Math.round(a.afterDiscount - purchasePrice);
            return (
              <button
                type="button"
                key={s.id}
                className="mobile-record-card"
                onClick={() => onSelectSale(s)}
              >
                <div className="mobile-record-top">
                  <div className="mobile-record-title">
                    <b>
                      #{idx + 1} · {s.id}
                    </b>
                    <span>{s.customer}</span>
                  </div>
                  <span className="payment-tag">{s.payment}</span>
                </div>
                <div className="mobile-record-sub">
                  <span>
                    {new Date(s.date).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                    })}
                  </span>
                  <span>
                    {qty} pcs · {s.cashier}
                  </span>
                </div>
                <div className="mobile-metric-grid">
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
                  <div>
                    <small>Purchase</small>
                    <b>{money(purchasePrice)}</b>
                  </div>
                  <div>
                    <small>Profit</small>
                    <b className={profitAmount < 0 ? 'amber' : 'green'}>
                      {money(profitAmount)}
                    </b>
                  </div>
                </div>
              </button>
            );
          })}
          {!sales.length && (
            <div className="empty">No sales recorded in this period.</div>
          )}
        </div>
      </section>
    </>
  );
}

export function ProfileSection({
  db,
  isStaff,
  canSwitchToOwner = true,
  currentStaff,
  currentOwner,
  activeShift,
  nowMs,
  onReEnrollStaffFace,
  onResetStaffFace,
  onSwitchRole,
  onOpenStaffAttendance,
  onSignOut,
}: {
  db: State;
  isStaff: boolean;
  canSwitchToOwner?: boolean;
  currentStaff?: StaffMember;
  currentOwner?: OwnerAccount;
  activeShift: AttendanceSession | null;
  nowMs: number;
  onReEnrollStaffFace: (staff: StaffMember) => Promise<void>;
  onResetStaffFace: (staff: StaffMember) => void;
  onSwitchRole: () => void;
  onOpenStaffAttendance: () => void;
  onSignOut: () => void;
}) {
  const [platformBio, setPlatformBio] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [confirmResetId, setConfirmResetId] = useState('');

  useEffect(() => {
    canUsePlatformFaceId().then(setPlatformBio).catch(() => setPlatformBio(false));
  }, []);

  const displayName = isStaff
    ? (currentStaff?.name ?? 'Staff')
    : (currentOwner?.name ?? 'Store Owner');
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const activeStaffList = db.staff.filter(
    (s) => s.active && !isLegacyDemoStaff(s),
  );
  const onShiftCount = activeStaffList.filter((s) =>
    Boolean(activeAttendanceForStaff(db.attendance, s.id, nowMs)),
  ).length;
  const enrolledCount = activeStaffList.filter((s) => s.faceEnrolled).length;

  async function runReEnroll(st: StaffMember) {
    setConfirmResetId('');
    setBusyId(st.id);
    try {
      await onReEnrollStaffFace(st);
    } finally {
      setBusyId('');
    }
  }

  return (
    <section className="profile-section">
      <div className="card profile-header-card">
        <div className="profile-id-row">
          <div className="avatar profile-avatar">
            {isStaff && getFaceTemplatePhoto(currentStaff?.credentialId) ? (
              <img
                src={getFaceTemplatePhoto(currentStaff?.credentialId)!}
                alt={displayName}
              />
            ) : (
              initials || 'UP'
            )}
          </div>
          <div className="profile-id-meta">
            <div className="profile-name-line">
              <h2>{displayName}</h2>
              <span className="badge">
                {isStaff ? 'Staff Mobile POS' : 'Store Owner'}
              </span>
            </div>
            <p className="profile-contact">
              {isStaff
                ? `${currentStaff?.code ?? 'STAFF'} · ${currentStaff?.phone ?? ''}`
                : (currentOwner?.email ?? 'Database Owner Account')}
            </p>
            <small className="muted">
              {db.settings.name} · {db.settings.address}
            </small>
          </div>
        </div>
      </div>

      {isStaff && currentStaff ? (
        <div className="card profile-subcard">
          <div className="profile-card-head">
            <div className="profile-card-title">
              <Clock size={15} />
              <span>5-hour Face ID Shift</span>
            </div>
            <span className={`pill ${activeShift ? 'good' : ''}`}>
              {activeShift
                ? `On shift · ${formatRemaining(activeShift.expiresAt, nowMs)}`
                : 'Off shift'}
            </span>
          </div>
          <div className="profile-metrics">
            <div>
              <small>Check-in</small>
              <b>
                {activeShift
                  ? new Date(activeShift.checkIn).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '—'}
              </b>
            </div>
            <div>
              <small>5h Expiry</small>
              <b>
                {activeShift
                  ? new Date(activeShift.expiresAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '—'}
              </b>
            </div>
            <div>
              <small>Worked</small>
              <b>
                {activeShift
                  ? formatWorked(workedMinutes(activeShift, nowMs))
                  : '0m'}
              </b>
            </div>
          </div>
        </div>
      ) : (
        <div className="card profile-subcard">
          <div className="profile-card-head">
            <div className="profile-card-title">
              <Users size={15} />
              <span>Store & Team Overview</span>
            </div>
            <Button
              variant="outline"
              onClick={onOpenStaffAttendance}
            >
              <UserCheck size={14} /> Attendance
            </Button>
          </div>
          <div className="profile-metrics">
            <div>
              <small>Active Staff</small>
              <b>{activeStaffList.length}</b>
            </div>
            <div>
              <small>On Shift Now</small>
              <b className="green">{onShiftCount}</b>
            </div>
            <div>
              <small>Face ID Ready</small>
              <b>
                {enrolledCount}/{activeStaffList.length}
              </b>
            </div>
          </div>
        </div>
      )}

      <div className="card profile-subcard profile-security-card">
        <div className="profile-card-head">
          <div className="profile-card-title">
            <ShieldCheck size={15} />
            <span>Face ID & Security</span>
          </div>
          {isStaff && currentStaff ? (
            <span className={`pill ${currentStaff.faceEnrolled ? 'good' : 'warn'}`}>
              {currentStaff.faceEnrolled
                ? isCameraFaceCredential(currentStaff.credentialId)
                  ? 'Camera Face ID ✓'
                  : currentStaff.enrolledMode === 'webauthn'
                    ? 'Device Face ID'
                    : 'Face ID Active'
                : 'Reset / Not enrolled'}
            </span>
          ) : (
            <span className="biometric-pill">
              {platformBio ? 'Camera + Device Face ID Ready' : 'Live Camera Face ID Ready'}
            </span>
          )}
        </div>

        {isStaff && currentStaff ? (
          <>
            <p className="profile-hint">
              Biometric 5h shift login · reset anytime to register a new Face ID.
            </p>
            {busyId === currentStaff.id && (
              <div className="face-card compact scanning">
                <div className="face-icon-ring scanning">
                  <ScanFace size={24} />
                  <span className="face-scan-line" />
                </div>
                <small>Registering updated Face ID…</small>
              </div>
            )}
            {confirmResetId === currentStaff.id && (
              <div className="profile-confirm-box">
                <small>
                  Reset saved Face ID for <b>{currentStaff.name}</b>? You will
                  need to re-enroll Face ID before your next biometric login.
                </small>
                <div className="profile-confirm-actions">
                  <Button
                    variant="outline"
                    onClick={() => setConfirmResetId('')}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={() => {
                      onResetStaffFace(currentStaff);
                      setConfirmResetId('');
                    }}
                  >
                    Confirm Reset
                  </Button>
                </div>
              </div>
            )}
            <div className="profile-action-row">
              <Button
                variant="outline"
                disabled={busyId === currentStaff.id}
                onClick={() => runReEnroll(currentStaff)}
              >
                <ScanFace size={15} />{' '}
                {currentStaff.faceEnrolled
                  ? 'Update Face ID'
                  : 'Enroll Face ID'}
              </Button>
              <Button
                variant="outline"
                className="danger-outline"
                disabled={
                  !currentStaff.faceEnrolled || busyId === currentStaff.id
                }
                onClick={() => setConfirmResetId(currentStaff.id)}
              >
                <RotateCcw size={15} /> Reset Face ID
              </Button>
            </div>
          </>
        ) : (
          <div className="profile-staff-list">
            <p className="profile-hint">
              Reset a staff member&apos;s Face ID if switching devices or re-enrolling.
            </p>
            {activeStaffList.map((st) => (
              <div key={st.id} className="profile-staff-row">
                <div className="profile-staff-info">
                  <b>{st.name}</b>
                  <small>
                    {st.code} ·{' '}
                    {st.faceEnrolled
                      ? isCameraFaceCredential(st.credentialId)
                        ? 'Camera Face ID ✓'
                        : st.enrolledMode === 'webauthn'
                          ? 'Device Face ID'
                          : 'Face ID Enrolled'
                      : 'Not enrolled'}
                  </small>
                </div>
                <div className="profile-staff-btns">
                  {confirmResetId === st.id ? (
                    <>
                      <Button
                        variant="outline"
                        onClick={() => setConfirmResetId('')}
                      >
                        Cancel
                      </Button>
                      <Button
                        onClick={() => {
                          onResetStaffFace(st);
                          setConfirmResetId('');
                        }}
                      >
                        Confirm
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        variant="outline"
                        disabled={busyId === st.id}
                        onClick={() => runReEnroll(st)}
                      >
                        <RefreshCw size={13} />{' '}
                        {st.faceEnrolled ? 'Update' : 'Enroll'}
                      </Button>
                      <Button
                        variant="outline"
                        className="danger-outline"
                        disabled={!st.faceEnrolled || busyId === st.id}
                        onClick={() => setConfirmResetId(st.id)}
                      >
                        <RotateCcw size={13} /> Reset
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card profile-subcard">
        <div className="profile-card-head">
          <div className="profile-card-title">
            <CheckCircle2 size={15} />
            <span>Workspace & Session</span>
          </div>
        </div>
        <div className="profile-action-row">
          {(!isStaff || canSwitchToOwner) && (
            <Button variant="outline" onClick={onSwitchRole}>
              {isStaff ? 'Switch to Owner view' : 'Switch to Staff App'}
            </Button>
          )}
          <Button
            variant="outline"
            className="danger-outline"
            onClick={onSignOut}
          >
            <LogOut size={15} /> Sign out
          </Button>
        </div>
      </div>
    </section>
  );
}

export function ProductGroupTables({
  mode,
  readOnly = false,
  groups,
  selectedKey,
  onSelectKey,
  onAddSize,
  onAdjustStock,
  onEdit,
  onEditGroup,
  onDuplicate,
  onDelete,
  onMergeDuplicates,
}: {
  mode: 'Products' | 'Inventory';
  readOnly?: boolean;
  groups: ProductGroup[];
  selectedKey: string;
  onSelectKey: (key: string) => void;
  onAddSize: (sample: Product) => void;
  onAdjustStock: (p: Product) => void;
  onEdit: (p: Product) => void;
  onEditGroup?: (group: ProductGroup) => void;
  onDuplicate: (p: Product) => void;
  onDelete: (p: Product) => void;
  onMergeDuplicates?: (groupName: string) => void;
}) {
  const formatRange = (min: number, max: number) =>
    min === max ? money(min) : `${money(min)}–${money(max)}`;

  return (
    <section className="card">
      <div className="table-wrap desktop-table-only">
        <table>
          <thead>
            <tr>
              <th>Sl No</th>
              <th>Product Name</th>
              <th>Category</th>
              {!readOnly && <th>Purchase price</th>}
              <th>MRP</th>
              <th>Max Disc</th>
              <th>Sizes & Qty</th>
              <th>Total Qty</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g, idx) => {
              const isSelected = selectedKey === g.key;
              const duplicateGroups = findDuplicateVariantGroups(g.variants);
              return (
                <Fragment key={g.key}>
                  <tr
                    className={isSelected ? 'selected-group-row' : undefined}
                    onClick={() => onSelectKey(isSelected ? '' : g.key)}
                  >
                    <td className="muted">
                      <b>{idx + 1}</b>
                    </td>
                    <td>
                      <b>{g.name}</b>
                      <small>
                        {g.variants.length}{' '}
                        {g.variants.length === 1 ? 'size' : 'sizes'}
                        {g.brand ? ` · ${g.brand}` : ''}
                      </small>
                    </td>
                    <td>{g.category}</td>
                    {!readOnly && <td>{formatRange(g.minCost, g.maxCost)}</td>}
                    <td>{formatRange(g.minMrp, g.maxMrp)}</td>
                    <td>{g.maxDiscountLabel}</td>
                    <td>
                      <div className="size-chip-row">
                        {g.variants.map((v) => (
                          <span
                            key={v.id}
                            className={`size-qty-pill ${v.stock <= v.min ? 'warn' : ''}`}
                          >
                            {v.size || 'Std'}: <b>{v.stock}</b>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`badge stock-badge ${g.totalStock === 0 || g.hasLowOrEmpty ? 'amber' : ''}`}
                      >
                        {g.totalStock}
                      </span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="group-action-btns">
                        {!readOnly && onEditGroup && (
                          <Button
                            variant="outline"
                            onClick={() => onEditGroup(g)}
                          >
                            <Pencil size={14} /> Edit
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          onClick={() => onSelectKey(isSelected ? '' : g.key)}
                        >
                          {isSelected ? (
                            <>
                              <ChevronDown size={15} /> Hide sizes
                            </>
                          ) : (
                            <>
                              <ChevronRight size={15} /> View sizes
                            </>
                          )}
                        </Button>
                      </div>
                    </td>
                  </tr>
                  {isSelected && (
                    <tr className="expanded-size-row">
                      <td colSpan={readOnly ? 8 : 9}>
                        <div className="size-subpanel">
                          <div className="size-subpanel-head">
                            <div>
                              <h4>
                                {g.name} · Size-wise Quantity Breakdown
                              </h4>
                              <small>
                                {g.variants.length}{' '}
                                {g.variants.length === 1 ? 'size' : 'sizes'} ·
                                Total stock: <b>{g.totalStock} pcs</b>
                              </small>
                            </div>
                            {!readOnly && (
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                {duplicateGroups.length > 0 && onMergeDuplicates && (
                                  <Button
                                    variant="outline"
                                    onClick={() => onMergeDuplicates(g.name)}
                                  >
                                    Merge duplicate {duplicateGroups.map((d) => d.size || 'size').join(', ')}
                                  </Button>
                                )}
                                <Button
                                  variant="outline"
                                  onClick={() => onAddSize(g.variants[0])}
                                >
                                  <Plus size={14} /> Add size
                                </Button>
                              </div>
                            )}
                          </div>
                          <table className="size-subtable">
                            <thead>
                              <tr>
                                <th>Sl No</th>
                                <th>Size</th>
                                <th>Colour</th>
                                <th>SKU</th>
                                {!readOnly && <th>Purchase (₹)</th>}
                                <th>MRP (₹)</th>
                                <th>Max Disc (₹)</th>
                                <th>Quantity</th>
                                <th>Status</th>
                                {!readOnly && <th>Actions</th>}
                              </tr>
                            </thead>
                            <tbody>
                              {g.variants.map((v, vIdx) => (
                                <tr key={v.id}>
                                  <td className="muted">
                                    <b>{vIdx + 1}</b>
                                  </td>
                                  <td>
                                    <span className="size-badge">
                                      {v.size || '—'}
                                    </span>
                                  </td>
                                  <td>{v.color || '—'}</td>
                                  <td className="muted">{v.sku}</td>
                                  {!readOnly && <td>{money(v.cost)}</td>}
                                  <td>{money(Math.max(v.mrp || v.price, v.price))}</td>
                                  <td>
                                    {v.maxDiscount !== undefined
                                      ? money(v.maxDiscount)
                                      : '—'}
                                  </td>
                                  <td>
                                    <span
                                      className={`badge stock-badge ${v.stock <= v.min ? 'amber' : ''}`}
                                    >
                                      {v.stock}
                                    </span>
                                  </td>
                                  <td>
                                    <span
                                      className={`badge ${v.stock <= v.min ? 'amber' : ''}`}
                                    >
                                      {v.stock === 0
                                        ? 'Out of stock'
                                        : v.stock <= v.min
                                          ? 'Low stock'
                                          : 'In stock'}
                                    </span>
                                  </td>
                                  {!readOnly && (
                                    <td>
                                      <div className="size-row-actions">
                                        {mode === 'Inventory' ? (
                                          <Button
                                            variant="outline"
                                            onClick={() => onAdjustStock(v)}
                                          >
                                            <Plus size={14} /> Adjust stock
                                          </Button>
                                        ) : (
                                          <>
                                            <Button
                                              variant="outline"
                                              onClick={() => onEdit(v)}
                                            >
                                              Edit
                                            </Button>
                                            <button
                                              className="icon-btn"
                                              aria-label={`Duplicate ${v.name} ${v.size}`}
                                              title="Duplicate size"
                                              onClick={() => onDuplicate(v)}
                                            >
                                              <ClipboardList size={15} />
                                            </button>
                                            <button
                                              className={`icon-btn ${v.stock > 0 ? 'delete-blocked' : ''}`}
                                              aria-label={
                                                v.stock > 0
                                                  ? `Cannot delete while stock is ${v.stock}`
                                                  : `Delete ${v.name} ${v.size}`
                                              }
                                              title={
                                                v.stock > 0
                                                  ? `Stock must be 0 to delete (current: ${v.stock})`
                                                  : `Delete ${v.name} ${v.size}`
                                              }
                                              onClick={() => onDelete(v)}
                                            >
                                              <Trash2 size={15} />
                                            </button>
                                          </>
                                        )}
                                      </div>
                                    </td>
                                  )}
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr>
                                <td colSpan={readOnly ? 6 : 7}>
                                  <b>
                                    All Sizes Total ({g.variants.length}{' '}
                                    {g.variants.length === 1 ? 'size' : 'sizes'})
                                  </b>
                                </td>
                                <td>
                                  <b>{g.totalStock}</b>
                                </td>
                                <td colSpan={readOnly ? 1 : 2} />
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {!groups.length && (
          <div className="empty">No matching products found.</div>
        )}
      </div>

      <div className="mobile-cards-only">
        {groups.map((g, idx) => {
          const isSelected = selectedKey === g.key;
          const duplicateGroups = findDuplicateVariantGroups(g.variants);
          return (
            <div key={g.key} className="mobile-record-card">
              <button
                type="button"
                className="mobile-group-trigger"
                onClick={() => onSelectKey(isSelected ? '' : g.key)}
              >
                <div className="mobile-record-top">
                  <div className="mobile-record-title">
                    <b>
                      #{idx + 1} · {g.name}
                    </b>
                    <span>
                      {g.category}
                      {g.brand ? ` · ${g.brand}` : ''} · {g.variants.length}{' '}
                      {g.variants.length === 1 ? 'size' : 'sizes'}
                    </span>
                  </div>
                  <span
                    className={`badge stock-badge ${g.totalStock === 0 || g.hasLowOrEmpty ? 'amber' : ''}`}
                  >
                    {g.totalStock} qty
                  </span>
                </div>
                <div className="size-chip-row">
                  {g.variants.map((v) => (
                    <span
                      key={v.id}
                      className={`size-qty-pill ${v.stock <= v.min ? 'warn' : ''}`}
                    >
                      {v.size || 'Std'}: <b>{v.stock}</b>
                    </span>
                  ))}
                </div>
                <div className="mobile-record-sub">
                  {!readOnly && (
                    <span>Purchase {formatRange(g.minCost, g.maxCost)}</span>
                  )}
                  <span>MRP {formatRange(g.minMrp, g.maxMrp)}</span>
                </div>
              </button>
              {!readOnly && onEditGroup && (
                <div className="group-action-btns" style={{ marginTop: 8 }}>
                  <Button
                    variant="outline"
                    onClick={() => onEditGroup(g)}
                  >
                    <Pencil size={13} /> Edit all sizes
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => onSelectKey(isSelected ? '' : g.key)}
                  >
                    {isSelected ? 'Hide sizes' : 'View sizes'}
                  </Button>
                </div>
              )}
              {isSelected && (
                <div className="mobile-size-breakdown">
                  <div className="mobile-size-head">
                    <b>Sizes & Quantities</b>
                    {!readOnly && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {duplicateGroups.length > 0 && onMergeDuplicates && (
                          <Button
                            variant="outline"
                            onClick={() => onMergeDuplicates(g.name)}
                          >
                            Merge {duplicateGroups.map((d) => d.size || 'dup').join(', ')}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          onClick={() => onAddSize(g.variants[0])}
                        >
                          <Plus size={13} /> Add size
                        </Button>
                      </div>
                    )}
                  </div>
                  {g.variants.map((v) => (
                    <div key={v.id} className="mobile-size-row">
                      <div className="mobile-size-meta">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="size-badge">{v.size || 'Std'}</span>
                          {v.color ? <b>{v.color}</b> : null}
                        </div>
                        <small>
                          {v.sku}
                          {!readOnly ? ` · Cost ${money(v.cost)}` : ''} · MRP{' '}
                          {money(Math.max(v.mrp || v.price, v.price))}
                        </small>
                      </div>
                      <span
                        className={`badge stock-badge ${v.stock <= v.min ? 'amber' : ''}`}
                      >
                        {v.stock}
                      </span>
                      {!readOnly && (
                        <div className="size-row-actions">
                          {mode === 'Inventory' ? (
                            <Button
                              variant="outline"
                              onClick={() => onAdjustStock(v)}
                            >
                              <Plus size={13} /> Stock
                            </Button>
                          ) : (
                            <>
                              <Button
                                variant="outline"
                                onClick={() => onEdit(v)}
                              >
                                Edit
                              </Button>
                              <button
                                className={`icon-btn ${v.stock > 0 ? 'delete-blocked' : ''}`}
                                aria-label={`Delete ${v.name} ${v.size}`}
                                onClick={() => onDelete(v)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {!groups.length && (
          <div className="empty">No matching products found.</div>
        )}
      </div>
    </section>
  );
}

export type PurchaseRecord = {
  id: string;
  productId?: string;
  product: string;
  supplier?: string;
  quantity: number;
  price: number;
  tax?: number;
  amount?: number;
  total?: number;
  unpaid?: boolean;
  date: string;
};

function purchaseRowTotal(p: PurchaseRecord): number {
  const raw = p.total ?? p.amount;
  if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
    const num = Number(raw);
    if (Number.isFinite(num)) return num;
  }
  const qty = Number(p.quantity) || 0;
  const price = Number(p.price) || 0;
  const tax = Number(p.tax) || 0;
  return qty * price * (1 + tax / 100);
}

function formatPurchaseDateLabel(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  const d = new Date(`${dateKey}T12:00:00`);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function PurchaseEntriesView({
  products,
  purchases,
  period,
  setPeriod,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  dateMatches,
  onNewPurchase,
  onTogglePaid,
  onDeletePurchase,
}: {
  products: Product[];
  purchases: PurchaseRecord[];
  period: string;
  setPeriod: (p: string) => void;
  startDate: string;
  setStartDate: (d: string) => void;
  endDate: string;
  setEndDate: (d: string) => void;
  dateMatches: (d: string) => boolean;
  onNewPurchase: () => void;
  onTogglePaid: (p: PurchaseRecord) => void;
  onDeletePurchase: (p: PurchaseRecord) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Paid' | 'Unpaid'>('All');
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const selectedReportDate = period === 'Custom' && startDate && startDate === endDate ? startDate : '';

  const productById = new Map(products.map((pr) => [pr.id, pr]));

  const filtered = purchases
    .filter((p) => {
      if (period === 'Custom' ? !purchaseMatchesRange(p.date, startDate, endDate) : !dateMatches(p.date)) return false;
      if (statusFilter === 'Paid' && p.unpaid) return false;
      if (statusFilter === 'Unpaid' && !p.unpaid) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      const linked = p.productId ? productById.get(p.productId) : undefined;
      return `${p.id} ${p.product} ${p.supplier ?? ''} ${linked?.sku ?? ''} ${linked?.size ?? ''}`
        .toLowerCase()
        .includes(q);
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const totalQty = filtered.reduce((s, p) => s + (Number(p.quantity) || 0), 0);
  const displayedStockIds = new Set(filtered.flatMap(p => p.productId && productById.has(p.productId) ? [p.productId] : []));
  const totalCurrentStock = [...displayedStockIds].reduce((sum, id) => sum + (Number(productById.get(id)?.stock) || 0), 0);
  const totalAmount = filtered.reduce((s, p) => s + purchaseRowTotal(p), 0);
  const unpaidEntries = filtered.filter((p) => Boolean(p.unpaid));
  const unpaidTotal = unpaidEntries.reduce((s, p) => s + purchaseRowTotal(p), 0);

  const dateGroupsMap = new Map<
    string,
    {
      dateKey: string;
      rows: PurchaseRecord[];
      totalQty: number;
      paidAmount: number;
      unpaidAmount: number;
      totalAmount: number;
    }
  >();

  filtered.forEach((p) => {
    const key = purchaseDateKey(p.date);
    const amt = purchaseRowTotal(p);
    const qty = Number(p.quantity) || 0;
    const cur = dateGroupsMap.get(key) ?? {
      dateKey: key,
      rows: [],
      totalQty: 0,
      paidAmount: 0,
      unpaidAmount: 0,
      totalAmount: 0,
    };
    cur.rows.push(p);
    cur.totalQty += qty;
    cur.totalAmount += amt;
    if (p.unpaid) cur.unpaidAmount += amt;
    else cur.paidAmount += amt;
    dateGroupsMap.set(key, cur);
  });

  const dateGroups = [...dateGroupsMap.values()].sort((a, b) =>
    b.dateKey.localeCompare(a.dateKey),
  );

  return (
    <div className="purchase-entries-stack">
      <div className="card toolbar">
        <div className="search-box">
          <Search size={16} />
          <input
            aria-label="Search purchases"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, product, size, or supplier"
          />
        </div>
        <div className="date-control">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            aria-label="Purchase period"
          >
            {[
              'All',
              'Today',
              'Yesterday',
              'This Week',
              'This Month',
              'This Year',
              'Custom',
            ].map((x) => (
              <option key={x} value={x}>
                {x === 'All' ? 'All dates' : x}
              </option>
            ))}
          </select>
          {period === 'Custom' && (
            <>
              <input
                type="date"
                aria-label="Start date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
              <input
                type="date"
                aria-label="End date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </>
          )}
        </div>
        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'All' | 'Paid' | 'Unpaid')
          }
          aria-label="Payment status"
        >
          <option value="All">All status</option>
          <option value="Paid">Paid</option>
          <option value="Unpaid">Unpaid</option>
        </select>
        <Button onClick={onNewPurchase}>
          <Plus size={17} /> New purchase entry
        </Button>
        <Button variant="outline" onClick={() => setCalendarOpen(true)}><CalendarDays size={17}/> Purchase calendar</Button>
      </div>

      {calendarOpen && <PurchaseCalendar purchases={purchases} selectedDate={selectedReportDate} onClose={() => setCalendarOpen(false)} onSelect={date => {
        setPeriod('Custom'); setStartDate(date); setEndDate(date);
        setSearch(''); setStatusFilter('All'); setExpandedDate(date); setCalendarOpen(false);
      }}/>}
      {selectedReportDate && <div className="purchase-calendar-report" role="status"><div><CalendarDays size={21}/><div><strong>Purchase report · {formatPurchaseDateLabel(selectedReportDate)}</strong><small>{filtered.length} {filtered.length === 1 ? 'entry' : 'entries'} · {totalQty} pieces · {money(totalAmount)}</small></div></div><Button variant="outline" onClick={() => {setPeriod('All');setStartDate('');setEndDate('');setExpandedDate(null);}}>Show all dates</Button></div>}

      <section className="kpi-grid">
        <div className="card kpi">
          <div className="kpi-top">
            <span>Purchase entries</span>
            <span className="kpi-icon">
              <Truck size={16} />
            </span>
          </div>
          <strong>{filtered.length}</strong>
          <div className="kpi-foot">
            <span>
              {filtered.length - unpaidEntries.length} paid ·{' '}
              {unpaidEntries.length} unpaid
            </span>
          </div>
        </div>
        <div className="card kpi">
          <div className="kpi-top">
            <span>Total qty purchased</span>
            <span className="kpi-icon blue">
              <ShoppingBag size={16} />
            </span>
          </div>
          <strong>{totalQty}</strong>
          <div className="kpi-foot">
            <span>Across {dateGroups.length} days</span>
          </div>
        </div>
        <div className="card kpi">
          <div className="kpi-top">
            <span>Total purchase amount</span>
            <span className="kpi-icon">
              <Receipt size={16} />
            </span>
          </div>
          <strong>{money(totalAmount)}</strong>
          <div className="kpi-foot">
            <span>Incl. purchase tax</span>
          </div>
        </div>
        <div className="card kpi">
          <div className="kpi-top">
            <span>Unpaid payable</span>
            <span className="kpi-icon amber">
              <Clock size={16} />
            </span>
          </div>
          <strong className={unpaidTotal > 0 ? 'amber' : ''}>
            {money(unpaidTotal)}
          </strong>
          <div className="kpi-foot">
            <span>{unpaidEntries.length} pending entries</span>
          </div>
        </div>
      </section>

      <div className="card transactions-card">
        <div className="section-head">
          <div>
            <h3>Purchase Entries Table</h3>
            <p>
              Itemized stock inward entries ({filtered.length} shown). Total Qty shows current stock for each product and size.
            </p>
          </div>
          <Button
            variant="outline"
            disabled={!filtered.length}
            onClick={() =>
              csv(
                filtered.map((p, idx) => {
                  const linked = p.productId
                    ? productById.get(p.productId)
                    : undefined;
                  return {
                    slNo: idx + 1,
                    id: p.id,
                    date: purchaseDateKey(p.date),
                    product: p.product,
                    size: linked?.size ?? '',
                    supplier: p.supplier || 'Direct / In-house',
                    lastUpdateQty: Number(p.quantity) || 0,
                    totalQty: linked ? Number(linked.stock) || 0 : '',
                    unitPrice: Number(p.price) || 0,
                    taxPercent: Number(p.tax) || 0,
                    totalAmount: purchaseRowTotal(p),
                    status: p.unpaid ? 'Unpaid' : 'Paid',
                  };
                }),
                'purchase-entries.csv',
              )
            }
          >
            <Download size={15} /> Export Entries
          </Button>
        </div>

        <div className="table-wrap desktop-table-only">
          <table>
            <thead>
              <tr>
                <th>Sl No</th>
                <th>Entry ID</th>
                <th>Date</th>
                <th>Product &amp; Size</th>
                <th>Supplier</th>
                <th>Last Update Qty</th>
                <th>Total Qty</th>
                <th>Unit Price</th>
                <th>Tax</th>
                <th>Total Amount</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p, idx) => {
                const linked = p.productId
                  ? productById.get(p.productId)
                  : undefined;
                const rowAmt = purchaseRowTotal(p);
                return (
                  <tr key={p.id}>
                    <td className="muted">
                      <b>{idx + 1}</b>
                    </td>
                    <td>
                      <b>{p.id}</b>
                    </td>
                    <td>{formatPurchaseDateLabel(purchaseDateKey(p.date))}</td>
                    <td>
                      <b>{p.product}</b>
                      {linked?.size &&
                      !p.product
                        .toLowerCase()
                        .includes(`(${linked.size.toLowerCase()})`) ? (
                        <small>{linked.size}</small>
                      ) : null}
                    </td>
                    <td>{p.supplier || 'Direct / In-house'}</td>
                    <td>
                      <span className="badge stock-badge">{p.quantity}</span>
                    </td>
                    <td title={linked ? 'Current available stock for this product and size' : 'Product is no longer in the catalog'}>
                      {linked ? <span className={`badge stock-badge ${linked.stock <= linked.min ? 'amber' : ''}`}>{linked.stock}</span> : <span className="muted">—</span>}
                    </td>
                    <td>{money(Number(p.price) || 0)}</td>
                    <td>{Number(p.tax) || 0}%</td>
                    <td>
                      <b>{money(rowAmt)}</b>
                    </td>
                    <td>
                      <span className={`badge ${p.unpaid ? 'amber' : ''}`}>
                        {p.unpaid ? 'Unpaid' : 'Paid'}
                      </span>
                    </td>
                    <td>
                      <div className="size-row-actions">
                        <Button
                          variant="outline"
                          onClick={() => onTogglePaid(p)}
                        >
                          {p.unpaid ? 'Mark paid' : 'Mark unpaid'}
                        </Button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Delete purchase ${p.id}`}
                          onClick={() => onDeletePurchase(p)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {filtered.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={5}>
                    <b>All total ({filtered.length} entries)</b>
                  </td>
                  <td>
                    <b>{totalQty}</b>
                  </td>
                  <td title="Current stock of distinct product sizes shown; repeated purchase rows are counted once">
                    <b>{displayedStockIds.size ? totalCurrentStock : '—'}</b>
                    {displayedStockIds.size > 0 && <small>{displayedStockIds.size} distinct sizes</small>}
                  </td>
                  <td />
                  <td />
                  <td>
                    <b>{money(totalAmount)}</b>
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="mobile-cards-only">
          {filtered.map((p, idx) => {
            const rowAmt = purchaseRowTotal(p);
            const linked = p.productId ? productById.get(p.productId) : undefined;
            return (
              <div key={p.id} className="mobile-record-card">
                <div className="mobile-record-top">
                  <div className="mobile-record-title">
                    <b>
                      #{idx + 1} · {p.id}
                    </b>
                    <span>{p.product}</span>
                    <span>
                      {formatPurchaseDateLabel(purchaseDateKey(p.date))} ·{' '}
                      {p.supplier || 'Direct / In-house'}
                    </span>
                  </div>
                  <div className="mobile-record-right">
                    <b>{money(rowAmt)}</b>
                    <span className={`badge ${p.unpaid ? 'amber' : ''}`}>
                      {p.unpaid ? 'Unpaid' : 'Paid'}
                    </span>
                  </div>
                </div>
                <div className="mobile-record-sub">
                  <span>Last Update Qty: {p.quantity}</span>
                  <span>Total Qty: {linked ? linked.stock : '—'}</span>
                  <span>Unit: {money(Number(p.price) || 0)}</span>
                  <span>Tax: {Number(p.tax) || 0}%</span>
                </div>
                <div className="size-row-actions" style={{ marginTop: 8 }}>
                  <Button variant="outline" onClick={() => onTogglePaid(p)}>
                    {p.unpaid ? 'Mark paid' : 'Mark unpaid'}
                  </Button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete purchase ${p.id}`}
                    onClick={() => onDeletePurchase(p)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {!filtered.length && (
          <div className="empty">
            <Truck size={36} />
            <h3>
              {purchases.length
                ? 'No matching purchase entries'
                : 'Ready to restock?'}
            </h3>
            <p>
              {purchases.length
                ? 'Try clearing the search query or changing the date range.'
                : 'Record a purchase to add multi-size inventory and track supplier payable.'}
            </p>
            <Button onClick={onNewPurchase}>Add purchase entry</Button>
          </div>
        )}
      </div>

      <div className="card transactions-card">
        <div className="section-head">
          <div>
            <h3>Date-wise Purchase Report Table</h3>
            <p>
              Daily purchase summary across {dateGroups.length}{' '}
              {dateGroups.length === 1 ? 'day' : 'days'} — click a date to inspect
              size-wise entries
            </p>
          </div>
          <Button
            variant="outline"
            disabled={!dateGroups.length}
            onClick={() =>
              csv(
                dateGroups.map((g, idx) => ({
                  slNo: idx + 1,
                  purchaseDate: g.dateKey,
                  entries: g.rows.length,
                  products: g.rows
                    .map((r) => `${r.product} x${r.quantity}`)
                    .join('; '),
                  totalQty: g.totalQty,
                  paidAmount: g.paidAmount,
                  unpaidAmount: g.unpaidAmount,
                  totalPurchaseAmount: g.totalAmount,
                })),
                'date-wise-purchase-report.csv',
              )
            }
          >
            <Download size={15} /> Export Date Report
          </Button>
        </div>

        <div className="table-wrap desktop-table-only">
          <table>
            <thead>
              <tr>
                <th>Sl No</th>
                <th>Purchase Date</th>
                <th>Entries</th>
                <th>Products &amp; Sizes</th>
                <th>Total Qty</th>
                <th>Paid Amount</th>
                <th>Unpaid Amount</th>
                <th>Total Purchase Amount</th>
              </tr>
            </thead>
            <tbody>
              {dateGroups.map((g, idx) => {
                const isOpen = expandedDate === g.dateKey;
                return (
                  <Fragment key={g.dateKey}>
                    <tr
                      className={isOpen ? 'selected-group-row' : ''}
                      onClick={() => setExpandedDate(isOpen ? null : g.dateKey)}
                    >
                      <td className="muted">
                        <b>{idx + 1}</b>
                      </td>
                      <td>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          {isOpen ? (
                            <ChevronDown size={15} />
                          ) : (
                            <ChevronRight size={15} />
                          )}
                          <b>{formatPurchaseDateLabel(g.dateKey)}</b>
                        </div>
                      </td>
                      <td>{g.rows.length}</td>
                      <td>
                        <div className="size-chip-row">
                          {g.rows.slice(0, 4).map((r) => (
                            <span key={r.id} className="size-qty-pill">
                              {r.product}: <b>{r.quantity}</b>
                            </span>
                          ))}
                          {g.rows.length > 4 && (
                            <span className="size-qty-pill">
                              +{g.rows.length - 4} more
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className="badge stock-badge">{g.totalQty}</span>
                      </td>
                      <td>{money(g.paidAmount)}</td>
                      <td>
                        {g.unpaidAmount > 0 ? (
                          <span className="badge amber">
                            {money(g.unpaidAmount)}
                          </span>
                        ) : (
                          money(0)
                        )}
                      </td>
                      <td>
                        <b>{money(g.totalAmount)}</b>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="expanded-size-row">
                        <td colSpan={8}>
                          <div className="size-subpanel">
                            <div className="size-subpanel-head">
                              <div>
                                <h4>
                                  {formatPurchaseDateLabel(g.dateKey)} —
                                  Itemized Purchases
                                </h4>
                                <small>
                                  {g.rows.length} entries · {g.totalQty} pcs ·{' '}
                                  {money(g.totalAmount)}
                                </small>
                              </div>
                            </div>
                            <table className="size-subtable">
                              <thead>
                                <tr>
                                  <th>Sl No</th>
                                  <th>Entry ID</th>
                                  <th>Product &amp; Size</th>
                                  <th>Supplier</th>
                                  <th>Qty</th>
                                  <th>Unit Price</th>
                                  <th>Tax</th>
                                  <th>Total Amount</th>
                                  <th>Status</th>
                                </tr>
                              </thead>
                              <tbody>
                                {g.rows.map((r, rIdx) => (
                                  <tr key={r.id}>
                                    <td className="muted">{rIdx + 1}</td>
                                    <td>{r.id}</td>
                                    <td>
                                      <b>{r.product}</b>
                                    </td>
                                    <td>{r.supplier || 'Direct / In-house'}</td>
                                    <td>{r.quantity}</td>
                                    <td>{money(Number(r.price) || 0)}</td>
                                    <td>{Number(r.tax) || 0}%</td>
                                    <td>
                                      <b>{money(purchaseRowTotal(r))}</b>
                                    </td>
                                    <td>
                                      <span
                                        className={`badge ${r.unpaid ? 'amber' : ''}`}
                                      >
                                        {r.unpaid ? 'Unpaid' : 'Paid'}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
            {dateGroups.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={2}>
                    <b>
                      All total ({dateGroups.length}{' '}
                      {dateGroups.length === 1 ? 'day' : 'days'})
                    </b>
                  </td>
                  <td>
                    <b>{filtered.length}</b>
                  </td>
                  <td />
                  <td>
                    <b>{totalQty}</b>
                  </td>
                  <td>
                    <b>{money(totalAmount - unpaidTotal)}</b>
                  </td>
                  <td className={unpaidTotal > 0 ? 'amber' : ''}>
                    <b>{money(unpaidTotal)}</b>
                  </td>
                  <td>
                    <b>{money(totalAmount)}</b>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="mobile-cards-only">
          {dateGroups.map((g, idx) => {
            const isOpen = expandedDate === g.dateKey;
            return (
              <div key={g.dateKey} className="mobile-record-card">
                <button
                  type="button"
                  className="mobile-group-trigger"
                  onClick={() => setExpandedDate(isOpen ? null : g.dateKey)}
                >
                  <div className="mobile-record-top">
                    <div className="mobile-record-title">
                      <b>
                        #{idx + 1} · {formatPurchaseDateLabel(g.dateKey)}
                      </b>
                      <span>{g.rows.length} entries</span>
                    </div>
                    <div className="mobile-record-right">
                      <b>{money(g.totalAmount)}</b>
                      <span className="badge stock-badge">{g.totalQty} qty</span>
                    </div>
                  </div>
                  <div className="mobile-record-sub">
                    <span>Paid: {money(g.paidAmount)}</span>
                    <span>Unpaid: {money(g.unpaidAmount)}</span>
                  </div>
                </button>
                {isOpen && (
                  <div className="mobile-size-breakdown">
                    {g.rows.map((r) => (
                      <div key={r.id} className="mobile-size-row">
                        <div className="mobile-size-meta">
                          <b>{r.product}</b>
                          <small>
                            {r.id} · Qty {r.quantity} ×{' '}
                            {money(Number(r.price) || 0)}
                          </small>
                        </div>
                        <b>{money(purchaseRowTotal(r))}</b>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {!dateGroups.length && (
          <div className="empty">No purchase dates in this period.</div>
        )}
      </div>
    </div>
  );
}

export type ProductVerifyEntry = {
  physicalCount?: number;
  verified?: boolean;
  note?: string;
  updatedAt?: string;
};

export type ProductVerifySignOff = {
  dateKey: string;
  completedAt: string;
  completedBy: string;
  totalItems: number;
  verifiedItems: number;
  soldItemsCount: number;
  soldQtyTotal: number;
  expectedStockTotal: number;
  physicalCountTotal: number;
  missingQtyTotal: number;
};

type MonthlyProductSignOff = {
  monthKey: string;
  productId: string;
  completedAt: string;
  completedBy: string;
  daysVerified: number;
  totalDays: number;
  totalSold: number;
  closingStock: number;
};

type VerificationPersist = {
  entriesByDate: Record<string, Record<string, ProductVerifyEntry>>;
  signOffsByDate: Record<string, ProductVerifySignOff>;
  monthlySignOffs?: Record<string, MonthlyProductSignOff>;
};

function readVerificationPersist(storageKey: string): VerificationPersist {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw)
      return { entriesByDate: {}, signOffsByDate: {}, monthlySignOffs: {} };
    const parsed = JSON.parse(raw);
    return {
      entriesByDate: parsed?.entriesByDate ?? {},
      signOffsByDate: parsed?.signOffsByDate ?? {},
      monthlySignOffs: parsed?.monthlySignOffs ?? {},
    };
  } catch {
    return { entriesByDate: {}, signOffsByDate: {}, monthlySignOffs: {} };
  }
}

type MonthlyLedgerRow = {
  dateKey: string;
  opening: number;
  purchased: number;
  sold: number;
  returned: number;
  remaining: number;
  physicalCount?: number;
  diff?: number;
  isVerified: boolean;
  isMissing: boolean;
};

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

type LedgerDuration =
  | 'This Month'
  | 'Last 7 Days'
  | 'Last 15 Days'
  | 'Last 30 Days'
  | 'Last Month'
  | 'Today'
  | 'Yesterday'
  | 'This Year'
  | 'Pick Month'
  | 'Custom';

function resolveLedgerRange(
  duration: LedgerDuration,
  pickMonth: string,
  customFrom: string,
  customTo: string,
  todayKey: string,
): { fromKey: string; toKey: string; label: string } {
  const currentMonth = todayKey.slice(0, 7);
  const [y, m] = todayKey.split('-').map(Number);

  if (duration === 'Today') {
    return { fromKey: todayKey, toKey: todayKey, label: `Today (${formatPurchaseDateLabel(todayKey)})` };
  }
  if (duration === 'Yesterday') {
    const yKey = shiftDateKey(todayKey, -1);
    return { fromKey: yKey, toKey: yKey, label: `Yesterday (${formatPurchaseDateLabel(yKey)})` };
  }
  if (duration === 'Last 7 Days') {
    const fromKey = shiftDateKey(todayKey, -6);
    return { fromKey, toKey: todayKey, label: 'Last 7 Days' };
  }
  if (duration === 'Last 15 Days') {
    const fromKey = shiftDateKey(todayKey, -14);
    return { fromKey, toKey: todayKey, label: 'Last 15 Days' };
  }
  if (duration === 'Last 30 Days') {
    const fromKey = shiftDateKey(todayKey, -29);
    return { fromKey, toKey: todayKey, label: 'Last 30 Days' };
  }
  if (duration === 'Last Month') {
    const prevEnd = new Date(y, (m || 1) - 1, 0);
    const prevY = prevEnd.getFullYear();
    const prevM = String(prevEnd.getMonth() + 1).padStart(2, '0');
    const lastD = String(prevEnd.getDate()).padStart(2, '0');
    return {
      fromKey: `${prevY}-${prevM}-01`,
      toKey: `${prevY}-${prevM}-${lastD}`,
      label: `Last Month (${prevY}-${prevM})`,
    };
  }
  if (duration === 'This Year') {
    return {
      fromKey: `${todayKey.slice(0, 4)}-01-01`,
      toKey: todayKey,
      label: `Year ${todayKey.slice(0, 4)}`,
    };
  }
  if (duration === 'Pick Month') {
    const mk = /^\d{4}-\d{2}$/.test(pickMonth) ? pickMonth : currentMonth;
    const [my, mm] = mk.split('-').map(Number);
    const totalDays = new Date(my, mm, 0).getDate();
    const maxDay =
      mk === currentMonth
        ? Math.min(totalDays, Number(todayKey.slice(8, 10)) || totalDays)
        : totalDays;
    return {
      fromKey: `${mk}-01`,
      toKey: `${mk}-${String(maxDay).padStart(2, '0')}`,
      label: mk,
    };
  }
  if (duration === 'Custom') {
    const a = customFrom || `${currentMonth}-01`;
    const b = customTo || todayKey;
    const fromKey = a <= b ? a : b;
    const toKey = a <= b ? b : a;
    return {
      fromKey,
      toKey,
      label: `${formatPurchaseDateLabel(fromKey)} – ${formatPurchaseDateLabel(toKey)}`,
    };
  }
  // 'This Month'
  return {
    fromKey: `${currentMonth}-01`,
    toKey: todayKey,
    label: `This Month (${currentMonth})`,
  };
}

function buildRangeProductLedger(
  product: Product,
  fromDateKey: string,
  toDateKey: string,
  sales: Sale[],
  purchases: PurchaseRecord[],
  returns: State['returns'],
  entriesByDate: Record<string, Record<string, ProductVerifyEntry>>,
): MonthlyLedgerRow[] {
  if (!fromDateKey || !toDateKey || fromDateKey > toDateKey) return [];

  const soldByDate = new Map<string, number>();
  let soldAfterEnd = 0;
  for (const s of sales) {
    const sKey = purchaseDateKey(s.date);
    for (const l of s.items) {
      if (l.product.id !== product.id) continue;
      if (sKey > toDateKey) soldAfterEnd += l.qty;
      else if (sKey >= fromDateKey && sKey <= toDateKey) {
        soldByDate.set(sKey, (soldByDate.get(sKey) ?? 0) + l.qty);
      }
    }
  }

  const returnedByDate = new Map<string, number>();
  let returnedAfterEnd = 0;
  for (const r of returns) {
    if (r.productId !== product.id || r.sellable === false) continue;
    const rKey = purchaseDateKey(r.date);
    const qty = Number(r.qty) || 0;
    if (rKey > toDateKey) returnedAfterEnd += qty;
    else if (rKey >= fromDateKey && rKey <= toDateKey) {
      returnedByDate.set(rKey, (returnedByDate.get(rKey) ?? 0) + qty);
    }
  }

  const purchasedByDate = new Map<string, number>();
  let purchasedAfterEnd = 0;
  for (const pur of purchases) {
    if (pur.productId !== product.id) continue;
    const pKey = purchaseDateKey(pur.date);
    const qty = Number(pur.quantity) || 0;
    if (pKey > toDateKey) purchasedAfterEnd += qty;
    else if (pKey >= fromDateKey && pKey <= toDateKey) {
      purchasedByDate.set(pKey, (purchasedByDate.get(pKey) ?? 0) + qty);
    }
  }

  // Enumerate calendar dates from toDateKey down to fromDateKey (capped at 366 days)
  let runningClosing = Math.max(
    0,
    product.stock + soldAfterEnd - returnedAfterEnd - purchasedAfterEnd,
  );
  const reverseRows: MonthlyLedgerRow[] = [];
  let cursor = toDateKey;
  for (let guard = 0; guard < 366 && cursor >= fromDateKey; guard++) {
    const sold = soldByDate.get(cursor) ?? 0;
    const purchased = purchasedByDate.get(cursor) ?? 0;
    const returned = returnedByDate.get(cursor) ?? 0;
    const remaining = Math.max(0, runningClosing);
    const opening = Math.max(0, remaining - purchased - returned + sold);

    const saved = entriesByDate[cursor]?.[product.id];
    const hasCount =
      saved?.physicalCount !== undefined && Number.isFinite(saved.physicalCount);
    const physicalCount = hasCount ? Number(saved!.physicalCount) : undefined;
    const diff = physicalCount !== undefined ? physicalCount - remaining : undefined;
    const isVerified = Boolean(saved?.verified);
    const isMissing = diff !== undefined && diff < 0;

    reverseRows.push({
      dateKey: cursor,
      opening,
      purchased,
      sold,
      returned,
      remaining,
      physicalCount,
      diff,
      isVerified,
      isMissing,
    });
    runningClosing = opening;
    cursor = shiftDateKey(cursor, -1);
  }

  return reverseRows.reverse();
}

export function ProductVerifiedView({
  ownerId,
  ownerName,
  products,
  sales,
  purchases,
  returns,
  onNotify,
}: {
  ownerId: string;
  ownerName: string;
  products: Product[];
  sales: Sale[];
  purchases: PurchaseRecord[];
  returns: State['returns'];
  onNotify: (msg: string) => void;
}) {
  const todayKey = purchaseDateKey(new Date().toISOString());
  const storageKey = `kyntrix-product-verified-v1-${ownerId || 'local'}`;
  const [store, setStore] = useState<VerificationPersist>(() =>
    readVerificationPersist(storageKey),
  );
  const [checkDate, setCheckDate] = useState(todayKey);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All categories');
  const [rowFilter, setRowFilter] = useState<
    'all' | 'sold' | 'pending' | 'verified' | 'missing'
  >('all');
  const [viewProductId, setViewProductId] = useState<string | null>(null);
  const [viewDuration, setViewDuration] = useState<LedgerDuration>('This Month');
  const [viewMonth, setViewMonth] = useState(() => todayKey.slice(0, 7));
  const [customRangeFrom, setCustomRangeFrom] = useState(
    () => `${todayKey.slice(0, 7)}-01`,
  );
  const [customRangeTo, setCustomRangeTo] = useState(() => todayKey);
  const [monthOnlyActive, setMonthOnlyActive] = useState(false);

  const activeLedgerRange = resolveLedgerRange(
    viewDuration,
    viewMonth,
    customRangeFrom,
    customRangeTo,
    todayKey,
  );

  useEffect(() => {
    setStore(readVerificationPersist(storageKey));
  }, [storageKey]);

  const updateStore = (
    updater: (prev: VerificationPersist) => VerificationPersist,
  ) => {
    setStore((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore storage quota failure
      }
      return next;
    });
  };

  const yesterdayKey = purchaseDateKey(
    new Date(Date.now() - 86400000).toISOString(),
  );

  const dayEntries = store.entriesByDate[checkDate] ?? {};
  const daySignOff = store.signOffsByDate[checkDate];
  const latestSignOff = Object.values(store.signOffsByDate).sort((a, b) =>
    b.completedAt.localeCompare(a.completedAt),
  )[0];

  const categories = [
    'All categories',
    ...dedupeCategories(products.map((p) => p.category)),
  ];

  const rows = products.map((p) => {
    let soldOnDate = 0;
    let soldAfterDate = 0;
    const saleRefs: string[] = [];

    for (const s of sales) {
      const sKey = purchaseDateKey(s.date);
      for (const l of s.items) {
        if (l.product.id !== p.id) continue;
        if (sKey === checkDate) {
          soldOnDate += l.qty;
          saleRefs.push(`${s.id} (×${l.qty}${s.cashier ? ` · ${s.cashier}` : ''})`);
        } else if (sKey > checkDate) {
          soldAfterDate += l.qty;
        }
      }
    }

    let returnedOnDate = 0;
    let returnedAfterDate = 0;
    for (const r of returns) {
      if (r.productId !== p.id || r.sellable === false) continue;
      const rKey = purchaseDateKey(r.date);
      if (rKey === checkDate) returnedOnDate += Number(r.qty) || 0;
      else if (rKey > checkDate) returnedAfterDate += Number(r.qty) || 0;
    }

    let purchasedOnDate = 0;
    let purchasedAfterDate = 0;
    for (const pur of purchases) {
      if (pur.productId !== p.id) continue;
      const pKey = purchaseDateKey(pur.date);
      if (pKey === checkDate) purchasedOnDate += Number(pur.quantity) || 0;
      else if (pKey > checkDate) purchasedAfterDate += Number(pur.quantity) || 0;
    }

    const expectedStock = Math.max(
      0,
      p.stock + soldAfterDate - returnedAfterDate - purchasedAfterDate,
    );
    const openingStock = Math.max(
      0,
      expectedStock + soldOnDate - returnedOnDate - purchasedOnDate,
    );
    const saved = dayEntries[p.id] ?? {};
    const hasCount =
      saved.physicalCount !== undefined && Number.isFinite(saved.physicalCount);
    const physicalCount = hasCount ? Number(saved.physicalCount) : undefined;
    const diff =
      physicalCount !== undefined ? physicalCount - expectedStock : undefined;
    const isVerified = Boolean(saved.verified);
    const isMissing = diff !== undefined && diff < 0;
    const isMismatch = diff !== undefined && diff !== 0;

    return {
      product: p,
      openingStock,
      purchasedOnDate,
      soldOnDate,
      returnedOnDate,
      expectedStock,
      saleRefs,
      saved,
      physicalCount,
      diff,
      isVerified,
      isMissing,
      isMismatch,
    };
  });

  const sortedRows = [...rows].sort(
    (a, b) =>
      b.soldOnDate - a.soldOnDate ||
      a.product.name.localeCompare(b.product.name) ||
      sizeRank(a.product.size) - sizeRank(b.product.size) ||
      a.product.size.localeCompare(b.product.size),
  );

  const filteredRows = sortedRows.filter((r) => {
    if (
      categoryFilter !== 'All categories' &&
      normalizeCatalogLabel(r.product.category) !==
        normalizeCatalogLabel(categoryFilter)
    ) {
      return false;
    }
    if (rowFilter === 'sold' && r.soldOnDate <= 0) return false;
    if (rowFilter === 'pending' && (r.isVerified || r.isMismatch)) return false;
    if (rowFilter === 'verified' && !r.isVerified) return false;
    if (rowFilter === 'missing' && !r.isMismatch) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${r.product.name} ${r.product.size} ${r.product.sku} ${r.product.color} ${r.product.category}`
      .toLowerCase()
      .includes(q);
  });

  const totalProductsCount = rows.length;
  const soldRowsCount = rows.filter((r) => r.soldOnDate > 0).length;
  const totalSoldQty = rows.reduce((s, r) => s + r.soldOnDate, 0);
  const totalOpeningQty = rows.reduce((s, r) => s + r.openingStock, 0);
  const totalExpectedQty = rows.reduce((s, r) => s + r.expectedStock, 0);
  const verifiedRowsCount = rows.filter((r) => r.isVerified).length;
  const countedOrExpectedTotal = rows.reduce(
    (s, r) => s + (r.physicalCount ?? r.expectedStock),
    0,
  );
  const totalMissingPcs = rows.reduce(
    (s, r) => s + (r.diff !== undefined && r.diff < 0 ? Math.abs(r.diff) : 0),
    0,
  );
  const missingItemsCount = rows.filter((r) => r.isMissing).length;

  const setVariantEntry = (
    productId: string,
    patch: Partial<ProductVerifyEntry>,
  ) => {
    updateStore((prev) => ({
      ...prev,
      entriesByDate: {
        ...prev.entriesByDate,
        [checkDate]: {
          ...(prev.entriesByDate[checkDate] ?? {}),
          [productId]: {
            ...(prev.entriesByDate[checkDate]?.[productId] ?? {}),
            ...patch,
            updatedAt: new Date().toISOString(),
          },
        },
      },
    }));
  };

  const setProductDateEntry = (
    targetDateKey: string,
    productId: string,
    patch: Partial<ProductVerifyEntry>,
  ) => {
    updateStore((prev) => ({
      ...prev,
      entriesByDate: {
        ...prev.entriesByDate,
        [targetDateKey]: {
          ...(prev.entriesByDate[targetDateKey] ?? {}),
          [productId]: {
            ...(prev.entriesByDate[targetDateKey]?.[productId] ?? {}),
            ...patch,
            updatedAt: new Date().toISOString(),
          },
        },
      },
    }));
  };

  const handleMonthlyVerifyAllDone = (
    product: Product,
    ledgerRows: MonthlyLedgerRow[],
  ) => {
    const nowIso = new Date().toISOString();
    updateStore((prev) => {
      const nextEntriesByDate = { ...prev.entriesByDate };
      for (const row of ledgerRows) {
        const existingDateMap = nextEntriesByDate[row.dateKey] ?? {};
        const existing = existingDateMap[product.id] ?? {};
        const phys =
          existing.physicalCount !== undefined
            ? existing.physicalCount
            : row.remaining;
        nextEntriesByDate[row.dateKey] = {
          ...existingDateMap,
          [product.id]: {
            ...existing,
            physicalCount: phys,
            verified: phys === row.remaining ? true : Boolean(existing.verified),
            updatedAt: nowIso,
          },
        };
      }
      const key = `${viewMonth}:${product.id}`;
      const closingStock =
        ledgerRows[ledgerRows.length - 1]?.remaining ?? product.stock;
      const totalSold = ledgerRows.reduce((s, x) => s + x.sold, 0);
      return {
        ...prev,
        entriesByDate: nextEntriesByDate,
        monthlySignOffs: {
          ...(prev.monthlySignOffs ?? {}),
          [key]: {
            monthKey: viewMonth,
            productId: product.id,
            completedAt: nowIso,
            completedBy: ownerName || 'Store Owner',
            daysVerified: ledgerRows.length,
            totalDays: ledgerRows.length,
            totalSold,
            closingStock,
          },
        },
      };
    });
    onNotify(
      `Monthly verify all done for ${product.name} (${product.size || 'Std'}) · ${viewMonth}`,
    );
  };

  const handleMarkNightDone = () => {
    const confirmedMap: Record<string, ProductVerifyEntry> = { ...dayEntries };
    rows.forEach((r) => {
      const cur = confirmedMap[r.product.id] ?? {};
      const phys =
        cur.physicalCount !== undefined ? cur.physicalCount : r.expectedStock;
      confirmedMap[r.product.id] = {
        ...cur,
        physicalCount: phys,
        verified: phys === r.expectedStock ? true : Boolean(cur.verified),
        updatedAt: cur.updatedAt || new Date().toISOString(),
      };
    });
    const signOff: ProductVerifySignOff = {
      dateKey: checkDate,
      completedAt: new Date().toISOString(),
      completedBy: ownerName || 'Store Owner',
      totalItems: rows.length,
      verifiedItems: Object.values(confirmedMap).filter((e) => e.verified).length,
      soldItemsCount: soldRowsCount,
      soldQtyTotal: totalSoldQty,
      expectedStockTotal: totalExpectedQty,
      physicalCountTotal: Object.entries(confirmedMap).reduce(
        (sum, [, e]) => sum + (Number(e.physicalCount) || 0),
        0,
      ),
      missingQtyTotal: rows.reduce((sum, r) => {
        const phys =
          confirmedMap[r.product.id]?.physicalCount ?? r.expectedStock;
        return sum + (phys < r.expectedStock ? r.expectedStock - phys : 0);
      }, 0),
    };
    updateStore((prev) => ({
      ...prev,
      entriesByDate: { ...prev.entriesByDate, [checkDate]: confirmedMap },
      signOffsByDate: { ...prev.signOffsByDate, [checkDate]: signOff },
    }));
    onNotify(
      `Night cross-check completed for ${formatPurchaseDateLabel(checkDate)}`,
    );
  };

  const signOffHistory = Object.values(store.signOffsByDate).sort((a, b) =>
    b.dateKey.localeCompare(a.dateKey),
  );

  return (
    <div className="purchase-entries-stack">
      <div className="welcome-strip verify-banner">
        <div className="live-icon">
          <ClipboardCheck size={20} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>
            Daily Night Stock Cross-Check —{' '}
            {formatPurchaseDateLabel(checkDate)}
          </b>
          <p>
            {daySignOff
              ? `Last verified by ${daySignOff.completedBy} at ${new Date(daySignOff.completedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · ${daySignOff.verifiedItems}/${daySignOff.totalItems} verified · Missing: ${daySignOff.missingQtyTotal} pcs`
              : latestSignOff
                ? `Last night cross-check done: ${formatPurchaseDateLabel(latestSignOff.dateKey)} at ${new Date(latestSignOff.completedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} (${latestSignOff.verifiedItems}/${latestSignOff.totalItems} verified)`
                : 'Cross-check today’s individual sales vs physical rack stock before closing to prevent missing items or theft.'}
          </p>
        </div>
        <div className="verify-banner-actions">
          <Button disabled={!rows.length} onClick={handleMarkNightDone}>
            <Check size={16} />{' '}
            {daySignOff ? 'Re-confirm Night Done' : 'Mark Night Check Done'}
          </Button>
        </div>
      </div>

      <div className="card toolbar">
        <div className="search-box">
          <Search size={16} />
          <input
            aria-label="Search products for verification"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product, size (M, L), SKU, or colour"
          />
        </div>
        <div className="period-pills">
          <button
            type="button"
            className={checkDate === todayKey ? 'active' : ''}
            onClick={() => setCheckDate(todayKey)}
          >
            Today
          </button>
          <button
            type="button"
            className={checkDate === yesterdayKey ? 'active' : ''}
            onClick={() => setCheckDate(yesterdayKey)}
          >
            Yesterday
          </button>
        </div>
        <div className="date-control">
          <input
            type="date"
            aria-label="Verification date"
            value={checkDate}
            onChange={(e) => setCheckDate(e.target.value || todayKey)}
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter category"
        >
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>

      <section className="kpi-grid">
        <div className="card kpi">
          <div className="kpi-top">
            <span>Verified progress</span>
            <span className="kpi-icon">
              <ShieldCheck size={16} />
            </span>
          </div>
          <strong>
            {verifiedRowsCount} / {totalProductsCount}
          </strong>
          <div className="kpi-foot">
            <span>
              {totalProductsCount - verifiedRowsCount} pending cross-check
            </span>
          </div>
        </div>
        <div className="card kpi">
          <div className="kpi-top">
            <span>Today individual sales</span>
            <span className="kpi-icon blue">
              <ShoppingBag size={16} />
            </span>
          </div>
          <strong>{totalSoldQty} pcs</strong>
          <div className="kpi-foot">
            <span>Across {soldRowsCount} product sizes</span>
          </div>
        </div>
        <div className="card kpi">
          <div className="kpi-top">
            <span>Expected shop stock</span>
            <span className="kpi-icon">
              <Boxes size={16} />
            </span>
          </div>
          <strong>{totalExpectedQty} pcs</strong>
          <div className="kpi-foot">
            <span>
              Opening {totalOpeningQty} − Sold {totalSoldQty}
            </span>
          </div>
        </div>
        <div className="card kpi">
          <div className="kpi-top">
            <span>Missing / mismatch</span>
            <span className="kpi-icon amber">
              <AlertTriangle size={16} />
            </span>
          </div>
          <strong className={totalMissingPcs > 0 ? 'amber' : 'green'}>
            {totalMissingPcs} pcs
          </strong>
          <div className="kpi-foot">
            <span>
              {missingItemsCount > 0
                ? `${missingItemsCount} sizes short on rack`
                : 'Zero missing reported'}
            </span>
          </div>
        </div>
      </section>

      <div className="card transactions-card">
        <div className="section-head">
          <div>
            <h3>Individual Product &amp; Size Daily Sale Cross-Check</h3>
            <p>
              Shows stock before {formatPurchaseDateLabel(checkDate)}, sales on{' '}
              {formatPurchaseDateLabel(checkDate)}, expected remaining rack stock,
              and physical verification count.
            </p>
          </div>
          <div className="verify-head-actions">
            <Button
              variant="outline"
              disabled={!filteredRows.length}
              onClick={() =>
                csv(
                  filteredRows.map((r, idx) => ({
                    slNo: idx + 1,
                    date: checkDate,
                    product: r.product.name,
                    size: r.product.size,
                    sku: r.product.sku,
                    openingQty: r.openingStock,
                    purchasedOnDate: r.purchasedOnDate,
                    daySaleQty: r.soldOnDate,
                    expectedRackQty: r.expectedStock,
                    physicalCount: r.physicalCount ?? r.expectedStock,
                    variance: r.diff ?? 0,
                    status: r.isMissing
                      ? 'Missing'
                      : r.isVerified
                        ? 'Verified'
                        : 'Pending',
                  })),
                  `product-verified-${checkDate}.csv`,
                )
              }
            >
              <Download size={15} /> Export Audit CSV
            </Button>
          </div>
        </div>

        <div className="verify-filter-pills">
          {(
            [
              ['all', `All (${rows.length})`],
              ['sold', `Sold Today (${soldRowsCount})`],
              [
                'pending',
                `Pending (${rows.filter((r) => !r.isVerified && !r.isMismatch).length})`,
              ],
              ['verified', `Verified ✓ (${verifiedRowsCount})`],
              [
                'missing',
                `Missing / Diff (${rows.filter((r) => r.isMismatch).length})`,
              ],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={rowFilter === key ? 'active' : ''}
              onClick={() => setRowFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="table-wrap desktop-table-only">
          <table>
            <thead>
              <tr>
                <th>Sl No</th>
                <th>Product</th>
                <th>Size</th>
                <th>Opening / Total</th>
                <th>Today Sale</th>
                <th>Expected Stock</th>
                <th>Physical Count</th>
                <th>Variance / Status</th>
                <th>Verify</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r, idx) => {
                const p = r.product;
                const isViewOpen = viewProductId === p.id;
                const monthSignKey = `${checkDate.slice(0, 7)}:${p.id}`;
                const monthSign = store.monthlySignOffs?.[monthSignKey];
                const monthlyLedger = isViewOpen
                  ? buildRangeProductLedger(
                      p,
                      activeLedgerRange.fromKey,
                      activeLedgerRange.toKey,
                      sales,
                      purchases,
                      returns,
                      store.entriesByDate,
                    )
                  : [];
                const visibleMonthlyRows = monthOnlyActive
                  ? monthlyLedger.filter(
                      (m) => m.sold > 0 || m.purchased > 0 || m.returned > 0,
                    )
                  : monthlyLedger;
                const viewMonthSign =
                  store.monthlySignOffs?.[`${viewMonth}:${p.id}`];
                const badgeStatus = r.isMissing
                  ? `Missing ${Math.abs(r.diff!)}`
                  : r.diff !== undefined && r.diff > 0
                    ? `Extra +${r.diff}`
                    : r.isVerified
                      ? 'Verified ✓'
                      : 'Pending';
                return (
                  <Fragment key={p.id}>
                  <tr
                    className={
                      r.isMissing
                        ? 'verify-row-missing'
                        : isViewOpen
                          ? 'selected-group-row'
                          : r.isVerified
                            ? 'verify-row-done'
                            : ''
                    }
                  >
                    <td className="muted">
                      <b>{idx + 1}</b>
                    </td>
                    <td>
                      <b>{p.name}</b>
                      <small>
                        {p.sku}
                        {p.color ? ` · ${p.color}` : ''} · {p.category}
                      </small>
                      {r.saleRefs.length > 0 && (
                        <small className="green">
                          Sold: {r.saleRefs.slice(0, 2).join(', ')}
                          {r.saleRefs.length > 2
                            ? ` +${r.saleRefs.length - 2} more`
                            : ''}
                        </small>
                      )}
                      {monthSign && (
                        <small className="green">
                          Month Verified ✓ ({monthSign.monthKey})
                        </small>
                      )}
                    </td>
                    <td>
                      <span className="size-badge">{p.size || 'Std'}</span>
                    </td>
                    <td>
                      <b>{r.openingStock}</b>
                      {r.purchasedOnDate > 0 && (
                        <small className="green">
                          +{r.purchasedOnDate} purchased
                        </small>
                      )}
                    </td>
                    <td>
                      <span
                        className={`badge stock-badge ${r.soldOnDate > 0 ? '' : 'neutral'}`}
                      >
                        {r.soldOnDate}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`badge stock-badge ${r.expectedStock <= p.min ? 'amber' : ''}`}
                      >
                        {r.expectedStock}
                      </span>
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        className={`verify-count-input ${r.isMissing ? 'input-limit-error' : ''}`}
                        aria-label={`Physical count for ${p.name} ${p.size}`}
                        placeholder={String(r.expectedStock)}
                        value={
                          r.physicalCount !== undefined
                            ? String(r.physicalCount)
                            : ''
                        }
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setVariantEntry(p.id, {
                              physicalCount: undefined,
                              verified: false,
                            });
                            return;
                          }
                          const cnt = Math.max(0, Math.floor(Number(raw) || 0));
                          setVariantEntry(p.id, {
                            physicalCount: cnt,
                            verified: cnt === r.expectedStock,
                          });
                        }}
                      />
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          r.isMissing
                            ? 'danger-badge'
                            : r.diff !== undefined && r.diff > 0
                              ? 'amber'
                              : r.isVerified
                                ? ''
                                : 'neutral'
                        }`}
                      >
                        {badgeStatus}
                      </span>
                    </td>
                    <td>
                      <div className="size-row-actions">
                        <Button
                          variant={isViewOpen ? 'default' : 'outline'}
                          onClick={() => {
                            if (isViewOpen) {
                              setViewProductId(null);
                            } else {
                              setViewMonth(checkDate.slice(0, 7));
                              setViewProductId(p.id);
                            }
                          }}
                        >
                          <Eye size={13} /> {isViewOpen ? 'Close' : 'View'}
                        </Button>
                        <Button
                          variant={r.isVerified ? 'default' : 'outline'}
                          onClick={() => {
                            if (r.isVerified) {
                              setVariantEntry(p.id, { verified: false });
                            } else {
                              setVariantEntry(p.id, {
                                physicalCount:
                                  r.physicalCount ?? r.expectedStock,
                                verified: true,
                              });
                            }
                          }}
                        >
                          <Check size={13} />{' '}
                          {r.isVerified ? 'Verified' : 'Verify'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                  {isViewOpen && (
                    <tr className="expanded-size-row">
                      <td colSpan={9}>
                        <div className="size-subpanel">
                          <div className="size-subpanel-head">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                              <span className="size-badge">{p.size || 'Std'}</span>
                              <div>
                                <h4>
                                  {p.name} — {activeLedgerRange.label} Date-wise Sales &amp; Stock Ledger
                                </h4>
                                <small>
                                  {p.sku} · {monthlyLedger.length}{' '}
                                  {monthlyLedger.length === 1 ? 'day' : 'days'} · Total Sold{' '}
                                  {monthlyLedger.reduce((s, m) => s + m.sold, 0)} · Remaining{' '}
                                  {monthlyLedger[monthlyLedger.length - 1]?.remaining ?? p.stock}
                                  {viewMonthSign
                                    ? ` · Month Verified ✓ (${new Date(viewMonthSign.completedAt).toLocaleDateString('en-IN')})`
                                    : ''}
                                </small>
                              </div>
                            </div>
                            <div className="size-row-actions" style={{ flexWrap: 'wrap' }}>
                              <select
                                aria-label="Select ledger duration"
                                value={viewDuration}
                                onChange={(e) =>
                                  setViewDuration(e.target.value as LedgerDuration)
                                }
                                style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                              >
                                {(
                                  [
                                    'This Month',
                                    'Last 7 Days',
                                    'Last 15 Days',
                                    'Last 30 Days',
                                    'Last Month',
                                    'Today',
                                    'Yesterday',
                                    'This Year',
                                    'Pick Month',
                                    'Custom',
                                  ] as const
                                ).map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt === 'Custom' ? 'Custom Range' : opt}
                                  </option>
                                ))}
                              </select>
                              {viewDuration === 'Pick Month' && (
                                <input
                                  type="month"
                                  aria-label="Select ledger month"
                                  value={viewMonth}
                                  onChange={(e) =>
                                    setViewMonth(e.target.value || todayKey.slice(0, 7))
                                  }
                                  style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                                />
                              )}
                              {viewDuration === 'Custom' && (
                                <div className="date-control" style={{ alignItems: 'center' }}>
                                  <input
                                    type="date"
                                    aria-label="Ledger from date"
                                    value={customRangeFrom}
                                    onChange={(e) =>
                                      setCustomRangeFrom(e.target.value || customRangeFrom)
                                    }
                                    style={{ minHeight: 34, padding: '4px 8px', fontSize: 12 }}
                                  />
                                  <input
                                    type="date"
                                    aria-label="Ledger to date"
                                    value={customRangeTo}
                                    onChange={(e) =>
                                      setCustomRangeTo(e.target.value || todayKey)
                                    }
                                    style={{ minHeight: 34, padding: '4px 8px', fontSize: 12 }}
                                  />
                                </div>
                              )}
                              <Button
                                variant="outline"
                                onClick={() => setMonthOnlyActive((v) => !v)}
                              >
                                {monthOnlyActive ? 'Show all dates' : 'Only active dates'}
                              </Button>
                              <Button
                                variant="outline"
                                disabled={!monthlyLedger.length}
                                onClick={() =>
                                  csv(
                                    monthlyLedger.map((m, mIdx) => ({
                                      slNo: mIdx + 1,
                                      product: p.name,
                                      size: p.size,
                                      sku: p.sku,
                                      date: m.dateKey,
                                      openingStock: m.opening,
                                      purchased: m.purchased,
                                      saleQty: m.sold,
                                      returned: m.returned,
                                      remainingStock: m.remaining,
                                      physicalCount: m.physicalCount ?? m.remaining,
                                      variance: m.diff ?? 0,
                                      status: m.isMissing
                                        ? 'Missing'
                                        : m.isVerified
                                          ? 'Verified'
                                          : 'Pending',
                                    })),
                                    `${p.sku}-${viewMonth}-monthly-ledger.csv`,
                                  )
                                }
                              >
                                <Download size={13} /> CSV
                              </Button>
                              <Button
                                disabled={!monthlyLedger.length}
                                onClick={() =>
                                  handleMonthlyVerifyAllDone(p, monthlyLedger)
                                }
                              >
                                <Check size={14} /> Monthly Verify All Done
                              </Button>
                            </div>
                          </div>

                          <table className="size-subtable">
                            <thead>
                              <tr>
                                <th>Sl No</th>
                                <th>Date</th>
                                <th>Opening Stock</th>
                                <th>Purchase (+In)</th>
                                <th>Sale Qty</th>
                                <th>Return (+In)</th>
                                <th>Remaining Stock</th>
                                <th>Physical Count</th>
                                <th>Day Verify</th>
                              </tr>
                            </thead>
                            <tbody>
                              {visibleMonthlyRows.map((m, mIdx) => (
                                <tr
                                  key={m.dateKey}
                                  className={
                                    m.isMissing
                                      ? 'verify-row-missing'
                                      : m.isVerified
                                        ? 'verify-row-done'
                                        : ''
                                  }
                                >
                                  <td className="muted">
                                    <b>{mIdx + 1}</b>
                                  </td>
                                  <td>
                                    <b>{formatPurchaseDateLabel(m.dateKey)}</b>
                                  </td>
                                  <td>{m.opening}</td>
                                  <td>
                                    {m.purchased > 0 ? (
                                      <span className="badge">+{m.purchased}</span>
                                    ) : (
                                      '0'
                                    )}
                                  </td>
                                  <td>
                                    <span
                                      className={`badge stock-badge ${m.sold > 0 ? '' : 'neutral'}`}
                                    >
                                      {m.sold}
                                    </span>
                                  </td>
                                  <td>
                                    {m.returned > 0 ? (
                                      <span className="badge">+{m.returned}</span>
                                    ) : (
                                      '0'
                                    )}
                                  </td>
                                  <td>
                                    <span
                                      className={`badge stock-badge ${m.remaining <= p.min ? 'amber' : ''}`}
                                    >
                                      {m.remaining}
                                    </span>
                                  </td>
                                  <td>
                                    <input
                                      type="number"
                                      min="0"
                                      step="1"
                                      className={`verify-count-input ${m.isMissing ? 'input-limit-error' : ''}`}
                                      aria-label={`Physical count for ${p.name} on ${m.dateKey}`}
                                      placeholder={String(m.remaining)}
                                      value={
                                        m.physicalCount !== undefined
                                          ? String(m.physicalCount)
                                          : ''
                                      }
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        if (raw === '') {
                                          setProductDateEntry(m.dateKey, p.id, {
                                            physicalCount: undefined,
                                            verified: false,
                                          });
                                          return;
                                        }
                                        const cnt = Math.max(
                                          0,
                                          Math.floor(Number(raw) || 0),
                                        );
                                        setProductDateEntry(m.dateKey, p.id, {
                                          physicalCount: cnt,
                                          verified: cnt === m.remaining,
                                        });
                                      }}
                                    />
                                  </td>
                                  <td>
                                    <Button
                                      variant={m.isVerified ? 'default' : 'outline'}
                                      onClick={() =>
                                        setProductDateEntry(m.dateKey, p.id, {
                                          physicalCount: m.isVerified
                                            ? m.physicalCount
                                            : (m.physicalCount ?? m.remaining),
                                          verified: !m.isVerified,
                                        })
                                      }
                                    >
                                      <Check size={12} />{' '}
                                      {m.isVerified ? 'Done' : 'Verify'}
                                    </Button>
                                  </td>
                                </tr>
                              ))}
                              {!visibleMonthlyRows.length && (
                                <tr>
                                  <td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 18 }}>
                                    No activity on this month filter. Switch to “Show all dates”.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                            {monthlyLedger.length > 0 && (
                              <tfoot>
                                <tr>
                                  <td colSpan={2}>
                                    <b>
                                      Month total ({monthlyLedger.length} days)
                                    </b>
                                  </td>
                                  <td>
                                    <b>{monthlyLedger[0]?.opening ?? 0}</b>
                                  </td>
                                  <td>
                                    <b>
                                      +
                                      {monthlyLedger.reduce(
                                        (s, m) => s + m.purchased,
                                        0,
                                      )}
                                    </b>
                                  </td>
                                  <td>
                                    <b>
                                      {monthlyLedger.reduce(
                                        (s, m) => s + m.sold,
                                        0,
                                      )}
                                    </b>
                                  </td>
                                  <td>
                                    <b>
                                      +
                                      {monthlyLedger.reduce(
                                        (s, m) => s + m.returned,
                                        0,
                                      )}
                                    </b>
                                  </td>
                                  <td>
                                    <b>
                                      {monthlyLedger[monthlyLedger.length - 1]
                                        ?.remaining ?? p.stock}
                                    </b>
                                  </td>
                                  <td colSpan={2}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                      <small>
                                        {monthlyLedger.filter((m) => m.isVerified).length}{' '}
                                        / {monthlyLedger.length} days verified
                                      </small>
                                      <Button
                                        onClick={() =>
                                          handleMonthlyVerifyAllDone(
                                            p,
                                            monthlyLedger,
                                          )
                                        }
                                      >
                                        <Check size={13} /> Monthly Verify All Done
                                      </Button>
                                    </div>
                                  </td>
                                </tr>
                              </tfoot>
                            )}
                          </table>
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
            {filteredRows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={3}>
                    <b>All total ({filteredRows.length} items)</b>
                  </td>
                  <td>
                    <b>{filteredRows.reduce((s, r) => s + r.openingStock, 0)}</b>
                  </td>
                  <td>
                    <b>{filteredRows.reduce((s, r) => s + r.soldOnDate, 0)}</b>
                  </td>
                  <td>
                    <b>{filteredRows.reduce((s, r) => s + r.expectedStock, 0)}</b>
                  </td>
                  <td>
                    <b>
                      {filteredRows.reduce(
                        (s, r) => s + (r.physicalCount ?? r.expectedStock),
                        0,
                      )}
                    </b>
                  </td>
                  <td className={totalMissingPcs > 0 ? 'amber' : 'green'}>
                    <b>
                      {totalMissingPcs > 0
                        ? `-${totalMissingPcs} missing`
                        : countedOrExpectedTotal === totalExpectedQty
                          ? 'All Matched'
                          : ''}
                    </b>
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="mobile-cards-only">
          {filteredRows.map((r, idx) => {
            const p = r.product;
            const isViewOpen = viewProductId === p.id;
            const monthlyLedger = isViewOpen
              ? buildRangeProductLedger(
                  p,
                  activeLedgerRange.fromKey,
                  activeLedgerRange.toKey,
                  sales,
                  purchases,
                  returns,
                  store.entriesByDate,
                )
              : [];
            return (
              <div
                key={p.id}
                className={`mobile-record-card ${r.isMissing ? 'verify-row-missing' : ''}`}
              >
                <div className="mobile-record-top">
                  <div className="mobile-record-title">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <b>
                        #{idx + 1} · {p.name}
                      </b>
                      <span className="size-badge">{p.size || 'Std'}</span>
                    </div>
                    <span>
                      {p.sku} · Opening {r.openingStock} · Today Sale{' '}
                      {r.soldOnDate}
                    </span>
                  </div>
                  <div className="mobile-record-right">
                    <span
                      className={`badge stock-badge ${r.expectedStock <= p.min ? 'amber' : ''}`}
                    >
                      Exp: {r.expectedStock}
                    </span>
                    <span
                      className={`badge ${
                        r.isMissing
                          ? 'danger-badge'
                          : r.isVerified
                            ? ''
                            : 'neutral'
                      }`}
                    >
                      {r.isMissing
                        ? `Missing ${Math.abs(r.diff!)}`
                        : r.isVerified
                          ? 'Verified ✓'
                          : 'Pending'}
                    </span>
                  </div>
                </div>
                <div
                  className="size-row-actions"
                  style={{ marginTop: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}
                >
                  <label className="check-label" style={{ gap: 6 }}>
                    <span>Physical:</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      className="verify-count-input"
                      placeholder={String(r.expectedStock)}
                      value={
                        r.physicalCount !== undefined
                          ? String(r.physicalCount)
                          : ''
                      }
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setVariantEntry(p.id, {
                            physicalCount: undefined,
                            verified: false,
                          });
                          return;
                        }
                        const cnt = Math.max(0, Math.floor(Number(raw) || 0));
                        setVariantEntry(p.id, {
                          physicalCount: cnt,
                          verified: cnt === r.expectedStock,
                        });
                      }}
                    />
                  </label>
                  <div className="size-row-actions">
                    <Button
                      variant={isViewOpen ? 'default' : 'outline'}
                      onClick={() => {
                        if (isViewOpen) setViewProductId(null);
                        else {
                          setViewMonth(checkDate.slice(0, 7));
                          setViewProductId(p.id);
                        }
                      }}
                    >
                      <Eye size={14} /> {isViewOpen ? 'Close' : 'View'}
                    </Button>
                    <Button
                      variant={r.isVerified ? 'default' : 'outline'}
                      onClick={() =>
                        setVariantEntry(p.id, {
                          physicalCount: r.isVerified
                            ? r.physicalCount
                            : (r.physicalCount ?? r.expectedStock),
                          verified: !r.isVerified,
                        })
                      }
                    >
                      <Check size={14} /> {r.isVerified ? 'Verified' : 'Verify'}
                    </Button>
                  </div>
                </div>
                {isViewOpen && (
                  <div className="mobile-size-breakdown">
                    <div className="mobile-size-head" style={{ flexWrap: 'wrap', gap: 6 }}>
                      <b>{activeLedgerRange.label}</b>
                      <select
                        aria-label="Select mobile ledger duration"
                        value={viewDuration}
                        onChange={(e) =>
                          setViewDuration(e.target.value as LedgerDuration)
                        }
                        style={{ minHeight: 30, padding: '2px 8px', fontSize: 11 }}
                      >
                        {(
                          [
                            'This Month',
                            'Last 7 Days',
                            'Last 15 Days',
                            'Last 30 Days',
                            'Last Month',
                            'Today',
                            'Yesterday',
                            'This Year',
                            'Pick Month',
                            'Custom',
                          ] as const
                        ).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt === 'Custom' ? 'Custom Range' : opt}
                          </option>
                        ))}
                      </select>
                      {viewDuration === 'Pick Month' && (
                        <input
                          type="month"
                          aria-label="Select mobile ledger month"
                          value={viewMonth}
                          onChange={(e) =>
                            setViewMonth(e.target.value || todayKey.slice(0, 7))
                          }
                          style={{ minHeight: 30, padding: '2px 8px', fontSize: 11 }}
                        />
                      )}
                      {viewDuration === 'Custom' && (
                        <div className="date-control" style={{ width: '100%' }}>
                          <input
                            type="date"
                            aria-label="Mobile ledger from date"
                            value={customRangeFrom}
                            onChange={(e) =>
                              setCustomRangeFrom(e.target.value || customRangeFrom)
                            }
                            style={{ minHeight: 30, padding: '2px 6px', fontSize: 11, flex: 1 }}
                          />
                          <input
                            type="date"
                            aria-label="Mobile ledger to date"
                            value={customRangeTo}
                            onChange={(e) =>
                              setCustomRangeTo(e.target.value || todayKey)
                            }
                            style={{ minHeight: 30, padding: '2px 6px', fontSize: 11, flex: 1 }}
                          />
                        </div>
                      )}
                    </div>
                    {monthlyLedger.map((m) => (
                      <div key={m.dateKey} className="mobile-size-row">
                        <div className="mobile-size-meta">
                          <b>{formatPurchaseDateLabel(m.dateKey)}</b>
                          <small>
                            Open {m.opening} · Sale {m.sold} · Rem {m.remaining}
                          </small>
                        </div>
                        <Button
                          variant={m.isVerified ? 'default' : 'outline'}
                          onClick={() =>
                            setProductDateEntry(m.dateKey, p.id, {
                              physicalCount: m.isVerified
                                ? m.physicalCount
                                : (m.physicalCount ?? m.remaining),
                              verified: !m.isVerified,
                            })
                          }
                        >
                          <Check size={12} /> {m.isVerified ? 'Done' : 'Verify'}
                        </Button>
                      </div>
                    ))}
                    <Button
                      disabled={!monthlyLedger.length}
                      onClick={() =>
                        handleMonthlyVerifyAllDone(p, monthlyLedger)
                      }
                      style={{ marginTop: 6 }}
                    >
                      <Check size={14} /> Monthly Verify All Done
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {!filteredRows.length && (
          <div className="empty">
            <Boxes size={36} />
            <h3>No products match this verification filter</h3>
            <p>
              Try switching to “All” or clearing the search/category filter.
            </p>
          </div>
        )}
      </div>

      {signOffHistory.length > 0 && (
        <div className="card transactions-card">
          <div className="section-head">
            <div>
              <h3>Night Cross-Check History (Last Done Log)</h3>
              <p>Saved end-of-day stock verification sign-offs</p>
            </div>
          </div>
          <div className="table-wrap desktop-table-only">
            <table>
              <thead>
                <tr>
                  <th>Sl No</th>
                  <th>Audit Date</th>
                  <th>Verified At</th>
                  <th>Verified By</th>
                  <th>Items Checked</th>
                  <th>Day Sales</th>
                  <th>Expected Stock</th>
                  <th>Physical Count</th>
                  <th>Missing Qty</th>
                </tr>
              </thead>
              <tbody>
                {signOffHistory.slice(0, 14).map((log, idx) => (
                  <tr
                    key={log.dateKey}
                    onClick={() => setCheckDate(log.dateKey)}
                  >
                    <td className="muted">
                      <b>{idx + 1}</b>
                    </td>
                    <td>
                      <b>{formatPurchaseDateLabel(log.dateKey)}</b>
                    </td>
                    <td>
                      {new Date(log.completedAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td>{log.completedBy}</td>
                    <td>
                      <span className="badge">
                        {log.verifiedItems} / {log.totalItems} verified
                      </span>
                    </td>
                    <td>{log.soldQtyTotal} pcs</td>
                    <td>{log.expectedStockTotal} pcs</td>
                    <td>{log.physicalCountTotal} pcs</td>
                    <td>
                      <span
                        className={`badge ${log.missingQtyTotal > 0 ? 'danger-badge' : ''}`}
                      >
                        {log.missingQtyTotal > 0
                          ? `${log.missingQtyTotal} missing`
                          : '0 missing ✓'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mobile-cards-only">
            {signOffHistory.slice(0, 10).map((log, idx) => (
              <div key={log.dateKey} className="mobile-record-card">
                <div className="mobile-record-top">
                  <div className="mobile-record-title">
                    <b>
                      #{idx + 1} · {formatPurchaseDateLabel(log.dateKey)}
                    </b>
                    <span>
                      {new Date(log.completedAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {log.completedBy}
                    </span>
                  </div>
                  <span
                    className={`badge ${log.missingQtyTotal > 0 ? 'danger-badge' : ''}`}
                  >
                    {log.missingQtyTotal > 0
                      ? `${log.missingQtyTotal} missing`
                      : '0 missing ✓'}
                  </span>
                </div>
                <div className="mobile-record-sub">
                  <span>
                    Checked {log.verifiedItems}/{log.totalItems}
                  </span>
                  <span>Sold {log.soldQtyTotal} pcs</span>
                  <span>Count {log.physicalCountTotal} pcs</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function normDigits(v: string): string {
  return String(v || '').replace(/\D/g, '');
}

export function customerMatchesSale(
  cust: { name: string; phone?: string },
  saleCustomer: string,
): boolean {
  if (!saleCustomer) return false;
  if (saleCustomer === cust.name) return true;
  const cd = normDigits(cust.phone || '');
  const sd = normDigits(saleCustomer);
  return Boolean(cd && sd && cd === sd);
}

export function CustomersTableView({
  customers,
  sales,
  onEditCustomer,
  onViewHistory,
  onDeleteCustomer,
}: {
  customers: State['customers'];
  sales: Sale[];
  onEditCustomer: (c: State['customers'][number]) => void;
  onViewHistory: (c: State['customers'][number]) => void;
  onDeleteCustomer: (c: State['customers'][number]) => void;
}) {
  const [search, setSearch] = useState('');
  const [segment, setSegment] = useState<'All' | 'Repeat' | 'Credit'>('All');
  const todayKey = purchaseDateKey(new Date().toISOString());
  const [datePeriod, setDatePeriod] = useState<
    | 'All'
    | 'Today'
    | 'Yesterday'
    | 'This Week'
    | 'This Month'
    | 'This Year'
    | 'Date'
    | 'Custom'
  >('All');
  const [singleDate, setSingleDate] = useState(todayKey);
  const [customFrom, setCustomFrom] = useState(() => `${todayKey.slice(0, 7)}-01`);
  const [customTo, setCustomTo] = useState(todayKey);

  const dateRange = (() => {
    if (datePeriod === 'All') return null;
    if (datePeriod === 'Today') return { from: todayKey, to: todayKey };
    if (datePeriod === 'Yesterday') {
      const yKey = shiftDateKey(todayKey, -1);
      return { from: yKey, to: yKey };
    }
    if (datePeriod === 'This Week') {
      return { from: shiftDateKey(todayKey, -6), to: todayKey };
    }
    if (datePeriod === 'This Month') {
      return { from: `${todayKey.slice(0, 7)}-01`, to: todayKey };
    }
    if (datePeriod === 'This Year') {
      return { from: `${todayKey.slice(0, 4)}-01-01`, to: todayKey };
    }
    if (datePeriod === 'Date') {
      const d = singleDate || todayKey;
      return { from: d, to: d };
    }
    const a = customFrom || `${todayKey.slice(0, 7)}-01`;
    const b = customTo || todayKey;
    return a <= b ? { from: a, to: b } : { from: b, to: a };
  })();

  const rows = customers
    .map((c) => {
      const allHistory = sales.filter((s) => customerMatchesSale(c, s.customer));
      const history = dateRange
        ? allHistory.filter((s) => {
            const k = purchaseDateKey(s.date);
            return k >= dateRange.from && k <= dateRange.to;
          })
        : allHistory;
      const totalSpent = history.reduce((sum, s) => sum + (s.total || 0), 0);
      const creditDue = history
        .filter((s) => s.payment === 'Credit')
        .reduce((sum, s) => sum + (s.total || 0), 0);
      const lastSaleDate = history
        .map((s) => s.date)
        .sort()
        .slice(-1)[0];
      return {
        customer: c,
        visits: history.length,
        totalSpent,
        creditDue,
        lastSaleDate,
      };
    })
    .filter((r) => {
      if (dateRange && r.visits === 0) return false;
      if (segment === 'Repeat' && r.visits < 2) return false;
      if (segment === 'Credit' && r.creditDue <= 0) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return `${r.customer.phone} ${r.customer.name} ${r.customer.email ?? ''} ${r.customer.address ?? ''}`
        .toLowerCase()
        .includes(q);
    });

  const totalVisits = rows.reduce((s, r) => s + r.visits, 0);
  const totalSpentSum = rows.reduce((s, r) => s + r.totalSpent, 0);
  const totalCreditSum = rows.reduce((s, r) => s + r.creditDue, 0);
  const repeatCount = rows.filter((r) => r.visits >= 2).length;

  return (
    <div className="purchase-entries-stack">
      <div className="card toolbar">
        <div className="search-box">
          <Search size={16} />
          <input
            aria-label="Search customers by mobile number or name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search mobile number, customer name, or address"
          />
        </div>
        <div className="date-control">
          <select
            value={datePeriod}
            onChange={(e) => setDatePeriod(e.target.value as typeof datePeriod)}
            aria-label="Filter customers by date"
          >
            <option value="All">All dates</option>
            <option value="Today">Today</option>
            <option value="Yesterday">Yesterday</option>
            <option value="This Week">This Week</option>
            <option value="This Month">This Month</option>
            <option value="This Year">This Year</option>
            <option value="Date">Pick Date</option>
            <option value="Custom">Custom Range</option>
          </select>
          {datePeriod === 'Date' && (
            <input
              type="date"
              aria-label="Customer purchase date"
              value={singleDate}
              onChange={(e) => setSingleDate(e.target.value || todayKey)}
            />
          )}
          {datePeriod === 'Custom' && (
            <>
              <input
                type="date"
                aria-label="Customer start date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value || customFrom)}
              />
              <input
                type="date"
                aria-label="Customer end date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value || todayKey)}
              />
            </>
          )}
        </div>
        <select
          value={segment}
          onChange={(e) =>
            setSegment(e.target.value as 'All' | 'Repeat' | 'Credit')
          }
          aria-label="Filter customers"
        >
          <option value="All">All customers ({customers.length})</option>
          <option value="Repeat">Repeat buyers</option>
          <option value="Credit">With credit balance</option>
        </select>
        <Button
          variant="outline"
          disabled={!rows.length}
          onClick={() =>
            csv(
              rows.map((r, idx) => ({
                slNo: idx + 1,
                mobileNumber: r.customer.phone || '',
                name:
                  r.customer.name && r.customer.name !== r.customer.phone
                    ? r.customer.name
                    : '',
                visits: r.visits,
                totalSpent: r.totalSpent,
                creditBalance: r.creditDue,
                email: r.customer.email || '',
                address: r.customer.address || '',
                lastPurchase: r.lastSaleDate
                  ? purchaseDateKey(r.lastSaleDate)
                  : '',
              })),
              dateRange
                ? `customers-${dateRange.from}-to-${dateRange.to}.csv`
                : 'customers-directory.csv',
            )
          }
        >
          <Download size={15} /> Export CSV
        </Button>
      </div>

      <section className="kpi-grid">
        <div className="card kpi">
          <div className="kpi-top">
            <span>Total customers</span>
            <span className="kpi-icon">
              <Users size={16} />
            </span>
          </div>
          <strong>{rows.length}</strong>
          <div className="kpi-foot">
            <span>{repeatCount} repeat buyers</span>
          </div>
        </div>
        <div className="card kpi">
          <div className="kpi-top">
            <span>Total bills / visits</span>
            <span className="kpi-icon blue">
              <ShoppingBag size={16} />
            </span>
          </div>
          <strong>{totalVisits}</strong>
          <div className="kpi-foot">
            <span>Linked to customer mobile</span>
          </div>
        </div>
        <div className="card kpi">
          <div className="kpi-top">
            <span>Total customer sales</span>
            <span className="kpi-icon">
              <Receipt size={16} />
            </span>
          </div>
          <strong>{money(totalSpentSum)}</strong>
          <div className="kpi-foot">
            <span>Cumulative spend</span>
          </div>
        </div>
        <div className="card kpi">
          <div className="kpi-top">
            <span>Credit outstanding</span>
            <span className="kpi-icon amber">
              <Clock size={16} />
            </span>
          </div>
          <strong className={totalCreditSum > 0 ? 'amber' : ''}>
            {money(totalCreditSum)}
          </strong>
          <div className="kpi-foot">
            <span>Credit sales balance</span>
          </div>
        </div>
      </section>

      <div className="card transactions-card">
        <div className="section-head">
          <div>
            <h3>Customers Table</h3>
            <p>
              {dateRange
                ? `Showing customers with purchases from ${formatPurchaseDateLabel(dateRange.from)} to ${formatPurchaseDateLabel(dateRange.to)} (${rows.length} ${rows.length === 1 ? 'customer' : 'customers'})`
                : `Saved automatically from billing checkout mobile numbers (${rows.length} ${rows.length === 1 ? 'customer' : 'customers'})`}
            </p>
          </div>
        </div>

        <div className="table-wrap desktop-table-only">
          <table>
            <thead>
              <tr>
                <th>Sl No</th>
                <th>Mobile Number</th>
                <th>Customer Name</th>
                <th>Visits</th>
                <th>Total Spent</th>
                <th>Credit Balance</th>
                <th>Last Purchase</th>
                <th>Email / Address</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => {
                const c = r.customer;
                const displayName =
                  c.name && c.name !== c.phone ? c.name : 'Walk-in customer';
                return (
                  <tr key={c.id}>
                    <td className="muted">
                      <b>{idx + 1}</b>
                    </td>
                    <td>
                      <span className="size-badge">
                        {c.phone || 'No mobile'}
                      </span>
                    </td>
                    <td>
                      <b>{displayName}</b>
                    </td>
                    <td>
                      <span className="badge stock-badge">{r.visits}</span>
                    </td>
                    <td>
                      <b>{money(r.totalSpent)}</b>
                    </td>
                    <td>
                      {r.creditDue > 0 ? (
                        <span className="badge amber">
                          {money(r.creditDue)}
                        </span>
                      ) : (
                        money(0)
                      )}
                    </td>
                    <td>
                      {r.lastSaleDate
                        ? formatPurchaseDateLabel(purchaseDateKey(r.lastSaleDate))
                        : '—'}
                    </td>
                    <td>
                      {c.email || c.address ? (
                        <>
                          {c.email && <span>{c.email}</span>}
                          {c.address && <small>{c.address}</small>}
                        </>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      <div className="size-row-actions">
                        <Button
                          variant="outline"
                          onClick={() => onViewHistory(c)}
                        >
                          History
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => onEditCustomer(c)}
                        >
                          Edit
                        </Button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Delete customer ${c.phone || c.name}`}
                          onClick={() => onDeleteCustomer(c)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={3}>
                    <b>All total ({rows.length} customers)</b>
                  </td>
                  <td>
                    <b>{totalVisits}</b>
                  </td>
                  <td>
                    <b>{money(totalSpentSum)}</b>
                  </td>
                  <td className={totalCreditSum > 0 ? 'amber' : ''}>
                    <b>{money(totalCreditSum)}</b>
                  </td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="mobile-cards-only">
          {rows.map((r, idx) => {
            const c = r.customer;
            const displayName =
              c.name && c.name !== c.phone ? c.name : 'Walk-in customer';
            return (
              <div key={c.id} className="mobile-record-card">
                <div className="mobile-record-top">
                  <div className="mobile-record-title">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <b>#{idx + 1}</b>
                      <span className="size-badge">
                        {c.phone || 'No mobile'}
                      </span>
                    </div>
                    <span>
                      {displayName}
                      {c.address ? ` · ${c.address}` : ''}
                    </span>
                  </div>
                  <div className="mobile-record-right">
                    <b>{money(r.totalSpent)}</b>
                    <span className="badge stock-badge">{r.visits} visits</span>
                  </div>
                </div>
                <div className="mobile-record-sub">
                  <span>Credit: {money(r.creditDue)}</span>
                  <span>
                    Last:{' '}
                    {r.lastSaleDate
                      ? formatPurchaseDateLabel(purchaseDateKey(r.lastSaleDate))
                      : '—'}
                  </span>
                </div>
                <div className="size-row-actions" style={{ marginTop: 8 }}>
                  <Button variant="outline" onClick={() => onViewHistory(c)}>
                    History
                  </Button>
                  <Button variant="outline" onClick={() => onEditCustomer(c)}>
                    Edit
                  </Button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete customer ${c.phone || c.name}`}
                    onClick={() => onDeleteCustomer(c)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {!rows.length && (
          <div className="empty">
            <Users size={36} />
            <h3>
              {customers.length
                ? 'No matching customers'
                : 'No customers saved yet'}
            </h3>
            <p>
              Customer mobile numbers entered during New Billing &amp; Checkout
              save here automatically.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export function FaceIdCameraModal({
  mode,
  staff,
  allStaff,
  onSuccess,
  onCancel,
}: {
  mode: 'enroll' | 'verify';
  staff: StaffMember;
  allStaff: StaffMember[];
  onSuccess: (res: { credentialId: string; mode: 'demo' }) => void;
  onCancel: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camState, setCamState] = useState<
    'starting' | 'scanning' | 'matched' | 'failed' | 'cam-error'
  >('starting');
  const [stepIdx, setStepIdx] = useState(0);
  const [statusMsg, setStatusMsg] = useState('Opening front camera…');
  const [matchPct, setMatchPct] = useState<number | null>(null);
  const [scanAttempt, setScanAttempt] = useState(0);

  const steps = mode === 'enroll' ? ENROLL_POSE_STEPS : VERIFY_POSE_STEPS;
  const totalSteps = steps.length;
  const activeStep = steps[Math.min(stepIdx, totalSteps - 1)];

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    let prevLuma: number[] | null = null;
    const enrollPoses: Record<string, number[]> = {};
    let enrollPhoto: string | undefined;
    const verifySamples: number[][] = [];
    let currentIdx = 0;
    let stableHits = 0;
    let maxStepMotion = 0;
    let lastCapturedVec: number[] | null = null;
    let stepStartedAt = Date.now();
    let livenessSeen = false;

    const stopStream = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };

    async function start() {
      setCamState('starting');
      setStepIdx(0);
      setMatchPct(null);
      setStatusMsg('Opening front camera…');

      if (!navigator.mediaDevices?.getUserMedia) {
        setCamState('cam-error');
        setStatusMsg(
          'Camera API is unavailable in this browser. Open via HTTPS or enable camera access.',
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: 'user',
              width: { ideal: 480 },
              height: { ideal: 360 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        for (let i = 0; i < 20 && !videoRef.current && !cancelled; i++) {
          await new Promise<void>((r) => requestAnimationFrame(() => r()));
        }
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCamState('scanning');
        setStatusMsg(steps[0].instruction);
        stepStartedAt = Date.now();

        timer = setInterval(() => {
          if (cancelled || !videoRef.current) return;
          const v = videoRef.current;
          if (v.readyState < 2 || !v.videoWidth) return;

          if (!canvasRef.current) {
            canvasRef.current = document.createElement('canvas');
          }
          const { analysis, nextLuma16 } = analyzeVideoFrame(
            v,
            canvasRef.current,
            prevLuma,
          );
          prevLuma = nextLuma16;

          if (!analysis.ok) {
            stableHits = 0;
            setStatusMsg(analysis.reason || 'Center your face in the circle.');
            return;
          }

          maxStepMotion = Math.max(maxStepMotion, analysis.motionDelta);

          if (mode === 'enroll') {
            const pose = ENROLL_POSE_STEPS[currentIdx];
            if (!pose) return;
            const elapsed = Date.now() - stepStartedAt;
            const requiresTurn = pose.id !== 'center';
            const movedEnough =
              !requiresTurn ||
              maxStepMotion >= 1.4 ||
              (lastCapturedVec !== null && elapsed > 350);

            if (!movedEnough) {
              setStatusMsg(pose.instruction);
              return;
            }

            stableHits++;
            setStatusMsg(
              stableHits < 2
                ? `Reading ${pose.title.split('·')[1]?.trim() || 'face'} (${stableHits}/2)…`
                : 'Angle captured ✓',
            );

            if (stableHits >= 2) {
              enrollPoses[pose.id] = analysis.descriptor;
              if (pose.id === 'center' || pose.id === 'confirm') {
                enrollPhoto = captureFaceThumbnail(v) ?? enrollPhoto;
              }
              lastCapturedVec = analysis.descriptor;
              stableHits = 0;
              maxStepMotion = 0;
              stepStartedAt = Date.now();

              if (currentIdx + 1 < ENROLL_POSE_STEPS.length) {
                currentIdx += 1;
                setStepIdx(currentIdx);
                setStatusMsg(ENROLL_POSE_STEPS[currentIdx].instruction);
              } else {
                enrollPhoto = enrollPhoto ?? captureFaceThumbnail(v);
                const credentialId = serializeFaceTemplate(
                  enrollPoses,
                  enrollPhoto,
                );
                stopStream();
                setCamState('matched');
                setStatusMsg('All 5 face positions locked with high security ✓');
                setTimeout(() => {
                  if (!cancelled) onSuccess({ credentialId, mode: 'demo' });
                }, 150);
              }
            }
          } else {
            // Fast live verification mode (2 quick center captures + instant liveness check)
            if (currentIdx === 0) {
              verifySamples.push(analysis.descriptor);
              stableHits++;
              setStatusMsg(`Scanning face (${stableHits}/2)…`);
              if (stableHits >= 2) {
                currentIdx = 1;
                setStepIdx(1);
                stableHits = 0;
                maxStepMotion = 0;
                stepStartedAt = Date.now();
                setStatusMsg(VERIFY_POSE_STEPS[1].instruction);
              }
            } else {
              if (analysis.motionDelta >= 1.1 || Date.now() - stepStartedAt > 350) {
                livenessSeen = true;
              }
              if (!livenessSeen) {
                setStatusMsg(VERIFY_POSE_STEPS[1].instruction);
                return;
              }
              verifySamples.push(analysis.descriptor);
              stableHits++;
              if (stableHits >= 1) {
                const others = allStaff
                  .filter((o) => o.id !== staff.id)
                  .map((o) => ({ name: o.name, credentialId: o.credentialId }));
                const check = verifyAgainstStoredTemplate(
                  staff.credentialId,
                  verifySamples,
                  others,
                );
                let nextCredentialId = staff.credentialId || '';
                if (
                  check.matched &&
                  nextCredentialId &&
                  !getFaceTemplatePhoto(nextCredentialId)
                ) {
                  const snap = captureFaceThumbnail(v);
                  if (snap) {
                    nextCredentialId = attachPhotoToFaceTemplate(
                      nextCredentialId,
                      snap,
                    );
                  }
                }
                stopStream();
                setMatchPct(Math.round(check.score * 100));
                if (check.matched) {
                  setCamState('matched');
                  setStatusMsg(
                    `Verified ${staff.name} (${Math.round(check.score * 100)}% match) ✓`,
                  );
                  setTimeout(() => {
                    if (!cancelled)
                      onSuccess({
                        credentialId: nextCredentialId,
                        mode: 'demo',
                      });
                  }, 120);
                } else {
                  setCamState('failed');
                  setStatusMsg(
                    check.reason || 'Face verification failed. Please retry.',
                  );
                }
              }
            }
          }
        }, 65);
      } catch (err: any) {
        if (!cancelled) {
          setCamState('cam-error');
          setStatusMsg(
            err?.name === 'NotAllowedError'
              ? 'Camera permission denied. Allow camera access in browser settings to verify Face ID.'
              : err?.message || 'Unable to start front camera.',
          );
        }
      }
    }

    void start();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [scanAttempt, mode, staff.id]);

  const progressRatio =
    camState === 'matched'
      ? 1
      : camState === 'starting'
        ? 0.05
        : Math.min(0.95, (stepIdx + 0.35) / totalSteps);

  return (
    <Modal
      title={
        mode === 'enroll'
          ? `Face ID Setup · ${staff.name}`
          : `Verify Face ID · ${staff.name}`
      }
      onClose={onCancel}
    >
      <div className="face-cam-modal">
        <div className="face-step-badges">
          {steps.map((s, idx) => (
            <span
              key={s.id}
              className={`face-step-pill ${
                camState === 'matched' || idx < stepIdx
                  ? 'done'
                  : idx === stepIdx && camState === 'scanning'
                    ? 'active'
                    : ''
              }`}
            >
              {s.id === 'center'
                ? 'Center'
                : s.id === 'left'
                  ? 'Left'
                  : s.id === 'right'
                    ? 'Right'
                    : s.id === 'up'
                      ? 'Up'
                      : s.id === 'confirm'
                        ? 'Lock'
                        : 'Live'}
            </span>
          ))}
        </div>

        <div className={`face-cam-ring ${camState}`}>
          <svg className="face-cam-arc" viewBox="0 0 220 220" aria-hidden="true">
            <circle cx="110" cy="110" r="102" className="arc-track" />
            <circle
              cx="110"
              cy="110"
              r="102"
              className="arc-fill"
              style={{
                strokeDasharray: 641,
                strokeDashoffset: Math.round(641 * (1 - progressRatio)),
              }}
            />
          </svg>
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="face-cam-video"
          />
          {camState === 'scanning' && <div className="face-oval-guide" />}
          {camState === 'matched' && (
            <div className="face-cam-overlay ok">
              <CheckCircle2 size={46} />
            </div>
          )}
        </div>

        <div className="face-cam-readout">
          <span className="biometric-pill">
            {mode === 'enroll' ? activeStep.title : activeStep.title}
            {matchPct !== null ? ` · ${matchPct}% match` : ''}
          </span>
          <p
            className={
              camState === 'failed' || camState === 'cam-error'
                ? 'info-note auth-error'
                : 'face-cam-status'
            }
          >
            {statusMsg}
          </p>
        </div>

        <div className="face-cam-actions">
          {(camState === 'failed' || camState === 'cam-error') && (
            <Button
              type="button"
              onClick={() => setScanAttempt((n) => n + 1)}
            >
              <RefreshCw size={15} /> Retry Face Scan
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export const STAFF_HIDDEN_PAGES = new Set([
  'Products',
  'Product Verified',
  'QR Labels',
  'Suppliers',
  'Purchase Entries',
  'Expenses',
  'Reports',
  'Settings',
]);

export const FACE_EXPIRY_HOURS = FACE_ID_EXPIRY_MS / 3600000;
export { Camera };

export function MorningDailyCodeModal({
  staffName,
  onVerify,
  onCancel,
}: {
  staffName: string;
  onVerify: (code: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const clean = code.trim();
    if (!clean) return setErr("Enter today's shop code from the Owner app");
    setErr('');
    setBusy(true);
    try {
      const msg = await onVerify(clean);
      if (msg) setErr(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Morning Verification" onClose={onCancel}>
      <form className="owner-login-form" onSubmit={submit}>
        <div className="face-card compact verified">
          <div className="face-icon-ring verified">
            <CheckCircle2 size={28} />
          </div>
          <b>Face ID Verified for {staffName} ✓</b>
          <small>
            Enter today&apos;s morning code shown inside the Store Owner app to
            unlock Mobile POS.
          </small>
        </div>
        <label>
          Today&apos;s Owner Code
          <input
            required
            autoFocus
            inputMode="numeric"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setErr('');
            }}
            placeholder="Enter 4-digit morning code"
          />
        </label>
        {err && (
          <p role="alert" className="info-note auth-error">
            {err}
          </p>
        )}
        <div className="inline-actions" style={{ justifyContent: 'flex-end' }}>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            <KeyRound size={15} /> {busy ? 'Checking…' : 'Open Mobile POS'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function OwnerSecretCodeModal({
  onVerify,
  onCancel,
}: {
  onVerify: (secret: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [secret, setSecret] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const clean = secret.trim();
    if (clean.length < 4) return setErr('Enter your permanent Owner secret code');
    setErr('');
    setBusy(true);
    try {
      const msg = await onVerify(clean);
      if (msg) setErr(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Owner Secret Code" onClose={onCancel}>
      <form className="owner-login-form" onSubmit={submit}>
        <p className="muted">
          Enter your permanent Owner secret code to open the Owner workspace.
        </p>
        <label>
          Permanent Owner Secret Code
          <input
            required
            autoFocus
            type="password"
            value={secret}
            onChange={(e) => {
              setSecret(e.target.value);
              setErr('');
            }}
            placeholder="Enter permanent secret code"
          />
        </label>
        {err && (
          <p role="alert" className="info-note auth-error">
            {err}
          </p>
        )}
        <div className="inline-actions" style={{ justifyContent: 'flex-end' }}>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            <ShieldCheck size={15} /> {busy ? 'Opening…' : 'Open Owner Section'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function OwnerRegisterStaffModal({
  staffCount,
  existingStaff,
  onSubmit,
  onCancel,
}: {
  staffCount: number;
  existingStaff: StaffMember[];
  onSubmit: (payload: {
    name: string;
    code: string;
    phone: string;
  }) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [code, setCode] = useState(
    `STAFF-${String(staffCount + 1).padStart(3, '0')}`,
  );
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanCode = code.trim().toUpperCase();
    const cleanPhone = phone.trim();
    if (cleanName.length < 2) return setErr('Enter staff full name');
    if (cleanCode.length < 3) return setErr('Enter a valid staff code');
    if (existingStaff.some((s) => s.code.toUpperCase() === cleanCode)) {
      return setErr(`Staff code ${cleanCode} already exists`);
    }
    if (cleanPhone.length < 8) return setErr('Enter a valid mobile number');
    setErr('');
    setBusy(true);
    try {
      await onSubmit({ name: cleanName, code: cleanCode, phone: cleanPhone });
    } catch (ex: any) {
      setErr(ex?.message || 'Unable to enroll staff Face ID');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Register Staff & Enroll Face ID" onClose={onCancel}>
      <form className="owner-login-form" onSubmit={handleSubmit}>
        <p className="muted">
          Enter staff details below, then scan all 5 face angles with the camera
          to activate their Mobile POS login.
        </p>
        <label>
          Full name
          <input
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter staff name"
          />
        </label>
        <div className="auth-two-col">
          <label>
            Staff code
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="STAFF-001"
            />
          </label>
          <label>
            Mobile number
            <input
              required
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit mobile"
            />
          </label>
        </div>
        {err && (
          <p role="alert" className="info-note auth-error">
            {err}
          </p>
        )}
        <div className="inline-actions" style={{ justifyContent: 'flex-end' }}>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            <ScanFace size={16} />{' '}
            {busy ? 'Opening Camera…' : 'Continue to Face ID Scan'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
