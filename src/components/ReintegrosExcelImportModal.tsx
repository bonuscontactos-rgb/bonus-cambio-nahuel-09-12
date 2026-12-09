import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import type {
  ConsolidatedReintegroRecord,
  ReintegroProgram,
  ReintegroRequest,
  ReintegrosConfig,
} from '../types/reintegros';
import { sanitizeFirestoreId } from '../utils/calculations';
import { getArgentinaNowDateTimeLocal, getSafeExternalUrl } from '../utils/commercialHelpers';
import {
  findPossibleDuplicateRequests,
  formatArsAmount,
  parseExcelDateTimeLocal,
  parseExcelDateToYmd,
  parseExcelNumber,
} from '../utils/reintegrosHelpers';

export type ReintegroImportTarget = ReintegroProgram | 'consolidado';

interface ReintegrosExcelImportModalProps {
  open: boolean;
  defaultTarget: ReintegroImportTarget;
  existingRequests: ReintegroRequest[];
  existingConsolidated: ConsolidatedReintegroRecord[];
  config: ReintegrosConfig;
  onClose: () => void;
  onImportRequests: (requests: ReintegroRequest[]) => void;
  onImportConsolidated: (records: ConsolidatedReintegroRecord[]) => void;
}

interface FieldSpec {
  key: string;
  label: string;
  required?: boolean;
  hints: string[];
}

const REQUEST_FIELD_SPECS: Record<ReintegroProgram, FieldSpec[]> = {
  magoya: [
    { key: 'fechaHoraSolicitud', label: 'Fecha y hora solicitud', hints: ['marca temporal', 'fecha', 'solicitud'] },
    { key: 'nombreApellido', label: 'Apellido y nombre', required: true, hints: ['apellido', 'nombre', 'usuario'] },
    { key: 'dni', label: 'DNI', hints: ['dni', 'documento'] },
    { key: 'alias', label: 'Alias transferencia', hints: ['alias', 'cbu', 'cvu'] },
    { key: 'tipoUsuario', label: 'Tipo de usuario', hints: ['tipo de usuario', 'perfil', 'usuario'] },
    { key: 'empresaNombre', label: 'Empresa o institución', hints: ['empresa', 'instituci'] },
    { key: 'comercio', label: 'Comercio', hints: ['comercio', 'local'] },
    { key: 'domicilioComercio', label: 'Domicilio / sucursal', hints: ['domicilio', 'sucursal', 'direcci'] },
    { key: 'montoCompra', label: 'Monto de la compra', hints: ['monto de la compra', 'monto compra', 'total compra'] },
    { key: 'ticketUrl', label: 'Ticket de compra (Drive / URL)', hints: ['ticket', 'foto', 'adjunto', 'drive'] },
    { key: 'montoSolicitado', label: 'Monto solicitado a reintegrar', hints: ['solicitado', 'reintegrar', 'monto a reintegrar'] },
    { key: 'motivoReclamo', label: 'Motivo del reclamo', hints: ['motivo', 'reclamo', 'ocurri'] },
    { key: 'telefono', label: 'Teléfono de contacto', hints: ['tel', 'celular', 'whatsapp'] },
    { key: 'observacionMiguel', label: 'Observación de Miguel', hints: ['observaci', 'miguel'] },
    { key: 'estadoTicket', label: 'Estado ticket digital', hints: ['ticket digital', 'estado del ticket'] },
    { key: 'estadoRevision', label: 'Estado de revisión', hints: ['revisi'] },
    { key: 'transferencia', label: 'Transferencia realizada', hints: ['transferencia realizada', 'transferido'] },
    { key: 'observacionRamiro', label: 'Observación de Ramiro', hints: ['ramiro'] },
    { key: 'comprobanteUrl', label: 'Comprobante (Drive / URL)', hints: ['comprobante'] },
    { key: 'fechaTransferencia', label: 'Fecha efectiva transferencia', hints: ['fecha de transferencia', 'fecha transferencia', 'fecha efectiva'] },
    { key: 'montoReintegrado', label: 'Monto efectivamente reintegrado', hints: ['efectivamente reintegrado', 'monto reintegrado'] },
    { key: 'estadoOperacion', label: 'Estado de operación', hints: ['operaci', 'cierre', 'cerrada'] },
  ],
  promo_duplica: [
    { key: 'fechaHoraSolicitud', label: 'Fecha y hora solicitud', hints: ['marca temporal', 'fecha', 'solicitud'] },
    { key: 'nombreApellido', label: 'Nombre y apellido', required: true, hints: ['nombre', 'apellido', 'usuario'] },
    { key: 'dni', label: 'DNI', hints: ['dni', 'documento'] },
    { key: 'alias', label: 'Alias transferencia', hints: ['alias', 'cbu', 'cvu'] },
    { key: 'tipoUsuario', label: 'Tipo de usuario', hints: ['tipo de usuario'] },
    { key: 'empresaNombre', label: 'Empresa o institución', hints: ['empresa', 'instituci'] },
    { key: 'comercio', label: 'Comercio', hints: ['comercio', 'local'] },
    { key: 'domicilioComercio', label: 'Domicilio / sucursal', hints: ['domicilio', 'sucursal', 'direcci'] },
    { key: 'montoCompra', label: 'Monto compra sin descuento', hints: ['sin descuento', 'original', 'monto de compra'] },
    { key: 'porcentajeDescuento', label: '% Descuento realizado', hints: ['porcentaje', 'descuento', '%'] },
    { key: 'montoFinalCompra', label: 'Monto final con descuento', hints: ['final', 'abonado', 'con descuento'] },
    { key: 'ticketUrl', label: 'Foto del ticket (Drive / URL)', hints: ['ticket', 'foto', 'drive'] },
    { key: 'montoSolicitado', label: 'Monto solicitado a reintegrar', hints: ['solicitado', 'reintegrar'] },
    { key: 'telefono', label: 'Teléfono', hints: ['tel', 'celular', 'whatsapp'] },
    { key: 'observacionMiguel', label: 'Observación de Miguel', hints: ['observaci', 'miguel'] },
    { key: 'estadoTicket', label: 'Estado ticket digital', hints: ['ticket digital', 'estado del ticket'] },
    { key: 'estadoRevision', label: 'Estado de revisión', hints: ['revisi'] },
    { key: 'transferencia', label: 'Transferencia realizada', hints: ['transferencia'] },
    { key: 'comprobanteUrl', label: 'Comprobante (Drive / URL)', hints: ['comprobante'] },
    { key: 'fechaTransferencia', label: 'Fecha efectiva transferencia', hints: ['fecha de transferencia', 'fecha transferencia'] },
    { key: 'montoReintegrado', label: 'Monto efectivamente reintegrado', hints: ['efectivamente reintegrado', 'monto reintegrado'] },
    { key: 'estadoOperacion', label: 'Estado de operación', hints: ['operaci', 'concluida'] },
  ],
  comodin: [
    { key: 'fechaHoraSolicitud', label: 'Fecha y hora solicitud', hints: ['marca temporal', 'fecha', 'solicitud'] },
    { key: 'tipoComodin', label: 'Tipo de comodín', hints: ['comod'] },
    { key: 'nombreApellido', label: 'Apellido y nombre', required: true, hints: ['apellido', 'nombre', 'usuario'] },
    { key: 'dni', label: 'DNI', hints: ['dni', 'documento'] },
    { key: 'alias', label: 'Alias transferencia', hints: ['alias', 'cbu', 'cvu'] },
    { key: 'tipoUsuario', label: 'Tipo de usuario', hints: ['tipo de usuario'] },
    { key: 'empresaNombre', label: 'Empresa o institución', hints: ['empresa', 'instituci'] },
    { key: 'comercio', label: 'Comercio / prestador', hints: ['comercio', 'prestador'] },
    { key: 'domicilioComercio', label: 'Dirección del comercio', hints: ['direcci', 'domicilio', 'sucursal'] },
    { key: 'montoCompra', label: 'Monto de compra', hints: ['monto de compra', 'compra'] },
    { key: 'ticketUrl', label: 'Foto del ticket (Drive / URL)', hints: ['ticket', 'foto', 'drive'] },
    { key: 'montoSolicitado', label: 'Monto solicitado a reintegrar', hints: ['solicitado', 'reintegrar'] },
    { key: 'telefono', label: 'Teléfono de contacto', hints: ['tel', 'celular', 'whatsapp'] },
    { key: 'corresponde', label: '¿Corresponde?', hints: ['corresponde'] },
    { key: 'montoValidado', label: 'Monto final validado', hints: ['validado', 'final'] },
    { key: 'observacionMiguel', label: 'Observación de Miguel', hints: ['observaci', 'miguel'] },
    { key: 'estadoRevision', label: 'Estado de revisión', hints: ['revisi'] },
    { key: 'transferencia', label: 'Transferencia realizada', hints: ['transferencia'] },
    { key: 'comprobanteUrl', label: 'Comprobante (Drive / URL)', hints: ['comprobante'] },
    { key: 'fechaTransferencia', label: 'Fecha efectiva transferencia', hints: ['fecha de transferencia', 'fecha transferencia'] },
    { key: 'montoReintegrado', label: 'Monto reintegrado', hints: ['reintegrado'] },
    { key: 'estadoOperacion', label: 'Estado de operación', hints: ['operaci', 'concluida'] },
  ],
};

const CONSOLIDATED_FIELD_SPECS: FieldSpec[] = [
  { key: 'fechaSolicitud', label: 'Fecha de solicitud', hints: ['fecha solicitud', 'fecha de solicitud', 'fecha'] },
  { key: 'fechaTransferencia', label: 'Fecha de transferencia (opcional)', hints: ['transferencia', 'pago'] },
  { key: 'tipoReintegro', label: 'Tipo de reintegro (Magoya / Promo / Comodín)', hints: ['tipo', 'beneficio', 'programa', 'motivo'] },
  { key: 'nombreUsuario', label: 'Nombre del usuario', required: true, hints: ['usuario', 'nombre', 'apellido', 'beneficiario'] },
  { key: 'empresaNombre', label: 'Empresa o institución', hints: ['empresa', 'instituci'] },
  { key: 'comercio', label: 'Comercio', hints: ['comercio', 'local', 'prestador'] },
  { key: 'montoReintegrado', label: 'Monto reintegrado ($)', hints: ['monto', 'importe', 'reintegro', 'total'] },
  { key: 'observaciones', label: 'Observaciones', hints: ['obs', 'detalle', 'nota'] },
];

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function autoMapColumns(headers: string[], specs: FieldSpec[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const usedHeaders = new Set<string>();
  const normHeaders = headers.map((h) => ({ raw: h, norm: normalizeHeader(h) }));

  for (const spec of specs) {
    let best: string | null = null;
    for (const hint of spec.hints) {
      const found = normHeaders.find(
        (h) => !usedHeaders.has(h.raw) && h.norm.includes(normalizeHeader(hint))
      );
      if (found) {
        best = found.raw;
        break;
      }
    }
    if (best) {
      mapping[spec.key] = best;
      usedHeaders.add(best);
    } else {
      mapping[spec.key] = '';
    }
  }
  return mapping;
}

function mapOptionByLabel(
  options: ReintegrosConfig['dropdowns']['estadoTicket'],
  rawText: unknown,
  fallbackId: string
): string {
  const clean = normalizeHeader(String(rawText || ''));
  if (!clean) return fallbackId;
  const exact = options.find((o) => normalizeHeader(o.label) === clean);
  if (exact) return exact.id;
  const partial = options.find(
    (o) => clean.includes(normalizeHeader(o.label)) || normalizeHeader(o.label).includes(clean)
  );
  return partial ? partial.id : fallbackId;
}

function detectProgramFromText(raw: unknown): ReintegroProgram {
  const s = normalizeHeader(String(raw || ''));
  if (s.includes('duplica') || s.includes('promo')) return 'promo_duplica';
  if (s.includes('comod')) return 'comodin';
  return 'magoya';
}

export const ReintegrosExcelImportModal: React.FC<ReintegrosExcelImportModalProps> = ({
  open,
  defaultTarget,
  existingRequests,
  existingConsolidated,
  config,
  onClose,
  onImportRequests,
  onImportConsolidated,
}) => {
  const [target, setTarget] = useState<ReintegroImportTarget>(defaultTarget);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [fileName, setFileName] = useState('');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [parseError, setParseError] = useState('');
  const [report, setReport] = useState<{
    imported: number;
    skipped: number;
    rejected: number;
    details: string[];
  } | null>(null);

  const activeSpecs = useMemo(() => {
    return target === 'consolidado' ? CONSOLIDATED_FIELD_SPECS : REQUEST_FIELD_SPECS[target];
  }, [target]);

  const loadSheetData = (wb: XLSX.WorkBook, sheetName: string, currentTarget: ReintegroImportTarget) => {
    const ws = wb.Sheets[sheetName];
    if (!ws) return;
    // Read raw values only (never evaluate macros/formulas dynamically)
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      defval: '',
    });

    // Find first non-empty header row
    let headerIdx = 0;
    for (let i = 0; i < Math.min(matrix.length, 15); i++) {
      const nonEmpty = (matrix[i] || []).filter((c) => String(c ?? '').trim() !== '').length;
      if (nonEmpty >= 2) {
        headerIdx = i;
        break;
      }
    }

    const headerRow = (matrix[headerIdx] || []).map((c, idx) => {
      const label = String(c ?? '').trim();
      return label || `Columna_${idx + 1}`;
    });

    // Skip blank or formula-extended empty rows
    const dataRows: Record<string, unknown>[] = [];
    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const rowArr = matrix[r] || [];
      const meaningfulValues = rowArr.filter((v) => {
        const str = String(v ?? '').trim();
        return str !== '' && str !== '-' && str !== '0' && str !== '#N/A' && str !== '#VALUE!';
      });
      if (meaningfulValues.length === 0) continue;

      const obj: Record<string, unknown> = {};
      headerRow.forEach((h, i) => {
        obj[h] = rowArr[i] ?? '';
      });
      dataRows.push(obj);
    }

    const specs =
      currentTarget === 'consolidado'
        ? CONSOLIDATED_FIELD_SPECS
        : REQUEST_FIELD_SPECS[currentTarget];
    setSelectedSheet(sheetName);
    setHeaders(headerRow);
    setRawRows(dataRows);
    setColumnMap(autoMapColumns(headerRow, specs));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError('');
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const buffer = ev.target?.result;
        // Disable VBA/macro execution; read stored cached values safely
        const wb = XLSX.read(buffer, {
          type: 'array',
          cellDates: true,
          cellFormula: false,
          cellHTML: false,
          bookVBA: false,
        });
        if (!wb.SheetNames.length) {
          setParseError('El archivo no contiene hojas legibles.');
          return;
        }
        setWorkbook(wb);
        setSheetNames(wb.SheetNames);
        // Prefer operational control sheet if both exist, or first sheet
        const firstSheet = wb.SheetNames[0];
        loadSheetData(wb, firstSheet, target);
        setStep(2);
      } catch {
        setParseError('No se pudo leer el archivo Excel. Verificá que sea un .xlsx o .xls válido.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  // Preview + validation + duplicate detection for Step 3
  const previewAnalysis = useMemo(() => {
    if (step < 3) return null;

    const validItems: Array<{
      rowIndex: number;
      summary: string;
      dateText: string;
      amountText: string;
      isDuplicate: boolean;
      dupReason: string;
      request?: ReintegroRequest;
      consolidated?: ConsolidatedReintegroRecord;
    }> = [];
    const rejectedItems: Array<{ rowIndex: number; reason: string }> = [];

    const seenExternalKeys = new Set<string>(
      existingRequests
        .map((r) => r.externalSourceId)
        .filter((x): x is string => Boolean(x))
    );
    const seenBatchFingerprints = new Set<string>();
    const nowIso = new Date().toISOString();

    rawRows.forEach((row, idx) => {
      const getVal = (key: string) => {
        const col = columnMap[key];
        return col ? row[col] : '';
      };

      if (target === 'consolidado') {
        const nombreUsuario = String(getVal('nombreUsuario') ?? '').trim();
        const comercio = String(getVal('comercio') ?? '').trim();
        const empresaNombre = String(getVal('empresaNombre') ?? '').trim();
        const fechaSolicitud = parseExcelDateToYmd(getVal('fechaSolicitud'));
        // NEVER fabricate transfer date if empty in historical Excel
        const fechaTransferencia = parseExcelDateToYmd(getVal('fechaTransferencia'));
        const montoReintegrado = parseExcelNumber(getVal('montoReintegrado'));
        const program = detectProgramFromText(getVal('tipoReintegro'));

        if (!nombreUsuario && !comercio && montoReintegrado === null) {
          rejectedItems.push({ rowIndex: idx + 2, reason: 'Fila vacía o sin datos identificables.' });
          return;
        }

        const fingerprint = `cons|${program}|${fechaSolicitud}|${fechaTransferencia}|${nombreUsuario.toLowerCase()}|${comercio.toLowerCase()}|${montoReintegrado ?? 'null'}`;
        const existsInState = existingConsolidated.some(
          (c) =>
            c.program === program &&
            c.nombreUsuario.toLowerCase() === nombreUsuario.toLowerCase() &&
            c.fechaSolicitud === fechaSolicitud &&
            c.fechaTransferencia === fechaTransferencia &&
            c.montoReintegrado === montoReintegrado &&
            c.comercio.toLowerCase() === comercio.toLowerCase()
        );
        const isDuplicate = existsInState || seenBatchFingerprints.has(fingerprint);
        seenBatchFingerprints.add(fingerprint);

        const mes = /^\d{4}-\d{2}/.test(fechaTransferencia)
          ? fechaTransferencia.slice(0, 7)
          : /^\d{4}-\d{2}/.test(fechaSolicitud)
            ? fechaSolicitud.slice(0, 7)
            : '';

        const record: ConsolidatedReintegroRecord = {
          id: sanitizeFirestoreId('conshist'),
          origin: 'excel_historico',
          program,
          fechaSolicitud,
          fechaTransferencia,
          mes,
          nombreUsuario: nombreUsuario || 'Sin nombre',
          empresaNombre,
          comercio,
          montoReintegrado,
          observaciones: String(getVal('observaciones') ?? '').trim().slice(0, 600),
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };

        validItems.push({
          rowIndex: idx + 2,
          summary: `${record.nombreUsuario} — ${record.comercio || 'Sin comercio'}`,
          dateText: fechaTransferencia || fechaSolicitud || 'Sin fecha',
          amountText: formatArsAmount(montoReintegrado),
          isDuplicate,
          dupReason: isDuplicate ? 'Registro histórico idéntico ya existente o repetido en archivo' : '',
          consolidated: record,
        });
      } else {
        const nombreApellido = String(getVal('nombreApellido') ?? '').trim();
        const dni = String(getVal('dni') ?? '').trim();
        const comercio = String(getVal('comercio') ?? '').trim();
        const fechaHoraSolicitud = parseExcelDateTimeLocal(getVal('fechaHoraSolicitud'));
        const montoCompra = parseExcelNumber(getVal('montoCompra'));
        const montoSolicitado = parseExcelNumber(getVal('montoSolicitado'));
        const montoValidado = parseExcelNumber(getVal('montoValidado'));
        const montoReintegrado = parseExcelNumber(getVal('montoReintegrado'));
        const fechaTransferencia = parseExcelDateToYmd(getVal('fechaTransferencia'));

        if (!nombreApellido && !dni && !comercio) {
          rejectedItems.push({
            rowIndex: idx + 2,
            reason: 'Fila sin nombre, DNI ni comercio (posible fila de fórmula vacía).',
          });
          return;
        }

        const rawTicket = String(getVal('ticketUrl') ?? '').trim();
        const safeTicket = getSafeExternalUrl(rawTicket);
        const rawComp = String(getVal('comprobanteUrl') ?? '').trim();
        const safeComp = getSafeExternalUrl(rawComp);

        const extId = `xlsx_${target}_${fechaHoraSolicitud || idx}_${dni.replace(/\D/g, '')}_${comercio.toLowerCase().slice(0, 20)}_${montoSolicitado ?? 0}`;

        const possibleDups = findPossibleDuplicateRequests(
          {
            program: target,
            dni,
            fechaHoraSolicitud,
            comercio,
            montoSolicitado,
            ticketUrl: safeTicket || undefined,
          },
          existingRequests
        );
        const isDuplicate =
          seenExternalKeys.has(extId) ||
          seenBatchFingerprints.has(extId) ||
          possibleDups.length > 0;
        seenBatchFingerprints.add(extId);

        const revKey =
          target === 'promo_duplica'
            ? 'promoRevision'
            : target === 'comodin'
              ? 'comodinRevision'
              : 'magoyaRevision';
        const trKey =
          target === 'promo_duplica'
            ? 'promoTransferencia'
            : target === 'comodin'
              ? 'comodinTransferencia'
              : 'magoyaTransferencia';
        const compKey =
          target === 'promo_duplica'
            ? 'promoComprobante'
            : target === 'comodin'
              ? 'comodinComprobante'
              : 'magoyaComprobante';
        const opKey =
          target === 'promo_duplica'
            ? 'promoOperacion'
            : target === 'comodin'
              ? 'comodinOperacion'
              : 'magoyaOperacion';

        const req: ReintegroRequest = {
          id: sanitizeFirestoreId(
            target === 'magoya' ? 'mag' : target === 'promo_duplica' ? 'pdp' : 'com'
          ),
          program: target,
          source: 'excel',
          externalSourceId: extId,
          externalSourceName: `${fileName} (${selectedSheet})`,
          importedAt: nowIso,
          // Historical Excel import MUST NOT generate mass unread notifications
          isUnread: false,
          fechaHoraSolicitud,
          nombreApellido: nombreApellido || 'Sin nombre',
          dni,
          alias: String(getVal('alias') ?? '').trim(),
          tipoUsuarioId: mapOptionByLabel(
            config.dropdowns.tiposUsuario,
            getVal('tipoUsuario'),
            'empresa'
          ),
          empresaId: '',
          empresaNombre: String(getVal('empresaNombre') ?? '').trim(),
          comercio,
          domicilioComercio: String(getVal('domicilioComercio') ?? '').trim(),
          montoCompra,
          montoSolicitado,
          telefono: String(getVal('telefono') ?? '').trim(),
          ticketFile: safeTicket
            ? {
                name: safeTicket.includes('drive.google.com')
                  ? 'Ticket en Google Drive'
                  : 'Enlace de ticket',
                url: safeTicket,
                source: safeTicket.includes('drive.google.com') ? 'drive' : 'link',
                uploadedAt: nowIso,
              }
            : null,
          motivoReclamo:
            target === 'magoya' ? String(getVal('motivoReclamo') ?? '').trim() : '',
          porcentajeDescuento:
            target === 'promo_duplica' ? parseExcelNumber(getVal('porcentajeDescuento')) : null,
          montoFinalCompra:
            target === 'promo_duplica' ? parseExcelNumber(getVal('montoFinalCompra')) : null,
          tipoComodinId:
            target === 'comodin'
              ? mapOptionByLabel(config.dropdowns.tiposComodin, getVal('tipoComodin'), '')
              : '',
          correspondeId:
            target === 'comodin'
              ? mapOptionByLabel(
                  config.dropdowns.comodinCorresponde,
                  getVal('corresponde'),
                  'pendiente'
                )
              : 'pendiente',
          estadoTicketId:
            target !== 'comodin'
              ? mapOptionByLabel(config.dropdowns.estadoTicket, getVal('estadoTicket'), '')
              : '',
          observacionMiguel: String(getVal('observacionMiguel') ?? '').trim(),
          estadoRevisionId: mapOptionByLabel(
            config.dropdowns[revKey],
            getVal('estadoRevision'),
            'pendiente'
          ),
          transferenciaId: mapOptionByLabel(
            config.dropdowns[trKey],
            getVal('transferencia'),
            'pendiente'
          ),
          observacionRamiro: String(getVal('observacionRamiro') ?? '').trim(),
          controlComprobanteId: mapOptionByLabel(
            config.dropdowns[compKey],
            safeComp ? 'Recibido y cargado' : '',
            'pendiente'
          ),
          comprobanteFile: safeComp
            ? {
                name: safeComp.includes('drive.google.com')
                  ? 'Comprobante en Google Drive'
                  : 'Enlace de comprobante',
                url: safeComp,
                source: safeComp.includes('drive.google.com') ? 'drive' : 'link',
                uploadedAt: nowIso,
              }
            : null,
          estadoOperacionId: mapOptionByLabel(
            config.dropdowns[opKey],
            getVal('estadoOperacion'),
            'pendiente'
          ),
          montoValidado,
          montoReintegrado,
          fechaTransferencia,
          fechaCierre: '',
          auditLog: [
            {
              id: sanitizeFirestoreId('aud'),
              timestamp: getArgentinaNowDateTimeLocal(),
              usuario: 'Miguel',
              action: 'Importación histórica Excel',
              detail: `Importado desde ${fileName} (pestaña "${selectedSheet}").`,
            },
          ],
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };

        validItems.push({
          rowIndex: idx + 2,
          summary: `${req.nombreApellido} — ${req.comercio || 'Sin comercio'}`,
          dateText: fechaHoraSolicitud ? fechaHoraSolicitud.slice(0, 10) : 'Sin fecha',
          amountText: formatArsAmount(montoSolicitado),
          isDuplicate,
          dupReason:
            possibleDups[0]?.reasons.join(' · ') ||
            (isDuplicate ? 'Solicitud ya importada o repetida en el archivo' : ''),
          request: req,
        });
      }
    });

    return { validItems, rejectedItems };
  }, [
    step,
    rawRows,
    columnMap,
    target,
    existingRequests,
    existingConsolidated,
    config,
    fileName,
    selectedSheet,
  ]);

  if (!open) return null;

  const handleConfirmImport = () => {
    if (!previewAnalysis) return;
    const toImport = previewAnalysis.validItems.filter((item) =>
      skipDuplicates ? !item.isDuplicate : true
    );
    const skippedCount = previewAnalysis.validItems.length - toImport.length;

    if (target === 'consolidado') {
      const recs = toImport
        .map((i) => i.consolidated)
        .filter((r): r is ConsolidatedReintegroRecord => Boolean(r));
      if (recs.length > 0) onImportConsolidated(recs);
    } else {
      const reqs = toImport
        .map((i) => i.request)
        .filter((r): r is ReintegroRequest => Boolean(r));
      if (reqs.length > 0) onImportRequests(reqs);
    }

    setReport({
      imported: toImport.length,
      skipped: skippedCount,
      rejected: previewAnalysis.rejectedItems.length,
      details: previewAnalysis.rejectedItems
        .slice(0, 8)
        .map((r) => `Fila ${r.rowIndex}: ${r.reason}`),
    });
    setStep(4);
  };

  const resetAll = () => {
    setStep(1);
    setFileName('');
    setWorkbook(null);
    setSheetNames([]);
    setSelectedSheet('');
    setHeaders([]);
    setRawRows([]);
    setColumnMap({});
    setReport(null);
    setParseError('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl my-auto">
        <div className="px-6 py-4 border-b border-[#E2E6EC] dark:border-[#262A36] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-[#101014] dark:text-[#F3F4F6]">
                Importación guiada de históricos Excel (XLSX)
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Lee valores sin ejecutar macros ni fórmulas y evita notificaciones masivas de
                solicitudes históricas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              resetAll();
              onClose();
            }}
            className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-[#1E222E] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stepper */}
        <div className="px-6 py-3 bg-[#F9FAFB] dark:bg-[#101218] border-b border-[#E2E6EC] dark:border-[#262A36] flex items-center gap-4 text-xs font-semibold overflow-x-auto">
          {[
            { n: 1, label: '1. Archivo y destino' },
            { n: 2, label: '2. Hoja y columnas' },
            { n: 3, label: '3. Vista previa y duplicados' },
            { n: 4, label: '4. Informe final' },
          ].map((s) => (
            <span
              key={s.n}
              className={`whitespace-nowrap px-2.5 py-1 rounded-lg ${
                step === s.n
                  ? 'bg-[#E52421] text-white'
                  : step > s.n
                    ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                    : 'text-neutral-400'
              }`}
            >
              {s.label}
            </span>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#101014] dark:text-[#F3F4F6] mb-1.5">
                  ¿Qué tipo de planilla vas a importar?
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(
                    [
                      { id: 'magoya', label: 'Magoya' },
                      { id: 'promo_duplica', label: 'Promo Duplica' },
                      { id: 'comodin', label: 'Comodines' },
                      { id: 'consolidado', label: 'Registro consolidado' },
                    ] as Array<{ id: ReintegroImportTarget; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTarget(opt.id)}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        target === opt.id
                          ? 'bg-[#101014] dark:bg-white text-white dark:text-[#101014] border-transparent'
                          : 'bg-[#F5F6F8] dark:bg-[#1A1D26] border-[#E2E6EC] dark:border-[#2B3040] text-[#101014] dark:text-[#F3F4F6]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block border-2 border-dashed border-[#D8DDE6] dark:border-[#2B3040] hover:border-[#E52421] rounded-2xl p-10 text-center cursor-pointer transition-colors bg-[#F9FAFB] dark:bg-[#101218]">
                <Upload className="w-8 h-8 text-[#E52421] mx-auto mb-2" />
                <div className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                  Seleccioná tu archivo Excel (.xlsx / .xls)
                </div>
                <p className="text-xs text-neutral-500 mt-1">
                  Podrás elegir la pestaña exacta (evitando importar dos veces Respuestas + Control
                  operativo) y verificar cada columna antes de confirmar.
                </p>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>

              {parseError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 text-xs text-red-700 dark:text-red-300">
                  {parseError}
                </div>
              )}
            </div>
          )}

          {step === 2 && workbook && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040]">
                <div className="text-xs">
                  <div className="font-bold text-[#101014] dark:text-[#F3F4F6]">{fileName}</div>
                  <div className="text-neutral-500">
                    {rawRows.length} filas con datos detectadas (filas vacías omitidas
                    automáticamente)
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                    Pestaña a importar:
                  </label>
                  <select
                    value={selectedSheet}
                    onChange={(e) => loadSheetData(workbook, e.target.value, target)}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-bold text-[#101014] dark:text-[#F3F4F6]"
                  >
                    {sheetNames.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeSpecs.map((spec) => (
                  <div
                    key={spec.key}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[#E2E6EC] dark:border-[#262A36] bg-white dark:bg-[#1A1D26]"
                  >
                    <span className="text-xs font-semibold text-[#101014] dark:text-[#F3F4F6]">
                      {spec.label}
                      {spec.required ? ' *' : ''}
                    </span>
                    <select
                      value={columnMap[spec.key] || ''}
                      onChange={(e) =>
                        setColumnMap((prev) => ({ ...prev, [spec.key]: e.target.value }))
                      }
                      className="w-48 px-2.5 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#2B3040] text-xs text-[#101014] dark:text-[#F3F4F6]"
                    >
                      <option value="">— No importar —</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 3 && previewAnalysis && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                  <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Válidos nuevos
                  </div>
                  <div className="text-xl font-bold font-mono text-emerald-900 dark:text-emerald-100">
                    {previewAnalysis.validItems.filter((i) => !i.isDuplicate).length}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
                  <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    Posibles duplicados
                  </div>
                  <div className="text-xl font-bold font-mono text-amber-900 dark:text-amber-100">
                    {previewAnalysis.validItems.filter((i) => i.isDuplicate).length}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800">
                  <div className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                    Rechazados / vacíos
                  </div>
                  <div className="text-xl font-bold font-mono text-red-900 dark:text-red-100">
                    {previewAnalysis.rejectedItems.length}
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                />
                <span>Omitir automáticamente posibles duplicados (recomendado)</span>
              </label>

              <div className="border border-[#E2E6EC] dark:border-[#262A36] rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F5F6F8] dark:bg-[#1A1D26] text-neutral-500 text-left sticky top-0">
                    <tr>
                      <th className="px-3 py-2">Fila</th>
                      <th className="px-3 py-2">Detalle</th>
                      <th className="px-3 py-2">Fecha</th>
                      <th className="px-3 py-2">Monto</th>
                      <th className="px-3 py-2">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewAnalysis.validItems.slice(0, 60).map((item, idx) => (
                      <tr
                        key={item.rowIndex}
                        className={
                          idx % 2 === 0
                            ? 'bg-white dark:bg-[#14161D]'
                            : 'bg-[#F9FAFB] dark:bg-[#181B24]'
                        }
                      >
                        <td className="px-3 py-2 font-mono text-neutral-400">{item.rowIndex}</td>
                        <td className="px-3 py-2 font-medium text-[#101014] dark:text-[#F3F4F6]">
                          {item.summary}
                        </td>
                        <td className="px-3 py-2 font-mono">{item.dateText}</td>
                        <td className="px-3 py-2 font-mono">{item.amountText}</td>
                        <td className="px-3 py-2">
                          {item.isDuplicate ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                              <AlertTriangle className="w-3 h-3" />
                              {skipDuplicates ? 'Se omitirá' : 'Duplicado'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Listo
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {previewAnalysis.validItems.length > 60 && (
                <p className="text-[11px] text-neutral-500">
                  Mostrando primeras 60 de {previewAnalysis.validItems.length} filas válidas.
                </p>
              )}
            </div>
          )}

          {step === 4 && report && (
            <div className="space-y-4 py-4">
              <div className="p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2">
                <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200 font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Importación histórica completada</span>
                </div>
                <div className="grid grid-cols-3 gap-3 pt-2 text-xs">
                  <div>
                    <span className="text-neutral-500">Importados:</span>{' '}
                    <strong className="font-mono text-base text-emerald-700 dark:text-emerald-300">
                      {report.imported}
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-500">Omitidos (duplicados):</span>{' '}
                    <strong className="font-mono text-base text-amber-700 dark:text-amber-300">
                      {report.skipped}
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-500">Rechazados:</span>{' '}
                    <strong className="font-mono text-base text-red-700 dark:text-red-300">
                      {report.rejected}
                    </strong>
                  </div>
                </div>
              </div>
              {report.details.length > 0 && (
                <div className="text-xs text-neutral-600 dark:text-neutral-300 space-y-1">
                  <div className="font-bold">Detalle de filas rechazadas:</div>
                  {report.details.map((d, i) => (
                    <div key={i}>• {d}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#E2E6EC] dark:border-[#262A36] flex items-center justify-between gap-2 shrink-0">
          <div>
            {step > 1 && step < 4 && (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                className="px-3.5 py-2 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold cursor-pointer"
              >
                Volver
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {step === 2 && (
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-4 py-2 rounded-lg bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-bold cursor-pointer"
              >
                Continuar a vista previa
              </button>
            )}
            {step === 3 && (
              <button
                type="button"
                onClick={handleConfirmImport}
                className="px-4 py-2 rounded-lg bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-bold cursor-pointer"
              >
                Confirmar e importar
              </button>
            )}
            {step === 4 && (
              <button
                type="button"
                onClick={() => {
                  resetAll();
                  onClose();
                }}
                className="px-4 py-2 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-bold cursor-pointer"
              >
                Finalizar
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
