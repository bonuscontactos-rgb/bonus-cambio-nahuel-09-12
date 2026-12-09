import type { Company } from '../types';
import type {
  CommercialDropdownConfig,
  CommercialDropdownOption,
  CommercialInteraction,
  CommercialRecord,
} from '../types/commercial';

export interface WhatsAppLinkResult {
  valid: boolean;
  digits: string;
  url: string;
  displayNormalized: string;
}

/**
 * Normalizes Argentine phone numbers (including Tucuman 381, AMBA 11, 0-prefix, 15-prefix, +54 / +549)
 * into international WhatsApp format (549XXXXXXXXXX) without auto-sending any message.
 */
export function normalizeArgentineWhatsApp(rawPhone?: string | null): WhatsAppLinkResult {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { valid: false, digits: '', url: '', displayNormalized: '' };
  }

  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return { valid: false, digits: '', url: '', displayNormalized: '' };
  }

  // Strip everything except digits
  let digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) {
    return { valid: false, digits: '', url: '', displayNormalized: '' };
  }

  // Strip international exit prefix 00 if present
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  // Already includes Argentina country code 54
  if (digits.startsWith('54')) {
    let rest = digits.slice(2);
    // Remove leading trunk 0 if mistakenly written (+54 0381...)
    if (rest.startsWith('0')) {
      rest = rest.slice(1);
    }

    if (rest.startsWith('9')) {
      // Remove accidental 15 after area code (e.g. 54 9 381 15 5551234 -> 12 digits after 9)
      const after9 = rest.slice(1);
      const cleaned = stripArgentine15(after9);
      if (cleaned.length === 10) {
        const finalDigits = `549${cleaned}`;
        return {
          valid: true,
          digits: finalDigits,
          url: `https://wa.me/${finalDigits}`,
          displayNormalized: `+${finalDigits}`,
        };
      }
      if (after9.length >= 10 && after9.length <= 11) {
        const finalDigits = `549${after9}`;
        return {
          valid: true,
          digits: finalDigits,
          url: `https://wa.me/${finalDigits}`,
          displayNormalized: `+${finalDigits}`,
        };
      }
    } else {
      // Missing mobile 9 (+54 381 5551234 or +54 381 15 5551234)
      const cleaned = stripArgentine15(rest);
      if (cleaned.length === 10) {
        const finalDigits = `549${cleaned}`;
        return {
          valid: true,
          digits: finalDigits,
          url: `https://wa.me/${finalDigits}`,
          displayNormalized: `+${finalDigits}`,
        };
      }
    }
  } else {
    // Local Argentine format without country code
    let local = digits;
    if (local.startsWith('0')) {
      local = local.slice(1);
    }
    local = stripArgentine15(local);

    if (local.length === 10) {
      const finalDigits = `549${local}`;
      return {
        valid: true,
        digits: finalDigits,
        url: `https://wa.me/${finalDigits}`,
        displayNormalized: `+${finalDigits}`,
      };
    }

    // Support already-valid international non-Argentine numbers with leading +
    if (trimmed.startsWith('+') && digits.length >= 10 && digits.length <= 15) {
      return {
        valid: true,
        digits,
        url: `https://wa.me/${digits}`,
        displayNormalized: `+${digits}`,
      };
    }
  }

  return { valid: false, digits: '', url: '', displayNormalized: '' };
}

/**
 * Strips Argentine mobile prefix "15" right after a 2-, 3-, or 4-digit area code
 * when total length is 12 digits (e.g., 11 15 44445555, 381 15 5551234, 3865 15 551234).
 */
function stripArgentine15(localDigits: string): string {
  if (localDigits.length !== 12) return localDigits;
  // 2-digit area code (11 Buenos Aires) + 15 + 8 digits
  if (localDigits.startsWith('1115')) {
    return `11${localDigits.slice(4)}`;
  }
  // 3-digit area code (e.g., 381 Tucuman, 351 Cordoba, 341 Rosario) + 15 + 7 digits
  if (localDigits.slice(3, 5) === '15') {
    return `${localDigits.slice(0, 3)}${localDigits.slice(5)}`;
  }
  // 4-digit area code (e.g., 3865 Concepcion, 3863 Monteros) + 15 + 6 digits
  if (localDigits.slice(4, 6) === '15') {
    return `${localDigits.slice(0, 4)}${localDigits.slice(6)}`;
  }
  return localDigits;
}

/**
 * Validates proposal links to prevent javascript:/data: injection.
 * Automatically prepends https:// when user pastes a bare domain like docs.google.com/...
 */
export function getSafeExternalUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/|$)/.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getArgentinaTodayYmd(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Tucuman',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

export function getArgentinaNowDateTimeLocal(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Tucuman',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  parts.forEach((p) => {
    map[p.type] = p.value;
  });
  const hour = map.hour === '24' ? '00' : map.hour || '09';
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute || '00'}`;
}

export function formatShortDateAr(ymd?: string | null): string {
  if (!ymd || typeof ymd !== 'string') return '—';
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return ymd;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatDateTimeAr(dateTimeLocal?: string | null): string {
  if (!dateTimeLocal || typeof dateTimeLocal !== 'string') return '—';
  const match = dateTimeLocal.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!match) return dateTimeLocal;
  return `${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]}`;
}

export function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function findOptionById(
  options: CommercialDropdownOption[],
  id: string | undefined
): CommercialDropdownOption | undefined {
  if (!id) return undefined;
  return options.find((o) => o.id === id);
}

export function findOptionByAutomationRole(
  options: CommercialDropdownOption[],
  role: 'activate' | 'reject'
): CommercialDropdownOption | undefined {
  return options.find((o) => o.automationRole === role);
}

export interface MergedCommercialRow {
  company: Company;
  record: CommercialRecord;
  interactionsCount: number;
  hasPersistedRecord: boolean;
}

/**
 * Builds a single, deduplicated commercial view model from the central `companies` array
 * plus the private `commercialRecords` map (1:1 by company.id).
 */
export function buildMergedCommercialRows(
  companies: Company[],
  records: CommercialRecord[],
  interactions: CommercialInteraction[],
  config: CommercialDropdownConfig
): MergedCommercialRow[] {
  const recordByCompanyId = new Map<string, CommercialRecord>();
  records.forEach((rec) => {
    if (rec.empresaId) {
      recordByCompanyId.set(rec.empresaId, rec);
    }
  });

  const interactionCountByCompany = new Map<string, number>();
  interactions.forEach((inter) => {
    interactionCountByCompany.set(
      inter.empresaId,
      (interactionCountByCompany.get(inter.empresaId) || 0) + 1
    );
  });

  const activateOptId = findOptionByAutomationRole(config.interesado, 'activate')?.id || 'si';
  const rejectOptId = findOptionByAutomationRole(config.interesado, 'reject')?.id || 'no';
  const defaultPendingInteresado =
    config.interesado.find((o) => o.id === 'en_revision')?.id ||
    config.interesado.find((o) => o.active && o.automationRole !== 'activate' && o.automationRole !== 'reject')?.id ||
    'en_revision';
  const defaultCallId =
    config.estadoLlamada.find((o) => o.id === 'pendiente')?.id ||
    config.estadoLlamada.find((o) => o.active)?.id ||
    'pendiente';
  const defaultOriginId =
    config.origenContacto.find((o) => o.id === 'prospeccion_individual')?.id ||
    config.origenContacto.find((o) => o.active)?.id ||
    'prospeccion_individual';

  const seenCompanyIds = new Set<string>();
  const rows: MergedCommercialRow[] = [];

  for (const company of companies) {
    if (seenCompanyIds.has(company.id)) continue;
    seenCompanyIds.add(company.id);

    const existing = recordByCompanyId.get(company.id);
    const interCount = interactionCountByCompany.get(company.id) || 0;

    // Skip archived records from active tracking unless they are reopened
    if (existing?.archivedFromTracking) continue;

    // Include if it is currently a Prospecto OR has prior commercial tracking/interactions
    const isManagedInCrm =
      company.estado === 'Prospecto' ||
      Boolean(existing && existing.hasCommercialTracking) ||
      interCount > 0;

    if (!isManagedInCrm) continue;

    if (existing) {
      rows.push({
        company,
        record: existing,
        interactionsCount: interCount,
        hasPersistedRecord: true,
      });
    } else {
      // Prospect created in EmpresasView without a CommercialRecord yet
      const inferredInteresado =
        company.estado === 'Activa'
          ? activateOptId
          : company.estado === 'Prospecto rechazada'
            ? rejectOptId
            : defaultPendingInteresado;

      const syntheticRecord: CommercialRecord = {
        id: company.id,
        empresaId: company.id,
        interesadoId: inferredInteresado,
        estadoLlamadaId: defaultCallId,
        segundoContacto: '',
        segundoTelefono: '',
        detalles: '',
        fechaContactoInicial: '',
        fechaUltimoContacto: '',
        fechaProximoSeguimiento: '',
        origenContactoId: defaultOriginId,
        eventoReferencia: '',
        fechaCambioEstado: '',
        ultimoUsuarioCambioEstado: '',
        hasCommercialTracking: true,
        archivedFromTracking: false,
        reopenedAt: '',
        createdAtIso: '',
        updatedAtIso: '',
      };

      rows.push({
        company,
        record: syntheticRecord,
        interactionsCount: interCount,
        hasPersistedRecord: false,
      });
    }
  }

  return rows;
}

export interface CommercialSummaryKpis {
  totalGestionadas: number;
  prospectosPendientes: number;
  interesadoSi: number;
  interesadoNo: number;
  enRevision: number;
  sinRetorno: number;
  seEncargaRamiro: number;
  llamadasPendientes: number;
  llamadasRealizadas: number;
  noContesta: number;
  convertidasActivas: number;
  prospectosRechazados: number;
  seguimientosProximos: number;
  seguimientosVencidos: number;
}

/**
 * Computes deduplicated KPIs where each company is counted at most once per metric.
 */
export function computeCommercialSummaryKpis(
  rows: MergedCommercialRow[],
  config: CommercialDropdownConfig,
  todayYmd: string = getArgentinaTodayYmd()
): CommercialSummaryKpis {
  const uniqueMap = new Map<string, MergedCommercialRow>();
  rows.forEach((row) => {
    if (!uniqueMap.has(row.company.id)) {
      uniqueMap.set(row.company.id, row);
    }
  });

  const uniqueRows = Array.from(uniqueMap.values());
  const activateIds = new Set(
    config.interesado.filter((o) => o.automationRole === 'activate' || o.id === 'si').map((o) => o.id)
  );
  const rejectIds = new Set(
    config.interesado.filter((o) => o.automationRole === 'reject' || o.id === 'no').map((o) => o.id)
  );

  const upcomingCutoff = addDaysToYmd(todayYmd, 7);

  let prospectosPendientes = 0;
  let interesadoSi = 0;
  let interesadoNo = 0;
  let enRevision = 0;
  let sinRetorno = 0;
  let seEncargaRamiro = 0;
  let llamadasPendientes = 0;
  let llamadasRealizadas = 0;
  let noContesta = 0;
  let convertidasActivas = 0;
  let prospectosRechazados = 0;
  let seguimientosProximos = 0;
  let seguimientosVencidos = 0;

  for (const { company, record } of uniqueRows) {
    if (company.estado === 'Prospecto') prospectosPendientes += 1;
    if (company.estado === 'Activa') convertidasActivas += 1;
    if (company.estado === 'Prospecto rechazada') prospectosRechazados += 1;

    if (activateIds.has(record.interesadoId)) interesadoSi += 1;
    else if (rejectIds.has(record.interesadoId)) interesadoNo += 1;
    else if (record.interesadoId === 'en_revision') enRevision += 1;
    else if (record.interesadoId === 'sin_retorno') sinRetorno += 1;
    else if (record.interesadoId === 'se_encarga_ramiro') seEncargaRamiro += 1;

    if (record.estadoLlamadaId === 'pendiente') llamadasPendientes += 1;
    else if (record.estadoLlamadaId === 'llamada_realizada') llamadasRealizadas += 1;
    else if (record.estadoLlamadaId === 'no_contesta') noContesta += 1;

    // Follow-ups (next 7 days inclusive = próximos; strictly before today = vencidos) on active prospects
    if (company.estado === 'Prospecto' && record.fechaProximoSeguimiento) {
      if (record.fechaProximoSeguimiento < todayYmd) {
        seguimientosVencidos += 1;
      } else if (record.fechaProximoSeguimiento <= upcomingCutoff) {
        seguimientosProximos += 1;
      }
    }
  }

  return {
    totalGestionadas: uniqueRows.length,
    prospectosPendientes,
    interesadoSi,
    interesadoNo,
    enRevision,
    sinRetorno,
    seEncargaRamiro,
    llamadasPendientes,
    llamadasRealizadas,
    noContesta,
    convertidasActivas,
    prospectosRechazados,
    seguimientosProximos,
    seguimientosVencidos,
  };
}
