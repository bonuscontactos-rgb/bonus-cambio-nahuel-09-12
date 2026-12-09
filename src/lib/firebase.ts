import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  resolveMarketingDeliverableStatus,
  type BonusTicketState,
  type CobranzaCompanyOverride,
  type CobranzaEvent,
  type CobranzaResetRecord,
  type Company,
  type CompanyActivityRecord,
  type CompanyConfig,
  type CompanyStatus,
  type FidelizacionRecord,
  type FrecuenciaActualizacion,
  type MarketingEspecial,
  type MarketingLog,
  type MarketingReelSorteo,
  type MetaReport,
  type PaymentRecord,
  type PlanTask,
  type WeeklyTask,
} from '../types';
import {
  normalizeCalendarConfig,
  normalizeTaskCalendarLink,
  type GoogleCalendarConfig,
  type TaskCalendarLink,
} from '../types/calendar';
import { normalizeRecurringAlert, type RecurringAlert } from '../types/alerts';
import {
  normalizeCommercialConfig,
  normalizeCommercialInteraction,
  normalizeCommercialRecord,
  type CommercialDropdownConfig,
  type CommercialInteraction,
  type CommercialRecord,
} from '../types/commercial';
import {
  normalizeConsolidatedReintegro,
  normalizeReintegroRequest,
  normalizeReintegrosConfig,
  type ConsolidatedReintegroRecord,
  type ReintegroFileRef,
  type ReintegroRequest,
  type ReintegrosConfig,
} from '../types/reintegros';
import type { UniversalImportCommitPayload } from '../types/importer';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const app: FirebaseApp = initializeApp(firebaseConfig);
export const db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth: Auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Fallback to default persistence if restricted by browser storage policy
});
export const provisionedFirebaseConfig = firebaseConfig;

export const SHARED_WORKSPACE_ID = 'bonus_ticket_shared';

const writeQueues = new Map<
  string,
  {
    running: boolean;
    pendingTask: (() => Promise<void>) | null;
    pendingWaiters: Array<{ resolve: () => void; reject: (err: unknown) => void }>;
  }
>();

function runCoalescedWrite(key: string, task: () => Promise<void>): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let entry = writeQueues.get(key);
    if (!entry) {
      entry = { running: false, pendingTask: null, pendingWaiters: [] };
      writeQueues.set(key, entry);
    }
    entry.pendingTask = task;
    entry.pendingWaiters.push({ resolve, reject });

    if (entry.running) return;

    const drain = async () => {
      const current = writeQueues.get(key);
      if (!current) return;
      current.running = true;
      while (current.pendingTask) {
        const nextTask = current.pendingTask;
        const waiters = current.pendingWaiters.splice(0);
        current.pendingTask = null;
        try {
          await nextTask();
          waiters.forEach((w) => w.resolve());
        } catch (err) {
          waiters.forEach((w) => w.reject(err));
        }
      }
      current.running = false;
      if (!current.pendingTask) {
        writeQueues.delete(key);
      }
    };

    void drain();
  });
}
export const DEFAULT_ADMIN_EMAILS: readonly string[] = [
  'claudio91soto@gmail.com',
  'bonusticket2025@gmail.com',
  'bonuscontactos@gmail.com',
];

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return DEFAULT_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export function shouldSuppressCloudError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '').toLowerCase();
  return (
    raw.includes('permission-denied') ||
    raw.includes('insufficient permissions') ||
    raw.includes('permisos insuficientes') ||
    raw.includes('missing or insufficient permissions')
  );
}

export function normalizeAllowedEmails(emails: string[]): string[] {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const merged = [...DEFAULT_ADMIN_EMAILS, ...(emails || [])];
  const unique = new Set<string>();
  for (const raw of merged) {
    const clean = String(raw || '').trim().toLowerCase();
    if (clean && clean.length <= 160 && emailRegex.test(clean)) {
      unique.add(clean);
    }
  }
  return Array.from(unique).slice(0, 25);
}

export function formatCloudErrorMessage(
  err: unknown,
  userEmail?: string | null,
  context: 'auth' | 'sync' = 'auth'
): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  let inner = raw;
  let pathInfo = '';
  try {
    const parsed = JSON.parse(raw) as {
      error?: string;
      path?: string | null;
      operationType?: string;
    };
    if (parsed && typeof parsed.error === 'string') {
      inner = parsed.error;
    }
    if (parsed && typeof parsed.path === 'string' && parsed.path) {
      pathInfo = parsed.path;
    }
  } catch {
    // Not JSON
  }
  const lower = inner.toLowerCase();
  const describeTarget = (path: string): string => {
    if (!path) return '';
    if (path.includes('/companies/')) return `Ficha de empresa (${path})`;
    if (path === `workspaces/${SHARED_WORKSPACE_ID}`) {
      return `Configuración compartida y precios de Cobranzas (${path})`;
    }
    if (path.includes('/payments/')) return `Registro de pago (${path})`;
    return path;
  };
  if (lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
    if (context === 'sync') {
      const target = describeTarget(pathInfo);
      const targetNote = target ? ` en ${target}` : '';
      const mailNote = userEmail ? ` (${userEmail})` : '';
      return `Firestore rechazó el guardado${targetNote}${mailNote}: permisos insuficientes o validación del documento en la nube.`;
    }
    const mailNote = userEmail ? ` (${userEmail})` : '';
    return `Tu cuenta Google${mailNote} todavía no está autorizada en la Nube Compartida de Bonus Ticket. Pedile a un administrador (claudio91soto@gmail.com o bonusticket2025@gmail.com) que agregue tu correo en Datos y Cloud → Equipo Autorizado.`;
  }
  if (lower.includes('unauthorized-domain')) {
    return 'Este dominio aún no está autorizado en Firebase Authentication. Agregalo una sola vez en Firebase Console → Authentication → Settings → Authorized domains.';
  }
  if (lower.includes('popup-closed-by-user')) {
    return 'Cerraste la ventana de inicio de sesión de Google antes de completar el acceso.';
  }
  if (lower.includes('popup-blocked')) {
    return 'El navegador bloqueó la ventana emergente de Google. Permití las ventanas emergentes para este sitio e intentá nuevamente.';
  }
  if (context === 'sync' && pathInfo) {
    return `Error al guardar en la nube (${describeTarget(pathInfo)}): ${inner || 'Error desconocido'}`;
  }
  return inner || 'No se pudo completar la sincronización con Firebase.';
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied means Firestore responded online
    return true;
  }
}

void testConnection();

export async function signInWithGoogleTeam(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutTeam(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserWorkspace(user: User): Promise<string> {
  const workspaceId = SHARED_WORKSPACE_ID;
  const wsPath = `workspaces/${workspaceId}`;
  const wsRef = doc(db, 'workspaces', workspaceId);
  try {
    const snap = await getDoc(wsRef);
    if (!snap.exists()) {
      if (!isAdminEmail(user.email)) {
        throw new Error(
          `El espacio compartido de Bonus Ticket aún no fue inicializado. Pedile a un administrador (${DEFAULT_ADMIN_EMAILS.join(' o ')}) que conecte su cuenta de Google primero.`
        );
      }
      await setDoc(wsRef, {
        ownerId: user.uid,
        name: 'Bonus Ticket',
        allowedEmails: [...DEFAULT_ADMIN_EMAILS],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return workspaceId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, wsPath);
  }
}

export async function checkSharedWorkspaceHasData(user: User): Promise<boolean> {
  const workspaceId = await ensureUserWorkspace(user);
  const probeCols: WorkspaceCollectionName[] = [
    'companies',
    'payments',
    'planTasks',
    'marketingEspeciales',
    'marketingReelsSorteos',
    'metaReports',
    'fidelizaciones',
  ];
  try {
    for (const colName of probeCols) {
      const snap = await getDocs(
        query(
          collection(db, 'workspaces', workspaceId, colName),
          where('workspaceId', '==', workspaceId),
          limit(1)
        )
      );
      if (!snap.empty) {
        return true;
      }
    }
    return false;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `workspaces/${workspaceId}`);
  }
}

export async function saveWorkspaceAllowedEmails(
  user: User,
  emails: string[]
): Promise<string[]> {
  const workspaceId = await ensureUserWorkspace(user);
  const wsRef = doc(db, 'workspaces', workspaceId);
  const wsPath = `workspaces/${workspaceId}`;
  const safeEmails = normalizeAllowedEmails(emails);
  try {
    const snap = await getDoc(wsRef);
    const existingData = snap.exists() ? snap.data() : {};
    await setDoc(wsRef, {
      ownerId:
        typeof existingData.ownerId === 'string' && existingData.ownerId
          ? existingData.ownerId
          : user.uid,
      name: clampString(
        typeof existingData.name === 'string' && existingData.name ? existingData.name : 'Bonus Ticket',
        120
      ),
      ...(existingData.config ? { config: existingData.config } : {}),
      ...(existingData.calendarConfig ? { calendarConfig: existingData.calendarConfig } : {}),
      allowedEmails: safeEmails,
      createdAt: existingData.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return safeEmails;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, wsPath);
  }
}

function sanitizeCobranzaCustomCompany(raw: Partial<Company>): Company | null {
  const nombre = clampString(raw.nombre, 160);
  const id = clampString(raw.id, 128).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!id || !nombre) return null;

  const validFrecuencias: FrecuenciaActualizacion[] = [
    'Mensual',
    'Bimestral',
    'Trimestral',
    'Semestral',
    'Manual',
  ];
  const validFormulas: Company['formulaAumento'][] = [
    'porcentaje',
    'ipc',
    'monto_fijo',
    'nuevo_valor',
  ];

  const frecuenciaActualizacion = validFrecuencias.includes(
    raw.frecuenciaActualizacion as FrecuenciaActualizacion
  )
    ? (raw.frecuenciaActualizacion as FrecuenciaActualizacion)
    : 'Trimestral';
  const formulaAumento = validFormulas.includes(raw.formulaAumento as Company['formulaAumento'])
    ? (raw.formulaAumento as Company['formulaAumento'])
    : 'porcentaje';

  return {
    id,
    nombre,
    cuit: clampString(raw.cuit, 30),
    rubro: clampString(raw.rubro, 100),
    estado: 'Activa',
    localidad: clampString(raw.localidad || 'San Miguel de Tucumán', 100),
    direccion: clampString(raw.direccion, 200),
    lat: typeof raw.lat === 'number' && Number.isFinite(raw.lat) ? raw.lat : -26.8241,
    lng: typeof raw.lng === 'number' && Number.isFinite(raw.lng) ? raw.lng : -65.2226,
    empleados: Math.max(0, Math.min(100000, Math.round(Number(raw.empleados) || 0))),
    contactoPrincipal: clampString(raw.contactoPrincipal || raw.contactoCobranza, 120),
    telefonoPrincipal: clampString(raw.telefonoPrincipal || raw.telefonoCobro, 50),
    contactoDifusion: clampString(raw.contactoDifusion, 120),
    telefonoDifusion: clampString(raw.telefonoDifusion, 50),
    mailDifusion: clampString(raw.mailDifusion, 160),
    linkBaseEmpleados: clampString(raw.linkBaseEmpleados, 500),
    fechaBaseEmpleados: clampString(raw.fechaBaseEmpleados, 20),
    linkContrato: clampString(raw.linkContrato, 500),
    linkPropuesta: clampString(raw.linkPropuesta, 500),
    nivelFidelizacion:
      raw.nivelFidelizacion === 'Fidelización Presencial'
        ? 'Fidelización Presencial'
        : 'Difusión masiva WhatsApp/Email',
    contactoCobranza: clampString(raw.contactoCobranza || raw.contactoPrincipal, 120),
    telefonoCobro: clampString(raw.telefonoCobro || raw.telefonoPrincipal, 50),
    mailCobro: clampString(raw.mailCobro, 160),
    diaVencimiento: clampString(raw.diaVencimiento, 20),
    facturacionControlada: Boolean(raw.facturacionControlada),
    precioIndividual: Math.max(0, Number(raw.precioIndividual) || 0),
    proximaFechaFacturar: clampString(raw.proximaFechaFacturar, 20),
    fechaProximoAumento: clampString(raw.fechaProximoAumento, 20),
    frecuenciaActualizacion,
    formulaAumento,
    valorAumento: Math.max(0, Number(raw.valorAumento) || 0),
  };
}

function sanitizeCobranzaOverrides(
  rawMap: Record<string, CobranzaCompanyOverride> | undefined
): Record<string, CobranzaCompanyOverride> {
  if (!rawMap || typeof rawMap !== 'object') return {};
  const validFrecuencias: FrecuenciaActualizacion[] = [
    'Mensual',
    'Bimestral',
    'Trimestral',
    'Semestral',
    'Manual',
  ];
  const validFormulas: Company['formulaAumento'][] = [
    'porcentaje',
    'ipc',
    'monto_fijo',
    'nuevo_valor',
  ];

  const result: Record<string, CobranzaCompanyOverride> = {};
  const entries = Object.entries(rawMap).slice(0, 300);
  for (const [rawId, raw] of entries) {
    const safeId = clampString(rawId, 128).replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeId || !raw || typeof raw !== 'object') continue;
    const cleaned: CobranzaCompanyOverride = {};
    if (typeof raw.cuit === 'string') cleaned.cuit = clampString(raw.cuit, 30);
    if (typeof raw.contactoCobranza === 'string') {
      cleaned.contactoCobranza = clampString(raw.contactoCobranza, 120);
    }
    if (typeof raw.telefonoCobro === 'string') {
      cleaned.telefonoCobro = clampString(raw.telefonoCobro, 50);
    }
    if (typeof raw.mailCobro === 'string') {
      cleaned.mailCobro = clampString(raw.mailCobro, 160);
    }
    if (typeof raw.fechaBaseEmpleados === 'string') {
      cleaned.fechaBaseEmpleados = clampString(raw.fechaBaseEmpleados, 20);
    }
    if (typeof raw.facturacionControlada === 'boolean') {
      cleaned.facturacionControlada = raw.facturacionControlada;
    }
    if (typeof raw.precioIndividual === 'number' && Number.isFinite(raw.precioIndividual)) {
      cleaned.precioIndividual = Math.max(0, raw.precioIndividual);
    }
    if (typeof raw.esPrecioFijo === 'boolean') {
      cleaned.esPrecioFijo = raw.esPrecioFijo;
    }
    if (typeof raw.proximaFechaFacturar === 'string') {
      cleaned.proximaFechaFacturar = clampString(raw.proximaFechaFacturar, 20);
    }
    if (typeof raw.fechaProximoAumento === 'string') {
      cleaned.fechaProximoAumento = clampString(raw.fechaProximoAumento, 20);
    }
    if (
      raw.frecuenciaActualizacion &&
      validFrecuencias.includes(raw.frecuenciaActualizacion)
    ) {
      cleaned.frecuenciaActualizacion = raw.frecuenciaActualizacion;
    }
    if (raw.formulaAumento && validFormulas.includes(raw.formulaAumento)) {
      cleaned.formulaAumento = raw.formulaAumento;
    }
    if (typeof raw.valorAumento === 'number' && Number.isFinite(raw.valorAumento)) {
      cleaned.valorAumento = Math.max(0, raw.valorAumento);
    }
    if (Object.keys(cleaned).length > 0) {
      result[safeId] = cleaned;
    }
  }
  return result;
}

function buildSafeCalendarConfigPayload(
  calendarConfig?: Partial<GoogleCalendarConfig> | null
) {
  const normalized = normalizeCalendarConfig(calendarConfig ?? undefined);
  return {
    timeZone: clampString(normalized.timeZone || 'America/Argentina/Tucuman', 80) || 'America/Argentina/Tucuman',
    connectedAccountEmail: clampString(normalized.connectedAccountEmail, 160),
    updatedAt: clampString(normalized.updatedAt || new Date().toISOString(), 40),
    responsibles: {
      Ramiro: clampString(normalized.responsibles.Ramiro, 160),
      Miguel: clampString(normalized.responsibles.Miguel, 160),
      Nahuel: clampString(normalized.responsibles.Nahuel, 160),
      Marketing: clampString(normalized.responsibles.Marketing, 160),
    },
    calendars: {
      empresas: {
        calendarId: clampString(normalized.calendars.empresas.calendarId, 260),
        summary: clampString(normalized.calendars.empresas.summary || 'Bonus Ticket | Empresas', 160) || 'Bonus Ticket | Empresas',
        timeZone: clampString(normalized.calendars.empresas.timeZone || 'America/Argentina/Tucuman', 80) || 'America/Argentina/Tucuman',
        verifiedAt: clampString(normalized.calendars.empresas.verifiedAt, 40),
      },
      cobranzas: {
        calendarId: clampString(normalized.calendars.cobranzas.calendarId, 260),
        summary: clampString(normalized.calendars.cobranzas.summary || 'Bonus Ticket | Cobranzas', 160) || 'Bonus Ticket | Cobranzas',
        timeZone: clampString(normalized.calendars.cobranzas.timeZone || 'America/Argentina/Tucuman', 80) || 'America/Argentina/Tucuman',
        verifiedAt: clampString(normalized.calendars.cobranzas.verifiedAt, 40),
      },
      marketing: {
        calendarId: clampString(normalized.calendars.marketing.calendarId, 260),
        summary: clampString(normalized.calendars.marketing.summary || 'Bonus Ticket | Marketing', 160) || 'Bonus Ticket | Marketing',
        timeZone: clampString(normalized.calendars.marketing.timeZone || 'America/Argentina/Tucuman', 80) || 'America/Argentina/Tucuman',
        verifiedAt: clampString(normalized.calendars.marketing.verifiedAt, 40),
      },
      compartidas: {
        calendarId: clampString(normalized.calendars.compartidas.calendarId, 260),
        summary: clampString(normalized.calendars.compartidas.summary || 'Bonus Ticket | Compartidas', 160) || 'Bonus Ticket | Compartidas',
        timeZone: clampString(normalized.calendars.compartidas.timeZone || 'America/Argentina/Tucuman', 80) || 'America/Argentina/Tucuman',
        verifiedAt: clampString(normalized.calendars.compartidas.verifiedAt, 40),
      },
    },
  };
}

export async function saveWorkspaceConfig(user: User, config: CompanyConfig): Promise<void> {
  const workspaceId = await ensureUserWorkspace(user);
  const wsRef = doc(db, 'workspaces', workspaceId);
  const wsPath = `workspaces/${workspaceId}`;
  const customCobranzaCompanies = Array.isArray(config.cobranzaCustomCompanies)
    ? config.cobranzaCustomCompanies
        .slice(0, 200)
        .map((c) => sanitizeCobranzaCustomCompany(c))
        .filter((c): c is Company => Boolean(c))
    : [];
  const excludedIds = Array.isArray(config.cobranzaExcludedCompanyIds)
    ? Array.from(
        new Set(
          config.cobranzaExcludedCompanyIds
            .map((id) => clampString(id, 128).replace(/[^a-zA-Z0-9_-]/g, ''))
            .filter(Boolean)
        )
      ).slice(0, 500)
    : [];
  const includedIds = Array.isArray(config.cobranzaIncludedCompanyIds)
    ? Array.from(
        new Set(
          config.cobranzaIncludedCompanyIds
            .map((id) => clampString(id, 128).replace(/[^a-zA-Z0-9_-]/g, ''))
            .filter(Boolean)
        )
      ).slice(0, 500)
    : [];
  const cobranzaOverrides = sanitizeCobranzaOverrides(config.cobranzaCompanyOverrides);

  return runCoalescedWrite(`${wsPath}:config`, async () => {
    try {
      const snap = await getDoc(wsRef);
      const safeName = clampString(config.brandName || 'Bonus Ticket', 120) || 'Bonus Ticket';
      const nextConfigPayload = {
        brandName: clampString(config.brandName || 'Bonus Ticket', 80) || 'Bonus Ticket',
        brandSubtitle: clampString(config.brandSubtitle, 120),
        primaryColor: clampString(config.primaryColor || '#E52421', 20),
        teamPin: clampString(config.teamPin || '2026', 20),
        rubros: (config.rubros || []).slice(0, 40).map((r) => clampString(r, 80)),
        marketingChannels: (config.marketingChannels || []).slice(0, 30).map((c) => clampString(c, 80)),
        weeklyChecklistItems: (config.weeklyChecklistItems || []).slice(0, 30).map((i) => clampString(i, 140)),
        cobranzaCustomCompanies: customCobranzaCompanies,
        cobranzaExcludedCompanyIds: excludedIds,
        cobranzaIncludedCompanyIds: includedIds,
        cobranzaCompanyOverrides: cobranzaOverrides,
      };
      if (snap.exists()) {
        const existingData = snap.data() || {};
        const updatePayload: Record<string, unknown> = {
          name: safeName,
          config: nextConfigPayload,
          updatedAt: serverTimestamp(),
        };
        if (existingData.calendarConfig !== undefined) {
          updatePayload.calendarConfig = buildSafeCalendarConfigPayload(
            existingData.calendarConfig as Partial<GoogleCalendarConfig>
          );
        }
        await updateDoc(wsRef, updatePayload);
      } else {
        await setDoc(wsRef, {
          ownerId: user.uid,
          name: safeName,
          config: nextConfigPayload,
          allowedEmails: [...DEFAULT_ADMIN_EMAILS],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, wsPath);
    }
  });
}

export async function saveWorkspaceCalendarConfig(
  user: User,
  calendarConfig: GoogleCalendarConfig
): Promise<void> {
  const workspaceId = await ensureUserWorkspace(user);
  const wsRef = doc(db, 'workspaces', workspaceId);
  const wsPath = `workspaces/${workspaceId}`;
  const safeCalendarConfig = buildSafeCalendarConfigPayload(calendarConfig);

  try {
    const snap = await getDoc(wsRef);
    const existingData = snap.exists() ? snap.data() : {};
    await setDoc(wsRef, {
      ownerId:
        typeof existingData.ownerId === 'string' && existingData.ownerId
          ? existingData.ownerId
          : user.uid,
      name: clampString(
        typeof existingData.name === 'string' && existingData.name ? existingData.name : 'Bonus Ticket',
        120
      ),
      ...(existingData.config ? { config: existingData.config } : {}),
      calendarConfig: safeCalendarConfig,
      ...(Array.isArray(existingData.allowedEmails)
        ? { allowedEmails: existingData.allowedEmails }
        : {}),
      createdAt: existingData.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, wsPath);
  }
}

function clampString(val: string | undefined, max: number): string {
  return String(val ?? '').slice(0, max);
}

function toCompanyDoc(company: Company, ownerId: string, workspaceId: string) {
  const allowedStatuses: readonly CompanyStatus[] = [
    'Activa',
    'Prospecto',
    'Prospecto rechazada',
    'Dado de baja',
    'Otros',
  ];
  const safeEstado: CompanyStatus = allowedStatuses.includes(company.estado)
    ? company.estado
    : 'Prospecto';
  const allowedFreqs: readonly FrecuenciaActualizacion[] = [
    'Mensual',
    'Bimestral',
    'Trimestral',
    'Semestral',
    'Manual',
  ];
  const safeFreq: FrecuenciaActualizacion =
    company.frecuenciaActualizacion && allowedFreqs.includes(company.frecuenciaActualizacion)
      ? company.frecuenciaActualizacion
      : 'Trimestral';
  return {
    ownerId,
    workspaceId,
    nombre: clampString(company.nombre || 'Sin nombre', 160),
    cuit: clampString(company.cuit, 30),
    rubro: clampString(company.rubro, 100),
    estado: safeEstado,
    localidad: clampString(company.localidad || 'San Miguel de Tucumán', 100),
    direccion: clampString(company.direccion, 200),
    lat: Number.isFinite(company.lat) ? company.lat : -26.8241,
    lng: Number.isFinite(company.lng) ? company.lng : -65.2226,
    empleados: Math.max(0, Math.min(100000, Math.round(Number(company.empleados) || 0))),
    contactoPrincipal: clampString(company.contactoPrincipal, 120),
    telefonoPrincipal: clampString(company.telefonoPrincipal, 50),
    contactoDifusion: clampString(company.contactoDifusion, 120),
    telefonoDifusion: clampString(company.telefonoDifusion, 50),
    mailDifusion: clampString(company.mailDifusion, 160),
    linkBaseEmpleados: clampString(company.linkBaseEmpleados, 500),
    fechaBaseEmpleados: clampString(company.fechaBaseEmpleados, 20),
    linkContrato: clampString(company.linkContrato, 500),
    linkPropuesta: clampString(company.linkPropuesta, 500),
    nivelFidelizacion:
      company.nivelFidelizacion === 'Fidelización Presencial'
        ? 'Fidelización Presencial'
        : 'Difusión masiva WhatsApp/Email',
    contactoCobranza: clampString(company.contactoCobranza, 120),
    telefonoCobro: clampString(company.telefonoCobro, 50),
    mailCobro: clampString(company.mailCobro, 160),
    diaVencimiento: clampString(company.diaVencimiento, 20),
    facturacionControlada: Boolean(company.facturacionControlada),
    precioIndividual: Math.max(0, Number(company.precioIndividual) || 0),
    proximaFechaFacturar: clampString(company.proximaFechaFacturar, 20),
    fechaProximoAumento: clampString(company.fechaProximoAumento, 20),
    frecuenciaActualizacion: safeFreq,
    formulaAumento:
      company.formulaAumento === 'ipc' ||
      company.formulaAumento === 'monto_fijo' ||
      company.formulaAumento === 'nuevo_valor'
        ? company.formulaAumento
        : 'porcentaje',
    valorAumento: Math.max(0, Number(company.valorAumento) || 0),
    fechaBaja: clampString(company.fechaBaja, 20),
    motivoBaja: clampString(company.motivoBaja, 600),
  };
}

function toTaskDoc(task: WeeklyTask, ownerId: string, workspaceId: string) {
  return {
    ownerId,
    workspaceId,
    titulo: clampString(task.titulo || 'Tarea', 200),
    responsable: task.responsable,
    empresaId: clampString(task.empresaId, 128),
    empresaNombre: clampString(task.empresaNombre, 160),
    fecha: clampString(task.fecha || new Date().toISOString().slice(0, 10), 20),
    estado: task.estado,
    notas: clampString(task.notas, 600),
  };
}

function toPlanTaskDoc(task: PlanTask, ownerId: string, workspaceId: string) {
  const allowed = ['Marketing', 'Cobranzas', 'Comercios', 'Empresas', 'General'] as const;
  const rawSectors = Array.isArray(task.sectores)
    ? task.sectores
    : task.sector
      ? [task.sector]
      : [];
  const safeSectors = Array.from(
    new Set(rawSectors.filter((s) => (allowed as readonly string[]).includes(s)))
  ).slice(0, 5);

  return {
    ownerId,
    workspaceId,
    titulo: clampString(task.titulo || 'Tarea semanal', 200),
    sector: safeSectors[0] ?? '',
    sectores: safeSectors,
    fechaObjetivo: clampString(task.fechaObjetivo || new Date().toISOString().slice(0, 10), 20),
    semana: clampString(task.semana || 'Semana actual', 60),
    prioridad:
      task.prioridad === 'Alta'
        ? 'Alta'
        : task.prioridad === 'Baja'
          ? 'Baja'
          : 'Media',
    estado: task.estado,
    empresaId: clampString(task.empresaId, 128),
    empresaNombre: clampString(task.empresaNombre, 160),
    linkDrive: clampString(task.linkDrive, 500),
  };
}

function toPaymentDoc(payment: PaymentRecord, ownerId: string, workspaceId: string) {
  const allowedStatus = ['Al día', 'Parcial', 'Pendiente', 'Vencida'] as const;
  const safeEstado = (allowedStatus as readonly string[]).includes(payment.estado)
    ? payment.estado
    : 'Pendiente';
  return {
    ownerId,
    workspaceId,
    empresaId: clampString(payment.empresaId, 128),
    periodo: /^\d{4}-\d{2}$/.test(payment.periodo) ? payment.periodo : '2026-11',
    montoFacturado: Math.max(0, Number(payment.montoFacturado) || 0),
    montoCobrado: Math.max(0, Number(payment.montoCobrado) || 0),
    retenciones: Math.max(0, Number(payment.retenciones) || 0),
    estado: safeEstado,
    fechaPago: clampString(payment.fechaPago, 20),
    fechaVencimiento: clampString(payment.fechaVencimiento, 20),
    numeroFactura: clampString(payment.numeroFactura, 60),
    medioPago: clampString(payment.medioPago, 60),
    observaciones: clampString(payment.observaciones, 500),
    marcadoFacturar: Boolean(payment.marcadoFacturar),
    facturada: Boolean(payment.facturada),
    fechaFacturacion: clampString(payment.fechaFacturacion, 20),
    loteId: clampString(payment.loteId, 40),
  };
}

function toMetaReportDoc(report: MetaReport, ownerId: string, workspaceId: string) {
  return {
    ownerId,
    workspaceId,
    periodo: clampString(report.periodo || 'Período', 100),
    fechaCarga: clampString(report.fechaCarga || new Date().toISOString().slice(0, 10), 20),
    origen: report.origen,
    alcance: Math.max(0, Number(report.alcance) || 0),
    visualizaciones: Math.max(0, Number(report.visualizaciones) || 0),
    visitasPerfil: Math.max(0, Number(report.visitasPerfil) || 0),
    interacciones: Math.max(0, Number(report.interacciones) || 0),
    clicsEnlace: Math.max(0, Number(report.clicsEnlace) || 0),
    nuevosSeguidores: Math.max(0, Number(report.nuevosSeguidores) || 0),
    analisisEjecutivo: clampString(report.analisisEjecutivo, 8000),
  };
}

function toMarketingLogDoc(log: MarketingLog, ownerId: string, workspaceId: string) {
  const safeChecks: Record<string, boolean> = {};
  if (log.checks && typeof log.checks === 'object') {
    Object.entries(log.checks)
      .slice(0, 30)
      .forEach(([k, v]) => {
        safeChecks[clampString(k, 140)] = Boolean(v);
      });
  }
  return {
    ownerId,
    workspaceId,
    semana: clampString(log.semana || 'Semana actual', 60),
    grillaDiaria: Boolean(log.grillaDiaria),
    colaboraciones: Boolean(log.colaboraciones),
    magoyaVideos: Boolean(log.magoyaVideos),
    promoDuplica: Boolean(log.promoDuplica),
    checks: safeChecks,
    tipoEntrega: log.tipoEntrega,
    empresaId: clampString(log.empresaId, 128),
    empresaNombre: clampString(log.empresaNombre, 160),
    fecha: clampString(log.fecha || new Date().toISOString().slice(0, 10), 20),
    notas: clampString(log.notas, 600),
  };
}

function toMarketingEspecialDoc(
  item: MarketingEspecial,
  ownerId: string,
  workspaceId: string
) {
  const today = new Date().toISOString().slice(0, 10);
  const safeInicio = /^\d{4}-\d{2}-\d{2}$/.test(item.fechaInicio) ? item.fechaInicio : today;
  const safeFinRaw = /^\d{4}-\d{2}-\d{2}$/.test(item.fechaFin) ? item.fechaFin : safeInicio;
  const safeFin = safeFinRaw < safeInicio ? safeInicio : safeFinRaw;
  const safeRubros = Array.from(
    new Set((Array.isArray(item.rubros) ? item.rubros : []).map((r) => clampString(r, 80)).filter(Boolean))
  ).slice(0, 20);

  return {
    ownerId,
    workspaceId,
    nombre: clampString(item.nombre || 'Campaña Marketing', 160),
    tipo: clampString(item.tipo || 'Promoción Comercial', 60),
    estado: clampString(item.estado || 'Planificada', 30),
    fechaInicio: safeInicio,
    fechaFin: safeFin,
    rubros: safeRubros,
    video3DiasAntes: Boolean(item.video3DiasAntes),
    placa1DiaAntes: Boolean(item.placa1DiaAntes),
    historiasDelDia: Boolean(item.historiasDelDia),
    observaciones: clampString(item.observaciones, 600),
  };
}

function toMarketingReelSorteoDoc(
  item: MarketingReelSorteo,
  ownerId: string,
  workspaceId: string
) {
  const today = new Date().toISOString().slice(0, 10);
  const safeFecha = /^\d{4}-\d{2}-\d{2}$/.test(item.fecha) ? item.fecha : today;
  const rawEnlace = clampString(item.enlace?.trim(), 500);
  const safeEnlace = /^https?:\/\/.+/.test(rawEnlace) ? rawEnlace : '';

  const resolvedStatus = resolveMarketingDeliverableStatus(item);

  return {
    ownerId,
    workspaceId,
    fecha: safeFecha,
    categoria: clampString(item.categoria || 'Reel Comunidad / Institución', 100),
    objetivo: clampString(resolvedStatus, 40),
    canal: clampString(item.canal || 'Instagram', 80),
    titulo: clampString(item.titulo || 'Pieza Marketing', 200),
    empresaId: clampString(item.empresaId, 128),
    empresaNombre: clampString(item.empresaNombre, 160),
    enlace: safeEnlace,
  };
}

function toFidelizacionDoc(item: FidelizacionRecord, ownerId: string, workspaceId: string) {
  const allowedTipos = [
    'Visita',
    'Llamada',
    'Reunión presencial',
    'Reunión virtual',
    'Evento',
    'Otros',
  ] as const;
  const safeTipo = (allowedTipos as readonly string[]).includes(item.tipo) ? item.tipo : 'Otros';
  return {
    ownerId,
    workspaceId,
    empresaId: clampString(item.empresaId, 128),
    empresaNombre: clampString(item.empresaNombre || 'Empresa', 160),
    fecha: clampString(item.fecha || new Date().toISOString().slice(0, 10), 20),
    tipo: safeTipo,
    notas: clampString(item.notas, 600),
    planTaskId: clampString(item.planTaskId, 128),
  };
}

function toCompanyActivityDoc(
  item: CompanyActivityRecord,
  ownerId: string,
  workspaceId: string
) {
  const allowedTipos = [
    'Creación',
    'Paso a Activa',
    'Baja',
    'Cambio de estado',
    'Eliminación',
  ] as const;
  const safeTipo = (allowedTipos as readonly string[]).includes(item.tipo)
    ? item.tipo
    : 'Cambio de estado';
  return {
    ownerId,
    workspaceId,
    empresaId: clampString(item.empresaId, 128),
    empresaNombre: clampString(item.empresaNombre || 'Empresa', 160),
    tipo: safeTipo,
    fecha: clampString(item.fecha || new Date().toISOString().slice(0, 10), 20),
    detalle: clampString(item.detalle, 600),
    estadoAnterior: clampString(item.estadoAnterior, 60),
    estadoNuevo: clampString(item.estadoNuevo, 60),
  };
}

function toCobranzaEventDoc(item: CobranzaEvent, ownerId: string, workspaceId: string) {
  const allowedTipos = ['Pago', 'Cambio de tarifa', 'Lote facturado', 'Compromiso'] as const;
  const safeTipo = (allowedTipos as readonly string[]).includes(item.tipo) ? item.tipo : 'Pago';
  return {
    ownerId,
    workspaceId,
    empresaId: clampString(item.empresaId, 128),
    empresaNombre: clampString(item.empresaNombre || 'Empresa', 160),
    periodo: clampString(item.periodo, 20),
    fecha: clampString(item.fecha || new Date().toISOString().slice(0, 10), 20),
    tipo: safeTipo,
    monto: Math.max(0, Number(item.monto) || 0),
    retenciones: Math.max(0, Number(item.retenciones) || 0),
    detalle: clampString(item.detalle, 600),
    loteId: clampString(item.loteId, 40),
  };
}

function toCobranzaResetDoc(item: CobranzaResetRecord, ownerId: string, workspaceId: string) {
  const safeItems = (Array.isArray(item.items) ? item.items : []).slice(0, 500).map((row) => ({
    paymentId: clampString(row.paymentId, 128),
    empresaId: clampString(row.empresaId, 128),
    empresaNombre: clampString(row.empresaNombre || 'Empresa', 160),
    cuit: clampString(row.cuit, 30),
    empleados: Math.max(0, Math.round(Number(row.empleados) || 0)),
    precioIndividual: Math.max(0, Number(row.precioIndividual) || 0),
    montoFacturado: Math.max(0, Number(row.montoFacturado) || 0),
    montoCobrado: Math.max(0, Number(row.montoCobrado) || 0),
    retenciones: Math.max(0, Number(row.retenciones) || 0),
    saldoPendiente: Math.max(0, Number(row.saldoPendiente) || 0),
    estado: row.estado || 'Pendiente',
    fechaPago: clampString(row.fechaPago, 20),
    fechaVencimiento: clampString(row.fechaVencimiento, 20),
    numeroFactura: clampString(row.numeroFactura, 60),
    medioPago: clampString(row.medioPago, 60),
    observaciones: clampString(row.observaciones, 500),
    marcadoFacturar: Boolean(row.marcadoFacturar),
    facturada: Boolean(row.facturada),
    fechaFacturacion: clampString(row.fechaFacturacion, 20),
    loteId: clampString(row.loteId, 40),
  }));

  return {
    ownerId,
    workspaceId,
    periodo: /^\d{4}-\d{2}$/.test(item.periodo) ? item.periodo : '2026-11',
    fecha: clampString(item.fecha || new Date().toISOString().slice(0, 10), 20),
    hora: clampString(item.hora, 10),
    motivo: clampString(item.motivo, 400),
    totalClientes: Math.max(0, Math.min(10000, Math.round(Number(item.totalClientes) || 0))),
    totalFacturado: Math.max(0, Number(item.totalFacturado) || 0),
    totalCobrado: Math.max(0, Number(item.totalCobrado) || 0),
    totalRetenciones: Math.max(0, Number(item.totalRetenciones) || 0),
    totalSaldoPendiente: Math.max(0, Number(item.totalSaldoPendiente) || 0),
    pagadas: Math.max(0, Math.min(10000, Math.round(Number(item.pagadas) || 0))),
    parciales: Math.max(0, Math.min(10000, Math.round(Number(item.parciales) || 0))),
    vencidas: Math.max(0, Math.min(10000, Math.round(Number(item.vencidas) || 0))),
    items: safeItems,
  };
}

function toCalendarLinkDoc(item: TaskCalendarLink, ownerId: string, workspaceId: string) {
  const safe = normalizeTaskCalendarLink(item);
  const rawLink = clampString(safe?.htmlLink, 500);
  const safeLink = /^https?:\/\/.+/.test(rawLink) ? rawLink : '';
  return {
    ownerId,
    workspaceId,
    planTaskId: clampString(safe?.planTaskId || item.planTaskId || item.id, 128),
    googleEventId: clampString(safe?.googleEventId, 260),
    calendarId: clampString(safe?.calendarId || 'primary', 260),
    calendarKey: safe?.calendarKey || 'compartidas',
    calendarSummary: clampString(safe?.calendarSummary, 160),
    eventTitle: clampString(safe?.eventTitle || 'Actividad Bonus Ticket', 200),
    eventDescription: clampString(safe?.eventDescription, 2000),
    startIso: clampString(safe?.startIso || new Date().toISOString().slice(0, 10), 40),
    endIso: clampString(safe?.endIso || new Date().toISOString().slice(0, 10), 40),
    allDay: Boolean(safe?.allDay),
    timeZone: clampString(safe?.timeZone || 'America/Argentina/Tucuman', 80),
    htmlLink: safeLink,
    attendees: (safe?.attendees || []).slice(0, 10).map((e) => clampString(e, 160)),
    reminderMinutes: safe?.reminderMinutes ?? 30,
    syncStatus: safe?.syncStatus === 'error' ? 'error' : 'synced',
    lastError: clampString(safe?.lastError, 500),
    lastSyncedAt: clampString(safe?.lastSyncedAt || new Date().toISOString(), 40),
  };
}

function toRecurringAlertDoc(item: RecurringAlert, ownerId: string, workspaceId: string) {
  const safe = normalizeRecurringAlert(item);
  return {
    ownerId,
    workspaceId,
    titulo: clampString(safe?.titulo || item.titulo || 'Alerta mensual', 160),
    descripcion: clampString(safe?.descripcion, 600),
    diaDelMes: safe?.diaDelMes ?? 1,
    diasAnticipacion: safe?.diasAnticipacion ?? 0,
    prioridad: safe?.prioridad || 'Media',
    creadoPor: safe?.creadoPor || 'Ramiro',
    areasDestino: safe?.areasDestino || ['Ramiro'],
    activa: safe ? safe.activa : true,
    lastCompletedPeriod: safe?.lastCompletedPeriod || '',
    lastCompletedBy: safe?.lastCompletedBy || '',
    lastCompletedAt: clampString(safe?.lastCompletedAt, 40),
  };
}

export async function pushStateToFirestore(
  user: User,
  state: BonusTicketState,
  options?: { exactMirror?: boolean }
): Promise<void> {
  const workspaceId = await ensureUserWorkspace(user);
  const ownerId = user.uid;
  const exactMirror = Boolean(options?.exactMirror);

  const collectionEntries: Array<{
    colName: WorkspaceCollectionName;
    docs: Array<{ id: string; payload: Record<string, unknown> }>;
  }> = [
    {
      colName: 'companies',
      docs: (state.companies || []).map((company) => ({
        id: company.id.replace(/[^a-zA-Z0-9_-]/g, '') || `emp_${Date.now()}`,
        payload: toCompanyDoc(company, ownerId, workspaceId),
      })),
    },
    {
      colName: 'tasks',
      docs: (state.tasks || []).map((task) => ({
        id: task.id.replace(/[^a-zA-Z0-9_-]/g, '') || `task_${Date.now()}`,
        payload: toTaskDoc(task, ownerId, workspaceId),
      })),
    },
    {
      colName: 'planTasks',
      docs: (state.planTasks || []).map((planTask) => ({
        id: planTask.id.replace(/[^a-zA-Z0-9_-]/g, '') || `plan_${Date.now()}`,
        payload: toPlanTaskDoc(planTask, ownerId, workspaceId),
      })),
    },
    {
      colName: 'payments',
      docs: (state.payments || []).map((payment) => ({
        id: payment.id.replace(/[^a-zA-Z0-9_-]/g, '') || `pay_${Date.now()}`,
        payload: toPaymentDoc(payment, ownerId, workspaceId),
      })),
    },
    {
      colName: 'metaReports',
      docs: (state.metaReports || []).map((report) => ({
        id: report.id.replace(/[^a-zA-Z0-9_-]/g, '') || `meta_${Date.now()}`,
        payload: toMetaReportDoc(report, ownerId, workspaceId),
      })),
    },
    {
      colName: 'marketingLogs',
      docs: (state.marketingLogs || []).map((log) => ({
        id: log.id.replace(/[^a-zA-Z0-9_-]/g, '') || `mlog_${Date.now()}`,
        payload: toMarketingLogDoc(log, ownerId, workspaceId),
      })),
    },
    {
      colName: 'marketingEspeciales',
      docs: (state.marketingEspeciales || []).map((esp) => ({
        id: esp.id.replace(/[^a-zA-Z0-9_-]/g, '') || `mesp_${Date.now()}`,
        payload: toMarketingEspecialDoc(esp, ownerId, workspaceId),
      })),
    },
    {
      colName: 'marketingReelsSorteos',
      docs: (state.marketingReelsSorteos || []).map((reel) => ({
        id: reel.id.replace(/[^a-zA-Z0-9_-]/g, '') || `mreel_${Date.now()}`,
        payload: toMarketingReelSorteoDoc(reel, ownerId, workspaceId),
      })),
    },
    {
      colName: 'fidelizaciones',
      docs: (state.fidelizaciones || []).map((fid) => ({
        id: fid.id.replace(/[^a-zA-Z0-9_-]/g, '') || `fid_${Date.now()}`,
        payload: toFidelizacionDoc(fid, ownerId, workspaceId),
      })),
    },
    {
      colName: 'companyActivities',
      docs: (state.companyActivities || []).map((act) => ({
        id: act.id.replace(/[^a-zA-Z0-9_-]/g, '') || `act_${Date.now()}`,
        payload: toCompanyActivityDoc(act, ownerId, workspaceId),
      })),
    },
    {
      colName: 'cobranzaEvents',
      docs: (state.cobranzaEvents || []).map((ev) => ({
        id: ev.id.replace(/[^a-zA-Z0-9_-]/g, '') || `cev_${Date.now()}`,
        payload: toCobranzaEventDoc(ev, ownerId, workspaceId),
      })),
    },
    {
      colName: 'cobranzaResets',
      docs: (state.cobranzaResets || []).map((rst) => ({
        id: rst.id.replace(/[^a-zA-Z0-9_-]/g, '') || `rst_${Date.now()}`,
        payload: toCobranzaResetDoc(rst, ownerId, workspaceId),
      })),
    },
    {
      colName: 'calendarLinks',
      docs: (state.calendarLinks || []).map((link) => ({
        id: (link.planTaskId || link.id).replace(/[^a-zA-Z0-9_-]/g, '') || `cal_${Date.now()}`,
        payload: toCalendarLinkDoc(link, ownerId, workspaceId),
      })),
    },
    {
      colName: 'recurringAlerts',
      docs: (state.recurringAlerts || []).map((alert) => ({
        id: alert.id.replace(/[^a-zA-Z0-9_-]/g, '') || `alr_${Date.now()}`,
        payload: toRecurringAlertDoc(alert, ownerId, workspaceId),
      })),
    },
  ];

  const BATCH_LIMIT = 400;
  let currentBatch = writeBatch(db);
  let opCount = 0;

  const commitIfNeeded = async (force = false) => {
    if (opCount === 0) return;
    if (force || opCount >= BATCH_LIMIT) {
      await currentBatch.commit();
      currentBatch = writeBatch(db);
      opCount = 0;
    }
  };

  try {
    // Save root workspace configurations first
    if (state.config) {
      await saveWorkspaceConfig(user, state.config);
    }
    if (state.calendarConfig) {
      await saveWorkspaceCalendarConfig(user, state.calendarConfig);
    }

    // Fetch existing docs per collection to preserve createdAt & ownerId & safely handle terminal states / pruning
    const existingByCol = new Map<
      WorkspaceCollectionName,
      Map<string, { createdAt: unknown; ownerId?: string; estado?: string }>
    >();

    for (const entry of collectionEntries) {
      const snap = await getDocs(
        query(
          collection(db, 'workspaces', workspaceId, entry.colName),
          where('workspaceId', '==', workspaceId),
          limit(1000)
        )
      );
      const map = new Map<string, { createdAt: unknown; ownerId?: string; estado?: string }>();
      snap.forEach((d) => {
        const data = d.data();
        map.set(d.id, {
          createdAt: data.createdAt,
          ownerId: typeof data.ownerId === 'string' && data.ownerId ? data.ownerId : undefined,
          estado: typeof data.estado === 'string' ? data.estado : undefined,
        });
      });
      existingByCol.set(entry.colName, map);
    }

    // Pre-delete existing docs in tasks/planTasks that are in terminal state so recreate passes rules cleanly
    for (const entry of collectionEntries) {
      if (entry.colName !== 'tasks' && entry.colName !== 'planTasks') continue;
      const existingMap = existingByCol.get(entry.colName);
      if (!existingMap) continue;
      for (const item of entry.docs) {
        const prev = existingMap.get(item.id);
        if (prev && (prev.estado === 'Listo' || prev.estado === 'Completado')) {
          currentBatch.delete(doc(db, 'workspaces', workspaceId, entry.colName, item.id));
          opCount += 1;
          existingMap.delete(item.id);
          await commitIfNeeded();
        }
      }
    }
    await commitIfNeeded(true);

    // Upsert all documents from state in safe <=400 batches
    for (const entry of collectionEntries) {
      const existingMap = existingByCol.get(entry.colName);
      for (const item of entry.docs) {
        const ref = doc(db, 'workspaces', workspaceId, entry.colName, item.id);
        const prev = existingMap?.get(item.id);
        currentBatch.set(ref, {
          ...item.payload,
          ownerId: prev?.ownerId ?? ownerId,
          createdAt: prev?.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        opCount += 1;
        await commitIfNeeded();
      }
    }
    await commitIfNeeded(true);

    // When performing full disaster-recovery restore, remove stale docs not present in backup
    if (exactMirror) {
      for (const entry of collectionEntries) {
        const existingMap = existingByCol.get(entry.colName);
        if (!existingMap) continue;
        const targetIds = new Set(entry.docs.map((d) => d.id));
        for (const existingId of existingMap.keys()) {
          if (!targetIds.has(existingId)) {
            currentBatch.delete(doc(db, 'workspaces', workspaceId, entry.colName, existingId));
            opCount += 1;
            await commitIfNeeded();
          }
        }
      }
      await commitIfNeeded(true);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}`);
  }
}

export async function clearWorkspaceCollectionsInFirestore(user: User): Promise<void> {
  const workspaceId = await ensureUserWorkspace(user);
  const collectionsToClear: WorkspaceCollectionName[] = [
    'companies',
    'tasks',
    'planTasks',
    'payments',
    'metaReports',
    'marketingLogs',
    'marketingEspeciales',
    'marketingReelsSorteos',
    'fidelizaciones',
    'companyActivities',
    'cobranzaEvents',
    'cobranzaResets',
    'calendarLinks',
    'recurringAlerts',
  ];

  const BATCH_LIMIT = 400;
  let currentBatch = writeBatch(db);
  let opCount = 0;

  const commitIfNeeded = async (force = false) => {
    if (opCount === 0) return;
    if (force || opCount >= BATCH_LIMIT) {
      await currentBatch.commit();
      currentBatch = writeBatch(db);
      opCount = 0;
    }
  };

  try {
    for (const colName of collectionsToClear) {
      const snap = await getDocs(
        query(
          collection(db, 'workspaces', workspaceId, colName),
          where('workspaceId', '==', workspaceId),
          limit(1000)
        )
      );
      for (const docSnap of snap.docs) {
        currentBatch.delete(doc(db, 'workspaces', workspaceId, colName, docSnap.id));
        opCount += 1;
        await commitIfNeeded();
      }
    }
    await commitIfNeeded(true);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `workspaces/${workspaceId}`);
  }
}

export async function syncUniversalImportToFirestore(
  user: User,
  payload: UniversalImportCommitPayload
): Promise<void> {
  const workspaceId = await ensureUserWorkspace(user);
  const ownerId = user.uid;

  const entries: Array<{
    colName: WorkspaceCollectionName;
    created: Array<{ id: string; data: Record<string, unknown> }>;
    updated: Array<{ id: string; data: Record<string, unknown> }>;
  }> = [
    {
      colName: 'companies',
      created: payload.companies.created.map((c) => ({
        id: c.id.replace(/[^a-zA-Z0-9_-]/g, '') || `emp_${Date.now()}`,
        data: toCompanyDoc(c, ownerId, workspaceId),
      })),
      updated: payload.companies.updated.map((c) => ({
        id: c.id.replace(/[^a-zA-Z0-9_-]/g, ''),
        data: toCompanyDoc(c, ownerId, workspaceId),
      })),
    },
    {
      colName: 'payments',
      created: payload.payments.created.map((p) => ({
        id: p.id.replace(/[^a-zA-Z0-9_-]/g, '') || `pay_${Date.now()}`,
        data: toPaymentDoc(p, ownerId, workspaceId),
      })),
      updated: payload.payments.updated.map((p) => ({
        id: p.id.replace(/[^a-zA-Z0-9_-]/g, ''),
        data: toPaymentDoc(p, ownerId, workspaceId),
      })),
    },
    {
      colName: 'companyActivities',
      created: payload.companyActivities.created.map((a) => ({
        id: a.id.replace(/[^a-zA-Z0-9_-]/g, '') || `act_${Date.now()}`,
        data: toCompanyActivityDoc(a, ownerId, workspaceId),
      })),
      updated: payload.companyActivities.updated.map((a) => ({
        id: a.id.replace(/[^a-zA-Z0-9_-]/g, ''),
        data: toCompanyActivityDoc(a, ownerId, workspaceId),
      })),
    },
    {
      colName: 'fidelizaciones',
      created: payload.fidelizaciones.created.map((f) => ({
        id: f.id.replace(/[^a-zA-Z0-9_-]/g, '') || `fid_${Date.now()}`,
        data: toFidelizacionDoc(f, ownerId, workspaceId),
      })),
      updated: payload.fidelizaciones.updated.map((f) => ({
        id: f.id.replace(/[^a-zA-Z0-9_-]/g, ''),
        data: toFidelizacionDoc(f, ownerId, workspaceId),
      })),
    },
    {
      colName: 'planTasks',
      created: payload.planTasks.created.map((t) => ({
        id: t.id.replace(/[^a-zA-Z0-9_-]/g, '') || `plan_${Date.now()}`,
        data: toPlanTaskDoc(t, ownerId, workspaceId),
      })),
      updated: payload.planTasks.updated.map((t) => ({
        id: t.id.replace(/[^a-zA-Z0-9_-]/g, ''),
        data: toPlanTaskDoc(t, ownerId, workspaceId),
      })),
    },
    {
      colName: 'cobranzaEvents',
      created: payload.cobranzaEvents.created.map((ev) => ({
        id: ev.id.replace(/[^a-zA-Z0-9_-]/g, '') || `cev_${Date.now()}`,
        data: toCobranzaEventDoc(ev, ownerId, workspaceId),
      })),
      updated: payload.cobranzaEvents.updated.map((ev) => ({
        id: ev.id.replace(/[^a-zA-Z0-9_-]/g, ''),
        data: toCobranzaEventDoc(ev, ownerId, workspaceId),
      })),
    },
  ];

  const BATCH_LIMIT = 400;
  let currentBatch = writeBatch(db);
  let opCount = 0;

  const commitIfNeeded = async (force = false) => {
    if (opCount === 0) return;
    if (force || opCount >= BATCH_LIMIT) {
      await currentBatch.commit();
      currentBatch = writeBatch(db);
      opCount = 0;
    }
  };

  try {
    // Only fetch existing metadata for collections that actually have updates
    const existingByCol = new Map<
      WorkspaceCollectionName,
      Map<string, { createdAt: unknown; ownerId?: string; estado?: string }>
    >();

    for (const entry of entries) {
      if (entry.updated.length === 0) continue;
      const snap = await getDocs(
        query(
          collection(db, 'workspaces', workspaceId, entry.colName),
          where('workspaceId', '==', workspaceId),
          limit(1000)
        )
      );
      const map = new Map<string, { createdAt: unknown; ownerId?: string; estado?: string }>();
      snap.forEach((d) => {
        const data = d.data();
        map.set(d.id, {
          createdAt: data.createdAt,
          ownerId: typeof data.ownerId === 'string' && data.ownerId ? data.ownerId : undefined,
          estado: typeof data.estado === 'string' ? data.estado : undefined,
        });
      });
      existingByCol.set(entry.colName, map);
    }

    // Handle terminal-state planTasks updates safely before writing
    const planEntry = entries.find((e) => e.colName === 'planTasks');
    const existingPlans = existingByCol.get('planTasks');
    if (planEntry && existingPlans) {
      for (const item of planEntry.updated) {
        const prev = existingPlans.get(item.id);
        if (prev && prev.estado === 'Completado') {
          currentBatch.delete(doc(db, 'workspaces', workspaceId, 'planTasks', item.id));
          opCount += 1;
          existingPlans.delete(item.id);
          await commitIfNeeded();
        }
      }
      await commitIfNeeded(true);
    }

    // Write all created and updated entities in safe <=400 batches
    for (const entry of entries) {
      for (const item of entry.created) {
        const ref = doc(db, 'workspaces', workspaceId, entry.colName, item.id);
        currentBatch.set(ref, {
          ...item.data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        opCount += 1;
        await commitIfNeeded();
      }

      const existingMap = existingByCol.get(entry.colName);
      for (const item of entry.updated) {
        if (!item.id) continue;
        const ref = doc(db, 'workspaces', workspaceId, entry.colName, item.id);
        const prev = existingMap?.get(item.id);
        currentBatch.set(ref, {
          ...item.data,
          ownerId: prev?.ownerId ?? ownerId,
          createdAt: prev?.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        opCount += 1;
        await commitIfNeeded();
      }
    }

    await commitIfNeeded(true);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}`);
  }
}

export type WorkspaceCollectionName =
  | 'companies'
  | 'tasks'
  | 'planTasks'
  | 'payments'
  | 'metaReports'
  | 'marketingLogs'
  | 'marketingEspeciales'
  | 'marketingReelsSorteos'
  | 'fidelizaciones'
  | 'companyActivities'
  | 'cobranzaEvents'
  | 'cobranzaResets'
  | 'calendarLinks'
  | 'recurringAlerts';

export type WorkspaceEntity =
  | Company
  | WeeklyTask
  | PlanTask
  | PaymentRecord
  | MetaReport
  | MarketingLog
  | MarketingEspecial
  | MarketingReelSorteo
  | FidelizacionRecord
  | CompanyActivityRecord
  | CobranzaEvent
  | CobranzaResetRecord
  | TaskCalendarLink
  | RecurringAlert;

export async function updateCompanyEmployeesInFirestore(
  user: User,
  company: Company
): Promise<void> {
  const workspaceId = SHARED_WORKSPACE_ID;
  const safeId = company.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const docPath = `workspaces/${workspaceId}/companies/${safeId}`;
  const ref = doc(db, 'workspaces', workspaceId, 'companies', safeId);
  const safeEmpleados = Math.max(0, Math.min(100000, Math.round(Number(company.empleados) || 0)));

  return runCoalescedWrite(docPath, async () => {
    try {
      const existingSnap = await getDoc(ref);
      if (!existingSnap.exists()) {
        await setDoc(ref, {
          ...toCompanyDoc(company, user.uid, workspaceId),
          empleados: safeEmpleados,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }

      const existingData = existingSnap.data() || {};
      const fallbackDoc = toCompanyDoc(company, user.uid, workspaceId);
      const patch: Record<string, unknown> = {
        empleados: safeEmpleados,
        updatedAt: serverTimestamp(),
      };

      // Ensure all required fields by Firestore rules are present on update patch
      patch.nombre = typeof existingData.nombre === 'string' && existingData.nombre ? existingData.nombre : fallbackDoc.nombre;
      patch.estado = ['Activa', 'Prospecto', 'Prospecto rechazada', 'Dado de baja', 'Otros'].includes(String(existingData.estado || '')) ? existingData.estado : fallbackDoc.estado;
      patch.localidad = typeof existingData.localidad === 'string' && existingData.localidad ? existingData.localidad : fallbackDoc.localidad;
      patch.nivelFidelizacion = ['Fidelización Presencial', 'Difusión masiva WhatsApp/Email'].includes(String(existingData.nivelFidelizacion || '')) ? existingData.nivelFidelizacion : fallbackDoc.nivelFidelizacion;
      patch.precioIndividual = typeof existingData.precioIndividual === 'number' && Number.isFinite(existingData.precioIndividual) && existingData.precioIndividual >= 0 ? existingData.precioIndividual : fallbackDoc.precioIndividual;
      patch.formulaAumento = ['porcentaje', 'ipc', 'monto_fijo', 'nuevo_valor'].includes(String(existingData.formulaAumento || '')) ? existingData.formulaAumento : fallbackDoc.formulaAumento;
      patch.valorAumento = typeof existingData.valorAumento === 'number' && Number.isFinite(existingData.valorAumento) && existingData.valorAumento >= 0 ? existingData.valorAumento : fallbackDoc.valorAumento;

      await updateDoc(ref, patch);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    }
  });
}

export async function upsertEntityInFirestore(
  user: User,
  colName: WorkspaceCollectionName,
  id: string,
  entity: WorkspaceEntity
): Promise<void> {
  const workspaceId = SHARED_WORKSPACE_ID;
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  const docPath = `workspaces/${workspaceId}/${colName}/${safeId}`;
  const ref = doc(db, 'workspaces', workspaceId, colName, safeId);

  let payload: Record<string, unknown>;
  if (colName === 'companies') payload = toCompanyDoc(entity as Company, user.uid, workspaceId);
  else if (colName === 'tasks') payload = toTaskDoc(entity as WeeklyTask, user.uid, workspaceId);
  else if (colName === 'planTasks') payload = toPlanTaskDoc(entity as PlanTask, user.uid, workspaceId);
  else if (colName === 'payments') payload = toPaymentDoc(entity as PaymentRecord, user.uid, workspaceId);
  else if (colName === 'metaReports') payload = toMetaReportDoc(entity as MetaReport, user.uid, workspaceId);
  else if (colName === 'marketingEspeciales') payload = toMarketingEspecialDoc(entity as MarketingEspecial, user.uid, workspaceId);
  else if (colName === 'marketingReelsSorteos') payload = toMarketingReelSorteoDoc(entity as MarketingReelSorteo, user.uid, workspaceId);
  else if (colName === 'fidelizaciones') payload = toFidelizacionDoc(entity as FidelizacionRecord, user.uid, workspaceId);
  else if (colName === 'companyActivities') payload = toCompanyActivityDoc(entity as CompanyActivityRecord, user.uid, workspaceId);
  else if (colName === 'cobranzaEvents') payload = toCobranzaEventDoc(entity as CobranzaEvent, user.uid, workspaceId);
  else if (colName === 'cobranzaResets') payload = toCobranzaResetDoc(entity as CobranzaResetRecord, user.uid, workspaceId);
  else if (colName === 'calendarLinks') payload = toCalendarLinkDoc(entity as TaskCalendarLink, user.uid, workspaceId);
  else if (colName === 'recurringAlerts') payload = toRecurringAlertDoc(entity as RecurringAlert, user.uid, workspaceId);
  else payload = toMarketingLogDoc(entity as MarketingLog, user.uid, workspaceId);

  return runCoalescedWrite(docPath, async () => {
    try {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        const mutablePayload: Record<string, unknown> = { ...payload };
        delete mutablePayload.ownerId;
        delete mutablePayload.workspaceId;
        delete mutablePayload.createdAt;
        if (colName === 'companies') {
          const existingData = existingSnap.data() || {};
          const fallbackDoc = payload;
          mutablePayload.nombre = typeof existingData.nombre === 'string' && existingData.nombre ? existingData.nombre : fallbackDoc.nombre;
          mutablePayload.estado = ['Activa', 'Prospecto', 'Prospecto rechazada', 'Dado de baja', 'Otros'].includes(String(existingData.estado || '')) ? existingData.estado : fallbackDoc.estado;
          mutablePayload.localidad = typeof existingData.localidad === 'string' && existingData.localidad ? existingData.localidad : fallbackDoc.localidad;
          mutablePayload.nivelFidelizacion = ['Fidelización Presencial', 'Difusión masiva WhatsApp/Email'].includes(String(existingData.nivelFidelizacion || '')) ? existingData.nivelFidelizacion : fallbackDoc.nivelFidelizacion;
          mutablePayload.precioIndividual = typeof existingData.precioIndividual === 'number' && Number.isFinite(existingData.precioIndividual) && existingData.precioIndividual >= 0 ? existingData.precioIndividual : fallbackDoc.precioIndividual;
          mutablePayload.formulaAumento = ['porcentaje', 'ipc', 'monto_fijo', 'nuevo_valor'].includes(String(existingData.formulaAumento || '')) ? existingData.formulaAumento : fallbackDoc.formulaAumento;
          mutablePayload.valorAumento = typeof existingData.valorAumento === 'number' && Number.isFinite(existingData.valorAumento) && existingData.valorAumento >= 0 ? existingData.valorAumento : fallbackDoc.valorAumento;
        }
        await updateDoc(ref, {
          ...mutablePayload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    }
  });
}

export async function deleteEntityInFirestore(
  _user: User,
  colName: WorkspaceCollectionName,
  id: string
): Promise<void> {
  const workspaceId = SHARED_WORKSPACE_ID;
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  const docPath = `workspaces/${workspaceId}/${colName}/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, colName, safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeWorkspace(
  _user: User,
  callbacks: {
    onConfig?: (config: CompanyConfig | null) => void;
    onCalendarConfig?: (calendarConfig: GoogleCalendarConfig | null) => void;
    onAllowedEmails?: (emails: string[]) => void;
    onWorkspaceOwnerId?: (ownerId: string) => void;
    onError?: (error: unknown) => void;
    onCompanies: (items: Company[]) => void;
    onTasks: (items: WeeklyTask[]) => void;
    onPlanTasks: (items: PlanTask[]) => void;
    onPayments: (items: PaymentRecord[]) => void;
    onMetaReports: (items: MetaReport[]) => void;
    onMarketingLogs: (items: MarketingLog[]) => void;
    onMarketingEspeciales: (items: MarketingEspecial[]) => void;
    onMarketingReelsSorteos: (items: MarketingReelSorteo[]) => void;
    onFidelizaciones: (items: FidelizacionRecord[]) => void;
    onCompanyActivities: (items: CompanyActivityRecord[]) => void;
    onCobranzaEvents: (items: CobranzaEvent[]) => void;
    onCobranzaResets: (items: CobranzaResetRecord[]) => void;
    onCalendarLinks?: (items: TaskCalendarLink[]) => void;
    onRecurringAlerts?: (items: RecurringAlert[]) => void;
  }
): () => void {
  const workspaceId = SHARED_WORKSPACE_ID;
  const unsubs: Array<() => void> = [];

  const wsRef = doc(db, 'workspaces', workspaceId);
  const unsubWs = onSnapshot(
    wsRef,
    (snap) => {
      const data = snap.data();
      if (!data) return;
      if (typeof data.ownerId === 'string') {
        callbacks.onWorkspaceOwnerId?.(data.ownerId);
      }
      if (Array.isArray(data.allowedEmails)) {
        callbacks.onAllowedEmails?.(
          data.allowedEmails.filter((e): e is string => typeof e === 'string')
        );
      } else {
        callbacks.onAllowedEmails?.([...DEFAULT_ADMIN_EMAILS]);
      }
      if (data.config && typeof data.config === 'object') {
        callbacks.onConfig?.(data.config as CompanyConfig);
      }
      if (data.calendarConfig && typeof data.calendarConfig === 'object') {
        callbacks.onCalendarConfig?.(
          normalizeCalendarConfig(data.calendarConfig as Partial<GoogleCalendarConfig>)
        );
      }
    },
    (error) => {
      console.error('Error escuchando configuración del workspace:', error);
      callbacks.onError?.(error);
    }
  );
  unsubs.push(unsubWs);

  const sub = <T extends { id: string }>(
    colName: WorkspaceCollectionName,
    handler: (items: T[]) => void
  ) => {
    const path = `workspaces/${workspaceId}/${colName}`;
    const q = query(
      collection(db, 'workspaces', workspaceId, colName),
      where('workspaceId', '==', workspaceId),
      limit(1000)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id }) as T);
        handler(rows);
      },
      (error) => {
        console.error(`Firestore Error listening ${path}:`, error);
        callbacks.onError?.(error);
      }
    );
    unsubs.push(unsub);
  };

  sub<Company>('companies', callbacks.onCompanies);
  sub<WeeklyTask>('tasks', callbacks.onTasks);
  sub<PlanTask>('planTasks', callbacks.onPlanTasks);
  sub<PaymentRecord>('payments', callbacks.onPayments);
  sub<MetaReport>('metaReports', callbacks.onMetaReports);
  sub<MarketingLog>('marketingLogs', callbacks.onMarketingLogs);
  sub<MarketingEspecial>('marketingEspeciales', callbacks.onMarketingEspeciales);
  sub<MarketingReelSorteo>('marketingReelsSorteos', (rows) => {
    callbacks.onMarketingReelsSorteos(
      rows.map((row) => ({
        ...row,
        estado: resolveMarketingDeliverableStatus(row),
      }))
    );
  });
  sub<FidelizacionRecord>('fidelizaciones', callbacks.onFidelizaciones);
  sub<CompanyActivityRecord>('companyActivities', callbacks.onCompanyActivities);
  sub<CobranzaEvent>('cobranzaEvents', callbacks.onCobranzaEvents);
  sub<CobranzaResetRecord>('cobranzaResets', callbacks.onCobranzaResets);
  if (callbacks.onCalendarLinks) {
    sub<TaskCalendarLink>('calendarLinks', (rows) => {
      const normalized = rows
        .map((r) => normalizeTaskCalendarLink(r))
        .filter((r): r is TaskCalendarLink => Boolean(r));
      callbacks.onCalendarLinks?.(normalized);
    });
  }
  if (callbacks.onRecurringAlerts) {
    sub<RecurringAlert>('recurringAlerts', (rows) => {
      const normalized = rows
        .map((r) => normalizeRecurringAlert(r))
        .filter((r): r is RecurringAlert => Boolean(r));
      callbacks.onRecurringAlerts?.(normalized);
    });
  }

  return () => {
    unsubs.forEach((u) => u());
  };
}

// =========================================================================
// SEGUIMIENTO COMERCIAL — PRIVATE CRM PERSISTENCE (MIGUEL & RAMIRO ONLY)
// =========================================================================

function toCommercialRecordDoc(
  record: CommercialRecord,
  ownerId: string,
  workspaceId: string
): Record<string, unknown> {
  const safeCompanyId = record.empresaId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const safeInteresado = (record.interesadoId || 'en_revision')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64) || 'en_revision';
  const safeCall = (record.estadoLlamadaId || 'pendiente')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64) || 'pendiente';
  const safeOrigin = (record.origenContactoId || 'prospeccion_individual')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64) || 'prospeccion_individual';

  return {
    ownerId,
    workspaceId,
    empresaId: safeCompanyId,
    interesadoId: safeInteresado,
    estadoLlamadaId: safeCall,
    segundoContacto: clampString(record.segundoContacto, 120),
    segundoTelefono: clampString(record.segundoTelefono, 50),
    detalles: clampString(record.detalles, 2000),
    fechaContactoInicial: clampString(record.fechaContactoInicial, 20),
    fechaUltimoContacto: clampString(record.fechaUltimoContacto, 20),
    fechaProximoSeguimiento: clampString(record.fechaProximoSeguimiento, 20),
    origenContactoId: safeOrigin,
    eventoReferencia: clampString(record.eventoReferencia, 200),
    fechaCambioEstado: clampString(record.fechaCambioEstado, 20),
    ultimoUsuarioCambioEstado: clampString(record.ultimoUsuarioCambioEstado, 40),
    hasCommercialTracking: Boolean(record.hasCommercialTracking),
    archivedFromTracking: Boolean(record.archivedFromTracking),
    reopenedAt: clampString(record.reopenedAt, 20),
    createdAtIso: clampString(record.createdAtIso, 40),
    updatedAtIso: clampString(record.updatedAtIso || new Date().toISOString(), 40),
  };
}

function toCommercialInteractionDoc(
  interaction: CommercialInteraction,
  ownerId: string,
  workspaceId: string
): Record<string, unknown> {
  const safeCompanyId = interaction.empresaId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const safeType = (interaction.tipoInteraccionId || 'llamada')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64) || 'llamada';
  const safeUser = interaction.usuario === 'Ramiro' ? 'Ramiro' : 'Miguel';
  const safeComment = clampString(interaction.comentario, 2000) || 'Gestión registrada';

  return {
    ownerId,
    workspaceId,
    empresaId: safeCompanyId,
    fechaHora: clampString(interaction.fechaHora || new Date().toISOString().slice(0, 16), 30),
    usuario: safeUser,
    tipoInteraccionId: safeType,
    personaContactada: clampString(interaction.personaContactada, 120),
    comentario: safeComment,
    esContactoEfectivo: Boolean(interaction.esContactoEfectivo),
    esCambioEstado: Boolean(interaction.esCambioEstado),
  };
}

export async function upsertCommercialRecordInFirestore(
  user: User,
  record: CommercialRecord
): Promise<void> {
  const workspaceId = await ensureUserWorkspace(user);
  const safeId = record.empresaId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return;
  const docPath = `workspaces/${workspaceId}/commercialRecords/${safeId}`;
  const ref = doc(db, 'workspaces', workspaceId, 'commercialRecords', safeId);
  const payload = toCommercialRecordDoc(record, user.uid, workspaceId);
  try {
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    await setDoc(ref, {
      ...payload,
      ownerId:
        existingData && typeof existingData.ownerId === 'string' && existingData.ownerId
          ? existingData.ownerId
          : user.uid,
      createdAt: existingData?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteCommercialRecordInFirestore(
  _user: User,
  empresaId: string
): Promise<void> {
  const workspaceId = SHARED_WORKSPACE_ID;
  const safeId = empresaId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return;
  const docPath = `workspaces/${workspaceId}/commercialRecords/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'commercialRecords', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function upsertCommercialInteractionInFirestore(
  user: User,
  interaction: CommercialInteraction
): Promise<void> {
  const workspaceId = await ensureUserWorkspace(user);
  const safeId = interaction.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return;
  const docPath = `workspaces/${workspaceId}/commercialInteractions/${safeId}`;
  const ref = doc(db, 'workspaces', workspaceId, 'commercialInteractions', safeId);
  const payload = toCommercialInteractionDoc(interaction, user.uid, workspaceId);
  try {
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    await setDoc(ref, {
      ...payload,
      ownerId:
        existingData && typeof existingData.ownerId === 'string' && existingData.ownerId
          ? existingData.ownerId
          : user.uid,
      createdAt: existingData?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteCommercialInteractionInFirestore(
  _user: User,
  interactionId: string
): Promise<void> {
  const workspaceId = SHARED_WORKSPACE_ID;
  const safeId = interactionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return;
  const docPath = `workspaces/${workspaceId}/commercialInteractions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'commercialInteractions', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function saveCommercialConfigInFirestore(
  user: User,
  config: CommercialDropdownConfig
): Promise<void> {
  const workspaceId = await ensureUserWorkspace(user);
  const normalized = normalizeCommercialConfig(config);
  const docPath = `workspaces/${workspaceId}/commercialConfig/settings`;
  const ref = doc(db, 'workspaces', workspaceId, 'commercialConfig', 'settings');
  try {
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    await setDoc(ref, {
      ownerId:
        existingData && typeof existingData.ownerId === 'string' && existingData.ownerId
          ? existingData.ownerId
          : user.uid,
      workspaceId,
      interesado: normalized.interesado.slice(0, 40),
      estadoLlamada: normalized.estadoLlamada.slice(0, 40),
      origenContacto: normalized.origenContacto.slice(0, 40),
      tipoInteraccion: normalized.tipoInteraccion.slice(0, 40),
      updatedAtIso: clampString(normalized.updatedAt || new Date().toISOString(), 40),
      createdAt: existingData?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function pushCommercialDataToFirestore(
  user: User,
  records: CommercialRecord[],
  interactions: CommercialInteraction[],
  config: CommercialDropdownConfig
): Promise<void> {
  await saveCommercialConfigInFirestore(user, config);
  for (const rec of records) {
    await upsertCommercialRecordInFirestore(user, rec);
  }
  for (const inter of interactions) {
    await upsertCommercialInteractionInFirestore(user, inter);
  }
}

export function subscribeCommercialWorkspace(
  _user: User,
  callbacks: {
    onRecords: (records: CommercialRecord[]) => void;
    onInteractions: (interactions: CommercialInteraction[]) => void;
    onConfig: (config: CommercialDropdownConfig) => void;
    onError?: (error: unknown) => void;
  }
): () => void {
  const workspaceId = SHARED_WORKSPACE_ID;
  const unsubs: Array<() => void> = [];

  const recPath = `workspaces/${workspaceId}/commercialRecords`;
  const recQ = query(
    collection(db, 'workspaces', workspaceId, 'commercialRecords'),
    where('workspaceId', '==', workspaceId),
    limit(1000)
  );
  unsubs.push(
    onSnapshot(
      recQ,
      (snap) => {
        const rows = snap.docs
          .map((d) => normalizeCommercialRecord({ ...(d.data() as Partial<CommercialRecord>), id: d.id, empresaId: d.id }))
          .filter((r): r is CommercialRecord => Boolean(r));
        callbacks.onRecords(rows);
      },
      (error) => {
        console.error(`Firestore Error listening ${recPath}:`, error);
        callbacks.onError?.(error);
      }
    )
  );

  const intPath = `workspaces/${workspaceId}/commercialInteractions`;
  const intQ = query(
    collection(db, 'workspaces', workspaceId, 'commercialInteractions'),
    where('workspaceId', '==', workspaceId),
    limit(1000)
  );
  unsubs.push(
    onSnapshot(
      intQ,
      (snap) => {
        const rows = snap.docs
          .map((d) => normalizeCommercialInteraction({ ...(d.data() as Partial<CommercialInteraction>), id: d.id }))
          .filter((r): r is CommercialInteraction => Boolean(r));
        callbacks.onInteractions(rows);
      },
      (error) => {
        console.error(`Firestore Error listening ${intPath}:`, error);
        callbacks.onError?.(error);
      }
    )
  );

  const cfgRef = doc(db, 'workspaces', workspaceId, 'commercialConfig', 'settings');
  unsubs.push(
    onSnapshot(
      cfgRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<CommercialDropdownConfig> & { updatedAtIso?: string };
          callbacks.onConfig(
            normalizeCommercialConfig({
              ...data,
              updatedAt: data.updatedAtIso || data.updatedAt || '',
            })
          );
        }
      },
      (error) => {
        console.error('Error escuchando configuración de Seguimiento comercial:', error);
        callbacks.onError?.(error);
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

// ============================================================================
// Reintegros y beneficios — Private Firestore subcollections (Miguel only)
// ============================================================================

function sanitizeFileRefForFirestore(file?: ReintegroFileRef | null): ReintegroFileRef | null {
  if (!file) return null;
  // Never store large base64 blobs (> 200KB) in Firestore documents (1MB doc limit)
  const safeDataUrl =
    file.dataUrl && file.dataUrl.length <= 200_000 ? file.dataUrl : undefined;
  if (!file.url && !safeDataUrl) {
    return {
      name: clampString(file.name || 'Archivo adjunto', 200),
      url: '',
      source: file.source,
      mimeType: clampString(file.mimeType, 80),
      uploadedAt: clampString(file.uploadedAt, 40),
    };
  }
  const out: ReintegroFileRef = {
    name: clampString(file.name || 'Archivo adjunto', 200),
    url: clampString(file.url, 1000),
    source: file.source,
  };
  if (safeDataUrl) out.dataUrl = safeDataUrl;
  if (file.mimeType) out.mimeType = clampString(file.mimeType, 80);
  if (file.uploadedAt) out.uploadedAt = clampString(file.uploadedAt, 40);
  return out;
}

function toReintegroRequestDoc(
  req: ReintegroRequest,
  ownerId: string,
  workspaceId: string
) {
  return {
    ownerId,
    workspaceId,
    program: req.program,
    source: req.source,
    externalSourceId: clampString(req.externalSourceId, 200),
    externalSourceName: clampString(req.externalSourceName, 120),
    importedAt: clampString(req.importedAt, 40),
    isUnread: Boolean(req.isUnread),
    deletedAt: clampString(req.deletedAt, 40),
    deletedBy: clampString(req.deletedBy, 60),
    deleteReason: clampString(req.deleteReason, 300),
    fechaHoraSolicitud: clampString(req.fechaHoraSolicitud, 30),
    nombreApellido: clampString(req.nombreApellido, 160),
    dni: clampString(req.dni, 30),
    alias: clampString(req.alias, 120),
    tipoUsuarioId: clampString(req.tipoUsuarioId, 64),
    empresaId: clampString(req.empresaId, 128),
    empresaNombre: clampString(req.empresaNombre, 160),
    comercio: clampString(req.comercio, 160),
    domicilioComercio: clampString(req.domicilioComercio, 220),
    montoCompra: req.montoCompra ?? null,
    montoSolicitado: req.montoSolicitado ?? null,
    telefono: clampString(req.telefono, 50),
    ticketFile: sanitizeFileRefForFirestore(req.ticketFile),
    motivoReclamo: clampString(req.motivoReclamo, 1500),
    porcentajeDescuento: req.porcentajeDescuento ?? null,
    montoFinalCompra: req.montoFinalCompra ?? null,
    tipoComodinId: clampString(req.tipoComodinId, 64),
    correspondeId: clampString(req.correspondeId, 64),
    motivoNoCorresponde: clampString(req.motivoNoCorresponde, 600),
    esPremiumVerificado: Boolean(req.esPremiumVerificado),
    condicionHabilitacionNota: clampString(req.condicionHabilitacionNota, 400),
    estadoTicketId: clampString(req.estadoTicketId, 64),
    observacionMiguel: clampString(req.observacionMiguel, 1500),
    datosParaRamiroCustom: clampString(req.datosParaRamiroCustom, 4000),
    estadoRevisionId: clampString(req.estadoRevisionId || 'pendiente', 64),
    transferenciaId: clampString(req.transferenciaId || 'pendiente', 64),
    observacionRamiro: clampString(req.observacionRamiro, 1500),
    controlComprobanteId: clampString(req.controlComprobanteId || 'pendiente', 64),
    comprobanteFile: sanitizeFileRefForFirestore(req.comprobanteFile),
    excepcionComprobanteMotivo: clampString(req.excepcionComprobanteMotivo, 400),
    estadoOperacionId: clampString(req.estadoOperacionId || 'pendiente', 64),
    montoValidado: req.montoValidado ?? null,
    montoReintegrado: req.montoReintegrado ?? null,
    fechaTransferencia: clampString(req.fechaTransferencia, 20),
    fechaCierre: clampString(req.fechaCierre, 20),
    whatsappRamiroOpenedAt: clampString(req.whatsappRamiroOpenedAt, 30),
    whatsappUsuarioOpenedAt: clampString(req.whatsappUsuarioOpenedAt, 30),
    closedAtIso: clampString(req.closedAtIso, 40),
    reopenedAtIso: clampString(req.reopenedAtIso, 40),
    auditLog: (req.auditLog || []).slice(0, 80),
    createdAtIso: clampString(req.createdAtIso, 40),
    updatedAtIso: clampString(req.updatedAtIso, 40),
  };
}

function toConsolidatedReintegroDoc(
  rec: ConsolidatedReintegroRecord,
  ownerId: string,
  workspaceId: string
) {
  return {
    ownerId,
    workspaceId,
    requestId: clampString(rec.requestId, 128),
    origin: rec.origin,
    program: rec.program,
    fechaSolicitud: clampString(rec.fechaSolicitud, 20),
    fechaTransferencia: clampString(rec.fechaTransferencia, 20),
    mes: clampString(rec.mes, 10),
    nombreUsuario: clampString(rec.nombreUsuario, 160),
    empresaId: clampString(rec.empresaId, 128),
    empresaNombre: clampString(rec.empresaNombre, 160),
    comercio: clampString(rec.comercio, 160),
    tipoComodinId: clampString(rec.tipoComodinId, 64),
    montoReintegrado: rec.montoReintegrado ?? null,
    comprobanteUrl: clampString(rec.comprobanteUrl, 1000),
    observaciones: clampString(rec.observaciones, 600),
    createdAtIso: clampString(rec.createdAtIso, 40),
    updatedAtIso: clampString(rec.updatedAtIso, 40),
  };
}

export async function upsertReintegroRequestInFirestore(
  user: User,
  req: ReintegroRequest
): Promise<void> {
  const workspaceId = await ensureUserWorkspace(user);
  const safeId = req.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return;
  const docPath = `workspaces/${workspaceId}/reintegrosRequests/${safeId}`;
  const ref = doc(db, 'workspaces', workspaceId, 'reintegrosRequests', safeId);
  const payload = toReintegroRequestDoc(req, user.uid, workspaceId);
  try {
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    await setDoc(ref, {
      ...payload,
      ownerId:
        existingData && typeof existingData.ownerId === 'string' && existingData.ownerId
          ? existingData.ownerId
          : user.uid,
      createdAt: existingData?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteReintegroRequestInFirestore(
  _user: User,
  requestId: string
): Promise<void> {
  const workspaceId = SHARED_WORKSPACE_ID;
  const safeId = requestId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return;
  const docPath = `workspaces/${workspaceId}/reintegrosRequests/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'reintegrosRequests', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function upsertConsolidatedReintegroInFirestore(
  user: User,
  rec: ConsolidatedReintegroRecord
): Promise<void> {
  const workspaceId = await ensureUserWorkspace(user);
  const safeId = rec.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return;
  const docPath = `workspaces/${workspaceId}/reintegrosConsolidated/${safeId}`;
  const ref = doc(db, 'workspaces', workspaceId, 'reintegrosConsolidated', safeId);
  const payload = toConsolidatedReintegroDoc(rec, user.uid, workspaceId);
  try {
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    await setDoc(ref, {
      ...payload,
      ownerId:
        existingData && typeof existingData.ownerId === 'string' && existingData.ownerId
          ? existingData.ownerId
          : user.uid,
      createdAt: existingData?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteConsolidatedReintegroInFirestore(
  _user: User,
  recordId: string
): Promise<void> {
  const workspaceId = SHARED_WORKSPACE_ID;
  const safeId = recordId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return;
  const docPath = `workspaces/${workspaceId}/reintegrosConsolidated/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'reintegrosConsolidated', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function saveReintegrosConfigInFirestore(
  user: User,
  config: ReintegrosConfig
): Promise<void> {
  const workspaceId = await ensureUserWorkspace(user);
  const normalized = normalizeReintegrosConfig(config);
  const docPath = `workspaces/${workspaceId}/reintegrosConfig/settings`;
  const ref = doc(db, 'workspaces', workspaceId, 'reintegrosConfig', 'settings');
  try {
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;
    await setDoc(ref, {
      ownerId:
        existingData && typeof existingData.ownerId === 'string' && existingData.ownerId
          ? existingData.ownerId
          : user.uid,
      workspaceId,
      ramiroPhone: normalized.ramiroPhone,
      topePromoDuplica: normalized.topePromoDuplica,
      topeComodin: normalized.topeComodin,
      templates: normalized.templates,
      dropdowns: normalized.dropdowns,
      syncSettings: normalized.syncSettings,
      updatedAtIso: clampString(normalized.updatedAt || new Date().toISOString(), 40),
      createdAt: existingData?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function pushReintegrosDataToFirestore(
  user: User,
  requests: ReintegroRequest[],
  consolidated: ConsolidatedReintegroRecord[],
  config: ReintegrosConfig
): Promise<void> {
  await saveReintegrosConfigInFirestore(user, config);
  for (const req of requests) {
    await upsertReintegroRequestInFirestore(user, req);
  }
  for (const rec of consolidated) {
    await upsertConsolidatedReintegroInFirestore(user, rec);
  }
}

export function subscribeReintegrosWorkspace(
  _user: User,
  callbacks: {
    onRequests: (requests: ReintegroRequest[]) => void;
    onConsolidated: (records: ConsolidatedReintegroRecord[]) => void;
    onConfig: (config: ReintegrosConfig) => void;
    onError?: (error: unknown) => void;
  }
): () => void {
  const workspaceId = SHARED_WORKSPACE_ID;
  const unsubs: Array<() => void> = [];

  const reqPath = `workspaces/${workspaceId}/reintegrosRequests`;
  const reqQ = query(
    collection(db, 'workspaces', workspaceId, 'reintegrosRequests'),
    where('workspaceId', '==', workspaceId),
    limit(1000)
  );
  unsubs.push(
    onSnapshot(
      reqQ,
      (snap) => {
        const rows = snap.docs
          .map((d) => normalizeReintegroRequest({ ...(d.data() as Partial<ReintegroRequest>), id: d.id }))
          .filter((r): r is ReintegroRequest => Boolean(r));
        callbacks.onRequests(rows);
      },
      (error) => {
        console.error(`Firestore Error listening ${reqPath}:`, error);
        callbacks.onError?.(error);
      }
    )
  );

  const consPath = `workspaces/${workspaceId}/reintegrosConsolidated`;
  const consQ = query(
    collection(db, 'workspaces', workspaceId, 'reintegrosConsolidated'),
    where('workspaceId', '==', workspaceId),
    limit(1000)
  );
  unsubs.push(
    onSnapshot(
      consQ,
      (snap) => {
        const rows = snap.docs
          .map((d) =>
            normalizeConsolidatedReintegro({
              ...(d.data() as Partial<ConsolidatedReintegroRecord>),
              id: d.id,
            })
          )
          .filter((r): r is ConsolidatedReintegroRecord => Boolean(r));
        callbacks.onConsolidated(rows);
      },
      (error) => {
        console.error(`Firestore Error listening ${consPath}:`, error);
        callbacks.onError?.(error);
      }
    )
  );

  const cfgRef = doc(db, 'workspaces', workspaceId, 'reintegrosConfig', 'settings');
  unsubs.push(
    onSnapshot(
      cfgRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<ReintegrosConfig> & { updatedAtIso?: string };
          callbacks.onConfig(
            normalizeReintegrosConfig({
              ...data,
              updatedAt: data.updatedAtIso || data.updatedAt || '',
            })
          );
        }
      },
      (error) => {
        console.error('Error escuchando configuración de Reintegros y beneficios:', error);
        callbacks.onError?.(error);
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}


