import type { Company, FormulaAumento, FrecuenciaActualizacion } from '../types';

export function formatARS(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('es-AR').format(Math.round(safe));
}

export function calcMonthlyAmount(
  empleados: number,
  precioIndividual: number,
  esPrecioFijo?: boolean
): number {
  if (esPrecioFijo) {
    return Math.max(0, Math.round(Number(precioIndividual) || 0));
  }
  return Math.max(0, Math.round((Number(empleados) || 0) * (Number(precioIndividual) || 0)));
}

export interface IncreaseProjection {
  nuevoPrecioIndividual: number;
  nuevoTotalMensual: number;
  diferenciaMensual: number;
  porcentajeEfectivo: number;
  formulaLabel: string;
}

export function calcIncreaseProjection(
  empleados: number,
  precioIndividual: number,
  formula: FormulaAumento,
  valorAumento: number,
  esPrecioFijo?: boolean
): IncreaseProjection {
  const emp = Math.max(0, Number(empleados) || 0);
  const actual = Math.max(0, Number(precioIndividual) || 0);
  const val = Math.max(0, Number(valorAumento) || 0);

  let nuevoPrecio = actual;
  let formulaLabel = '';

  if (formula === 'porcentaje') {
    nuevoPrecio = Math.round(actual * (1 + val / 100));
    formulaLabel = `+${val}% de aumento`;
  } else if (formula === 'ipc') {
    nuevoPrecio = Math.round(actual * (1 + val / 100));
    formulaLabel = `Inflación / IPC +${val}%`;
  } else if (formula === 'nuevo_valor') {
    nuevoPrecio = Math.round(val > 0 ? val : actual);
    formulaLabel = `Nuevo valor unitario ${formatARS(nuevoPrecio)}`;
  } else {
    nuevoPrecio = Math.round(actual + val);
    formulaLabel = `+${formatARS(val)} monto fijo`;
  }

  const totalActual = calcMonthlyAmount(emp, actual, esPrecioFijo);
  const nuevoTotalMensual = calcMonthlyAmount(emp, nuevoPrecio, esPrecioFijo);
  const diferenciaMensual = nuevoTotalMensual - totalActual;
  const porcentajeEfectivo =
    actual > 0 ? Math.round(((nuevoPrecio - actual) / actual) * 1000) / 10 : 0;

  return {
    nuevoPrecioIndividual: nuevoPrecio,
    nuevoTotalMensual,
    diferenciaMensual,
    porcentajeEfectivo,
    formulaLabel,
  };
}

export function daysUntilDate(dateStr: string): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function daysOverdue(dueDate: string): number {
  const diff = daysUntilDate(dueDate);
  if (diff === null || diff >= 0) return 0;
  return Math.abs(diff);
}

export function advanceDateByMonths(isoDate: string, monthsToAdd: number): string {
  const base = isoDate ? new Date(`${isoDate}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) {
    const fallback = new Date();
    fallback.setMonth(fallback.getMonth() + monthsToAdd);
    return fallback.toISOString().slice(0, 10);
  }
  const day = base.getDate();
  const next = new Date(base.getFullYear(), base.getMonth() + monthsToAdd, 1);
  const lastDayOfMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(day, lastDayOfMonth));
  const yyyy = next.getFullYear();
  const mm = String(next.getMonth() + 1).padStart(2, '0');
  const dd = String(next.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function advanceDateByFrequency(
  isoDate: string,
  frecuencia?: FrecuenciaActualizacion
): string {
  if (!frecuencia || frecuencia === 'Manual') return isoDate;
  const monthsMap: Record<Exclude<FrecuenciaActualizacion, 'Manual'>, number> = {
    Mensual: 1,
    Bimestral: 2,
    Trimestral: 3,
    Semestral: 6,
  };
  return advanceDateByMonths(isoDate, monthsMap[frecuencia]);
}

export function hasUpcomingIncrease(company: Company, windowDays = 45): boolean {
  if (!company.fechaProximoAumento || company.valorAumento <= 0) return false;
  const diff = daysUntilDate(company.fechaProximoAumento);
  return diff !== null && diff <= windowDays;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '#';
  const normalized = digits.startsWith('54') ? digits : `549${digits.replace(/^0+/, '')}`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function formatPeriodLabel(period: string): string {
  const [year, month] = period.split('-').map(Number);
  if (!year || !month) return period;
  const months = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  ];
  return `${months[month - 1] ?? month} ${year}`;
}

export function sanitizeFirestoreId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export type MetaMetricKey =
  | 'alcance'
  | 'visualizaciones'
  | 'visitasPerfil'
  | 'interacciones'
  | 'clicsEnlace'
  | 'nuevosSeguidores';

export type MetaCsvFileCategory =
  | 'serie_diaria'
  | 'resumen_multicolumna'
  | 'contenido'
  | 'anuncios'
  | 'audiencia'
  | 'otro';

export interface MetaCsvTopPost {
  titulo: string;
  fecha?: string;
  tipo?: string;
  plataforma?: string;
  alcance: number;
  visualizaciones: number;
  interacciones: number;
  clics: number;
}

export interface MetaCsvAdsSummary {
  campanas: number;
  inversionTotal: number;
  moneda: string;
  alcancePauta: number;
  impresionesPauta: number;
  clicsPauta: number;
  resultados: number;
  topCampanas: Array<{
    nombre: string;
    inversion: number;
    alcance: number;
    clics: number;
    resultados: number;
  }>;
}

export interface MetaCsvDailyTrend {
  metric: MetaMetricKey;
  metricLabel: string;
  days: number;
  total: number;
  dailyAverage: number;
  peakDate: string;
  peakValue: number;
  firstHalfTotal: number;
  secondHalfTotal: number;
  trendPct: number | null;
  comparisonTotal?: number;
  comparisonDeltaPct?: number | null;
}

export interface MetaCsvFileAudit {
  fileName: string;
  category: MetaCsvFileCategory;
  categoryLabel: string;
  detectedMetrics: string[];
  rowCount: number;
  dateFrom?: string;
  dateTo?: string;
  totals: Partial<Record<MetaMetricKey, number>>;
  platformBreakdown?: {
    instagram?: number;
    facebook?: number;
  };
  contributedToGlobal: boolean;
  note?: string;
  warnings: string[];
  rawSample?: string;
}

export interface MetaCsvBundleResult {
  alcance: number;
  visualizaciones: number;
  visitasPerfil: number;
  interacciones: number;
  clicsEnlace: number;
  nuevosSeguidores: number;
  filesProcessed: number;
  recognizedFiles: number;
  detectedMetrics: string[];
  dateFrom?: string;
  dateTo?: string;
  suggestedPeriod?: string;
  derivedKpis: {
    frecuencia: number;
    tasaInteraccionPct: number;
    ctrPct: number;
    tasaVisitaPerfilPct: number;
  };
  platformTotals: {
    instagram: Partial<Record<MetaMetricKey, number>>;
    facebook: Partial<Record<MetaMetricKey, number>>;
  };
  dailyTrends: MetaCsvDailyTrend[];
  topPosts: MetaCsvTopPost[];
  contentByFormat: Record<string, { count: number; alcance: number; interacciones: number }>;
  adsSummary?: MetaCsvAdsSummary;
  files: MetaCsvFileAudit[];
  warnings: string[];
  fallbackExecutiveSummary: string;
}

export interface ParsedMetaCsvResult {
  alcance: number;
  visualizaciones: number;
  visitasPerfil: number;
  interacciones: number;
  clicsEnlace: number;
  nuevosSeguidores: number;
  filesProcessed: number;
  detectedMetrics: string[];
}

const METRIC_LABELS: Record<MetaMetricKey, string> = {
  alcance: 'Alcance',
  visualizaciones: 'Visualizaciones',
  visitasPerfil: 'Visitas al perfil',
  interacciones: 'Interacciones',
  clicsEnlace: 'Clics en enlace',
  nuevosSeguidores: 'Nuevos seguidores',
};

function stripAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function decodeMetaCsvBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) return '';

  // UTF-16LE BOM (very common in Meta Business Suite exports!)
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2)).replace(/^\uFEFF/, '');
  }
  // UTF-16BE BOM
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2)).replace(/^\uFEFF/, '');
  }
  // UTF-8 BOM
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }

  // Heuristic for BOM-less UTF-16LE / UTF-16BE
  const sampleLen = Math.min(bytes.length, 240);
  let nullOdd = 0;
  let nullEven = 0;
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0x00) {
      if (i % 2 === 1) nullOdd++;
      else nullEven++;
    }
  }
  if (nullOdd > sampleLen * 0.2 && nullOdd > nullEven * 2) {
    return new TextDecoder('utf-16le').decode(bytes).replace(/^\uFEFF/, '');
  }
  if (nullEven > sampleLen * 0.2 && nullEven > nullOdd * 2) {
    return new TextDecoder('utf-16be').decode(bytes).replace(/^\uFEFF/, '');
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes).replace(/^\uFEFF/, '');
  }
}

export async function readMetaCsvFile(file: File): Promise<{ name: string; content: string }> {
  const buffer = await file.arrayBuffer();
  return {
    name: file.name,
    content: decodeMetaCsvBuffer(buffer),
  };
}

function parseLocaleNumber(raw: string): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (!trimmed || /^(-|n\/a|n\/d|null|nan|--)$/i.test(trimmed)) return 0;

  const lower = stripAccents(trimmed);
  let multiplier = 1;
  if (/\b(mil|k)\b|k$/.test(lower)) {
    multiplier = 1000;
  } else if (/\b(millon|millones|m)\b|m$/.test(lower)) {
    multiplier = 1_000_000;
  }

  // Remove currency symbols, percent signs, letters, spaces, quotes
  const cleaned = trimmed
    .replace(/["'\s%$€£<>]/g, '')
    .replace(/^(ars|usd|eur)/i, '')
    .replace(/(mil|millones|millon|k|m)$/i, '')
    .replace(/[^0-9.,-]/g, '');

  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === ',') return 0;

  // Argentine / European thousands with optional decimal comma: 12.450 or 12.450,75
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    const num = Number(cleaned.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(num) ? num * multiplier : 0;
  }
  // US thousands with optional decimal dot: 12,450 or 12,450.75
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    const num = Number(cleaned.replace(/,/g, ''));
    return Number.isFinite(num) ? num * multiplier : 0;
  }
  // Both dot and comma present (pick rightmost as decimal separator)
  if (cleaned.includes('.') && cleaned.includes(',')) {
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastComma > lastDot) {
      const num = Number(cleaned.replace(/\./g, '').replace(',', '.'));
      return Number.isFinite(num) ? num * multiplier : 0;
    }
    const num = Number(cleaned.replace(/,/g, ''));
    return Number.isFinite(num) ? num * multiplier : 0;
  }
  // Single comma: if exactly 3 digits follow and integer part > 0, could be thousands (e.g. 1,250)
  // unless multiplier is k/m (1,2 mil)
  if (cleaned.includes(',') && !cleaned.includes('.')) {
    if (multiplier === 1 && /^-?\d{1,3},\d{3}$/.test(cleaned)) {
      const num = Number(cleaned.replace(/,/g, ''));
      return Number.isFinite(num) ? num : 0;
    }
    const num = Number(cleaned.replace(',', '.'));
    return Number.isFinite(num) ? num * multiplier : 0;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num * multiplier : 0;
}

function detectDelimiter(text: string): { delimiter: string; cleanedText: string } {
  let working = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Handle Excel / Meta explicit sep directive on first line (e.g., sep=, or sep=;)
  const sepMatch = /^sep=([,;\t|])\s*\n/i.exec(working);
  if (sepMatch) {
    return {
      delimiter: sepMatch[1],
      cleanedText: working.slice(sepMatch[0].length),
    };
  }

  const previewLines = working
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 15);

  const candidates = [',', ';', '\t'];
  let bestDelim = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    let score = 0;
    for (const line of previewLines) {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === delim && !inQuotes) count++;
      }
      if (count > 0) score += count;
    }
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }

  return { delimiter: bestDelim, cleanedText: working };
}

function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function normalizeDateToken(raw: string): string | null {
  const clean = raw.trim().replace(/^"|"$/g, '');
  if (!clean) return null;

  // ISO: 2026-11-18 or 2026-11-18T00:00:00
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(clean);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // Slash format: DD/MM/YYYY or MM/DD/YYYY (Meta Spanish exports DD/MM/YYYY, US exports MM/DD/YYYY)
  const slashMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/.exec(clean);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) year += 2000;
    let month = b;
    let day = a;
    if (a <= 12 && b > 12) {
      month = a;
      day = b;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return null;
}

function inferSingleMetricFromHint(rawHint: string): MetaMetricKey | null {
  const hint = stripAccents(rawHint);

  // Order matters: check specific phrases before broader words
  if (
    hint.includes('clic') ||
    hint.includes('click') ||
    hint.includes('toques en el enlace') ||
    hint.includes('enlace') ||
    hint.includes('sitio web') ||
    hint.includes('website')
  ) {
    return 'clicsEnlace';
  }
  if (
    hint.includes('visitas al perfil') ||
    hint.includes('visitas a la pagina') ||
    hint.includes('profile visit') ||
    hint.includes('page visit') ||
    /\bvisitas\b/.test(hint) ||
    /\bvisits\b/.test(hint)
  ) {
    return 'visitasPerfil';
  }
  if (
    hint.includes('seguidor') ||
    hint.includes('follow') ||
    hint.includes('me gusta de la pagina') ||
    hint.includes('page likes')
  ) {
    return 'nuevosSeguidores';
  }
  if (
    hint.includes('interacci') ||
    hint.includes('engag') ||
    hint.includes('reaccion')
  ) {
    return 'interacciones';
  }
  if (
    hint.includes('visualiz') ||
    hint.includes('impresion') ||
    hint.includes('impression') ||
    hint.includes('reproduccion') ||
    /\bviews\b/.test(hint) ||
    /\bplays\b/.test(hint)
  ) {
    return 'visualizaciones';
  }
  if (
    hint.includes('alcance') ||
    hint.includes('reach') ||
    hint.includes('cuentas alcanzadas') ||
    hint.includes('espectador') ||
    hint.includes('viewer')
  ) {
    return 'alcance';
  }
  return null;
}

function isComparisonColumn(headerNormalized: string): boolean {
  return (
    headerNormalized.includes('comparacion') ||
    headerNormalized.includes('comparison') ||
    headerNormalized.includes('anterior') ||
    headerNormalized.includes('previous') ||
    headerNormalized.includes('periodo pasado')
  );
}

function isDateHeader(headerNormalized: string): boolean {
  return (
    headerNormalized === 'fecha' ||
    headerNormalized === 'date' ||
    headerNormalized === 'dia' ||
    headerNormalized === 'day' ||
    headerNormalized.startsWith('fecha ') ||
    headerNormalized.startsWith('date ') ||
    headerNormalized === 'hora de publicacion' ||
    headerNormalized === 'publish time'
  );
}

function buildCompactRawSample(rows: string[][], maxRows = 16): string {
  return rows
    .slice(0, maxRows)
    .map((r) => r.slice(0, 10).map((c) => c.slice(0, 60)).join(' | '))
    .join('\n')
    .slice(0, 1600);
}

function suggestPeriodFromDates(dateFrom?: string, dateTo?: string): string | undefined {
  if (!dateFrom) return undefined;
  const effectiveTo = dateTo || dateFrom;
  const fromParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateFrom);
  const toParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(effectiveTo);
  if (!fromParts || !toParts) return undefined;

  const months = [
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

  const y1 = fromParts[1];
  const m1 = Number(fromParts[2]);
  const d1 = Number(fromParts[3]);
  const y2 = toParts[1];
  const m2 = Number(toParts[2]);
  const d2 = Number(toParts[3]);

  if (y1 === y2 && m1 === m2) {
    const monthName = months[m1 - 1] || fromParts[2];
    if (d1 <= 2 && d2 >= 27) {
      return `${monthName} ${y1}`;
    }
    return `${d1} al ${d2} de ${monthName} ${y1}`;
  }
  return `${d1}/${String(m1).padStart(2, '0')}/${y1} al ${d2}/${String(m2).padStart(2, '0')}/${y2}`;
}

export function parseMetaCsvBundle(
  files: Array<{ name: string; content: string }>
): MetaCsvBundleResult {
  const accountTotals: Record<MetaMetricKey, number> = {
    alcance: 0,
    visualizaciones: 0,
    visitasPerfil: 0,
    interacciones: 0,
    clicsEnlace: 0,
    nuevosSeguidores: 0,
  };
  const accountHasMetric = new Set<MetaMetricKey>();

  const contentFallbackTotals: Record<MetaMetricKey, number> = {
    alcance: 0,
    visualizaciones: 0,
    visitasPerfil: 0,
    interacciones: 0,
    clicsEnlace: 0,
    nuevosSeguidores: 0,
  };
  const contentHasMetric = new Set<MetaMetricKey>();

  const platformTotals: MetaCsvBundleResult['platformTotals'] = {
    instagram: {},
    facebook: {},
  };

  const dailyTrends: MetaCsvDailyTrend[] = [];
  const topPosts: MetaCsvTopPost[] = [];
  const contentByFormat: MetaCsvBundleResult['contentByFormat'] = {};
  const fileAudits: MetaCsvFileAudit[] = [];
  const globalWarnings: string[] = [];
  let adsSummary: MetaCsvAdsSummary | undefined;

  let minDate: string | undefined;
  let maxDate: string | undefined;
  const trackDate = (iso: string | null) => {
    if (!iso) return;
    if (!minDate || iso < minDate) minDate = iso;
    if (!maxDate || iso > maxDate) maxDate = iso;
  };

  for (const file of files) {
    const warnings: string[] = [];
    const { delimiter, cleanedText } = detectDelimiter(file.content);
    const rows = parseCsvRows(cleanedText, delimiter);

    if (rows.length === 0) {
      fileAudits.push({
        fileName: file.name,
        category: 'otro',
        categoryLabel: 'Archivo vacío',
        detectedMetrics: [],
        rowCount: 0,
        totals: {},
        contributedToGlobal: false,
        warnings: ['El archivo está vacío o no contiene filas legibles.'],
      });
      continue;
    }

    // Locate the first real table header row (>= 2 non-empty columns)
    let headerIdx = -1;
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const nonEmptyCols = rows[i].filter((c) => c.length > 0).length;
      if (nonEmptyCols >= 2) {
        const rowJoined = stripAccents(rows[i].join(' '));
        const looksLikeHeader =
          isDateHeader(stripAccents(rows[i][0] || '')) ||
          rowJoined.includes('alcance') ||
          rowJoined.includes('reach') ||
          rowJoined.includes('visualiz') ||
          rowJoined.includes('impresion') ||
          rowJoined.includes('interacci') ||
          rowJoined.includes('visita') ||
          rowJoined.includes('clic') ||
          rowJoined.includes('click') ||
          rowJoined.includes('seguidor') ||
          rowJoined.includes('follow') ||
          rowJoined.includes('publicacion') ||
          rowJoined.includes('descripcion') ||
          rowJoined.includes('campana') ||
          rowJoined.includes('importe gastado') ||
          rowJoined.includes('amount spent') ||
          rowJoined.includes('ciudad') ||
          rowJoined.includes('edad') ||
          rowJoined.includes('pais') ||
          rowJoined.includes('principal') ||
          rowJoined.includes('primary');
        if (looksLikeHeader) {
          headerIdx = i;
          break;
        }
      }
    }

    if (headerIdx === -1) {
      headerIdx = rows.findIndex((r) => r.filter((c) => c.length > 0).length >= 2);
    }

    if (headerIdx === -1 || headerIdx >= rows.length - 1) {
      fileAudits.push({
        fileName: file.name,
        category: 'otro',
        categoryLabel: 'No reconocido (sin tabla)',
        detectedMetrics: [],
        rowCount: rows.length,
        totals: {},
        contributedToGlobal: false,
        warnings: ['No se encontró una tabla con encabezados y filas de datos.'],
        rawSample: buildCompactRawSample(rows),
      });
      continue;
    }

    const preambleText = rows
      .slice(0, headerIdx)
      .flat()
      .filter(Boolean)
      .join(' ');
    const headersRaw = rows[headerIdx];
    const headersNorm = headersRaw.map(stripAccents);
    const dataRows = rows.slice(headerIdx + 1).filter((r) => r.some((c) => c.length > 0));
    const joinedHeaders = headersNorm.join(' | ');

    // 1. Check if Meta Ads / Campaign Spend CSV
    const isAdsCsv =
      headersNorm.some(
        (h) =>
          h.includes('importe gastado') ||
          h.includes('amount spent') ||
          h.includes('nombre de la campana') ||
          h.includes('campaign name') ||
          h.includes('costo por resultado') ||
          h.includes('cost per result')
      ) && headersNorm.length >= 4;

    if (isAdsCsv) {
      const idxCamp = headersNorm.findIndex(
        (h) =>
          h.includes('nombre de la campana') ||
          h.includes('campaign name') ||
          h.includes('nombre del anuncio') ||
          h.includes('ad name') ||
          h.includes('conjunto de anuncios')
      );
      const idxSpend = headersNorm.findIndex(
        (h) => h.includes('importe gastado') || h.includes('amount spent') || h.includes('gasto')
      );
      const idxReach = headersNorm.findIndex((h) => h.includes('alcance') || h.includes('reach'));
      const idxImpr = headersNorm.findIndex(
        (h) => h.includes('impresion') || h.includes('impression') || h.includes('visualiz')
      );
      const idxClicks = headersNorm.findIndex(
        (h) =>
          h.includes('clics en el enlace') ||
          h.includes('link click') ||
          h.includes('clics (todos)') ||
          h.includes('clicks')
      );
      const idxResults = headersNorm.findIndex(
        (h) => h === 'resultados' || h === 'results' || h.startsWith('resultados')
      );
      const idxDateStart = headersNorm.findIndex(
        (h) => h.includes('inicio') || h.includes('starts') || isDateHeader(h)
      );
      const idxDateEnd = headersNorm.findIndex((h) => h.includes('fin') || h.includes('ends'));

      let spendTotal = 0;
      let reachTotal = 0;
      let imprTotal = 0;
      let clicksTotal = 0;
      let resultsTotal = 0;
      let fileMinDate: string | undefined;
      let fileMaxDate: string | undefined;
      const campRows: MetaCsvAdsSummary['topCampanas'] = [];

      const spendHeaderRaw = idxSpend >= 0 ? headersRaw[idxSpend] : '';
      const currencyMatch = /\((ARS|USD|EUR)\)/i.exec(spendHeaderRaw);
      const currency = currencyMatch ? currencyMatch[1].toUpperCase() : 'ARS';

      for (const r of dataRows) {
        const campName = idxCamp >= 0 ? r[idxCamp] : '';
        if (stripAccents(campName) === 'total' || stripAccents(r[0] || '') === 'total') {
          continue;
        }
        const sp = idxSpend >= 0 ? parseLocaleNumber(r[idxSpend] || '') : 0;
        const rc = idxReach >= 0 ? parseLocaleNumber(r[idxReach] || '') : 0;
        const im = idxImpr >= 0 ? parseLocaleNumber(r[idxImpr] || '') : 0;
        const cl = idxClicks >= 0 ? parseLocaleNumber(r[idxClicks] || '') : 0;
        const rs = idxResults >= 0 ? parseLocaleNumber(r[idxResults] || '') : 0;

        spendTotal += sp;
        reachTotal += rc;
        imprTotal += im;
        clicksTotal += cl;
        resultsTotal += rs;

        if (idxDateStart >= 0) {
          const d = normalizeDateToken(r[idxDateStart] || '');
          if (d) {
            trackDate(d);
            if (!fileMinDate || d < fileMinDate) fileMinDate = d;
            if (!fileMaxDate || d > fileMaxDate) fileMaxDate = d;
          }
        }
        if (idxDateEnd >= 0) {
          const d = normalizeDateToken(r[idxDateEnd] || '');
          if (d) {
            trackDate(d);
            if (!fileMaxDate || d > fileMaxDate) fileMaxDate = d;
          }
        }

        if (campName) {
          campRows.push({
            nombre: campName.slice(0, 90),
            inversion: Math.round(sp),
            alcance: Math.round(rc),
            clics: Math.round(cl),
            resultados: Math.round(rs),
          });
        }
      }

      const prevAds = adsSummary;
      adsSummary = {
        campanas: (prevAds?.campanas || 0) + campRows.length,
        inversionTotal: Math.round((prevAds?.inversionTotal || 0) + spendTotal),
        moneda: currency,
        alcancePauta: Math.round((prevAds?.alcancePauta || 0) + reachTotal),
        impresionesPauta: Math.round((prevAds?.impresionesPauta || 0) + imprTotal),
        clicsPauta: Math.round((prevAds?.clicsPauta || 0) + clicksTotal),
        resultados: Math.round((prevAds?.resultados || 0) + resultsTotal),
        topCampanas: [...(prevAds?.topCampanas || []), ...campRows]
          .sort((a, b) => b.inversion - a.inversion || b.resultados - a.resultados)
          .slice(0, 8),
      };

      fileAudits.push({
        fileName: file.name,
        category: 'anuncios',
        categoryLabel: 'Meta Ads / Pauta',
        detectedMetrics: ['Inversión Ads', 'Alcance Pauta', 'Clics Pauta', 'Resultados'],
        rowCount: dataRows.length,
        dateFrom: fileMinDate,
        dateTo: fileMaxDate,
        totals: {
          alcance: Math.round(reachTotal),
          visualizaciones: Math.round(imprTotal),
          clicsEnlace: Math.round(clicksTotal),
        },
        contributedToGlobal: false,
        note: `Se integró en sección de Pauta (${campRows.length} campañas, inversión ${currency} ${formatNumber(spendTotal)}) sin duplicar métricas orgánicas.`,
        warnings,
        rawSample: buildCompactRawSample(rows.slice(headerIdx), 12),
      });
      continue;
    }

    // 2. Check if Audience / Demographics CSV
    const isAudienceCsv =
      headersNorm.some(
        (h) =>
          h.includes('ciudad') ||
          h.includes('city') ||
          h.includes('pais') ||
          h.includes('country') ||
          h.includes('edad') ||
          h.includes('age') ||
          h.includes('mujeres') ||
          h.includes('hombres') ||
          h.includes('women') ||
          h.includes('men')
      ) ||
      stripAccents(`${file.name} ${preambleText}`).includes('audiencia') ||
      stripAccents(`${file.name} ${preambleText}`).includes('publico');

    if (isAudienceCsv && !headersNorm.some((h) => h.includes('alcance') || h.includes('visualiz'))) {
      fileAudits.push({
        fileName: file.name,
        category: 'audiencia',
        categoryLabel: 'Audiencia / Demografía',
        detectedMetrics: ['Demografía / Ciudades'],
        rowCount: dataRows.length,
        totals: {},
        contributedToGlobal: false,
        note: 'Muestra enviada a la IA para incluir perfil de audiencia y ciudades principales en el informe.',
        warnings,
        rawSample: buildCompactRawSample(rows, 18),
      });
      continue;
    }

    // 3. Check if Per-Post / Content table (Contenido.csv / Publicaciones.csv / Reels.csv)
    const isContentTable =
      headersNorm.length >= 4 &&
      headersNorm.some(
        (h) =>
          h.includes('descripcion') ||
          h.includes('caption') ||
          h.includes('tipo de publicacion') ||
          h.includes('post type') ||
          h.includes('enlace permanente') ||
          h.includes('permalink') ||
          h.includes('identificador de la publicacion') ||
          h.includes('post id') ||
          h === 'titulo' ||
          h === 'title'
      );

    if (isContentTable) {
      const idxTitle = headersNorm.findIndex(
        (h) =>
          h.includes('descripcion') ||
          h.includes('caption') ||
          h === 'titulo' ||
          h === 'title' ||
          h.includes('titulo')
      );
      const idxType = headersNorm.findIndex(
        (h) => h.includes('tipo de publicacion') || h.includes('post type') || h === 'tipo'
      );
      const idxDate = headersNorm.findIndex(
        (h) =>
          h.includes('hora de publicacion') ||
          h.includes('publish time') ||
          isDateHeader(h)
      );
      const idxPlatform = headersNorm.findIndex(
        (h) => h.includes('plataforma') || h.includes('platform') || h.includes('nombre de la cuenta')
      );
      const idxAlcance = headersNorm.findIndex((h) => h.includes('alcance') || h.includes('reach'));
      const idxVis = headersNorm.findIndex(
        (h) =>
          h.includes('visualiz') ||
          h.includes('impresion') ||
          h.includes('views') ||
          h.includes('impressions') ||
          h.includes('reproduccion')
      );
      const idxInter = headersNorm.findIndex(
        (h) => h.includes('interacci') || h.includes('engagement')
      );
      const idxLikes = headersNorm.findIndex(
        (h) => h.includes('me gusta') || h.includes('reaccion') || h === 'likes'
      );
      const idxComments = headersNorm.findIndex(
        (h) => h.includes('comentario') || h.includes('comment')
      );
      const idxShares = headersNorm.findIndex(
        (h) => h.includes('comparti') || h.includes('share')
      );
      const idxSaves = headersNorm.findIndex(
        (h) => h.includes('guardad') || h.includes('save')
      );
      const idxClics = headersNorm.findIndex(
        (h) =>
          h.includes('clic') ||
          h.includes('click') ||
          h.includes('toques en el enlace')
      );
      const idxVisitas = headersNorm.findIndex(
        (h) => h.includes('visitas al perfil') || h.includes('profile visit')
      );
      const idxSeg = headersNorm.findIndex(
        (h) => h.includes('seguidor') || h.includes('follow')
      );

      let sumAlcance = 0;
      let sumVis = 0;
      let sumInter = 0;
      let sumClics = 0;
      let sumVisitas = 0;
      let sumSeg = 0;
      let fileMinDate: string | undefined;
      let fileMaxDate: string | undefined;

      for (const r of dataRows) {
        const d = idxDate >= 0 ? normalizeDateToken(r[idxDate] || '') : null;
        if (d) {
          trackDate(d);
          if (!fileMinDate || d < fileMinDate) fileMinDate = d;
          if (!fileMaxDate || d > fileMaxDate) fileMaxDate = d;
        }
        const reach = idxAlcance >= 0 ? parseLocaleNumber(r[idxAlcance] || '') : 0;
        const views = idxVis >= 0 ? parseLocaleNumber(r[idxVis] || '') : 0;
        const explicitInter = idxInter >= 0 ? parseLocaleNumber(r[idxInter] || '') : 0;
        const summedParts =
          (idxLikes >= 0 ? parseLocaleNumber(r[idxLikes] || '') : 0) +
          (idxComments >= 0 ? parseLocaleNumber(r[idxComments] || '') : 0) +
          (idxShares >= 0 ? parseLocaleNumber(r[idxShares] || '') : 0) +
          (idxSaves >= 0 ? parseLocaleNumber(r[idxSaves] || '') : 0);
        const inter = explicitInter > 0 ? explicitInter : summedParts;
        const clicks = idxClics >= 0 ? parseLocaleNumber(r[idxClics] || '') : 0;
        const visitas = idxVisitas >= 0 ? parseLocaleNumber(r[idxVisitas] || '') : 0;
        const seg = idxSeg >= 0 ? parseLocaleNumber(r[idxSeg] || '') : 0;

        sumAlcance += reach;
        sumVis += views;
        sumInter += inter;
        sumClics += clicks;
        sumVisitas += visitas;
        sumSeg += seg;

        const rawTitle = (idxTitle >= 0 ? r[idxTitle] : '') || '';
        const cleanTitle = rawTitle.replace(/\s+/g, ' ').trim().slice(0, 95) || 'Publicación sin descripción';
        const tipo = ((idxType >= 0 ? r[idxType] : '') || 'Publicación').trim().slice(0, 40);
        const plat = idxPlatform >= 0 ? (r[idxPlatform] || '').trim().slice(0, 40) : undefined;

        if (!contentByFormat[tipo]) {
          contentByFormat[tipo] = { count: 0, alcance: 0, interacciones: 0 };
        }
        contentByFormat[tipo].count += 1;
        contentByFormat[tipo].alcance += Math.round(reach);
        contentByFormat[tipo].interacciones += Math.round(inter);

        topPosts.push({
          titulo: cleanTitle,
          fecha: d || undefined,
          tipo,
          plataforma: plat,
          alcance: Math.round(reach),
          visualizaciones: Math.round(views),
          interacciones: Math.round(inter),
          clics: Math.round(clicks),
        });
      }

      const fileTotals: Partial<Record<MetaMetricKey, number>> = {};
      const fileMetrics: string[] = [];
      if (idxAlcance >= 0) {
        contentFallbackTotals.alcance += Math.round(sumAlcance);
        contentHasMetric.add('alcance');
        fileTotals.alcance = Math.round(sumAlcance);
        fileMetrics.push('Alcance (posts)');
      }
      if (idxVis >= 0) {
        contentFallbackTotals.visualizaciones += Math.round(sumVis);
        contentHasMetric.add('visualizaciones');
        fileTotals.visualizaciones = Math.round(sumVis);
        fileMetrics.push('Visualizaciones (posts)');
      }
      if (idxInter >= 0 || idxLikes >= 0) {
        contentFallbackTotals.interacciones += Math.round(sumInter);
        contentHasMetric.add('interacciones');
        fileTotals.interacciones = Math.round(sumInter);
        fileMetrics.push('Interacciones (posts)');
      }
      if (idxClics >= 0) {
        contentFallbackTotals.clicsEnlace += Math.round(sumClics);
        contentHasMetric.add('clicsEnlace');
        fileTotals.clicsEnlace = Math.round(sumClics);
        fileMetrics.push('Clics (posts)');
      }
      if (idxVisitas >= 0) {
        contentFallbackTotals.visitasPerfil += Math.round(sumVisitas);
        contentHasMetric.add('visitasPerfil');
        fileTotals.visitasPerfil = Math.round(sumVisitas);
        fileMetrics.push('Visitas perfil');
      }
      if (idxSeg >= 0) {
        contentFallbackTotals.nuevosSeguidores += Math.round(sumSeg);
        contentHasMetric.add('nuevosSeguidores');
        fileTotals.nuevosSeguidores = Math.round(sumSeg);
        fileMetrics.push('Seguidores');
      }

      fileAudits.push({
        fileName: file.name,
        category: 'contenido',
        categoryLabel: 'Contenido / Publicaciones',
        detectedMetrics: fileMetrics.length > 0 ? fileMetrics : ['Detalle de publicaciones'],
        rowCount: dataRows.length,
        dateFrom: fileMinDate,
        dateTo: fileMaxDate,
        totals: fileTotals,
        contributedToGlobal: true,
        note: `Se extrajeron ${dataRows.length} piezas y ranking por formato. Solo suma a totales globales si no cargaste la serie diaria correspondiente (evita duplicar).`,
        warnings,
      });
      continue;
    }

    // 4. Detect Multi-Column Metrics Table vs Single-Metric Daily Series
    const columnMetricMap = new Map<number, MetaMetricKey>();
    headersNorm.forEach((h, idx) => {
      if (idx === 0 && isDateHeader(h)) return;
      if (isComparisonColumn(h)) return;
      const m = inferSingleMetricFromHint(h);
      if (m) columnMetricMap.set(idx, m);
    });
    const distinctColumnMetrics = new Set(columnMetricMap.values());

    // Multi-column summary table (2+ distinct metrics in columns, e.g., Fecha, Alcance, Visualizaciones, Clics...)
    if (distinctColumnMetrics.size >= 2) {
      const idxDate = headersNorm.findIndex(isDateHeader);
      const fileTotals: Partial<Record<MetaMetricKey, number>> = {};
      const perMetricSeries: Partial<Record<MetaMetricKey, Array<{ date: string; value: number }>>> = {};
      let fileMinDate: string | undefined;
      let fileMaxDate: string | undefined;

      for (const r of dataRows) {
        const firstNorm = stripAccents(r[0] || '');
        if (firstNorm === 'total' || firstNorm === 'totales') continue;
        const d = idxDate >= 0 ? normalizeDateToken(r[idxDate] || '') : null;
        if (d) {
          trackDate(d);
          if (!fileMinDate || d < fileMinDate) fileMinDate = d;
          if (!fileMaxDate || d > fileMaxDate) fileMaxDate = d;
        }
        for (const [colIdx, metricKey] of columnMetricMap.entries()) {
          const val = parseLocaleNumber(r[colIdx] || '');
          fileTotals[metricKey] = (fileTotals[metricKey] || 0) + val;
          if (d) {
            if (!perMetricSeries[metricKey]) perMetricSeries[metricKey] = [];
            perMetricSeries[metricKey]!.push({ date: d, value: val });
          }
        }
      }

      const detectedLabels: string[] = [];
      for (const [key, rawSum] of Object.entries(fileTotals) as Array<[MetaMetricKey, number]>) {
        const rounded = Math.round(rawSum);
        fileTotals[key] = rounded;
        accountTotals[key] += rounded;
        accountHasMetric.add(key);
        detectedLabels.push(METRIC_LABELS[key]);

        const series = perMetricSeries[key];
        if (series && series.length >= 2) {
          const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date));
          const peak = sorted.reduce((best, cur) => (cur.value > best.value ? cur : best), sorted[0]);
          const mid = Math.floor(sorted.length / 2);
          const firstHalf = sorted.slice(0, mid).reduce((s, p) => s + p.value, 0);
          const secondHalf = sorted.slice(mid).reduce((s, p) => s + p.value, 0);
          dailyTrends.push({
            metric: key,
            metricLabel: METRIC_LABELS[key],
            days: sorted.length,
            total: rounded,
            dailyAverage: Math.round(rounded / sorted.length),
            peakDate: peak.date,
            peakValue: Math.round(peak.value),
            firstHalfTotal: Math.round(firstHalf),
            secondHalfTotal: Math.round(secondHalf),
            trendPct:
              firstHalf > 0 ? Math.round(((secondHalf - firstHalf) / firstHalf) * 1000) / 10 : null,
          });
        }
      }

      fileAudits.push({
        fileName: file.name,
        category: 'resumen_multicolumna',
        categoryLabel: 'Tabla Multi-métrica',
        detectedMetrics: detectedLabels,
        rowCount: dataRows.length,
        dateFrom: fileMinDate,
        dateTo: fileMaxDate,
        totals: fileTotals,
        contributedToGlobal: true,
        warnings,
      });
      continue;
    }

    // 5. Single-metric daily series (Meta Business Suite standard: Fecha + Principal / Instagram / Facebook / Comparación)
    const dateColIdx = headersNorm.findIndex(isDateHeader);
    if (dateColIdx >= 0 && headersNorm.length >= 2) {
      const hintSource = `${file.name} ${preambleText} ${headersRaw.join(' ')}`;
      const metricKey = inferSingleMetricFromHint(hintSource);

      if (!metricKey) {
        fileAudits.push({
          fileName: file.name,
          category: 'otro',
          categoryLabel: 'Serie temporal adicional',
          detectedMetrics: ['Métrica personalizada'],
          rowCount: dataRows.length,
          totals: {},
          contributedToGlobal: false,
          note: 'No coincide con las 6 métricas estándar, pero se envía una muestra a la IA para incluirla en el informe.',
          warnings,
          rawSample: buildCompactRawSample(rows, 16),
        });
        continue;
      }

      // Determine active numeric columns (exclude date and comparison columns; prefer Total if Total + IG + FB coexist)
      const valueColIndices: number[] = [];
      let compColIdx = -1;
      let igColIdx = -1;
      let fbColIdx = -1;
      let totalColIdx = -1;

      headersNorm.forEach((h, idx) => {
        if (idx === dateColIdx) return;
        if (isComparisonColumn(h)) {
          if (compColIdx === -1) compColIdx = idx;
          return;
        }
        if (h.includes('instagram')) igColIdx = idx;
        if (h.includes('facebook') || h.includes('pagina de facebook')) fbColIdx = idx;
        if (h === 'total' || h.startsWith('total ')) totalColIdx = idx;
        valueColIndices.push(idx);
      });

      const activeIndices =
        totalColIdx >= 0 && igColIdx >= 0 && fbColIdx >= 0 ? [totalColIdx] : valueColIndices;

      let totalSum = 0;
      let igSum = 0;
      let fbSum = 0;
      let compSum = 0;
      let fileMinDate: string | undefined;
      let fileMaxDate: string | undefined;
      const dailyPoints: Array<{ date: string; value: number }> = [];

      for (const r of dataRows) {
        const dateRaw = r[dateColIdx] || '';
        const dateNorm = stripAccents(dateRaw);
        if (dateNorm === 'total' || dateNorm === 'totales') continue;

        const isoDate = normalizeDateToken(dateRaw);
        if (isoDate) {
          trackDate(isoDate);
          if (!fileMinDate || isoDate < fileMinDate) fileMinDate = isoDate;
          if (!fileMaxDate || isoDate > fileMaxDate) fileMaxDate = isoDate;
        }

        let rowValue = 0;
        for (const colIdx of activeIndices) {
          rowValue += parseLocaleNumber(r[colIdx] || '');
        }
        totalSum += rowValue;

        if (igColIdx >= 0) igSum += parseLocaleNumber(r[igColIdx] || '');
        if (fbColIdx >= 0) fbSum += parseLocaleNumber(r[fbColIdx] || '');
        if (compColIdx >= 0) compSum += parseLocaleNumber(r[compColIdx] || '');

        if (isoDate) {
          dailyPoints.push({ date: isoDate, value: rowValue });
        }
      }

      const roundedTotal = Math.round(totalSum);
      accountTotals[metricKey] += roundedTotal;
      accountHasMetric.add(metricKey);

      const fileHintNorm = stripAccents(`${file.name} ${preambleText} ${joinedHeaders}`);
      const breakdown: MetaCsvFileAudit['platformBreakdown'] = {};
      if (igColIdx >= 0 || fbColIdx >= 0) {
        if (igColIdx >= 0) {
          breakdown.instagram = Math.round(igSum);
          platformTotals.instagram[metricKey] =
            (platformTotals.instagram[metricKey] || 0) + Math.round(igSum);
        }
        if (fbColIdx >= 0) {
          breakdown.facebook = Math.round(fbSum);
          platformTotals.facebook[metricKey] =
            (platformTotals.facebook[metricKey] || 0) + Math.round(fbSum);
        }
      } else if (fileHintNorm.includes('instagram') && !fileHintNorm.includes('facebook')) {
        breakdown.instagram = roundedTotal;
        platformTotals.instagram[metricKey] =
          (platformTotals.instagram[metricKey] || 0) + roundedTotal;
      } else if (fileHintNorm.includes('facebook') && !fileHintNorm.includes('instagram')) {
        breakdown.facebook = roundedTotal;
        platformTotals.facebook[metricKey] =
          (platformTotals.facebook[metricKey] || 0) + roundedTotal;
      }

      if (dailyPoints.length >= 2) {
        const sorted = [...dailyPoints].sort((a, b) => a.date.localeCompare(b.date));
        const peak = sorted.reduce((best, cur) => (cur.value > best.value ? cur : best), sorted[0]);
        const mid = Math.floor(sorted.length / 2);
        const firstHalf = sorted.slice(0, mid).reduce((s, p) => s + p.value, 0);
        const secondHalf = sorted.slice(mid).reduce((s, p) => s + p.value, 0);
        dailyTrends.push({
          metric: metricKey,
          metricLabel: METRIC_LABELS[metricKey],
          days: sorted.length,
          total: roundedTotal,
          dailyAverage: Math.round(roundedTotal / sorted.length),
          peakDate: peak.date,
          peakValue: Math.round(peak.value),
          firstHalfTotal: Math.round(firstHalf),
          secondHalfTotal: Math.round(secondHalf),
          trendPct:
            firstHalf > 0 ? Math.round(((secondHalf - firstHalf) / firstHalf) * 1000) / 10 : null,
          ...(compColIdx >= 0
            ? {
                comparisonTotal: Math.round(compSum),
                comparisonDeltaPct:
                  compSum > 0
                    ? Math.round(((roundedTotal - compSum) / compSum) * 1000) / 10
                    : null,
              }
            : {}),
        });
      }

      fileAudits.push({
        fileName: file.name,
        category: 'serie_diaria',
        categoryLabel: `Serie diaria · ${METRIC_LABELS[metricKey]}`,
        detectedMetrics: [METRIC_LABELS[metricKey]],
        rowCount: dataRows.length,
        dateFrom: fileMinDate,
        dateTo: fileMaxDate,
        totals: { [metricKey]: roundedTotal },
        ...(Object.keys(breakdown).length > 0 ? { platformBreakdown: breakdown } : {}),
        contributedToGlobal: true,
        ...(compColIdx >= 0
          ? {
              note: `Columna de comparación detectada (${formatNumber(compSum)}) y excluida de la suma actual para evitar duplicación.`,
            }
          : {}),
        warnings,
      });
      continue;
    }

    // 6. Fallback: Unknown structure — pass compact sample so Gemini can still read it!
    fileAudits.push({
      fileName: file.name,
      category: 'otro',
      categoryLabel: 'CSV complementario (lectura IA)',
      detectedMetrics: ['Datos adicionales'],
      rowCount: dataRows.length,
      totals: {},
      contributedToGlobal: false,
      note: 'Formato no estándar de Meta: se envía vista previa a Gemini para interpretarlo en el informe detallado.',
      warnings,
      rawSample: buildCompactRawSample(rows, 16),
    });
  }

  // Merge account-level totals with content-table fallback ONLY where account series wasn't uploaded
  const finalTotals: Record<MetaMetricKey, number> = { ...accountTotals };
  const finalDetected = new Set<string>();

  (Object.keys(METRIC_LABELS) as MetaMetricKey[]).forEach((key) => {
    if (accountHasMetric.has(key)) {
      finalDetected.add(METRIC_LABELS[key]);
    } else if (contentHasMetric.has(key)) {
      finalTotals[key] = contentFallbackTotals[key];
      finalDetected.add(METRIC_LABELS[key]);
    }
  });

  // Sort topPosts by reach then views then interactions
  const sortedTopPosts = [...topPosts]
    .sort(
      (a, b) =>
        b.alcance - a.alcance ||
        b.visualizaciones - a.visualizaciones ||
        b.interacciones - a.interacciones
    )
    .slice(0, 8);

  const alcance = Math.max(0, Math.round(finalTotals.alcance));
  const visualizaciones = Math.max(0, Math.round(finalTotals.visualizaciones));
  const visitasPerfil = Math.max(0, Math.round(finalTotals.visitasPerfil));
  const interacciones = Math.max(0, Math.round(finalTotals.interacciones));
  const clicsEnlace = Math.max(0, Math.round(finalTotals.clicsEnlace));
  const nuevosSeguidores = Math.max(0, Math.round(finalTotals.nuevosSeguidores));

  const derivedKpis = {
    frecuencia: alcance > 0 ? Math.round((visualizaciones / alcance) * 100) / 100 : 0,
    tasaInteraccionPct: alcance > 0 ? Math.round((interacciones / alcance) * 10000) / 100 : 0,
    ctrPct: alcance > 0 ? Math.round((clicsEnlace / alcance) * 10000) / 100 : 0,
    tasaVisitaPerfilPct: alcance > 0 ? Math.round((visitasPerfil / alcance) * 10000) / 100 : 0,
  };

  const suggestedPeriod = suggestPeriodFromDates(minDate, maxDate);
  const recognizedFiles = fileAudits.filter((f) => f.category !== 'otro').length;

  const summaryLines: string[] = [
    `RESUMEN DE IMPORTACIÓN (${files.length} archivo${files.length === 1 ? '' : 's'} CSV${suggestedPeriod ? ` · ${suggestedPeriod}` : ''})`,
    `Alcance: ${formatNumber(alcance)} · Visualizaciones: ${formatNumber(visualizaciones)} (frecuencia ${derivedKpis.frecuencia}x) · Interacciones: ${formatNumber(interacciones)} (${derivedKpis.tasaInteraccionPct}%) · Visitas al perfil: ${formatNumber(visitasPerfil)} · Clics en enlace: ${formatNumber(clicsEnlace)} (CTR ${derivedKpis.ctrPct}%) · Nuevos seguidores: ${formatNumber(nuevosSeguidores)}.`,
  ];

  if (dailyTrends.length > 0) {
    const peakHighlights = dailyTrends
      .slice(0, 4)
      .map(
        (t) =>
          `• ${t.metricLabel}: pico el ${t.peakDate} (${formatNumber(t.peakValue)}), promedio ${formatNumber(t.dailyAverage)}/día${t.trendPct !== null ? ` (${t.trendPct >= 0 ? '+' : ''}${t.trendPct}% en la 2da mitad)` : ''}.`
      );
    summaryLines.push(`\nPICOS Y TENDENCIAS DETECTADAS\n${peakHighlights.join('\n')}`);
  }

  if (sortedTopPosts.length > 0) {
    const topLines = sortedTopPosts
      .slice(0, 3)
      .map(
        (p, idx) =>
          `${idx + 1}. [${p.tipo || 'Pieza'}] "${p.titulo}" — Alcance ${formatNumber(p.alcance)}, Interacciones ${formatNumber(p.interacciones)}${p.clics > 0 ? `, Clics ${formatNumber(p.clics)}` : ''}.`
      );
    summaryLines.push(`\nTOP PUBLICACIONES\n${topLines.join('\n')}`);
  }

  if (adsSummary) {
    summaryLines.push(
      `\nPAUTA / META ADS\n• ${adsSummary.campanas} campañas · Inversión total: ${adsSummary.moneda} ${formatNumber(adsSummary.inversionTotal)} · Alcance pauta: ${formatNumber(adsSummary.alcancePauta)} · Clics: ${formatNumber(adsSummary.clicsPauta)} · Resultados: ${formatNumber(adsSummary.resultados)}.`
    );
  }

  return {
    alcance,
    visualizaciones,
    visitasPerfil,
    interacciones,
    clicsEnlace,
    nuevosSeguidores,
    filesProcessed: files.length,
    recognizedFiles,
    detectedMetrics: Array.from(finalDetected),
    dateFrom: minDate,
    dateTo: maxDate,
    suggestedPeriod,
    derivedKpis,
    platformTotals,
    dailyTrends,
    topPosts: sortedTopPosts,
    contentByFormat,
    adsSummary,
    files: fileAudits,
    warnings: globalWarnings,
    fallbackExecutiveSummary: summaryLines.join('\n'),
  };
}

export function parseMetaCsvTexts(
  files: Array<{ name: string; content: string }>
): ParsedMetaCsvResult {
  const bundle = parseMetaCsvBundle(files);
  return {
    alcance: bundle.alcance,
    visualizaciones: bundle.visualizaciones,
    visitasPerfil: bundle.visitasPerfil,
    interacciones: bundle.interacciones,
    clicsEnlace: bundle.clicsEnlace,
    nuevosSeguidores: bundle.nuevosSeguidores,
    filesProcessed: bundle.filesProcessed,
    detectedMetrics: bundle.detectedMetrics,
  };
}
