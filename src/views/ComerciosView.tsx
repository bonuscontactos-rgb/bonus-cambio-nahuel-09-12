import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRightCircle,
  Building,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  Filter,
  Handshake,
  History,
  Layers,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Tag,
  Tent,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  AuditPlanHistoryRecord,
  AuditPlanMeta,
  CalcoEstado,
  ComercioItem,
  MesPlan,
  ProspectoEstado,
  ProspectoItem,
  VisitaEstado,
} from '../types/comercios';
import {
  assignMesPlanForNewComercio,
  formatArgentinaDateTime,
  formatMonthKeyLabel,
  getArgentinaCurrentMonthKey,
  getArgentinaTodayYMD,
  normalizeComercio,
  normalizeProspecto,
  normalizeZona,
  rebalanceComerciosMesPlan,
  resolveMesPlan,
  resolveVisitaEstado,
} from '../types/comercios';

interface ComerciosViewProps {
  authToken?: string | null;
}

const PROSPECTO_ESTADOS: ProspectoEstado[] = [
  'Por visitar',
  'En negociación',
  'Aprobado para alta',
  'En pausa',
];

interface ProspectoFormState {
  COMERCIO: string;
  DIRECCION: string;
  ZONA: string;
  TELEFONO: string;
  ENCARGADO: string;
  propuestaBeneficio: string;
  estadoNegociacion: ProspectoEstado;
  OBSERVACIONES: string;
}

const EMPTY_PROSPECTO_FORM: ProspectoFormState = {
  COMERCIO: '',
  DIRECCION: '',
  ZONA: '',
  TELEFONO: '',
  ENCARGADO: '',
  propuestaBeneficio: '',
  estadoNegociacion: 'Por visitar',
  OBSERVACIONES: '',
};

type GroupByMode = 'none' | 'zona' | 'pendientes' | 'direccion' | 'estado' | 'mes';

interface ComercioFormState {
  ID_COMERCIO: string;
  COMERCIO: string;
  DIRECCION: string;
  ZONA: string;
  TELEFONO: string;
  ENCARGADO: string;
  PRIORIDAD: string;
  ESTADO: string;
  DESCUENTO: string;
  DIAS_VIGENCIA: string;
  DETALLE_BENEFICIO: string;
  OBSERVACIONES: string;
  MES_PLAN: 'AUTO' | '1' | '2';
}

const EMPTY_FORM_STATE: ComercioFormState = {
  ID_COMERCIO: '',
  COMERCIO: '',
  DIRECCION: '',
  ZONA: '',
  TELEFONO: '',
  ENCARGADO: '',
  PRIORIDAD: 'MEDIO',
  ESTADO: 'ACTIVO',
  DESCUENTO: '',
  DIAS_VIGENCIA: '',
  DETALLE_BENEFICIO: '',
  OBSERVACIONES: '',
  MES_PLAN: 'AUTO',
};

const GROUP_OPTIONS: { id: GroupByMode; label: string; description: string }[] = [
  { id: 'none', label: 'Sin agrupar', description: 'Vista normal en listado continuo' },
  { id: 'mes', label: 'Por mes (Mes 1 / Mes 2)', description: 'Separa comercios asignados a Mes 1 y Mes 2' },
  { id: 'zona', label: 'Por zona', description: 'Agrupa por zona (vacíos como "Sin zona")' },
  { id: 'pendientes', label: 'Por pendientes', description: 'Visita, calco o carpita pendientes vs. resueltos' },
  { id: 'direccion', label: 'Por dirección', description: 'Agrupa comercios según su dirección' },
  { id: 'estado', label: 'Por estado', description: 'Separa comercios ACTIVO e INACTIVO' },
];

function generateNextComercioId(existing: ComercioItem[]): string {
  const existingSet = new Set(existing.map((c) => c.ID_COMERCIO.trim().toUpperCase()));
  let maxNum = 299;
  existing.forEach((c) => {
    const match = /^COM-(\d+)$/i.exec(c.ID_COMERCIO.trim());
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxNum) {
        maxNum = n;
      }
    }
  });
  let candidateNum = maxNum + 1;
  let candidate = `COM-${String(candidateNum).padStart(4, '0')}`;
  while (existingSet.has(candidate.toUpperCase())) {
    candidateNum += 1;
    candidate = `COM-${String(candidateNum).padStart(4, '0')}`;
  }
  return candidate;
}

const LOCAL_STORAGE_COMERCIOS_STATE = 'bonusticket_comercios_state_v1';
const LOCAL_STORAGE_PLAN_META = 'bonusticket_comercios_plan_meta_v1';
const LOCAL_STORAGE_PLAN_HISTORY = 'bonusticket_comercios_plan_history_v1';
const LOCAL_STORAGE_PROSPECTOS = 'bonusticket_comercios_prospectos_v1';

export const ComerciosView: React.FC<ComerciosViewProps> = () => {
  const [activeSection, setActiveSection] = useState<'auditoria' | 'prospectos'>('auditoria');

  const [comercios, setComercios] = useState<ComercioItem[]>([]);
  const [prospectos, setProspectos] = useState<ProspectoItem[]>([]);
  const [planMeta, setPlanMeta] = useState<AuditPlanMeta | null>(null);
  const [planHistory, setPlanHistory] = useState<AuditPlanHistoryRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Modo de vista: plan actual vs historial de planes anteriores
  const [viewMode, setViewMode] = useState<'actual' | 'historial'>('actual');
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);

  // Filtros y controles Auditoría
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedZona, setSelectedZona] = useState<string>('TODAS');
  const [selectedVisitaFilter, setSelectedVisitaFilter] = useState<'TODAS' | VisitaEstado>('TODAS');
  const [selectedMes, setSelectedMes] = useState<'TODOS' | 'MES_1' | 'MES_2'>('TODOS');
  const [groupByMode, setGroupByMode] = useState<GroupByMode>('none');
  const [isGroupMenuOpen, setIsGroupMenuOpen] = useState<boolean>(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const groupMenuRef = useRef<HTMLDivElement | null>(null);

  // Filtros y modales Prospectos / Negociación
  const [prospectoSearch, setProspectoSearch] = useState<string>('');
  const [prospectoEstadoFilter, setProspectoEstadoFilter] = useState<'TODOS' | ProspectoEstado>('TODOS');
  const [prospectoZonaFilter, setProspectoZonaFilter] = useState<string>('TODAS');
  const [isProspectoModalOpen, setIsProspectoModalOpen] = useState<boolean>(false);
  const [editingProspectoId, setEditingProspectoId] = useState<string | null>(null);
  const [prospectoForm, setProspectoForm] = useState<ProspectoFormState>(EMPTY_PROSPECTO_FORM);
  const [prospectoFormError, setProspectoFormError] = useState<string | null>(null);
  const [deleteProspectoTarget, setDeleteProspectoTarget] = useState<ProspectoItem | null>(null);

  // Detalle / expansión de comercio
  const [expandedComercioId, setExpandedComercioId] = useState<string | null>(null);

  // Modal de Alta / Edición manual y confirmación de eliminación (Auditoría)
  const [isFormModalOpen, setIsFormModalOpen] = useState<boolean>(false);
  const [editingOriginalId, setEditingOriginalId] = useState<string | null>(null);
  const [formState, setFormState] = useState<ComercioFormState>(EMPTY_FORM_STATE);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ComercioItem | null>(null);

  const currentMonthKey = getArgentinaCurrentMonthKey();
  const currentMonthLabel = formatMonthKeyLabel(currentMonthKey);

  // Cerrar menú desplegable "Agrupar" al hacer clic afuera o presionar Escape
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (groupMenuRef.current && !groupMenuRef.current.contains(event.target as Node)) {
        setIsGroupMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsGroupMenuOpen(false);
        setIsFormModalOpen(false);
        setDeleteTarget(null);
        setIsProspectoModalOpen(false);
        setDeleteProspectoTarget(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  // Cargar datos de COMERCIOS, meta del plan activo e historial desde localStorage / JSON base
  useEffect(() => {
    async function loadComerciosData() {
      setLoading(true);
      try {
        let rawData: any[] = [];
        const savedLocal = localStorage.getItem(LOCAL_STORAGE_COMERCIOS_STATE);
        if (savedLocal) {
          try {
            const parsed = JSON.parse(savedLocal);
            if (Array.isArray(parsed) && parsed.length > 0) {
              rawData = parsed;
            }
          } catch (e) {
            console.error('Error parsing local comercios', e);
          }
        }

        if (rawData.length === 0) {
          const res = await fetch('/assets/aistudio/datos_11c4cba4.json');
          if (!res.ok) {
            throw new Error(`No se pudo cargar el archivo de comercios (HTTP ${res.status})`);
          }
          rawData = await res.json();
        }

        let normalized = Array.isArray(rawData) ? rawData.map(normalizeComercio) : [];
        const missingMesPlan = normalized.filter((c) => c.mesPlan !== 1 && c.mesPlan !== 2);
        if (missingMesPlan.length === normalized.length && normalized.length > 0) {
          normalized = rebalanceComerciosMesPlan(normalized);
          localStorage.setItem(LOCAL_STORAGE_COMERCIOS_STATE, JSON.stringify(normalized));
        } else if (missingMesPlan.length > 0) {
          const assignedAcc: ComercioItem[] = normalized.filter((c) => c.mesPlan === 1 || c.mesPlan === 2);
          normalized = normalized.map((c) => {
            if (c.mesPlan === 1 || c.mesPlan === 2) return c;
            const autoMes = assignMesPlanForNewComercio(c, assignedAcc);
            const updated = { ...c, mesPlan: autoMes };
            assignedAcc.push(updated);
            return updated;
          });
          localStorage.setItem(LOCAL_STORAGE_COMERCIOS_STATE, JSON.stringify(normalized));
        }
        setComercios(normalized);

        // Cargar meta del plan actual
        let loadedMeta: AuditPlanMeta | null = null;
        const savedMetaRaw = localStorage.getItem(LOCAL_STORAGE_PLAN_META);
        if (savedMetaRaw) {
          try {
            const parsedMeta = JSON.parse(savedMetaRaw) as AuditPlanMeta;
            if (parsedMeta && parsedMeta.activeMonthKey) {
              loadedMeta = parsedMeta;
            }
          } catch (e) {
            console.error('Error parsing plan meta', e);
          }
        }

        if (!loadedMeta) {
          loadedMeta = {
            activeMonthKey: currentMonthKey,
            activeMonthLabel: formatMonthKeyLabel(currentMonthKey),
            createdAt: formatArgentinaDateTime(),
          };
          localStorage.setItem(LOCAL_STORAGE_PLAN_META, JSON.stringify(loadedMeta));
        }
        setPlanMeta(loadedMeta);

        // Cargar historial de planes anteriores
        const savedHistoryRaw = localStorage.getItem(LOCAL_STORAGE_PLAN_HISTORY);
        if (savedHistoryRaw) {
          try {
            const parsedHistory = JSON.parse(savedHistoryRaw);
            if (Array.isArray(parsedHistory)) {
              setPlanHistory(
                parsedHistory.map((h) => ({
                  ...h,
                  items: Array.isArray(h.items) ? h.items.map(normalizeComercio) : [],
                }))
              );
            }
          } catch (e) {
            console.error('Error parsing plan history', e);
          }
        }

        // Cargar prospectos / negociación desde su espacio separado en localStorage
        const savedProspectosRaw = localStorage.getItem(LOCAL_STORAGE_PROSPECTOS);
        if (savedProspectosRaw) {
          try {
            const parsedProspectos = JSON.parse(savedProspectosRaw);
            if (Array.isArray(parsedProspectos)) {
              setProspectos(parsedProspectos.map(normalizeProspecto));
            }
          } catch (e) {
            console.error('Error parsing local prospectos', e);
          }
        }

        setError(null);
      } catch (err: unknown) {
        console.error('Error loading comercios:', err);
        setError(err instanceof Error ? err.message : 'Error desconocido al cargar comercios');
      } finally {
        setLoading(false);
      }
    }

    loadComerciosData();
  }, [currentMonthKey]);

  const persistComercios = (updated: ComercioItem[]) => {
    setComercios(updated);
    try {
      localStorage.setItem(LOCAL_STORAGE_COMERCIOS_STATE, JSON.stringify(updated));
    } catch (e) {
      console.error('Error saving local comercios', e);
    }
  };

  const persistProspectos = (updated: ProspectoItem[]) => {
    setProspectos(updated);
    try {
      localStorage.setItem(LOCAL_STORAGE_PROSPECTOS, JSON.stringify(updated));
    } catch (e) {
      console.error('Error saving local prospectos', e);
    }
  };

  const persistPlanMeta = (nextMeta: AuditPlanMeta) => {
    setPlanMeta(nextMeta);
    try {
      localStorage.setItem(LOCAL_STORAGE_PLAN_META, JSON.stringify(nextMeta));
    } catch (e) {
      console.error('Error saving plan meta', e);
    }
  };

  const persistPlanHistory = (nextHistory: AuditPlanHistoryRecord[]) => {
    setPlanHistory(nextHistory);
    try {
      localStorage.setItem(LOCAL_STORAGE_PLAN_HISTORY, JSON.stringify(nextHistory));
    } catch (e) {
      console.error('Error saving plan history', e);
    }
  };

  const handleUpdateCantidadUso = (id: string, delta: number) => {
    const updated = comercios.map((c) => {
      if (c.ID_COMERCIO === id) {
        const current = typeof c.cantidadUso === 'number' ? c.cantidadUso : 0;
        const next = Math.max(0, current + delta);
        return { ...c, cantidadUso: next };
      }
      return c;
    });
    persistComercios(updated);
  };

  const handleUpdateVisitaEstado = (id: string, estado: VisitaEstado) => {
    const timestamp = formatArgentinaDateTime();
    const updated = comercios.map((c) => {
      if (c.ID_COMERCIO === id) {
        return {
          ...c,
          visitaEstado: estado,
          visitar: estado === 'Realizada',
          visitarFechaHora: timestamp,
        };
      }
      return c;
    });
    persistComercios(updated);
  };

  const handleUpdateCalcoEstado = (id: string, estado: CalcoEstado) => {
    const timestamp = formatArgentinaDateTime();
    const updated = comercios.map((c) => {
      if (c.ID_COMERCIO === id) {
        return {
          ...c,
          calcoEstado: estado,
          calcoFechaHora: timestamp,
        };
      }
      return c;
    });
    persistComercios(updated);
  };

  const handleToggleCarpita = (id: string) => {
    const timestamp = formatArgentinaDateTime();
    const updated = comercios.map((c) => {
      if (c.ID_COMERCIO === id) {
        return {
          ...c,
          carpita: !c.carpita,
          carpitaFechaHora: timestamp,
        };
      }
      return c;
    });
    persistComercios(updated);
  };

  const handleUpdateMesPlan = (id: string, mes: MesPlan) => {
    const timestamp = formatArgentinaDateTime();
    const updated = comercios.map((c) =>
      c.ID_COMERCIO === id ? { ...c, mesPlan: mes, ultimaActualizacion: timestamp } : c
    );
    persistComercios(updated);
  };

  const handleRebalancear5050 = () => {
    const rebalanced = rebalanceComerciosMesPlan(comercios);
    persistComercios(rebalanced);
    const c1 = rebalanced.filter((c) => resolveMesPlan(c) === 1).length;
    const c2 = rebalanced.filter((c) => resolveMesPlan(c) === 2).length;
    setActionNotice(
      `Se rebalanceó el plan 50/50 por zonas, direcciones y prioridades: Mes 1 (${c1}) y Mes 2 (${c2}).`
    );
  };

  // Detectar si cambió el mes respecto al último plan guardado
  const isNewMonthPending = Boolean(planMeta && planMeta.activeMonthKey !== currentMonthKey);

  const visitasPendientesCount = useMemo(
    () => comercios.filter((c) => resolveVisitaEstado(c) !== 'Realizada').length,
    [comercios]
  );

  const suggestedNextId = useMemo(() => generateNextComercioId(comercios), [comercios]);

  const autoAssignedPreviewMes = useMemo(
    () =>
      assignMesPlanForNewComercio(
        {
          ZONA: normalizeZona(formState.ZONA),
          DIRECCION: formState.DIRECCION.trim() || null,
          PRIORIDAD: (formState.PRIORIDAD || 'MEDIO').trim().toUpperCase(),
        },
        comercios
      ),
    [formState.ZONA, formState.DIRECCION, formState.PRIORIDAD, comercios]
  );

  const openNewComercioModal = () => {
    setViewMode('actual');
    setSelectedHistoryId(null);
    setEditingOriginalId(null);
    setFormState(EMPTY_FORM_STATE);
    setFormError(null);
    setIsFormModalOpen(true);
  };

  const openEditComercioModal = (item: ComercioItem) => {
    setEditingOriginalId(item.ID_COMERCIO);
    setFormState({
      ID_COMERCIO: item.ID_COMERCIO,
      COMERCIO: item.COMERCIO || '',
      DIRECCION: item.DIRECCION || '',
      ZONA: item.ZONA && item.ZONA !== 'Sin zona' ? item.ZONA : '',
      TELEFONO: item.TELEFONO !== null && item.TELEFONO !== undefined ? String(item.TELEFONO) : '',
      ENCARGADO: item.ENCARGADO || '',
      PRIORIDAD: item.PRIORIDAD || 'MEDIO',
      ESTADO: item.ESTADO || 'ACTIVO',
      DESCUENTO: item.DESCUENTO || '',
      DIAS_VIGENCIA:
        item.DIAS_VIGENCIA !== null && item.DIAS_VIGENCIA !== undefined ? String(item.DIAS_VIGENCIA) : '',
      DETALLE_BENEFICIO: item.DETALLE_BENEFICIO || '',
      OBSERVACIONES: item.OBSERVACIONES || '',
      MES_PLAN: resolveMesPlan(item) === 2 ? '2' : '1',
    });
    setFormError(null);
    setIsFormModalOpen(true);
  };

  const handleSaveComercioForm = (e: React.FormEvent) => {
    e.preventDefault();
    const nombre = formState.COMERCIO.trim();
    if (!nombre) {
      setFormError('El nombre del comercio es obligatorio.');
      return;
    }

    const nowTimestamp = formatArgentinaDateTime();
    const desiredId = formState.ID_COMERCIO.trim() || (editingOriginalId ?? generateNextComercioId(comercios));

    const duplicateId = comercios.some(
      (c) =>
        c.ID_COMERCIO.trim().toUpperCase() === desiredId.toUpperCase() &&
        c.ID_COMERCIO !== editingOriginalId
    );
    if (duplicateId) {
      setFormError(`Ya existe un comercio registrado con el ID "${desiredId}".`);
      return;
    }

    const normalizedZona = normalizeZona(formState.ZONA);
    const normalizedEstado = (formState.ESTADO || 'ACTIVO').trim().toUpperCase();
    const normalizedPrioridad = (formState.PRIORIDAD || 'MEDIO').trim().toUpperCase();

    if (editingOriginalId) {
      const chosenMes: MesPlan = formState.MES_PLAN === '2' ? 2 : 1;
      const updatedList = comercios.map((c) => {
        if (c.ID_COMERCIO !== editingOriginalId) return c;
        return normalizeComercio({
          ...c,
          ID_COMERCIO: desiredId,
          COMERCIO: nombre,
          DIRECCION: formState.DIRECCION.trim() || null,
          ZONA: normalizedZona,
          TELEFONO: formState.TELEFONO.trim() || null,
          ENCARGADO: formState.ENCARGADO.trim() || null,
          PRIORIDAD: normalizedPrioridad,
          ESTADO: normalizedEstado,
          DESCUENTO: formState.DESCUENTO.trim() || null,
          DIAS_VIGENCIA: formState.DIAS_VIGENCIA.trim() || null,
          DETALLE_BENEFICIO: formState.DETALLE_BENEFICIO.trim() || null,
          OBSERVACIONES: formState.OBSERVACIONES.trim() || null,
          mesPlan: chosenMes,
          ultimaActualizacion: nowTimestamp,
        });
      });

      persistComercios(updatedList);
      if (expandedComercioId === editingOriginalId) {
        setExpandedComercioId(desiredId);
      }
      setIsFormModalOpen(false);
      setActionNotice(`Comercio "${nombre}" (${desiredId}) actualizado el ${nowTimestamp}.`);
      return;
    }

    const assignedMes: MesPlan =
      formState.MES_PLAN === '1'
        ? 1
        : formState.MES_PLAN === '2'
        ? 2
        : assignMesPlanForNewComercio(
            {
              ZONA: normalizedZona,
              DIRECCION: formState.DIRECCION.trim() || null,
              PRIORIDAD: normalizedPrioridad,
            },
            comercios
          );

    const newComercio = normalizeComercio({
      ID_COMERCIO: desiredId,
      COMERCIO: nombre,
      DIRECCION: formState.DIRECCION.trim() || null,
      ZONA: normalizedZona,
      TELEFONO: formState.TELEFONO.trim() || null,
      ENCARGADO: formState.ENCARGADO.trim() || null,
      PRIORIDAD: normalizedPrioridad,
      ESTADO: normalizedEstado,
      DESCUENTO: formState.DESCUENTO.trim() || null,
      DIAS_VIGENCIA: formState.DIAS_VIGENCIA.trim() || null,
      DETALLE_BENEFICIO: formState.DETALLE_BENEFICIO.trim() || null,
      OBSERVACIONES: formState.OBSERVACIONES.trim() || null,
      FECHA_ALTA: getArgentinaTodayYMD(),
      visitaEstado: 'Pendiente',
      calcoEstado: 'Pendiente',
      carpita: false,
      cantidadUso: 0,
      mesPlan: assignedMes,
      ultimaActualizacion: nowTimestamp,
    });

    persistComercios([newComercio, ...comercios]);
    setIsFormModalOpen(false);
    setActionNotice(`Nuevo comercio "${nombre}" (${desiredId}) agregado en Mes ${assignedMes}.`);
  };

  const handleConfirmDeleteComercio = () => {
    if (!deleteTarget) return;
    const updatedList = comercios.filter((c) => c.ID_COMERCIO !== deleteTarget.ID_COMERCIO);
    persistComercios(updatedList);
    if (expandedComercioId === deleteTarget.ID_COMERCIO) {
      setExpandedComercioId(null);
    }
    setActionNotice(`Comercio "${deleteTarget.COMERCIO}" (${deleteTarget.ID_COMERCIO}) eliminado.`);
    setDeleteTarget(null);
  };

  // --- Gestión de Prospectos / Negociación ---
  const openNewProspectoModal = () => {
    setEditingProspectoId(null);
    setProspectoForm(EMPTY_PROSPECTO_FORM);
    setProspectoFormError(null);
    setIsProspectoModalOpen(true);
  };

  const openEditProspectoModal = (item: ProspectoItem) => {
    setEditingProspectoId(item.id);
    setProspectoForm({
      COMERCIO: item.COMERCIO || '',
      DIRECCION: item.DIRECCION || '',
      ZONA: item.ZONA && item.ZONA !== 'Sin zona' ? item.ZONA : '',
      TELEFONO: item.TELEFONO || '',
      ENCARGADO: item.ENCARGADO || '',
      propuestaBeneficio: item.propuestaBeneficio || '',
      estadoNegociacion: item.estadoNegociacion,
      OBSERVACIONES: item.OBSERVACIONES || '',
    });
    setProspectoFormError(null);
    setIsProspectoModalOpen(true);
  };

  const handleSaveProspectoForm = (e: React.FormEvent) => {
    e.preventDefault();
    const nombre = prospectoForm.COMERCIO.trim();
    if (!nombre) {
      setProspectoFormError('El nombre del comercio prospecto es obligatorio.');
      return;
    }

    const nowTimestamp = formatArgentinaDateTime();
    const normalizedZona = normalizeZona(prospectoForm.ZONA);

    if (editingProspectoId) {
      const updated = prospectos.map((p) =>
        p.id === editingProspectoId
          ? normalizeProspecto({
              ...p,
              COMERCIO: nombre,
              DIRECCION: prospectoForm.DIRECCION.trim() || null,
              ZONA: normalizedZona,
              TELEFONO: prospectoForm.TELEFONO.trim() || null,
              ENCARGADO: prospectoForm.ENCARGADO.trim() || null,
              propuestaBeneficio: prospectoForm.propuestaBeneficio.trim() || null,
              estadoNegociacion: prospectoForm.estadoNegociacion,
              OBSERVACIONES: prospectoForm.OBSERVACIONES.trim() || null,
              ultimaActualizacion: nowTimestamp,
            })
          : p
      );
      persistProspectos(updated);
      setIsProspectoModalOpen(false);
      setActionNotice(`Prospecto "${nombre}" actualizado.`);
      return;
    }

    const nuevoProspecto = normalizeProspecto({
      id: `PROS-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      COMERCIO: nombre,
      DIRECCION: prospectoForm.DIRECCION.trim() || null,
      ZONA: normalizedZona,
      TELEFONO: prospectoForm.TELEFONO.trim() || null,
      ENCARGADO: prospectoForm.ENCARGADO.trim() || null,
      propuestaBeneficio: prospectoForm.propuestaBeneficio.trim() || null,
      estadoNegociacion: prospectoForm.estadoNegociacion,
      OBSERVACIONES: prospectoForm.OBSERVACIONES.trim() || null,
      fechaCreacion: nowTimestamp,
      ultimaActualizacion: nowTimestamp,
    });

    persistProspectos([nuevoProspecto, ...prospectos]);
    setIsProspectoModalOpen(false);
    setActionNotice(`Prospecto "${nombre}" guardado en Prospectos / Negociación.`);
  };

  const handleUpdateProspectoEstado = (id: string, estado: ProspectoEstado) => {
    const nowTimestamp = formatArgentinaDateTime();
    const updated = prospectos.map((p) =>
      p.id === id ? { ...p, estadoNegociacion: estado, ultimaActualizacion: nowTimestamp } : p
    );
    persistProspectos(updated);
  };

  const handleConfirmDeleteProspecto = () => {
    if (!deleteProspectoTarget) return;
    const updated = prospectos.filter((p) => p.id !== deleteProspectoTarget.id);
    persistProspectos(updated);
    setActionNotice(`Prospecto "${deleteProspectoTarget.COMERCIO}" eliminado.`);
    setDeleteProspectoTarget(null);
  };

  const handlePasarProspectoAAuditoria = (prospecto: ProspectoItem) => {
    const nowTimestamp = formatArgentinaDateTime();
    const newId = generateNextComercioId(comercios);
    const assignedMes = assignMesPlanForNewComercio(
      {
        ZONA: prospecto.ZONA,
        DIRECCION: prospecto.DIRECCION,
        PRIORIDAD: 'MEDIO',
      },
      comercios
    );

    const nuevoComercio = normalizeComercio({
      ID_COMERCIO: newId,
      COMERCIO: prospecto.COMERCIO,
      DIRECCION: prospecto.DIRECCION,
      ZONA: prospecto.ZONA,
      TELEFONO: prospecto.TELEFONO,
      ENCARGADO: prospecto.ENCARGADO,
      PRIORIDAD: 'MEDIO',
      ESTADO: 'ACTIVO',
      DESCUENTO: null,
      DIAS_VIGENCIA: null,
      DETALLE_BENEFICIO: prospecto.propuestaBeneficio,
      OBSERVACIONES: prospecto.OBSERVACIONES,
      FECHA_ALTA: getArgentinaTodayYMD(),
      visitaEstado: 'Pendiente',
      calcoEstado: 'Pendiente',
      carpita: false,
      cantidadUso: 0,
      mesPlan: assignedMes,
      ultimaActualizacion: nowTimestamp,
    });

    persistComercios([nuevoComercio, ...comercios]);
    persistProspectos(prospectos.filter((p) => p.id !== prospecto.id));
    setActionNotice(
      `"${prospecto.COMERCIO}" (${newId}) pasó a Auditoría con estado ACTIVO y quedó asignado a Mes ${assignedMes}.`
    );
  };

  const prospectosZonasDisponibles = useMemo(() => {
    const setZ = new Set<string>();
    prospectos.forEach((p) => setZ.add(p.ZONA || 'Sin zona'));
    return Array.from(setZ).sort();
  }, [prospectos]);

  const filteredProspectos = useMemo(() => {
    return prospectos.filter((p) => {
      if (prospectoEstadoFilter !== 'TODOS' && p.estadoNegociacion !== prospectoEstadoFilter) {
        return false;
      }
      if (prospectoZonaFilter !== 'TODAS' && (p.ZONA || 'Sin zona') !== prospectoZonaFilter) {
        return false;
      }
      if (prospectoSearch.trim()) {
        const q = prospectoSearch.toLowerCase();
        const match =
          p.COMERCIO.toLowerCase().includes(q) ||
          (p.DIRECCION || '').toLowerCase().includes(q) ||
          (p.ZONA || '').toLowerCase().includes(q) ||
          (p.ENCARGADO || '').toLowerCase().includes(q) ||
          (p.propuestaBeneficio || '').toLowerCase().includes(q) ||
          (p.OBSERVACIONES || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [prospectos, prospectoEstadoFilter, prospectoZonaFilter, prospectoSearch]);

  // Archivar plan actual en historial y generar plan del nuevo mes con los comercios de VISITA PENDIENTE
  const handleGenerarNuevoPlanAuditoria = () => {
    const nowTimestamp = formatArgentinaDateTime();
    const previousMonthKey = planMeta?.activeMonthKey || currentMonthKey;
    const previousMonthLabel = planMeta?.activeMonthLabel || formatMonthKeyLabel(previousMonthKey);

    const snapshotItems = comercios.map((c) => ({
      ...c,
      visitaEstado: resolveVisitaEstado(c),
      visitar: resolveVisitaEstado(c) === 'Realizada',
    }));

    const historyEntry: AuditPlanHistoryRecord = {
      id: `plan_${previousMonthKey}_${Date.now()}`,
      monthKey: previousMonthKey,
      monthLabel: previousMonthLabel,
      archivedAt: nowTimestamp,
      totalComercios: snapshotItems.length,
      visitasRealizadas: snapshotItems.filter((c) => c.visitaEstado === 'Realizada').length,
      visitasPendientes: snapshotItems.filter((c) => c.visitaEstado !== 'Realizada').length,
      items: snapshotItems,
    };

    const nextHistory = [historyEntry, ...planHistory];
    persistPlanHistory(nextHistory);

    // Pasar automáticamente los comercios que quedaron con VISITA PENDIENTE al nuevo mes
    const pendingCarryOver: ComercioItem[] = snapshotItems
      .filter((c) => c.visitaEstado !== 'Realizada')
      .map((c) => ({
        ...c,
        visitaEstado: 'Pendiente',
        visitar: false,
        visitarFechaHora: null,
        cantidadUso: 0,
        arrastradoDeMes: previousMonthLabel,
      }));

    persistComercios(pendingCarryOver);

    const nextMeta: AuditPlanMeta = {
      activeMonthKey: currentMonthKey,
      activeMonthLabel: currentMonthLabel,
      createdAt: nowTimestamp,
      carryOverFromLabel: previousMonthLabel,
      carryOverCount: pendingCarryOver.length,
    };
    persistPlanMeta(nextMeta);

    setExpandedComercioId(null);
    setViewMode('actual');
    setSelectedHistoryId(null);
    setActionNotice(
      `Plan de ${previousMonthLabel} guardado en el historial. Se generó el plan de ${currentMonthLabel} con ${pendingCarryOver.length} comercios con visita pendiente.`
    );
  };

  // Permite recargar la nómina completa original si todos los comercios fueron completados o se desea reiniciar
  const handleRestaurarNominaCompleta = async () => {
    try {
      const res = await fetch('/assets/aistudio/datos_11c4cba4.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rawData = await res.json();
      const normalized = Array.isArray(rawData) ? rawData.map(normalizeComercio) : [];
      const balanced = rebalanceComerciosMesPlan(normalized);
      persistComercios(balanced);
      persistPlanMeta({
        activeMonthKey: currentMonthKey,
        activeMonthLabel: currentMonthLabel,
        createdAt: formatArgentinaDateTime(),
      });
      setActionNotice(`Se cargó la nómina completa (${balanced.length} comercios) repartida 50/50 para ${currentMonthLabel}.`);
    } catch (e) {
      console.error('Error restoring full list', e);
    }
  };

  const handleDeleteHistoryPlan = (id: string) => {
    const next = planHistory.filter((p) => p.id !== id);
    persistPlanHistory(next);
    if (selectedHistoryId === id) {
      setSelectedHistoryId(null);
    }
  };

  const selectedHistoryPlan = useMemo(
    () => planHistory.find((p) => p.id === selectedHistoryId) || null,
    [planHistory, selectedHistoryId]
  );

  // Fuente activa según si estamos viendo el plan actual o un plan del historial
  const activeDataset = useMemo(() => {
    if (viewMode === 'historial' && selectedHistoryPlan) {
      return selectedHistoryPlan.items;
    }
    return comercios;
  }, [viewMode, selectedHistoryPlan, comercios]);

  const zonasDisponibles = useMemo(() => {
    const setZonas = new Set<string>();
    activeDataset.forEach((c) => {
      const z = c.ZONA || 'Sin zona';
      setZonas.add(z);
    });
    return Array.from(setZonas).sort();
  }, [activeDataset]);

  const mes1Count = useMemo(
    () => activeDataset.filter((c) => resolveMesPlan(c) === 1).length,
    [activeDataset]
  );

  const mes2Count = useMemo(
    () => activeDataset.filter((c) => resolveMesPlan(c) === 2).length,
    [activeDataset]
  );

  const filteredComercios = useMemo(() => {
    return activeDataset.filter((c) => {
      const zonaActual = c.ZONA || 'Sin zona';
      if (selectedZona !== 'TODAS' && zonaActual !== selectedZona) {
        return false;
      }

      const visitaActual = resolveVisitaEstado(c);
      if (selectedVisitaFilter !== 'TODAS' && visitaActual !== selectedVisitaFilter) {
        return false;
      }

      if (selectedMes !== 'TODOS') {
        const mesAsignado = resolveMesPlan(c);
        if (selectedMes === 'MES_1' && mesAsignado !== 1) return false;
        if (selectedMes === 'MES_2' && mesAsignado !== 2) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = c.COMERCIO.toLowerCase().includes(q);
        const matchDir = (c.DIRECCION || '').toLowerCase().includes(q);
        const matchId = c.ID_COMERCIO.toLowerCase().includes(q);
        const matchObs = (c.OBSERVACIONES || '').toLowerCase().includes(q);
        const matchBen = (c.DETALLE_BENEFICIO || '').toLowerCase().includes(q);
        if (!matchName && !matchDir && !matchId && !matchObs && !matchBen) {
          return false;
        }
      }

      return true;
    });
  }, [activeDataset, searchQuery, selectedZona, selectedVisitaFilter, selectedMes]);

  const groupedData = useMemo(() => {
    if (groupByMode === 'none') return [];

    const map: Record<string, ComercioItem[]> = {};

    filteredComercios.forEach((c) => {
      let key = '';
      if (groupByMode === 'mes') {
        key = resolveMesPlan(c) === 2 ? 'Mes 2' : 'Mes 1';
      } else if (groupByMode === 'zona') {
        key = normalizeZona(c.ZONA);
      } else if (groupByMode === 'pendientes') {
        const visitaDone = resolveVisitaEstado(c) === 'Realizada';
        const calcoDone = (c.calcoEstado || 'Pendiente') !== 'Pendiente';
        const carpitaDone = Boolean(c.carpita);
        if (!visitaDone) {
          key = 'Visita pendiente';
        } else if (!calcoDone || !carpitaDone) {
          key = 'Calco o carpita pendiente';
        } else {
          key = 'Resueltos';
        }
      } else if (groupByMode === 'direccion') {
        key = c.DIRECCION && c.DIRECCION.trim() ? c.DIRECCION.trim() : 'Sin dirección';
      } else if (groupByMode === 'estado') {
        key = (c.ESTADO || 'ACTIVO').trim().toUpperCase();
      }

      if (!map[key]) map[key] = [];
      map[key].push(c);
    });

    const entries = Object.entries(map);

    if (groupByMode === 'mes') {
      return entries.sort(([a], [b]) => a.localeCompare(b));
    }

    if (groupByMode === 'pendientes') {
      const order: Record<string, number> = {
        'Visita pendiente': 0,
        'Calco o carpita pendiente': 1,
        Resueltos: 2,
      };
      return entries.sort(([a], [b]) => (order[a] ?? 99) - (order[b] ?? 99));
    }

    if (groupByMode === 'estado') {
      const order: Record<string, number> = { ACTIVO: 0, INACTIVO: 1 };
      return entries.sort(([a], [b]) => {
        const oa = order[a] ?? 99;
        const ob = order[b] ?? 99;
        return oa !== ob ? oa - ob : a.localeCompare(b);
      });
    }

    if (groupByMode === 'zona') {
      return entries.sort(([a], [b]) => {
        if (a === 'Sin zona') return 1;
        if (b === 'Sin zona') return -1;
        return a.localeCompare(b);
      });
    }

    if (groupByMode === 'direccion') {
      return entries.sort(([a], [b]) => {
        if (a === 'Sin dirección') return 1;
        if (b === 'Sin dirección') return -1;
        return a.localeCompare(b);
      });
    }

    return entries.sort(([a], [b]) => a.localeCompare(b));
  }, [filteredComercios, groupByMode]);

  const toggleCollapseGroup = (groupKey: string) => {
    const compositeKey = `${groupByMode}:${groupKey}`;
    setCollapsedGroups((prev) => ({ ...prev, [compositeKey]: !prev[compositeKey] }));
  };

  const buildExportRows = (itemsToExport: ComercioItem[], planLabel: string) =>
    itemsToExport.map((c) => {
      const visitaEstado = resolveVisitaEstado(c);
      const mesPlanLabel = resolveMesPlan(c) === 2 ? 'Mes 2' : 'Mes 1';
      return {
        PLAN_MES: planLabel,
        MES_PLAN: mesPlanLabel,
        ID_COMERCIO: c.ID_COMERCIO,
        COMERCIO: c.COMERCIO || '',
        DIRECCION: c.DIRECCION || '',
        ZONA: normalizeZona(c.ZONA),
        TELEFONO: c.TELEFONO !== null && c.TELEFONO !== undefined ? String(c.TELEFONO) : '',
        ENCARGADO: c.ENCARGADO || '',
        ESTADO: c.ESTADO || 'ACTIVO',
        PRIORIDAD: c.PRIORIDAD || 'MEDIO',
        DESCUENTO: c.DESCUENTO || '',
        DIAS_VIGENCIA: c.DIAS_VIGENCIA !== null && c.DIAS_VIGENCIA !== undefined ? String(c.DIAS_VIGENCIA) : '',
        DETALLE_BENEFICIO: c.DETALLE_BENEFICIO || '',
        ESTADO_VISITA: visitaEstado,
        FECHA_HORA_VISITA: c.visitarFechaHora || '',
        CANTIDAD_USO: c.cantidadUso ?? 0,
        ESTADO_CALCO: c.calcoEstado || 'Pendiente',
        FECHA_HORA_CALCO: c.calcoFechaHora || '',
        CARPITA: c.carpita ? 'Sí' : 'No',
        FECHA_HORA_CARPITA: c.carpitaFechaHora || '',
        OBSERVACIONES: c.OBSERVACIONES || '',
        FECHA_ALTA: c.FECHA_ALTA || '',
        ULTIMA_ACTUALIZACION: c.ultimaActualizacion || '',
      };
    });

  const exportPlanToExcel = (itemsToExport: ComercioItem[], planLabel: string, fileSuffix: string) => {
    const rows = buildExportRows(itemsToExport, planLabel);
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'COMERCIOS');
    const safeSuffix = fileSuffix.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
    XLSX.writeFile(workbook, `auditoria_comercios_${safeSuffix}.xlsx`);
  };

  const handleDescargarExcelClick = () => {
    if (viewMode === 'historial' && selectedHistoryPlan) {
      exportPlanToExcel(
        filteredComercios,
        selectedHistoryPlan.monthLabel,
        `${selectedHistoryPlan.monthKey}_historial`
      );
      return;
    }
    const label = planMeta?.activeMonthLabel || currentMonthLabel;
    const key = planMeta?.activeMonthKey || currentMonthKey;
    exportPlanToExcel(filteredComercios, label, `${key}_${selectedMes.toLowerCase()}`);
  };

  const exportarCsvComercios = () => {
    const planLabel =
      viewMode === 'historial' && selectedHistoryPlan
        ? selectedHistoryPlan.monthLabel
        : planMeta?.activeMonthLabel || currentMonthLabel;
    const rowsData = buildExportRows(filteredComercios, planLabel);
    const headers = [
      'PLAN_MES',
      'MES_PLAN',
      'ID_COMERCIO',
      'COMERCIO',
      'DIRECCION',
      'ZONA',
      'TELEFONO',
      'ENCARGADO',
      'ESTADO',
      'PRIORIDAD',
      'DESCUENTO',
      'DIAS_VIGENCIA',
      'DETALLE_BENEFICIO',
      'ESTADO_VISITA',
      'FECHA_HORA_VISITA',
      'CANTIDAD_USO',
      'ESTADO_CALCO',
      'FECHA_HORA_CALCO',
      'CARPITA',
      'FECHA_HORA_CARPITA',
      'OBSERVACIONES',
      'FECHA_ALTA',
      'ULTIMA_ACTUALIZACION',
    ];
    const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const csvLines = [
      headers.join(','),
      ...rowsData.map((row) => headers.map((h) => escapeCsv(row[h as keyof typeof row] ?? '')).join(',')),
    ];

    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const key =
      viewMode === 'historial' && selectedHistoryPlan
        ? selectedHistoryPlan.monthKey
        : planMeta?.activeMonthKey || currentMonthKey;
    link.setAttribute('download', `auditoria_comercios_${key}_${selectedMes.toLowerCase()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderComerciosTable = (items: ComercioItem[], readOnly: boolean) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-neutral-100 dark:border-neutral-800 text-[11px] font-semibold text-neutral-400 uppercase tracking-wider bg-neutral-50/50 dark:bg-neutral-900/30">
            <th className="py-3 px-4">ID</th>
            <th className="py-3 px-4">Comercio</th>
            <th className="py-3 px-4">Dirección / Zona</th>
            <th className="py-3 px-4 text-center">Mes</th>
            <th className="py-3 px-4 text-center">Cantidad de Uso</th>
            <th className="py-3 px-4 text-center">Estado de Visita</th>
            <th className="py-3 px-4 text-center">Calco</th>
            <th className="py-3 px-4 text-center">Carpita</th>
            <th className="py-3 px-4">Observaciones</th>
            <th className="py-3 px-4 text-right">Acciones</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60 text-sm">
          {items.map((c) => {
            const isExpanded = expandedComercioId === c.ID_COMERCIO;
            const visitaEstado = resolveVisitaEstado(c);
            return (
              <React.Fragment key={c.ID_COMERCIO}>
                <tr className="hover:bg-neutral-50/80 dark:hover:bg-neutral-900/40 transition-colors">
                  <td className="py-3.5 px-4 font-mono text-xs text-neutral-400">{c.ID_COMERCIO}</td>
                  <td className="py-3.5 px-4 font-semibold text-neutral-900 dark:text-white">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{c.COMERCIO}</span>
                      {c.ESTADO !== 'ACTIVO' && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                          Inactivo
                        </span>
                      )}
                      {c.arrastradoDeMes && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-medium">
                          Arrastrado ({c.arrastradoDeMes})
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300">
                    <div className="text-xs">{c.DIRECCION || '—'}</div>
                    <div className="text-[11px] text-neutral-400 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3 text-red-500" />
                      <span>{c.ZONA}</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-center">
                    {readOnly ? (
                      <span
                        className={`text-xs font-semibold px-2.5 py-1 rounded-xl border whitespace-nowrap ${
                          resolveMesPlan(c) === 1
                            ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800'
                            : 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800'
                        }`}
                      >
                        Mes {resolveMesPlan(c)}
                      </span>
                    ) : (
                      <select
                        value={resolveMesPlan(c)}
                        onChange={(e) => handleUpdateMesPlan(c.ID_COMERCIO, Number(e.target.value) as MesPlan)}
                        aria-label={`Mes asignado para ${c.COMERCIO}`}
                        className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border cursor-pointer focus:outline-none whitespace-nowrap ${
                          resolveMesPlan(c) === 1
                            ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800'
                            : 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800'
                        }`}
                      >
                        <option value={1}>Mes 1</option>
                        <option value={2}>Mes 2</option>
                      </select>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-center">
                    {readOnly ? (
                      <span className="inline-flex items-center justify-center px-3 py-1 bg-neutral-100 dark:bg-neutral-900 rounded-xl font-bold text-sm text-neutral-900 dark:text-white">
                        {c.cantidadUso ?? 0}
                      </span>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-2 py-1">
                        <button
                          type="button"
                          onClick={() => handleUpdateCantidadUso(c.ID_COMERCIO, -1)}
                          className="w-5 h-5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 flex items-center justify-center font-bold text-xs cursor-pointer"
                        >
                          -
                        </button>
                        <span className="w-8 text-center font-bold text-sm text-neutral-900 dark:text-white">
                          {c.cantidadUso ?? 0}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUpdateCantidadUso(c.ID_COMERCIO, 1)}
                          className="w-5 h-5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 flex items-center justify-center font-bold text-xs cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-center align-top">
                    <div className="inline-flex flex-col items-center gap-1">
                      {readOnly ? (
                        <span
                          className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border whitespace-nowrap ${
                            visitaEstado === 'Realizada'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                          }`}
                        >
                          {visitaEstado === 'Realizada' ? 'Visita Realizada' : 'Visita Pendiente'}
                        </span>
                      ) : (
                        <select
                          value={visitaEstado}
                          onChange={(e) => handleUpdateVisitaEstado(c.ID_COMERCIO, e.target.value as VisitaEstado)}
                          aria-label={`Estado de visita para ${c.COMERCIO}`}
                          className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border cursor-pointer focus:outline-none ${
                            visitaEstado === 'Realizada'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                          }`}
                        >
                          <option value="Pendiente">Pendiente</option>
                          <option value="Realizada">Realizada</option>
                        </select>
                      )}
                      {c.visitarFechaHora && (
                        <span className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                          {c.visitarFechaHora}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-center align-top">
                    <div className="inline-flex flex-col items-center gap-1">
                      {readOnly ? (
                        <span
                          className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border whitespace-nowrap ${
                            c.calcoEstado === 'Colocado' || c.calcoEstado === 'Verificado'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                              : c.calcoEstado === 'Entregado'
                              ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'
                              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                          }`}
                        >
                          {c.calcoEstado || 'Pendiente'}
                        </span>
                      ) : (
                        <select
                          value={c.calcoEstado || 'Pendiente'}
                          onChange={(e) => handleUpdateCalcoEstado(c.ID_COMERCIO, e.target.value as CalcoEstado)}
                          aria-label={`Estado del calco para ${c.COMERCIO}`}
                          className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border cursor-pointer focus:outline-none ${
                            c.calcoEstado === 'Colocado' || c.calcoEstado === 'Verificado'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                              : c.calcoEstado === 'Entregado'
                              ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'
                              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                          }`}
                        >
                          <option value="Pendiente">Pendiente</option>
                          <option value="Entregado">Entregado</option>
                          <option value="Colocado">Colocado</option>
                          <option value="Verificado">Verificado</option>
                        </select>
                      )}
                      {c.calcoFechaHora && (
                        <span className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                          {c.calcoFechaHora}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-center align-top">
                    <div className="inline-flex flex-col items-center gap-1">
                      {readOnly ? (
                        <span
                          className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border inline-flex items-center gap-1.5 whitespace-nowrap ${
                            c.carpita
                              ? 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800'
                              : 'bg-neutral-50 text-neutral-600 border-neutral-200 dark:bg-neutral-900 dark:text-neutral-300 dark:border-neutral-800'
                          }`}
                        >
                          <Tent className="w-3.5 h-3.5" />
                          <span>{c.carpita ? 'Carpita ✓' : 'Sin carpita'}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleCarpita(c.ID_COMERCIO)}
                          aria-pressed={Boolean(c.carpita)}
                          aria-label={`Marcar Carpita para ${c.COMERCIO}`}
                          className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border transition-all inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                            c.carpita
                              ? 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800'
                              : 'bg-neutral-50 text-neutral-600 border-neutral-200 hover:bg-neutral-100 dark:bg-neutral-900 dark:text-neutral-300 dark:border-neutral-800 dark:hover:bg-neutral-800'
                          }`}
                        >
                          <Tent className="w-3.5 h-3.5" />
                          <span>{c.carpita ? 'Carpita ✓' : 'Carpita'}</span>
                        </button>
                      )}
                      {c.carpitaFechaHora && (
                        <span className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                          {c.carpitaFechaHora}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300 text-xs max-w-xs truncate" title={c.OBSERVACIONES || ''}>
                    {c.OBSERVACIONES || <span className="text-neutral-400 italic">Sin observaciones</span>}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditComercioModal(c)}
                            title={`Editar ${c.COMERCIO}`}
                            className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-950/70 text-blue-700 dark:text-blue-300 text-xs font-semibold rounded-xl transition-all inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            title={`Eliminar ${c.COMERCIO}`}
                            aria-label={`Eliminar ${c.COMERCIO}`}
                            className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70 text-rose-600 dark:text-rose-400 text-xs font-semibold rounded-xl transition-all inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Eliminar</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedComercioId(isExpanded ? null : c.ID_COMERCIO)}
                        className="px-2.5 py-1.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-xs font-semibold rounded-xl transition-all inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <span>{isExpanded ? 'Ocultar' : 'Detalles'}</span>
                        {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </td>
                </tr>

                {isExpanded && (
                  <tr className="bg-neutral-50/80 dark:bg-neutral-900/60 border-t border-b border-neutral-200 dark:border-neutral-800">
                    <td colSpan={10} className="p-6">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div className="space-y-3">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                            <Building className="w-3.5 h-3.5 text-red-500" />
                            <span>Información General</span>
                          </h4>
                          <div className="space-y-1.5 text-xs text-neutral-600 dark:text-neutral-300">
                            <div><strong className="text-neutral-900 dark:text-white">ID:</strong> {c.ID_COMERCIO}</div>
                            <div><strong className="text-neutral-900 dark:text-white">Comercio:</strong> {c.COMERCIO}</div>
                            <div><strong className="text-neutral-900 dark:text-white">Dirección:</strong> {c.DIRECCION || '—'}</div>
                            <div><strong className="text-neutral-900 dark:text-white">Zona:</strong> {c.ZONA}</div>
                            <div><strong className="text-neutral-900 dark:text-white">Teléfono:</strong> {c.TELEFONO ? String(c.TELEFONO) : '—'}</div>
                            <div><strong className="text-neutral-900 dark:text-white">Encargado:</strong> {c.ENCARGADO || '—'}</div>
                          </div>
                        </div>

                        <div className="space-y-3">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                            <Tag className="w-3.5 h-3.5 text-amber-500" />
                            <span>Beneficios y Auditoría</span>
                          </h4>
                          <div className="space-y-1.5 text-xs text-neutral-600 dark:text-neutral-300">
                            <div><strong className="text-neutral-900 dark:text-white">Mes asignado:</strong> Mes {resolveMesPlan(c)}</div>
                            <div><strong className="text-neutral-900 dark:text-white">Descuento:</strong> {c.DESCUENTO || 'Sin descuento especificado'}</div>
                            <div><strong className="text-neutral-900 dark:text-white">Días de vigencia:</strong> {c.DIAS_VIGENCIA ? String(c.DIAS_VIGENCIA) : '—'}</div>
                            <div>
                              <strong className="text-neutral-900 dark:text-white">Estado de Visita:</strong>{' '}
                              {visitaEstado}
                              {c.visitarFechaHora ? ` (${c.visitarFechaHora})` : ''}
                            </div>
                            <div>
                              <strong className="text-neutral-900 dark:text-white">Estado de Calco:</strong>{' '}
                              {c.calcoEstado || 'Pendiente'}
                              {c.calcoFechaHora ? ` (${c.calcoFechaHora})` : ''}
                            </div>
                            <div>
                              <strong className="text-neutral-900 dark:text-white">Carpita:</strong>{' '}
                              {c.carpita ? 'Marcada' : 'Sin marcar'}
                              {c.carpitaFechaHora ? ` (${c.carpitaFechaHora})` : ''}
                            </div>
                            <div className="pt-1">
                              <strong className="text-neutral-900 dark:text-white block mb-1">Detalle del beneficio:</strong>
                              <p className="bg-white dark:bg-neutral-800 p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 whitespace-pre-wrap">
                                {c.DETALLE_BENEFICIO || 'Sin detalle de beneficio cargado'}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-3">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-blue-500" />
                            <span>Estado y Alta</span>
                          </h4>
                          <div className="space-y-1.5 text-xs text-neutral-600 dark:text-neutral-300">
                            <div>
                              <strong className="text-neutral-900 dark:text-white">Estado:</strong>{' '}
                              <span
                                className={`px-2 py-0.5 rounded font-medium ${
                                  c.ESTADO === 'ACTIVO'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                    : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                                }`}
                              >
                                {c.ESTADO || 'ACTIVO'}
                              </span>
                            </div>
                            <div><strong className="text-neutral-900 dark:text-white">Prioridad:</strong> {c.PRIORIDAD || 'MEDIO'}</div>
                            <div><strong className="text-neutral-900 dark:text-white">Fecha de alta:</strong> {c.FECHA_ALTA || 'No especificada'}</div>
                            {c.ultimaActualizacion && (
                              <div>
                                <strong className="text-neutral-900 dark:text-white">Última actualización:</strong>{' '}
                                <span className="font-mono">{c.ultimaActualizacion}</span>
                              </div>
                            )}
                            <div className="pt-1">
                              <strong className="text-neutral-900 dark:text-white block mb-1">Observaciones:</strong>
                              <p className="bg-white dark:bg-neutral-800 p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 whitespace-pre-wrap">
                                {c.OBSERVACIONES || 'Sin observaciones adicionales'}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const isReadOnlyMode = viewMode === 'historial' && Boolean(selectedHistoryPlan);
  const showingHistoryList = viewMode === 'historial' && !selectedHistoryPlan;

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1600px] mx-auto animate-fade-in">
      {/* Banner de Advertencia por Cambio de Mes (solo en Auditoría) */}
      {activeSection === 'auditoria' && isNewMonthPending && planMeta && (
        <div className="bg-amber-50 dark:bg-amber-950/60 border-2 border-amber-400 dark:border-amber-700 rounded-2xl p-5 shadow-md flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 bg-amber-100 dark:bg-amber-900/70 text-amber-700 dark:text-amber-300 rounded-xl shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-amber-950 dark:text-amber-100">
                Nuevo mes iniciado ({currentMonthLabel}) — Plan de {planMeta.activeMonthLabel} pendiente de cierre
              </h2>
              <p className="text-xs md:text-sm text-amber-900/85 dark:text-amber-200/90 mt-1">
                Guardá una copia del plan de <strong>{planMeta.activeMonthLabel}</strong> en el historial y pasá automáticamente los{' '}
                <strong>{visitasPendientesCount}</strong> comercios con <strong>visita pendiente</strong> al nuevo plan mensual.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleGenerarNuevoPlanAuditoria}
            className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-sm font-bold transition-all flex items-center gap-2 shrink-0 cursor-pointer shadow-sm"
          >
            <Sparkles className="w-4 h-4" />
            <span>Generar nuevo plan de auditoría</span>
          </button>
        </div>
      )}

      {/* Aviso de confirmación */}
      {actionNotice && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl px-4 py-3 text-xs md:text-sm text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-4">
          <span>{actionNotice}</span>
          <div className="flex items-center gap-3 shrink-0">
            {activeSection === 'prospectos' && (
              <button
                type="button"
                onClick={() => {
                  setActiveSection('auditoria');
                  setViewMode('actual');
                  setSelectedHistoryId(null);
                }}
                className="text-xs font-bold underline cursor-pointer text-emerald-800 dark:text-emerald-100"
              >
                Ver en Auditoría
              </button>
            )}
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-xs font-semibold underline cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-red-600 via-rose-600 to-amber-600 rounded-2xl p-6 md:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 bg-black/20 backdrop-blur-md px-3 py-1 rounded-full text-xs font-medium mb-3">
              {activeSection === 'prospectos' ? (
                <Handshake className="w-3.5 h-3.5 text-amber-300" />
              ) : (
                <Building className="w-3.5 h-3.5 text-amber-300" />
              )}
              <span>
                {activeSection === 'prospectos'
                  ? 'Gestión Comercial · Prospectos / Negociación'
                  : `Auditoría Mensual · ${planMeta?.activeMonthLabel || currentMonthLabel}`}
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">
              {activeSection === 'prospectos' ? 'Prospectos / Negociación' : 'Directorio de Comercios'}
            </h1>
            <p className="text-white/80 text-sm mt-1 max-w-2xl">
              {activeSection === 'prospectos'
                ? 'Registrá comercios en negociación separados del plan de auditoría y pasalos a Auditoría cuando estén listos.'
                : 'Seguimiento separado de estado de visita (realizada vs. pendiente), calcos, carpitas, cantidad de usos e historial mensual.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {activeSection === 'prospectos' ? (
              <button
                type="button"
                onClick={openNewProspectoModal}
                className="px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl text-sm font-semibold transition-all flex items-center gap-2 cursor-pointer shadow-sm whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Nuevo prospecto</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={openNewComercioModal}
                  className="px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl text-sm font-semibold transition-all flex items-center gap-2 cursor-pointer shadow-sm whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nuevo comercio</span>
                </button>
                <button
                  type="button"
                  onClick={handleDescargarExcelClick}
                  className="px-4 py-2.5 bg-white text-red-700 hover:bg-neutral-100 rounded-xl text-sm font-semibold transition-all flex items-center gap-2 cursor-pointer shadow-sm whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Descargar Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={exportarCsvComercios}
                  className="px-4 py-2.5 bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/20 rounded-xl text-sm font-semibold transition-all flex items-center gap-2 cursor-pointer shadow-sm whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Exportar CSV</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Selector Principal de Subsección: Auditoría vs Prospectos / Negociación */}
      <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-2 shadow-sm flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveSection('auditoria')}
          className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer tabular-nums whitespace-nowrap ${
            activeSection === 'auditoria'
              ? 'bg-red-600 text-white shadow-sm'
              : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
          }`}
        >
          <Building className="w-4 h-4" />
          <span>Auditoría ({comercios.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('prospectos')}
          className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer tabular-nums whitespace-nowrap ${
            activeSection === 'prospectos'
              ? 'bg-amber-600 text-white shadow-sm'
              : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
          }`}
        >
          <Handshake className="w-4 h-4" />
          <span>Prospectos / Negociación ({prospectos.length})</span>
        </button>
      </div>

      {activeSection === 'prospectos' ? (
        <>
          {/* Barra de control de Prospectos / Negociación */}
          <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Buscar prospecto por comercio, dirección, encargado o propuesta..."
                  value={prospectoSearch}
                  onChange={(e) => setProspectoSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-all"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={prospectoEstadoFilter}
                  onChange={(e) => setProspectoEstadoFilter(e.target.value as 'TODOS' | ProspectoEstado)}
                  aria-label="Filtrar prospectos por estado de negociación"
                  className="bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                >
                  <option value="TODOS">Todos los estados ({prospectos.length})</option>
                  {PROSPECTO_ESTADOS.map((est) => (
                    <option key={est} value={est}>
                      {est}
                    </option>
                  ))}
                </select>

                <select
                  value={prospectoZonaFilter}
                  onChange={(e) => setProspectoZonaFilter(e.target.value)}
                  aria-label="Filtrar prospectos por zona"
                  className="bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                >
                  <option value="TODAS">Todas las zonas</option>
                  {prospectosZonasDisponibles.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={openNewProspectoModal}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs md:text-sm font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nuevo prospecto</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800/60 text-xs text-neutral-500 dark:text-neutral-400">
              <div>
                Mostrando <strong className="text-neutral-900 dark:text-white">{filteredProspectos.length}</strong> de {prospectos.length} prospectos (separados de Auditoría y del reparto 50/50)
              </div>
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span>
                  Por visitar:{' '}
                  <strong className="text-amber-600">
                    {prospectos.filter((p) => p.estadoNegociacion === 'Por visitar').length}
                  </strong>
                </span>
                <span>
                  En negociación:{' '}
                  <strong className="text-blue-600">
                    {prospectos.filter((p) => p.estadoNegociacion === 'En negociación').length}
                  </strong>
                </span>
                <span>
                  Aprobados para alta:{' '}
                  <strong className="text-emerald-600">
                    {prospectos.filter((p) => p.estadoNegociacion === 'Aprobado para alta').length}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {filteredProspectos.length === 0 ? (
            <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-14 text-center space-y-4">
              <Handshake className="w-12 h-12 text-neutral-300 dark:text-neutral-700 mx-auto" />
              <div className="space-y-1">
                <h3 className="font-semibold text-neutral-800 dark:text-neutral-200 text-lg">
                  {prospectos.length === 0
                    ? 'Todavía no hay prospectos cargados'
                    : 'No se encontraron prospectos con esos filtros'}
                </h3>
                <p className="text-sm text-neutral-500 max-w-md mx-auto">
                  {prospectos.length === 0
                    ? 'Cargá comercios que estés visitando o negociando acá antes de pasarlos al plan de auditoría.'
                    : 'Probá limpiando la búsqueda o seleccionando otro estado de negociación.'}
                </p>
              </div>
              {prospectos.length === 0 && (
                <button
                  type="button"
                  onClick={openNewProspectoModal}
                  className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nuevo prospecto</span>
                </button>
              )}
            </div>
          ) : (
            <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-100 dark:border-neutral-800 text-[11px] font-semibold text-neutral-400 uppercase tracking-wider bg-neutral-50/50 dark:bg-neutral-900/30">
                      <th className="py-3 px-4">Comercio</th>
                      <th className="py-3 px-4">Dirección / Zona</th>
                      <th className="py-3 px-4">Contacto</th>
                      <th className="py-3 px-4">Propuesta / Beneficio</th>
                      <th className="py-3 px-4 text-center">Estado de negociación</th>
                      <th className="py-3 px-4">Observaciones</th>
                      <th className="py-3 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60 text-sm">
                    {filteredProspectos.map((p) => (
                      <tr key={p.id} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-900/40 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-neutral-900 dark:text-white">{p.COMERCIO}</div>
                          <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
                            Alta: {p.fechaCreacion}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300">
                          <div className="text-xs">{p.DIRECCION || '—'}</div>
                          <div className="text-[11px] text-neutral-400 flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 text-amber-500" />
                            <span>{p.ZONA}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-neutral-600 dark:text-neutral-300 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                            <span>{p.ENCARGADO || '—'}</span>
                          </div>
                          <div className="flex items-center gap-1.5 font-mono">
                            <Phone className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                            <span>{p.TELEFONO || '—'}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-neutral-700 dark:text-neutral-200 max-w-xs">
                          <p className="line-clamp-2 whitespace-pre-wrap" title={p.propuestaBeneficio || ''}>
                            {p.propuestaBeneficio || <span className="text-neutral-400 italic">Sin propuesta cargada</span>}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <select
                            value={p.estadoNegociacion}
                            onChange={(e) => handleUpdateProspectoEstado(p.id, e.target.value as ProspectoEstado)}
                            aria-label={`Estado de negociación para ${p.COMERCIO}`}
                            className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border cursor-pointer focus:outline-none whitespace-nowrap ${
                              p.estadoNegociacion === 'Aprobado para alta'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                : p.estadoNegociacion === 'En negociación'
                                ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'
                                : p.estadoNegociacion === 'En pausa'
                                ? 'bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-neutral-900 dark:text-neutral-400 dark:border-neutral-800'
                                : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                            }`}
                          >
                            {PROSPECTO_ESTADOS.map((est) => (
                              <option key={est} value={est}>
                                {est}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-neutral-600 dark:text-neutral-300 max-w-xs">
                          <p className="line-clamp-2 whitespace-pre-wrap" title={p.OBSERVACIONES || ''}>
                            {p.OBSERVACIONES || <span className="text-neutral-400 italic">Sin observaciones</span>}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handlePasarProspectoAAuditoria(p)}
                              title={`Pasar ${p.COMERCIO} a Auditoría`}
                              className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl transition-all inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shadow-sm"
                            >
                              <ArrowRightCircle className="w-3.5 h-3.5" />
                              <span>Pasar a Auditoría</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditProspectoModal(p)}
                              title={`Editar ${p.COMERCIO}`}
                              className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-950/70 text-blue-700 dark:text-blue-300 text-xs font-semibold rounded-xl transition-all inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Editar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteProspectoTarget(p)}
                              title={`Eliminar ${p.COMERCIO}`}
                              aria-label={`Eliminar prospecto ${p.COMERCIO}`}
                              className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70 text-rose-600 dark:text-rose-400 text-xs font-semibold rounded-xl transition-all inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Eliminar</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          {/* Selector de Vista de Auditoría: Plan Actual vs Planes Anteriores + Acciones del Plan */}
          <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setViewMode('actual');
                  setSelectedHistoryId(null);
                  setExpandedComercioId(null);
                }}
                className={`px-4 py-2 rounded-xl text-xs md:text-sm font-semibold transition-all flex items-center gap-2 cursor-pointer ${
                  viewMode === 'actual'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800'
                }`}
              >
                <CalendarClock className="w-4 h-4" />
                <span>Plan actual ({planMeta?.activeMonthLabel || currentMonthLabel})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setViewMode('historial');
                  setExpandedComercioId(null);
                }}
                className={`px-4 py-2 rounded-xl text-xs md:text-sm font-semibold transition-all flex items-center gap-2 cursor-pointer ${
                  viewMode === 'historial'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800'
                }`}
              >
                <History className="w-4 h-4" />
                <span>Planes anteriores ({planHistory.length})</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              {viewMode === 'actual' && (
                <>
                  {planMeta?.carryOverFromLabel && (
                    <span className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 font-medium">
                      Trasladados desde {planMeta.carryOverFromLabel}: {planMeta.carryOverCount ?? comercios.length}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleGenerarNuevoPlanAuditoria}
                    className="px-3.5 py-2 rounded-xl bg-neutral-900 dark:bg-neutral-800 hover:bg-neutral-800 dark:hover:bg-neutral-700 text-white font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>Generar nuevo plan de auditoría</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRestaurarNominaCompleta}
                    title="Recargar todos los comercios desde la hoja COMERCIOS"
                    className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Cargar nómina completa</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Vista de lista de Planes Anteriores */}
      {showingHistoryList ? (
        <div className="space-y-4">
          {planHistory.length === 0 ? (
            <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-14 text-center space-y-3">
              <History className="w-12 h-12 text-neutral-300 dark:text-neutral-700 mx-auto" />
              <h3 className="font-semibold text-neutral-800 dark:text-neutral-200 text-lg">
                Todavía no hay planes anteriores guardados
              </h3>
              <p className="text-sm text-neutral-500 max-w-md mx-auto">
                Cuando comience un nuevo mes o generes un nuevo plan de auditoría, el plan cerrado se archivará aquí automáticamente.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {planHistory.map((plan) => (
                <div
                  key={plan.id}
                  className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-lg text-neutral-900 dark:text-white">{plan.monthLabel}</h3>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-900 text-neutral-500">
                        {plan.monthKey}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500">
                      Archivado: <strong className="text-neutral-700 dark:text-neutral-300">{plan.archivedAt}</strong>
                    </p>
                    <div className="grid grid-cols-3 gap-2 pt-2">
                      <div className="bg-neutral-50 dark:bg-neutral-900 rounded-xl p-2.5 text-center">
                        <div className="text-[11px] text-neutral-500">Total</div>
                        <div className="font-bold text-neutral-900 dark:text-white text-base">{plan.totalComercios}</div>
                      </div>
                      <div className="bg-emerald-50 dark:bg-emerald-950/30 rounded-xl p-2.5 text-center">
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-300">Realizadas</div>
                        <div className="font-bold text-emerald-700 dark:text-emerald-300 text-base">{plan.visitasRealizadas}</div>
                      </div>
                      <div className="bg-amber-50 dark:bg-amber-950/30 rounded-xl p-2.5 text-center">
                        <div className="text-[11px] text-amber-700 dark:text-amber-300">Pendientes</div>
                        <div className="font-bold text-amber-700 dark:text-amber-300 text-base">{plan.visitasPendientes}</div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedHistoryId(plan.id);
                        setExpandedComercioId(null);
                      }}
                      className="flex-1 px-3 py-2 rounded-xl bg-neutral-900 dark:bg-neutral-800 hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver plan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportPlanToExcel(plan.items, plan.monthLabel, `${plan.monthKey}_historial`)}
                      className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Descargar Excel (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHistoryPlan(plan.id)}
                      aria-label={`Eliminar plan ${plan.monthLabel}`}
                      className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-400 hover:text-rose-600 hover:border-rose-200 dark:hover:border-rose-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Cabecera contextual cuando se inspecciona un plan guardado del historial */}
          {isReadOnlyMode && selectedHistoryPlan && (
            <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-2xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3 text-xs md:text-sm text-blue-900 dark:text-blue-200">
                <History className="w-4 h-4 shrink-0" />
                <span>
                  Viendo plan guardado de <strong>{selectedHistoryPlan.monthLabel}</strong> (archivado el {selectedHistoryPlan.archivedAt}) · Solo lectura
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedHistoryId(null);
                  setExpandedComercioId(null);
                }}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-neutral-900 border border-blue-200 dark:border-blue-800 text-xs font-semibold text-blue-800 dark:text-blue-200 inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Volver al historial</span>
              </button>
            </div>
          )}

          {/* Control Bar: Search, Zone Filter, Visita Filter, Mes 1 / Mes 2, Grouping */}
          <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-sm space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Buscar comercio, dirección, ID u observaciones..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500 transition-all"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <Filter className="w-4 h-4 text-neutral-400" />
                  <select
                    value={selectedZona}
                    onChange={(e) => setSelectedZona(e.target.value)}
                    aria-label="Filtrar por zona"
                    className="bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  >
                    <option value="TODAS">Todas las zonas ({activeDataset.length})</option>
                    {zonasDisponibles.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Filtro por Estado de Visita */}
                <select
                  value={selectedVisitaFilter}
                  onChange={(e) => setSelectedVisitaFilter(e.target.value as 'TODAS' | VisitaEstado)}
                  aria-label="Filtrar por estado de visita"
                  className="bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-red-500/30"
                >
                  <option value="TODAS">Todas las visitas</option>
                  <option value="Pendiente">Visita pendiente</option>
                  <option value="Realizada">Visita realizada</option>
                </select>

                <div className="inline-flex bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => setSelectedMes('TODOS')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer tabular-nums whitespace-nowrap ${
                      selectedMes === 'TODOS'
                        ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-sm'
                        : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    Todos ({activeDataset.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMes('MES_1')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer tabular-nums whitespace-nowrap ${
                      selectedMes === 'MES_1'
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    Mes 1 ({mes1Count})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMes('MES_2')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer tabular-nums whitespace-nowrap ${
                      selectedMes === 'MES_2'
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    Mes 2 ({mes2Count})
                  </button>
                </div>

                {!isReadOnlyMode && (
                  <button
                    type="button"
                    onClick={handleRebalancear5050}
                    title="Repartir automáticamente Mes 1 y Mes 2 50/50 por zona, dirección y prioridad"
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
                  >
                    <Shuffle className="w-3.5 h-3.5 text-red-600" />
                    <span>Rebalancear 50/50</span>
                  </button>
                )}

                {/* Menú desplegable "Agrupar" con sub-botones */}
                <div className="relative" ref={groupMenuRef}>
                  <button
                    type="button"
                    onClick={() => setIsGroupMenuOpen((prev) => !prev)}
                    aria-expanded={isGroupMenuOpen}
                    aria-haspopup="menu"
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 border cursor-pointer whitespace-nowrap ${
                      groupByMode !== 'none'
                        ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                        : 'bg-neutral-50 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <Layers className="w-4 h-4" />
                    <span>
                      Agrupar:{' '}
                      {GROUP_OPTIONS.find((opt) => opt.id === groupByMode)?.label || 'Sin agrupar'}
                    </span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isGroupMenuOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {isGroupMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 mt-2 w-72 bg-white dark:bg-[#16161f] border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-xl p-1.5 z-40 space-y-1"
                    >
                      {GROUP_OPTIONS.map((opt) => {
                        const isActive = groupByMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setGroupByMode(opt.id);
                              setIsGroupMenuOpen(false);
                            }}
                            className={`w-full text-left px-3 py-2 rounded-xl transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                              isActive
                                ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                                : 'hover:bg-neutral-100 dark:hover:bg-neutral-800/70 text-neutral-800 dark:text-neutral-200'
                            }`}
                          >
                            <div>
                              <div className="text-xs font-semibold">{opt.label}</div>
                              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                {opt.description}
                              </div>
                            </div>
                            {isActive && <Check className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800/60 text-xs text-neutral-500 dark:text-neutral-400">
              <div>
                Mostrando <span className="font-semibold text-neutral-900 dark:text-white">{filteredComercios.length}</span> de {activeDataset.length} comercios
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  Visitas realizadas:{' '}
                  <strong className="text-emerald-600">
                    {activeDataset.filter((c) => resolveVisitaEstado(c) === 'Realizada').length}
                  </strong>
                </span>
                <span>
                  Visitas pendientes:{' '}
                  <strong className="text-amber-600">
                    {activeDataset.filter((c) => resolveVisitaEstado(c) !== 'Realizada').length}
                  </strong>
                </span>
                <span>
                  Activos: <strong className="text-emerald-600">{activeDataset.filter((c) => c.ESTADO === 'ACTIVO').length}</strong>
                </span>
                <span>
                  Inactivos: <strong className="text-rose-600">{activeDataset.filter((c) => c.ESTADO !== 'ACTIVO').length}</strong>
                </span>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 space-y-3">
              <RefreshCw className="w-8 h-8 text-red-600 animate-spin" />
              <p className="text-sm text-neutral-500">Cargando directorio de comercios...</p>
            </div>
          ) : error ? (
            <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-2xl p-6 text-center text-rose-800 dark:text-rose-200">
              <p className="font-semibold">{error}</p>
              <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">Verificá que el archivo de datos esté disponible en el servidor.</p>
            </div>
          ) : filteredComercios.length === 0 ? (
            <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-16 text-center space-y-3">
              <Building className="w-12 h-12 text-neutral-300 dark:text-neutral-700 mx-auto" />
              <h3 className="font-semibold text-neutral-800 dark:text-neutral-200 text-lg">No se encontraron comercios</h3>
              <p className="text-sm text-neutral-500 max-w-sm mx-auto">Probá cambiando los filtros de búsqueda o seleccioná otra zona.</p>
            </div>
          ) : groupByMode !== 'none' ? (
            <div className="space-y-6">
              {groupedData.map(([groupKey, items]) => {
                const isCollapsed = Boolean(collapsedGroups[`${groupByMode}:${groupKey}`]);
                const renderGroupIcon = () => {
                  if (groupByMode === 'mes') {
                    return (
                      <CalendarClock
                        className={`w-4 h-4 ${groupKey === 'Mes 1' ? 'text-sky-600' : 'text-indigo-600'}`}
                      />
                    );
                  }
                  if (groupByMode === 'pendientes') {
                    return groupKey === 'Resueltos' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                    );
                  }
                  if (groupByMode === 'estado') {
                    return (
                      <ShieldCheck
                        className={`w-4 h-4 ${groupKey === 'ACTIVO' ? 'text-emerald-600' : 'text-rose-600'}`}
                      />
                    );
                  }
                  return <MapPin className="w-4 h-4 text-red-600" />;
                };

                const groupIconBg =
                  groupByMode === 'mes'
                    ? groupKey === 'Mes 1'
                      ? 'bg-sky-100 dark:bg-sky-950/50'
                      : 'bg-indigo-100 dark:bg-indigo-950/50'
                    : groupByMode === 'pendientes'
                    ? groupKey === 'Resueltos'
                      ? 'bg-emerald-100 dark:bg-emerald-950/50'
                      : 'bg-amber-100 dark:bg-amber-950/50'
                    : groupByMode === 'estado'
                    ? groupKey === 'ACTIVO'
                      ? 'bg-emerald-100 dark:bg-emerald-950/50'
                      : 'bg-rose-100 dark:bg-rose-950/50'
                    : 'bg-red-100 dark:bg-red-950/50';

                return (
                  <div
                    key={groupKey}
                    className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm"
                  >
                    <button
                      type="button"
                      onClick={() => toggleCollapseGroup(groupKey)}
                      className="w-full px-6 py-4 bg-neutral-50 dark:bg-neutral-900/80 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-left cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span className={`p-2 rounded-xl ${groupIconBg}`}>{renderGroupIcon()}</span>
                        <div>
                          <h3 className="font-bold text-neutral-900 dark:text-white text-base">{groupKey}</h3>
                          <p className="text-xs text-neutral-500">
                            {items.length} {items.length === 1 ? 'comercio registrado' : 'comercios registrados'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-neutral-400">
                        <span className="text-xs font-semibold px-2.5 py-1 bg-neutral-200 dark:bg-neutral-800 rounded-full tabular-nums">
                          {items.length}
                        </span>
                        {isCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                      </div>
                    </button>

                    {!isCollapsed && renderComerciosTable(items, isReadOnlyMode)}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm">
              {renderComerciosTable(filteredComercios, isReadOnlyMode)}
            </div>
          )}
        </>
      )}
        </>
      )}

      {/* Modal: Nuevo Comercio / Editar Comercio */}
      {isFormModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="comercio-modal-title"
        >
          <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-4">
              <div>
                <h2 id="comercio-modal-title" className="text-lg font-bold text-neutral-900 dark:text-white">
                  {editingOriginalId ? 'Editar comercio' : 'Nuevo comercio'}
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {editingOriginalId
                    ? `Modificá los datos de ${editingOriginalId}. Se guardará la fecha y hora de actualización.`
                    : `Si dejás el ID vacío, se asignará automáticamente (${suggestedNextId}).`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormModalOpen(false)}
                aria-label="Cerrar formulario"
                className="p-2 rounded-xl text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveComercioForm} className="p-6 overflow-y-auto space-y-4">
              {formError && (
                <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-medium px-4 py-3 rounded-xl">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    ID (opcional al crear)
                  </label>
                  <input
                    type="text"
                    value={formState.ID_COMERCIO}
                    onChange={(e) => setFormState({ ...formState, ID_COMERCIO: e.target.value })}
                    placeholder={suggestedNextId}
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm font-mono text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Comercio <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.COMERCIO}
                    onChange={(e) => setFormState({ ...formState, COMERCIO: e.target.value })}
                    placeholder="Nombre del comercio"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Dirección
                  </label>
                  <input
                    type="text"
                    value={formState.DIRECCION}
                    onChange={(e) => setFormState({ ...formState, DIRECCION: e.target.value })}
                    placeholder="Calle y altura"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Zona
                  </label>
                  <input
                    type="text"
                    list="comercios-zonas-list"
                    value={formState.ZONA}
                    onChange={(e) => setFormState({ ...formState, ZONA: e.target.value })}
                    placeholder="Sin zona"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  />
                  <datalist id="comercios-zonas-list">
                    {zonasDisponibles.map((z) => (
                      <option key={z} value={z} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Teléfono
                  </label>
                  <input
                    type="text"
                    value={formState.TELEFONO}
                    onChange={(e) => setFormState({ ...formState, TELEFONO: e.target.value })}
                    placeholder="Ej. 3815123456"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Encargado
                  </label>
                  <input
                    type="text"
                    value={formState.ENCARGADO}
                    onChange={(e) => setFormState({ ...formState, ENCARGADO: e.target.value })}
                    placeholder="Nombre del encargado"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Prioridad
                  </label>
                  <select
                    value={formState.PRIORIDAD}
                    onChange={(e) => setFormState({ ...formState, PRIORIDAD: e.target.value })}
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  >
                    <option value="ALTO">ALTO</option>
                    <option value="MEDIO">MEDIO</option>
                    <option value="BAJO">BAJO</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Estado
                  </label>
                  <select
                    value={formState.ESTADO}
                    onChange={(e) => setFormState({ ...formState, ESTADO: e.target.value })}
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  >
                    <option value="ACTIVO">ACTIVO</option>
                    <option value="INACTIVO">INACTIVO</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Descuento
                  </label>
                  <input
                    type="text"
                    value={formState.DESCUENTO}
                    onChange={(e) => setFormState({ ...formState, DESCUENTO: e.target.value })}
                    placeholder="Ej. 20% OFF"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Días de vigencia
                  </label>
                  <input
                    type="text"
                    value={formState.DIAS_VIGENCIA}
                    onChange={(e) => setFormState({ ...formState, DIAS_VIGENCIA: e.target.value })}
                    placeholder="Ej. Lunes a Viernes"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Mes del plan (asignación Mes 1 / Mes 2)
                  </label>
                  <select
                    value={formState.MES_PLAN}
                    onChange={(e) => setFormState({ ...formState, MES_PLAN: e.target.value as 'AUTO' | '1' | '2' })}
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  >
                    {!editingOriginalId && (
                      <option value="AUTO">
                        Automático según zona, dirección y equilibrio 50/50 (asignará a Mes {autoAssignedPreviewMes})
                      </option>
                    )}
                    <option value="1">Mes 1</option>
                    <option value="2">Mes 2</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Detalle del beneficio
                </label>
                <textarea
                  rows={2}
                  value={formState.DETALLE_BENEFICIO}
                  onChange={(e) => setFormState({ ...formState, DETALLE_BENEFICIO: e.target.value })}
                  placeholder="Condiciones, topes o descripción del beneficio"
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Observaciones
                </label>
                <textarea
                  rows={2}
                  value={formState.OBSERVACIONES}
                  onChange={(e) => setFormState({ ...formState, OBSERVACIONES: e.target.value })}
                  placeholder="Notas adicionales para la auditoría"
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-200 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setIsFormModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-sm font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  <Save className="w-4 h-4" />
                  <span>{editingOriginalId ? 'Guardar cambios' : 'Crear comercio'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirmación de Eliminación (Auditoría) */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-comercio-title"
        >
          <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 id="delete-comercio-title" className="text-base font-bold text-neutral-900 dark:text-white">
                  Confirmar eliminación
                </h3>
                <p className="text-xs md:text-sm text-neutral-600 dark:text-neutral-300 mt-1">
                  ¿Estás seguro de que querés eliminar el comercio{' '}
                  <strong>{deleteTarget.COMERCIO}</strong> ({deleteTarget.ID_COMERCIO})? Esta acción se guardará en el listado actual.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-xs md:text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteComercio}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs md:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Eliminar comercio</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Nuevo Prospecto / Editar Prospecto */}
      {isProspectoModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="prospecto-modal-title"
        >
          <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-4">
              <div>
                <h2 id="prospecto-modal-title" className="text-lg font-bold text-neutral-900 dark:text-white">
                  {editingProspectoId ? 'Editar prospecto' : 'Nuevo prospecto'}
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Los prospectos se guardan separados de Auditoría hasta que uses &quot;Pasar a Auditoría&quot;.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsProspectoModalOpen(false)}
                aria-label="Cerrar formulario de prospecto"
                className="p-2 rounded-xl text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProspectoForm} className="p-6 overflow-y-auto space-y-4">
              {prospectoFormError && (
                <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-medium px-4 py-3 rounded-xl">
                  {prospectoFormError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Comercio <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={prospectoForm.COMERCIO}
                    onChange={(e) => setProspectoForm({ ...prospectoForm, COMERCIO: e.target.value })}
                    placeholder="Nombre del comercio"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Dirección
                  </label>
                  <input
                    type="text"
                    value={prospectoForm.DIRECCION}
                    onChange={(e) => setProspectoForm({ ...prospectoForm, DIRECCION: e.target.value })}
                    placeholder="Calle y altura"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Zona
                  </label>
                  <input
                    type="text"
                    list="prospectos-zonas-list"
                    value={prospectoForm.ZONA}
                    onChange={(e) => setProspectoForm({ ...prospectoForm, ZONA: e.target.value })}
                    placeholder="Sin zona"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                  <datalist id="prospectos-zonas-list">
                    {Array.from(new Set([...zonasDisponibles, ...prospectosZonasDisponibles]))
                      .sort((a, b) => a.localeCompare(b, 'es'))
                      .map((z) => (
                        <option key={z} value={z} />
                      ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Teléfono
                  </label>
                  <input
                    type="text"
                    value={prospectoForm.TELEFONO}
                    onChange={(e) => setProspectoForm({ ...prospectoForm, TELEFONO: e.target.value })}
                    placeholder="Ej. 3815123456"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Encargado
                  </label>
                  <input
                    type="text"
                    value={prospectoForm.ENCARGADO}
                    onChange={(e) => setProspectoForm({ ...prospectoForm, ENCARGADO: e.target.value })}
                    placeholder="Nombre del encargado"
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Estado de negociación
                  </label>
                  <select
                    value={prospectoForm.estadoNegociacion}
                    onChange={(e) =>
                      setProspectoForm({ ...prospectoForm, estadoNegociacion: e.target.value as ProspectoEstado })
                    }
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  >
                    {PROSPECTO_ESTADOS.map((est) => (
                      <option key={est} value={est}>
                        {est}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Propuesta / Beneficio a negociar
                </label>
                <textarea
                  rows={2}
                  value={prospectoForm.propuestaBeneficio}
                  onChange={(e) => setProspectoForm({ ...prospectoForm, propuestaBeneficio: e.target.value })}
                  placeholder="Ej. 15% de descuento los días miércoles en efectivo"
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Observaciones
                </label>
                <textarea
                  rows={2}
                  value={prospectoForm.OBSERVACIONES}
                  onChange={(e) => setProspectoForm({ ...prospectoForm, OBSERVACIONES: e.target.value })}
                  placeholder="Notas de seguimiento, horarios de contacto o avances"
                  className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-200 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setIsProspectoModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-sm font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  <Save className="w-4 h-4" />
                  <span>{editingProspectoId ? 'Guardar cambios' : 'Guardar prospecto'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirmación de Eliminación (Prospecto) */}
      {deleteProspectoTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-prospecto-title"
        >
          <div className="bg-white dark:bg-[#121218] border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 id="delete-prospecto-title" className="text-base font-bold text-neutral-900 dark:text-white">
                  Eliminar prospecto
                </h3>
                <p className="text-xs md:text-sm text-neutral-600 dark:text-neutral-300 mt-1">
                  ¿Estás seguro de que querés eliminar el prospecto{' '}
                  <strong>{deleteProspectoTarget.COMERCIO}</strong> de la lista de negociación?
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteProspectoTarget(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-xs md:text-sm font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteProspecto}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs md:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Eliminar prospecto</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
