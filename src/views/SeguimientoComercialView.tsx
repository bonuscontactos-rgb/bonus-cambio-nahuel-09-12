import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  Eye,
  Filter,
  History,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  Sliders,
  Users,
  X,
} from 'lucide-react';
import {
  COMPANY_STATUS_OPTIONS,
  type Company,
  type CompanyActivityRecord,
  type CompanyStatus,
  type TeamMember,
} from '../types';
import {
  canAccessCommercialModule,
  type CommercialDropdownConfig,
  type CommercialDropdownKey,
  type CommercialInteraction,
  type CommercialRecord,
} from '../types/commercial';
import { sanitizeFirestoreId } from '../utils/calculations';
import {
  addDaysToYmd,
  buildMergedCommercialRows,
  computeCommercialSummaryKpis,
  findOptionById,
  formatShortDateAr,
  getArgentinaNowDateTimeLocal,
  getArgentinaTodayYmd,
  getSafeExternalUrl,
  normalizeArgentineWhatsApp,
  type MergedCommercialRow,
} from '../utils/commercialHelpers';
import { CommercialCompanyModal } from '../components/CommercialCompanyModal';
import { CommercialDetailDrawer } from '../components/CommercialDetailDrawer';
import { CommercialConfigPanel } from '../components/CommercialConfigPanel';

type CommercialTab = 'prospectos' | 'historial' | 'resumen' | 'configuracion';
type FollowUpFilter = 'Todos' | 'Proximos' | 'Vencidos' | 'SinFecha';
type HistoryCategoryFilter = 'Todos' | 'Activa' | 'Rechazada' | 'Reabierta';
type QueryDateField =
  | 'fechaContactoInicial'
  | 'fechaUltimoContacto'
  | 'fechaProximoSeguimiento'
  | 'fechaCambioEstado';

interface SeguimientoComercialViewProps {
  companies: Company[];
  rubros: string[];
  records: CommercialRecord[];
  interactions: CommercialInteraction[];
  config: CommercialDropdownConfig;
  activeMember: TeamMember;
  onAddCompany: (company: Company) => void;
  onUpdateCompany: (company: Company) => void;
  onDeleteCompany: (companyId: string) => void;
  onAddCompanyActivity: (activity: CompanyActivityRecord) => void;
  onUpsertRecord: (record: CommercialRecord) => void;
  onArchiveRecord: (empresaId: string) => void;
  onAddInteraction: (interaction: CommercialInteraction) => void;
  onDeleteInteraction: (interactionId: string) => void;
  onSaveConfig: (
    nextConfig: CommercialDropdownConfig,
    reassignment?: {
      dropdownKey: CommercialDropdownKey;
      fromOptionId: string;
      toOptionId: string;
    }
  ) => void;
}

export const SeguimientoComercialView: React.FC<SeguimientoComercialViewProps> = ({
  companies,
  rubros,
  records,
  interactions,
  config,
  activeMember,
  onAddCompany,
  onUpdateCompany,
  onDeleteCompany,
  onAddCompanyActivity,
  onUpsertRecord,
  onArchiveRecord,
  onAddInteraction,
  onDeleteInteraction,
  onSaveConfig,
}) => {
  const [activeTab, setActiveTab] = useState<CommercialTab>('prospectos');
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  // Prospectos en gestión filters
  const [search, setSearch] = useState('');
  const [filterInteresado, setFilterInteresado] = useState('Todos');
  const [filterLlamada, setFilterLlamada] = useState('Todos');
  const [filterOrigen, setFilterOrigen] = useState('Todos');
  const [filterSeguimiento, setFilterSeguimiento] = useState<FollowUpFilter>('Todos');

  // Historial comercial filters
  const [historySearch, setHistorySearch] = useState('');
  const [historyCategory, setHistoryCategory] = useState<HistoryCategoryFilter>('Todos');

  // Resumen general — Custom query filters
  const [qEmpresa, setQEmpresa] = useState('');
  const [qInteresado, setQInteresado] = useState('Todos');
  const [qLlamada, setQLlamada] = useState('Todos');
  const [qEstadoGeneral, setQEstadoGeneral] = useState<'Todos' | CompanyStatus>('Todos');
  const [qOrigen, setQOrigen] = useState('Todos');
  const [qEvento, setQEvento] = useState('');
  const [qDateField, setQDateField] = useState<QueryDateField>('fechaUltimoContacto');
  const [qDateFrom, setQDateFrom] = useState('');
  const [qDateTo, setQDateTo] = useState('');

  // Pending confirmation for automatic conversion (Sí -> Activa) or rejection (No -> Prospecto rechazada)
  const [pendingAutomation, setPendingAutomation] = useState<{
    company: Company;
    record: CommercialRecord;
    nextInteresadoId: string;
    role: 'activate' | 'reject';
    optionLabel: string;
  } | null>(null);

  const todayYmd = useMemo(() => getArgentinaTodayYmd(), []);
  const upcomingCutoff = useMemo(() => addDaysToYmd(todayYmd, 7), [todayYmd]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 3800);
  };

  // Strict authorization guard inside view
  if (!canAccessCommercialModule(activeMember)) {
    return (
      <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-2xl p-6 text-sm text-red-800 dark:text-red-300 font-semibold">
        Acceso restringido. Seguimiento comercial solo está habilitado para Empresas (Miguel) y Panel
        General (Ramiro).
      </div>
    );
  }

  // Deduplicated single source of truth merging central `companies` + private `commercialRecords`
  const allManagedRows = useMemo(
    () => buildMergedCommercialRows(companies, records, interactions, config),
    [companies, records, interactions, config]
  );

  const kpis = useMemo(
    () => computeCommercialSummaryKpis(allManagedRows, config, todayYmd),
    [allManagedRows, config, todayYmd]
  );

  // Vista 1: Prospectos en gestión (estado === 'Prospecto')
  const prospectRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allManagedRows
      .filter((row) => row.company.estado === 'Prospecto')
      .filter((row) => {
        if (filterInteresado !== 'Todos' && row.record.interesadoId !== filterInteresado) {
          return false;
        }
        if (filterLlamada !== 'Todos' && row.record.estadoLlamadaId !== filterLlamada) {
          return false;
        }
        if (filterOrigen !== 'Todos' && row.record.origenContactoId !== filterOrigen) {
          return false;
        }
        if (filterSeguimiento === 'Vencidos') {
          if (!row.record.fechaProximoSeguimiento || row.record.fechaProximoSeguimiento >= todayYmd) {
            return false;
          }
        } else if (filterSeguimiento === 'Proximos') {
          if (
            !row.record.fechaProximoSeguimiento ||
            row.record.fechaProximoSeguimiento < todayYmd ||
            row.record.fechaProximoSeguimiento > upcomingCutoff
          ) {
            return false;
          }
        } else if (filterSeguimiento === 'SinFecha') {
          if (row.record.fechaProximoSeguimiento) return false;
        }

        if (!q) return true;
        return (
          row.company.nombre.toLowerCase().includes(q) ||
          (row.company.contactoPrincipal || '').toLowerCase().includes(q) ||
          (row.company.telefonoPrincipal || '').toLowerCase().includes(q) ||
          (row.record.segundoContacto || '').toLowerCase().includes(q) ||
          (row.record.eventoReferencia || '').toLowerCase().includes(q) ||
          (row.record.detalles || '').toLowerCase().includes(q) ||
          (row.company.localidad || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        // Prioritize overdue/soon follow-ups, then most recently updated
        const fa = a.record.fechaProximoSeguimiento || '9999-12-31';
        const fb = b.record.fechaProximoSeguimiento || '9999-12-31';
        if (fa !== fb) return fa.localeCompare(fb);
        return a.company.nombre.localeCompare(b.company.nombre);
      });
  }, [
    allManagedRows,
    search,
    filterInteresado,
    filterLlamada,
    filterOrigen,
    filterSeguimiento,
    todayYmd,
    upcomingCutoff,
  ]);

  // Vista 2: Historial comercial (empresas gestionadas en el CRM: activas, rechazadas, reabiertas o con gestiones)
  const historyRows = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return allManagedRows
      .filter((row) => {
        const isConverted = row.company.estado === 'Activa';
        const isRejected = row.company.estado === 'Prospecto rechazada';
        const isReopened = Boolean(row.record.reopenedAt);
        const hasHistory = row.hasPersistedRecord || row.interactionsCount > 0;
        if (!isConverted && !isRejected && !isReopened && !hasHistory) return false;

        if (historyCategory === 'Activa' && !isConverted) return false;
        if (historyCategory === 'Rechazada' && !isRejected) return false;
        if (historyCategory === 'Reabierta' && !isReopened) return false;

        if (!q) return true;
        return (
          row.company.nombre.toLowerCase().includes(q) ||
          (row.company.contactoPrincipal || '').toLowerCase().includes(q) ||
          (row.record.eventoReferencia || '').toLowerCase().includes(q) ||
          (row.record.detalles || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const da = a.record.fechaCambioEstado || a.record.fechaUltimoContacto || a.record.updatedAtIso || '';
        const db = b.record.fechaCambioEstado || b.record.fechaUltimoContacto || b.record.updatedAtIso || '';
        return db.localeCompare(da);
      });
  }, [allManagedRows, historySearch, historyCategory]);

  // Vista 3: Resumen general — Consulta personalizada
  const customQueryRows = useMemo(() => {
    const qEmp = qEmpresa.trim().toLowerCase();
    const qEv = qEvento.trim().toLowerCase();

    return allManagedRows.filter(({ company, record }) => {
      if (qEmp && !company.nombre.toLowerCase().includes(qEmp)) return false;
      if (qInteresado !== 'Todos' && record.interesadoId !== qInteresado) return false;
      if (qLlamada !== 'Todos' && record.estadoLlamadaId !== qLlamada) return false;
      if (qEstadoGeneral !== 'Todos' && company.estado !== qEstadoGeneral) return false;
      if (qOrigen !== 'Todos' && record.origenContactoId !== qOrigen) return false;
      if (qEv && !(record.eventoReferencia || '').toLowerCase().includes(qEv)) return false;

      if (qDateFrom || qDateTo) {
        const dateVal = (record[qDateField] || '').slice(0, 10);
        if (!dateVal) return false;
        if (qDateFrom && dateVal < qDateFrom) return false;
        if (qDateTo && dateVal > qDateTo) return false;
      }

      return true;
    });
  }, [
    allManagedRows,
    qEmpresa,
    qInteresado,
    qLlamada,
    qEstadoGeneral,
    qOrigen,
    qEvento,
    qDateField,
    qDateFrom,
    qDateTo,
  ]);

  const selectedRow: MergedCommercialRow | null = useMemo(() => {
    if (!selectedCompanyId) return null;
    return allManagedRows.find((r) => r.company.id === selectedCompanyId) || null;
  }, [allManagedRows, selectedCompanyId]);

  // Handlers
  const applyInteresadoChangeDirectly = (
    company: Company,
    record: CommercialRecord,
    nextInteresadoId: string
  ) => {
    const nowIso = new Date().toISOString();
    const updatedRecord: CommercialRecord = {
      ...record,
      id: company.id,
      empresaId: company.id,
      interesadoId: nextInteresadoId,
      hasCommercialTracking: true,
      archivedFromTracking: false,
      createdAtIso: record.createdAtIso || nowIso,
      updatedAtIso: nowIso,
    };
    onUpsertRecord(updatedRecord);
    const optLabel = findOptionById(config.interesado, nextInteresadoId)?.label || nextInteresadoId;
    showToast(`${company.nombre}: situación comercial actualizada a "${optLabel}".`);
  };

  const handleRequestInteresadoChange = (
    company: Company,
    record: CommercialRecord,
    nextInteresadoId: string
  ) => {
    const nextOption = findOptionById(config.interesado, nextInteresadoId);
    if (
      nextOption &&
      (nextOption.automationRole === 'activate' || nextOption.automationRole === 'reject')
    ) {
      setPendingAutomation({
        company,
        record,
        nextInteresadoId,
        role: nextOption.automationRole,
        optionLabel: nextOption.label,
      });
      return;
    }

    applyInteresadoChangeDirectly(company, record, nextInteresadoId);
  };

  const handleConfirmAutomation = () => {
    if (!pendingAutomation) return;
    const { company, record, nextInteresadoId, role, optionLabel } = pendingAutomation;
    const nowIso = new Date().toISOString();
    const today = getArgentinaTodayYmd();
    const nowLocal = getArgentinaNowDateTimeLocal();
    const prevEstado = company.estado;
    const nextEstado: CompanyStatus = role === 'activate' ? 'Activa' : 'Prospecto rechazada';

    // 1. Update central Company status
    onUpdateCompany({
      ...company,
      estado: nextEstado,
    });

    // 2. Update 1:1 CommercialRecord preserving all contacts, links, details & history
    onUpsertRecord({
      ...record,
      id: company.id,
      empresaId: company.id,
      interesadoId: nextInteresadoId,
      fechaCambioEstado: today,
      ultimoUsuarioCambioEstado: activeMember,
      hasCommercialTracking: true,
      archivedFromTracking: false,
      createdAtIso: record.createdAtIso || nowIso,
      updatedAtIso: nowIso,
    });

    // 3. Log automatic entry in private Commercial Interaction history
    onAddInteraction({
      id: sanitizeFirestoreId('cint'),
      empresaId: company.id,
      fechaHora: nowLocal,
      usuario: activeMember === 'Ramiro' ? 'Ramiro' : 'Miguel',
      tipoInteraccionId: config.tipoInteraccion[0]?.id || 'otros',
      personaContactada: company.contactoPrincipal || '',
      comentario:
        role === 'activate'
          ? `Interesado marcado como "${optionLabel}". Empresa convertida automáticamente en Cliente activo (Activa) por ${activeMember}.`
          : `Interesado marcado como "${optionLabel}". Empresa clasificada automáticamente como Prospecto rechazada por ${activeMember}.`,
      esContactoEfectivo: false,
      esCambioEstado: true,
    });

    // 4. Log in central Company Activity history (without leaking private commercial notes!)
    onAddCompanyActivity({
      id: sanitizeFirestoreId('act'),
      empresaId: company.id,
      empresaNombre: company.nombre,
      tipo: role === 'activate' ? 'Paso a Activa' : 'Cambio de estado',
      fecha: today,
      detalle:
        role === 'activate'
          ? `Incorporada a Clientes Activos desde Seguimiento comercial (${activeMember}).`
          : `Clasificada como Prospecto rechazada desde Seguimiento comercial (${activeMember}).`,
      estadoAnterior: prevEstado,
      estadoNuevo: nextEstado,
    });

    showToast(
      role === 'activate'
        ? `${company.nombre} pasó a Clientes Activos y se conserva en Historial comercial.`
        : `${company.nombre} pasó a Prospectos rechazados y se conserva en Historial comercial.`
    );
    setPendingAutomation(null);
  };

  const handleChangeCallStatus = (
    company: Company,
    record: CommercialRecord,
    nextCallId: string
  ) => {
    // Strictly independent: NEVER modifies `interesadoId` or `company.estado`!
    const nowIso = new Date().toISOString();
    onUpsertRecord({
      ...record,
      id: company.id,
      empresaId: company.id,
      estadoLlamadaId: nextCallId,
      hasCommercialTracking: true,
      archivedFromTracking: false,
      createdAtIso: record.createdAtIso || nowIso,
      updatedAtIso: nowIso,
    });
  };

  const handleCreateProspect = ({
    company,
    record,
    requestedInteresadoId,
  }: {
    company: Company;
    record: CommercialRecord;
    requestedInteresadoId: string;
  }) => {
    onAddCompany(company);
    onUpsertRecord(record);

    const reqOpt = findOptionById(config.interesado, requestedInteresadoId);
    if (reqOpt && (reqOpt.automationRole === 'activate' || reqOpt.automationRole === 'reject')) {
      setPendingAutomation({
        company,
        record,
        nextInteresadoId: requestedInteresadoId,
        role: reqOpt.automationRole,
        optionLabel: reqOpt.label,
      });
    } else {
      showToast(`${company.nombre} creada como prospecto en Empresas y Seguimiento comercial.`);
    }
  };

  const handleReopenFollowUp = (company: Company, record: CommercialRecord) => {
    const today = getArgentinaTodayYmd();
    const nowIso = new Date().toISOString();
    const nowLocal = getArgentinaNowDateTimeLocal();
    const prevEstado = company.estado;

    const revisionOptId =
      config.interesado.find((o) => o.id === 'en_revision')?.id ||
      config.interesado.find(
        (o) => o.active && o.automationRole !== 'activate' && o.automationRole !== 'reject'
      )?.id ||
      'en_revision';

    onUpdateCompany({
      ...company,
      estado: 'Prospecto',
    });

    onUpsertRecord({
      ...record,
      id: company.id,
      empresaId: company.id,
      interesadoId: revisionOptId,
      fechaCambioEstado: today,
      ultimoUsuarioCambioEstado: activeMember,
      reopenedAt: today,
      hasCommercialTracking: true,
      archivedFromTracking: false,
      createdAtIso: record.createdAtIso || nowIso,
      updatedAtIso: nowIso,
    });

    onAddInteraction({
      id: sanitizeFirestoreId('cint'),
      empresaId: company.id,
      fechaHora: nowLocal,
      usuario: activeMember === 'Ramiro' ? 'Ramiro' : 'Miguel',
      tipoInteraccionId: config.tipoInteraccion[0]?.id || 'otros',
      personaContactada: company.contactoPrincipal || '',
      comentario: `Seguimiento comercial reabierto por ${activeMember}. La empresa vuelve a Prospectos en gestión conservando el historial anterior.`,
      esContactoEfectivo: false,
      esCambioEstado: true,
    });

    onAddCompanyActivity({
      id: sanitizeFirestoreId('act'),
      empresaId: company.id,
      empresaNombre: company.nombre,
      tipo: 'Cambio de estado',
      fecha: today,
      detalle: `Seguimiento comercial reabierto (${activeMember}): volvió a Prospecto.`,
      estadoAnterior: prevEstado,
      estadoNuevo: 'Prospecto',
    });

    showToast(`Seguimiento reabierto para ${company.nombre}. Ya figura en Prospectos en gestión.`);
  };

  const handleDrawerAddInteraction = (
    interaction: CommercialInteraction,
    updateLastContactDate?: string
  ) => {
    onAddInteraction(interaction);
    const targetRow = allManagedRows.find((r) => r.company.id === interaction.empresaId);
    if (targetRow) {
      const nowIso = new Date().toISOString();
      onUpsertRecord({
        ...targetRow.record,
        id: targetRow.company.id,
        empresaId: targetRow.company.id,
        fechaUltimoContacto: updateLastContactDate || targetRow.record.fechaUltimoContacto,
        hasCommercialTracking: true,
        archivedFromTracking: false,
        createdAtIso: targetRow.record.createdAtIso || nowIso,
        updatedAtIso: nowIso,
      });
    }
    showToast(
      interaction.esContactoEfectivo
        ? 'Gestión registrada y fecha de último contacto actualizada.'
        : 'Intento sin respuesta registrado en el historial.'
    );
  };

  const clearCustomQueryFilters = () => {
    setQEmpresa('');
    setQInteresado('Todos');
    setQLlamada('Todos');
    setQEstadoGeneral('Todos');
    setQOrigen('Todos');
    setQEvento('');
    setQDateField('fechaUltimoContacto');
    setQDateFrom('');
    setQDateTo('');
  };

  const kpiCards: Array<{ label: string; value: number; accent?: string }> = [
    { label: 'Total empresas gestionadas', value: kpis.totalGestionadas },
    { label: 'Prospectos pendientes', value: kpis.prospectosPendientes, accent: 'text-amber-600 dark:text-amber-400' },
    { label: 'Interesados: Sí', value: kpis.interesadoSi, accent: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Interesados: No', value: kpis.interesadoNo, accent: 'text-red-600 dark:text-red-400' },
    { label: 'En revisión', value: kpis.enRevision, accent: 'text-amber-600 dark:text-amber-400' },
    { label: 'Sin retorno', value: kpis.sinRetorno, accent: 'text-neutral-600 dark:text-neutral-400' },
    { label: 'Se encarga Ramiro', value: kpis.seEncargaRamiro, accent: 'text-blue-600 dark:text-blue-400' },
    { label: 'Llamadas pendientes', value: kpis.llamadasPendientes, accent: 'text-amber-600 dark:text-amber-400' },
    { label: 'Llamadas realizadas', value: kpis.llamadasRealizadas, accent: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'No contesta / Corta', value: kpis.noContesta, accent: 'text-red-600 dark:text-red-400' },
    { label: 'Convertidas en clientes activos', value: kpis.convertidasActivas, accent: 'text-emerald-700 dark:text-emerald-400' },
    { label: 'Prospectos rechazados', value: kpis.prospectosRechazados, accent: 'text-red-700 dark:text-red-400' },
    { label: 'Seguimientos próximos (7d)', value: kpis.seguimientosProximos, accent: 'text-sky-600 dark:text-sky-400' },
    { label: 'Seguimientos vencidos', value: kpis.seguimientosVencidos, accent: 'text-[#E52421]' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">
            CRM de Prospección y Gestión Comercial · Sincronizado con la base central de Empresas
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#101014] dark:text-[#F3F4F6] tracking-tight">
            Seguimiento comercial
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setNewModalOpen(true)}
          className="px-4 py-2.5 bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap self-start md:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Nueva empresa prospecto</span>
        </button>
      </div>

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Primary Section Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E6EC] dark:border-[#262A36] pb-3.5">
        <button
          type="button"
          onClick={() => setActiveTab('prospectos')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'prospectos'
              ? 'bg-[#101014] dark:bg-white text-white dark:text-[#101014]'
              : 'bg-[#F5F6F8] dark:bg-[#14161D] text-neutral-600 dark:text-neutral-300 border border-[#E2E6EC] dark:border-[#262A36] hover:border-[#101014]'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Prospectos en gestión ({kpis.prospectosPendientes})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('historial')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'historial'
              ? 'bg-[#101014] dark:bg-white text-white dark:text-[#101014]'
              : 'bg-[#F5F6F8] dark:bg-[#14161D] text-neutral-600 dark:text-neutral-300 border border-[#E2E6EC] dark:border-[#262A36] hover:border-[#101014]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Historial comercial ({historyRows.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('resumen')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'resumen'
              ? 'bg-[#E52421] text-white'
              : 'bg-[#F5F6F8] dark:bg-[#14161D] text-neutral-600 dark:text-neutral-300 border border-[#E2E6EC] dark:border-[#262A36] hover:border-[#E52421]/60'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>Resumen general</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('configuracion')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'configuracion'
              ? 'bg-[#101014] dark:bg-white text-white dark:text-[#101014]'
              : 'bg-[#F5F6F8] dark:bg-[#14161D] text-neutral-600 dark:text-neutral-300 border border-[#E2E6EC] dark:border-[#262A36] hover:border-[#101014]'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Configuración</span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* VISTA 1: PROSPECTOS EN GESTIÓN                                    */}
      {/* ================================================================= */}
      {activeTab === 'prospectos' && (
        <div className="space-y-4">
          {/* Search & Combinable Filters */}
          <div className="bg-[#F5F6F8] dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-xl p-3.5 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar empresa, contacto, teléfono, evento o detalle..."
                className="w-full pl-8 pr-3 py-2 bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:border-[#E52421]"
              />
            </div>

            <select
              aria-label="Filtrar por Interesado"
              value={filterInteresado}
              onChange={(e) => setFilterInteresado(e.target.value)}
              className="px-3 py-2 bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-medium text-[#101014] dark:text-[#F3F4F6]"
            >
              <option value="Todos">Interesado: Todos</option>
              {config.interesado.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por Estado de llamada"
              value={filterLlamada}
              onChange={(e) => setFilterLlamada(e.target.value)}
              className="px-3 py-2 bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-medium text-[#101014] dark:text-[#F3F4F6]"
            >
              <option value="Todos">Llamada: Todas</option>
              {config.estadoLlamada.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por Origen del contacto"
              value={filterOrigen}
              onChange={(e) => setFilterOrigen(e.target.value)}
              className="px-3 py-2 bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-medium text-[#101014] dark:text-[#F3F4F6]"
            >
              <option value="Todos">Origen: Todos</option>
              {config.origenContacto.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por Seguimiento"
              value={filterSeguimiento}
              onChange={(e) => setFilterSeguimiento(e.target.value as FollowUpFilter)}
              className="px-3 py-2 bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-medium text-[#101014] dark:text-[#F3F4F6]"
            >
              <option value="Todos">Seguimiento: Todos</option>
              <option value="Vencidos">Vencidos ({kpis.seguimientosVencidos})</option>
              <option value="Proximos">Próximos 7 días ({kpis.seguimientosProximos})</option>
              <option value="SinFecha">Sin fecha cargada</option>
            </select>
          </div>

          {/* Spreadsheet-style CRM Table with alternating zebra rows */}
          <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[980px]">
                <thead>
                  <tr className="bg-[#F5F6F8] dark:bg-[#1A1D26] border-b border-[#E2E6EC] dark:border-[#262A36] text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    <th className="px-4 py-3">Empresa</th>
                    <th className="px-3 py-3">Propuesta</th>
                    <th className="px-3 py-3">Interesado</th>
                    <th className="px-3 py-3">Estado de llamada</th>
                    <th className="px-3 py-3">Contacto principal</th>
                    <th className="px-3 py-3">Próximo seguimiento</th>
                    <th className="px-3 py-3">Origen</th>
                    <th className="px-3 py-3 text-right">Ficha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]/70 dark:divide-[#262A36]/80 text-xs">
                  {prospectRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-12 text-center text-neutral-500 dark:text-neutral-400">
                        No hay empresas prospecto para los filtros seleccionados. Usá{' '}
                        <strong className="text-[#101014] dark:text-white">
                          Nueva empresa prospecto
                        </strong>{' '}
                        o cargá prospectos desde Empresas para comenzar el seguimiento.
                      </td>
                    </tr>
                  ) : (
                    prospectRows.map(({ company, record, interactionsCount }) => {
                      const intOpt = findOptionById(config.interesado, record.interesadoId);
                      const callOpt = findOptionById(config.estadoLlamada, record.estadoLlamadaId);
                      const origOpt = findOptionById(config.origenContacto, record.origenContactoId);
                      const primaryWa = normalizeArgentineWhatsApp(company.telefonoPrincipal);
                      const safeUrl = getSafeExternalUrl(company.linkPropuesta);

                      const isOverdue = Boolean(
                        record.fechaProximoSeguimiento && record.fechaProximoSeguimiento < todayYmd
                      );
                      const isSoon = Boolean(
                        record.fechaProximoSeguimiento &&
                          record.fechaProximoSeguimiento >= todayYmd &&
                          record.fechaProximoSeguimiento <= upcomingCutoff
                      );

                      const activeIntOptions = config.interesado.filter(
                        (o) => o.active || o.id === record.interesadoId
                      );
                      const activeCallOptions = config.estadoLlamada.filter(
                        (o) => o.active || o.id === record.estadoLlamadaId
                      );

                      return (
                        <tr
                          key={company.id}
                          className="odd:bg-white even:bg-[#F7F8FA] dark:odd:bg-[#14161D] dark:even:bg-[#191D28] hover:bg-[#EEF2F7]/70 dark:hover:bg-[#1F2433] transition-colors"
                        >
                          <td className="px-4 py-3 max-w-[230px]">
                            <button
                              type="button"
                              onClick={() => setSelectedCompanyId(company.id)}
                              className="text-left group cursor-pointer block w-full"
                            >
                              <div className="font-bold text-[#101014] dark:text-[#F3F4F6] group-hover:text-[#E52421] transition-colors truncate">
                                {company.nombre}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                <span className="truncate">{company.localidad}</span>
                                {record.eventoReferencia && (
                                  <span className="truncate">· {record.eventoReferencia}</span>
                                )}
                                {record.reopenedAt && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-semibold text-[10px]">
                                    Reabierta
                                  </span>
                                )}
                                {interactionsCount > 0 && (
                                  <span className="font-mono text-[10px] text-neutral-400">
                                    ({interactionsCount} gest.)
                                  </span>
                                )}
                              </div>
                            </button>
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            {safeUrl ? (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-[11px] font-semibold hover:opacity-85"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Ver link</span>
                              </a>
                            ) : (
                              <span className="text-neutral-400">—</span>
                            )}
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            <select
                              aria-label={`Interesado para ${company.nombre}`}
                              value={record.interesadoId}
                              onChange={(e) =>
                                handleRequestInteresadoChange(company, record, e.target.value)
                              }
                              className="px-2.5 py-1 rounded-full text-[11px] font-bold border border-black/10 focus:outline-none cursor-pointer"
                              style={{
                                backgroundColor: intOpt?.bgColor || '#FEF3C7',
                                color: intOpt?.textColor || '#92400E',
                              }}
                            >
                              {activeIntOptions.map((opt) => (
                                <option
                                  key={opt.id}
                                  value={opt.id}
                                  className="bg-white text-[#101014]"
                                >
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            <select
                              aria-label={`Estado de llamada para ${company.nombre}`}
                              value={record.estadoLlamadaId}
                              onChange={(e) =>
                                handleChangeCallStatus(company, record, e.target.value)
                              }
                              className="px-2.5 py-1 rounded-full text-[11px] font-bold border border-black/10 focus:outline-none cursor-pointer"
                              style={{
                                backgroundColor: callOpt?.bgColor || '#FEF3C7',
                                color: callOpt?.textColor || '#92400E',
                              }}
                            >
                              {activeCallOptions.map((opt) => (
                                <option
                                  key={opt.id}
                                  value={opt.id}
                                  className="bg-white text-[#101014]"
                                >
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="px-3 py-3">
                            <div className="flex items-center justify-between gap-2 min-w-[170px]">
                              <div className="min-w-0">
                                <div className="font-semibold text-[#101014] dark:text-[#F3F4F6] truncate">
                                  {company.contactoPrincipal || (
                                    <span className="text-neutral-400 font-normal">Sin contacto</span>
                                  )}
                                </div>
                                <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate">
                                  {company.telefonoPrincipal || '—'}
                                </div>
                              </div>
                              {primaryWa.valid ? (
                                <a
                                  href={primaryWa.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`Abrir WhatsApp (${primaryWa.displayNormalized})`}
                                  className="p-1.5 rounded-lg bg-[#25D366] hover:bg-[#1FB858] text-white shrink-0"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  disabled
                                  title="Número inválido o sin cargar"
                                  className="p-1.5 rounded-lg bg-neutral-200 dark:bg-[#242836] text-neutral-400 shrink-0 cursor-not-allowed"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            {record.fechaProximoSeguimiento ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold ${
                                  isOverdue
                                    ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                                    : isSoon
                                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                      : 'text-neutral-600 dark:text-neutral-300'
                                }`}
                              >
                                {formatShortDateAr(record.fechaProximoSeguimiento)}
                                {isOverdue && ' · Vencido'}
                              </span>
                            ) : (
                              <span className="text-neutral-400">—</span>
                            )}
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                              style={{
                                backgroundColor: origOpt?.bgColor || '#E5E7EB',
                                color: origOpt?.textColor || '#374151',
                              }}
                            >
                              {origOpt?.label || record.origenContactoId}
                            </span>
                          </td>

                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedCompanyId(company.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1E222E] border border-[#E2E6EC] dark:border-[#2B3040] hover:border-[#101014] dark:hover:border-neutral-400 text-[#101014] dark:text-[#F3F4F6] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Abrir</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VISTA 2: HISTORIAL COMERCIAL                                      */}
      {/* ================================================================= */}
      {activeTab === 'historial' && (
        <div className="space-y-4">
          <div className="bg-[#F5F6F8] dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'Todos', label: 'Todos' },
                  { id: 'Activa', label: `Clientes activos (${kpis.convertidasActivas})` },
                  { id: 'Rechazada', label: `Rechazados (${kpis.prospectosRechazados})` },
                  { id: 'Reabierta', label: 'Reabiertos' },
                ] as Array<{ id: HistoryCategoryFilter; label: string }>
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setHistoryCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    historyCategory === cat.id
                      ? 'bg-[#101014] dark:bg-white text-white dark:text-[#101014]'
                      : 'bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[230px]">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Buscar en historial comercial..."
                className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="bg-[#F5F6F8] dark:bg-[#1A1D26] border-b border-[#E2E6EC] dark:border-[#262A36] text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    <th className="px-4 py-3">Empresa</th>
                    <th className="px-3 py-3">Estado en Empresas</th>
                    <th className="px-3 py-3">Interesado</th>
                    <th className="px-3 py-3">Estado llamada</th>
                    <th className="px-3 py-3">Último contacto</th>
                    <th className="px-3 py-3">Cambio de estado</th>
                    <th className="px-3 py-3">Gestiones</th>
                    <th className="px-3 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]/70 dark:divide-[#262A36]/80 text-xs">
                  {historyRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-12 text-center text-neutral-500 dark:text-neutral-400">
                        Sin registros coincidentes en el historial comercial.
                      </td>
                    </tr>
                  ) : (
                    historyRows.map(({ company, record, interactionsCount }) => {
                      const intOpt = findOptionById(config.interesado, record.interesadoId);
                      const callOpt = findOptionById(config.estadoLlamada, record.estadoLlamadaId);
                      return (
                        <tr
                          key={company.id}
                          className="odd:bg-white even:bg-[#F7F8FA] dark:odd:bg-[#14161D] dark:even:bg-[#191D28] hover:bg-[#EEF2F7]/70 dark:hover:bg-[#1F2433]"
                        >
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => setSelectedCompanyId(company.id)}
                              className="text-left font-bold text-[#101014] dark:text-[#F3F4F6] hover:text-[#E52421] cursor-pointer"
                            >
                              {company.nombre}
                            </button>
                            {record.reopenedAt && (
                              <span className="ml-2 px-1.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                                Reabierta
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                company.estado === 'Activa'
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                  : company.estado === 'Prospecto rechazada'
                                    ? 'bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300'
                                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {company.estado}
                            </span>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                              style={{
                                backgroundColor: intOpt?.bgColor || '#E5E7EB',
                                color: intOpt?.textColor || '#374151',
                              }}
                            >
                              {intOpt?.label || record.interesadoId}
                            </span>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                              style={{
                                backgroundColor: callOpt?.bgColor || '#E5E7EB',
                                color: callOpt?.textColor || '#374151',
                              }}
                            >
                              {callOpt?.label || record.estadoLlamadaId}
                            </span>
                          </td>
                          <td className="px-3 py-3 font-mono text-[11px] text-neutral-600 dark:text-neutral-300">
                            {formatShortDateAr(record.fechaUltimoContacto)}
                          </td>
                          <td className="px-3 py-3 font-mono text-[11px] text-neutral-600 dark:text-neutral-300">
                            {record.fechaCambioEstado
                              ? `${formatShortDateAr(record.fechaCambioEstado)}${record.ultimoUsuarioCambioEstado ? ` (${record.ultimoUsuarioCambioEstado})` : ''}`
                              : '—'}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs font-bold text-[#101014] dark:text-[#F3F4F6]">
                            {interactionsCount}
                          </td>
                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {company.estado === 'Prospecto rechazada' && (
                                <button
                                  type="button"
                                  onClick={() => handleReopenFollowUp(company, record)}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 hover:bg-amber-200 dark:hover:bg-amber-900/60 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Reabrir seguimiento</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedCompanyId(company.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#F5F6F8] dark:bg-[#1E222E] border border-[#E2E6EC] dark:border-[#2B3040] text-[#101014] dark:text-[#F3F4F6] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Ficha</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VISTA 3: RESUMEN GENERAL (CUADRO 1 KPIs + CUADRO 2 CONSULTA)      */}
      {/* ================================================================= */}
      {activeTab === 'resumen' && (
        <div className="space-y-6">
          {/* Cuadro 1: Indicadores cuantitativos (deduplicados) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#E52421]" />
                <span>Indicadores generales de gestión comercial</span>
              </h2>
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Cada empresa se contabiliza una sola vez por indicador
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
              {kpiCards.map((card) => (
                <div
                  key={card.label}
                  className="bg-[#F8F6F4] dark:bg-[#14161D] border border-[#E6E2DC] dark:border-[#262A36] rounded-xl p-3.5 flex flex-col justify-between"
                >
                  <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 leading-snug">
                    {card.label}
                  </span>
                  <span
                    className={`text-2xl font-bold font-mono tabular-nums mt-2 ${
                      card.accent || 'text-[#101014] dark:text-[#F3F4F6]'
                    }`}
                  >
                    {card.value}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Cuadro 2: Consulta personalizada con filtros combinables */}
          <section className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6] flex items-center gap-2">
                  <Filter className="w-4 h-4 text-[#E52421]" />
                  <span>Consulta personalizada ({customQueryRows.length} coincidencias)</span>
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Combiná filtros libremente. Si dejás las fechas vacías, se consulta el histórico
                  completo.
                </p>
              </div>
              <button
                type="button"
                onClick={clearCustomQueryFilters}
                className="px-3 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:border-[#101014] cursor-pointer"
              >
                Limpiar filtros
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#F5F6F8] dark:bg-[#1A1D26] p-4 rounded-xl border border-[#E2E6EC] dark:border-[#262A36]">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                  Empresa
                </label>
                <input
                  type="text"
                  value={qEmpresa}
                  onChange={(e) => setQEmpresa(e.target.value)}
                  placeholder="Filtrar por nombre..."
                  className="w-full px-3 py-1.5 bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                  Interesado
                </label>
                <select
                  value={qInteresado}
                  onChange={(e) => setQInteresado(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                >
                  <option value="Todos">Todos</option>
                  {config.interesado.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                  Estado de llamada
                </label>
                <select
                  value={qLlamada}
                  onChange={(e) => setQLlamada(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                >
                  <option value="Todos">Todos</option>
                  {config.estadoLlamada.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                  Estado general de la empresa
                </label>
                <select
                  value={qEstadoGeneral}
                  onChange={(e) => setQEstadoGeneral(e.target.value as 'Todos' | CompanyStatus)}
                  className="w-full px-3 py-1.5 bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                >
                  <option value="Todos">Todos los estados</option>
                  {COMPANY_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                  Origen del contacto
                </label>
                <select
                  value={qOrigen}
                  onChange={(e) => setQOrigen(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                >
                  <option value="Todos">Todos</option>
                  {config.origenContacto.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                  Evento o referencia
                </label>
                <input
                  type="text"
                  value={qEvento}
                  onChange={(e) => setQEvento(e.target.value)}
                  placeholder="Ronda, evento, referente..."
                  className="w-full px-3 py-1.5 bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                  Tipo de fecha a filtrar
                </label>
                <select
                  value={qDateField}
                  onChange={(e) => setQDateField(e.target.value as QueryDateField)}
                  className="w-full px-3 py-1.5 bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                >
                  <option value="fechaContactoInicial">Fecha de contacto inicial</option>
                  <option value="fechaUltimoContacto">Fecha de último contacto</option>
                  <option value="fechaProximoSeguimiento">Fecha de próximo seguimiento</option>
                  <option value="fechaCambioEstado">Fecha de cambio de estado comercial</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                    Desde
                  </label>
                  <input
                    type="date"
                    value={qDateFrom}
                    onChange={(e) => setQDateFrom(e.target.value)}
                    className="w-full px-2 py-1.5 bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-[11px] font-mono text-[#101014] dark:text-[#F3F4F6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                    Hasta
                  </label>
                  <input
                    type="date"
                    value={qDateTo}
                    onChange={(e) => setQDateTo(e.target.value)}
                    className="w-full px-2 py-1.5 bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-[11px] font-mono text-[#101014] dark:text-[#F3F4F6]"
                  />
                </div>
              </div>
            </div>

            {/* Dynamic Results Table */}
            <div className="overflow-x-auto border border-[#E2E6EC] dark:border-[#262A36] rounded-xl">
              <table className="w-full text-left border-collapse min-w-[960px]">
                <thead>
                  <tr className="bg-[#F5F6F8] dark:bg-[#1A1D26] border-b border-[#E2E6EC] dark:border-[#262A36] text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    <th className="px-4 py-2.5">Empresa</th>
                    <th className="px-3 py-2.5">Interesado</th>
                    <th className="px-3 py-2.5">Estado de llamada</th>
                    <th className="px-3 py-2.5">Persona de contacto</th>
                    <th className="px-3 py-2.5">Origen del contacto</th>
                    <th className="px-3 py-2.5">Último contacto</th>
                    <th className="px-3 py-2.5">Próximo seguimiento</th>
                    <th className="px-3 py-2.5">Detalles</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]/70 dark:divide-[#262A36]/80 text-xs">
                  {customQueryRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-neutral-500 dark:text-neutral-400">
                        No se encontraron empresas con los filtros aplicados.
                      </td>
                    </tr>
                  ) : (
                    customQueryRows.map(({ company, record }) => {
                      const intOpt = findOptionById(config.interesado, record.interesadoId);
                      const callOpt = findOptionById(config.estadoLlamada, record.estadoLlamadaId);
                      const origOpt = findOptionById(config.origenContacto, record.origenContactoId);
                      return (
                        <tr
                          key={company.id}
                          onClick={() => setSelectedCompanyId(company.id)}
                          className="odd:bg-white even:bg-[#F7F8FA] dark:odd:bg-[#14161D] dark:even:bg-[#191D28] hover:bg-[#EEF2F7]/80 dark:hover:bg-[#1F2433] cursor-pointer transition-colors"
                        >
                          <td className="px-4 py-2.5 font-bold text-[#101014] dark:text-[#F3F4F6]">
                            <div>{company.nombre}</div>
                            <div className="text-[10px] font-normal text-neutral-500">
                              {company.estado}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                              style={{
                                backgroundColor: intOpt?.bgColor || '#E5E7EB',
                                color: intOpt?.textColor || '#374151',
                              }}
                            >
                              {intOpt?.label || record.interesadoId}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                              style={{
                                backgroundColor: callOpt?.bgColor || '#E5E7EB',
                                color: callOpt?.textColor || '#374151',
                              }}
                            >
                              {callOpt?.label || record.estadoLlamadaId}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            {company.contactoPrincipal || (
                              <span className="text-neutral-400">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                              style={{
                                backgroundColor: origOpt?.bgColor || '#E5E7EB',
                                color: origOpt?.textColor || '#374151',
                              }}
                            >
                              {origOpt?.label || record.origenContactoId}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px]">
                            {formatShortDateAr(record.fechaUltimoContacto)}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px]">
                            {formatShortDateAr(record.fechaProximoSeguimiento)}
                          </td>
                          <td className="px-3 py-2.5 max-w-[260px] truncate text-neutral-600 dark:text-neutral-300">
                            {record.detalles || '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* VISTA 4: CONFIGURACIÓN DE DESPLEGABLES                            */}
      {/* ================================================================= */}
      {activeTab === 'configuracion' && (
        <CommercialConfigPanel
          config={config}
          records={records}
          interactions={interactions}
          onSaveConfig={onSaveConfig}
        />
      )}

      {/* Modal: Nueva empresa prospecto */}
      <CommercialCompanyModal
        open={newModalOpen}
        config={config}
        rubros={rubros}
        onClose={() => setNewModalOpen(false)}
        onCreateProspect={handleCreateProspect}
      />

      {/* Drawer: Ficha individual de empresa */}
      {selectedRow && (
        <CommercialDetailDrawer
          company={selectedRow.company}
          record={selectedRow.record}
          interactions={interactions}
          config={config}
          activeMember={activeMember}
          onClose={() => setSelectedCompanyId(null)}
          onSaveFields={(updatedCompany, updatedRecord) => {
            onUpdateCompany(updatedCompany);
            onUpsertRecord(updatedRecord);
          }}
          onRequestInteresadoChange={handleRequestInteresadoChange}
          onChangeCallStatus={handleChangeCallStatus}
          onAddInteraction={handleDrawerAddInteraction}
          onDeleteInteraction={onDeleteInteraction}
          onReopenFollowUp={handleReopenFollowUp}
          onArchiveTrackingOnly={(empresaId) => {
            onArchiveRecord(empresaId);
            showToast(
              'Seguimiento comercial archivado. La empresa permanece intacta en la base central.'
            );
          }}
          onDeleteCompanyPermanently={(empresaId) => {
            onDeleteCompany(empresaId);
            onArchiveRecord(empresaId);
            showToast('Empresa eliminada definitivamente de la base central.');
          }}
        />
      )}

      {/* Confirmation Modal for Sí (Cliente activo) / No (Prospecto rechazado) */}
      {pendingAutomation && (
        <div className="fixed inset-0 z-60 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle
                  className={`w-5 h-5 shrink-0 ${
                    pendingAutomation.role === 'activate' ? 'text-emerald-600' : 'text-[#DC2626]'
                  }`}
                />
                <h3 className="text-base font-bold text-[#101014] dark:text-white">
                  {pendingAutomation.role === 'activate'
                    ? 'Confirmar conversión a Cliente activo'
                    : 'Confirmar rechazo de prospecto'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingAutomation(null)}
                className="text-neutral-400 hover:text-neutral-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-neutral-600 dark:text-neutral-300 space-y-2 leading-relaxed">
              <p>
                Al marcar <strong>{pendingAutomation.company.nombre}</strong> como{' '}
                <strong>"{pendingAutomation.optionLabel}"</strong>, esta modificación se reflejará
                automáticamente en la <strong>cartera general de Empresas</strong>:
              </p>
              <ul className="list-disc pl-5 space-y-1">
                {pendingAutomation.role === 'activate' ? (
                  <>
                    <li>
                      El estado general cambiará a <strong>Activa</strong> (Clientes Activos).
                    </li>
                    <li>Dejará la lista de prospectos pendientes.</li>
                    <li>
                      Se conservará en <strong>Historial comercial</strong> con todos sus contactos,
                      propuestas e interacciones.
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      El estado general cambiará a <strong>Prospecto rechazada</strong>.
                    </li>
                    <li>Dejará la lista de prospectos pendientes.</li>
                    <li>
                      Se conservará su historial completo y podrás reabrir el seguimiento cuando lo
                      necesites.
                    </li>
                  </>
                )}
              </ul>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingAutomation(null)}
                className="px-3.5 py-2 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-neutral-600 dark:text-neutral-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmAutomation}
                className={`px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer ${
                  pendingAutomation.role === 'activate'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-[#DC2626] hover:bg-[#B91C1C]'
                }`}
              >
                {pendingAutomation.role === 'activate'
                  ? 'Confirmar y pasar a Activa'
                  : 'Confirmar rechazo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
