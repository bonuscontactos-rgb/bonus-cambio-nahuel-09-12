import * as XLSX from 'xlsx';
import type {
  ConsolidatedReintegroRecord,
  ReintegroDropdownKey,
  ReintegroDropdownOption,
  ReintegroOptionSemantic,
  ReintegroProgram,
  ReintegroRequest,
  ReintegrosConfig,
  ReintegroTemplateKey,
} from '../types/reintegros';
import { REINTEGRO_PROGRAM_META } from '../types/reintegros';
import {
  formatDateTimeAr,
  formatShortDateAr,
  getArgentinaTodayYmd,
  getSafeExternalUrl,
  normalizeArgentineWhatsApp,
} from './commercialHelpers';

export const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export function formatArsAmount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Sin importe';
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatPlainNumberAr(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return new Intl.NumberFormat('es-AR', {
    maximumFractionDigits: 2,
  }).format(value);
}

export function getProgramDropdownKeys(program: ReintegroProgram): {
  revision: ReintegroDropdownKey;
  transferencia: ReintegroDropdownKey;
  comprobante: ReintegroDropdownKey;
  operacion: ReintegroDropdownKey;
} {
  if (program === 'promo_duplica') {
    return {
      revision: 'promoRevision',
      transferencia: 'promoTransferencia',
      comprobante: 'promoComprobante',
      operacion: 'promoOperacion',
    };
  }
  if (program === 'comodin') {
    return {
      revision: 'comodinRevision',
      transferencia: 'comodinTransferencia',
      comprobante: 'comodinComprobante',
      operacion: 'comodinOperacion',
    };
  }
  return {
    revision: 'magoyaRevision',
    transferencia: 'magoyaTransferencia',
    comprobante: 'magoyaComprobante',
    operacion: 'magoyaOperacion',
  };
}

export function findReintegroOption(
  options: ReintegroDropdownOption[],
  id?: string | null
): ReintegroDropdownOption | undefined {
  if (!id) return undefined;
  return options.find((o) => o.id === id);
}

export function hasSemantic(
  options: ReintegroDropdownOption[],
  id: string | undefined | null,
  semantic: ReintegroOptionSemantic
): boolean {
  const opt = findReintegroOption(options, id);
  return opt?.semantic === semantic;
}

export function findOptionIdBySemantic(
  options: ReintegroDropdownOption[],
  semantic: ReintegroOptionSemantic,
  fallbackId: string
): string {
  return options.find((o) => o.semantic === semantic)?.id || fallbackId;
}

export function isRequestClosed(req: ReintegroRequest, config: ReintegrosConfig): boolean {
  const keys = getProgramDropdownKeys(req.program);
  return hasSemantic(config.dropdowns[keys.operacion], req.estadoOperacionId, 'closed');
}

export function isRequestPending(req: ReintegroRequest, config: ReintegrosConfig): boolean {
  return !req.deletedAt && !isRequestClosed(req, config);
}

export function isTransferCompleted(req: ReintegroRequest, config: ReintegrosConfig): boolean {
  const keys = getProgramDropdownKeys(req.program);
  return hasSemantic(config.dropdowns[keys.transferencia], req.transferenciaId, 'transferred');
}

export function isReceiptLoaded(req: ReintegroRequest, config: ReintegrosConfig): boolean {
  const keys = getProgramDropdownKeys(req.program);
  return hasSemantic(config.dropdowns[keys.comprobante], req.controlComprobanteId, 'receipt_loaded');
}

export function isReceiptNotApplicable(req: ReintegroRequest, config: ReintegrosConfig): boolean {
  const keys = getProgramDropdownKeys(req.program);
  return hasSemantic(config.dropdowns[keys.comprobante], req.controlComprobanteId, 'receipt_na');
}

export function isRequestRejected(req: ReintegroRequest, config: ReintegrosConfig): boolean {
  const keys = getProgramDropdownKeys(req.program);
  return (
    hasSemantic(config.dropdowns[keys.revision], req.estadoRevisionId, 'rejected') ||
    hasSemantic(config.dropdowns[keys.transferencia], req.transferenciaId, 'rejected') ||
    (req.program === 'comodin' &&
      hasSemantic(config.dropdowns.comodinCorresponde, req.correspondeId, 'comodin_no'))
  );
}

/**
 * Promo Duplica assistive calculation:
 * Computes habitual commerce discount on original purchase amount capped at configurable tope.
 * NEVER overwrites montoSolicitado automatically.
 */
export interface PromoDuplicaCalcResult {
  canCalculate: boolean;
  rawDiscountAmount: number | null;
  suggestedReintegro: number | null;
  cappedByTope: boolean;
  differenceVsRequested: number | null;
  hasMismatchWarning: boolean;
}

export function calculatePromoDuplicaAssist(
  montoCompra: number | null | undefined,
  porcentajeDescuento: number | null | undefined,
  montoSolicitado: number | null | undefined,
  topePromoDuplica: number
): PromoDuplicaCalcResult {
  if (
    typeof montoCompra !== 'number' ||
    !Number.isFinite(montoCompra) ||
    montoCompra <= 0 ||
    typeof porcentajeDescuento !== 'number' ||
    !Number.isFinite(porcentajeDescuento) ||
    porcentajeDescuento <= 0
  ) {
    return {
      canCalculate: false,
      rawDiscountAmount: null,
      suggestedReintegro: null,
      cappedByTope: false,
      differenceVsRequested: null,
      hasMismatchWarning: false,
    };
  }

  const rawDiscountAmount = Math.round(montoCompra * (porcentajeDescuento / 100));
  const safeTope = Math.max(0, Number(topePromoDuplica) || 0);
  const cappedByTope = safeTope > 0 && rawDiscountAmount > safeTope;
  const suggestedReintegro = cappedByTope ? safeTope : rawDiscountAmount;

  const differenceVsRequested =
    typeof montoSolicitado === 'number' && Number.isFinite(montoSolicitado)
      ? Math.round(montoSolicitado - suggestedReintegro)
      : null;

  const hasMismatchWarning =
    differenceVsRequested !== null && Math.abs(differenceVsRequested) >= 1;

  return {
    canCalculate: true,
    rawDiscountAmount,
    suggestedReintegro,
    cappedByTope,
    differenceVsRequested,
    hasMismatchWarning,
  };
}

/**
 * Comodines operational validation banner & WhatsApp-to-Ramiro gate.
 */
export function getComodinValidationStatus(
  correspondeId: string | undefined,
  config: ReintegrosConfig
): { code: 'pendiente' | 'habilitar' | 'no_corresponde'; label: string } {
  if (hasSemantic(config.dropdowns.comodinCorresponde, correspondeId, 'comodin_yes')) {
    return { code: 'habilitar', label: 'Habilitar comodín' };
  }
  if (hasSemantic(config.dropdowns.comodinCorresponde, correspondeId, 'comodin_no')) {
    return { code: 'no_corresponde', label: 'No corresponde' };
  }
  return { code: 'pendiente', label: 'Pendiente de validación' };
}

export function canSendComodinToRamiro(
  req: ReintegroRequest,
  config: ReintegrosConfig
): { allowed: boolean; reason: string } {
  if (req.program !== 'comodin') return { allowed: true, reason: '' };
  const status = getComodinValidationStatus(req.correspondeId, config);
  if (status.code !== 'habilitar') {
    return {
      allowed: false,
      reason: 'Primero debés validar que el comodín corresponde (¿Corresponde? = Sí).',
    };
  }
  if (
    typeof req.montoValidado !== 'number' ||
    !Number.isFinite(req.montoValidado) ||
    req.montoValidado <= 0
  ) {
    return {
      allowed: false,
      reason:
        'Ingresá expresamente un Monto final validado numérico antes de enviar a Ramiro (no se usa automáticamente el monto solicitado).',
    };
  }
  return { allowed: true, reason: '' };
}

/**
 * Evaluates whether a request can be closed with economic consolidation vs closed without refund.
 */
export interface CloseValidationResult {
  canCloseWithRefund: boolean;
  canCloseWithoutRefund: boolean;
  missingForRefund: string[];
  hasReceiptException: boolean;
}

export function evaluateManualClose(
  req: ReintegroRequest,
  config: ReintegrosConfig
): CloseValidationResult {
  const transferred = isTransferCompleted(req, config);
  const validAmount =
    typeof req.montoReintegrado === 'number' &&
    Number.isFinite(req.montoReintegrado) &&
    req.montoReintegrado > 0;
  const hasTransferDate = /^\d{4}-\d{2}-\d{2}$/.test(req.fechaTransferencia || '');
  const hasReceiptFileOrState =
    Boolean(req.comprobanteFile?.url || req.comprobanteFile?.dataUrl) ||
    isReceiptLoaded(req, config);
  const hasReceiptException = Boolean(req.excepcionComprobanteMotivo?.trim());

  const missingForRefund: string[] = [];
  if (!transferred) {
    missingForRefund.push('La transferencia debe estar marcada como realizada (Sí).');
  }
  if (!validAmount) {
    missingForRefund.push('Debe registrarse un monto efectivamente reintegrado mayor a $0.');
  }
  if (!hasTransferDate) {
    missingForRefund.push('Debe indicarse la fecha efectiva de transferencia.');
  }
  if (!hasReceiptFileOrState && !hasReceiptException) {
    missingForRefund.push(
      'Cargá el comprobante (o marcalo como Recibido y cargado), o registrá una excepción expresa.'
    );
  }

  return {
    canCloseWithRefund: missingForRefund.length === 0,
    canCloseWithoutRefund: !transferred,
    missingForRefund,
    hasReceiptException,
  };
}

/**
 * Builds the 1:1 consolidated record for a manually closed request with refund.
 */
export function buildConsolidatedFromRequest(
  req: ReintegroRequest
): ConsolidatedReintegroRecord {
  const fechaSolicitud = req.fechaHoraSolicitud ? req.fechaHoraSolicitud.slice(0, 10) : '';
  const fechaTransferencia = req.fechaTransferencia || '';
  const mes = /^\d{4}-\d{2}/.test(fechaTransferencia)
    ? fechaTransferencia.slice(0, 7)
    : /^\d{4}-\d{2}/.test(fechaSolicitud)
      ? fechaSolicitud.slice(0, 7)
      : getArgentinaTodayYmd().slice(0, 7);

  const nowIso = new Date().toISOString();
  return {
    id: `cons_${req.id}`,
    requestId: req.id,
    origin: 'nexus_cierre',
    program: req.program,
    fechaSolicitud,
    fechaTransferencia,
    mes,
    nombreUsuario: req.nombreApellido || 'Sin nombre',
    empresaId: req.empresaId || '',
    empresaNombre: req.empresaNombre || '',
    comercio: req.comercio || '',
    tipoComodinId: req.program === 'comodin' ? req.tipoComodinId || '' : '',
    montoReintegrado: req.montoReintegrado,
    comprobanteUrl: req.comprobanteFile?.url || '',
    observaciones: req.observacionRamiro || req.observacionMiguel || '',
    createdAtIso: req.closedAtIso || nowIso,
    updatedAtIso: nowIso,
  };
}

/**
 * WhatsApp template rendering — automatically omits lines whose optional placeholders are empty.
 */
export function getTemplateKeyForTarget(
  program: ReintegroProgram,
  target: 'ramiro' | 'usuario'
): ReintegroTemplateKey {
  if (program === 'promo_duplica') {
    return target === 'ramiro' ? 'promoRamiro' : 'promoUsuario';
  }
  if (program === 'comodin') {
    return target === 'ramiro' ? 'comodinRamiro' : 'comodinUsuario';
  }
  return target === 'ramiro' ? 'magoyaRamiro' : 'magoyaUsuario';
}

export function renderReintegroWhatsAppMessage(
  template: string,
  req: ReintegroRequest,
  config: ReintegrosConfig
): string {
  const tipoUsuarioLabel =
    findReintegroOption(config.dropdowns.tiposUsuario, req.tipoUsuarioId)?.label ||
    req.tipoUsuarioId ||
    '';
  const estadoTicketLabel = req.estadoTicketId
    ? findReintegroOption(config.dropdowns.estadoTicket, req.estadoTicketId)?.label || ''
    : '';
  const tipoComodinLabel = req.tipoComodinId
    ? findReintegroOption(config.dropdowns.tiposComodin, req.tipoComodinId)?.label ||
      req.tipoComodinId
    : '';

  const effectiveValidated =
    req.program === 'comodin'
      ? req.montoValidado
      : req.montoValidado ?? req.montoReintegrado ?? req.montoSolicitado;

  const effectiveReintegrado = req.montoReintegrado ?? req.montoValidado ?? req.montoSolicitado;

  const ticketLink = req.ticketFile?.url ? getSafeExternalUrl(req.ticketFile.url) || '' : '';

  const values: Record<string, string> = {
    fechaSolicitud: req.fechaHoraSolicitud ? formatDateTimeAr(req.fechaHoraSolicitud) : '',
    nombre: req.nombreApellido.trim(),
    dni: req.dni.trim(),
    alias: req.alias.trim(),
    tipoUsuario: tipoUsuarioLabel.trim(),
    empresa: req.empresaNombre.trim(),
    estadoTicket: estadoTicketLabel.trim(),
    comercio: req.comercio.trim(),
    domicilio: req.domicilioComercio.trim(),
    montoCompra: formatPlainNumberAr(req.montoCompra),
    montoSolicitado: formatPlainNumberAr(req.montoSolicitado),
    porcentajeDescuento:
      typeof req.porcentajeDescuento === 'number' && Number.isFinite(req.porcentajeDescuento)
        ? String(req.porcentajeDescuento)
        : '',
    montoFinalCompra: formatPlainNumberAr(req.montoFinalCompra),
    montoValidado: formatPlainNumberAr(effectiveValidated),
    montoReintegrado: formatPlainNumberAr(effectiveReintegrado),
    motivoReclamo: (req.motivoReclamo || '').trim(),
    observacionMiguel: req.observacionMiguel.trim(),
    tipoComodin: tipoComodinLabel.trim(),
    linkTicket: ticketLink,
  };

  const lines = template.split('\n');
  const renderedLines: string[] = [];

  for (const line of lines) {
    const tokens = line.match(/\{([a-zA-Z0-9_]+)\}/g);
    if (!tokens) {
      renderedLines.push(line);
      continue;
    }

    // If every placeholder on this line has an empty value, omit the whole line automatically
    const allEmpty = tokens.every((tok) => {
      const key = tok.slice(1, -1);
      return !(values[key] && values[key].length > 0);
    });
    if (allEmpty) {
      continue;
    }

    const replaced = line.replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, key: string) => {
      return values[key] ?? '';
    });
    renderedLines.push(replaced);
  }

  // Collapse consecutive blank lines to max 1 blank line
  return renderedLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function buildWhatsAppUrlWithMessage(
  rawPhone: string | undefined | null,
  message: string
): { valid: boolean; url: string; displayNormalized: string } {
  const norm = normalizeArgentineWhatsApp(rawPhone);
  if (!norm.valid) {
    return { valid: false, url: '', displayNormalized: '' };
  }
  const encoded = encodeURIComponent(message);
  return {
    valid: true,
    url: `${norm.url}?text=${encoded}`,
    displayNormalized: norm.displayNormalized,
  };
}

/**
 * Google Drive safe preview & file validation helpers.
 */
export function extractGoogleDriveFileId(url: string): string | null {
  const safe = getSafeExternalUrl(url);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    if (!parsed.hostname.includes('drive.google.com')) return null;
    const matchPath = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (matchPath?.[1]) return matchPath[1];
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam)) return idParam;
    return null;
  } catch {
    return null;
  }
}

export function getPreviewableImageUrl(
  file?: { url?: string; dataUrl?: string; mimeType?: string } | null
): string | null {
  if (!file) return null;
  if (file.dataUrl && file.dataUrl.startsWith('data:image/')) {
    return file.dataUrl;
  }
  if (file.url) {
    const safe = getSafeExternalUrl(file.url);
    if (!safe) return null;
    const driveId = extractGoogleDriveFileId(safe);
    if (driveId) {
      return `https://drive.google.com/thumbnail?id=${driveId}&sz=w1000`;
    }
    if (/\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(safe)) {
      return safe;
    }
  }
  return null;
}

export function validateAttachmentFile(file: File): { valid: boolean; error?: string } {
  const allowedTypes = [
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/webp',
    'image/gif',
    'application/pdf',
  ];
  if (!allowedTypes.includes(file.type)) {
    return {
      valid: false,
      error: 'Solo se permiten imágenes (PNG, JPG, WEBP, GIF) o archivos PDF.',
    };
  }
  const maxBytes = 4 * 1024 * 1024; // 4 MB
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: 'El archivo supera el límite máximo de 4 MB.',
    };
  }
  return { valid: true };
}

/**
 * Duplicate detection:
 * - Exact externalSourceId => auto-prevent repeated sync/import.
 * - Possible user duplicate => matches DNI + (date or commerce or amount or ticket) within same program.
 */
export interface DuplicateMatch {
  existingId: string;
  existingName: string;
  existingDate: string;
  existingCommerce: string;
  existingAmount: number | null;
  reasons: string[];
}

export function findPossibleDuplicateRequests(
  candidate: {
    id?: string;
    program: ReintegroProgram;
    dni: string;
    fechaHoraSolicitud: string;
    comercio: string;
    montoSolicitado: number | null;
    ticketUrl?: string;
  },
  existing: ReintegroRequest[]
): DuplicateMatch[] {
  const cleanDni = candidate.dni.replace(/\D/g, '');
  const candDate = candidate.fechaHoraSolicitud.slice(0, 10);
  const candCommerce = candidate.comercio.trim().toLowerCase();
  const candTicket = (candidate.ticketUrl || '').trim().toLowerCase();

  const matches: DuplicateMatch[] = [];

  for (const item of existing) {
    if (item.deletedAt) continue;
    if (candidate.id && item.id === candidate.id) continue;
    if (item.program !== candidate.program) continue;

    const itemDni = item.dni.replace(/\D/g, '');
    const sameDni = Boolean(cleanDni && itemDni && cleanDni === itemDni);
    const sameTicket = Boolean(
      candTicket && item.ticketFile?.url && item.ticketFile.url.trim().toLowerCase() === candTicket
    );

    if (!sameDni && !sameTicket) continue;

    const reasons: string[] = [];
    if (sameDni) reasons.push(`Mismo DNI (${item.dni})`);
    if (sameTicket) reasons.push('Mismo enlace de ticket');

    const itemDate = item.fechaHoraSolicitud.slice(0, 10);
    if (candDate && itemDate && candDate === itemDate) {
      reasons.push(`Misma fecha (${formatShortDateAr(itemDate)})`);
    }
    if (candCommerce && item.comercio.trim().toLowerCase() === candCommerce) {
      reasons.push(`Mismo comercio (${item.comercio})`);
    }
    if (
      candidate.montoSolicitado !== null &&
      item.montoSolicitado !== null &&
      Math.abs(candidate.montoSolicitado - item.montoSolicitado) < 1
    ) {
      reasons.push(`Mismo importe (${formatArsAmount(item.montoSolicitado)})`);
    }

    // Require at least 2 signals (or identical ticket link) to avoid flagging unrelated requests by same user
    if (sameTicket || reasons.length >= 2) {
      matches.push({
        existingId: item.id,
        existingName: item.nombreApellido,
        existingDate: itemDate,
        existingCommerce: item.comercio,
        existingAmount: item.montoSolicitado,
        reasons,
      });
    }
  }

  return matches;
}

/**
 * Date criterion helpers & Summaries (Monthly, Annual, Custom Query).
 */
export type SummaryDateCriterion = 'solicitud' | 'transferencia';

export function getRecordCriterionDate(
  rec: ConsolidatedReintegroRecord,
  criterion: SummaryDateCriterion
): string {
  return criterion === 'transferencia' ? rec.fechaTransferencia || '' : rec.fechaSolicitud || '';
}

export interface MonthlySummaryRow {
  program: ReintegroProgram;
  label: string;
  totalAmount: number;
  count: number;
  missingAmountCount: number;
  records: ConsolidatedReintegroRecord[];
}

export interface MonthlySummaryResult {
  rows: MonthlySummaryRow[];
  totalAmount: number;
  totalCount: number;
  totalMissingAmountCount: number;
  allRecords: ConsolidatedReintegroRecord[];
  missingCriterionDateCount: number;
  isCurrentMonthCutoffApplied: boolean;
  cutoffDateYmd: string;
}

export function computeMonthlySummary(
  consolidated: ConsolidatedReintegroRecord[],
  year: number,
  monthIndex0: number, // 0..11
  criterion: SummaryDateCriterion
): MonthlySummaryResult {
  const ym = `${year}-${String(monthIndex0 + 1).padStart(2, '0')}`;
  const today = getArgentinaTodayYmd();
  const isCurrentMonth = today.slice(0, 7) === ym;

  let missingCriterionDateCount = 0;
  const matched: ConsolidatedReintegroRecord[] = [];

  for (const rec of consolidated) {
    const refDate = getRecordCriterionDate(rec, criterion);
    if (!refDate || !/^\d{4}-\d{2}-\d{2}$/.test(refDate)) {
      if (criterion === 'transferencia' && !rec.fechaTransferencia) {
        missingCriterionDateCount += 1;
      }
      continue;
    }
    if (refDate.slice(0, 7) !== ym) continue;
    // Current month cutoff: only count records up to elapsed date today
    if (isCurrentMonth && refDate > today) continue;
    matched.push(rec);
  }

  const programs: ReintegroProgram[] = ['magoya', 'promo_duplica', 'comodin'];
  const rows: MonthlySummaryRow[] = programs.map((program) => {
    const items = matched.filter((r) => r.program === program);
    let totalAmount = 0;
    let missingAmountCount = 0;
    items.forEach((r) => {
      if (typeof r.montoReintegrado === 'number' && Number.isFinite(r.montoReintegrado)) {
        totalAmount += r.montoReintegrado;
      } else {
        missingAmountCount += 1;
      }
    });
    return {
      program,
      label: REINTEGRO_PROGRAM_META[program].label,
      totalAmount,
      count: items.length,
      missingAmountCount,
      records: items,
    };
  });

  return {
    rows,
    totalAmount: rows.reduce((acc, r) => acc + r.totalAmount, 0),
    totalCount: rows.reduce((acc, r) => acc + r.count, 0),
    totalMissingAmountCount: rows.reduce((acc, r) => acc + r.missingAmountCount, 0),
    allRecords: matched,
    missingCriterionDateCount,
    isCurrentMonthCutoffApplied: isCurrentMonth,
    cutoffDateYmd: today,
  };
}

export interface AnnualMonthRow {
  monthIndex: number; // 0..11
  monthLabel: string;
  ym: string;
  magoyaAmount: number;
  promoAmount: number;
  comodinAmount: number;
  totalAmount: number;
  missingAmountCount: number;
  records: ConsolidatedReintegroRecord[];
}

export interface AnnualSummaryResult {
  year: number;
  months: AnnualMonthRow[];
  totalMagoya: number;
  totalPromo: number;
  totalComodin: number;
  totalAnnual: number;
  totalMissingAmount: number;
  recordsWithoutTransferDate: ConsolidatedReintegroRecord[];
}

export function computeAnnualSummary(
  consolidated: ConsolidatedReintegroRecord[],
  year: number,
  criterion: SummaryDateCriterion
): AnnualSummaryResult {
  const today = getArgentinaTodayYmd();
  const currentYm = today.slice(0, 7);

  const recordsWithoutTransferDate: ConsolidatedReintegroRecord[] =
    criterion === 'transferencia'
      ? consolidated.filter((r) => !r.fechaTransferencia || !/^\d{4}-\d{2}-\d{2}$/.test(r.fechaTransferencia))
      : [];

  const months: AnnualMonthRow[] = MONTHS_ES.map((monthLabel, idx) => {
    const ym = `${year}-${String(idx + 1).padStart(2, '0')}`;
    const isCurrentMonth = ym === currentYm;
    const monthRecs = consolidated.filter((rec) => {
      const refDate = getRecordCriterionDate(rec, criterion);
      if (!refDate || !/^\d{4}-\d{2}-\d{2}$/.test(refDate)) return false;
      if (refDate.slice(0, 7) !== ym) return false;
      if (isCurrentMonth && refDate > today) return false;
      return true;
    });

    let magoyaAmount = 0;
    let promoAmount = 0;
    let comodinAmount = 0;
    let missingAmountCount = 0;

    monthRecs.forEach((rec) => {
      if (typeof rec.montoReintegrado === 'number' && Number.isFinite(rec.montoReintegrado)) {
        if (rec.program === 'magoya') magoyaAmount += rec.montoReintegrado;
        else if (rec.program === 'promo_duplica') promoAmount += rec.montoReintegrado;
        else comodinAmount += rec.montoReintegrado;
      } else {
        missingAmountCount += 1;
      }
    });

    return {
      monthIndex: idx,
      monthLabel,
      ym,
      magoyaAmount,
      promoAmount,
      comodinAmount,
      totalAmount: magoyaAmount + promoAmount + comodinAmount,
      missingAmountCount,
      records: monthRecs,
    };
  });

  return {
    year,
    months,
    totalMagoya: months.reduce((a, m) => a + m.magoyaAmount, 0),
    totalPromo: months.reduce((a, m) => a + m.promoAmount, 0),
    totalComodin: months.reduce((a, m) => a + m.comodinAmount, 0),
    totalAnnual: months.reduce((a, m) => a + m.totalAmount, 0),
    totalMissingAmount: months.reduce((a, m) => a + m.missingAmountCount, 0),
    recordsWithoutTransferDate,
  };
}

/**
 * Excel parsing utilities (safe raw values only — never executes macros or formulas).
 */
export function parseExcelNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw * 100) / 100 : null;
  }
  const str = String(raw).trim();
  if (!str) return null;
  // Remove currency symbols and spaces
  let cleaned = str.replace(/[$\sA-Za-z%]/g, '');
  if (!cleaned) return null;
  // Argentine formatting: 12.500,50 -> 12500.50
  if (cleaned.includes('.') && cleaned.includes(',')) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    const parts = cleaned.split(',');
    if (parts[1] && parts[1].length <= 2) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if ((cleaned.match(/\./g) || []).length > 1) {
    cleaned = cleaned.replace(/\./g, '');
  } else if (cleaned.includes('.')) {
    const parts = cleaned.split('.');
    if (parts[1] && parts[1].length === 3) {
      cleaned = cleaned.replace('.', '');
    }
  }
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : null;
}

export function parseExcelDateToYmd(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof raw === 'number' && raw > 25000 && raw < 75000) {
    // Excel serial date
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const str = String(raw).trim();
  if (!str) return '';
  const iso = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmy) {
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
}

export function parseExcelDateTimeLocal(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    const hh = String(raw.getHours()).padStart(2, '0');
    const mm = String(raw.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${d}T${hh}:${mm}`;
  }
  if (typeof raw === 'number' && raw > 25000 && raw < 75000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}T${String(parsed.H || 0).padStart(2, '0')}:${String(parsed.M || 0).padStart(2, '0')}`;
    }
  }
  const str = String(raw).trim();
  const ymd = parseExcelDateToYmd(str);
  if (!ymd) return '';
  const timeMatch = str.match(/(\d{1,2}):(\d{2})/);
  if (timeMatch) {
    return `${ymd}T${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`;
  }
  return `${ymd}T09:00`;
}

/**
 * Safe Excel export of operational requests or consolidated records.
 */
export function exportRequestsToExcel(
  requests: ReintegroRequest[],
  program: ReintegroProgram,
  config: ReintegrosConfig,
  filenamePrefix: string
): void {
  const keys = getProgramDropdownKeys(program);
  const rows = requests.map((r) => {
    const base: Record<string, string | number> = {
      ID: r.id,
      'Fecha y hora solicitud': r.fechaHoraSolicitud ? formatDateTimeAr(r.fechaHoraSolicitud) : '',
      'Apellido y nombre': r.nombreApellido,
      DNI: r.dni,
      Alias: r.alias,
      'Tipo de usuario':
        findReintegroOption(config.dropdowns.tiposUsuario, r.tipoUsuarioId)?.label || r.tipoUsuarioId,
      'Empresa / Institución': r.empresaNombre,
      Comercio: r.comercio,
      'Domicilio / Sucursal': r.domicilioComercio,
      'Monto compra': r.montoCompra ?? '',
      'Monto solicitado': r.montoSolicitado ?? '',
      Teléfono: r.telefono,
      'Link ticket': r.ticketFile?.url || '',
    };

    if (program === 'magoya') {
      base['Motivo del reclamo'] = r.motivoReclamo || '';
    } else if (program === 'promo_duplica') {
      base['% Descuento'] = r.porcentajeDescuento ?? '';
      base['Monto final con descuento'] = r.montoFinalCompra ?? '';
    } else if (program === 'comodin') {
      base['Tipo de comodín'] =
        findReintegroOption(config.dropdowns.tiposComodin, r.tipoComodinId)?.label || '';
      base['¿Corresponde?'] =
        findReintegroOption(config.dropdowns.comodinCorresponde, r.correspondeId)?.label || '';
      base['Validación comodín'] = getComodinValidationStatus(r.correspondeId, config).label;
    }

    if (program !== 'comodin') {
      base['Estado ticket digital'] =
        findReintegroOption(config.dropdowns.estadoTicket, r.estadoTicketId)?.label || '';
    }

    base['Monto validado'] = r.montoValidado ?? '';
    base['Observación de Miguel'] = r.observacionMiguel;
    base['Estado de revisión'] =
      findReintegroOption(config.dropdowns[keys.revision], r.estadoRevisionId)?.label || '';
    base['Transferencia realizada'] =
      findReintegroOption(config.dropdowns[keys.transferencia], r.transferenciaId)?.label || '';
    base['Observación de Ramiro'] = r.observacionRamiro;
    base['Control de comprobante'] =
      findReintegroOption(config.dropdowns[keys.comprobante], r.controlComprobanteId)?.label || '';
    base['Link comprobante'] = r.comprobanteFile?.url || '';
    base['Estado de operación'] =
      findReintegroOption(config.dropdowns[keys.operacion], r.estadoOperacionId)?.label || '';
    base['Fecha efectiva transferencia'] = r.fechaTransferencia || '';
    base['Monto efectivamente reintegrado'] = r.montoReintegrado ?? '';
    base['Fecha de cierre'] = r.fechaCierre || '';

    return base;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, REINTEGRO_PROGRAM_META[program].shortLabel);
  const stamp = getArgentinaTodayYmd();
  XLSX.writeFile(wb, `${filenamePrefix}_${stamp}.xlsx`);
}

export function exportConsolidatedToExcel(
  records: ConsolidatedReintegroRecord[],
  config: ReintegrosConfig,
  filenamePrefix = 'registro_consolidado_reintegros'
): void {
  const rows = records.map((r) => ({
    'ID consolidado': r.id,
    'ID solicitud': r.requestId || 'Histórico Excel',
    Origen: r.origin === 'nexus_cierre' ? 'Cierre NEXUS' : 'Histórico Excel',
    'Fecha solicitud': r.fechaSolicitud || '',
    'Fecha transferencia': r.fechaTransferencia || '',
    Mes: r.mes || '',
    'Tipo de reintegro': REINTEGRO_PROGRAM_META[r.program].label,
    'Tipo de comodín': r.tipoComodinId
      ? findReintegroOption(config.dropdowns.tiposComodin, r.tipoComodinId)?.label || r.tipoComodinId
      : '',
    Usuario: r.nombreUsuario,
    'Empresa / Institución': r.empresaNombre,
    Comercio: r.comercio,
    'Monto reintegrado': r.montoReintegrado ?? '',
    Observaciones: r.observaciones || '',
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Consolidado');
  XLSX.writeFile(wb, `${filenamePrefix}_${getArgentinaTodayYmd()}.xlsx`);
}
