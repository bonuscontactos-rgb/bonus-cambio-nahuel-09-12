export type GastoEstado = 'Pagado' | 'Pendiente';

export const GASTO_CATEGORIAS_BASE = [
  'Sueldos',
  'Imprenta',
  'Promotora',
  'Eventos',
  'Servicios / Varios',
] as const;

export const CUSTOM_CATEGORIA_VALUE = '__CUSTOM__';

export interface GastoItem {
  id: string;
  fecha: string; // YYYY-MM-DD
  categoria: string;
  concepto: string;
  proveedor: string;
  monto: number;
  estado: GastoEstado;
  observaciones: string;
  createdAt: string; // DD/MM/AAAA HH:MM
  updatedAt: string; // DD/MM/AAAA HH:MM
}

export const ARGENTINA_TIMEZONE = 'America/Argentina/Tucuman';

export function getArgentinaTodayYmd(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: ARGENTINA_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function getArgentinaCurrentMonthKey(): string {
  return getArgentinaTodayYmd().slice(0, 7);
}

export function formatArgentinaDateTime(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('es-AR', {
      timeZone: ARGENTINA_TIMEZONE,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const dd = parts.find((p) => p.type === 'day')?.value ?? '01';
    const mm = parts.find((p) => p.type === 'month')?.value ?? '01';
    const yyyy = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const min = parts.find((p) => p.type === 'minute')?.value ?? '00';
    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
  } catch {
    const dd = String(date.getDate()).padStart(2, '0');
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const yyyy = date.getFullYear();
    const hh = String(date.getHours()).padStart(2, '0');
    const min = String(date.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
  }
}

export function formatYmdToDisplay(ymd: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '—';
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

export function formatMonthKeyLabel(monthKey: string): string {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-');
  const monthNames = [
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
  const idx = Number(m) - 1;
  const label = monthNames[idx] ?? m;
  return `${label} ${y}`;
}

export function normalizeGastoItem(raw: unknown): GastoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = String(obj.id ?? '').trim();
  if (!id) return null;

  const rawFecha = String(obj.fecha ?? '').trim();
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(rawFecha) ? rawFecha : getArgentinaTodayYmd();
  const categoria = String(obj.categoria ?? '').trim() || 'Servicios / Varios';
  const concepto = String(obj.concepto ?? '').trim() || 'Sin concepto';
  const proveedor = String(obj.proveedor ?? '').trim();
  const parsedMonto = Number(obj.monto);
  const monto = Number.isFinite(parsedMonto) && parsedMonto >= 0 ? parsedMonto : 0;
  const estado: GastoEstado = obj.estado === 'Pendiente' ? 'Pendiente' : 'Pagado';
  const observaciones = String(obj.observaciones ?? '').trim();
  const nowStr = formatArgentinaDateTime();
  const createdAt = String(obj.createdAt ?? '').trim() || nowStr;
  const updatedAt = String(obj.updatedAt ?? '').trim() || createdAt;

  return {
    id,
    fecha,
    categoria,
    concepto,
    proveedor,
    monto,
    estado,
    observaciones,
    createdAt,
    updatedAt,
  };
}
