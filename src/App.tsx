import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  Bell,
  Briefcase,
  Building,
  Building2,
  CloudOff,
  Database,
  Gift,
  HardDriveDownload,
  Kanban,
  LayoutDashboard,
  Loader2,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Plus,
  Receipt,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import {
  COMPANY_STATUS_OPTIONS,
  DEFAULT_COMPANY_CONFIG,
  resolveMarketingDeliverableStatus,
  type BonusTicketState,
  type CobranzaEvent,
  type CobranzaResetRecord,
  type Company,
  type CompanyActivityRecord,
  type CompanyConfig,
  type CompanyStatus,
  type FidelizacionRecord,
  type MarketingEspecial,
  type MarketingLog,
  type MarketingReelSorteo,
  type MetaReport,
  type PaymentRecord,
  type PlanTask,
  type TeamMember,
  type ViewId,
  type WeeklyTask,
} from './types';
import { CURRENT_PERIOD, SEED_DATA, SEED_MARKETING_REELS_SORTEOS } from './data/seedData';
import { sanitizeFirestoreId } from './utils/calculations';
import {
  auth,
  checkSharedWorkspaceHasData,
  clearWorkspaceCollectionsInFirestore,
  DEFAULT_ADMIN_EMAILS,
  deleteCommercialInteractionInFirestore,
  deleteCommercialRecordInFirestore,
  deleteConsolidatedReintegroInFirestore,
  deleteEntityInFirestore,
  deleteReintegroRequestInFirestore,
  ensureUserWorkspace,
  formatCloudErrorMessage,
  isAdminEmail,
  provisionedFirebaseConfig,
  pushCommercialDataToFirestore,
  pushReintegrosDataToFirestore,
  pushStateToFirestore,
  saveCommercialConfigInFirestore,
  saveReintegrosConfigInFirestore,
  saveWorkspaceAllowedEmails,
  saveWorkspaceCalendarConfig,
  saveWorkspaceConfig,
  SHARED_WORKSPACE_ID,
  shouldSuppressCloudError,
  signInWithGoogleTeam,
  signOutTeam,
  subscribeCommercialWorkspace,
  subscribeReintegrosWorkspace,
  subscribeWorkspace,
  syncUniversalImportToFirestore,
  updateCompanyEmployeesInFirestore,
  upsertCommercialInteractionInFirestore,
  upsertCommercialRecordInFirestore,
  upsertConsolidatedReintegroInFirestore,
  upsertEntityInFirestore,
  upsertReintegroRequestInFirestore,
  type WorkspaceCollectionName,
  type WorkspaceEntity,
} from './lib/firebase';
import {
  canAccessCommercialModule,
  createDefaultCommercialConfig,
  normalizeCommercialConfig,
  normalizeCommercialInteraction,
  normalizeCommercialRecord,
  type CommercialDropdownConfig,
  type CommercialDropdownKey,
  type CommercialInteraction,
  type CommercialRecord,
} from './types/commercial';
import {
  findOptionByAutomationRole,
  getArgentinaNowDateTimeLocal,
  getArgentinaTodayYmd,
} from './utils/commercialHelpers';
import type { UniversalImportCommitPayload } from './types/importer';
import {
  normalizeCalendarConfig,
  normalizeTaskCalendarLink,
  type GoogleCalendarConfig,
  type TaskCalendarLink,
} from './types/calendar';
import {
  getCurrentArgentinaDateParts,
  getPopupAlertsForMember,
  normalizeRecurringAlert,
  type RecurringAlert,
} from './types/alerts';
import { PinGate } from './components/PinGate';
import { CompanyModal } from './components/CompanyModal';
import { ExecutiveReportModal } from './components/ExecutiveReportModal';
import { MonthlyAlertsPopupModal } from './components/MonthlyAlertsPopupModal';
import { BackupMigrationModal } from './components/BackupMigrationModal';
import {
  applyRestoredSystemSettings,
  type BackupSystemSettings,
} from './utils/backupHelpers';
import { DashboardView } from './views/DashboardView';
import { ComerciosView } from './views/ComerciosView';
import { PlanificacionView } from './views/PlanificacionView';
import { AlertasView } from './views/AlertasView';
import { EmpresasView } from './views/EmpresasView';
import { SeguimientoComercialView } from './views/SeguimientoComercialView';
import { ReintegrosBeneficiosView } from './views/ReintegrosBeneficiosView';
import { CobranzasView } from './views/CobranzasView';
import { GastosView } from './views/GastosView';
import { MarketingView } from './views/MarketingView';
import { DatosCloudView } from './views/DatosCloudView';
import { ConfiguracionView } from './views/ConfiguracionView';
import {
  canAccessReintegrosModule,
  createDefaultReintegrosConfig,
  normalizeConsolidatedReintegro,
  normalizeReintegroRequest,
  normalizeReintegrosConfig,
  type ConsolidatedReintegroRecord,
  type ReintegroDropdownKey,
  type ReintegroRequest,
  type ReintegrosConfig,
} from './types/reintegros';
import { normalizePlanTask } from './utils/planHelpers';
import { useTheme } from './context/ThemeContext';

const STORAGE_KEY = 'bonusticket_hub_state_v1';
const LEGACY_SYNCRO_KEY = 'syncro_b2b_state_v1';
const COMMERCIAL_PRIVATE_STORAGE_KEY = 'bonusticket_commercial_private_v1';
const REINTEGROS_PRIVATE_STORAGE_KEY = 'bonusticket_reintegros_private_v1';

const NAV_ITEMS: Array<{
  id: ViewId;
  label: string;
  sector: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Panel General', sector: 'Resumen General', icon: LayoutDashboard },
  { id: 'planificacion', label: 'Planificación semanal', sector: 'Tareas del equipo', icon: Kanban },
  { id: 'alertas', label: 'Alertas', sector: 'Tareas mensuales', icon: Bell },
  { id: 'empresas', label: 'Empresas', sector: 'Cartera y Propuestas', icon: Building2 },
  { id: 'comercios', label: 'Comercios', sector: 'Directorio y Calcos', icon: Building },
  { id: 'seguimiento', label: 'Seguimiento comercial', sector: 'CRM de Prospección', icon: Briefcase },
  {
    id: 'reintegros',
    label: 'Reintegros y beneficios',
    sector: 'Magoya · Duplica · Comodines',
    icon: Gift,
  },
  { id: 'cobranzas', label: 'Cobranzas', sector: 'Facturación y Pagos', icon: Receipt },
  { id: 'gastos', label: 'Gastos', sector: 'Egresos Operativos', icon: Wallet },
  { id: 'marketing', label: 'Marketing', sector: 'Meta CSV y Bitácora', icon: Megaphone },
  { id: 'datos', label: 'Datos y Cloud', sector: 'Excel y Firebase', icon: Database },
];

const ALLOWED_VIEWS_BY_MEMBER: Record<TeamMember, ViewId[]> = {
  Ramiro: ['dashboard', 'planificacion', 'alertas', 'empresas', 'seguimiento', 'cobranzas', 'gastos', 'marketing', 'comercios', 'datos'],
  Miguel: ['empresas', 'seguimiento', 'reintegros', 'planificacion', 'alertas', 'datos'],
  Nahuel: ['cobranzas', 'planificacion', 'alertas', 'datos'],
  Marketing: ['marketing', 'planificacion', 'alertas', 'datos'],
};

const AREA_LABEL_BY_MEMBER: Record<TeamMember, string> = {
  Ramiro: 'Panel General',
  Miguel: 'Empresas',
  Nahuel: 'Cobranzas',
  Marketing: 'Marketing',
};

function darkenHex(hex: string, factor = 0.85): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#C91D1A';
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function hexToSoftRgba(hex: string, alpha = 0.12): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(229, 36, 33, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isOnlyEmpleadosChange(prev: Company | undefined, next: Company): boolean {
  if (!prev || prev.empleados === next.empleados) return false;
  const keys = new Set([
    ...(Object.keys(prev) as Array<keyof Company>),
    ...(Object.keys(next) as Array<keyof Company>),
  ]);
  for (const key of keys) {
    if (key === 'empleados') continue;
    if (prev[key] !== next[key]) return false;
  }
  return true;
}

function loadInitialState(): BonusTicketState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_SYNCRO_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<BonusTicketState>) : null;
    const mergedConfig = parsed?.config
      ? { ...DEFAULT_COMPANY_CONFIG, ...parsed.config }
      : SEED_DATA.config;
    if (mergedConfig.brandName === 'Syncro') {
      mergedConfig.brandName = 'Bonus Ticket';
    }
    const preservedCalendarConfig = normalizeCalendarConfig(parsed?.calendarConfig);

    if (!parsed || !Array.isArray(parsed.companies)) {
      return {
        ...SEED_DATA,
        config: mergedConfig,
        calendarConfig: preservedCalendarConfig,
      };
    }

    return {
      config: mergedConfig,
      calendarConfig: preservedCalendarConfig,
      calendarLinks: Array.isArray(parsed.calendarLinks)
        ? parsed.calendarLinks
            .map((l) => normalizeTaskCalendarLink(l))
            .filter((l): l is TaskCalendarLink => Boolean(l))
        : [],
      companies: parsed.companies,
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      planTasks: Array.isArray(parsed.planTasks)
        ? parsed.planTasks.map((t) => normalizePlanTask(t))
        : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      metaReports: Array.isArray(parsed.metaReports) ? parsed.metaReports : [],
      marketingLogs: Array.isArray(parsed.marketingLogs) ? parsed.marketingLogs : [],
      marketingEspeciales: Array.isArray(parsed.marketingEspeciales)
        ? parsed.marketingEspeciales
        : [],
      marketingReelsSorteos: (() => {
        const existing = Array.isArray(parsed.marketingReelsSorteos)
          ? parsed.marketingReelsSorteos.map((item) => ({
              ...item,
              estado: resolveMarketingDeliverableStatus(item),
            }))
          : [];
        const seedFlagKey = 'bonus_ticket_mkt_reels_seeded_v1';
        if (existing.length === 0 && !localStorage.getItem(seedFlagKey)) {
          localStorage.setItem(seedFlagKey, '1');
          return SEED_MARKETING_REELS_SORTEOS;
        }
        return existing;
      })(),
      fidelizaciones: Array.isArray(parsed.fidelizaciones) ? parsed.fidelizaciones : [],
      companyActivities: Array.isArray(parsed.companyActivities) ? parsed.companyActivities : [],
      cobranzaEvents: Array.isArray(parsed.cobranzaEvents) ? parsed.cobranzaEvents : [],
      cobranzaResets: Array.isArray(parsed.cobranzaResets) ? parsed.cobranzaResets : [],
      recurringAlerts: Array.isArray(parsed.recurringAlerts)
        ? parsed.recurringAlerts
            .map((a) => normalizeRecurringAlert(a))
            .filter((a): a is RecurringAlert => Boolean(a))
        : [],
    };
  } catch {
    return SEED_DATA;
  }
}

export default function App() {
  const { isDark, setTheme, toggleTheme } = useTheme();
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [unlockedMember, setUnlockedMember] = useState<TeamMember | null>(null);

  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [activePeriod, setActivePeriod] = useState<string>(CURRENT_PERIOD);
  const [state, setState] = useState<BonusTicketState>(loadInitialState);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals
  const [newCompanyModal, setNewCompanyModal] = useState<{
    open: boolean;
    defaultStatus: CompanyStatus;
  }>({ open: false, defaultStatus: 'Prospecto' });
  const [reportModalState, setReportModalState] = useState<{
    open: boolean;
    dateFrom: string;
    dateTo: string;
  }>({ open: false, dateFrom: '2026-11-01', dateTo: '2026-11-30' });
  const [backupModalOpen, setBackupModalOpen] = useState(false);

  // Google Maps Quota Banner
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Firebase Auth & Live Sync (Shared Team Workspace)
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSyncActive, setCloudSyncActive] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const handleCloudError = (err: unknown, email?: string | null, context: 'auth' | 'sync' = 'sync') => {
    if (shouldSuppressCloudError(err)) {
      setCloudError('');
    } else {
      setCloudError(formatCloudErrorMessage(err, email, context));
    }
  };
  const [allowedEmails, setAllowedEmails] = useState<string[]>([...DEFAULT_ADMIN_EMAILS]);
  const [workspaceOwnerId, setWorkspaceOwnerId] = useState<string>('');
  const stateRef = useRef<BonusTicketState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const canManageTeamEmails = Boolean(
    firebaseUser &&
      (isAdminEmail(firebaseUser.email) ||
        (workspaceOwnerId && firebaseUser.uid === workspaceOwnerId))
  );

  // Private Seguimiento comercial CRM state (strictly isolated for Ramiro & Miguel only)
  const [commercialRecords, setCommercialRecords] = useState<CommercialRecord[]>([]);
  const [commercialInteractions, setCommercialInteractions] = useState<CommercialInteraction[]>([]);
  const [commercialConfig, setCommercialConfig] = useState<CommercialDropdownConfig>(() =>
    createDefaultCommercialConfig()
  );
  const [commercialHydrated, setCommercialHydrated] = useState(false);
  const [commercialServerAuthorized, setCommercialServerAuthorized] = useState(false);
  const commercialAccessAllowed =
    canAccessCommercialModule(unlockedMember) && commercialServerAuthorized;

  // Private Reintegros y beneficios state (strictly isolated exclusively for Miguel)
  const [reintegrosRequests, setReintegrosRequests] = useState<ReintegroRequest[]>([]);
  const [reintegrosConsolidated, setReintegrosConsolidated] = useState<
    ConsolidatedReintegroRecord[]
  >([]);
  const [reintegrosConfig, setReintegrosConfig] = useState<ReintegrosConfig>(() =>
    createDefaultReintegrosConfig()
  );
  const [reintegrosHydrated, setReintegrosHydrated] = useState(false);
  const [reintegrosServerAuthorized, setReintegrosServerAuthorized] = useState(false);
  const reintegrosAccessAllowed =
    canAccessReintegrosModule(unlockedMember) && reintegrosServerAuthorized;
  const reintegrosUnreadCount = useMemo(
    () =>
      reintegrosAccessAllowed
        ? reintegrosRequests.filter((r) => !r.deletedAt && r.isUnread).length
        : 0,
    [reintegrosAccessAllowed, reintegrosRequests]
  );

  // Startup recurring monthly alerts pop-up state
  const [startupPopupDismissed, setStartupPopupDismissed] = useState(false);
  const [startupPopupManual, setStartupPopupManual] = useState(false);
  const [alertDateKey, setAlertDateKey] = useState(() => getCurrentArgentinaDateParts().ymd);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextYmd = getCurrentArgentinaDateParts().ymd;
      setAlertDateKey((prev) => (prev === nextYmd ? prev : nextYmd));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const popupAlertItems = useMemo(() => {
    if (!unlockedMember) return [];
    return getPopupAlertsForMember(
      state.recurringAlerts || [],
      unlockedMember,
      getCurrentArgentinaDateParts()
    );
  }, [state.recurringAlerts, unlockedMember, alertDateKey]);

  const showStartupAlertsPopup = Boolean(
    unlockedMember &&
      (startupPopupManual || (!startupPopupDismissed && popupAlertItems.length > 0))
  );

  const activeConfig = state.config || DEFAULT_COMPANY_CONFIG;
  const configSaveTimerRef = useRef<number | null>(null);
  const configInFlightRef = useRef<number>(0);
  const configLastWriteAtRef = useRef<number>(0);
  const configDirtyRef = useRef<boolean>(false);
  const configSyncErrorRef = useRef<boolean>(false);
  const companyWriteTimersRef = useRef<Map<string, number>>(new Map());
  const pendingCompaniesRef = useRef<
    Map<
      string,
      {
        company: Company;
        inFlight: number;
        touchedAt: number;
        employeesOnly: boolean;
        hasError: boolean;
      }
    >
  >(new Map());
  const deletedCompanyIdsRef = useRef<Map<string, number>>(new Map());
  const activeConfigRef = useRef<CompanyConfig>(activeConfig);
  if (
    !configDirtyRef.current &&
    !configSyncErrorRef.current &&
    configSaveTimerRef.current === null &&
    configInFlightRef.current === 0
  ) {
    activeConfigRef.current = activeConfig;
  }
  const brandName =
    activeConfig.brandName && activeConfig.brandName !== 'Syncro'
      ? activeConfig.brandName
      : 'Bonus Ticket';

  // Sync dynamic primary brand CSS variables & browser title
  useEffect(() => {
    const primary = activeConfig.primaryColor || '#E52421';
    document.documentElement.style.setProperty('--brand-primary', primary);
    document.documentElement.style.setProperty('--brand-primary-hover', darkenHex(primary, 0.85));
    document.documentElement.style.setProperty('--brand-primary-soft', hexToSoftRgba(primary, 0.12));
    document.title = `${brandName} — ${activeConfig.brandSubtitle || 'Gestión Operativa B2B'}`;
  }, [activeConfig.primaryColor, brandName, activeConfig.brandSubtitle]);

  // Persist local state automatically
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  // Listen for Google Maps Platform quota events
  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Listen for Firebase Auth state & attach shared team Firestore real-time sync when signed in
  useEffect(() => {
    let unsubWorkspace: (() => void) | null = null;
    let activeSessionId = 0;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      activeSessionId += 1;
      const currentSession = activeSessionId;
      setFirebaseUser(user);
      setAuthReady(true);
      if (unsubWorkspace) {
        unsubWorkspace();
        unsubWorkspace = null;
      }
      if (!user) {
        setCloudSyncActive(false);
        setWorkspaceOwnerId('');
        setAllowedEmails([...DEFAULT_ADMIN_EMAILS]);
        return;
      }
      setCloudError('');
      try {
        await ensureUserWorkspace(user);
        if (currentSession !== activeSessionId) return;

        const hasCloudData = await checkSharedWorkspaceHasData(user);
        if (currentSession !== activeSessionId) return;

        if (!hasCloudData) {
          const localSnap = stateRef.current;
          const hasLocalRecords =
            localSnap.companies.length > 0 ||
            localSnap.payments.length > 0 ||
            localSnap.tasks.length > 0 ||
            localSnap.planTasks.length > 0 ||
            localSnap.metaReports.length > 0 ||
            (localSnap.marketingEspeciales || []).length > 0 ||
            (localSnap.marketingReelsSorteos || []).length > 0 ||
            (localSnap.fidelizaciones || []).length > 0 ||
            (localSnap.cobranzaEvents || []).length > 0;
          if (hasLocalRecords) {
            await pushStateToFirestore(user, localSnap);
          }
        }
        if (currentSession !== activeSessionId) return;

        setCloudSyncActive(true);
        setCloudError('');
        unsubWorkspace = subscribeWorkspace(user, {
          onAllowedEmails: (emails) => {
            setAllowedEmails(emails);
          },
          onWorkspaceOwnerId: (ownerId) => {
            setWorkspaceOwnerId(ownerId);
          },
          onError: (err) => {
            handleCloudError(err, user.email, 'sync');
          },
          onConfig: (config) => {
            if (!config) return;
            const now = Date.now();
            if (
              configDirtyRef.current ||
              configSyncErrorRef.current ||
              configSaveTimerRef.current !== null ||
              configInFlightRef.current > 0 ||
              now - configLastWriteAtRef.current < 4000
            ) {
              return;
            }
            const mergedConfig = { ...DEFAULT_COMPANY_CONFIG, ...config };
            activeConfigRef.current = mergedConfig;
            setState((prev) => ({
              ...prev,
              config: mergedConfig,
            }));
          },
          onCalendarConfig: (calendarConfig) => {
            if (calendarConfig) {
              setState((prev) => ({
                ...prev,
                calendarConfig: normalizeCalendarConfig(calendarConfig),
              }));
            }
          },
          onCompanies: (companies) => {
            const now = Date.now();
            for (const [id, deletedAt] of deletedCompanyIdsRef.current.entries()) {
              if (now - deletedAt > 4000) {
                deletedCompanyIdsRef.current.delete(id);
              }
            }
            const activePending = new Map<string, Company>();
            for (const [id, entry] of pendingCompaniesRef.current.entries()) {
              const hasTimer = companyWriteTimersRef.current.has(id);
              if (hasTimer || entry.inFlight > 0 || entry.hasError || now - entry.touchedAt < 4000) {
                activePending.set(id, entry.company);
              } else {
                pendingCompaniesRef.current.delete(id);
              }
            }

            const filteredRemote = companies.filter(
              (c) => !deletedCompanyIdsRef.current.has(c.id)
            );
            if (activePending.size === 0) {
              setState((prev) => ({ ...prev, companies: filteredRemote }));
              return;
            }

            const seenIds = new Set<string>();
            const merged = filteredRemote.map((remote) => {
              seenIds.add(remote.id);
              return activePending.get(remote.id) ?? remote;
            });
            for (const [id, pendingCompany] of activePending.entries()) {
              if (!seenIds.has(id) && !deletedCompanyIdsRef.current.has(id)) {
                merged.unshift(pendingCompany);
              }
            }
            setState((prev) => ({ ...prev, companies: merged }));
          },
          onTasks: (tasks) => {
            setState((prev) => ({ ...prev, tasks }));
          },
          onPlanTasks: (planTasks) => {
            setState((prev) => ({
              ...prev,
              planTasks: planTasks.map((t) => normalizePlanTask(t)),
            }));
          },
          onPayments: (payments) => {
            setState((prev) => ({ ...prev, payments }));
          },
          onMetaReports: (metaReports) => {
            setState((prev) => ({ ...prev, metaReports }));
          },
          onMarketingLogs: (marketingLogs) => {
            setState((prev) => ({ ...prev, marketingLogs }));
          },
          onMarketingEspeciales: (marketingEspeciales) => {
            setState((prev) => ({ ...prev, marketingEspeciales }));
          },
          onMarketingReelsSorteos: (marketingReelsSorteos) => {
            setState((prev) => ({ ...prev, marketingReelsSorteos }));
          },
          onFidelizaciones: (fidelizaciones) => {
            setState((prev) => ({ ...prev, fidelizaciones }));
          },
          onCompanyActivities: (companyActivities) => {
            setState((prev) => ({ ...prev, companyActivities }));
          },
          onCobranzaEvents: (cobranzaEvents) => {
            setState((prev) => ({ ...prev, cobranzaEvents }));
          },
          onCobranzaResets: (cobranzaResets) => {
            setState((prev) => ({ ...prev, cobranzaResets }));
          },
          onCalendarLinks: (calendarLinks) => {
            setState((prev) => ({ ...prev, calendarLinks }));
          },
          onRecurringAlerts: (recurringAlerts) => {
            setState((prev) => ({ ...prev, recurringAlerts }));
          },
        });
      } catch (err: unknown) {
        if (currentSession !== activeSessionId) return;
        setCloudSyncActive(false);
        handleCloudError(err, user.email, 'auth');
      }
    });

    return () => {
      activeSessionId += 1;
      unsubAuth();
      if (unsubWorkspace) unsubWorkspace();
    };
  }, []);

  // Verify server-side authorization for Seguimiento comercial & hydrate isolated private storage
  useEffect(() => {
    if (!canAccessCommercialModule(unlockedMember) || !authToken) {
      setCommercialServerAuthorized(false);
      setCommercialHydrated(false);
      setCommercialRecords([]);
      setCommercialInteractions([]);
      setCommercialConfig(createDefaultCommercialConfig());
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    const verifyAndHydrate = async () => {
      try {
        const res = await fetch('/api/commercial/access', {
          method: 'GET',
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal,
        });
        if (cancelled) return;
        if (!res.ok) {
          setCommercialServerAuthorized(false);
          setCommercialHydrated(false);
          setCommercialRecords([]);
          setCommercialInteractions([]);
          return;
        }
        const data = (await res.json().catch(() => null)) as { authorized?: boolean } | null;
        if (cancelled) return;
        if (data?.authorized !== true) {
          setCommercialServerAuthorized(false);
          setCommercialHydrated(false);
          setCommercialRecords([]);
          setCommercialInteractions([]);
          return;
        }

        setCommercialServerAuthorized(true);
        try {
          const raw = localStorage.getItem(COMMERCIAL_PRIVATE_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as {
              records?: Partial<CommercialRecord>[];
              interactions?: Partial<CommercialInteraction>[];
              config?: Partial<CommercialDropdownConfig>;
            };
            const loadedRecords = Array.isArray(parsed.records)
              ? parsed.records
                  .map((r) => normalizeCommercialRecord(r))
                  .filter((r): r is CommercialRecord => Boolean(r))
              : [];
            const loadedInteractions = Array.isArray(parsed.interactions)
              ? parsed.interactions
                  .map((i) => normalizeCommercialInteraction(i))
                  .filter((i): i is CommercialInteraction => Boolean(i))
              : [];
            setCommercialRecords(loadedRecords);
            setCommercialInteractions(loadedInteractions);
            setCommercialConfig(normalizeCommercialConfig(parsed.config));
          } else {
            setCommercialRecords([]);
            setCommercialInteractions([]);
            setCommercialConfig(createDefaultCommercialConfig());
          }
        } catch {
          setCommercialRecords([]);
          setCommercialInteractions([]);
          setCommercialConfig(createDefaultCommercialConfig());
        } finally {
          if (!cancelled) setCommercialHydrated(true);
        }
      } catch {
        if (!cancelled) {
          setCommercialServerAuthorized(false);
          setCommercialHydrated(false);
          setCommercialRecords([]);
          setCommercialInteractions([]);
        }
      }
    };

    void verifyAndHydrate();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [unlockedMember, authToken]);

  // Persist private Seguimiento comercial state ONLY for authorized sessions
  useEffect(() => {
    if (!commercialAccessAllowed || !commercialHydrated) return;
    try {
      localStorage.setItem(
        COMMERCIAL_PRIVATE_STORAGE_KEY,
        JSON.stringify({
          records: commercialRecords,
          interactions: commercialInteractions,
          config: commercialConfig,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    commercialAccessAllowed,
    commercialHydrated,
    commercialRecords,
    commercialInteractions,
    commercialConfig,
  ]);

  // Subscribe to private Seguimiento comercial Firestore collections ONLY when authorized
  useEffect(() => {
    if (!firebaseUser || !cloudSyncActive || !commercialAccessAllowed) return;
    const unsub = subscribeCommercialWorkspace(firebaseUser, {
      onRecords: (records) => {
        setCommercialRecords(records);
      },
      onInteractions: (interactions) => {
        setCommercialInteractions(interactions);
      },
      onConfig: (config) => {
        setCommercialConfig(normalizeCommercialConfig(config));
      },
      onError: (err) => {
        handleCloudError(err, firebaseUser.email, 'sync');
      },
    });
    return () => {
      unsub();
    };
  }, [firebaseUser, cloudSyncActive, commercialAccessAllowed]);

  // Verify server-side authorization for Reintegros y beneficios (Miguel only) & hydrate isolated storage
  useEffect(() => {
    if (!canAccessReintegrosModule(unlockedMember) || !authToken) {
      setReintegrosServerAuthorized(false);
      setReintegrosHydrated(false);
      setReintegrosRequests([]);
      setReintegrosConsolidated([]);
      setReintegrosConfig(createDefaultReintegrosConfig());
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    const verifyAndHydrate = async () => {
      try {
        const res = await fetch('/api/reintegros/access', {
          method: 'GET',
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal,
        });
        if (cancelled) return;
        if (!res.ok) {
          setReintegrosServerAuthorized(false);
          setReintegrosHydrated(false);
          setReintegrosRequests([]);
          setReintegrosConsolidated([]);
          return;
        }
        const data = (await res.json().catch(() => null)) as { authorized?: boolean } | null;
        if (cancelled) return;
        if (data?.authorized !== true) {
          setReintegrosServerAuthorized(false);
          setReintegrosHydrated(false);
          setReintegrosRequests([]);
          setReintegrosConsolidated([]);
          return;
        }

        setReintegrosServerAuthorized(true);
        try {
          const raw = localStorage.getItem(REINTEGROS_PRIVATE_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as {
              requests?: Partial<ReintegroRequest>[];
              consolidated?: Partial<ConsolidatedReintegroRecord>[];
              config?: Partial<ReintegrosConfig>;
            };
            const loadedRequests = Array.isArray(parsed.requests)
              ? parsed.requests
                  .map((r) => normalizeReintegroRequest(r))
                  .filter((r): r is ReintegroRequest => Boolean(r))
              : [];
            const loadedConsolidated = Array.isArray(parsed.consolidated)
              ? parsed.consolidated
                  .map((c) => normalizeConsolidatedReintegro(c))
                  .filter((c): c is ConsolidatedReintegroRecord => Boolean(c))
              : [];
            setReintegrosRequests(loadedRequests);
            setReintegrosConsolidated(loadedConsolidated);
            setReintegrosConfig(normalizeReintegrosConfig(parsed.config));
          } else {
            setReintegrosRequests([]);
            setReintegrosConsolidated([]);
            setReintegrosConfig(createDefaultReintegrosConfig());
          }
        } catch {
          setReintegrosRequests([]);
          setReintegrosConsolidated([]);
          setReintegrosConfig(createDefaultReintegrosConfig());
        } finally {
          if (!cancelled) setReintegrosHydrated(true);
        }
      } catch {
        if (!cancelled) {
          setReintegrosServerAuthorized(false);
          setReintegrosHydrated(false);
          setReintegrosRequests([]);
          setReintegrosConsolidated([]);
        }
      }
    };

    void verifyAndHydrate();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [unlockedMember, authToken]);

  // Persist private Reintegros state ONLY for authorized Miguel sessions
  useEffect(() => {
    if (!reintegrosAccessAllowed || !reintegrosHydrated) return;
    try {
      localStorage.setItem(
        REINTEGROS_PRIVATE_STORAGE_KEY,
        JSON.stringify({
          requests: reintegrosRequests,
          consolidated: reintegrosConsolidated,
          config: reintegrosConfig,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    reintegrosAccessAllowed,
    reintegrosHydrated,
    reintegrosRequests,
    reintegrosConsolidated,
    reintegrosConfig,
  ]);

  // Subscribe to private Reintegros Firestore subcollections ONLY when authorized (Miguel)
  useEffect(() => {
    if (!firebaseUser || !cloudSyncActive || !reintegrosAccessAllowed) return;
    const unsub = subscribeReintegrosWorkspace(firebaseUser, {
      onRequests: (requests) => {
        setReintegrosRequests(requests);
      },
      onConsolidated: (records) => {
        setReintegrosConsolidated(records);
      },
      onConfig: (config) => {
        setReintegrosConfig(normalizeReintegrosConfig(config));
      },
      onError: (err) => {
        handleCloudError(err, firebaseUser.email, 'sync');
      },
    });
    return () => {
      unsub();
    };
  }, [firebaseUser, cloudSyncActive, reintegrosAccessAllowed]);

  const syncUpsert = (col: WorkspaceCollectionName, item: WorkspaceEntity) => {
    if (firebaseUser && cloudSyncActive) {
      void upsertEntityInFirestore(firebaseUser, col, item.id, item)
        .then(() => {
          setCloudError('');
        })
        .catch((err) => {
          console.error('Error sincronizando en Firestore:', err);
          handleCloudError(err, firebaseUser.email, 'sync');
        });
    }
  };

  const syncDelete = (col: WorkspaceCollectionName, id: string) => {
    if (firebaseUser && cloudSyncActive) {
      void deleteEntityInFirestore(firebaseUser, col, id)
        .then(() => {
          setCloudError('');
        })
        .catch((err) => {
          console.error('Error eliminando en Firestore:', err);
          handleCloudError(err, firebaseUser.email, 'sync');
        });
    }
  };

  // Handlers
  const handleUnlock = (member: TeamMember) => {
    setUnlockedMember(member);
    setStartupPopupDismissed(false);
    setStartupPopupManual(false);
    if (member === 'Miguel') setActiveView('empresas');
    else if (member === 'Nahuel') setActiveView('cobranzas');
    else if (member === 'Marketing') setActiveView('marketing');
    else setActiveView('dashboard');
  };

  const handleLock = () => {
    const tokenToRevoke = authToken;
    setUnlockedMember(null);
    setAuthToken(null);
    setCommercialServerAuthorized(false);
    setCommercialHydrated(false);
    setCommercialRecords([]);
    setCommercialInteractions([]);
    setCommercialConfig(createDefaultCommercialConfig());
    setReintegrosServerAuthorized(false);
    setReintegrosHydrated(false);
    setReintegrosRequests([]);
    setReintegrosConsolidated([]);
    setReintegrosConfig(createDefaultReintegrosConfig());
    setMobileMenuOpen(false);
    setStartupPopupDismissed(false);
    setStartupPopupManual(false);
    if (tokenToRevoke) {
      void fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenToRevoke}` },
      }).catch(() => {
        // Ignore network errors on logout
      });
    }
  };

  const syncCompanyDebounced = (
    company: Company,
    delayMs = 240,
    employeesOnly = false
  ) => {
    deletedCompanyIdsRef.current.delete(company.id);
    const prevEntry = pendingCompaniesRef.current.get(company.id);
    const effectiveEmployeesOnly =
      employeesOnly && (prevEntry ? prevEntry.employeesOnly : true);
    pendingCompaniesRef.current.set(company.id, {
      company,
      inFlight: prevEntry?.inFlight ?? 0,
      touchedAt: Date.now(),
      employeesOnly: effectiveEmployeesOnly,
      hasError: false,
    });

    if (!(firebaseUser && cloudSyncActive)) return;

    const existingTimer = companyWriteTimersRef.current.get(company.id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }

    const userSnap = firebaseUser;
    const companyId = company.id;
    const timer = window.setTimeout(() => {
      companyWriteTimersRef.current.delete(companyId);
      const currentEntry = pendingCompaniesRef.current.get(companyId);
      if (!currentEntry) return;
      const companyToSave = currentEntry.company;
      const useEmployeesOnly = currentEntry.employeesOnly;
      pendingCompaniesRef.current.set(companyId, {
        company: companyToSave,
        inFlight: currentEntry.inFlight + 1,
        touchedAt: Date.now(),
        employeesOnly: useEmployeesOnly,
        hasError: false,
      });

      const writePromise = useEmployeesOnly
        ? updateCompanyEmployeesInFirestore(userSnap, companyToSave)
        : upsertEntityInFirestore(userSnap, 'companies', companyId, companyToSave);

      void writePromise
        .then(() => {
          const latest = pendingCompaniesRef.current.get(companyId);
          if (latest) {
            pendingCompaniesRef.current.set(companyId, {
              ...latest,
              hasError: false,
              touchedAt: Date.now(),
            });
          }
          if (!configSyncErrorRef.current) {
            setCloudError('');
          }
        })
        .catch((err) => {
          console.error('Error sincronizando empresa en Firestore:', err);
          const latest = pendingCompaniesRef.current.get(companyId);
          if (latest) {
            pendingCompaniesRef.current.set(companyId, {
              ...latest,
              hasError: true,
              touchedAt: Date.now(),
            });
          }
          handleCloudError(err, userSnap.email, 'sync');
        })
        .finally(() => {
          const latest = pendingCompaniesRef.current.get(companyId);
          if (latest) {
            pendingCompaniesRef.current.set(companyId, {
              ...latest,
              inFlight: Math.max(0, latest.inFlight - 1),
              touchedAt: Date.now(),
            });
          }
        });
    }, delayMs);

    companyWriteTimersRef.current.set(company.id, timer);
  };

  const handleUpdateConfig = (nextConfig: CompanyConfig) => {
    activeConfigRef.current = nextConfig;
    configDirtyRef.current = true;
    configSyncErrorRef.current = false;
    configLastWriteAtRef.current = Date.now();
    setState((prev) => ({ ...prev, config: nextConfig }));
    if (firebaseUser && cloudSyncActive) {
      if (configSaveTimerRef.current !== null) {
        window.clearTimeout(configSaveTimerRef.current);
      }
      const userSnap = firebaseUser;
      configSaveTimerRef.current = window.setTimeout(() => {
        configSaveTimerRef.current = null;
        const payload = activeConfigRef.current;
        configDirtyRef.current = false;
        configInFlightRef.current += 1;
        configLastWriteAtRef.current = Date.now();
        void saveWorkspaceConfig(userSnap, payload)
          .then(() => {
            configSyncErrorRef.current = false;
            const hasPendingCompanyErrors = Array.from(
              pendingCompaniesRef.current.values()
            ).some((entry) => entry.hasError);
            if (!hasPendingCompanyErrors) {
              setCloudError('');
            }
          })
          .catch((err) => {
            console.error('Error guardando configuración en Firestore:', err);
            configSyncErrorRef.current = true;
            handleCloudError(err, userSnap.email, 'sync');
          })
          .finally(() => {
            configInFlightRef.current = Math.max(0, configInFlightRef.current - 1);
            configLastWriteAtRef.current = Date.now();
          });
      }, 220);
    }
  };

  const handlePatchConfig = (patch: Partial<CompanyConfig>) => {
    const nextConfig: CompanyConfig = {
      ...activeConfigRef.current,
      ...patch,
    };
    handleUpdateConfig(nextConfig);
  };

  const handleRetryFailedCloudSync = () => {
    if (!firebaseUser || !cloudSyncActive) return;
    if (configSyncErrorRef.current) {
      handleUpdateConfig(activeConfigRef.current);
    }
    for (const entry of pendingCompaniesRef.current.values()) {
      if (entry.hasError) {
        syncCompanyDebounced(entry.company, 0, entry.employeesOnly);
      }
    }
  };

  const handleDismissCloudError = () => {
    configSyncErrorRef.current = false;
    for (const [id, entry] of pendingCompaniesRef.current.entries()) {
      if (entry.hasError) {
        pendingCompaniesRef.current.set(id, { ...entry, hasError: false });
      }
    }
    setCloudError('');
  };

  const handleUpdateCalendarConfig = (nextCalendarConfig: GoogleCalendarConfig) => {
    const normalized = normalizeCalendarConfig({
      ...nextCalendarConfig,
      updatedAt: new Date().toISOString(),
    });
    setState((prev) => ({ ...prev, calendarConfig: normalized }));
    if (firebaseUser && cloudSyncActive) {
      void saveWorkspaceCalendarConfig(firebaseUser, normalized).catch((err) => {
        console.error('Error guardando configuración de Google Calendar en Firestore:', err);
      });
    }
  };

  const getCompanyStatusLabel = (status: CompanyStatus) =>
    COMPANY_STATUS_OPTIONS.find((opt) => opt.value === status)?.label ?? status;

  const handleAddCompanyActivity = (activity: CompanyActivityRecord) => {
    setState((prev) => ({
      ...prev,
      companyActivities: [activity, ...(prev.companyActivities || [])],
    }));
    syncUpsert('companyActivities', activity);
  };

  const handleAddCompany = (company: Company) => {
    const activity: CompanyActivityRecord = {
      id: sanitizeFirestoreId('act'),
      empresaId: company.id,
      empresaNombre: company.nombre,
      tipo: 'Creación',
      fecha: new Date().toISOString().slice(0, 10),
      detalle: `Cliente creado en ${getCompanyStatusLabel(company.estado)} (${company.localidad}, ${company.empleados} unidades).`,
      estadoNuevo: company.estado,
    };
    setState((prev) => ({
      ...prev,
      companies: [company, ...prev.companies],
      companyActivities: [activity, ...(prev.companyActivities || [])],
    }));
    syncCompanyDebounced(company, 0);
    syncUpsert('companyActivities', activity);
  };

  const handleUpsertCommercialRecord = (record: CommercialRecord) => {
    if (!commercialAccessAllowed) return;
    const normalized = normalizeCommercialRecord(record);
    if (!normalized) return;
    setCommercialRecords((prev) => {
      const exists = prev.some((r) => r.empresaId === normalized.empresaId);
      return exists
        ? prev.map((r) => (r.empresaId === normalized.empresaId ? normalized : r))
        : [normalized, ...prev];
    });
    if (firebaseUser && cloudSyncActive) {
      void upsertCommercialRecordInFirestore(firebaseUser, normalized).catch((err) => {
        console.error('Error sincronizando registro comercial en Firestore:', err);
      });
    }
  };

  const handleArchiveCommercialRecord = (empresaId: string) => {
    if (!commercialAccessAllowed) return;
    const nowIso = new Date().toISOString();
    const existing = commercialRecords.find((r) => r.empresaId === empresaId);
    const archived: CommercialRecord = existing
      ? {
          ...existing,
          hasCommercialTracking: false,
          archivedFromTracking: true,
          updatedAtIso: nowIso,
        }
      : {
          id: empresaId,
          empresaId,
          interesadoId: 'en_revision',
          estadoLlamadaId: 'pendiente',
          segundoContacto: '',
          segundoTelefono: '',
          detalles: '',
          fechaContactoInicial: '',
          fechaUltimoContacto: '',
          fechaProximoSeguimiento: '',
          origenContactoId: '',
          eventoReferencia: '',
          hasCommercialTracking: false,
          archivedFromTracking: true,
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
    handleUpsertCommercialRecord(archived);
  };

  const handleAddCommercialInteraction = (interaction: CommercialInteraction) => {
    if (!commercialAccessAllowed) return;
    const normalized = normalizeCommercialInteraction(interaction);
    if (!normalized) return;
    setCommercialInteractions((prev) => [normalized, ...prev]);
    if (firebaseUser && cloudSyncActive) {
      void upsertCommercialInteractionInFirestore(firebaseUser, normalized).catch((err) => {
        console.error('Error sincronizando interacción comercial en Firestore:', err);
      });
    }
  };

  const handleDeleteCommercialInteraction = (interactionId: string) => {
    if (!commercialAccessAllowed) return;
    setCommercialInteractions((prev) => prev.filter((i) => i.id !== interactionId));
    if (firebaseUser && cloudSyncActive) {
      void deleteCommercialInteractionInFirestore(firebaseUser, interactionId).catch((err) => {
        console.error('Error eliminando interacción comercial en Firestore:', err);
      });
    }
  };

  const handleSaveCommercialConfig = (
    nextConfig: CommercialDropdownConfig,
    reassignment?: {
      dropdownKey: CommercialDropdownKey;
      fromOptionId: string;
      toOptionId: string;
    }
  ) => {
    if (!commercialAccessAllowed) return;
    const normalized = normalizeCommercialConfig({
      ...nextConfig,
      updatedAt: new Date().toISOString(),
    });
    setCommercialConfig(normalized);
    if (firebaseUser && cloudSyncActive) {
      void saveCommercialConfigInFirestore(firebaseUser, normalized).catch((err) => {
        console.error('Error guardando configuración comercial en Firestore:', err);
      });
    }

    if (reassignment) {
      const { dropdownKey, fromOptionId, toOptionId } = reassignment;
      const nowIso = new Date().toISOString();
      if (dropdownKey === 'tipoInteraccion') {
        const updatedInteractions: CommercialInteraction[] = [];
        setCommercialInteractions((prev) =>
          prev.map((item) => {
            if (item.tipoInteraccionId !== fromOptionId) return item;
            const nextItem: CommercialInteraction = {
              ...item,
              tipoInteraccionId: toOptionId,
            };
            updatedInteractions.push(nextItem);
            return nextItem;
          })
        );
        if (firebaseUser && cloudSyncActive) {
          updatedInteractions.forEach((item) => {
            void upsertCommercialInteractionInFirestore(firebaseUser, item).catch((err) => {
              console.error('Error reasignando interacción en Firestore:', err);
            });
          });
        }
      } else {
        const updatedRecords: CommercialRecord[] = [];
        setCommercialRecords((prev) =>
          prev.map((rec) => {
            let changed = false;
            const nextRec: CommercialRecord = { ...rec };
            if (dropdownKey === 'interesado' && rec.interesadoId === fromOptionId) {
              nextRec.interesadoId = toOptionId;
              changed = true;
            } else if (dropdownKey === 'estadoLlamada' && rec.estadoLlamadaId === fromOptionId) {
              nextRec.estadoLlamadaId = toOptionId;
              changed = true;
            } else if (dropdownKey === 'origenContacto' && rec.origenContactoId === fromOptionId) {
              nextRec.origenContactoId = toOptionId;
              changed = true;
            }
            if (!changed) return rec;
            nextRec.updatedAtIso = nowIso;
            updatedRecords.push(nextRec);
            return nextRec;
          })
        );
        if (firebaseUser && cloudSyncActive) {
          updatedRecords.forEach((rec) => {
            void upsertCommercialRecordInFirestore(firebaseUser, rec).catch((err) => {
              console.error('Error reasignando registro comercial en Firestore:', err);
            });
          });
        }
      }
    }
  };

  // Reintegros y beneficios handlers (strictly Miguel only)
  const handleUpsertReintegroRequest = (request: ReintegroRequest) => {
    if (!reintegrosAccessAllowed) return;
    const normalized = normalizeReintegroRequest(request);
    if (!normalized) return;
    setReintegrosRequests((prev) => {
      const exists = prev.some((r) => r.id === normalized.id);
      return exists
        ? prev.map((r) => (r.id === normalized.id ? normalized : r))
        : [normalized, ...prev];
    });
    if (firebaseUser && cloudSyncActive) {
      void upsertReintegroRequestInFirestore(firebaseUser, normalized).catch((err) => {
        console.error('Error sincronizando solicitud de reintegro en Firestore:', err);
      });
    }
  };

  const handleImportReintegroRequests = (incoming: ReintegroRequest[]) => {
    if (!reintegrosAccessAllowed || incoming.length === 0) return;
    const normalizedBatch = incoming
      .map((item) => normalizeReintegroRequest(item))
      .filter((item): item is ReintegroRequest => Boolean(item));
    if (normalizedBatch.length === 0) return;

    const toPersist: ReintegroRequest[] = [];
    setReintegrosRequests((prev) => {
      const existingIds = new Set(prev.map((r) => r.id));
      const existingExternalIds = new Set(
        prev.map((r) => r.externalSourceId).filter((id): id is string => Boolean(id))
      );
      const uniqueNew = normalizedBatch.filter((item) => {
        if (existingIds.has(item.id)) return false;
        if (item.externalSourceId && existingExternalIds.has(item.externalSourceId)) return false;
        existingIds.add(item.id);
        if (item.externalSourceId) existingExternalIds.add(item.externalSourceId);
        return true;
      });
      toPersist.push(...uniqueNew);
      return [...uniqueNew, ...prev];
    });

    if (firebaseUser && cloudSyncActive) {
      toPersist.forEach((item) => {
        void upsertReintegroRequestInFirestore(firebaseUser, item).catch((err) => {
          console.error('Error importando solicitud de reintegro en Firestore:', err);
        });
      });
    }
  };

  const handleDeleteReintegroPermanently = (requestId: string) => {
    if (!reintegrosAccessAllowed) return;
    setReintegrosRequests((prev) => prev.filter((r) => r.id !== requestId));
    if (firebaseUser && cloudSyncActive) {
      void deleteReintegroRequestInFirestore(firebaseUser, requestId).catch((err) => {
        console.error('Error eliminando solicitud de reintegro en Firestore:', err);
      });
    }
  };

  const handleUpsertConsolidatedReintegro = (record: ConsolidatedReintegroRecord) => {
    if (!reintegrosAccessAllowed) return;
    const normalized = normalizeConsolidatedReintegro(record);
    if (!normalized) return;
    setReintegrosConsolidated((prev) => {
      const exists = prev.some((c) => c.id === normalized.id);
      return exists
        ? prev.map((c) => (c.id === normalized.id ? normalized : c))
        : [normalized, ...prev];
    });
    if (firebaseUser && cloudSyncActive) {
      void upsertConsolidatedReintegroInFirestore(firebaseUser, normalized).catch((err) => {
        console.error('Error sincronizando registro consolidado en Firestore:', err);
      });
    }
  };

  const handleImportConsolidatedReintegros = (incoming: ConsolidatedReintegroRecord[]) => {
    if (!reintegrosAccessAllowed || incoming.length === 0) return;
    const normalizedBatch = incoming
      .map((item) => normalizeConsolidatedReintegro(item))
      .filter((item): item is ConsolidatedReintegroRecord => Boolean(item));
    if (normalizedBatch.length === 0) return;

    const toPersist: ConsolidatedReintegroRecord[] = [];
    setReintegrosConsolidated((prev) => {
      const existingIds = new Set(prev.map((c) => c.id));
      const uniqueNew = normalizedBatch.filter((item) => {
        if (existingIds.has(item.id)) return false;
        existingIds.add(item.id);
        return true;
      });
      toPersist.push(...uniqueNew);
      return [...uniqueNew, ...prev];
    });

    if (firebaseUser && cloudSyncActive) {
      toPersist.forEach((item) => {
        void upsertConsolidatedReintegroInFirestore(firebaseUser, item).catch((err) => {
          console.error('Error importando registro consolidado en Firestore:', err);
        });
      });
    }
  };

  const handleDeleteConsolidatedReintegro = (recordId: string) => {
    if (!reintegrosAccessAllowed) return;
    setReintegrosConsolidated((prev) => prev.filter((c) => c.id !== recordId));
    if (firebaseUser && cloudSyncActive) {
      void deleteConsolidatedReintegroInFirestore(firebaseUser, recordId).catch((err) => {
        console.error('Error eliminando registro consolidado en Firestore:', err);
      });
    }
  };

  const handleSaveReintegrosConfig = (
    nextConfig: ReintegrosConfig,
    reassignment?: {
      dropdownKey: ReintegroDropdownKey;
      fromOptionId: string;
      toOptionId: string;
    }
  ) => {
    if (!reintegrosAccessAllowed) return;
    const normalized = normalizeReintegrosConfig({
      ...nextConfig,
      updatedAt: new Date().toISOString(),
    });
    setReintegrosConfig(normalized);
    if (firebaseUser && cloudSyncActive) {
      void saveReintegrosConfigInFirestore(firebaseUser, normalized).catch((err) => {
        console.error('Error guardando configuración de reintegros en Firestore:', err);
      });
    }

    if (reassignment) {
      const { dropdownKey, fromOptionId, toOptionId } = reassignment;
      const nowIso = new Date().toISOString();
      const updatedRequests: ReintegroRequest[] = [];
      setReintegrosRequests((prev) =>
        prev.map((req) => {
          let changed = false;
          const nextReq: ReintegroRequest = { ...req };

          if (dropdownKey === 'estadoTicket' && req.estadoTicketId === fromOptionId) {
            nextReq.estadoTicketId = toOptionId;
            changed = true;
          } else if (dropdownKey === 'tiposUsuario' && req.tipoUsuarioId === fromOptionId) {
            nextReq.tipoUsuarioId = toOptionId;
            changed = true;
          } else if (
            dropdownKey === 'tiposComodin' &&
            req.program === 'comodin' &&
            req.tipoComodinId === fromOptionId
          ) {
            nextReq.tipoComodinId = toOptionId;
            changed = true;
          } else if (
            dropdownKey === 'comodinCorresponde' &&
            req.program === 'comodin' &&
            req.correspondeId === fromOptionId
          ) {
            nextReq.correspondeId = toOptionId;
            changed = true;
          } else if (
            ((dropdownKey === 'magoyaRevision' && req.program === 'magoya') ||
              (dropdownKey === 'promoRevision' && req.program === 'promo_duplica') ||
              (dropdownKey === 'comodinRevision' && req.program === 'comodin')) &&
            req.estadoRevisionId === fromOptionId
          ) {
            nextReq.estadoRevisionId = toOptionId;
            changed = true;
          } else if (
            ((dropdownKey === 'magoyaTransferencia' && req.program === 'magoya') ||
              (dropdownKey === 'promoTransferencia' && req.program === 'promo_duplica') ||
              (dropdownKey === 'comodinTransferencia' && req.program === 'comodin')) &&
            req.transferenciaId === fromOptionId
          ) {
            nextReq.transferenciaId = toOptionId;
            changed = true;
          } else if (
            ((dropdownKey === 'magoyaComprobante' && req.program === 'magoya') ||
              (dropdownKey === 'promoComprobante' && req.program === 'promo_duplica') ||
              (dropdownKey === 'comodinComprobante' && req.program === 'comodin')) &&
            req.controlComprobanteId === fromOptionId
          ) {
            nextReq.controlComprobanteId = toOptionId;
            changed = true;
          } else if (
            ((dropdownKey === 'magoyaOperacion' && req.program === 'magoya') ||
              (dropdownKey === 'promoOperacion' && req.program === 'promo_duplica') ||
              (dropdownKey === 'comodinOperacion' && req.program === 'comodin')) &&
            req.estadoOperacionId === fromOptionId
          ) {
            nextReq.estadoOperacionId = toOptionId;
            changed = true;
          }

          if (!changed) return req;
          nextReq.updatedAtIso = nowIso;
          updatedRequests.push(nextReq);
          return nextReq;
        })
      );

      if (firebaseUser && cloudSyncActive) {
        updatedRequests.forEach((req) => {
          void upsertReintegroRequestInFirestore(firebaseUser, req).catch((err) => {
            console.error('Error reasignando opción en solicitud de reintegro:', err);
          });
        });
      }

      if (dropdownKey === 'tiposComodin') {
        const updatedCons: ConsolidatedReintegroRecord[] = [];
        setReintegrosConsolidated((prev) =>
          prev.map((rec) => {
            if (rec.tipoComodinId !== fromOptionId) return rec;
            const nextRec: ConsolidatedReintegroRecord = {
              ...rec,
              tipoComodinId: toOptionId,
              updatedAtIso: nowIso,
            };
            updatedCons.push(nextRec);
            return nextRec;
          })
        );
        if (firebaseUser && cloudSyncActive) {
          updatedCons.forEach((rec) => {
            void upsertConsolidatedReintegroInFirestore(firebaseUser, rec).catch((err) => {
              console.error('Error reasignando tipo de comodín en consolidado:', err);
            });
          });
        }
      }
    }
  };

  const handleUpdateCompany = (company: Company) => {
    const prevCompany = stateRef.current.companies.find((c) => c.id === company.id);
    const onlyEmpleadosChanged = isOnlyEmpleadosChange(prevCompany, company);
    setState((prev) => {
      const nextCompanies = prev.companies.map((c) => (c.id === company.id ? company : c));
      stateRef.current = { ...prev, companies: nextCompanies };
      return { ...prev, companies: nextCompanies };
    });
    syncCompanyDebounced(company, 240, onlyEmpleadosChanged);

    // Bidirectional sync: if status changed from Empresas (not already applied by Seguimiento), sync CommercialRecord without loops
    if (
      commercialAccessAllowed &&
      unlockedMember &&
      prevCompany &&
      prevCompany.estado !== company.estado
    ) {
      const existingRecord = commercialRecords.find((r) => r.empresaId === company.id);
      const isTrackedInCrm =
        Boolean(existingRecord && !existingRecord.archivedFromTracking) ||
        prevCompany.estado === 'Prospecto' ||
        company.estado === 'Prospecto';

      if (isTrackedInCrm) {
        const activateId =
          findOptionByAutomationRole(commercialConfig.interesado, 'activate')?.id || 'si';
        const rejectId =
          findOptionByAutomationRole(commercialConfig.interesado, 'reject')?.id || 'no';

        let targetInteresadoId: string | null = null;
        if (company.estado === 'Activa') targetInteresadoId = activateId;
        else if (company.estado === 'Prospecto rechazada') targetInteresadoId = rejectId;
        else if (prevCompany.estado === 'Prospecto rechazada' && company.estado === 'Prospecto') {
          targetInteresadoId = 'en_revision';
        }

        if (targetInteresadoId && existingRecord?.interesadoId !== targetInteresadoId) {
          const today = getArgentinaTodayYmd();
          const nowIso = new Date().toISOString();
          const isReopened =
            prevCompany.estado === 'Prospecto rechazada' && company.estado === 'Prospecto';

          const syncedRecord: CommercialRecord = {
            id: company.id,
            empresaId: company.id,
            interesadoId: targetInteresadoId,
            estadoLlamadaId: existingRecord?.estadoLlamadaId || 'pendiente',
            segundoContacto: existingRecord?.segundoContacto || '',
            segundoTelefono: existingRecord?.segundoTelefono || '',
            detalles: existingRecord?.detalles || '',
            fechaContactoInicial: existingRecord?.fechaContactoInicial || today,
            fechaUltimoContacto: existingRecord?.fechaUltimoContacto || '',
            fechaProximoSeguimiento: existingRecord?.fechaProximoSeguimiento || '',
            origenContactoId: existingRecord?.origenContactoId || '',
            eventoReferencia: existingRecord?.eventoReferencia || '',
            fechaCambioEstado: today,
            ultimoUsuarioCambioEstado: unlockedMember,
            hasCommercialTracking: true,
            archivedFromTracking: false,
            reopenedAt: isReopened ? today : existingRecord?.reopenedAt,
            createdAtIso: existingRecord?.createdAtIso || nowIso,
            updatedAtIso: nowIso,
          };
          handleUpsertCommercialRecord(syncedRecord);

          handleAddCommercialInteraction({
            id: sanitizeFirestoreId('cint'),
            empresaId: company.id,
            fechaHora: getArgentinaNowDateTimeLocal(),
            usuario: unlockedMember,
            tipoInteraccionId: 'otros',
            personaContactada: company.contactoPrincipal || '',
            comentario: `Estado sincronizado desde Empresas: ${getCompanyStatusLabel(prevCompany.estado)} → ${getCompanyStatusLabel(company.estado)}.`,
            esContactoEfectivo: false,
            esCambioEstado: true,
          });
        }
      }
    }
  };

  const handleDeleteCompany = (companyId: string) => {
    const target = state.companies.find((c) => c.id === companyId);
    const activity: CompanyActivityRecord | null = target
      ? {
          id: sanitizeFirestoreId('act'),
          empresaId: target.id,
          empresaNombre: target.nombre,
          tipo: 'Eliminación',
          fecha: new Date().toISOString().slice(0, 10),
          detalle: `Cliente eliminado del sistema (estaba en ${getCompanyStatusLabel(target.estado)}).`,
          estadoAnterior: target.estado,
        }
      : null;

    const pendingTimer = companyWriteTimersRef.current.get(companyId);
    if (pendingTimer !== undefined) {
      window.clearTimeout(pendingTimer);
      companyWriteTimersRef.current.delete(companyId);
    }
    pendingCompaniesRef.current.delete(companyId);
    deletedCompanyIdsRef.current.set(companyId, Date.now());

    setState((prev) => ({
      ...prev,
      companies: prev.companies.filter((c) => c.id !== companyId),
      companyActivities: activity
        ? [activity, ...(prev.companyActivities || [])]
        : prev.companyActivities || [],
    }));
    syncDelete('companies', companyId);
    if (activity) syncUpsert('companyActivities', activity);

    if (commercialAccessAllowed) {
      const removedInteractions = commercialInteractions.filter((i) => i.empresaId === companyId);
      setCommercialRecords((prev) => prev.filter((r) => r.empresaId !== companyId));
      setCommercialInteractions((prev) => prev.filter((i) => i.empresaId !== companyId));
      if (firebaseUser && cloudSyncActive) {
        void deleteCommercialRecordInFirestore(firebaseUser, companyId).catch(() => {
          // Ignore if no commercial record existed in Firestore
        });
        removedInteractions.forEach((inter) => {
          void deleteCommercialInteractionInFirestore(firebaseUser, inter.id).catch(() => {
            // Ignore cleanup errors
          });
        });
      }
    }
  };

  const handleAddTask = (task: WeeklyTask) => {
    setState((prev) => ({ ...prev, tasks: [task, ...prev.tasks] }));
    syncUpsert('tasks', task);
  };

  const handleUpdateTask = (task: WeeklyTask) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === task.id ? task : t)),
    }));
    syncUpsert('tasks', task);
  };

  const handleDeleteTask = (taskId: string) => {
    setState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== taskId) }));
    syncDelete('tasks', taskId);
  };

  const handleAddPlanTask = (task: PlanTask) => {
    setState((prev) => ({ ...prev, planTasks: [task, ...prev.planTasks] }));
    syncUpsert('planTasks', task);
  };

  const handleUpdatePlanTask = (task: PlanTask) => {
    setState((prev) => ({
      ...prev,
      planTasks: prev.planTasks.map((t) => (t.id === task.id ? task : t)),
    }));
    syncUpsert('planTasks', task);
  };

  const handleDeletePlanTask = (taskId: string) => {
    const hadCalendarLink = (state.calendarLinks || []).some((l) => l.planTaskId === taskId);
    setState((prev) => ({
      ...prev,
      planTasks: prev.planTasks.filter((t) => t.id !== taskId),
      calendarLinks: (prev.calendarLinks || []).filter((l) => l.planTaskId !== taskId),
    }));
    syncDelete('planTasks', taskId);
    if (hadCalendarLink) {
      syncDelete('calendarLinks', taskId);
    }
  };

  const handleUpsertCalendarLink = (link: TaskCalendarLink) => {
    const normalized = normalizeTaskCalendarLink(link);
    if (!normalized) return;
    setState((prev) => {
      const current = prev.calendarLinks || [];
      const exists = current.some((l) => l.planTaskId === normalized.planTaskId);
      return {
        ...prev,
        calendarLinks: exists
          ? current.map((l) => (l.planTaskId === normalized.planTaskId ? normalized : l))
          : [normalized, ...current],
      };
    });
    syncUpsert('calendarLinks', normalized);
  };

  const handleDeleteCalendarLink = (planTaskId: string) => {
    setState((prev) => ({
      ...prev,
      calendarLinks: (prev.calendarLinks || []).filter((l) => l.planTaskId !== planTaskId),
    }));
    syncDelete('calendarLinks', planTaskId);
  };

  const handleSavePayment = (payment: PaymentRecord) => {
    setState((prev) => {
      const exists = prev.payments.some((p) => p.id === payment.id);
      return {
        ...prev,
        payments: exists
          ? prev.payments.map((p) => (p.id === payment.id ? payment : p))
          : [payment, ...prev.payments],
      };
    });
    syncUpsert('payments', payment);
  };

  const handleDeletePayment = (paymentId: string) => {
    setState((prev) => ({
      ...prev,
      payments: prev.payments.filter((p) => p.id !== paymentId),
    }));
    syncDelete('payments', paymentId);
  };

  const handleAddCobranzaEvent = (event: CobranzaEvent) => {
    setState((prev) => ({
      ...prev,
      cobranzaEvents: [event, ...(prev.cobranzaEvents || [])],
    }));
    syncUpsert('cobranzaEvents', event);
  };

  const handleUpdateCobranzaEvent = (event: CobranzaEvent) => {
    setState((prev) => ({
      ...prev,
      cobranzaEvents: (prev.cobranzaEvents || []).map((ev) =>
        ev.id === event.id ? event : ev
      ),
    }));
    syncUpsert('cobranzaEvents', event);
  };

  const handleDeleteCobranzaEvent = (eventId: string) => {
    setState((prev) => ({
      ...prev,
      cobranzaEvents: (prev.cobranzaEvents || []).filter((ev) => ev.id !== eventId),
    }));
    syncDelete('cobranzaEvents', eventId);
  };

  const handleAddCobranzaReset = (record: CobranzaResetRecord) => {
    setState((prev) => ({
      ...prev,
      cobranzaResets: [record, ...(prev.cobranzaResets || [])],
    }));
    syncUpsert('cobranzaResets', record);
  };

  const handleDeleteCobranzaReset = (resetId: string) => {
    setState((prev) => ({
      ...prev,
      cobranzaResets: (prev.cobranzaResets || []).filter((r) => r.id !== resetId),
    }));
    syncDelete('cobranzaResets', resetId);
  };

  const handleAddMetaReport = (report: MetaReport) => {
    setState((prev) => ({ ...prev, metaReports: [report, ...prev.metaReports] }));
    syncUpsert('metaReports', report);
  };

  const handleDeleteMetaReport = (id: string) => {
    setState((prev) => ({
      ...prev,
      metaReports: prev.metaReports.filter((r) => r.id !== id),
    }));
    syncDelete('metaReports', id);
  };

  const handleSaveMarketingLog = (log: MarketingLog) => {
    setState((prev) => {
      const exists = prev.marketingLogs.some((l) => l.id === log.id);
      return {
        ...prev,
        marketingLogs: exists
          ? prev.marketingLogs.map((l) => (l.id === log.id ? log : l))
          : [log, ...prev.marketingLogs],
      };
    });
    syncUpsert('marketingLogs', log);
  };

  const handleDeleteMarketingLog = (id: string) => {
    setState((prev) => ({
      ...prev,
      marketingLogs: prev.marketingLogs.filter((l) => l.id !== id),
    }));
    syncDelete('marketingLogs', id);
  };

  const handleSaveMarketingEspecial = (item: MarketingEspecial) => {
    setState((prev) => {
      const current = prev.marketingEspeciales || [];
      const exists = current.some((e) => e.id === item.id);
      return {
        ...prev,
        marketingEspeciales: exists
          ? current.map((e) => (e.id === item.id ? item : e))
          : [item, ...current],
      };
    });
    syncUpsert('marketingEspeciales', item);
  };

  const handleDeleteMarketingEspecial = (id: string) => {
    setState((prev) => ({
      ...prev,
      marketingEspeciales: (prev.marketingEspeciales || []).filter((e) => e.id !== id),
    }));
    syncDelete('marketingEspeciales', id);
  };

  const handleAddMarketingReelSorteo = (item: MarketingReelSorteo) => {
    setState((prev) => ({
      ...prev,
      marketingReelsSorteos: [item, ...(prev.marketingReelsSorteos || [])],
    }));
    syncUpsert('marketingReelsSorteos', item);
  };

  const handleUpdateMarketingReelSorteo = (item: MarketingReelSorteo) => {
    setState((prev) => ({
      ...prev,
      marketingReelsSorteos: (prev.marketingReelsSorteos || []).map((r) =>
        r.id === item.id ? item : r
      ),
    }));
    syncUpsert('marketingReelsSorteos', item);
  };

  const handleDeleteMarketingReelSorteo = (id: string) => {
    setState((prev) => ({
      ...prev,
      marketingReelsSorteos: (prev.marketingReelsSorteos || []).filter((r) => r.id !== id),
    }));
    syncDelete('marketingReelsSorteos', id);
  };

  const handleAddFidelizacion = (item: FidelizacionRecord) => {
    setState((prev) => ({
      ...prev,
      fidelizaciones: [item, ...(prev.fidelizaciones || [])],
    }));
    syncUpsert('fidelizaciones', item);
  };

  const handleDeleteFidelizacion = (id: string) => {
    setState((prev) => ({
      ...prev,
      fidelizaciones: (prev.fidelizaciones || []).filter((f) => f.id !== id),
    }));
    syncDelete('fidelizaciones', id);
  };

  const handleSaveRecurringAlert = (alert: RecurringAlert) => {
    const normalized = normalizeRecurringAlert(alert);
    if (!normalized) return;
    setState((prev) => {
      const current = prev.recurringAlerts || [];
      const exists = current.some((a) => a.id === normalized.id);
      return {
        ...prev,
        recurringAlerts: exists
          ? current.map((a) => (a.id === normalized.id ? normalized : a))
          : [normalized, ...current],
      };
    });
    syncUpsert('recurringAlerts', normalized);
  };

  const handleDeleteRecurringAlert = (alertId: string) => {
    setState((prev) => ({
      ...prev,
      recurringAlerts: (prev.recurringAlerts || []).filter((a) => a.id !== alertId),
    }));
    syncDelete('recurringAlerts', alertId);
  };

  const handleCompleteAlertThisMonth = (alert: RecurringAlert) => {
    if (!unlockedMember) return;
    const period = getCurrentArgentinaDateParts().period;
    handleSaveRecurringAlert({
      ...alert,
      lastCompletedPeriod: period,
      lastCompletedBy: unlockedMember,
      lastCompletedAt: new Date().toISOString(),
    });
  };

  const handleSignInGoogle = async () => {
    setCloudBusy(true);
    setCloudError('');
    try {
      await signInWithGoogleTeam();
    } catch (err: unknown) {
      handleCloudError(err, null, 'auth');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSignOutGoogle = async () => {
    setCloudBusy(true);
    try {
      await signOutTeam();
      setCloudError('');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleUpdateAllowedEmails = async (nextEmails: string[]) => {
    if (!firebaseUser) return;
    setCloudBusy(true);
    setCloudError('');
    try {
      const saved = await saveWorkspaceAllowedEmails(firebaseUser, nextEmails);
      setAllowedEmails(saved);
    } catch (err: unknown) {
      handleCloudError(err, firebaseUser.email, 'sync');
      throw err;
    } finally {
      setCloudBusy(false);
    }
  };

  const handlePushLocalToCloud = async () => {
    if (!firebaseUser) return;
    setCloudBusy(true);
    setCloudError('');
    try {
      await pushStateToFirestore(firebaseUser, state);
      if (commercialAccessAllowed) {
        await pushCommercialDataToFirestore(
          firebaseUser,
          commercialRecords,
          commercialInteractions,
          commercialConfig
        );
      }
      if (reintegrosAccessAllowed) {
        await pushReintegrosDataToFirestore(
          firebaseUser,
          reintegrosRequests,
          reintegrosConsolidated,
          reintegrosConfig
        );
      }
    } catch (err: unknown) {
      handleCloudError(err, firebaseUser.email, 'sync');
      throw err;
    } finally {
      setCloudBusy(false);
    }
  };

  const handleRestoreBackup = async (
    nextState: BonusTicketState,
    options: {
      syncToCloud: boolean;
      exactMirror: boolean;
      systemSettings: BackupSystemSettings | null;
    }
  ) => {
    setState(nextState);
    if (options.systemSettings) {
      applyRestoredSystemSettings(options.systemSettings);
      if (
        options.systemSettings.activePeriod &&
        /^\d{4}-\d{2}$/.test(options.systemSettings.activePeriod)
      ) {
        setActivePeriod(options.systemSettings.activePeriod);
      }
      if (
        options.systemSettings.themeMode === 'dark' ||
        options.systemSettings.themeMode === 'light'
      ) {
        setTheme(options.systemSettings.themeMode);
      }
    }
    if (options.syncToCloud && firebaseUser && cloudSyncActive) {
      await pushStateToFirestore(firebaseUser, nextState, {
        exactMirror: options.exactMirror,
      });
    }
  };

  const handleCommitUniversalImport = async (
    payload: UniversalImportCommitPayload
  ): Promise<{ syncedToCloud: boolean; cloudError?: string }> => {
    const mergeCollection = <T extends { id: string }>(
      prevItems: T[],
      created: T[],
      updated: T[]
    ): T[] => {
      if (created.length === 0 && updated.length === 0) return prevItems;
      const updatedMap = new Map(updated.map((u) => [u.id, u]));
      const nextExisting = prevItems.map((item) => updatedMap.get(item.id) ?? item);
      const existingIds = new Set(nextExisting.map((item) => item.id));
      const uniqueCreated = created.filter((c) => !existingIds.has(c.id));
      return [...uniqueCreated, ...nextExisting];
    };

    setState((prev) => ({
      ...prev,
      companies: mergeCollection(prev.companies, payload.companies.created, payload.companies.updated),
      payments: mergeCollection(prev.payments, payload.payments.created, payload.payments.updated),
      companyActivities: mergeCollection(
        prev.companyActivities || [],
        payload.companyActivities.created,
        payload.companyActivities.updated
      ),
      fidelizaciones: mergeCollection(
        prev.fidelizaciones || [],
        payload.fidelizaciones.created,
        payload.fidelizaciones.updated
      ),
      planTasks: mergeCollection(
        prev.planTasks || [],
        payload.planTasks.created.map((t) => normalizePlanTask(t)),
        payload.planTasks.updated.map((t) => normalizePlanTask(t))
      ),
      cobranzaEvents: mergeCollection(
        prev.cobranzaEvents || [],
        payload.cobranzaEvents.created,
        payload.cobranzaEvents.updated
      ),
    }));

    if (firebaseUser && cloudSyncActive) {
      try {
        await syncUniversalImportToFirestore(firebaseUser, payload);
        return { syncedToCloud: true };
      } catch (err: unknown) {
        return {
          syncedToCloud: false,
          cloudError:
            err instanceof Error ? err.message : 'No se pudieron sincronizar algunos registros.',
        };
      }
    }

    return { syncedToCloud: false };
  };

  if (!authToken || !unlockedMember) {
    return (
      <>
        {mapsQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm flex items-center justify-center gap-3 sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
            <button
              type="button"
              onClick={() => setMapsQuotaExceeded(false)}
              aria-label="Cerrar aviso"
              className="p-1 text-amber-800 hover:text-amber-950 rounded shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <PinGate
          config={activeConfig}
          firebaseUser={firebaseUser}
          authReady={authReady}
          cloudSyncActive={cloudSyncActive}
          cloudBusy={cloudBusy}
          cloudError={cloudError}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={handleSignOutGoogle}
          onAuthenticated={(token, member) => {
            setAuthToken(token);
            handleUnlock(member);
          }}
        />
      </>
    );
  }

  const allowedViews = ALLOWED_VIEWS_BY_MEMBER[unlockedMember];
  const canAccessView = (view: ViewId) => {
    if (view === 'seguimiento') {
      return allowedViews.includes('seguimiento') && canAccessCommercialModule(unlockedMember);
    }
    if (view === 'reintegros') {
      return allowedViews.includes('reintegros') && canAccessReintegrosModule(unlockedMember);
    }
    return allowedViews.includes(view);
  };
  const visibleNavItems = NAV_ITEMS.filter((item) => canAccessView(item.id));
  const effectiveView: ViewId = canAccessView(activeView) ? activeView : allowedViews[0];
  const currentNav = visibleNavItems.find((n) => n.id === effectiveView) || visibleNavItems[0];
  const currentAreaLabel = AREA_LABEL_BY_MEMBER[unlockedMember];
  const handleNavigate = (view: ViewId) => {
    if (canAccessView(view)) {
      setActiveView(view);
    }
  };

  const BrandLogo = () => (
    <div className="flex items-center gap-3">
      <div className="w-9 h-9 rounded-full overflow-hidden flex items-center justify-center shrink-0">
        <img
          src="/assets/aistudio/Logo_bt_3bfe4e47.png"
          alt="Bonus Ticket"
          className="w-full h-full object-contain"
        />
      </div>
      <span className="font-bold text-lg tracking-tight text-white whitespace-nowrap truncate">
        {brandName}
      </span>
    </div>
  );

  return (
    <div className="min-h-screen bg-white dark:bg-[#0B0B0F] text-[#101014] dark:text-[#F3F4F6] flex flex-col">
      {/* Required Google Maps Platform Demo Quota Banner */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 px-4 py-2.5 text-xs md:text-sm flex items-center justify-center gap-3 sticky top-0 z-50 shadow-sm no-print">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 dark:text-amber-100 hover:text-amber-800 dark:hover:text-white"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            aria-label="Cerrar aviso"
            className="p-1 text-amber-800 dark:text-amber-300 hover:text-amber-950 dark:hover:text-white rounded shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop Deep Black #101014 Sidebar */}
        <aside className="hidden lg:flex lg:w-[268px] bg-[#101014] border-r border-white/10 text-white flex-col justify-between shrink-0 no-print">
          <div>
            <div className="px-5 py-6 border-b border-white/10">
              <BrandLogo />
            </div>

            <nav className="p-3.5 space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = effectiveView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full text-left px-3.5 py-3 rounded-xl transition-colors flex items-center gap-3 cursor-pointer ${
                      isActive
                        ? 'text-white shadow-sm'
                        : 'text-neutral-300 hover:bg-white/8 hover:text-white'
                    }`}
                    style={isActive ? { backgroundColor: 'var(--brand-primary)' } : undefined}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold leading-tight truncate">
                        {item.label}
                      </div>
                      <div
                        className={`text-[11px] truncate mt-0.5 ${
                          isActive ? 'text-white/85' : 'text-neutral-500'
                        }`}
                      >
                        {item.sector}
                      </div>
                    </div>
                    {item.id === 'alertas' && popupAlertItems.length > 0 && (
                      <span
                        className={`px-1.5 py-0.5 text-[11px] font-bold rounded-md tabular-nums shrink-0 ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-[#E52421] text-white'
                        }`}
                      >
                        {popupAlertItems.length}
                      </span>
                    )}
                    {item.id === 'reintegros' && reintegrosUnreadCount > 0 && (
                      <span
                        title={`${reintegrosUnreadCount} solicitudes nuevas sin leer`}
                        className={`px-1.5 py-0.5 text-[11px] font-bold rounded-md tabular-nums shrink-0 ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-[#E52421] text-white'
                        }`}
                      >
                        {reintegrosUnreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="p-4 border-t border-white/10 space-y-3">
            <div className="px-3 py-2 bg-white/10 border border-white/15 rounded-lg">
              <div className="text-[10px] uppercase tracking-wider text-neutral-400">
                Área activa
              </div>
              <div className="text-xs font-semibold text-white mt-0.5 truncate">
                {currentAreaLabel}
              </div>
            </div>

            <button
              type="button"
              onClick={handleLock}
              className="w-full py-2 px-3 text-xs text-neutral-400 hover:text-white hover:bg-white/8 rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Volver al inicio</span>
            </button>
          </div>
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="w-72 bg-[#101014] text-white flex flex-col justify-between p-4">
              <div>
                <div className="flex items-center justify-between gap-2 pb-4 mb-4 border-b border-white/10">
                  <BrandLogo />
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 text-neutral-400 hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <nav className="space-y-1">
                  {visibleNavItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = effectiveView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          handleNavigate(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 ${
                          isActive ? 'text-white' : 'text-neutral-300'
                        }`}
                        style={isActive ? { backgroundColor: 'var(--brand-primary)' } : undefined}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="text-sm font-semibold flex-1">{item.label}</span>
                        {item.id === 'alertas' && popupAlertItems.length > 0 && (
                          <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-md bg-[#E52421] text-white tabular-nums">
                            {popupAlertItems.length}
                          </span>
                        )}
                        {item.id === 'reintegros' && reintegrosUnreadCount > 0 && (
                          <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-md bg-[#E52421] text-white tabular-nums">
                            {reintegrosUnreadCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="pt-4 border-t border-white/10 space-y-2.5">
                <div className="px-3 py-2 bg-white/10 border border-white/15 rounded-lg">
                  <div className="text-[10px] uppercase tracking-wider text-neutral-400">
                    Área activa
                  </div>
                  <div className="text-xs font-semibold text-white mt-0.5 truncate">
                    {currentAreaLabel}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLock}
                  className="w-full py-2 text-xs text-neutral-300 hover:text-white flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Volver al inicio</span>
                </button>
              </div>
            </div>
            <div className="flex-1 bg-black/55" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {/* Main Workspace Viewport */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Clean Top Bar */}
          <header className="bg-white dark:bg-[#101218] border-b border-neutral-200 dark:border-[#232734] px-5 lg:px-8 h-16 flex items-center justify-between gap-4 shrink-0 no-print">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Abrir menú"
                className="lg:hidden p-2 -ml-2 text-[#101014] dark:text-[#F3F4F6] rounded-lg hover:bg-neutral-100 dark:hover:bg-white/10"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 text-sm truncate">
                <span className="font-semibold text-neutral-400 dark:text-neutral-500 hidden sm:inline whitespace-nowrap">
                  {brandName}
                </span>
                <span className="text-neutral-300 dark:text-neutral-600 hidden sm:inline">/</span>
                <span className="font-bold text-[#101014] dark:text-[#F3F4F6] truncate">
                  {currentNav.label}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 lg:gap-4 text-xs text-neutral-600 dark:text-neutral-400 shrink-0">
              <div className="hidden md:flex items-center gap-2">
                <span>Área activa:</span>
                <span className="px-2.5 py-1.5 bg-[#F5F6F8] dark:bg-[#191C26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-md font-semibold text-[#101014] dark:text-[#F3F4F6] text-xs">
                  {currentAreaLabel}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setBackupModalOpen(true)}
                title="Backup de seguridad y migración de datos"
                aria-label="Backup y migración de datos"
                className="px-2.5 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F5F6F8] dark:bg-[#191C26] text-[#101014] dark:text-[#F3F4F6] hover:border-[#101014] dark:hover:border-neutral-400 transition-colors flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <HardDriveDownload className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Backup</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-pressed={isDark}
                aria-label={isDark ? 'Cambiar a modo día' : 'Cambiar a modo noche'}
                className="px-2.5 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F5F6F8] dark:bg-[#191C26] text-[#101014] dark:text-[#F3F4F6] hover:border-[#101014] dark:hover:border-neutral-400 transition-colors flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {isDark ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-[#101014] shrink-0" />
                )}
                <span className="hidden sm:inline">{isDark ? 'Modo día' : 'Modo noche'}</span>
              </button>

              {canAccessView('empresas') && (
                <button
                  type="button"
                  onClick={() => setNewCompanyModal({ open: true, defaultStatus: 'Prospecto' })}
                  className="px-4 py-2 bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span className="hidden sm:inline">Nueva Empresa</span>
                </button>
              )}
            </div>
          </header>

          {/* Actionable Shared Cloud Banner (only shown when disconnected or on sync error) */}
          {!firebaseUser && (
            <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 px-5 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 no-print">
              <div className="flex items-center gap-2.5 text-xs text-amber-950 dark:text-amber-100">
                <CloudOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  <strong>Modo solo local:</strong> los datos cargados ahora se guardan únicamente en este navegador y no los verá el resto del equipo.
                </span>
              </div>
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => void handleSignInGoogle()}
                className="px-3.5 py-1.5 bg-[#E52421] hover:bg-[#C91D1A] disabled:opacity-60 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {cloudBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LogIn className="w-3.5 h-3.5" />
                )}
                <span>{cloudBusy ? 'Conectando...' : 'Conectar Nube del Equipo (Google)'}</span>
              </button>
            </div>
          )}

          {cloudError && (
            <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-lg z-[80] bg-red-600 text-white border border-red-400/50 rounded-xl shadow-2xl px-4 py-3 flex items-start justify-between gap-3 no-print">
              <div className="flex items-start gap-2.5 text-xs leading-relaxed min-w-0">
                <AlertCircle className="w-4 h-4 text-white shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1.5">
                  <div className="font-bold">No se pudo guardar en la nube</div>
                  <div className="text-red-50 break-words">{cloudError}</div>
                  {firebaseUser && cloudSyncActive && (
                    <button
                      type="button"
                      onClick={handleRetryFailedCloudSync}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white text-red-700 hover:bg-red-50 font-bold rounded-lg text-[11px] cursor-pointer"
                    >
                      Reintentar guardado
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={handleDismissCloudError}
                aria-label="Cerrar aviso de nube"
                className="p-1 text-red-100 hover:text-white rounded shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Main Content Container */}
          <main className="flex-1 p-5 lg:p-8 max-w-[1440px] w-full mx-auto">
            {effectiveView === 'dashboard' && canAccessView('dashboard') && (
              <DashboardView
                state={state}
                activePeriod={activePeriod}
                onChangePeriod={setActivePeriod}
                onOpenExecutiveReport={(from, to) =>
                  setReportModalState({
                    open: true,
                    dateFrom: from || '2026-11-01',
                    dateTo: to || '2026-11-30',
                  })
                }
                onNavigate={handleNavigate}
                onAddTask={handleAddTask}
                onUpdateTask={handleUpdateTask}
                onDeleteTask={handleDeleteTask}
              />
            )}

            {effectiveView === 'planificacion' && canAccessView('planificacion') && (
              <PlanificacionView
                planTasks={state.planTasks}
                companies={state.companies}
                activeMember={unlockedMember}
                authToken={authToken}
                calendarConfig={normalizeCalendarConfig(state.calendarConfig)}
                calendarLinks={state.calendarLinks || []}
                onUpsertCalendarLink={handleUpsertCalendarLink}
                onDeleteCalendarLink={handleDeleteCalendarLink}
                onOpenCalendarSettings={() => handleNavigate('datos')}
                onAddPlanTask={handleAddPlanTask}
                onUpdatePlanTask={handleUpdatePlanTask}
                onDeletePlanTask={handleDeletePlanTask}
              />
            )}

            {effectiveView === 'alertas' && canAccessView('alertas') && (
              <AlertasView
                alerts={state.recurringAlerts || []}
                activeMember={unlockedMember}
                onSaveAlert={handleSaveRecurringAlert}
                onDeleteAlert={handleDeleteRecurringAlert}
                onOpenStartupPopup={() => setStartupPopupManual(true)}
              />
            )}

            {effectiveView === 'empresas' && canAccessView('empresas') && (
              <EmpresasView
                companies={state.companies}
                config={activeConfig}
                fidelizaciones={state.fidelizaciones || []}
                companyActivities={state.companyActivities || []}
                onUpdateCompany={handleUpdateCompany}
                onDeleteCompany={handleDeleteCompany}
                onOpenNewCompany={(defaultStatus) =>
                  setNewCompanyModal({ open: true, defaultStatus })
                }
                onAddPlanTask={handleAddPlanTask}
                onAddFidelizacion={handleAddFidelizacion}
                onDeleteFidelizacion={handleDeleteFidelizacion}
                onAddCompanyActivity={handleAddCompanyActivity}
              />
            )}

            {effectiveView === 'seguimiento' && canAccessView('seguimiento') && (
              commercialAccessAllowed ? (
                <SeguimientoComercialView
                  companies={state.companies}
                  rubros={activeConfig.rubros}
                  records={commercialRecords}
                  interactions={commercialInteractions}
                  config={commercialConfig}
                  activeMember={unlockedMember}
                  onAddCompany={handleAddCompany}
                  onUpdateCompany={handleUpdateCompany}
                  onDeleteCompany={handleDeleteCompany}
                  onAddCompanyActivity={handleAddCompanyActivity}
                  onUpsertRecord={handleUpsertCommercialRecord}
                  onArchiveRecord={handleArchiveCommercialRecord}
                  onAddInteraction={handleAddCommercialInteraction}
                  onDeleteInteraction={handleDeleteCommercialInteraction}
                  onSaveConfig={handleSaveCommercialConfig}
                />
              ) : (
                <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#232734] rounded-2xl p-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#101014] dark:text-[#F3F4F6]">
                    Verificando permisos de Seguimiento comercial…
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Acceso restringido exclusivamente a Miguel (Empresas) y Ramiro (Panel General).
                  </p>
                </div>
              )
            )}

            {effectiveView === 'reintegros' && canAccessView('reintegros') && (
              reintegrosAccessAllowed ? (
                <ReintegrosBeneficiosView
                  companies={state.companies}
                  requests={reintegrosRequests}
                  consolidated={reintegrosConsolidated}
                  config={reintegrosConfig}
                  onUpsertRequest={handleUpsertReintegroRequest}
                  onImportRequests={handleImportReintegroRequests}
                  onDeleteRequestPermanently={handleDeleteReintegroPermanently}
                  onUpsertConsolidated={handleUpsertConsolidatedReintegro}
                  onImportConsolidated={handleImportConsolidatedReintegros}
                  onDeleteConsolidated={handleDeleteConsolidatedReintegro}
                  onSaveConfig={handleSaveReintegrosConfig}
                />
              ) : (
                <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#232734] rounded-2xl p-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#101014] dark:text-[#F3F4F6]">
                    Verificando permisos de Reintegros y beneficios…
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Acceso exclusivo para Miguel desde el perfil Empresas.
                  </p>
                </div>
              )
            )}

            {effectiveView === 'cobranzas' && canAccessView('cobranzas') && (
              <CobranzasView
                companies={state.companies}
                config={activeConfig}
                payments={state.payments}
                cobranzaEvents={state.cobranzaEvents || []}
                cobranzaResets={state.cobranzaResets || []}
                fullState={state}
                activePeriod={activePeriod}
                onChangePeriod={setActivePeriod}
                onSavePayment={handleSavePayment}
                onDeletePayment={handleDeletePayment}
                onUpdateCompany={handleUpdateCompany}
                onPatchConfig={handlePatchConfig}
                onAddPlanTask={handleAddPlanTask}
                onAddCobranzaEvent={handleAddCobranzaEvent}
                onUpdateCobranzaEvent={handleUpdateCobranzaEvent}
                onDeleteCobranzaEvent={handleDeleteCobranzaEvent}
                onAddCobranzaReset={handleAddCobranzaReset}
                onDeleteCobranzaReset={handleDeleteCobranzaReset}
                onRestoreState={(nextState) => setState(nextState)}
                onResetSeedData={() => setState(SEED_DATA)}
              />
            )}

            {effectiveView === 'comercios' && canAccessView('comercios') && (
              <ComerciosView authToken={authToken} />
            )}
            {effectiveView === 'gastos' && canAccessView('gastos') && (
              <GastosView />
            )}
            {effectiveView === 'marketing' && canAccessView('marketing') && (
              <MarketingView
                companies={state.companies}
                config={activeConfig}
                authToken={authToken}
                metaReports={state.metaReports}
                marketingLogs={state.marketingLogs}
                marketingEspeciales={state.marketingEspeciales || []}
                marketingReelsSorteos={state.marketingReelsSorteos || []}
                onAddMetaReport={handleAddMetaReport}
                onDeleteMetaReport={handleDeleteMetaReport}
                onSaveMarketingLog={handleSaveMarketingLog}
                onDeleteMarketingLog={handleDeleteMarketingLog}
                onSaveMarketingEspecial={handleSaveMarketingEspecial}
                onDeleteMarketingEspecial={handleDeleteMarketingEspecial}
                onAddMarketingReelSorteo={handleAddMarketingReelSorteo}
                onUpdateMarketingReelSorteo={handleUpdateMarketingReelSorteo}
                onDeleteMarketingReelSorteo={handleDeleteMarketingReelSorteo}
                onAddPlanTask={handleAddPlanTask}
              />
            )}

            {effectiveView === 'datos' && canAccessView('datos') && (
              <DatosCloudView
                state={state}
                activeMember={unlockedMember}
                authToken={authToken}
                calendarConfig={normalizeCalendarConfig(state.calendarConfig)}
                onUpdateCalendarConfig={handleUpdateCalendarConfig}
                firebaseUser={firebaseUser}
                cloudSyncActive={cloudSyncActive}
                cloudBusy={cloudBusy}
                cloudError={cloudError}
                allowedEmails={allowedEmails}
                canManageTeamEmails={canManageTeamEmails}
                sharedWorkspaceId={SHARED_WORKSPACE_ID}
                databaseId={provisionedFirebaseConfig.firestoreDatabaseId}
                onUpdateAllowedEmails={handleUpdateAllowedEmails}
                onSignInGoogle={handleSignInGoogle}
                onSignOutGoogle={handleSignOutGoogle}
                onPushLocalToCloud={handlePushLocalToCloud}
                onCommitUniversalImport={handleCommitUniversalImport}
                onRestoreState={(nextState) => {
                  setState(nextState);
                  if (firebaseUser && cloudSyncActive) {
                    void pushStateToFirestore(firebaseUser, nextState, { exactMirror: true }).catch(
                      (err) => {
                        handleCloudError(err, firebaseUser.email, 'sync');
                      }
                    );
                  }
                }}
                onResetSeedData={() => setState(SEED_DATA)}
                onClearAllData={() => {
                  const clearedState: BonusTicketState = {
                    config: state.config,
                    calendarConfig: state.calendarConfig,
                    calendarLinks: [],
                    companies: [],
                    tasks: [],
                    planTasks: [],
                    payments: [],
                    metaReports: [],
                    marketingLogs: [],
                    marketingEspeciales: [],
                    marketingReelsSorteos: [],
                    fidelizaciones: [],
                    companyActivities: [],
                    cobranzaEvents: [],
                    cobranzaResets: [],
                    recurringAlerts: [],
                  };
                  setState(clearedState);
                  if (firebaseUser && cloudSyncActive) {
                    void clearWorkspaceCollectionsInFirestore(firebaseUser).catch((err) => {
                      console.error('Error limpiando colecciones en Firestore:', err);
                      handleCloudError(err, firebaseUser.email, 'sync');
                    });
                  }
                }}
              />
            )}

            {effectiveView === 'configuracion' && canAccessView('configuracion') && (
              <ConfiguracionView
                config={activeConfig}
                onUpdateConfig={handleUpdateConfig}
              />
            )}
          </main>
        </div>
      </div>

      {/* Global Modals */}
      <CompanyModal
        open={newCompanyModal.open}
        defaultStatus={newCompanyModal.defaultStatus}
        rubros={activeConfig.rubros}
        onClose={() => setNewCompanyModal((prev) => ({ ...prev, open: false }))}
        onSave={handleAddCompany}
      />

      <ExecutiveReportModal
        open={reportModalState.open}
        onClose={() => setReportModalState((prev) => ({ ...prev, open: false }))}
        state={state}
        initialDateFrom={reportModalState.dateFrom}
        initialDateTo={reportModalState.dateTo}
      />

      <MonthlyAlertsPopupModal
        open={showStartupAlertsPopup}
        activeMember={unlockedMember}
        items={popupAlertItems}
        isManualPreview={startupPopupManual}
        onMarkCompleted={handleCompleteAlertThisMonth}
        onGoToAlerts={() => {
          setStartupPopupDismissed(true);
          setStartupPopupManual(false);
          handleNavigate('alertas');
        }}
        onClose={() => {
          setStartupPopupDismissed(true);
          setStartupPopupManual(false);
        }}
      />

      <BackupMigrationModal
        open={backupModalOpen}
        state={state}
        activeMember={unlockedMember}
        activePeriod={activePeriod}
        brandName={brandName}
        cloudSyncActive={cloudSyncActive}
        onRestoreBackup={handleRestoreBackup}
        onClose={() => setBackupModalOpen(false)}
      />
    </div>
  );
}
