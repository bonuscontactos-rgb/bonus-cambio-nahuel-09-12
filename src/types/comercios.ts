export type CalcoEstado = 'Pendiente' | 'Entregado' | 'Colocado' | 'Verificado';
export type VisitaEstado = 'Pendiente' | 'Realizada';
export type MesPlan = 1 | 2;
export type ProspectoEstado = 'Por visitar' | 'En negociación' | 'Aprobado para alta' | 'En pausa';

export interface ProspectoItem {
  id: string;
  COMERCIO: string;
  DIRECCION: string | null;
  ZONA: string;
  TELEFONO: string | null;
  ENCARGADO: string | null;
  propuestaBeneficio: string | null;
  estadoNegociacion: ProspectoEstado;
  OBSERVACIONES: string | null;
  fechaCreacion: string;
  ultimaActualizacion?: string | null;
}

export interface ComercioItem {
  ID_COMERCIO: string;
  COMERCIO: string;
  DIRECCION: string | null;
  ZONA: string | null;
  TELEFONO: string | number | null;
  ENCARGADO: string | null;
  PRIORIDAD: string | null;
  ESTADO: string | null;
  DESCUENTO: string | null;
  DIAS_VIGENCIA: string | number | null;
  DETALLE_BENEFICIO: string | null;
  OBSERVACIONES: string | null;
  FECHA_ALTA: string | null;
  cantidadUso?: number;
  visitaEstado?: VisitaEstado;
  visitar?: boolean;
  visitarFechaHora?: string | null;
  calcoEstado?: CalcoEstado;
  calcoFechaHora?: string | null;
  carpita?: boolean;
  carpitaFechaHora?: string | null;
  arrastradoDeMes?: string | null;
  ultimaActualizacion?: string | null;
  mesPlan?: MesPlan;
}

export interface AuditPlanMeta {
  activeMonthKey: string; // YYYY-MM
  activeMonthLabel: string; // e.g. "Diciembre 2026"
  createdAt: string; // DD/MM/AAAA HH:MM
  carryOverFromLabel?: string | null;
  carryOverCount?: number;
}

export interface AuditPlanHistoryRecord {
  id: string;
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. "Noviembre 2026"
  archivedAt: string; // DD/MM/AAAA HH:MM
  totalComercios: number;
  visitasRealizadas: number;
  visitasPendientes: number;
  items: ComercioItem[];
}

export function formatArgentinaDateTime(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Argentina/Tucuman',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';

  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('day')}/${get('month')}/${get('year')} ${hour}:${get('minute')}`;
}

export function getArgentinaTodayYMD(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Tucuman',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? String(date.getFullYear());
  const month = parts.find((p) => p.type === 'month')?.value ?? String(date.getMonth() + 1).padStart(2, '0');
  const day = parts.find((p) => p.type === 'day')?.value ?? String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getArgentinaCurrentMonthKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Tucuman',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? String(date.getFullYear());
  const month = parts.find((p) => p.type === 'month')?.value ?? String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

const MONTH_NAMES_ES = [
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

export function formatMonthKeyLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey.trim());
  if (!match) return monthKey;
  const year = match[1];
  const monthIdx = parseInt(match[2], 10) - 1;
  const monthName = MONTH_NAMES_ES[monthIdx] || match[2];
  return `${monthName} ${year}`;
}

export function resolveVisitaEstado(raw: Pick<ComercioItem, 'visitaEstado' | 'visitar'>): VisitaEstado {
  if (raw.visitaEstado === 'Realizada' || raw.visitaEstado === 'Pendiente') {
    return raw.visitaEstado;
  }
  return raw.visitar ? 'Realizada' : 'Pendiente';
}

export function normalizeZona(rawZona: unknown): string {
  const zonaRaw = String(rawZona ?? '').trim();
  if (!zonaRaw || zonaRaw.toUpperCase() === 'NULL' || zonaRaw.toUpperCase() === 'SIN ZONA') {
    return 'Sin zona';
  }
  return zonaRaw;
}

export function normalizeComercio(raw: any): ComercioItem {
  const zonaNormalized = normalizeZona(raw?.ZONA);
  const estadoRaw = String(raw?.ESTADO || '').trim().toUpperCase();
  const estadoNormalized = estadoRaw || 'ACTIVO';

  const visitaEstado: VisitaEstado =
    raw?.visitaEstado === 'Realizada' || raw?.visitar === true ? 'Realizada' : 'Pendiente';

  return {
    ID_COMERCIO: String(raw?.ID_COMERCIO || `COM-${Math.random().toString(36).slice(2, 8)}`),
    COMERCIO: String(raw?.COMERCIO || 'Comercio sin nombre').trim(),
    DIRECCION: raw?.DIRECCION ? String(raw.DIRECCION).trim() : null,
    ZONA: zonaNormalized,
    TELEFONO: raw?.TELEFONO !== undefined && raw?.TELEFONO !== '' ? raw.TELEFONO : null,
    ENCARGADO: raw?.ENCARGADO ? String(raw.ENCARGADO).trim() : null,
    PRIORIDAD: raw?.PRIORIDAD ? String(raw.PRIORIDAD).trim().toUpperCase() : 'MEDIO',
    ESTADO: estadoNormalized,
    DESCUENTO: raw?.DESCUENTO ? String(raw.DESCUENTO).trim() : null,
    DIAS_VIGENCIA: raw?.DIAS_VIGENCIA !== undefined && raw?.DIAS_VIGENCIA !== '' ? raw.DIAS_VIGENCIA : null,
    DETALLE_BENEFICIO: raw?.DETALLE_BENEFICIO ? String(raw.DETALLE_BENEFICIO).trim() : null,
    OBSERVACIONES: raw?.OBSERVACIONES ? String(raw.OBSERVACIONES).trim() : null,
    FECHA_ALTA: raw?.FECHA_ALTA ? String(raw.FECHA_ALTA).trim() : null,
    cantidadUso: typeof raw?.cantidadUso === 'number' ? raw.cantidadUso : 0,
    visitaEstado,
    visitar: visitaEstado === 'Realizada',
    visitarFechaHora: raw?.visitarFechaHora ? String(raw.visitarFechaHora) : null,
    calcoEstado: raw?.calcoEstado || 'Pendiente',
    calcoFechaHora: raw?.calcoFechaHora ? String(raw.calcoFechaHora) : null,
    carpita: Boolean(raw?.carpita),
    carpitaFechaHora: raw?.carpitaFechaHora ? String(raw.carpitaFechaHora) : null,
    arrastradoDeMes: raw?.arrastradoDeMes ? String(raw.arrastradoDeMes) : null,
    ultimaActualizacion: raw?.ultimaActualizacion
      ? String(raw.ultimaActualizacion)
      : raw?.ULTIMA_ACTUALIZACION
      ? String(raw.ULTIMA_ACTUALIZACION)
      : null,
    mesPlan:
      raw?.mesPlan === 1 || raw?.mesPlan === '1' || raw?.MES_PLAN === 'Mes 1'
        ? 1
        : raw?.mesPlan === 2 || raw?.mesPlan === '2' || raw?.MES_PLAN === 'Mes 2'
        ? 2
        : undefined,
  };
}

export function resolveMesPlan(raw: Pick<ComercioItem, 'mesPlan'>): MesPlan {
  return raw.mesPlan === 2 ? 2 : 1;
}

const LARGE_ZONE_KEYS = new Set(['NORTE', 'SUR', 'YERBA BUENA', 'TAFI VIEJO']);
const INTERIOR_ZONE_KEYS = new Set([
  'TAFI DEL VALLE',
  'CONCEPCION',
  'MONTEROS',
  'BANDA DEL RIO SALI',
  'LA BANDA',
]);

function stripAccentsUpper(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

function getZoneBucketKey(zona: string | null | undefined): string {
  const normalized = normalizeZona(zona);
  return stripAccentsUpper(normalized);
}

function isHighPriority(prioridad: string | null | undefined): boolean {
  const p = stripAccentsUpper(String(prioridad || ''));
  return p === 'URGENTE' || p === 'IMPORTANTE';
}

interface StreetInfo {
  streetName: string;
  streetNum: number;
  blockKey: string;
  sortKey: string;
}

function extractStreetInfo(direccion: string | null | undefined): StreetInfo {
  const raw = stripAccentsUpper(String(direccion || ''));
  if (!raw) {
    return {
      streetName: 'ZZZ_SIN_DIRECCION',
      streetNum: 999999,
      blockKey: 'ZZZ_SIN_DIRECCION',
      sortKey: 'ZZZ_SIN_DIRECCION|999999',
    };
  }

  // Limpiar abreviaturas comunes al inicio para agrupar misma calle/avenida
  const cleaned = raw
    .replace(/^(AV\.?|AVDA\.?|AVENIDA|PJE\.?|PASAJE|CALLE|BV\.?|BOULEVARD|DIAG\.?|DIAGONAL)\s+/i, '')
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const numMatch = /\b(\d{1,5})\b/.exec(cleaned);
  let streetName = cleaned;
  let streetNum = 999999;

  if (numMatch) {
    streetNum = parseInt(numMatch[1], 10);
    const beforeNum = cleaned.slice(0, numMatch.index).trim();
    streetName = beforeNum || cleaned;
  } else {
    // Si tiene intersección ("A Y B", "ESQ"), tomar la arteria principal
    streetName = cleaned.split(/\s+(?:Y|ESQ\.?|ESQUINA|CON)\s+/)[0].trim() || cleaned;
  }

  const blockBucket = streetNum < 999999 ? Math.floor(streetNum / 100) : 9999;
  const blockKey = `${streetName}|${blockBucket}`;
  const paddedNum = String(streetNum).padStart(6, '0');

  return {
    streetName,
    streetNum,
    blockKey,
    sortKey: `${streetName}|${paddedNum}`,
  };
}

function getBrandPrefix(comercioName: string): string {
  return stripAccentsUpper(comercioName)
    .replace(/\b(SUC\.?|SUCURSAL|LOCAL|CENTRAL|CENTRO|YB|NORTE|SUR|\d+)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function rebalanceComerciosMesPlan(items: ComercioItem[]): ComercioItem[] {
  if (items.length === 0) return [];

  const assignments = new Map<string, MesPlan>();
  const totalCounts: Record<MesPlan, number> = { 1: 0, 2: 0 };
  const urgentCounts: Record<MesPlan, number> = { 1: 0, 2: 0 };

  const assignItem = (item: ComercioItem, mes: MesPlan) => {
    assignments.set(item.ID_COMERCIO, mes);
    totalCounts[mes] += 1;
    if (isHighPriority(item.PRIORIDAD)) {
      urgentCounts[mes] += 1;
    }
  };

  const interiorBuckets = new Map<string, ComercioItem[]>();
  const largeBuckets = new Map<string, ComercioItem[]>();
  const otherItems: ComercioItem[] = [];

  items.forEach((item) => {
    const zKey = getZoneBucketKey(item.ZONA);
    if (INTERIOR_ZONE_KEYS.has(zKey)) {
      const list = interiorBuckets.get(zKey) || [];
      list.push(item);
      interiorBuckets.set(zKey, list);
    } else if (LARGE_ZONE_KEYS.has(zKey)) {
      const list = largeBuckets.get(zKey) || [];
      list.push(item);
      largeBuckets.set(zKey, list);
    } else {
      otherItems.push(item);
    }
  });

  // 1. Zonas alejadas / interior: asignar zona completa a Mes 1 o Mes 2 equilibrando cantidades
  const sortedInteriorZones = Array.from(interiorBuckets.entries()).sort(([, aList], [, bList]) => {
    if (bList.length !== aList.length) return bList.length - aList.length;
    const aUrg = aList.filter((c) => isHighPriority(c.PRIORIDAD)).length;
    const bUrg = bList.filter((c) => isHighPriority(c.PRIORIDAD)).length;
    return bUrg - aUrg;
  });

  sortedInteriorZones.forEach(([, zoneItems]) => {
    const zoneUrgents = zoneItems.filter((c) => isHighPriority(c.PRIORIDAD)).length;
    const targetMes: MesPlan =
      totalCounts[1] !== totalCounts[2]
        ? totalCounts[1] < totalCounts[2]
          ? 1
          : 2
        : urgentCounts[1] <= urgentCounts[2]
        ? 1
        : 2;

    zoneItems.forEach((item) => assignItem(item, targetMes));
    void zoneUrgents;
  });

  // 2. Zonas grandes: ordenar por DIRECCION para mantener calles/cuadras/sucursales juntas y dividir 50/50
  const sortedLargeZones = Array.from(largeBuckets.entries()).sort(([, aList], [, bList]) => bList.length - aList.length);

  sortedLargeZones.forEach(([, zoneItems]) => {
    const sorted = [...zoneItems].sort((a, b) => {
      const sa = extractStreetInfo(a.DIRECCION);
      const sb = extractStreetInfo(b.DIRECCION);
      if (sa.sortKey !== sb.sortKey) return sa.sortKey.localeCompare(sb.sortKey);
      return a.COMERCIO.localeCompare(b.COMERCIO);
    });

    const n = sorted.length;
    if (n === 0) return;

    const wantFirstHalfLarger = totalCounts[1] <= totalCounts[2];
    const baseSplit = wantFirstHalfLarger ? Math.ceil(n / 2) : Math.floor(n / 2);

    // Ajustar ligeramente (±1) si el corte cae justo en medio de la misma calle/cuadra o misma marca
    let splitIdx = baseSplit;
    if (splitIdx > 1 && splitIdx < n - 1) {
      const prev = sorted[splitIdx - 1];
      const curr = sorted[splitIdx];
      const sameBlock =
        extractStreetInfo(prev.DIRECCION).blockKey === extractStreetInfo(curr.DIRECCION).blockKey &&
        extractStreetInfo(prev.DIRECCION).streetName !== 'ZZZ_SIN_DIRECCION';
      const sameBrand =
        getBrandPrefix(prev.COMERCIO) &&
        getBrandPrefix(prev.COMERCIO) === getBrandPrefix(curr.COMERCIO);

      if (sameBlock || sameBrand) {
        const nextItem = sorted[splitIdx + 1];
        const prevPrevItem = sorted[splitIdx - 2];
        const nextSameBlock =
          nextItem &&
          extractStreetInfo(curr.DIRECCION).blockKey === extractStreetInfo(nextItem.DIRECCION).blockKey;
        const prevSameBlock =
          prevPrevItem &&
          extractStreetInfo(prevPrevItem.DIRECCION).blockKey === extractStreetInfo(prev.DIRECCION).blockKey;

        if (!nextSameBlock && Math.abs((splitIdx + 1) - (n - (splitIdx + 1))) <= 2) {
          splitIdx = splitIdx + 1;
        } else if (!prevSameBlock && Math.abs((splitIdx - 1) - (n - (splitIdx - 1))) <= 2) {
          splitIdx = splitIdx - 1;
        }
      }
    }

    const firstHalf = sorted.slice(0, splitIdx);
    const secondHalf = sorted.slice(splitIdx);

    const firstUrgents = firstHalf.filter((c) => isHighPriority(c.PRIORIDAD)).length;
    const secondUrgents = secondHalf.filter((c) => isHighPriority(c.PRIORIDAD)).length;

    // Elegir orientación (firstHalf -> Mes 1 vs Mes 2) para balancear totales globales y urgentes/importantes
    const diffIfFirstTo1 =
      Math.abs((totalCounts[1] + firstHalf.length) - (totalCounts[2] + secondHalf.length)) +
      Math.abs((urgentCounts[1] + firstUrgents) - (urgentCounts[2] + secondUrgents)) * 2;
    const diffIfFirstTo2 =
      Math.abs((totalCounts[1] + secondHalf.length) - (totalCounts[2] + firstHalf.length)) +
      Math.abs((urgentCounts[1] + secondUrgents) - (urgentCounts[2] + firstUrgents)) * 2;

    const firstMes: MesPlan = diffIfFirstTo1 <= diffIfFirstTo2 ? 1 : 2;
    const secondMes: MesPlan = firstMes === 1 ? 2 : 1;

    firstHalf.forEach((item) => assignItem(item, firstMes));
    secondHalf.forEach((item) => assignItem(item, secondMes));
  });

  // 3. TELEFONICO, Sin zona y demás: repartir parejo equilibrando prioridades urgentes/importantes y totales
  const otherSorted = [...otherItems].sort((a, b) => {
    const ua = isHighPriority(a.PRIORIDAD) ? 0 : 1;
    const ub = isHighPriority(b.PRIORIDAD) ? 0 : 1;
    if (ua !== ub) return ua - ub;
    const za = getZoneBucketKey(a.ZONA);
    const zb = getZoneBucketKey(b.ZONA);
    if (za !== zb) return za.localeCompare(zb);
    const sa = extractStreetInfo(a.DIRECCION).sortKey;
    const sb = extractStreetInfo(b.DIRECCION).sortKey;
    if (sa !== sb) return sa.localeCompare(sb);
    return a.COMERCIO.localeCompare(b.COMERCIO);
  });

  const otherZoneCounts: Record<string, Record<MesPlan, number>> = {};

  otherSorted.forEach((item) => {
    const zKey = getZoneBucketKey(item.ZONA);
    if (!otherZoneCounts[zKey]) {
      otherZoneCounts[zKey] = { 1: 0, 2: 0 };
    }

    let chosenMes: MesPlan;
    if (isHighPriority(item.PRIORIDAD) && urgentCounts[1] !== urgentCounts[2]) {
      chosenMes = urgentCounts[1] < urgentCounts[2] ? 1 : 2;
    } else if (otherZoneCounts[zKey][1] !== otherZoneCounts[zKey][2]) {
      chosenMes = otherZoneCounts[zKey][1] < otherZoneCounts[zKey][2] ? 1 : 2;
    } else {
      chosenMes = totalCounts[1] <= totalCounts[2] ? 1 : 2;
    }

    otherZoneCounts[zKey][chosenMes] += 1;
    assignItem(item, chosenMes);
  });

  return items.map((item) => ({
    ...item,
    mesPlan: assignments.get(item.ID_COMERCIO) ?? 1,
  }));
}

export function assignMesPlanForNewComercio(
  candidate: Pick<ComercioItem, 'ZONA' | 'DIRECCION' | 'PRIORIDAD'>,
  existingItems: ComercioItem[]
): MesPlan {
  if (existingItems.length === 0) return 1;

  let count1 = 0;
  let count2 = 0;
  let urgent1 = 0;
  let urgent2 = 0;
  let zoneCount1 = 0;
  let zoneCount2 = 0;

  const candidateZoneKey = getZoneBucketKey(candidate.ZONA);
  const candidateStreet = extractStreetInfo(candidate.DIRECCION);
  let streetMatch1 = 0;
  let streetMatch2 = 0;

  existingItems.forEach((item) => {
    const m = resolveMesPlan(item);
    if (m === 1) count1 += 1;
    else count2 += 1;

    if (isHighPriority(item.PRIORIDAD)) {
      if (m === 1) urgent1 += 1;
      else urgent2 += 1;
    }

    if (getZoneBucketKey(item.ZONA) === candidateZoneKey) {
      if (m === 1) zoneCount1 += 1;
      else zoneCount2 += 1;

      if (
        candidateStreet.streetName !== 'ZZZ_SIN_DIRECCION' &&
        extractStreetInfo(item.DIRECCION).streetName === candidateStreet.streetName
      ) {
        if (m === 1) streetMatch1 += 1;
        else streetMatch2 += 1;
      }
    }
  });

  // 1. Si es zona del interior ya presente en el plan, mantener toda la localidad en el mismo mes
  if (INTERIOR_ZONE_KEYS.has(candidateZoneKey) && zoneCount1 + zoneCount2 > 0) {
    if (zoneCount1 !== zoneCount2) {
      return zoneCount1 > zoneCount2 ? 1 : 2;
    }
  }

  // 2. Si es urgente/importante y hay desbalance de urgentes/importantes, equilibrar
  if (isHighPriority(candidate.PRIORIDAD) && urgent1 !== urgent2) {
    return urgent1 < urgent2 ? 1 : 2;
  }

  // 3. Si es zona grande con coincidencia en la misma calle y el balance global no se descompensa demasiado
  if (LARGE_ZONE_KEYS.has(candidateZoneKey) && streetMatch1 !== streetMatch2 && Math.abs(count1 - count2) <= 2) {
    return streetMatch1 > streetMatch2 ? 1 : 2;
  }

  // 4. Equilibrar por zona si hay diferencia, sino equilibrar 50/50 global
  if (zoneCount1 !== zoneCount2 && Math.abs(count1 - count2) <= 1) {
    return zoneCount1 < zoneCount2 ? 1 : 2;
  }

  return count1 <= count2 ? 1 : 2;
}

const VALID_PROSPECTO_ESTADOS: Set<ProspectoEstado> = new Set([
  'Por visitar',
  'En negociación',
  'Aprobado para alta',
  'En pausa',
]);

export function normalizeProspecto(raw: any): ProspectoItem {
  const estadoRaw = String(raw?.estadoNegociacion || '').trim() as ProspectoEstado;
  const estadoNegociacion: ProspectoEstado = VALID_PROSPECTO_ESTADOS.has(estadoRaw)
    ? estadoRaw
    : 'Por visitar';

  return {
    id: String(raw?.id || `PROS-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    COMERCIO: String(raw?.COMERCIO || 'Comercio sin nombre').trim(),
    DIRECCION: raw?.DIRECCION ? String(raw.DIRECCION).trim() : null,
    ZONA: normalizeZona(raw?.ZONA),
    TELEFONO: raw?.TELEFONO ? String(raw.TELEFONO).trim() : null,
    ENCARGADO: raw?.ENCARGADO ? String(raw.ENCARGADO).trim() : null,
    propuestaBeneficio: raw?.propuestaBeneficio ? String(raw.propuestaBeneficio).trim() : null,
    estadoNegociacion,
    OBSERVACIONES: raw?.OBSERVACIONES ? String(raw.OBSERVACIONES).trim() : null,
    fechaCreacion: raw?.fechaCreacion ? String(raw.fechaCreacion) : formatArgentinaDateTime(),
    ultimaActualizacion: raw?.ultimaActualizacion ? String(raw.ultimaActualizacion) : null,
  };
}
