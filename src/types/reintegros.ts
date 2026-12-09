import type { TeamMember } from './index';

export type ReintegroProgram = 'magoya' | 'promo_duplica' | 'comodin';

export type ReintegroInternalTab =
  | 'magoya'
  | 'promo_duplica'
  | 'comodin'
  | 'consolidado'
  | 'resumen_mensual'
  | 'resumen_general'
  | 'configuracion'
  | 'papelera';

export type ReintegroSource = 'manual' | 'excel' | 'apps_script';

export type ReintegroOptionSemantic =
  | 'none'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'transferred'
  | 'receipt_loaded'
  | 'receipt_na'
  | 'closed'
  | 'comodin_yes'
  | 'comodin_no';

export interface ReintegroDropdownOption {
  id: string;
  label: string;
  bgColor: string;
  textColor: string;
  order: number;
  active: boolean;
  semantic?: ReintegroOptionSemantic;
}

export type ReintegroDropdownKey =
  | 'estadoTicket'
  | 'magoyaRevision'
  | 'promoRevision'
  | 'comodinRevision'
  | 'magoyaTransferencia'
  | 'promoTransferencia'
  | 'comodinTransferencia'
  | 'magoyaComprobante'
  | 'promoComprobante'
  | 'comodinComprobante'
  | 'magoyaOperacion'
  | 'promoOperacion'
  | 'comodinOperacion'
  | 'comodinCorresponde'
  | 'tiposUsuario'
  | 'tiposComodin';

export interface ReintegroFileRef {
  name: string;
  url: string;
  dataUrl?: string;
  mimeType?: string;
  source: 'drive' | 'upload' | 'link';
  uploadedAt?: string;
}

export interface ReintegroAuditEvent {
  id: string;
  timestamp: string; // YYYY-MM-DDTHH:mm
  usuario: string;
  action: string;
  detail: string;
}

export interface ReintegroRequest {
  id: string;
  program: ReintegroProgram;
  source: ReintegroSource;
  externalSourceId?: string;
  externalSourceName?: string;
  importedAt?: string;

  // Notification & trash state
  isUnread: boolean;
  deletedAt?: string;
  deletedBy?: string;
  deleteReason?: string;

  // Datos procedentes del formulario
  fechaHoraSolicitud: string; // YYYY-MM-DDTHH:mm
  nombreApellido: string;
  dni: string;
  alias: string;
  tipoUsuarioId: string;
  empresaId?: string; // Optional link to central Company.id (no duplicate companies)
  empresaNombre: string;
  comercio: string;
  domicilioComercio: string;
  montoCompra: number | null;
  montoSolicitado: number | null;
  telefono: string;
  ticketFile?: ReintegroFileRef | null;

  // Campos específicos por programa
  motivoReclamo?: string; // Magoya
  porcentajeDescuento?: number | null; // Promo Duplica
  montoFinalCompra?: number | null; // Promo Duplica
  tipoComodinId?: string; // Comodines
  correspondeId?: string; // Comodines: 'pendiente' | 'si' | 'no'
  motivoNoCorresponde?: string; // Comodines
  esPremiumVerificado?: boolean; // Comodines
  condicionHabilitacionNota?: string; // Comodines

  // Campos de control operativo
  estadoTicketId: string; // '' permitido cuando aún no se verificó el ticket digital
  observacionMiguel: string;
  datosParaRamiroCustom?: string;
  estadoRevisionId: string;
  transferenciaId: string;
  observacionRamiro: string;
  controlComprobanteId: string;
  comprobanteFile?: ReintegroFileRef | null;
  excepcionComprobanteMotivo?: string;
  estadoOperacionId: string;

  // Montos validados / efectivos y fechas clave
  montoValidado: number | null;
  montoReintegrado: number | null;
  fechaTransferencia: string; // YYYY-MM-DD or ''
  fechaCierre: string; // YYYY-MM-DD or ''

  // Registro operativo de aperturas de WhatsApp (no confirma envío)
  whatsappRamiroOpenedAt?: string;
  whatsappUsuarioOpenedAt?: string;

  // Historial de modificaciones, cierres y reaperturas
  closedAtIso?: string;
  reopenedAtIso?: string;
  auditLog: ReintegroAuditEvent[];
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ConsolidatedReintegroRecord {
  id: string; // 'cons_' + requestId when linked to a NEXUS request, or unique ID for Excel historical imports
  requestId?: string;
  origin: 'nexus_cierre' | 'excel_historico';
  program: ReintegroProgram;
  fechaSolicitud: string; // YYYY-MM-DD or ''
  fechaTransferencia: string; // YYYY-MM-DD or '' (never fabricated for historical records)
  mes: string; // YYYY-MM derived from available reference date
  nombreUsuario: string;
  empresaId?: string;
  empresaNombre: string;
  comercio: string;
  tipoComodinId?: string;
  montoReintegrado: number | null; // null = caso sin importe informado
  comprobanteUrl?: string;
  observaciones?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export type ReintegroTemplateKey =
  | 'magoyaRamiro'
  | 'promoRamiro'
  | 'comodinRamiro'
  | 'magoyaUsuario'
  | 'promoUsuario'
  | 'comodinUsuario';

export interface ReintegrosSyncSettings {
  configured: boolean;
  appsScriptEndpoint: string;
  lastSuccessfulSyncAt: string;
  lastSyncAttemptAt: string;
  lastSyncError: string;
  sourceLabels: Record<ReintegroProgram, string>;
}

export interface ReintegrosConfig {
  ramiroPhone: string;
  topePromoDuplica: number;
  topeComodin: number;
  templates: Record<ReintegroTemplateKey, string>;
  dropdowns: Record<ReintegroDropdownKey, ReintegroDropdownOption[]>;
  syncSettings: ReintegrosSyncSettings;
  updatedAt: string;
}

export function canAccessReintegrosModule(member: TeamMember | null | undefined): boolean {
  return member === 'Miguel';
}

export const REINTEGRO_PROGRAM_META: Record<
  ReintegroProgram,
  { label: string; shortLabel: string; accentClass: string; badgeBg: string; badgeText: string }
> = {
  magoya: {
    label: 'Magoya',
    shortLabel: 'Magoya',
    accentClass: 'text-amber-700 dark:text-amber-300',
    badgeBg: '#FEF3C7',
    badgeText: '#92400E',
  },
  promo_duplica: {
    label: 'Promo Duplica',
    shortLabel: 'Promo Duplica',
    accentClass: 'text-red-700 dark:text-red-300',
    badgeBg: '#FEE2E2',
    badgeText: '#991B1B',
  },
  comodin: {
    label: 'Comodines',
    shortLabel: 'Comodines',
    accentClass: 'text-indigo-700 dark:text-indigo-300',
    badgeBg: '#E0E7FF',
    badgeText: '#3730A3',
  },
};

export const DEFAULT_REINTEGRO_TEMPLATES: Record<ReintegroTemplateKey, string> = {
  magoyaRamiro: `*NUEVO CASO MAGOYA*

*Fecha de solicitud:* {fechaSolicitud}
*Nombre y apellido:* {nombre}
*DNI:* {dni}
*Alias:* {alias}
*Tipo de usuario:* {tipoUsuario}
*Empresa:* {empresa}
*Estado de ticket digital:* {estadoTicket}

*Comercio:* {comercio}
*Sucursal/domicilio:* {domicilio}
*Monto de la compra:* \${montoCompra}
*Monto solicitado a reintegrar:* \${montoSolicitado}

*Qué ocurrió:* {motivoReclamo}

*Observación de Miguel:* {observacionMiguel}

*Ticket de compra:* {linkTicket}`,

  promoRamiro: `*NUEVO CASO PROMO DUPLICA*

*Fecha de solicitud:* {fechaSolicitud}
*Nombre y apellido:* {nombre}
*DNI:* {dni}
*Alias:* {alias}
*Tipo de usuario:* {tipoUsuario}
*Empresa:* {empresa}

*Comercio:* {comercio}
*Sucursal/domicilio:* {domicilio}
*Monto total sin descuento:* \${montoCompra}
*Descuento aplicado:* {porcentajeDescuento}%
*Monto final abonado:* \${montoFinalCompra}
*Monto a reintegrar:* \${montoValidado}

*Estado del ticket digital:* {estadoTicket}
*Observación:* {observacionMiguel}

*Ticket de compra:* {linkTicket}`,

  comodinRamiro: `*NUEVO CASO DE COMODÍN*

*Fecha de solicitud:* {fechaSolicitud}
*Nombre y apellido:* {nombre}
*DNI:* {dni}
*Alias:* {alias}
*Tipo de usuario:* {tipoUsuario}
*Empresa / institución:* {empresa}

*Tipo de comodín:* {tipoComodin}
*Comercio / prestador:* {comercio}
*Dirección:* {domicilio}
*Monto de compra:* \${montoCompra}
*Monto final a reintegrar:* \${montoValidado}

*Observación de Miguel:* {observacionMiguel}

*Ticket de compra:* {linkTicket}`,

  magoyaUsuario: `💰 *SOY MAGOYA* 💛

¡Listo! 🙌

Ya realizamos tu reintegro y acá te compartimos el comprobante.

Estas situaciones pueden pasar, pero trabajamos todos los días para que tengas la mejor experiencia posible.

¡Gracias por seguir disfrutando de Bonus Ticket!`,

  promoUsuario: `¡Hola, {nombre}! Ya está listo tu reintegro de la Promo Duplica. 😁

Te compartimos el comprobante de la transferencia.

Nos hace muy felices que uses Bonus Ticket y aproveches todos los beneficios que tenés disponibles.

¡Muchísimas gracias y que tengas un excelente día! 🚀`,

  comodinUsuario: `Hola, {nombre}.

¡Listo! Ya realizamos el reintegro correspondiente a tu comodín.

*Tipo de comodín:* {tipoComodin}
*Monto reintegrado:* \${montoReintegrado}

Te compartimos el comprobante de la transferencia.

¡Gracias por ser parte de Bonus Ticket!`,
};

export function createDefaultReintegroDropdowns(): Record<
  ReintegroDropdownKey,
  ReintegroDropdownOption[]
> {
  return {
    estadoTicket: [
      {
        id: 'generado_canjeado',
        label: 'Generado y canjeado',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 0,
        active: true,
        semantic: 'none',
      },
      {
        id: 'generado_no_canjeado',
        label: 'Generado y no canjeado',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 1,
        active: true,
        semantic: 'none',
      },
      {
        id: 'no_generado',
        label: 'No generado',
        bgColor: '#FEE2E2',
        textColor: '#991B1B',
        order: 2,
        active: true,
        semantic: 'none',
      },
    ],
    magoyaRevision: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'aprobado',
        label: 'Aprobado',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'approved',
      },
      {
        id: 'rechazado',
        label: 'Rechazado',
        bgColor: '#FEE2E2',
        textColor: '#991B1B',
        order: 2,
        active: true,
        semantic: 'rejected',
      },
    ],
    promoRevision: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'aprobado',
        label: 'Aprobada',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'approved',
      },
      {
        id: 'rechazado',
        label: 'Rechazada',
        bgColor: '#FEE2E2',
        textColor: '#991B1B',
        order: 2,
        active: true,
        semantic: 'rejected',
      },
    ],
    comodinRevision: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'aprobado',
        label: 'Aprobada',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'approved',
      },
      {
        id: 'rechazado',
        label: 'Rechazada',
        bgColor: '#FEE2E2',
        textColor: '#991B1B',
        order: 2,
        active: true,
        semantic: 'rejected',
      },
      {
        id: 'falta_info',
        label: 'Falta información',
        bgColor: '#DBEAFE',
        textColor: '#1E40AF',
        order: 3,
        active: true,
        semantic: 'none',
      },
    ],
    magoyaTransferencia: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'si',
        label: 'Sí',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'transferred',
      },
      {
        id: 'rechazada',
        label: 'Rechazada',
        bgColor: '#FEE2E2',
        textColor: '#991B1B',
        order: 2,
        active: true,
        semantic: 'rejected',
      },
    ],
    promoTransferencia: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'si',
        label: 'Sí',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'transferred',
      },
    ],
    comodinTransferencia: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'si',
        label: 'Sí',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'transferred',
      },
      {
        id: 'rechazada',
        label: 'Rechazada',
        bgColor: '#FEE2E2',
        textColor: '#991B1B',
        order: 2,
        active: true,
        semantic: 'rejected',
      },
    ],
    magoyaComprobante: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'recibido_cargado',
        label: 'Recibido y cargado',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'receipt_loaded',
      },
      {
        id: 'no_corresponde',
        label: 'No corresponde',
        bgColor: '#E5E7EB',
        textColor: '#374151',
        order: 2,
        active: true,
        semantic: 'receipt_na',
      },
    ],
    promoComprobante: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'recibido_cargado',
        label: 'Recibido y cargado',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'receipt_loaded',
      },
    ],
    comodinComprobante: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'recibido_cargado',
        label: 'Recibido y cargado',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'receipt_loaded',
      },
      {
        id: 'no_corresponde',
        label: 'No corresponde',
        bgColor: '#E5E7EB',
        textColor: '#374151',
        order: 2,
        active: true,
        semantic: 'receipt_na',
      },
    ],
    magoyaOperacion: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'cerrada',
        label: 'Cerrada',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'closed',
      },
    ],
    promoOperacion: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'cerrada',
        label: 'Concluida',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'closed',
      },
    ],
    comodinOperacion: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'cerrada',
        label: 'Concluida',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'closed',
      },
    ],
    comodinCorresponde: [
      {
        id: 'pendiente',
        label: 'Pendiente',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 0,
        active: true,
        semantic: 'pending',
      },
      {
        id: 'si',
        label: 'Sí',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
        semantic: 'comodin_yes',
      },
      {
        id: 'no',
        label: 'No',
        bgColor: '#FEE2E2',
        textColor: '#991B1B',
        order: 2,
        active: true,
        semantic: 'comodin_no',
      },
    ],
    tiposUsuario: [
      {
        id: 'empresa',
        label: 'Colaborador de empresa',
        bgColor: '#DBEAFE',
        textColor: '#1E40AF',
        order: 0,
        active: true,
      },
      {
        id: 'individual',
        label: 'Usuario individual',
        bgColor: '#F3E8FF',
        textColor: '#6B21A8',
        order: 1,
        active: true,
      },
      {
        id: 'premium',
        label: 'Usuario Premium',
        bgColor: '#FEF3C7',
        textColor: '#92400E',
        order: 2,
        active: true,
      },
      {
        id: 'otros',
        label: 'Otros',
        bgColor: '#E5E7EB',
        textColor: '#374151',
        order: 3,
        active: true,
      },
    ],
    tiposComodin: [
      {
        id: 'comodin_gastronomia',
        label: 'Comodín Gastronomía',
        bgColor: '#FFEDD5',
        textColor: '#9A3412',
        order: 0,
        active: true,
      },
      {
        id: 'comodin_supermercado',
        label: 'Comodín Supermercado',
        bgColor: '#DCFCE7',
        textColor: '#166534',
        order: 1,
        active: true,
      },
      {
        id: 'comodin_farmacia',
        label: 'Comodín Farmacia / Salud',
        bgColor: '#E0F2FE',
        textColor: '#075985',
        order: 2,
        active: true,
      },
      {
        id: 'comodin_indumentaria',
        label: 'Comodín Indumentaria',
        bgColor: '#F3E8FF',
        textColor: '#6B21A8',
        order: 3,
        active: true,
      },
      {
        id: 'comodin_libre',
        label: 'Comodín Libre',
        bgColor: '#E0E7FF',
        textColor: '#3730A3',
        order: 4,
        active: true,
      },
    ],
  };
}

export function createDefaultReintegrosConfig(): ReintegrosConfig {
  return {
    ramiroPhone: '',
    topePromoDuplica: 8000,
    topeComodin: 8000,
    templates: { ...DEFAULT_REINTEGRO_TEMPLATES },
    dropdowns: createDefaultReintegroDropdowns(),
    syncSettings: {
      configured: false,
      appsScriptEndpoint: '',
      lastSuccessfulSyncAt: '',
      lastSyncAttemptAt: '',
      lastSyncError: '',
      sourceLabels: {
        magoya: 'Google Forms — Magoya',
        promo_duplica: 'Google Forms — Promo Duplica',
        comodin: 'Google Forms — Comodines',
      },
    },
    updatedAt: '',
  };
}

function normalizeOptionList(
  raw: unknown,
  fallback: ReintegroDropdownOption[]
): ReintegroDropdownOption[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return fallback.map((o) => ({ ...o }));
  }
  const seen = new Set<string>();
  const cleaned: ReintegroDropdownOption[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Partial<ReintegroDropdownOption>;
    const id = String(obj.id || '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64);
    const label = String(obj.label || '').trim().slice(0, 80);
    if (!id || !label || seen.has(id)) return;
    seen.add(id);
    const fb = fallback.find((f) => f.id === id);
    cleaned.push({
      id,
      label,
      bgColor:
        typeof obj.bgColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.bgColor)
          ? obj.bgColor
          : fb?.bgColor || '#E5E7EB',
      textColor:
        typeof obj.textColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.textColor)
          ? obj.textColor
          : fb?.textColor || '#374151',
      order: typeof obj.order === 'number' && Number.isFinite(obj.order) ? obj.order : idx,
      active: typeof obj.active === 'boolean' ? obj.active : true,
      semantic: obj.semantic || fb?.semantic || 'none',
    });
  });
  if (cleaned.length === 0) return fallback.map((o) => ({ ...o }));
  return cleaned
    .sort((a, b) => a.order - b.order)
    .map((o, i) => ({ ...o, order: i }))
    .slice(0, 40);
}

export function normalizeReintegrosConfig(
  raw?: Partial<ReintegrosConfig> | null
): ReintegrosConfig {
  const defaults = createDefaultReintegrosConfig();
  if (!raw || typeof raw !== 'object') return defaults;

  const rawDropdowns = (raw.dropdowns || {}) as Partial<
    Record<ReintegroDropdownKey, ReintegroDropdownOption[]>
  >;
  const dropdownKeys = Object.keys(defaults.dropdowns) as ReintegroDropdownKey[];
  const normalizedDropdowns = {} as Record<ReintegroDropdownKey, ReintegroDropdownOption[]>;
  dropdownKeys.forEach((k) => {
    normalizedDropdowns[k] = normalizeOptionList(rawDropdowns[k], defaults.dropdowns[k]);
  });

  const rawTemplates = (raw.templates || {}) as Partial<Record<ReintegroTemplateKey, string>>;
  const templateKeys = Object.keys(defaults.templates) as ReintegroTemplateKey[];
  const normalizedTemplates = {} as Record<ReintegroTemplateKey, string>;
  templateKeys.forEach((k) => {
    normalizedTemplates[k] =
      typeof rawTemplates[k] === 'string' && rawTemplates[k]!.trim().length > 0
        ? rawTemplates[k]!.slice(0, 4000)
        : defaults.templates[k];
  });

  const rawSync = (raw.syncSettings || {}) as Partial<ReintegrosSyncSettings>;
  const safeEndpoint =
    typeof rawSync.appsScriptEndpoint === 'string' &&
    /^https:\/\/.+/.test(rawSync.appsScriptEndpoint.trim())
      ? rawSync.appsScriptEndpoint.trim().slice(0, 500)
      : '';

  return {
    ramiroPhone: typeof raw.ramiroPhone === 'string' ? raw.ramiroPhone.trim().slice(0, 50) : '',
    topePromoDuplica:
      typeof raw.topePromoDuplica === 'number' &&
      Number.isFinite(raw.topePromoDuplica) &&
      raw.topePromoDuplica >= 0
        ? raw.topePromoDuplica
        : defaults.topePromoDuplica,
    topeComodin:
      typeof raw.topeComodin === 'number' &&
      Number.isFinite(raw.topeComodin) &&
      raw.topeComodin >= 0
        ? raw.topeComodin
        : defaults.topeComodin,
    templates: normalizedTemplates,
    dropdowns: normalizedDropdowns,
    syncSettings: {
      configured: Boolean(rawSync.configured && safeEndpoint),
      appsScriptEndpoint: safeEndpoint,
      lastSuccessfulSyncAt:
        typeof rawSync.lastSuccessfulSyncAt === 'string'
          ? rawSync.lastSuccessfulSyncAt.slice(0, 40)
          : '',
      lastSyncAttemptAt:
        typeof rawSync.lastSyncAttemptAt === 'string'
          ? rawSync.lastSyncAttemptAt.slice(0, 40)
          : '',
      lastSyncError:
        typeof rawSync.lastSyncError === 'string' ? rawSync.lastSyncError.slice(0, 400) : '',
      sourceLabels: {
        magoya:
          rawSync.sourceLabels?.magoya?.trim().slice(0, 100) ||
          defaults.syncSettings.sourceLabels.magoya,
        promo_duplica:
          rawSync.sourceLabels?.promo_duplica?.trim().slice(0, 100) ||
          defaults.syncSettings.sourceLabels.promo_duplica,
        comodin:
          rawSync.sourceLabels?.comodin?.trim().slice(0, 100) ||
          defaults.syncSettings.sourceLabels.comodin,
      },
    },
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 40) : '',
  };
}

function parseNullableNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function normalizeFileRef(raw: unknown): ReintegroFileRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<ReintegroFileRef>;
  const rawUrl = typeof obj.url === 'string' ? obj.url.trim().slice(0, 1000) : '';
  const safeUrl = /^https?:\/\/.+/.test(rawUrl) ? rawUrl : '';
  const rawDataUrl = typeof obj.dataUrl === 'string' ? obj.dataUrl : '';
  const safeDataUrl =
    /^data:(image\/(png|jpeg|jpg|webp|gif)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(
      rawDataUrl
    ) && rawDataUrl.length <= 6_000_000
      ? rawDataUrl
      : undefined;

  if (!safeUrl && !safeDataUrl) return null;
  return {
    name: String(obj.name || 'Archivo adjunto').trim().slice(0, 200),
    url: safeUrl,
    dataUrl: safeDataUrl,
    mimeType: typeof obj.mimeType === 'string' ? obj.mimeType.slice(0, 80) : undefined,
    source:
      obj.source === 'drive' || obj.source === 'upload' || obj.source === 'link'
        ? obj.source
        : safeUrl.includes('drive.google.com')
          ? 'drive'
          : safeDataUrl
            ? 'upload'
            : 'link',
    uploadedAt: typeof obj.uploadedAt === 'string' ? obj.uploadedAt.slice(0, 40) : undefined,
  };
}

export function normalizeReintegroRequest(
  raw?: Partial<ReintegroRequest> | null
): ReintegroRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  const program: ReintegroProgram =
    raw.program === 'magoya' || raw.program === 'promo_duplica' || raw.program === 'comodin'
      ? raw.program
      : 'magoya';
  if (!id) return null;

  const nowIso = new Date().toISOString();
  const auditLog: ReintegroAuditEvent[] = Array.isArray(raw.auditLog)
    ? raw.auditLog
        .filter((e): e is ReintegroAuditEvent => Boolean(e && typeof e === 'object'))
        .slice(0, 80)
        .map((e, i) => ({
          id: String(e.id || `aud_${i}`).slice(0, 80),
          timestamp: String(e.timestamp || '').slice(0, 30),
          usuario: String(e.usuario || 'Miguel').slice(0, 60),
          action: String(e.action || 'Actualización').slice(0, 100),
          detail: String(e.detail || '').slice(0, 500),
        }))
    : [];

  return {
    id,
    program,
    source:
      raw.source === 'manual' || raw.source === 'excel' || raw.source === 'apps_script'
        ? raw.source
        : 'manual',
    externalSourceId:
      typeof raw.externalSourceId === 'string' ? raw.externalSourceId.trim().slice(0, 200) : '',
    externalSourceName:
      typeof raw.externalSourceName === 'string'
        ? raw.externalSourceName.trim().slice(0, 120)
        : '',
    importedAt: typeof raw.importedAt === 'string' ? raw.importedAt.slice(0, 40) : '',

    isUnread: typeof raw.isUnread === 'boolean' ? raw.isUnread : false,
    deletedAt: typeof raw.deletedAt === 'string' ? raw.deletedAt.slice(0, 40) : '',
    deletedBy: typeof raw.deletedBy === 'string' ? raw.deletedBy.slice(0, 60) : '',
    deleteReason: typeof raw.deleteReason === 'string' ? raw.deleteReason.slice(0, 300) : '',

    fechaHoraSolicitud: String(raw.fechaHoraSolicitud || '').slice(0, 30),
    nombreApellido: String(raw.nombreApellido || '').trim().slice(0, 160),
    dni: String(raw.dni || '').trim().slice(0, 30),
    alias: String(raw.alias || '').trim().slice(0, 120),
    tipoUsuarioId: String(raw.tipoUsuarioId || 'empresa').slice(0, 64),
    empresaId: typeof raw.empresaId === 'string' ? raw.empresaId.slice(0, 128) : '',
    empresaNombre: String(raw.empresaNombre || '').trim().slice(0, 160),
    comercio: String(raw.comercio || '').trim().slice(0, 160),
    domicilioComercio: String(raw.domicilioComercio || '').trim().slice(0, 220),
    montoCompra: parseNullableNumber(raw.montoCompra),
    montoSolicitado: parseNullableNumber(raw.montoSolicitado),
    telefono: String(raw.telefono || '').trim().slice(0, 50),
    ticketFile: normalizeFileRef(raw.ticketFile),

    motivoReclamo: typeof raw.motivoReclamo === 'string' ? raw.motivoReclamo.slice(0, 1500) : '',
    porcentajeDescuento: parseNullableNumber(raw.porcentajeDescuento),
    montoFinalCompra: parseNullableNumber(raw.montoFinalCompra),
    tipoComodinId: typeof raw.tipoComodinId === 'string' ? raw.tipoComodinId.slice(0, 64) : '',
    correspondeId:
      typeof raw.correspondeId === 'string' && raw.correspondeId
        ? raw.correspondeId.slice(0, 64)
        : 'pendiente',
    motivoNoCorresponde:
      typeof raw.motivoNoCorresponde === 'string' ? raw.motivoNoCorresponde.slice(0, 600) : '',
    esPremiumVerificado: Boolean(raw.esPremiumVerificado),
    condicionHabilitacionNota:
      typeof raw.condicionHabilitacionNota === 'string'
        ? raw.condicionHabilitacionNota.slice(0, 400)
        : '',

    estadoTicketId: typeof raw.estadoTicketId === 'string' ? raw.estadoTicketId.slice(0, 64) : '',
    observacionMiguel: String(raw.observacionMiguel || '').slice(0, 1500),
    datosParaRamiroCustom:
      typeof raw.datosParaRamiroCustom === 'string' ? raw.datosParaRamiroCustom.slice(0, 4000) : '',
    estadoRevisionId: String(raw.estadoRevisionId || 'pendiente').slice(0, 64),
    transferenciaId: String(raw.transferenciaId || 'pendiente').slice(0, 64),
    observacionRamiro: String(raw.observacionRamiro || '').slice(0, 1500),
    controlComprobanteId: String(raw.controlComprobanteId || 'pendiente').slice(0, 64),
    comprobanteFile: normalizeFileRef(raw.comprobanteFile),
    excepcionComprobanteMotivo:
      typeof raw.excepcionComprobanteMotivo === 'string'
        ? raw.excepcionComprobanteMotivo.slice(0, 400)
        : '',
    estadoOperacionId: String(raw.estadoOperacionId || 'pendiente').slice(0, 64),

    montoValidado: parseNullableNumber(raw.montoValidado),
    montoReintegrado: parseNullableNumber(raw.montoReintegrado),
    fechaTransferencia: String(raw.fechaTransferencia || '').slice(0, 20),
    fechaCierre: String(raw.fechaCierre || '').slice(0, 20),

    whatsappRamiroOpenedAt:
      typeof raw.whatsappRamiroOpenedAt === 'string'
        ? raw.whatsappRamiroOpenedAt.slice(0, 30)
        : '',
    whatsappUsuarioOpenedAt:
      typeof raw.whatsappUsuarioOpenedAt === 'string'
        ? raw.whatsappUsuarioOpenedAt.slice(0, 30)
        : '',

    closedAtIso: typeof raw.closedAtIso === 'string' ? raw.closedAtIso.slice(0, 40) : '',
    reopenedAtIso: typeof raw.reopenedAtIso === 'string' ? raw.reopenedAtIso.slice(0, 40) : '',
    auditLog,
    createdAtIso: typeof raw.createdAtIso === 'string' && raw.createdAtIso ? raw.createdAtIso : nowIso,
    updatedAtIso: typeof raw.updatedAtIso === 'string' && raw.updatedAtIso ? raw.updatedAtIso : nowIso,
  };
}

export function normalizeConsolidatedReintegro(
  raw?: Partial<ConsolidatedReintegroRecord> | null
): ConsolidatedReintegroRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  if (!id) return null;

  const program: ReintegroProgram =
    raw.program === 'magoya' || raw.program === 'promo_duplica' || raw.program === 'comodin'
      ? raw.program
      : 'magoya';

  const nowIso = new Date().toISOString();
  const fechaSolicitud = String(raw.fechaSolicitud || '').slice(0, 20);
  const fechaTransferencia = String(raw.fechaTransferencia || '').slice(0, 20);
  const mes =
    typeof raw.mes === 'string' && /^\d{4}-\d{2}$/.test(raw.mes)
      ? raw.mes
      : /^\d{4}-\d{2}/.test(fechaTransferencia)
        ? fechaTransferencia.slice(0, 7)
        : /^\d{4}-\d{2}/.test(fechaSolicitud)
          ? fechaSolicitud.slice(0, 7)
          : '';

  const rawUrl = typeof raw.comprobanteUrl === 'string' ? raw.comprobanteUrl.trim().slice(0, 1000) : '';
  const safeUrl = /^https?:\/\/.+/.test(rawUrl) ? rawUrl : '';

  return {
    id,
    requestId: typeof raw.requestId === 'string' ? raw.requestId.slice(0, 128) : undefined,
    origin: raw.origin === 'excel_historico' ? 'excel_historico' : 'nexus_cierre',
    program,
    fechaSolicitud,
    fechaTransferencia,
    mes,
    nombreUsuario: String(raw.nombreUsuario || '').trim().slice(0, 160),
    empresaId: typeof raw.empresaId === 'string' ? raw.empresaId.slice(0, 128) : '',
    empresaNombre: String(raw.empresaNombre || '').trim().slice(0, 160),
    comercio: String(raw.comercio || '').trim().slice(0, 160),
    tipoComodinId: typeof raw.tipoComodinId === 'string' ? raw.tipoComodinId.slice(0, 64) : '',
    montoReintegrado: parseNullableNumber(raw.montoReintegrado),
    comprobanteUrl: safeUrl,
    observaciones: typeof raw.observaciones === 'string' ? raw.observaciones.slice(0, 600) : '',
    createdAtIso: typeof raw.createdAtIso === 'string' && raw.createdAtIso ? raw.createdAtIso : nowIso,
    updatedAtIso: typeof raw.updatedAtIso === 'string' && raw.updatedAtIso ? raw.updatedAtIso : nowIso,
  };
}
