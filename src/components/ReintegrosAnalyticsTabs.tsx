import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  REINTEGRO_PROGRAM_META,
  type ConsolidatedReintegroRecord,
  type ReintegroProgram,
  type ReintegrosConfig,
} from '../types/reintegros';
import { formatShortDateAr, getArgentinaTodayYmd } from '../utils/commercialHelpers';
import {
  computeAnnualSummary,
  computeMonthlySummary,
  exportConsolidatedToExcel,
  findReintegroOption,
  formatArsAmount,
  getRecordCriterionDate,
  MONTHS_ES,
  type SummaryDateCriterion,
} from '../utils/reintegrosHelpers';

interface ReintegrosAnalyticsTabsProps {
  mode: 'consolidado' | 'resumen_mensual' | 'resumen_general';
  consolidated: ConsolidatedReintegroRecord[];
  config: ReintegrosConfig;
  onOpenLinkedRequest: (requestId: string) => void;
  onDeleteHistoricalConsolidated: (recordId: string) => void;
  onOpenExcelImportConsolidated: () => void;
}

export const ReintegrosAnalyticsTabs: React.FC<ReintegrosAnalyticsTabsProps> = ({
  mode,
  consolidated,
  config,
  onOpenLinkedRequest,
  onDeleteHistoricalConsolidated,
  onOpenExcelImportConsolidated,
}) => {
  const today = getArgentinaTodayYmd();
  const currentYear = Number(today.slice(0, 4)) || 2026;
  const currentMonthIdx = Math.max(0, Math.min(11, (Number(today.slice(5, 7)) || 1) - 1));

  // Consolidated filters
  const [consSearch, setConsSearch] = useState('');
  const [consProgram, setConsProgram] = useState<'Todos' | ReintegroProgram>('Todos');
  const [consOrigin, setConsOrigin] = useState<'Todos' | 'nexus_cierre' | 'excel_historico'>(
    'Todos'
  );

  // Monthly summary controls
  const [monthlyYear, setMonthlyYear] = useState(currentYear);
  const [monthlyIdx, setMonthlyIdx] = useState(currentMonthIdx);
  const [monthlyCriterion, setMonthlyCriterion] = useState<SummaryDateCriterion>('transferencia');

  // Annual summary controls
  const [annualYear, setAnnualYear] = useState(currentYear);
  const [annualCriterion, setAnnualCriterion] = useState<SummaryDateCriterion>('transferencia');

  // Custom query controls (Cuadro inferior Resumen general)
  const [queryFullHistory, setQueryFullHistory] = useState(true);
  const [queryFrom, setQueryFrom] = useState(`${currentYear}-01-01`);
  const [queryTo, setQueryTo] = useState(today);
  const [queryProgram, setQueryProgram] = useState<'Todos' | ReintegroProgram>('Todos');
  const [queryEmpresa, setQueryEmpresa] = useState('');
  const [queryComercio, setQueryComercio] = useState('');
  const [queryTipoComodin, setQueryTipoComodin] = useState('Todos');
  const [queryCriterion, setQueryCriterion] = useState<SummaryDateCriterion>('transferencia');

  // Drill-down detail modal
  const [drillModal, setDrillModal] = useState<{
    title: string;
    subtitle: string;
    records: ConsolidatedReintegroRecord[];
  } | null>(null);

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear, currentYear - 1, currentYear + 1]);
    consolidated.forEach((r) => {
      if (/^\d{4}/.test(r.fechaSolicitud)) years.add(Number(r.fechaSolicitud.slice(0, 4)));
      if (/^\d{4}/.test(r.fechaTransferencia)) years.add(Number(r.fechaTransferencia.slice(0, 4)));
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [consolidated, currentYear]);

  // Filtered consolidated list
  const filteredConsolidated = useMemo(() => {
    const q = consSearch.trim().toLowerCase();
    return [...consolidated]
      .filter((r) => {
        if (consProgram !== 'Todos' && r.program !== consProgram) return false;
        if (consOrigin !== 'Todos' && r.origin !== consOrigin) return false;
        if (!q) return true;
        return (
          r.nombreUsuario.toLowerCase().includes(q) ||
          r.empresaNombre.toLowerCase().includes(q) ||
          r.comercio.toLowerCase().includes(q) ||
          (r.requestId || '').toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        (b.fechaTransferencia || b.fechaSolicitud || b.createdAtIso).localeCompare(
          a.fechaTransferencia || a.fechaSolicitud || a.createdAtIso
        )
      );
  }, [consolidated, consSearch, consProgram, consOrigin]);

  const monthlySummary = useMemo(
    () => computeMonthlySummary(consolidated, monthlyYear, monthlyIdx, monthlyCriterion),
    [consolidated, monthlyYear, monthlyIdx, monthlyCriterion]
  );

  const annualSummary = useMemo(
    () => computeAnnualSummary(consolidated, annualYear, annualCriterion),
    [consolidated, annualYear, annualCriterion]
  );

  // Custom query result
  const customQueryResult = useMemo(() => {
    const empQ = queryEmpresa.trim().toLowerCase();
    const comQ = queryComercio.trim().toLowerCase();

    const matched: ConsolidatedReintegroRecord[] = [];
    let missingCriterionDateCount = 0;

    for (const rec of consolidated) {
      if (queryProgram !== 'Todos' && rec.program !== queryProgram) continue;
      if (empQ && !rec.empresaNombre.toLowerCase().includes(empQ)) continue;
      if (comQ && !rec.comercio.toLowerCase().includes(comQ)) continue;
      if (
        (queryProgram === 'comodin' || queryProgram === 'Todos') &&
        queryTipoComodin !== 'Todos' &&
        rec.tipoComodinId !== queryTipoComodin
      ) {
        continue;
      }

      if (!queryFullHistory) {
        const refDate = getRecordCriterionDate(rec, queryCriterion);
        if (!refDate || !/^\d{4}-\d{2}-\d{2}$/.test(refDate)) {
          missingCriterionDateCount += 1;
          continue;
        }
        if (queryFrom && refDate < queryFrom) continue;
        if (queryTo && refDate > queryTo) continue;
      }

      matched.push(rec);
    }

    let totalAmount = 0;
    let missingAmountCount = 0;
    matched.forEach((r) => {
      if (typeof r.montoReintegrado === 'number' && Number.isFinite(r.montoReintegrado)) {
        totalAmount += r.montoReintegrado;
      } else {
        missingAmountCount += 1;
      }
    });

    return {
      records: matched.sort((a, b) =>
        (getRecordCriterionDate(b, queryCriterion) || b.createdAtIso).localeCompare(
          getRecordCriterionDate(a, queryCriterion) || a.createdAtIso
        )
      ),
      totalAmount,
      count: matched.length,
      missingAmountCount,
      missingCriterionDateCount,
    };
  }, [
    consolidated,
    queryFullHistory,
    queryFrom,
    queryTo,
    queryProgram,
    queryEmpresa,
    queryComercio,
    queryTipoComodin,
    queryCriterion,
  ]);

  const renderRecordsTable = (
    rows: ConsolidatedReintegroRecord[],
    allowDeleteHistorical = false
  ) => (
    <div className="border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl overflow-x-auto bg-white dark:bg-[#14161D]">
      <table className="w-full text-xs text-left">
        <thead className="bg-[#F5F6F8] dark:bg-[#1A1D26] text-neutral-500 dark:text-neutral-400 border-b border-[#E2E6EC] dark:border-[#262A36]">
          <tr>
            <th className="px-3.5 py-2.5 font-bold">Origen</th>
            <th className="px-3.5 py-2.5 font-bold">Fecha solicitud</th>
            <th className="px-3.5 py-2.5 font-bold">Fecha transferencia</th>
            <th className="px-3.5 py-2.5 font-bold">Mes</th>
            <th className="px-3.5 py-2.5 font-bold">Tipo</th>
            <th className="px-3.5 py-2.5 font-bold">Usuario</th>
            <th className="px-3.5 py-2.5 font-bold">Empresa / Institución</th>
            <th className="px-3.5 py-2.5 font-bold">Comercio</th>
            <th className="px-3.5 py-2.5 font-bold text-right">Monto reintegrado</th>
            <th className="px-3.5 py-2.5 font-bold">Solicitud</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={10} className="px-4 py-8 text-center text-neutral-400">
                No hay registros consolidados para los filtros seleccionados.
              </td>
            </tr>
          ) : (
            rows.map((rec, idx) => {
              const pMeta = REINTEGRO_PROGRAM_META[rec.program];
              return (
                <tr
                  key={rec.id}
                  className={
                    idx % 2 === 0
                      ? 'bg-white dark:bg-[#14161D] hover:bg-neutral-50 dark:hover:bg-[#1B1F2B]'
                      : 'bg-[#F9FAFB] dark:bg-[#181B24] hover:bg-neutral-100/70 dark:hover:bg-[#1F2330]'
                  }
                >
                  <td className="px-3.5 py-2.5 whitespace-nowrap">
                    {rec.origin === 'nexus_cierre' ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                        Cierre NEXUS
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-neutral-200 dark:bg-[#262A36] text-neutral-700 dark:text-neutral-300">
                        Histórico Excel
                      </span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono whitespace-nowrap">
                    {rec.fechaSolicitud ? formatShortDateAr(rec.fechaSolicitud) : '—'}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono whitespace-nowrap">
                    {rec.fechaTransferencia ? (
                      formatShortDateAr(rec.fechaTransferencia)
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400 text-[11px]">
                        Sin fecha transf.
                      </span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono whitespace-nowrap">{rec.mes || '—'}</td>
                  <td className="px-3.5 py-2.5 whitespace-nowrap">
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                      style={{ backgroundColor: pMeta.badgeBg, color: pMeta.badgeText }}
                    >
                      {pMeta.label}
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5 font-semibold text-[#101014] dark:text-[#F3F4F6]">
                    {rec.nombreUsuario}
                  </td>
                  <td className="px-3.5 py-2.5 text-neutral-600 dark:text-neutral-300">
                    {rec.empresaNombre || '—'}
                  </td>
                  <td className="px-3.5 py-2.5 text-neutral-600 dark:text-neutral-300">
                    {rec.comercio || '—'}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono font-bold text-right whitespace-nowrap">
                    {rec.montoReintegrado !== null ? (
                      formatArsAmount(rec.montoReintegrado)
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400 font-normal">
                        Sin importe
                      </span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      {rec.requestId ? (
                        <button
                          type="button"
                          onClick={() => onOpenLinkedRequest(rec.requestId!)}
                          className="px-2 py-1 rounded-md bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Abrir ficha</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-neutral-400 font-mono">Histórico</span>
                      )}
                      {allowDeleteHistorical && rec.origin === 'excel_historico' && (
                        <button
                          type="button"
                          onClick={() => onDeleteHistoricalConsolidated(rec.id)}
                          title="Eliminar registro histórico"
                          className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* MODE 1: REGISTRO CONSOLIDADO */}
      {mode === 'consolidado' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={consSearch}
                  onChange={(e) => setConsSearch(e.target.value)}
                  placeholder="Buscar usuario, empresa, comercio o ID..."
                  className="pl-8 pr-3 py-1.5 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs w-64 text-[#101014] dark:text-[#F3F4F6]"
                />
              </div>
              <select
                value={consProgram}
                onChange={(e) => setConsProgram(e.target.value as 'Todos' | ReintegroProgram)}
                className="px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6]"
              >
                <option value="Todos">Todos los beneficios</option>
                <option value="magoya">Magoya</option>
                <option value="promo_duplica">Promo Duplica</option>
                <option value="comodin">Comodines</option>
              </select>
              <select
                value={consOrigin}
                onChange={(e) =>
                  setConsOrigin(e.target.value as 'Todos' | 'nexus_cierre' | 'excel_historico')
                }
                className="px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6]"
              >
                <option value="Todos">Todos los orígenes</option>
                <option value="nexus_cierre">Cierre manual NEXUS</option>
                <option value="excel_historico">Histórico Excel</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenExcelImportConsolidated}
                className="px-3 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F5F6F8] dark:bg-[#1A1D26] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Importar histórico Excel</span>
              </button>
              <button
                type="button"
                onClick={() => exportConsolidatedToExcel(filteredConsolidated, config)}
                className="px-3 py-1.5 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar Excel ({filteredConsolidated.length})</span>
              </button>
            </div>
          </div>

          {renderRecordsTable(filteredConsolidated, true)}
        </>
      )}

      {/* MODE 2: RESUMEN MENSUAL */}
      {mode === 'resumen_mensual' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={monthlyIdx}
                onChange={(e) => setMonthlyIdx(Number(e.target.value))}
                className="px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-bold text-[#101014] dark:text-[#F3F4F6]"
              >
                {MONTHS_ES.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={monthlyYear}
                onChange={(e) => setMonthlyYear(Number(e.target.value))}
                className="px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-bold font-mono text-[#101014] dark:text-[#F3F4F6]"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-neutral-500">Criterio temporal:</span>
              <select
                value={monthlyCriterion}
                onChange={(e) => setMonthlyCriterion(e.target.value as SummaryDateCriterion)}
                className="px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-bold text-[#101014] dark:text-[#F3F4F6]"
              >
                <option value="transferencia">Fecha efectiva de transferencia</option>
                <option value="solicitud">Fecha de solicitud</option>
              </select>
            </div>
          </div>

          {monthlySummary.isCurrentMonthCutoffApplied && (
            <div className="px-4 py-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 text-xs text-sky-900 dark:text-sky-200">
              Mes en curso: se computan únicamente los registros correspondientes a fechas
              transcurridas hasta hoy ({formatShortDateAr(monthlySummary.cutoffDateYmd)}).
            </div>
          )}

          {monthlyCriterion === 'transferencia' && monthlySummary.missingCriterionDateCount > 0 && (
            <div className="px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Hay <strong>{monthlySummary.missingCriterionDateCount}</strong> registro(s)
                histórico(s) sin fecha de transferencia informada; no se asignan arbitrariamente a
                ningún mes bajo este criterio.
              </span>
            </div>
          )}

          <div className="border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl overflow-hidden bg-white dark:bg-[#14161D]">
            <table className="w-full text-xs">
              <thead className="bg-[#F5F6F8] dark:bg-[#1A1D26] text-neutral-500 border-b border-[#E2E6EC] dark:border-[#262A36] text-left">
                <tr>
                  <th className="px-4 py-3 font-bold">Tipo de reintegro</th>
                  <th className="px-4 py-3 font-bold text-right">Monto total (ARS)</th>
                  <th className="px-4 py-3 font-bold text-right">Cantidad de casos</th>
                  <th className="px-4 py-3 font-bold text-right">Casos sin importe informado</th>
                  <th className="px-4 py-3 font-bold text-right">Detalle</th>
                </tr>
              </thead>
              <tbody>
                {monthlySummary.rows.map((row, idx) => (
                  <tr
                    key={row.program}
                    className={
                      idx % 2 === 0
                        ? 'bg-white dark:bg-[#14161D]'
                        : 'bg-[#F9FAFB] dark:bg-[#181B24]'
                    }
                  >
                    <td className="px-4 py-3 font-bold text-[#101014] dark:text-[#F3F4F6]">
                      {row.label}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-right text-[#101014] dark:text-[#F3F4F6]">
                      {formatArsAmount(row.totalAmount)}
                    </td>
                    <td className="px-4 py-3 font-mono text-right">{row.count}</td>
                    <td className="px-4 py-3 font-mono text-right text-amber-700 dark:text-amber-300">
                      {row.missingAmountCount}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={row.count === 0}
                        onClick={() =>
                          setDrillModal({
                            title: `${row.label} — ${MONTHS_ES[monthlyIdx]} ${monthlyYear}`,
                            subtitle: `${row.count} operación(es) · Total ${formatArsAmount(row.totalAmount)}`,
                            records: row.records,
                          })
                        }
                        className="px-2.5 py-1 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] text-[11px] font-semibold disabled:opacity-40 hover:border-[#E52421] cursor-pointer"
                      >
                        Ver operaciones
                      </button>
                    </td>
                  </tr>
                ))}
                <tr className="bg-[#101014] text-white font-bold">
                  <td className="px-4 py-3">TOTAL GENERAL MENSUAL</td>
                  <td className="px-4 py-3 font-mono text-right">
                    {formatArsAmount(monthlySummary.totalAmount)}
                  </td>
                  <td className="px-4 py-3 font-mono text-right">{monthlySummary.totalCount}</td>
                  <td className="px-4 py-3 font-mono text-right">
                    {monthlySummary.totalMissingAmountCount}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={monthlySummary.totalCount === 0}
                      onClick={() =>
                        setDrillModal({
                          title: `Total mensual — ${MONTHS_ES[monthlyIdx]} ${monthlyYear}`,
                          subtitle: `${monthlySummary.totalCount} operación(es) · ${formatArsAmount(monthlySummary.totalAmount)}`,
                          records: monthlySummary.allRecords,
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Ver todas
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODE 3: RESUMEN GENERAL (Cuadro superior anual + Cuadro inferior consulta personalizada) */}
      {mode === 'resumen_general' && (
        <div className="space-y-6">
          {/* Cuadro superior: Resumen anual */}
          <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                  Cuadro superior — Resumen anual ({annualYear})
                </h3>
                <p className="text-xs text-neutral-500">
                  Evolución mensual de enero a diciembre sin arrastrar importes entre meses.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={annualYear}
                  onChange={(e) => setAnnualYear(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-bold font-mono text-[#101014] dark:text-[#F3F4F6]"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
                <select
                  value={annualCriterion}
                  onChange={(e) => setAnnualCriterion(e.target.value as SummaryDateCriterion)}
                  className="px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-bold text-[#101014] dark:text-[#F3F4F6]"
                >
                  <option value="transferencia">Criterio: Fecha de transferencia</option>
                  <option value="solicitud">Criterio: Fecha de solicitud</option>
                </select>
              </div>
            </div>

            {annualCriterion === 'transferencia' &&
              annualSummary.recordsWithoutTransferDate.length > 0 && (
                <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <strong>{annualSummary.recordsWithoutTransferDate.length}</strong> registro(s)
                    histórico(s) sin fecha de transferencia (excluidos de la asignación mensual por
                    fecha de transferencia).
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDrillModal({
                        title: 'Registros históricos sin fecha de transferencia',
                        subtitle: `${annualSummary.recordsWithoutTransferDate.length} registro(s)`,
                        records: annualSummary.recordsWithoutTransferDate,
                      })
                    }
                    className="underline font-bold cursor-pointer"
                  >
                    Consultar registros
                  </button>
                </div>
              )}

            <div className="overflow-x-auto border border-[#E2E6EC] dark:border-[#262A36] rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-[#F5F6F8] dark:bg-[#1A1D26] text-neutral-500 border-b border-[#E2E6EC] dark:border-[#262A36] text-left">
                  <tr>
                    <th className="px-3.5 py-2.5 font-bold">Mes</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">Magoya</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">Promo Duplica</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">Comodines</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">Total mensual</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">Sin importe</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {annualSummary.months.map((m, idx) => (
                    <tr
                      key={m.ym}
                      className={
                        idx % 2 === 0
                          ? 'bg-white dark:bg-[#14161D]'
                          : 'bg-[#F9FAFB] dark:bg-[#181B24]'
                      }
                    >
                      <td className="px-3.5 py-2 font-semibold text-[#101014] dark:text-[#F3F4F6]">
                        {m.monthLabel}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-right">
                        {formatArsAmount(m.magoyaAmount)}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-right">
                        {formatArsAmount(m.promoAmount)}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-right">
                        {formatArsAmount(m.comodinAmount)}
                      </td>
                      <td className="px-3.5 py-2 font-mono font-bold text-right">
                        {formatArsAmount(m.totalAmount)}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-right text-amber-700 dark:text-amber-300">
                        {m.missingAmountCount}
                      </td>
                      <td className="px-3.5 py-2 text-right">
                        <button
                          type="button"
                          disabled={m.records.length === 0}
                          onClick={() =>
                            setDrillModal({
                              title: `${m.monthLabel} ${annualYear}`,
                              subtitle: `${m.records.length} operación(es) · ${formatArsAmount(m.totalAmount)}`,
                              records: m.records,
                            })
                          }
                          className="text-[11px] font-semibold text-[#E52421] disabled:text-neutral-400 hover:underline cursor-pointer"
                        >
                          {m.records.length > 0 ? `Ver (${m.records.length})` : '—'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[#101014] text-white font-bold">
                    <td className="px-3.5 py-2.5">TOTAL ANUAL {annualYear}</td>
                    <td className="px-3.5 py-2.5 font-mono text-right">
                      {formatArsAmount(annualSummary.totalMagoya)}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-right">
                      {formatArsAmount(annualSummary.totalPromo)}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-right">
                      {formatArsAmount(annualSummary.totalComodin)}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-right">
                      {formatArsAmount(annualSummary.totalAnnual)}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-right">
                      {annualSummary.totalMissingAmount}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">—</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Cuadro inferior: Consulta personalizada */}
          <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-[#E52421]" />
              <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                Cuadro inferior — Consulta personalizada combinable
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <label className="flex items-center gap-2 font-semibold text-[#101014] dark:text-[#F3F4F6] sm:col-span-2 lg:col-span-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={queryFullHistory}
                  onChange={(e) => setQueryFullHistory(e.target.checked)}
                />
                <span>Histórico completo (sin límite de fechas)</span>
              </label>

              {!queryFullHistory && (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                      Período desde
                    </label>
                    <input
                      type="date"
                      value={queryFrom}
                      onChange={(e) => setQueryFrom(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                      Período hasta
                    </label>
                    <input
                      type="date"
                      value={queryTo}
                      onChange={(e) => setQueryTo(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] font-mono"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                  Criterio de fecha
                </label>
                <select
                  value={queryCriterion}
                  onChange={(e) => setQueryCriterion(e.target.value as SummaryDateCriterion)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] font-semibold"
                >
                  <option value="transferencia">Fecha efectiva de transferencia</option>
                  <option value="solicitud">Fecha de solicitud</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                  Tipo de reintegro
                </label>
                <select
                  value={queryProgram}
                  onChange={(e) => setQueryProgram(e.target.value as 'Todos' | ReintegroProgram)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] font-semibold"
                >
                  <option value="Todos">Todos</option>
                  <option value="magoya">Magoya</option>
                  <option value="promo_duplica">Promo Duplica</option>
                  <option value="comodin">Comodines</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                  Empresa o institución
                </label>
                <input
                  type="text"
                  value={queryEmpresa}
                  onChange={(e) => setQueryEmpresa(e.target.value)}
                  placeholder="Filtrar por empresa..."
                  className="w-full px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                  Comercio
                </label>
                <input
                  type="text"
                  value={queryComercio}
                  onChange={(e) => setQueryComercio(e.target.value)}
                  placeholder="Filtrar por comercio..."
                  className="w-full px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040]"
                />
              </div>

              {(queryProgram === 'comodin' || queryProgram === 'Todos') && (
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                    Tipo de comodín
                  </label>
                  <select
                    value={queryTipoComodin}
                    onChange={(e) => setQueryTipoComodin(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] font-semibold"
                  >
                    <option value="Todos">Todos los comodines</option>
                    {config.dropdowns.tiposComodin.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* KPIs resultado */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040]">
                <div className="text-[11px] text-neutral-500 font-semibold">Total reintegrado</div>
                <div className="text-xl font-bold font-mono text-[#101014] dark:text-[#F3F4F6] mt-0.5">
                  {formatArsAmount(customQueryResult.totalAmount)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040]">
                <div className="text-[11px] text-neutral-500 font-semibold">Cantidad de casos</div>
                <div className="text-xl font-bold font-mono text-[#101014] dark:text-[#F3F4F6] mt-0.5">
                  {customQueryResult.count}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040]">
                <div className="text-[11px] text-neutral-500 font-semibold">
                  Casos sin importe informado
                </div>
                <div className="text-xl font-bold font-mono text-amber-700 dark:text-amber-300 mt-0.5">
                  {customQueryResult.missingAmountCount}
                </div>
              </div>
            </div>

            {customQueryResult.missingCriterionDateCount > 0 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Nota: {customQueryResult.missingCriterionDateCount} registro(s) histórico(s) sin
                fecha para el criterio elegido quedaron fuera del rango de fechas (activá «Histórico
                completo» para incluirlos).
              </p>
            )}

            {renderRecordsTable(customQueryResult.records, false)}
          </div>
        </div>
      )}

      {/* Drill-down modal */}
      {drillModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl max-w-5xl w-full max-h-[88vh] flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-[#E2E6EC] dark:border-[#262A36] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#101014] dark:text-[#F3F4F6]">
                  {drillModal.title}
                </h3>
                <p className="text-xs text-neutral-500">{drillModal.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setDrillModal(null)}
                className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-[#1E222E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {renderRecordsTable(drillModal.records, false)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
