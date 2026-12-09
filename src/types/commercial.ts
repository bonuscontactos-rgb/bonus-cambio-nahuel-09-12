import type { TeamMember } from './index';

export type CommercialAutomationRole = 'none' | 'activate' | 'reject';

export interface CommercialDropdownOption {
  id: string;
  label: string;
  bgColor: string;
  textColor: string;
  order: number;
  active: boolean;
  automationRole?: CommercialAutomationRole;
  countsAsEffectiveContact?: boolean;
}

export type CommercialDropdownKey =
  | 'interesado'
  | 'estadoLlamada'
  | 'origenContacto'
  | 'tipoInteraccion';

export interface CommercialDropdownConfig {
  interesado: CommercialDropdownOption[];
  estadoLlamada: CommercialDropdownOption[];
  origenContacto: CommercialDropdownOption[];
  tipoInteraccion: CommercialDropdownOption[];
  updatedAt: string;
}

export interface CommercialRecord {
  id: string; // matches Company.id (1:1 with central base)
  empresaId: string; // matches Company.id
  interesadoId: string;
  estadoLlamadaId: string;
  segundoContacto: string;
  segundoTelefono: string;
  detalles: string;
  fechaContactoInicial: string; // YYYY-MM-DD
  fechaUltimoContacto: string; // YYYY-MM-DD
  fechaProximoSeguimiento: string; // YYYY-MM-DD
  origenContactoId: string;
  eventoReferencia: string;
  fechaCambioEstado?: string; // YYYY-MM-DD
  ultimoUsuarioCambioEstado?: string;
  hasCommercialTracking: boolean;
  archivedFromTracking?: boolean;
  reopenedAt?: string; // YYYY-MM-DD
  createdAtIso: string;
  updatedAtIso: string;
}

export interface CommercialInteraction {
  id: string;
  empresaId: string;
  fechaHora: string; // YYYY-MM-DDTHH:mm
  usuario: TeamMember;
  tipoInteraccionId: string;
  personaContactada: string;
  comentario: string;
  esContactoEfectivo: boolean;
  esCambioEstado?: boolean;
}

export const COMMERCIAL_AUTHORIZED_MEMBERS: TeamMember[] = ['Ramiro', 'Miguel'];

export function canAccessCommercialModule(member: TeamMember | null | undefined): boolean {
  return member === 'Ramiro' || member === 'Miguel';
}

export const DEFAULT_INTERESADO_OPTIONS: CommercialDropdownOption[] = [
  {
    id: 'si',
    label: 'Sí',
    bgColor: '#DCFCE7',
    textColor: '#166534',
    order: 0,
    active: true,
    automationRole: 'activate',
  },
  {
    id: 'no',
    label: 'No',
    bgColor: '#FEE2E2',
    textColor: '#991B1B',
    order: 1,
    active: true,
    automationRole: 'reject',
  },
  {
    id: 'en_revision',
    label: 'En revisión',
    bgColor: '#FEF3C7',
    textColor: '#92400E',
    order: 2,
    active: true,
    automationRole: 'none',
  },
  {
    id: 'sin_retorno',
    label: 'Sin retorno',
    bgColor: '#E5E7EB',
    textColor: '#374151',
    order: 3,
    active: true,
    automationRole: 'none',
  },
  {
    id: 'se_encarga_ramiro',
    label: 'Se encarga Ramiro',
    bgColor: '#DBEAFE',
    textColor: '#1E40AF',
    order: 4,
    active: true,
    automationRole: 'none',
  },
];

export const DEFAULT_ESTADO_LLAMADA_OPTIONS: CommercialDropdownOption[] = [
  {
    id: 'pendiente',
    label: 'Pendiente',
    bgColor: '#FEF3C7',
    textColor: '#92400E',
    order: 0,
    active: true,
  },
  {
    id: 'llamada_realizada',
    label: 'Llamada realizada',
    bgColor: '#DCFCE7',
    textColor: '#166534',
    order: 1,
    active: true,
  },
  {
    id: 'no_contesta',
    label: 'No contesta / Corta',
    bgColor: '#FEE2E2',
    textColor: '#991B1B',
    order: 2,
    active: true,
  },
];

export const DEFAULT_ORIGEN_CONTACTO_OPTIONS: CommercialDropdownOption[] = [
  {
    id: 'evento_ronda',
    label: 'Evento / Ronda de negocios',
    bgColor: '#EDE9FE',
    textColor: '#5B21B6',
    order: 0,
    active: true,
  },
  {
    id: 'prospeccion_individual',
    label: 'Prospección individual',
    bgColor: '#E0F2FE',
    textColor: '#075985',
    order: 1,
    active: true,
  },
  {
    id: 'contacto_entrante',
    label: 'Contacto entrante',
    bgColor: '#DCFCE7',
    textColor: '#166534',
    order: 2,
    active: true,
  },
  {
    id: 'referido',
    label: 'Referido',
    bgColor: '#FEF3C7',
    textColor: '#92400E',
    order: 3,
    active: true,
  },
  {
    id: 'otros',
    label: 'Otros',
    bgColor: '#E5E7EB',
    textColor: '#374151',
    order: 4,
    active: true,
  },
];

export const DEFAULT_TIPO_INTERACCION_OPTIONS: CommercialDropdownOption[] = [
  {
    id: 'llamada',
    label: 'Llamada telefónica',
    bgColor: '#DBEAFE',
    textColor: '#1E40AF',
    order: 0,
    active: true,
    countsAsEffectiveContact: true,
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    bgColor: '#DCFCE7',
    textColor: '#166534',
    order: 1,
    active: true,
    countsAsEffectiveContact: true,
  },
  {
    id: 'correo',
    label: 'Correo electrónico',
    bgColor: '#F3E8FF',
    textColor: '#6B21A8',
    order: 2,
    active: true,
    countsAsEffectiveContact: true,
  },
  {
    id: 'reunion_presencial',
    label: 'Reunión presencial',
    bgColor: '#FEF3C7',
    textColor: '#92400E',
    order: 3,
    active: true,
    countsAsEffectiveContact: true,
  },
  {
    id: 'reunion_virtual',
    label: 'Reunión virtual',
    bgColor: '#E0E7FF',
    textColor: '#3730A3',
    order: 4,
    active: true,
    countsAsEffectiveContact: true,
  },
  {
    id: 'envio_propuesta',
    label: 'Envío de propuesta',
    bgColor: '#FFEDD5',
    textColor: '#9A3412',
    order: 5,
    active: true,
    countsAsEffectiveContact: true,
  },
  {
    id: 'visita_comercial',
    label: 'Visita comercial',
    bgColor: '#CCFBF1',
    textColor: '#115E59',
    order: 6,
    active: true,
    countsAsEffectiveContact: true,
  },
  {
    id: 'otros',
    label: 'Otros',
    bgColor: '#E5E7EB',
    textColor: '#374151',
    order: 7,
    active: true,
    countsAsEffectiveContact: true,
  },
];

export function createDefaultCommercialConfig(): CommercialDropdownConfig {
  return {
    interesado: DEFAULT_INTERESADO_OPTIONS.map((o) => ({ ...o })),
    estadoLlamada: DEFAULT_ESTADO_LLAMADA_OPTIONS.map((o) => ({ ...o })),
    origenContacto: DEFAULT_ORIGEN_CONTACTO_OPTIONS.map((o) => ({ ...o })),
    tipoInteraccion: DEFAULT_TIPO_INTERACCION_OPTIONS.map((o) => ({ ...o })),
    updatedAt: '',
  };
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return fallback;
}

function normalizeOptionsList(
  raw: unknown,
  fallback: CommercialDropdownOption[]
): CommercialDropdownOption[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return fallback.map((o) => ({ ...o }));
  }
  const seen = new Set<string>();
  const normalized: CommercialDropdownOption[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Partial<CommercialDropdownOption>;
    const cleanId =
      typeof obj.id === 'string'
        ? obj.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
        : '';
    if (!cleanId || seen.has(cleanId)) return;
    seen.add(cleanId);
    const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 80) : cleanId;
    const baseMatch = fallback.find((f) => f.id === cleanId);
    const automationRole: CommercialAutomationRole | undefined =
      obj.automationRole === 'activate' || obj.automationRole === 'reject' || obj.automationRole === 'none'
        ? obj.automationRole
        : baseMatch?.automationRole;

    normalized.push({
      id: cleanId,
      label,
      bgColor: sanitizeHexColor(obj.bgColor, baseMatch?.bgColor ?? '#E5E7EB'),
      textColor: sanitizeHexColor(obj.textColor, baseMatch?.textColor ?? '#374151'),
      order: typeof obj.order === 'number' && Number.isFinite(obj.order) ? obj.order : idx,
      active: typeof obj.active === 'boolean' ? obj.active : true,
      ...(automationRole !== undefined ? { automationRole } : {}),
      ...(typeof obj.countsAsEffectiveContact === 'boolean'
        ? { countsAsEffectiveContact: obj.countsAsEffectiveContact }
        : baseMatch?.countsAsEffectiveContact !== undefined
          ? { countsAsEffectiveContact: baseMatch.countsAsEffectiveContact }
          : {}),
    });
  });

  if (normalized.length === 0) {
    return fallback.map((o) => ({ ...o }));
  }

  return normalized
    .sort((a, b) => a.order - b.order)
    .map((opt, idx) => ({ ...opt, order: idx }));
}

export function normalizeCommercialConfig(
  raw?: Partial<CommercialDropdownConfig> | null
): CommercialDropdownConfig {
  const defaults = createDefaultCommercialConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  return {
    interesado: normalizeOptionsList(raw.interesado, defaults.interesado),
    estadoLlamada: normalizeOptionsList(raw.estadoLlamada, defaults.estadoLlamada),
    origenContacto: normalizeOptionsList(raw.origenContacto, defaults.origenContacto),
    tipoInteraccion: normalizeOptionsList(raw.tipoInteraccion, defaults.tipoInteraccion),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 40) : '',
  };
}

export function normalizeCommercialRecord(
  raw: Partial<CommercialRecord> | null | undefined
): CommercialRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const empresaId = typeof raw.empresaId === 'string' && raw.empresaId.trim()
    ? raw.empresaId.trim()
    : typeof raw.id === 'string'
      ? raw.id.trim()
      : '';
  if (!empresaId) return null;
  const nowIso = new Date().toISOString();
  return {
    id: empresaId,
    empresaId,
    interesadoId: typeof raw.interesadoId === 'string' && raw.interesadoId.trim() ? raw.interesadoId.trim() : 'en_revision',
    estadoLlamadaId:
      typeof raw.estadoLlamadaId === 'string' && raw.estadoLlamadaId.trim()
        ? raw.estadoLlamadaId.trim()
        : 'pendiente',
    segundoContacto: typeof raw.segundoContacto === 'string' ? raw.segundoContacto : '',
    segundoTelefono: typeof raw.segundoTelefono === 'string' ? raw.segundoTelefono : '',
    detalles: typeof raw.detalles === 'string' ? raw.detalles : '',
    fechaContactoInicial: typeof raw.fechaContactoInicial === 'string' ? raw.fechaContactoInicial : '',
    fechaUltimoContacto: typeof raw.fechaUltimoContacto === 'string' ? raw.fechaUltimoContacto : '',
    fechaProximoSeguimiento:
      typeof raw.fechaProximoSeguimiento === 'string' ? raw.fechaProximoSeguimiento : '',
    origenContactoId:
      typeof raw.origenContactoId === 'string' && raw.origenContactoId.trim()
        ? raw.origenContactoId.trim()
        : 'prospeccion_individual',
    eventoReferencia: typeof raw.eventoReferencia === 'string' ? raw.eventoReferencia : '',
    fechaCambioEstado: typeof raw.fechaCambioEstado === 'string' ? raw.fechaCambioEstado : '',
    ultimoUsuarioCambioEstado:
      typeof raw.ultimoUsuarioCambioEstado === 'string' ? raw.ultimoUsuarioCambioEstado : '',
    hasCommercialTracking:
      typeof raw.hasCommercialTracking === 'boolean' ? raw.hasCommercialTracking : true,
    archivedFromTracking: Boolean(raw.archivedFromTracking),
    reopenedAt: typeof raw.reopenedAt === 'string' ? raw.reopenedAt : '',
    createdAtIso: typeof raw.createdAtIso === 'string' && raw.createdAtIso ? raw.createdAtIso : nowIso,
    updatedAtIso: typeof raw.updatedAtIso === 'string' && raw.updatedAtIso ? raw.updatedAtIso : nowIso,
  };
}

export function normalizeCommercialInteraction(
  raw: Partial<CommercialInteraction> | null | undefined
): CommercialInteraction | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  const empresaId = typeof raw.empresaId === 'string' && raw.empresaId.trim() ? raw.empresaId.trim() : '';
  if (!id || !empresaId) return null;
  const usuario: TeamMember =
    raw.usuario === 'Ramiro' || raw.usuario === 'Miguel' ? raw.usuario : 'Miguel';
  return {
    id,
    empresaId,
    fechaHora:
      typeof raw.fechaHora === 'string' && raw.fechaHora.trim()
        ? raw.fechaHora.trim()
        : new Date().toISOString().slice(0, 16),
    usuario,
    tipoInteraccionId:
      typeof raw.tipoInteraccionId === 'string' && raw.tipoInteraccionId.trim()
        ? raw.tipoInteraccionId.trim()
        : 'llamada',
    personaContactada: typeof raw.personaContactada === 'string' ? raw.personaContactada : '',
    comentario: typeof raw.comentario === 'string' ? raw.comentario : '',
    esContactoEfectivo:
      typeof raw.esContactoEfectivo === 'boolean' ? raw.esContactoEfectivo : true,
    esCambioEstado: Boolean(raw.esCambioEstado),
  };
}
