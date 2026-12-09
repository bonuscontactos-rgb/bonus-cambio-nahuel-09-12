import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  CUSTOM_CATEGORIA_VALUE,
  formatArgentinaDateTime,
  formatMonthKeyLabel,
  formatYmdToDisplay,
  GASTO_CATEGORIAS_BASE,
  getArgentinaCurrentMonthKey,
  getArgentinaTodayYmd,
  normalizeGastoItem,
  type GastoEstado,
  type GastoItem,
} from '../types/gastos';

const LOCAL_STORAGE_GASTOS = 'bonusticket_gastos_operativos_v1';

interface GastoFormState {
  fecha: string;
  categoriaSelect: string;
  categoriaCustom: string;
  concepto: string;
  proveedor: string;
  monto: string;
  estado: GastoEstado;
  observaciones: string;
}

function formatMoneyARS(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const hasDecimals = Math.abs(safe % 1) > 0.001;
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  }).format(safe);
}

function parseAmountInput(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return NaN;
  // Support both "15000.50" and "15.000,50" / "15000,50"
  if (cleaned.includes(',') && cleaned.includes('.')) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    return Number(normalized);
  }
  if (cleaned.includes(',')) {
    return Number(cleaned.replace(',', '.'));
  }
  return Number(cleaned);
}

function createInitialFormState(): GastoFormState {
  return {
    fecha: getArgentinaTodayYmd(),
    categoriaSelect: GASTO_CATEGORIAS_BASE[0],
    categoriaCustom: '',
    concepto: '',
    proveedor: '',
    monto: '',
    estado: 'Pagado',
    observaciones: '',
  };
}

function loadGastosFromStorage(): GastoItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_GASTOS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeGastoItem(item))
      .filter((item): item is GastoItem => Boolean(item));
  } catch {
    return [];
  }
}

export const GastosView: React.FC = () => {
  const currentMonthKey = getArgentinaCurrentMonthKey();

  const [gastos, setGastos] = useState<GastoItem[]>(() => loadGastosFromStorage());
  const [filterMes, setFilterMes] = useState<string>(currentMonthKey);
  const [filterCategoria, setFilterCategoria] = useState<string>('TODAS');
  const [filterEstado, setFilterEstado] = useState<'TODOS' | GastoEstado>('TODOS');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Modal crear / editar
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingGastoId, setEditingGastoId] = useState<string | null>(null);
  const [formState, setFormState] = useState<GastoFormState>(createInitialFormState);
  const [formError, setFormError] = useState<string>('');

  // Modal confirmación eliminar
  const [gastoToDelete, setGastoToDelete] = useState<GastoItem | null>(null);

  // Aviso breve de acción
  const [actionNotice, setActionNotice] = useState<string>('');

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_GASTOS, JSON.stringify(gastos));
    } catch {
      // Ignore storage quota errors
    }
  }, [gastos]);

  // Opciones dinámicas de meses (mes actual + meses presentes en los gastos)
  const monthOptions = useMemo(() => {
    const set = new Set<string>([currentMonthKey]);
    for (const g of gastos) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(g.fecha)) {
        set.add(g.fecha.slice(0, 7));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [gastos, currentMonthKey]);

  // Opciones dinámicas de categorías (base + personalizadas guardadas)
  const categoryOptions = useMemo(() => {
    const baseSet = new Set<string>(GASTO_CATEGORIAS_BASE);
    const customList: string[] = [];
    for (const g of gastos) {
      const cat = g.categoria.trim();
      if (cat && !baseSet.has(cat) && !customList.includes(cat)) {
        customList.push(cat);
      }
    }
    customList.sort((a, b) => a.localeCompare(b, 'es'));
    return [...GASTO_CATEGORIAS_BASE, ...customList];
  }, [gastos]);

  // Gastos ordenados por fecha descendente y luego fecha de creación descendente
  const sortedGastos = useMemo(() => {
    return [...gastos].sort((a, b) => {
      const byDate = b.fecha.localeCompare(a.fecha);
      if (byDate !== 0) return byDate;
      return b.id.localeCompare(a.id);
    });
  }, [gastos]);

  // Gastos filtrados por mes, categoría, estado y palabra clave
  const filteredGastos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return sortedGastos.filter((g) => {
      if (filterMes !== 'TODOS' && g.fecha.slice(0, 7) !== filterMes) {
        return false;
      }
      if (filterCategoria !== 'TODAS' && g.categoria !== filterCategoria) {
        return false;
      }
      if (filterEstado !== 'TODOS' && g.estado !== filterEstado) {
        return false;
      }
      if (q) {
        const haystack = [
          g.concepto,
          g.proveedor,
          g.categoria,
          g.observaciones,
          g.estado,
          formatYmdToDisplay(g.fecha),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [sortedGastos, filterMes, filterCategoria, filterEstado, searchTerm]);

  // Métricas de resumen sobre el conjunto filtrado
  const summary = useMemo(() => {
    let total = 0;
    let totalPagado = 0;
    let totalPendiente = 0;
    let countPagado = 0;
    let countPendiente = 0;
    const byCategory = new Map<string, number>();

    for (const g of filteredGastos) {
      total += g.monto;
      if (g.estado === 'Pagado') {
        totalPagado += g.monto;
        countPagado += 1;
      } else {
        totalPendiente += g.monto;
        countPendiente += 1;
      }
      byCategory.set(g.categoria, (byCategory.get(g.categoria) ?? 0) + g.monto);
    }

    let topCategory: { name: string; amount: number; share: number } | null = null;
    for (const [name, amount] of byCategory.entries()) {
      if (!topCategory || amount > topCategory.amount) {
        topCategory = {
          name,
          amount,
          share: total > 0 ? Math.round((amount / total) * 100) : 0,
        };
      }
    }

    const avg = filteredGastos.length > 0 ? total / filteredGastos.length : 0;

    return {
      total,
      totalPagado,
      totalPendiente,
      count: filteredGastos.length,
      countPagado,
      countPendiente,
      topCategory,
      avg,
    };
  }, [filteredGastos]);

  const hasActiveFilters =
    filterMes !== currentMonthKey ||
    filterCategoria !== 'TODAS' ||
    filterEstado !== 'TODOS' ||
    searchTerm.trim() !== '';

  const resetFilters = () => {
    setFilterMes(currentMonthKey);
    setFilterCategoria('TODAS');
    setFilterEstado('TODOS');
    setSearchTerm('');
  };

  const openNewModal = () => {
    setEditingGastoId(null);
    setFormState(createInitialFormState());
    setFormError('');
    setIsFormOpen(true);
  };

  const openEditModal = (item: GastoItem) => {
    const isBase = (GASTO_CATEGORIAS_BASE as readonly string[]).includes(item.categoria);
    setEditingGastoId(item.id);
    setFormState({
      fecha: item.fecha,
      categoriaSelect: isBase ? item.categoria : CUSTOM_CATEGORIA_VALUE,
      categoriaCustom: isBase ? '' : item.categoria,
      concepto: item.concepto,
      proveedor: item.proveedor,
      monto: String(item.monto),
      estado: item.estado,
      observaciones: item.observaciones,
    });
    setFormError('');
    setIsFormOpen(true);
  };

  const handleSaveGasto = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const fecha = formState.fecha.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      setFormError('Ingresá una fecha válida.');
      return;
    }

    const resolvedCategoria =
      formState.categoriaSelect === CUSTOM_CATEGORIA_VALUE
        ? formState.categoriaCustom.trim()
        : formState.categoriaSelect.trim();

    if (!resolvedCategoria) {
      setFormError('Escribí el nombre de la categoría personalizada.');
      return;
    }

    const concepto = formState.concepto.trim();
    if (!concepto) {
      setFormError('Ingresá el concepto o detalle del gasto.');
      return;
    }

    const parsedMonto = parseAmountInput(formState.monto);
    if (!Number.isFinite(parsedMonto) || parsedMonto <= 0) {
      setFormError('Ingresá un monto válido mayor a 0.');
      return;
    }

    const monto = Math.round(parsedMonto * 100) / 100;
    const proveedor = formState.proveedor.trim();
    const observaciones = formState.observaciones.trim();
    const nowStr = formatArgentinaDateTime();

    if (editingGastoId) {
      setGastos((prev) =>
        prev.map((item) =>
          item.id === editingGastoId
            ? {
                ...item,
                fecha,
                categoria: resolvedCategoria,
                concepto,
                proveedor,
                monto,
                estado: formState.estado,
                observaciones,
                updatedAt: nowStr,
              }
            : item
        )
      );
      setActionNotice(`Gasto "${concepto}" actualizado.`);
    } else {
      const newGasto: GastoItem = {
        id: `gasto_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        fecha,
        categoria: resolvedCategoria,
        concepto,
        proveedor,
        monto,
        estado: formState.estado,
        observaciones,
        createdAt: nowStr,
        updatedAt: nowStr,
      };
      setGastos((prev) => [newGasto, ...prev]);

      // Si el gasto nuevo corresponde a otro mes distinto al filtro activo, ajustamos el filtro de mes para que se vea al instante
      const gastoMonth = fecha.slice(0, 7);
      if (filterMes !== 'TODOS' && filterMes !== gastoMonth) {
        setFilterMes(gastoMonth);
      }
      setActionNotice(`Gasto "${concepto}" registrado.`);
    }

    setIsFormOpen(false);
    setEditingGastoId(null);
  };

  const handleToggleEstado = (id: string) => {
    const nowStr = formatArgentinaDateTime();
    setGastos((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              estado: item.estado === 'Pagado' ? 'Pendiente' : 'Pagado',
              updatedAt: nowStr,
            }
          : item
      )
    );
  };

  const handleConfirmDelete = () => {
    if (!gastoToDelete) return;
    const deletedName = gastoToDelete.concepto;
    setGastos((prev) => prev.filter((item) => item.id !== gastoToDelete.id));
    setGastoToDelete(null);
    setActionNotice(`Gasto "${deletedName}" eliminado.`);
  };

  const buildExportRows = () =>
    filteredGastos.map((g) => ({
      FECHA: formatYmdToDisplay(g.fecha),
      CATEGORIA: g.categoria,
      CONCEPTO: g.concepto,
      PROVEEDOR_BENEFICIARIO: g.proveedor || '—',
      MONTO: Number(g.monto.toFixed(2)),
      ESTADO: g.estado,
      OBSERVACIONES: g.observaciones || '',
      ULTIMA_ACTUALIZACION: g.updatedAt,
    }));

  const getExportSuffix = () => {
    const monthPart = filterMes === 'TODOS' ? 'todos_los_meses' : filterMes;
    return `gastos_${monthPart}_${getArgentinaTodayYmd()}`;
  };

  const handleExportExcel = () => {
    if (filteredGastos.length === 0) return;
    const rows = buildExportRows();
    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet['!cols'] = [
      { wch: 13 }, // FECHA
      { wch: 20 }, // CATEGORIA
      { wch: 32 }, // CONCEPTO
      { wch: 26 }, // PROVEEDOR_BENEFICIARIO
      { wch: 15 }, // MONTO
      { wch: 12 }, // ESTADO
      { wch: 36 }, // OBSERVACIONES
      { wch: 19 }, // ULTIMA_ACTUALIZACION
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'GASTOS');
    XLSX.writeFile(workbook, `${getExportSuffix()}.xlsx`);
    setActionNotice(`Excel exportado (${filteredGastos.length} registros).`);
  };

  const handleExportCsv = () => {
    if (filteredGastos.length === 0) return;
    const rows = buildExportRows();
    const headers = Object.keys(rows[0]);
    const escapeCell = (val: string | number) => {
      const str = String(val ?? '');
      if (/[";\n\r,]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const csvLines = [
      headers.join(';'),
      ...rows.map((row) =>
        headers.map((h) => escapeCell(row[h as keyof typeof row])).join(';')
      ),
    ];
    const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${getExportSuffix()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setActionNotice(`CSV exportado (${filteredGastos.length} registros).`);
  };

  const activePeriodTitle =
    filterMes === 'TODOS' ? 'Todos los meses' : formatMonthKeyLabel(filterMes);

  return (
    <div className="space-y-6">
      {/* Encabezado del módulo */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#101014] dark:text-[#F3F4F6]">
            Gastos operativos
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
            Registro y control de egresos operativos de Bonus Ticket · {activePeriodTitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredGastos.length === 0}
            className="px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141720] text-[#101014] dark:text-[#F3F4F6] hover:border-neutral-400 dark:hover:border-neutral-600 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Descargar Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredGastos.length === 0}
            className="px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141720] text-[#101014] dark:text-[#F3F4F6] hover:border-neutral-400 dark:hover:border-neutral-600 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 text-neutral-600 dark:text-neutral-300 shrink-0" />
            <span>Exportar CSV</span>
          </button>

          <button
            type="button"
            onClick={openNewModal}
            className="px-4 py-2 rounded-lg bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Nuevo gasto</span>
          </button>
        </div>
      </div>

      {/* Confirmación breve de acción */}
      {actionNotice && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#141720] text-xs text-neutral-700 dark:text-neutral-300">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice('')}
            aria-label="Cerrar aviso"
            className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-white rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tarjetas de resumen */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#141720] border border-neutral-200 dark:border-[#232734] rounded-xl p-5">
          <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {filterMes === 'TODOS' ? 'Total filtrado' : `Total de ${activePeriodTitle}`}
          </div>
          <div className="text-2xl font-bold tracking-tight text-[#101014] dark:text-[#F3F4F6] tabular-nums mt-1.5">
            {formatMoneyARS(summary.total)}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums mt-2">
            <span>Pagado {formatMoneyARS(summary.totalPagado)}</span>
            <span aria-hidden="true">·</span>
            <span>Pendiente {formatMoneyARS(summary.totalPendiente)}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#141720] border border-neutral-200 dark:border-[#232734] rounded-xl p-5">
          <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Cantidad de gastos
          </div>
          <div className="text-2xl font-bold tracking-tight text-[#101014] dark:text-[#F3F4F6] tabular-nums mt-1.5">
            {summary.count}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums mt-2">
            <span>{summary.countPagado} pagados</span>
            <span aria-hidden="true">·</span>
            <span>{summary.countPendiente} pendientes</span>
            {summary.count > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>Prom. {formatMoneyARS(summary.avg)}</span>
              </>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#141720] border border-neutral-200 dark:border-[#232734] rounded-xl p-5">
          <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Rubro con mayor gasto
          </div>
          <div className="text-xl font-bold tracking-tight text-[#101014] dark:text-[#F3F4F6] truncate mt-1.5">
            {summary.topCategory ? summary.topCategory.name : 'Sin datos'}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums mt-2">
            {summary.topCategory ? (
              <>
                <span>{formatMoneyARS(summary.topCategory.amount)}</span>
                <span aria-hidden="true">·</span>
                <span>{summary.topCategory.share}% del total filtrado</span>
              </>
            ) : (
              <span>Registrá un gasto para ver el desglose</span>
            )}
          </div>
        </div>
      </div>

      {/* Barra de filtros */}
      <div className="bg-white dark:bg-[#141720] border border-neutral-200 dark:border-[#232734] rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          {/* Búsqueda */}
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por concepto, proveedor, categoría u observaciones..."
              className="w-full pl-9 pr-8 py-2 bg-neutral-50 dark:bg-[#0B0B0F] border border-neutral-200 dark:border-[#232734] rounded-lg text-sm text-[#101014] dark:text-[#F3F4F6] placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#E52421]/30"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Limpiar búsqueda"
                className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-white absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filtro por Mes */}
          <div className="lg:col-span-3">
            <div className="relative">
              <Calendar className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="Filtrar por mes"
                value={filterMes}
                onChange={(e) => setFilterMes(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-neutral-50 dark:bg-[#0B0B0F] border border-neutral-200 dark:border-[#232734] rounded-lg text-sm text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#E52421]/30 cursor-pointer"
              >
                <option value="TODOS">Todos los meses</option>
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthKeyLabel(m)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Filtro por Categoría */}
          <div className="lg:col-span-2">
            <select
              aria-label="Filtrar por categoría"
              value={filterCategoria}
              onChange={(e) => setFilterCategoria(e.target.value)}
              className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#0B0B0F] border border-neutral-200 dark:border-[#232734] rounded-lg text-sm text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#E52421]/30 cursor-pointer"
            >
              <option value="TODAS">Todas las categorías</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Filtro por Estado */}
          <div className="lg:col-span-2 flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#0B0B0F] border border-neutral-200 dark:border-[#232734] rounded-lg">
            {(['TODOS', 'Pagado', 'Pendiente'] as const).map((st) => {
              const active = filterEstado === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterEstado(st)}
                  className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#1C202E] text-[#101014] dark:text-white shadow-sm'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-[#101014] dark:hover:text-white'
                  }`}
                >
                  {st === 'TODOS' ? 'Todos' : st}
                </button>
              );
            })}
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-neutral-100 dark:border-[#232734] text-xs text-neutral-500 dark:text-neutral-400">
            <span className="tabular-nums">
              Mostrando {filteredGastos.length} de {gastos.length} gastos guardados
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 font-semibold text-[#E52421] hover:text-[#C91D1A] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restablecer filtros</span>
            </button>
          </div>
        )}
      </div>

      {/* Tabla de gastos */}
      <div className="bg-white dark:bg-[#141720] border border-neutral-200 dark:border-[#232734] rounded-xl overflow-hidden">
        {filteredGastos.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-neutral-100 dark:bg-[#1C202E] text-neutral-500 dark:text-neutral-400 flex items-center justify-center mx-auto">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#101014] dark:text-[#F3F4F6]">
                {gastos.length === 0
                  ? 'Todavía no hay gastos registrados'
                  : 'No hay gastos que coincidan con el filtro'}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
                {gastos.length === 0
                  ? 'Cargá tu primer gasto operativo con categoría, proveedor, monto y estado para llevar el control mensual.'
                  : `Tenés ${gastos.length} ${
                      gastos.length === 1 ? 'gasto guardado' : 'gastos guardados'
                    } en total. Probá cambiar el mes a "Todos los meses" o limpiar los filtros.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {gastos.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterMes('TODOS');
                    setFilterCategoria('TODAS');
                    setFilterEstado('TODOS');
                    setSearchTerm('');
                  }}
                  className="px-4 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] hover:bg-neutral-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  Ver todos los meses
                </button>
              )}
              <button
                type="button"
                onClick={openNewModal}
                className="px-4 py-2 rounded-lg bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Nuevo gasto</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-[#232734] bg-neutral-50 dark:bg-[#101218] text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                  <th className="py-3 px-4 whitespace-nowrap">Fecha</th>
                  <th className="py-3 px-4 whitespace-nowrap">Categoría</th>
                  <th className="py-3 px-4">Concepto / Detalle</th>
                  <th className="py-3 px-4 whitespace-nowrap">Proveedor / Beneficiario</th>
                  <th className="py-3 px-4 whitespace-nowrap">Estado</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Monto</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-[#232734] text-sm">
                {filteredGastos.map((g) => {
                  const isPagado = g.estado === 'Pagado';
                  return (
                    <tr
                      key={g.id}
                      className="hover:bg-neutral-50/80 dark:hover:bg-white/[0.02] transition-colors align-top"
                    >
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                        {formatYmdToDisplay(g.fecha)}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold text-[#101014] dark:text-[#F3F4F6]">
                        {g.categoria}
                      </td>

                      <td className="py-3 px-4 min-w-[220px]">
                        <div className="font-semibold text-[#101014] dark:text-[#F3F4F6] leading-snug">
                          {g.concepto}
                        </div>
                        {g.observaciones && (
                          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed break-words max-w-md">
                            {g.observaciones}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-xs text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                        {g.proveedor || '—'}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleEstado(g.id)}
                          title="Clic para cambiar entre Pagado y Pendiente"
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            isPagado
                              ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70'
                              : 'border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/70'
                          }`}
                        >
                          {isPagado ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{g.estado}</span>
                        </button>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap font-bold tabular-nums text-[#101014] dark:text-[#F3F4F6]">
                        {formatMoneyARS(g.monto)}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(g)}
                            className="px-2.5 py-1.5 rounded-md border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setGastoToDelete(g)}
                            className="px-2.5 py-1.5 rounded-md border border-red-200 dark:border-red-900/60 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Eliminar</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-neutral-200 dark:border-[#232734] bg-neutral-50 dark:bg-[#101218] text-xs font-bold text-[#101014] dark:text-[#F3F4F6]">
                  <td colSpan={5} className="py-3 px-4 tabular-nums">
                    Total listado ({filteredGastos.length}{' '}
                    {filteredGastos.length === 1 ? 'gasto' : 'gastos'})
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-sm">
                    {formatMoneyARS(summary.total)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Modal Nuevo / Editar Gasto */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="gasto-modal-title"
            className="w-full max-w-xl bg-white dark:bg-[#141720] border border-neutral-200 dark:border-[#232734] rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-[#232734] flex items-center justify-between gap-3">
              <h2
                id="gasto-modal-title"
                className="text-base font-bold text-[#101014] dark:text-[#F3F4F6]"
              >
                {editingGastoId ? 'Editar gasto' : 'Nuevo gasto operativo'}
              </h2>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                aria-label="Cerrar formulario"
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGasto} className="p-6 space-y-4">
              {formError && (
                <div className="px-3.5 py-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs font-medium text-red-700 dark:text-red-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Fecha *
                  </label>
                  <input
                    type="date"
                    required
                    value={formState.fecha}
                    onChange={(e) => setFormState({ ...formState, fecha: e.target.value })}
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#0B0B0F] border border-neutral-200 dark:border-[#232734] rounded-lg text-sm text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#E52421]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Categoría *
                  </label>
                  <select
                    value={formState.categoriaSelect}
                    onChange={(e) =>
                      setFormState({ ...formState, categoriaSelect: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#0B0B0F] border border-neutral-200 dark:border-[#232734] rounded-lg text-sm text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#E52421]/30 cursor-pointer"
                  >
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value={CUSTOM_CATEGORIA_VALUE}>
                      + Escribir categoría personalizada...
                    </option>
                  </select>
                </div>
              </div>

              {formState.categoriaSelect === CUSTOM_CATEGORIA_VALUE && (
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Nombre de la categoría personalizada *
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.categoriaCustom}
                    onChange={(e) =>
                      setFormState({ ...formState, categoriaCustom: e.target.value })
                    }
                    placeholder="Ej. Viáticos, Publicidad, Software..."
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#0B0B0F] border border-neutral-200 dark:border-[#232734] rounded-lg text-sm text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#E52421]/30"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Concepto / Detalle *
                </label>
                <input
                  type="text"
                  required
                  value={formState.concepto}
                  onChange={(e) => setFormState({ ...formState, concepto: e.target.value })}
                  placeholder="Ej. Impresión de 1.000 calcos vidriera"
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#0B0B0F] border border-neutral-200 dark:border-[#232734] rounded-lg text-sm text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#E52421]/30"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Proveedor o Beneficiario
                  </label>
                  <input
                    type="text"
                    value={formState.proveedor}
                    onChange={(e) => setFormState({ ...formState, proveedor: e.target.value })}
                    placeholder="Ej. Gráfica Norte / Nombre"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#0B0B0F] border border-neutral-200 dark:border-[#232734] rounded-lg text-sm text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#E52421]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Monto (ARS) *
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={formState.monto}
                    onChange={(e) => setFormState({ ...formState, monto: e.target.value })}
                    placeholder="Ej. 45000"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#0B0B0F] border border-neutral-200 dark:border-[#232734] rounded-lg text-sm tabular-nums text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#E52421]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Estado *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Pagado', 'Pendiente'] as const).map((est) => {
                    const active = formState.estado === est;
                    return (
                      <button
                        key={est}
                        type="button"
                        onClick={() => setFormState({ ...formState, estado: est })}
                        className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          active
                            ? est === 'Pagado'
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                              : 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                            : 'border-neutral-200 dark:border-[#232734] text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-white/5'
                        }`}
                      >
                        {est === 'Pagado' ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <Clock className="w-4 h-4" />
                        )}
                        <span>{est}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Observaciones
                </label>
                <textarea
                  rows={3}
                  value={formState.observaciones}
                  onChange={(e) => setFormState({ ...formState, observaciones: e.target.value })}
                  placeholder="Comprobante, medio de pago o notas adicionales..."
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-[#0B0B0F] border border-neutral-200 dark:border-[#232734] rounded-lg text-sm text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#E52421]/30 resize-y"
                />
              </div>

              <div className="pt-2 border-t border-neutral-200 dark:border-[#232734] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-semibold cursor-pointer"
                >
                  {editingGastoId ? 'Guardar cambios' : 'Registrar gasto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmación Eliminar */}
      {gastoToDelete && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-gasto-title"
            className="w-full max-w-md bg-white dark:bg-[#141720] border border-neutral-200 dark:border-[#232734] rounded-2xl shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3
                  id="delete-gasto-title"
                  className="text-base font-bold text-[#101014] dark:text-[#F3F4F6]"
                >
                  ¿Eliminar este gasto?
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Esta acción quitará el registro de forma permanente de tu lista guardada.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0B0B0F] border border-neutral-200 dark:border-[#232734] text-xs space-y-1">
              <div className="font-bold text-[#101014] dark:text-[#F3F4F6]">
                {gastoToDelete.concepto}
              </div>
              <div className="text-neutral-500 dark:text-neutral-400 tabular-nums">
                {formatYmdToDisplay(gastoToDelete.fecha)} · {gastoToDelete.categoria} ·{' '}
                {formatMoneyARS(gastoToDelete.monto)}
              </div>
              {gastoToDelete.proveedor && (
                <div className="text-neutral-500 dark:text-neutral-400">
                  Proveedor / Beneficiario: {gastoToDelete.proveedor}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setGastoToDelete(null)}
                className="px-4 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-white/5 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Sí, eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
