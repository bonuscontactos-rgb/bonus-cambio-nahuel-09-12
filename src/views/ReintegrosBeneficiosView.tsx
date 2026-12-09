import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  Gift,
  Info,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type { Company } from '../types';
import {
  REINTEGRO_PROGRAM_META,
  type ConsolidatedReintegroRecord,
  type ReintegroDropdownKey,
  type ReintegroDropdownOption,
  type ReintegroInternalTab,
  type ReintegroProgram,
  type ReintegroRequest,
  type ReintegrosConfig,
} from '../types/reintegros';
import { sanitizeFirestoreId } from '../utils/calculations';
import {
  formatDateTimeAr,
  formatShortDateAr,
  getArgentinaNowDateTimeLocal,
  normalizeArgentineWhatsApp,
} from '../utils/commercialHelpers';
import {
  buildConsolidatedFromRequest,
  calculatePromoDuplicaAssist,
  exportRequestsToExcel,
  findOptionIdBySemantic,
  findReintegroOption,
  formatArsAmount,
  getComodinValidationStatus,
  getProgramDropdownKeys,
  isRequestClosed,
  isRequestPending,
  isTransferCompleted,
} from '../utils/reintegrosHelpers';
import { ReintegroFormModal } from '../components/ReintegroFormModal';
import { ReintegroDetailDrawer } from '../components/ReintegroDetailDrawer';
import {
  ReintegrosExcelImportModal,
  type ReintegroImportTarget,
} from '../components/ReintegrosExcelImportModal';
import { ReintegrosConfigPanel } from '../components/ReintegrosConfigPanel';
import { ReintegrosAnalyticsTabs } from '../components/ReintegrosAnalyticsTabs';

interface ReintegrosBeneficiosViewProps {
  companies: Company[];
  requests: ReintegroRequest[];
  consolidated: ConsolidatedReintegroRecord[];
  config: ReintegrosConfig;
  onUpsertRequest: (request: ReintegroRequest) => void;
  onImportRequests: (requests: ReintegroRequest[]) => void;
  onDeleteRequestPermanently: (requestId: string) => void;
  onUpsertConsolidated: (record: ConsolidatedReintegroRecord) => void;
  onImportConsolidated: (records: ConsolidatedReintegroRecord[]) => void;
  onDeleteConsolidated: (recordId: string) => void;
  onSaveConfig: (
    nextConfig: ReintegrosConfig,
    reassignment?: {
      dropdownKey: ReintegroDropdownKey;
      fromOptionId: string;
      toOptionId: string;
    }
  ) => void;
}

const OPERATIONAL_TABS: ReintegroProgram[] = ['magoya', 'promo_duplica', 'comodin'];

function isOperationalTab(tab: ReintegroInternalTab): tab is ReintegroProgram {
  return tab === 'magoya' || tab === 'promo_duplica' || tab === 'comodin';
}

interface InlineChipSelectProps {
  value: string;
  options: ReintegroDropdownOption[];
  allowEmpty?: boolean;
  emptyLabel?: string;
  ariaLabel: string;
  onChange: (nextValue: string) => void;
}

const InlineChipSelect: React.FC<InlineChipSelectProps> = ({
  value,
  options,
  allowEmpty = false,
  emptyLabel = 'Sin verificar',
  ariaLabel,
  onChange,
}) => {
  const activeOptions = options
    .filter((o) => o.active || o.id === value)
    .sort((a, b) => a.order - b.order);
  const selected = findReintegroOption(options, value);

  const style: React.CSSProperties = selected
    ? {
        backgroundColor: selected.bgColor,
        color: selected.textColor,
      }
    : {};

  return (
    <select
      value={value}
      aria-label={ariaLabel}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        e.stopPropagation();
        onChange(e.target.value);
      }}
      style={style}
      className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#E52421]/40 max-w-[168px] truncate transition-colors ${
        selected
          ? 'border-black/10'
          : 'bg-neutral-100 dark:bg-[#1E2230] text-neutral-600 dark:text-neutral-300 border-[#E2E6EC] dark:border-[#2B3040]'
      }`}
    >
      {allowEmpty && (
        <option value="" className="bg-white text-[#101014]">
          {emptyLabel}
        </option>
      )}
      {activeOptions.map((opt) => (
        <option key={opt.id} value={opt.id} className="bg-white text-[#101014]">
          {opt.label}
        </option>
      ))}
    </select>
  );
};

export const ReintegrosBeneficiosView: React.FC<ReintegrosBeneficiosViewProps> = ({
  companies,
  requests,
  consolidated,
  config,
  onUpsertRequest,
  onImportRequests,
  onDeleteRequestPermanently,
  onUpsertConsolidated,
  onImportConsolidated,
  onDeleteConsolidated,
  onSaveConfig,
}) => {
  const [activeTab, setActiveTab] = useState<ReintegroInternalTab>('magoya');

  // Filters for operational tabs
  const [search, setSearch] = useState('');
  const [filterRevision, setFilterRevision] = useState('Todos');
  const [filterTransferencia, setFilterTransferencia] = useState('Todos');
  const [filterComprobante, setFilterComprobante] = useState('Todos');
  const [filterOperacion, setFilterOperacion] = useState('Todos');
  const [filterTicket, setFilterTicket] = useState('Todos');
  const [filterCorresponde, setFilterCorresponde] = useState('Todos');
  const [onlyUnread, setOnlyUnread] = useState(false);

  // Modals & Drawers
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [importModalState, setImportModalState] = useState<{
    open: boolean;
    target: ReintegroImportTarget;
  }>({ open: false, target: 'magoya' });

  // Sync feedback banner (never fakes external sync)
  const [syncNotice, setSyncNotice] = useState<{
    type: 'info' | 'warning';
    message: string;
  } | null>(null);

  // Trash confirmation modals
  const [trashConfirmReq, setTrashConfirmReq] = useState<ReintegroRequest | null>(null);
  const [trashReasonInput, setTrashReasonInput] = useState('');
  const [permanentDeleteReq, setPermanentDeleteReq] = useState<ReintegroRequest | null>(null);

  // Active vs trashed requests
  const activeRequests = useMemo(() => requests.filter((r) => !r.deletedAt), [requests]);
  const trashedRequests = useMemo(
    () =>
      requests
        .filter((r) => Boolean(r.deletedAt))
        .sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || '')),
    [requests]
  );

  // Fast lookup of consolidated records by requestId
  const consolidatedByRequestId = useMemo(() => {
    const map = new Map<string, ConsolidatedReintegroRecord>();
    for (const rec of consolidated) {
      if (rec.requestId) {
        map.set(rec.requestId, rec);
      }
    }
    return map;
  }, [consolidated]);

  // Counters per program
  const programStats = useMemo(() => {
    const build = (prog: ReintegroProgram) => {
      const list = activeRequests.filter((r) => r.program === prog);
      const unread = list.filter((r) => r.isUnread).length;
      const pending = list.filter((r) => isRequestPending(r, config)).length;
      const closed = list.filter((r) => isRequestClosed(r, config)).length;
      const transferred = list.filter((r) => isTransferCompleted(r, config)).length;
      return { total: list.length, unread, pending, closed, transferred };
    };
    return {
      magoya: build('magoya'),
      promo_duplica: build('promo_duplica'),
      comodin: build('comodin'),
    };
  }, [activeRequests, config]);

  const totalUnread =
    programStats.magoya.unread +
    programStats.promo_duplica.unread +
    programStats.comodin.unread;

  const totalPending =
    programStats.magoya.pending +
    programStats.promo_duplica.pending +
    programStats.comodin.pending;

  const currentProgram: ReintegroProgram = isOperationalTab(activeTab) ? activeTab : 'magoya';
  const currentKeys = getProgramDropdownKeys(currentProgram);

  const resetOperationalFilters = () => {
    setSearch('');
    setFilterRevision('Todos');
    setFilterTransferencia('Todos');
    setFilterComprobante('Todos');
    setFilterOperacion('Todos');
    setFilterTicket('Todos');
    setFilterCorresponde('Todos');
    setOnlyUnread(false);
  };

  const handleTabChange = (nextTab: ReintegroInternalTab) => {
    setActiveTab(nextTab);
    if (isOperationalTab(nextTab)) {
      resetOperationalFilters();
    }
  };

  // Filtered operational list
  const operationalRows = useMemo(() => {
    if (!isOperationalTab(activeTab)) return [];
    const q = search.trim().toLowerCase();

    return activeRequests
      .filter((r) => {
        if (r.program !== activeTab) return false;
        if (onlyUnread && !r.isUnread) return false;
        if (filterRevision !== 'Todos' && r.estadoRevisionId !== filterRevision) return false;
        if (filterTransferencia !== 'Todos' && r.transferenciaId !== filterTransferencia) {
          return false;
        }
        if (filterComprobante !== 'Todos' && r.controlComprobanteId !== filterComprobante) {
          return false;
        }
        if (filterOperacion !== 'Todos' && r.estadoOperacionId !== filterOperacion) return false;

        if (activeTab !== 'comodin' && filterTicket !== 'Todos') {
          if (filterTicket === '__empty__') {
            if (r.estadoTicketId) return false;
          } else if (r.estadoTicketId !== filterTicket) {
            return false;
          }
        }

        if (activeTab === 'comodin' && filterCorresponde !== 'Todos') {
          if ((r.correspondeId || 'pendiente') !== filterCorresponde) return false;
        }

        if (q) {
          const haystack = [
            r.nombreApellido,
            r.dni,
            r.alias,
            r.empresaNombre,
            r.comercio,
            r.domicilioComercio,
            r.telefono,
            r.motivoReclamo || '',
            r.id,
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const cmp = (b.fechaHoraSolicitud || '').localeCompare(a.fechaHoraSolicitud || '');
        if (cmp !== 0) return cmp;
        return (b.createdAtIso || '').localeCompare(a.createdAtIso || '');
      });
  }, [
    activeRequests,
    activeTab,
    search,
    onlyUnread,
    filterRevision,
    filterTransferencia,
    filterComprobante,
    filterOperacion,
    filterTicket,
    filterCorresponde,
  ]);

  const hasActiveFilters = Boolean(
    search.trim() ||
      onlyUnread ||
      filterRevision !== 'Todos' ||
      filterTransferencia !== 'Todos' ||
      filterComprobante !== 'Todos' ||
      filterOperacion !== 'Todos' ||
      filterTicket !== 'Todos' ||
      filterCorresponde !== 'Todos'
  );

  // Selected request for drawer
  const selectedRequest = useMemo(() => {
    if (!selectedRequestId) return null;
    return requests.find((r) => r.id === selectedRequestId && !r.deletedAt) || null;
  }, [requests, selectedRequestId]);

  // Open detail drawer -> auto-mark as read WITHOUT modifying operational status
  const handleOpenDrawer = (req: ReintegroRequest) => {
    if (req.isUnread) {
      onUpsertRequest({
        ...req,
        isUnread: false,
        updatedAtIso: new Date().toISOString(),
      });
    }
    setSelectedRequestId(req.id);
  };

  // Toggle read/unread from table row
  const handleToggleUnread = (req: ReintegroRequest) => {
    onUpsertRequest({
      ...req,
      isUnread: !req.isUnread,
      updatedAtIso: new Date().toISOString(),
    });
  };

  // Inline dropdown update from operational table (NEVER auto-consolidates)
  const handleInlineFieldUpdate = (
    req: ReintegroRequest,
    field:
      | 'estadoTicketId'
      | 'estadoRevisionId'
      | 'transferenciaId'
      | 'controlComprobanteId'
      | 'correspondeId',
    nextValue: string,
    fieldLabel: string
  ) => {
    const nowIso = new Date().toISOString();
    const updated: ReintegroRequest = {
      ...req,
      [field]: nextValue,
      updatedAtIso: nowIso,
      auditLog: [
        {
          id: sanitizeFirestoreId('aud'),
          timestamp: getArgentinaNowDateTimeLocal(),
          usuario: 'Miguel',
          action: 'Actualización rápida en tabla',
          detail: `${fieldLabel} actualizado.`,
        },
        ...(req.auditLog || []),
      ],
    };
    onUpsertRequest(updated);
  };

  // Save edits from Detail Drawer (keeps linked consolidated record in sync if already closed)
  const handleSaveFromDrawer = (updated: ReintegroRequest) => {
    onUpsertRequest(updated);

    const existingCons = consolidatedByRequestId.get(updated.id);
    if (existingCons && isRequestClosed(updated, config)) {
      if (
        isTransferCompleted(updated, config) &&
        typeof updated.montoReintegrado === 'number' &&
        updated.montoReintegrado > 0
      ) {
        onUpsertConsolidated(buildConsolidatedFromRequest(updated));
      } else {
        onDeleteConsolidated(existingCons.id);
      }
    }
  };

  // Manual Close confirmation -> 1:1 economic consolidation ONLY when requested & valid
  const handleConfirmManualClose = (
    updatedRequest: ReintegroRequest,
    consolidateEconomic: boolean
  ) => {
    onUpsertRequest(updatedRequest);
    const consId = `cons_${updatedRequest.id}`;
    if (consolidateEconomic) {
      onUpsertConsolidated(buildConsolidatedFromRequest(updatedRequest));
    } else if (consolidatedByRequestId.has(updatedRequest.id)) {
      onDeleteConsolidated(consId);
    }
  };

  // Reopen closed request -> removes consolidated entry until manually closed again
  const handleReopenRequest = (req: ReintegroRequest) => {
    const keys = getProgramDropdownKeys(req.program);
    const pendingOpId = findOptionIdBySemantic(
      config.dropdowns[keys.operacion],
      'pending',
      'pendiente'
    );
    const nowIso = new Date().toISOString();
    const reopened: ReintegroRequest = {
      ...req,
      estadoOperacionId: pendingOpId,
      fechaCierre: '',
      reopenedAtIso: nowIso,
      updatedAtIso: nowIso,
      auditLog: [
        {
          id: sanitizeFirestoreId('aud'),
          timestamp: getArgentinaNowDateTimeLocal(),
          usuario: 'Miguel',
          action: 'Solicitud reabierta',
          detail:
            'Se reabrió la solicitud para edición. El movimiento consolidado asociado se removió hasta un nuevo cierre manual.',
        },
        ...(req.auditLog || []),
      ],
    };
    onUpsertRequest(reopened);
    if (consolidatedByRequestId.has(req.id)) {
      onDeleteConsolidated(`cons_${req.id}`);
    }
  };

  // Soft-delete to Papelera -> preserves externalSourceId, excludes from summaries immediately
  const handleMoveToTrash = (req: ReintegroRequest, reason: string) => {
    const nowIso = new Date().toISOString();
    const trashed: ReintegroRequest = {
      ...req,
      isUnread: false,
      deletedAt: nowIso,
      deletedBy: 'Miguel',
      deleteReason: reason.trim() || 'Enviada a papelera por Miguel',
      updatedAtIso: nowIso,
      auditLog: [
        {
          id: sanitizeFirestoreId('aud'),
          timestamp: getArgentinaNowDateTimeLocal(),
          usuario: 'Miguel',
          action: 'Enviada a papelera',
          detail: reason.trim() || 'Eliminación lógica a papelera.',
        },
        ...(req.auditLog || []),
      ],
    };
    onUpsertRequest(trashed);
    if (consolidatedByRequestId.has(req.id)) {
      onDeleteConsolidated(`cons_${req.id}`);
    }
    if (selectedRequestId === req.id) {
      setSelectedRequestId(null);
    }
  };

  // Restore from Papelera -> restores linked consolidated record if it was closed with refund
  const handleRestoreFromTrash = (req: ReintegroRequest) => {
    const nowIso = new Date().toISOString();
    const restored: ReintegroRequest = {
      ...req,
      deletedAt: undefined,
      deletedBy: undefined,
      deleteReason: undefined,
      updatedAtIso: nowIso,
      auditLog: [
        {
          id: sanitizeFirestoreId('aud'),
          timestamp: getArgentinaNowDateTimeLocal(),
          usuario: 'Miguel',
          action: 'Restaurada desde papelera',
          detail: 'La solicitud fue recuperada y reincorporada al registro activo.',
        },
        ...(req.auditLog || []),
      ],
    };
    onUpsertRequest(restored);

    if (
      isRequestClosed(restored, config) &&
      isTransferCompleted(restored, config) &&
      typeof restored.montoReintegrado === 'number' &&
      restored.montoReintegrado > 0 &&
      /^\d{4}-\d{2}-\d{2}$/.test(restored.fechaTransferencia || '')
    ) {
      onUpsertConsolidated(buildConsolidatedFromRequest(restored));
    }
  };

  // Permanent deletion from Papelera
  const handleConfirmPermanentDelete = () => {
    if (!permanentDeleteReq) return;
    onDeleteRequestPermanently(permanentDeleteReq.id);
    onDeleteConsolidated(`cons_${permanentDeleteReq.id}`);
    setPermanentDeleteReq(null);
  };

  // Honest sync button handler (never simulates external Apps Script connection)
  const handleSyncClick = () => {
    if (!config.syncSettings.configured || !config.syncSettings.appsScriptEndpoint.trim()) {
      setSyncNotice({
        type: 'warning',
        message:
          'La integración automática con Google Forms / Apps Script aún no está configurada en esta etapa. No se ejecutó ninguna sincronización externa ni se simularon novedades. Podés cargar solicitudes manualmente o importar históricos por Excel.',
      });
      return;
    }
    setSyncNotice({
      type: 'info',
      message:
        'El puente externo de Apps Script se conectará en la etapa de integraciones externas y seguridad de Firebase.',
    });
  };

  const handleOpenLinkedRequestFromAnalytics = (requestId: string) => {
    const found = requests.find((r) => r.id === requestId && !r.deletedAt);
    if (!found) {
      setSyncNotice({
        type: 'warning',
        message:
          'La solicitud asociada no está activa (puede estar en Papelera o haber sido eliminada).',
      });
      return;
    }
    setActiveTab(found.program);
    handleOpenDrawer(found);
  };

  const handleOpenImportForTab = (target: ReintegroImportTarget) => {
    setImportModalState({ open: true, target });
  };

  const tabItems: Array<{
    id: ReintegroInternalTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
    badgeTone?: 'alert' | 'neutral';
  }> = [
    {
      id: 'magoya',
      label: 'Magoya',
      icon: Gift,
      badgeCount: programStats.magoya.unread,
      badgeTone: 'alert',
    },
    {
      id: 'promo_duplica',
      label: 'Promo Duplica',
      icon: Gift,
      badgeCount: programStats.promo_duplica.unread,
      badgeTone: 'alert',
    },
    {
      id: 'comodin',
      label: 'Comodines',
      icon: Gift,
      badgeCount: programStats.comodin.unread,
      badgeTone: 'alert',
    },
    {
      id: 'consolidado',
      label: 'Registro consolidado',
      icon: Table2,
      badgeCount: consolidated.length,
      badgeTone: 'neutral',
    },
    {
      id: 'resumen_mensual',
      label: 'Resumen mensual',
      icon: Calendar,
    },
    {
      id: 'resumen_general',
      label: 'Resumen general',
      icon: BarChart3,
    },
    {
      id: 'configuracion',
      label: 'Configuración',
      icon: Settings,
    },
    {
      id: 'papelera',
      label: 'Papelera',
      icon: Archive,
      badgeCount: trashedRequests.length,
      badgeTone: 'neutral',
    },
  ];

  const currentStats = isOperationalTab(activeTab) ? programStats[activeTab] : null;
  const currentProgramTotal = currentStats?.total ?? 0;

  return (
    <div className="space-y-5">
      {/* Top Module Header */}
      <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#232734] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold text-[#101014] dark:text-[#F3F4F6] tracking-tight">
              Reintegros y beneficios
            </h1>
            {totalUnread > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E52421] text-white tabular-nums">
                {totalUnread} {totalUnread === 1 ? 'nueva' : 'nuevas'}
              </span>
            )}
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 tabular-nums">
              {totalPending} {totalPending === 1 ? 'pendiente' : 'pendientes'}
            </span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Gestión operativa y económica de Magoya, Promo Duplica y Comodines · Acceso exclusivo Empresas (Miguel)
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-neutral-500 dark:text-neutral-400 pt-0.5">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-neutral-400" />
              Última sincronización exitosa:{' '}
              <strong className="text-[#101014] dark:text-[#F3F4F6]">
                {config.syncSettings.lastSuccessfulSyncAt
                  ? formatDateTimeAr(config.syncSettings.lastSuccessfulSyncAt)
                  : 'Pendiente de conexión con Apps Script'}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSyncClick}
            className="px-3.5 py-2 rounded-xl border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F5F6F8] dark:bg-[#191C26] hover:border-[#101014] dark:hover:border-neutral-400 text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sincronizar solicitudes
          </button>

          <button
            type="button"
            onClick={() =>
              handleOpenImportForTab(
                activeTab === 'consolidado'
                  ? 'consolidado'
                  : isOperationalTab(activeTab)
                    ? activeTab
                    : 'magoya'
              )
            }
            className="px-3.5 py-2 rounded-xl border border-[#E2E6EC] dark:border-[#2B3040] bg-white dark:bg-[#141720] hover:bg-[#F5F6F8] dark:hover:bg-[#1C202E] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Importar Excel
          </button>

          <button
            type="button"
            onClick={() => setNewModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Nueva solicitud
          </button>
        </div>
      </div>

      {/* Honest Sync Notice Banner */}
      {syncNotice && (
        <div
          className={`rounded-xl px-4 py-3 border text-xs flex items-start justify-between gap-3 ${
            syncNotice.type === 'warning'
              ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200'
              : 'bg-blue-50 dark:bg-blue-950/35 border-blue-200 dark:border-blue-800/60 text-blue-900 dark:text-blue-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{syncNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            aria-label="Cerrar aviso"
            className="p-0.5 rounded hover:bg-black/10 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 8 Internal Tabs Navigation */}
      <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#232734] rounded-2xl p-2 overflow-x-auto">
        <div className="flex items-center gap-1.5 min-w-max">
          {tabItems.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const showBadge = typeof tab.badgeCount === 'number' && tab.badgeCount > 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#101014] dark:bg-[#E52421] text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-300 hover:bg-[#F5F6F8] dark:hover:bg-[#1C202E]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {showBadge && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                      tab.badgeTone === 'alert'
                        ? isActive
                          ? 'bg-white text-[#E52421]'
                          : 'bg-[#E52421] text-white'
                        : isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-neutral-200 dark:bg-[#272C3C] text-neutral-700 dark:text-neutral-200'
                    }`}
                  >
                    {tab.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* OPERATIONAL TABS: MAGOYA / PROMO DUPLICA / COMODINES */}
      {isOperationalTab(activeTab) && currentStats && (
        <div className="space-y-4">
          {/* Program KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#232734] rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Solicitudes nuevas
              </div>
              <div className="mt-1.5 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-[#E52421] tabular-nums">
                  {currentStats.unread}
                </span>
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  sin leer
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#232734] rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Pendientes de resolución
              </div>
              <div className="mt-1.5 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                  {currentStats.pending}
                </span>
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  en gestión
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#232734] rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Transferencias realizadas
              </div>
              <div className="mt-1.5 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {currentStats.transferred}
                </span>
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  marcadas Sí
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#232734] rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Solicitudes cerradas
              </div>
              <div className="mt-1.5 flex items-baseline justify-between">
                <span className="text-2xl font-bold text-[#101014] dark:text-[#F3F4F6] tabular-nums">
                  {currentStats.closed}
                </span>
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  de {currentProgramTotal} activas
                </span>
              </div>
            </div>
          </div>

          {/* Search, Combinable Filters & Export Toolbar */}
          <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#232734] rounded-2xl p-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Buscar en ${REINTEGRO_PROGRAM_META[activeTab].label} por usuario, DNI, alias, empresa, comercio…`}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F9FAFB] dark:bg-[#101218] text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#E52421]/30"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setOnlyUnread((prev) => !prev)}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    onlyUnread
                      ? 'bg-[#E52421] border-[#E52421] text-white'
                      : 'border-[#E2E6EC] dark:border-[#2B3040] bg-[#F9FAFB] dark:bg-[#101218] text-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  Solo nuevas ({currentStats.unread})
                </button>

                <button
                  type="button"
                  disabled={operationalRows.length === 0}
                  onClick={() =>
                    exportRequestsToExcel(
                      operationalRows,
                      activeTab,
                      config,
                      `${activeTab}_${hasActiveFilters ? 'filtrados' : 'completo'}`
                    )
                  }
                  className="px-3 py-2 rounded-xl border border-[#E2E6EC] dark:border-[#2B3040] bg-white dark:bg-[#191C26] hover:bg-[#F5F6F8] dark:hover:bg-[#232734] disabled:opacity-45 text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {hasActiveFilters
                    ? `Exportar filtrados (${operationalRows.length})`
                    : `Exportar Excel (${operationalRows.length})`}
                </button>
              </div>
            </div>

            {/* Combinable Filter Selects */}
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#E2E6EC]/70 dark:border-[#232734]">
              <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 inline-flex items-center gap-1 mr-1">
                <Filter className="w-3 h-3" />
                Filtros:
              </span>

              {activeTab !== 'comodin' ? (
                <select
                  value={filterTicket}
                  onChange={(e) => setFilterTicket(e.target.value)}
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F9FAFB] dark:bg-[#101218] text-[#101014] dark:text-[#F3F4F6]"
                >
                  <option value="Todos">Ticket digital: Todos</option>
                  <option value="__empty__">Ticket: Sin verificar</option>
                  {config.dropdowns.estadoTicket
                    .filter((o) => o.active)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        Ticket: {o.label}
                      </option>
                    ))}
                </select>
              ) : (
                <select
                  value={filterCorresponde}
                  onChange={(e) => setFilterCorresponde(e.target.value)}
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F9FAFB] dark:bg-[#101218] text-[#101014] dark:text-[#F3F4F6]"
                >
                  <option value="Todos">¿Corresponde?: Todos</option>
                  {config.dropdowns.comodinCorresponde
                    .filter((o) => o.active)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        ¿Corresponde?: {o.label}
                      </option>
                    ))}
                </select>
              )}

              <select
                value={filterRevision}
                onChange={(e) => setFilterRevision(e.target.value)}
                className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F9FAFB] dark:bg-[#101218] text-[#101014] dark:text-[#F3F4F6]"
              >
                <option value="Todos">Revisión: Todas</option>
                {config.dropdowns[currentKeys.revision]
                  .filter((o) => o.active)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      Revisión: {o.label}
                    </option>
                  ))}
              </select>

              <select
                value={filterTransferencia}
                onChange={(e) => setFilterTransferencia(e.target.value)}
                className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F9FAFB] dark:bg-[#101218] text-[#101014] dark:text-[#F3F4F6]"
              >
                <option value="Todos">Transferencia: Todas</option>
                {config.dropdowns[currentKeys.transferencia]
                  .filter((o) => o.active)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      Transferencia: {o.label}
                    </option>
                  ))}
              </select>

              <select
                value={filterComprobante}
                onChange={(e) => setFilterComprobante(e.target.value)}
                className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F9FAFB] dark:bg-[#101218] text-[#101014] dark:text-[#F3F4F6]"
              >
                <option value="Todos">Comprobante: Todos</option>
                {config.dropdowns[currentKeys.comprobante]
                  .filter((o) => o.active)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      Comprobante: {o.label}
                    </option>
                  ))}
              </select>

              <select
                value={filterOperacion}
                onChange={(e) => setFilterOperacion(e.target.value)}
                className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F9FAFB] dark:bg-[#101218] text-[#101014] dark:text-[#F3F4F6]"
              >
                <option value="Todos">Operación: Todas</option>
                {config.dropdowns[currentKeys.operacion]
                  .filter((o) => o.active)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      Operación: {o.label}
                    </option>
                  ))}
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetOperationalFilters}
                  className="text-xs font-semibold text-[#E52421] hover:underline px-2 py-1 cursor-pointer"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          </div>

          {/* Operational Table with Zebra Stripes */}
          <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#232734] rounded-2xl overflow-hidden">
            {operationalRows.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#F5F6F8] dark:bg-[#1C202E] text-neutral-400 flex items-center justify-center mx-auto">
                  <Gift className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#101014] dark:text-[#F3F4F6]">
                    {hasActiveFilters
                      ? 'No hay solicitudes que coincidan con los filtros aplicados.'
                      : `Todavía no hay solicitudes registradas en ${REINTEGRO_PROGRAM_META[activeTab].label}.`}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
                    {hasActiveFilters
                      ? 'Probá limpiar los filtros o cambiar el texto de búsqueda.'
                      : 'Podés crear una nueva solicitud manualmente o importar registros históricos desde Excel.'}
                  </p>
                </div>
                {!hasActiveFilters && (
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => handleOpenImportForTab(activeTab)}
                      className="px-3.5 py-2 rounded-xl border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] hover:bg-[#F5F6F8] dark:hover:bg-[#1C202E] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                      Importar Excel
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewModalOpen(true)}
                      className="px-4 py-2 rounded-xl bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Nueva solicitud
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F5F6F8] dark:bg-[#191C26] border-b border-[#E2E6EC] dark:border-[#232734] text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      <th className="py-3 px-3.5 whitespace-nowrap">Fecha</th>
                      <th className="py-3 px-3.5">Usuario / Empresa</th>
                      <th className="py-3 px-3.5">Comercio / Monto</th>
                      <th className="py-3 px-3.5 whitespace-nowrap">
                        {activeTab === 'comodin' ? '¿Corresponde?' : 'Ticket digital'}
                      </th>
                      <th className="py-3 px-3.5 whitespace-nowrap">Revisión</th>
                      <th className="py-3 px-3.5 whitespace-nowrap">Transferencia</th>
                      <th className="py-3 px-3.5 whitespace-nowrap">Comprobante</th>
                      <th className="py-3 px-3.5 whitespace-nowrap">Operación</th>
                      <th className="py-3 px-3.5 text-right whitespace-nowrap">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E6EC]/70 dark:divide-[#232734]">
                    {operationalRows.map((req) => {
                      const keys = getProgramDropdownKeys(req.program);
                      const closed = isRequestClosed(req, config);
                      const opOption = findReintegroOption(
                        config.dropdowns[keys.operacion],
                        req.estadoOperacionId
                      );
                      const isConsolidated = consolidatedByRequestId.has(req.id);
                      const waUser = normalizeArgentineWhatsApp(req.telefono);
                      const promoAssist =
                        req.program === 'promo_duplica'
                          ? calculatePromoDuplicaAssist(
                              req.montoCompra,
                              req.porcentajeDescuento,
                              req.montoSolicitado,
                              config.topePromoDuplica
                            )
                          : null;
                      const comodinStatus =
                        req.program === 'comodin'
                          ? getComodinValidationStatus(req.correspondeId, config)
                          : null;
                      const tipoComodinLabel =
                        req.program === 'comodin' && req.tipoComodinId
                          ? findReintegroOption(config.dropdowns.tiposComodin, req.tipoComodinId)
                              ?.label || req.tipoComodinId
                          : '';

                      return (
                        <tr
                          key={req.id}
                          onClick={() => handleOpenDrawer(req)}
                          className={`cursor-pointer transition-colors odd:bg-white even:bg-[#F9FAFB] dark:odd:bg-[#141720] dark:even:bg-[#181C27] hover:bg-red-50/40 dark:hover:bg-red-950/15 ${
                            req.isUnread ? 'border-l-[3px] border-l-[#E52421]' : ''
                          }`}
                        >
                          {/* Fecha + Novedad */}
                          <td className="py-3 px-3.5 align-top whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              {req.isUnread && (
                                <span
                                  title="Solicitud nueva sin leer"
                                  className="px-1.5 py-0.5 rounded bg-[#E52421] text-white text-[10px] font-bold uppercase tracking-wide"
                                >
                                  Nueva
                                </span>
                              )}
                              <span className="text-xs font-medium text-[#101014] dark:text-[#F3F4F6] tabular-nums">
                                {req.fechaHoraSolicitud
                                  ? formatShortDateAr(req.fechaHoraSolicitud.slice(0, 10))
                                  : 'Sin fecha'}
                              </span>
                            </div>
                            {req.fechaHoraSolicitud && req.fechaHoraSolicitud.includes('T') && (
                              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums mt-0.5">
                                {req.fechaHoraSolicitud.slice(11, 16)} hs
                              </div>
                            )}
                          </td>

                          {/* Usuario / Empresa */}
                          <td className="py-3 px-3.5 align-top max-w-[220px]">
                            <div className="text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] truncate">
                              {req.nombreApellido || 'Sin nombre'}
                            </div>
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                              {req.dni ? `DNI ${req.dni}` : 'Sin DNI'}
                              {req.empresaNombre ? ` · ${req.empresaNombre}` : ''}
                            </div>
                            {tipoComodinLabel && (
                              <div className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-300 truncate mt-0.5">
                                Comodín: {tipoComodinLabel}
                              </div>
                            )}
                          </td>

                          {/* Comercio / Monto */}
                          <td className="py-3 px-3.5 align-top max-w-[200px]">
                            <div className="text-xs font-medium text-[#101014] dark:text-[#F3F4F6] truncate">
                              {req.comercio || 'Sin comercio'}
                            </div>
                            <div className="text-xs font-bold text-[#101014] dark:text-[#F3F4F6] tabular-nums mt-0.5">
                              {req.montoReintegrado !== null
                                ? formatArsAmount(req.montoReintegrado)
                                : req.program === 'comodin' && req.montoValidado !== null
                                  ? formatArsAmount(req.montoValidado)
                                  : formatArsAmount(req.montoSolicitado)}
                              {req.montoReintegrado !== null && (
                                <span className="ml-1 text-[10px] font-normal text-emerald-600 dark:text-emerald-400">
                                  (reint.)
                                </span>
                              )}
                            </div>
                            {promoAssist?.hasMismatchWarning && (
                              <div
                                title={`Calculado orientativo: ${formatArsAmount(promoAssist.suggestedReintegro)}`}
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 mt-0.5"
                              >
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                Dif. cálculo orientativo
                              </div>
                            )}
                          </td>

                          {/* Ticket digital OR Comodines ¿Corresponde? */}
                          <td className="py-3 px-3.5 align-top whitespace-nowrap">
                            {activeTab !== 'comodin' ? (
                              <InlineChipSelect
                                value={req.estadoTicketId}
                                options={config.dropdowns.estadoTicket}
                                allowEmpty
                                emptyLabel="Sin verificar"
                                ariaLabel="Estado del ticket digital"
                                onChange={(val) =>
                                  handleInlineFieldUpdate(
                                    req,
                                    'estadoTicketId',
                                    val,
                                    'Estado de ticket digital'
                                  )
                                }
                              />
                            ) : (
                              <div className="space-y-1">
                                <InlineChipSelect
                                  value={req.correspondeId || 'pendiente'}
                                  options={config.dropdowns.comodinCorresponde}
                                  ariaLabel="¿Corresponde comodín?"
                                  onChange={(val) =>
                                    handleInlineFieldUpdate(
                                      req,
                                      'correspondeId',
                                      val,
                                      '¿Corresponde comodín?'
                                    )
                                  }
                                />
                                {comodinStatus && (
                                  <div
                                    className={`text-[10px] font-semibold ${
                                      comodinStatus.code === 'habilitar'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : comodinStatus.code === 'no_corresponde'
                                          ? 'text-red-600 dark:text-red-400'
                                          : 'text-amber-600 dark:text-amber-400'
                                    }`}
                                  >
                                    {comodinStatus.label}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Revisión */}
                          <td className="py-3 px-3.5 align-top whitespace-nowrap">
                            <InlineChipSelect
                              value={req.estadoRevisionId}
                              options={config.dropdowns[keys.revision]}
                              ariaLabel="Estado de revisión"
                              onChange={(val) =>
                                handleInlineFieldUpdate(
                                  req,
                                  'estadoRevisionId',
                                  val,
                                  'Estado de revisión'
                                )
                              }
                            />
                          </td>

                          {/* Transferencia */}
                          <td className="py-3 px-3.5 align-top whitespace-nowrap">
                            <InlineChipSelect
                              value={req.transferenciaId}
                              options={config.dropdowns[keys.transferencia]}
                              ariaLabel="Transferencia realizada"
                              onChange={(val) =>
                                handleInlineFieldUpdate(
                                  req,
                                  'transferenciaId',
                                  val,
                                  'Transferencia realizada'
                                )
                              }
                            />
                          </td>

                          {/* Comprobante */}
                          <td className="py-3 px-3.5 align-top whitespace-nowrap">
                            <InlineChipSelect
                              value={req.controlComprobanteId}
                              options={config.dropdowns[keys.comprobante]}
                              ariaLabel="Control de comprobante"
                              onChange={(val) =>
                                handleInlineFieldUpdate(
                                  req,
                                  'controlComprobanteId',
                                  val,
                                  'Control de comprobante'
                                )
                              }
                            />
                          </td>

                          {/* Operación (read-only badge in table — cierre siempre manual desde ficha) */}
                          <td className="py-3 px-3.5 align-top whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <span
                                style={
                                  opOption
                                    ? {
                                        backgroundColor: opOption.bgColor,
                                        color: opOption.textColor,
                                      }
                                    : undefined
                                }
                                className="px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                {closed && <CheckCircle2 className="w-3 h-3" />}
                                {opOption?.label || (closed ? 'Cerrada' : 'Pendiente')}
                              </span>
                              {isConsolidated && (
                                <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  En consolidado
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Acciones */}
                          <td
                            className="py-3 px-3.5 align-top text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenDrawer(req)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#101014] dark:bg-white/10 hover:bg-[#E52421] text-white text-[11px] font-semibold cursor-pointer transition-colors"
                              >
                                Ficha
                              </button>

                              {waUser.valid && (
                                <a
                                  href={waUser.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`Abrir WhatsApp con ${req.nombreApellido}`}
                                  aria-label="WhatsApp usuario"
                                  className="p-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                </a>
                              )}

                              <button
                                type="button"
                                onClick={() => handleToggleUnread(req)}
                                title={
                                  req.isUnread
                                    ? 'Marcar como leída'
                                    : 'Marcar nuevamente como no leída'
                                }
                                aria-label={
                                  req.isUnread
                                    ? 'Marcar como leída'
                                    : 'Marcar nuevamente como no leída'
                                }
                                className="p-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] text-neutral-500 hover:text-[#101014] dark:hover:text-white hover:bg-[#F5F6F8] dark:hover:bg-[#1C202E] cursor-pointer"
                              >
                                {req.isUnread ? (
                                  <Eye className="w-3.5 h-3.5" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setTrashConfirmReq(req);
                                  setTrashReasonInput('');
                                }}
                                title="Enviar a papelera"
                                aria-label="Enviar a papelera"
                                className="p-1.5 rounded-lg border border-transparent text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ANALYTICS TABS: CONSOLIDADO / RESUMEN MENSUAL / RESUMEN GENERAL */}
      {(activeTab === 'consolidado' ||
        activeTab === 'resumen_mensual' ||
        activeTab === 'resumen_general') && (
        <ReintegrosAnalyticsTabs
          mode={activeTab}
          consolidated={consolidated}
          config={config}
          onOpenLinkedRequest={handleOpenLinkedRequestFromAnalytics}
          onDeleteHistoricalConsolidated={onDeleteConsolidated}
          onOpenExcelImportConsolidated={() => handleOpenImportForTab('consolidado')}
        />
      )}

      {/* CONFIGURATION TAB */}
      {activeTab === 'configuracion' && (
        <ReintegrosConfigPanel
          config={config}
          requests={requests}
          onSaveConfig={onSaveConfig}
        />
      )}

      {/* PAPELERA TAB */}
      {activeTab === 'papelera' && (
        <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#232734] rounded-2xl overflow-hidden">
          <div className="p-5 border-b border-[#E2E6EC] dark:border-[#232734] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#101014] dark:text-[#F3F4F6]">
                Papelera de solicitudes
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Los registros en papelera se excluyen de las tablas, contadores y resúmenes económicos, y conservan su identificador para evitar reimportaciones automáticas.
              </p>
            </div>
            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
              {trashedRequests.length}{' '}
              {trashedRequests.length === 1 ? 'registro en papelera' : 'registros en papelera'}
            </span>
          </div>

          {trashedRequests.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Archive className="w-8 h-8 text-neutral-300 dark:text-neutral-600 mx-auto" />
              <p className="text-sm font-semibold text-[#101014] dark:text-[#F3F4F6]">
                La papelera está vacía
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Cuando elimines una solicitud desde Magoya, Promo Duplica o Comodines aparecerá aquí para poder restaurarla o eliminarla definitivamente.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F5F6F8] dark:bg-[#191C26] border-b border-[#E2E6EC] dark:border-[#232734] text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    <th className="py-3 px-4">Programa</th>
                    <th className="py-3 px-4">Usuario / Comercio</th>
                    <th className="py-3 px-4">Monto</th>
                    <th className="py-3 px-4">Eliminada</th>
                    <th className="py-3 px-4">Motivo</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]/70 dark:divide-[#232734]">
                  {trashedRequests.map((req) => (
                    <tr
                      key={req.id}
                      className="odd:bg-white even:bg-[#F9FAFB] dark:odd:bg-[#141720] dark:even:bg-[#181C27]"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-neutral-100 dark:bg-[#232734] text-[#101014] dark:text-[#F3F4F6]">
                          {REINTEGRO_PROGRAM_META[req.program].label}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-xs font-semibold text-[#101014] dark:text-[#F3F4F6]">
                          {req.nombreApellido || 'Sin nombre'}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {req.comercio || 'Sin comercio'}
                          {req.dni ? ` · DNI ${req.dni}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] tabular-nums">
                        {formatArsAmount(req.montoReintegrado ?? req.montoSolicitado)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                        {req.deletedAt ? formatShortDateAr(req.deletedAt.slice(0, 10)) : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-neutral-600 dark:text-neutral-300 max-w-[260px] truncate">
                        {req.deleteReason || '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleRestoreFromTrash(req)}
                            className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Restaurar
                          </button>
                          <button
                            type="button"
                            onClick={() => setPermanentDeleteReq(req)}
                            className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Eliminar definitivamente
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* NEW REQUEST MODAL */}
      <ReintegroFormModal
        open={newModalOpen}
        defaultProgram={OPERATIONAL_TABS.includes(currentProgram) ? currentProgram : 'magoya'}
        companies={companies}
        existingRequests={requests}
        config={config}
        onClose={() => setNewModalOpen(false)}
        onCreate={(newReq) => {
          onUpsertRequest(newReq);
          setActiveTab(newReq.program);
          setNewModalOpen(false);
        }}
      />

      {/* INDIVIDUAL DETAIL DRAWER */}
      {selectedRequest && (
        <ReintegroDetailDrawer
          request={selectedRequest}
          allRequests={requests}
          linkedConsolidated={consolidatedByRequestId.get(selectedRequest.id)}
          companies={companies}
          config={config}
          onClose={() => setSelectedRequestId(null)}
          onSave={handleSaveFromDrawer}
          onConfirmManualClose={handleConfirmManualClose}
          onReopenRequest={handleReopenRequest}
          onMoveToTrash={handleMoveToTrash}
        />
      )}

      {/* EXCEL HISTORICAL IMPORT MODAL */}
      <ReintegrosExcelImportModal
        open={importModalState.open}
        defaultTarget={importModalState.target}
        existingRequests={requests}
        existingConsolidated={consolidated}
        config={config}
        onClose={() => setImportModalState((prev) => ({ ...prev, open: false }))}
        onImportRequests={onImportRequests}
        onImportConsolidated={onImportConsolidated}
      />

      {/* QUICK MOVE-TO-TRASH CONFIRMATION MODAL */}
      {trashConfirmReq && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#232734] rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                    Enviar solicitud a papelera
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {trashConfirmReq.nombreApellido} · {trashConfirmReq.comercio}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTrashConfirmReq(null)}
                className="p-1 text-neutral-400 hover:text-[#101014] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {consolidatedByRequestId.has(trashConfirmReq.id) && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Esta solicitud ya figura en el <strong>Registro consolidado</strong>. Al enviarla a la papelera se descontará automáticamente de los totales mensuales y anuales (si la restaurás, volverá a incorporarse).
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#101014] dark:text-[#F3F4F6]">
                Motivo (opcional)
              </label>
              <input
                type="text"
                value={trashReasonInput}
                onChange={(e) => setTrashReasonInput(e.target.value)}
                placeholder="Ej: Solicitud duplicada, cargada por error…"
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F9FAFB] dark:bg-[#101218] text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setTrashConfirmReq(null)}
                className="px-3.5 py-2 rounded-xl border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-neutral-700 dark:text-neutral-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  handleMoveToTrash(trashConfirmReq, trashReasonInput);
                  setTrashConfirmReq(null);
                }}
                className="px-4 py-2 rounded-xl bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-semibold cursor-pointer"
              >
                Mover a papelera
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PERMANENT DELETE DOUBLE CONFIRMATION MODAL */}
      {permanentDeleteReq && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141720] border border-red-200 dark:border-red-900/60 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                  ¿Eliminar definitivamente esta solicitud?
                </h3>
                <p className="text-xs text-neutral-600 dark:text-neutral-300">
                  Se borrará de forma irreversible el registro de{' '}
                  <strong>{permanentDeleteReq.nombreApellido || 'Sin nombre'}</strong> (
                  {REINTEGRO_PROGRAM_META[permanentDeleteReq.program].label}) de NEXUS.
                </p>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 pt-1">
                  Esta acción no elimina archivos ni respuestas originales almacenadas en Google Forms, Google Sheets o Google Drive.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPermanentDeleteReq(null)}
                className="px-3.5 py-2 rounded-xl border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-neutral-700 dark:text-neutral-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmPermanentDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Sí, eliminar definitivamente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
