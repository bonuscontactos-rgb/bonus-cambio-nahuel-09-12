import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  ClipboardPlus,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Gift,
  Image as ImageIcon,
  Layers,
  Loader2,
  Megaphone,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_COMPANY_CONFIG,
  MARKETING_CAMPAIGN_STATUSES,
  MARKETING_CAMPAIGN_TYPES,
  MARKETING_DELIVERABLE_CHANNELS,
  MARKETING_DELIVERABLE_FORMATS,
  MARKETING_DELIVERABLE_STATUSES,
  MARKETING_ESPECIAL_RUBROS,
  MARKETING_PRESET_COMMUNITIES,
  resolveMarketingDeliverableStatus,
  type Company,
  type CompanyConfig,
  type MarketingCampaignStatus,
  type MarketingCampaignType,
  type MarketingDeliverableChannel,
  type MarketingDeliverableFormat,
  type MarketingDeliverableStatus,
  type MarketingEspecial,
  type MarketingLog,
  type MarketingReelSorteo,
  type MetaReport,
  type PlanTask,
} from '../types';
import {
  formatNumber,
  parseMetaCsvBundle,
  readMetaCsvFile,
  sanitizeFirestoreId,
  type MetaCsvBundleResult,
} from '../utils/calculations';
import { exportMarketingExcel } from '../utils/planHelpers';
import { QuickTaskModal } from '../components/QuickTaskModal';

interface MarketingViewProps {
  companies: Company[];
  config?: CompanyConfig;
  authToken?: string | null;
  metaReports: MetaReport[];
  marketingLogs: MarketingLog[];
  marketingEspeciales: MarketingEspecial[];
  marketingReelsSorteos: MarketingReelSorteo[];
  onAddMetaReport: (report: MetaReport) => void;
  onDeleteMetaReport: (id: string) => void;
  onSaveMarketingLog: (log: MarketingLog) => void;
  onDeleteMarketingLog?: (id: string) => void;
  onSaveMarketingEspecial: (especial: MarketingEspecial) => void;
  onDeleteMarketingEspecial: (id: string) => void;
  onAddMarketingReelSorteo: (item: MarketingReelSorteo) => void;
  onUpdateMarketingReelSorteo: (item: MarketingReelSorteo) => void;
  onDeleteMarketingReelSorteo: (id: string) => void;
  onAddPlanTask: (task: PlanTask) => void;
}

type MarketingSubModule = 'campanas' | 'contenidos' | 'reportes';
type ReportInputMode = 'csv' | 'vision';

const SAMPLE_META_CSV_PACK: Array<{ name: string; content: string }> = [
  {
    name: 'Alcance.csv',
    content: `sep=,
"Alcance"

"Fecha","Alcance de Instagram","Alcance de Facebook"
"2026-12-01","4.820","1.410"
"2026-12-02","5.310","1.520"
"2026-12-03","6.940","1.890"
"2026-12-04","9.450","2.310"
"2026-12-05","7.180","1.760"
"2026-12-06","6.420","1.590"`,
  },
  {
    name: 'Visualizaciones.csv',
    content: `"Visualizaciones"

"Fecha","Principal","Comparación"
"2026-12-01","11.400","9.200"
"2026-12-02","12.850","10.100"
"2026-12-03","16.920","11.400"
"2026-12-04","23.400","12.800"
"2026-12-05","17.650","11.900"
"2026-12-06","15.320","10.600"`,
  },
  {
    name: 'Visitas.csv',
    content: `"Visitas al perfil"

"Fecha","Principal"
"2026-12-01","310"
"2026-12-02","345"
"2026-12-03","490"
"2026-12-04","680"
"2026-12-05","512"
"2026-12-06","448"`,
  },
  {
    name: 'Interacciones.csv',
    content: `"Interacciones con el contenido"

"Fecha","Principal"
"2026-12-01","415"
"2026-12-02","488"
"2026-12-03","720"
"2026-12-04","1.080"
"2026-12-05","790"
"2026-12-06","642"`,
  },
  {
    name: 'Clics en el enlace.csv',
    content: `"Clics en el enlace"

"Fecha","Principal"
"2026-12-01","94"
"2026-12-02","118"
"2026-12-03","164"
"2026-12-04","246"
"2026-12-05","182"
"2026-12-06","151"`,
  },
  {
    name: 'Seguidores.csv',
    content: `"Seguidores de Instagram"

"Fecha","Principal"
"2026-12-01","38"
"2026-12-02","44"
"2026-12-03","62"
"2026-12-04","95"
"2026-12-05","68"
"2026-12-06","54"`,
  },
  {
    name: 'Contenido.csv',
    content: `"Hora de publicación","Tipo de publicación","Descripción","Alcance","Visualizaciones","Me gusta y reacciones","Comentarios","Veces que se compartió","Veces guardado","Clics en el enlace"
"2026-12-04","Reel de Instagram","Cobertura convenio Colegio de Abogados de Tucumán
Mirá todos los beneficios activos","9.120","21.800","612","74","198","164","215"
"2026-12-03","Reel de Instagram","Cómo activar tu reintegro Magoya en 30 segundos","6.480","15.100","420","45","132","118","142"
"2026-12-05","Carrusel","Especial Fiestas: +25 comercios con descuento en Tucumán","5.840","12.400","365","38","114","96","128"`,
  },
];

interface StagedScreenshot {
  id: string;
  name: string;
  mimeType: string;
  data: string;
  previewUrl: string;
  sizeKb: number;
}

function calcInclusiveDays(startIso: string, endIso: string): number {
  if (!startIso || !endIso) return 1;
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 1;
  const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, diff);
}

function readRawFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`No se pudo leer ${file.name}`));
    reader.readAsDataURL(file);
  });
}

async function prepareScreenshotForVision(file: File): Promise<StagedScreenshot> {
  const dataUrl = await readRawFileAsDataUrl(file);
  const id = `${file.name}_${file.size}_${Math.random().toString(36).slice(2, 7)}`;

  // Resize/compress large screenshots client-side so 10 screenshots stay crisp for OCR
  // while keeping total JSON payload compact (~1-3 MB instead of 25+ MB).
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo decodificar la imagen.'));
      el.src = dataUrl;
    });

    const MAX_DIM = 1600;
    const scale = Math.min(1, MAX_DIM / Math.max(img.width || 1, img.height || 1));
    const needsResize = scale < 1 || file.size > 900_000;

    if (!needsResize) {
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      return {
        id,
        name: file.name,
        mimeType: file.type || 'image/png',
        data: base64,
        previewUrl: dataUrl,
        sizeKb: Math.max(1, Math.round((base64.length * 3) / 4 / 1024)),
      };
    }

    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const compressedUrl = canvas.toDataURL('image/jpeg', 0.86);
      const commaIdx = compressedUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? compressedUrl.slice(commaIdx + 1) : compressedUrl;
      return {
        id,
        name: file.name,
        mimeType: 'image/jpeg',
        data: base64,
        previewUrl: compressedUrl,
        sizeKb: Math.max(1, Math.round((base64.length * 3) / 4 / 1024)),
      };
    }
  } catch {
    // Fall back to original image if canvas decoding is unavailable
  }

  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return {
    id,
    name: file.name,
    mimeType: file.type || 'image/png',
    data: base64,
    previewUrl: dataUrl,
    sizeKb: Math.max(1, Math.round((base64.length * 3) / 4 / 1024)),
  };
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

function formatMonthLabel(ym: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!match) return ym;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const monthName = MONTH_NAMES_ES[monthIdx] || match[2];
  return `${monthName} ${year}`;
}

function normalizeExternalUrl(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function getExternalLinkLabel(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('drive.google.com') || lower.includes('docs.google.com')) return 'Drive';
  if (lower.includes('instagram.com')) return 'Instagram';
  if (lower.includes('linkedin.com')) return 'LinkedIn';
  if (lower.includes('facebook.com') || lower.includes('fb.com')) return 'Facebook';
  return 'Abrir link';
}

export const MarketingView: React.FC<MarketingViewProps> = ({
  companies,
  config = DEFAULT_COMPANY_CONFIG,
  authToken,
  metaReports,
  marketingLogs,
  marketingEspeciales,
  marketingReelsSorteos,
  onAddMetaReport,
  onDeleteMetaReport,
  onSaveMarketingEspecial,
  onDeleteMarketingEspecial,
  onAddMarketingReelSorteo,
  onUpdateMarketingReelSorteo,
  onDeleteMarketingReelSorteo,
  onAddPlanTask,
}) => {
  const [activeSub, setActiveSub] = useState<MarketingSubModule>('campanas');
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const rubros = [...MARKETING_ESPECIAL_RUBROS];

  // =========================================================================
  // SUB-MÓDULO 1: CAMPAÑAS Y PROMOCIONES
  // =========================================================================
  const [campMonthFilter, setCampMonthFilter] = useState('2026-11');
  const [campNombre, setCampNombre] = useState('');
  const [campTipo, setCampTipo] = useState<MarketingCampaignType>('Promoción Comercial');
  const [campEstado, setCampEstado] = useState<MarketingCampaignStatus>('Planificada');
  const [campInicio, setCampInicio] = useState('2026-11-25');
  const [campFin, setCampFin] = useState('2026-11-27');
  const [campRubros, setCampRubros] = useState<string[]>([]);
  const [campObs, setCampObs] = useState('');

  const filteredCampaigns = useMemo(() => {
    return marketingEspeciales
      .filter((c) => {
        if (!campMonthFilter || campMonthFilter === 'all') return true;
        return (
          c.fechaInicio.startsWith(campMonthFilter) || c.fechaFin.startsWith(campMonthFilter)
        );
      })
      .sort((a, b) => b.fechaInicio.localeCompare(a.fechaInicio));
  }, [marketingEspeciales, campMonthFilter]);

  const toggleCampRubro = (r: string) => {
    setCampRubros((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  };

  const handleCreateCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!campNombre.trim()) return;
    const item: MarketingEspecial = {
      id: sanitizeFirestoreId('camp'),
      nombre: campNombre.trim(),
      tipo: campTipo,
      estado: campEstado,
      fechaInicio: campInicio,
      fechaFin: campFin >= campInicio ? campFin : campInicio,
      rubros: campRubros.length > 0 ? campRubros : [rubros[0] || 'General'],
      video3DiasAntes: false,
      placa1DiaAntes: false,
      historiasDelDia: false,
      observaciones: campObs.trim() || undefined,
    };
    onSaveMarketingEspecial(item);
    setCampNombre('');
    setCampRubros([]);
    setCampObs('');
  };

  const cycleCampaignStatus = (item: MarketingEspecial) => {
    const order: MarketingCampaignStatus[] = ['Planificada', 'Activa', 'Finalizada'];
    const currentIdx = order.indexOf(item.estado || 'Planificada');
    const next = order[(currentIdx + 1) % order.length];
    onSaveMarketingEspecial({ ...item, estado: next });
  };

  // =========================================================================
  // SUB-MÓDULO 2: REELS, PIEZAS Y SORTEOS
  // =========================================================================
  const [delivMonthFilter, setDelivMonthFilter] = useState('2026-12');
  const [delivFormatFilter, setDelivFormatFilter] = useState('Todos');
  const [delivFecha, setDelivFecha] = useState(new Date().toISOString().slice(0, 10));
  const [delivFormato, setDelivFormato] = useState<MarketingDeliverableFormat>(
    'Reel Comunidad / Institución'
  );
  const [delivEstado, setDelivEstado] = useState<MarketingDeliverableStatus>('Idea / Guion');
  const [delivCanal, setDelivCanal] = useState<MarketingDeliverableChannel>('Instagram');
  const [delivTitulo, setDelivTitulo] = useState('');
  const [delivCommunitySelection, setDelivCommunitySelection] = useState(
    'Institucional / Marca Propia'
  );
  const [delivCustomCommunity, setDelivCustomCommunity] = useState('');
  const [delivEnlace, setDelivEnlace] = useState('');

  const delivMonthOptions = useMemo(() => {
    const base = new Set<string>(['2026-10', '2026-11', '2026-12', '2027-01']);
    marketingReelsSorteos.forEach((d) => {
      if (d.fecha && /^\d{4}-\d{2}/.test(d.fecha)) {
        base.add(d.fecha.slice(0, 7));
      }
    });
    return Array.from(base).sort();
  }, [marketingReelsSorteos]);

  const delivTypeFilterOptions = useMemo(() => {
    const set = new Set<string>(MARKETING_DELIVERABLE_FORMATS);
    marketingReelsSorteos.forEach((d) => {
      if (d.categoria) set.add(d.categoria);
    });
    return Array.from(set);
  }, [marketingReelsSorteos]);

  const monthDeliverables = useMemo(() => {
    return marketingReelsSorteos.filter((d) => {
      if (delivMonthFilter !== 'all' && !d.fecha.startsWith(delivMonthFilter)) return false;
      return true;
    });
  }, [marketingReelsSorteos, delivMonthFilter]);

  const monthQuickCounters = useMemo(() => {
    let reelsArmados = 0;
    let sorteosRealizados = 0;
    let kitsPiezasB2b = 0;

    monthDeliverables.forEach((item) => {
      const cat = (item.categoria || '').toLowerCase();
      if (cat.includes('reel')) {
        reelsArmados += 1;
      } else if (cat.includes('sorteo')) {
        sorteosRealizados += 1;
      } else if (cat.includes('kit') || cat.includes('linkedin') || cat.includes('b2b')) {
        kitsPiezasB2b += 1;
      }
    });

    return { reelsArmados, sorteosRealizados, kitsPiezasB2b };
  }, [monthDeliverables]);

  const filteredDeliverables = useMemo(() => {
    return monthDeliverables
      .filter((d) => {
        if (delivFormatFilter !== 'Todos' && d.categoria !== delivFormatFilter) return false;
        return true;
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [monthDeliverables, delivFormatFilter]);

  const handleCreateDeliverable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!delivTitulo.trim()) return;

    let empresaId: string | undefined;
    let empresaNombre: string | undefined;

    if (delivCommunitySelection === '__custom__') {
      const custom = delivCustomCommunity.trim();
      empresaNombre = custom || 'Institucional / Marca Propia';
    } else if (delivCommunitySelection.startsWith('company:')) {
      const targetId = delivCommunitySelection.slice('company:'.length);
      const comp = companies.find((c) => c.id === targetId);
      empresaId = comp?.id;
      empresaNombre = comp?.nombre;
    } else {
      empresaNombre = delivCommunitySelection;
      const matchedComp = companies.find(
        (c) => c.nombre.trim().toLowerCase() === delivCommunitySelection.trim().toLowerCase()
      );
      if (matchedComp) {
        empresaId = matchedComp.id;
      }
    }

    const created: MarketingReelSorteo = {
      id: sanitizeFirestoreId('deliv'),
      fecha: delivFecha,
      categoria: delivFormato,
      estado: delivEstado,
      objetivo: delivEstado,
      canal: delivCanal,
      titulo: delivTitulo.trim(),
      empresaId,
      empresaNombre,
      enlace: normalizeExternalUrl(delivEnlace),
    };
    onAddMarketingReelSorteo(created);

    const createdMonth = delivFecha.slice(0, 7);
    if (delivMonthFilter !== 'all' && createdMonth && createdMonth !== delivMonthFilter) {
      setDelivMonthFilter(createdMonth);
    }

    setDelivTitulo('');
    setDelivCustomCommunity('');
    setDelivEnlace('');
  };

  const cycleDeliverableStatus = (item: MarketingReelSorteo) => {
    const current = resolveMarketingDeliverableStatus(item);
    const idx = MARKETING_DELIVERABLE_STATUSES.indexOf(current);
    const next =
      MARKETING_DELIVERABLE_STATUSES[(idx + 1) % MARKETING_DELIVERABLE_STATUSES.length];
    onUpdateMarketingReelSorteo({
      ...item,
      estado: next,
      objetivo: next,
    });
  };

  // =========================================================================
  // SUB-MÓDULO 3: REPORTES DE RENDIMIENTO (MULTI-CSV META + GEMINI VISION IA)
  // =========================================================================
  const defaultReportPeriod = useMemo(() => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return formatMonthLabel(ym);
  }, []);

  const [reportMode, setReportMode] = useState<ReportInputMode>('csv');
  const [reportPeriod, setReportPeriod] = useState(defaultReportPeriod);
  const [reportPeriodEdited, setReportPeriodEdited] = useState(false);
  const [reportContext, setReportContext] = useState('');
  const [stagedCsvs, setStagedCsvs] = useState<Array<{ name: string; content: string }>>([]);
  const [csvBundle, setCsvBundle] = useState<MetaCsvBundleResult | null>(null);
  const [stagedScreenshots, setStagedScreenshots] = useState<StagedScreenshot[]>([]);
  const [visionAudit, setVisionAudit] = useState<{
    periodoDetectado?: string;
    plataformasDetectadas?: string[];
    detallePorCaptura?: string[];
  } | null>(null);
  const [draftReport, setDraftReport] = useState<{
    origen: MetaReport['origen'];
    alcance: number;
    visualizaciones: number;
    visitasPerfil: number;
    interacciones: number;
    clicsEnlace: number;
    nuevosSeguidores: number;
    analisisEjecutivo: string;
    aiGenerated?: boolean;
  } | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const visionInputRef = useRef<HTMLInputElement | null>(null);

  const rebuildCsvBundle = (nextFiles: Array<{ name: string; content: string }>) => {
    setStagedCsvs(nextFiles);
    if (nextFiles.length === 0) {
      setCsvBundle(null);
      setDraftReport(null);
      return;
    }
    const bundle = parseMetaCsvBundle(nextFiles);
    setCsvBundle(bundle);
    if (bundle.suggestedPeriod && !reportPeriodEdited) {
      setReportPeriod(bundle.suggestedPeriod);
    }
    setDraftReport({
      origen: 'CSV Meta',
      alcance: bundle.alcance,
      visualizaciones: bundle.visualizaciones,
      visitasPerfil: bundle.visitasPerfil,
      interacciones: bundle.interacciones,
      clicsEnlace: bundle.clicsEnlace,
      nuevosSeguidores: bundle.nuevosSeguidores,
      analisisEjecutivo: bundle.fallbackExecutiveSummary,
      aiGenerated: false,
    });
  };

  const handleCsvFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setReportError('');
    try {
      const incoming = Array.from(files);
      const decoded = await Promise.all(incoming.map(readMetaCsvFile));
      const mergedMap = new Map<string, { name: string; content: string }>();
      for (const existing of stagedCsvs) {
        mergedMap.set(existing.name.toLowerCase(), existing);
      }
      for (const item of decoded) {
        mergedMap.set(item.name.toLowerCase(), item);
      }
      const merged = Array.from(mergedMap.values()).slice(0, 12);
      if (mergedMap.size > 12) {
        setReportError('Se cargaron los primeros 12 archivos CSV del lote (máximo recomendado por reporte).');
      }
      rebuildCsvBundle(merged);
    } catch (err: unknown) {
      setReportError(
        err instanceof Error ? err.message : 'No se pudieron leer los archivos CSV seleccionados.'
      );
    } finally {
      if (csvInputRef.current) csvInputRef.current.value = '';
    }
  };

  const handleRemoveCsvFile = (fileName: string) => {
    setReportError('');
    rebuildCsvBundle(stagedCsvs.filter((f) => f.name !== fileName));
  };

  const handleClearCsvBatch = () => {
    setReportError('');
    rebuildCsvBundle([]);
  };

  const handleLoadSampleCsvPack = () => {
    setReportError('');
    setReportPeriodEdited(false);
    rebuildCsvBundle(SAMPLE_META_CSV_PACK);
  };

  const handleGenerateAiCsvReport = async () => {
    if (!csvBundle || stagedCsvs.length === 0) return;
    setReportError('');
    setReportBusy(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const res = await fetch('/api/marketing/analyze-csv-report', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          bundle: {
            ...csvBundle,
            // Trim overly verbose text before sending
            fallbackExecutiveSummary: undefined,
          },
          periodLabel: reportPeriod.trim() || csvBundle.suggestedPeriod || defaultReportPeriod,
          brandName: config.brandName || 'Bonus Ticket',
          userContext: reportContext.trim(),
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || 'No se pudo generar el informe detallado con IA.');
      }

      const comp = (payload.metricasComplementarias || {}) as Partial<
        Record<
          'alcance' | 'visualizaciones' | 'visitasPerfil' | 'interacciones' | 'clicsEnlace' | 'nuevosSeguidores',
          number
        >
      >;

      setDraftReport((prev) => {
        const base = prev ?? {
          origen: 'CSV Meta' as const,
          alcance: csvBundle.alcance,
          visualizaciones: csvBundle.visualizaciones,
          visitasPerfil: csvBundle.visitasPerfil,
          interacciones: csvBundle.interacciones,
          clicsEnlace: csvBundle.clicsEnlace,
          nuevosSeguidores: csvBundle.nuevosSeguidores,
          analisisEjecutivo: csvBundle.fallbackExecutiveSummary,
        };
        return {
          ...base,
          origen: 'CSV Meta',
          alcance: base.alcance > 0 ? base.alcance : Number(comp.alcance) || 0,
          visualizaciones:
            base.visualizaciones > 0 ? base.visualizaciones : Number(comp.visualizaciones) || 0,
          visitasPerfil:
            base.visitasPerfil > 0 ? base.visitasPerfil : Number(comp.visitasPerfil) || 0,
          interacciones:
            base.interacciones > 0 ? base.interacciones : Number(comp.interacciones) || 0,
          clicsEnlace: base.clicsEnlace > 0 ? base.clicsEnlace : Number(comp.clicsEnlace) || 0,
          nuevosSeguidores:
            base.nuevosSeguidores > 0
              ? base.nuevosSeguidores
              : Number(comp.nuevosSeguidores) || 0,
          analisisEjecutivo: String(payload.analisisEjecutivo || base.analisisEjecutivo),
          aiGenerated: true,
        };
      });
    } catch (err: unknown) {
      setReportError(
        err instanceof Error
          ? err.message
          : 'Error al generar el informe detallado con Gemini.'
      );
    } finally {
      setReportBusy(false);
    }
  };

  const handleStageVisionFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setReportError('');
    try {
      const remaining = Math.max(0, 10 - stagedScreenshots.length);
      if (remaining === 0) {
        setReportError('Ya cargaste el máximo de 10 capturas. Quitá alguna para agregar otra.');
        return;
      }
      const incoming = Array.from(files).slice(0, remaining);
      const prepared = await Promise.all(incoming.map(prepareScreenshotForVision));
      setStagedScreenshots((prev) => [...prev, ...prepared].slice(0, 10));
      if (files.length > remaining) {
        setReportError('Se agregaron capturas hasta completar el límite de 10 imágenes por reporte.');
      }
    } catch (err: unknown) {
      setReportError(
        err instanceof Error ? err.message : 'No se pudieron preparar las capturas seleccionadas.'
      );
    } finally {
      if (visionInputRef.current) visionInputRef.current.value = '';
    }
  };

  const handleRemoveScreenshot = (id: string) => {
    setStagedScreenshots((prev) => prev.filter((s) => s.id !== id));
  };

  const handleAnalyzeStagedScreenshots = async () => {
    if (stagedScreenshots.length === 0) return;
    setReportError('');
    setReportBusy(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const res = await fetch('/api/marketing/analyze-screenshots', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          images: stagedScreenshots.map((s) => ({
            mimeType: s.mimeType,
            data: s.data,
            name: s.name,
          })),
          periodLabel: reportPeriod.trim(),
          brandName: config.brandName || 'Bonus Ticket',
          userContext: reportContext.trim(),
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || 'Error analizando las capturas con Gemini Vision.');
      }

      const detectedPeriod = String(payload.periodoDetectado || '').trim();
      if (detectedPeriod && !reportPeriodEdited) {
        setReportPeriod(detectedPeriod);
      }

      setVisionAudit({
        periodoDetectado: detectedPeriod || undefined,
        plataformasDetectadas: Array.isArray(payload.plataformasDetectadas)
          ? payload.plataformasDetectadas.map(String)
          : [],
        detallePorCaptura: Array.isArray(payload.detallePorCaptura)
          ? payload.detallePorCaptura.map(String)
          : [],
      });

      setDraftReport({
        origen: 'Gemini Vision',
        alcance: Number(payload.alcance) || 0,
        visualizaciones: Number(payload.visualizaciones) || 0,
        visitasPerfil: Number(payload.visitasPerfil) || 0,
        interacciones: Number(payload.interacciones) || 0,
        clicsEnlace: Number(payload.clicsEnlace) || 0,
        nuevosSeguidores: Number(payload.nuevosSeguidores) || 0,
        analisisEjecutivo: String(payload.analisisEjecutivo || '').trim(),
        aiGenerated: true,
      });
    } catch (err: unknown) {
      setReportError(
        err instanceof Error ? err.message : 'No se pudo completar el análisis con IA Vision.'
      );
    } finally {
      setReportBusy(false);
    }
  };

  const handleCopyReportText = async (text: string, id: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 2000);
    } catch {
      setReportError('No se pudo copiar al portapapeles en este navegador.');
    }
  };

  const handleCommitReport = () => {
    if (!draftReport) return;
    const saved: MetaReport = {
      id: sanitizeFirestoreId('rep'),
      periodo: reportPeriod.trim() || 'Reporte sin título',
      fechaCarga: new Date().toISOString().slice(0, 10),
      origen: draftReport.origen,
      alcance: draftReport.alcance,
      visualizaciones: draftReport.visualizaciones,
      visitasPerfil: draftReport.visitasPerfil,
      interacciones: draftReport.interacciones,
      clicsEnlace: draftReport.clicsEnlace,
      nuevosSeguidores: draftReport.nuevosSeguidores,
      analisisEjecutivo: draftReport.analisisEjecutivo,
    };
    onAddMetaReport(saved);
    setDraftReport(null);
    setStagedCsvs([]);
    setCsvBundle(null);
    setStagedScreenshots([]);
    setVisionAudit(null);
    setReportContext('');
    setExpandedReportId(saved.id);
  };

  const previewDurationDays = calcInclusiveDays(campInicio, campFin);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">
            Campañas, piezas de contenido, sorteos y carga automática de métricas
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#101014] dark:text-[#F3F4F6] tracking-tight">
            Marketing
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={() => setTaskModalOpen(true)}
            className="px-3.5 py-2 bg-[#F5F6F8] dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] hover:border-[#101014] dark:hover:border-neutral-400 text-[#101014] dark:text-[#F3F4F6] text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <ClipboardPlus className="w-3.5 h-3.5" />
            <span>Nueva Tarea</span>
          </button>

          <button
            type="button"
            onClick={() =>
              exportMarketingExcel(
                metaReports,
                marketingLogs,
                marketingEspeciales,
                marketingReelsSorteos,
                config.brandName || 'Bonus Ticket'
              )
            }
            className="px-3.5 py-2 bg-[#F5F6F8] dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] hover:border-[#101014] dark:hover:border-neutral-400 text-[#101014] dark:text-[#F3F4F6] text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Reporte Excel</span>
          </button>
        </div>
      </div>

      {/* Sub-module Navigation Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {[
          {
            id: 'campanas' as const,
            title: '1. Campañas y Promos',
            count: `${marketingEspeciales.length} campañas`,
            icon: Megaphone,
          },
          {
            id: 'contenidos' as const,
            title: '2. Reels, Piezas y Sorteos',
            count: `${marketingReelsSorteos.length} piezas`,
            icon: Layers,
          },
          {
            id: 'reportes' as const,
            title: '3. Reportes CSV + IA',
            count: `${metaReports.length} reportes`,
            icon: BarChart3,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeSub === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSub(tab.id)}
              className={`text-left p-3.5 rounded-xl border transition-all flex items-center gap-3 cursor-pointer ${
                active
                  ? 'bg-[#101014] text-white border-[#101014] dark:bg-white dark:text-[#101014] dark:border-white shadow-sm'
                  : 'bg-[#F8F6F4] dark:bg-[#14141A] border-[#E6E2DC] dark:border-[#24242E] hover:border-[#101014]'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  active ? 'text-white' : 'bg-white dark:bg-[#1B1B23] text-[#101014] dark:text-white'
                }`}
                style={active ? { backgroundColor: 'var(--brand-primary)' } : undefined}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{tab.title}</div>
                <div
                  className={`text-[11px] truncate ${
                    active ? 'text-neutral-300 dark:text-neutral-600' : 'text-neutral-500'
                  }`}
                >
                  {tab.count}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* SUB-MÓDULO 1: CAMPAÑAS Y PROMOCIONES                                */}
      {/* =================================================================== */}
      {activeSub === 'campanas' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Quick Creation Form */}
          <form
            onSubmit={handleCreateCampaign}
            className="lg:col-span-5 bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-2xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-[#101014] dark:text-white">
                Nueva Campaña / Promoción
              </h2>
              <p className="text-xs text-neutral-500">
                Duración flexible de 1 día, 2 días o campañas extendidas
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Nombre de la campaña *
              </label>
              <input
                required
                value={campNombre}
                onChange={(e) => setCampNombre(e.target.value)}
                placeholder="Ej. Lanzamiento Plan Corporativo 2027"
                className="w-full px-3 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Tipo
                </label>
                <select
                  value={campTipo}
                  onChange={(e) => setCampTipo(e.target.value as MarketingCampaignType)}
                  className="w-full px-3 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs"
                >
                  {MARKETING_CAMPAIGN_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Estado
                </label>
                <select
                  value={campEstado}
                  onChange={(e) => setCampEstado(e.target.value as MarketingCampaignStatus)}
                  className="w-full px-3 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs"
                >
                  {MARKETING_CAMPAIGN_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Fecha de inicio
                </label>
                <input
                  type="date"
                  value={campInicio}
                  onChange={(e) => setCampInicio(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Fecha de finalización
                </label>
                <input
                  type="date"
                  value={campFin}
                  onChange={(e) => setCampFin(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs font-mono"
                />
              </div>
            </div>

            <div className="text-xs font-mono font-semibold text-neutral-600 dark:text-neutral-300 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg px-3 py-2 flex items-center justify-between">
              <span>Duración calculada automáticamente:</span>
              <span style={{ color: 'var(--brand-primary)' }}>
                {previewDurationDays} {previewDurationDays === 1 ? 'día' : 'días'}
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1.5">
                Rubros / Categorías abarcadas
              </label>
              <div className="flex flex-wrap gap-1.5">
                {rubros.map((r) => {
                  const picked = campRubros.includes(r);
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => toggleCampRubro(r)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                        picked
                          ? 'bg-[#101014] dark:bg-white text-white dark:text-[#101014] border-[#101014] dark:border-white'
                          : 'bg-white dark:bg-[#1B1B23] text-neutral-600 dark:text-neutral-300 border-[#E6E2DC] dark:border-[#2A2A35]'
                      }`}
                    >
                      {r}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Observaciones
              </label>
              <textarea
                rows={2}
                value={campObs}
                onChange={(e) => setCampObs(e.target.value)}
                placeholder="Objetivo, pauta o notas clave..."
                className="w-full px-3 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 text-white text-xs font-bold rounded-xl transition-opacity hover:opacity-90 flex items-center justify-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              <Plus className="w-4 h-4" />
              <span>Registrar Campaña</span>
            </button>
          </form>

          {/* Campaign History */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-xl px-4 py-3">
              <div className="text-sm font-bold text-[#101014] dark:text-white">
                Historial de Campañas ({filteredCampaigns.length})
              </div>
              <div className="flex items-center gap-2 text-xs">
                <Calendar className="w-3.5 h-3.5 text-neutral-500" />
                <select
                  value={campMonthFilter}
                  onChange={(e) => setCampMonthFilter(e.target.value)}
                  className="bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg px-2.5 py-1 font-semibold text-xs"
                >
                  <option value="all">Todos los meses</option>
                  <option value="2026-10">Octubre 2026</option>
                  <option value="2026-11">Noviembre 2026</option>
                  <option value="2026-12">Diciembre 2026</option>
                  <option value="2027-01">Enero 2027</option>
                </select>
              </div>
            </div>

            {filteredCampaigns.length === 0 ? (
              <div className="bg-[#F8F6F4] dark:bg-[#14141A] border border-dashed border-[#D8D3CC] dark:border-[#2A2A35] rounded-2xl p-8 text-center text-xs text-neutral-500">
                No hay campañas registradas en este período.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredCampaigns.map((camp) => {
                  const days = calcInclusiveDays(camp.fechaInicio, camp.fechaFin);
                  const st = camp.estado || 'Activa';
                  return (
                    <article
                      key={camp.id}
                      className="bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-2xl p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-neutral-500">
                            <span>{camp.tipo || 'Promoción Comercial'}</span>
                            <span>·</span>
                            <span className="font-mono">
                              {camp.fechaInicio} → {camp.fechaFin} ({days}{' '}
                              {days === 1 ? 'día' : 'días'})
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-[#101014] dark:text-white mt-0.5">
                            {camp.nombre}
                          </h3>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => cycleCampaignStatus(camp)}
                            title="Clic para cambiar estado"
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                              st === 'Activa'
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                                : st === 'Finalizada'
                                ? 'bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
                                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {st}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteMarketingEspecial(camp.id)}
                            aria-label="Eliminar campaña"
                            className="p-1.5 text-neutral-400 hover:text-[#DC2626] rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {camp.rubros.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {camp.rubros.map((r) => (
                            <span
                              key={r}
                              className="px-2 py-0.5 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded text-[11px] font-medium text-neutral-600 dark:text-neutral-300"
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                      )}

                      {camp.observaciones && (
                        <p className="text-xs text-neutral-600 dark:text-neutral-400">
                          {camp.observaciones}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-MÓDULO 2: REELS, PIEZAS Y SORTEOS                               */}
      {/* =================================================================== */}
      {activeSub === 'contenidos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateDeliverable}
            className="lg:col-span-5 bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-2xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-[#101014] dark:text-white">
                Registrar Nueva Pieza / Acción
              </h2>
              <p className="text-xs text-neutral-500">
                Reels de comunidades, sorteos, kits comerciales y piezas B2B de Bonus Ticket
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Título / Descripción breve *
              </label>
              <input
                required
                value={delivTitulo}
                onChange={(e) => setDelivTitulo(e.target.value)}
                placeholder="Ej. Reel cobertura Colegio de Abogados, Sorteo Día de la Madre..."
                className="w-full px-3 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Tipo de Pieza
              </label>
              <select
                value={delivFormato}
                onChange={(e) => setDelivFormato(e.target.value as MarketingDeliverableFormat)}
                className="w-full px-3 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs"
              >
                {MARKETING_DELIVERABLE_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Estado de Producción
                </label>
                <select
                  value={delivEstado}
                  onChange={(e) => setDelivEstado(e.target.value as MarketingDeliverableStatus)}
                  className="w-full px-2.5 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs"
                >
                  {MARKETING_DELIVERABLE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Canal
                </label>
                <select
                  value={delivCanal}
                  onChange={(e) => setDelivCanal(e.target.value as MarketingDeliverableChannel)}
                  className="w-full px-2.5 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs"
                >
                  {MARKETING_DELIVERABLE_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Fecha
                </label>
                <input
                  type="date"
                  value={delivFecha}
                  onChange={(e) => setDelivFecha(e.target.value)}
                  className="w-full px-2.5 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Comunidad / Empresa vinculada
                </label>
                <select
                  value={delivCommunitySelection}
                  onChange={(e) => setDelivCommunitySelection(e.target.value)}
                  className="w-full px-2.5 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs"
                >
                  <optgroup label="Comunidades e Instituciones">
                    {MARKETING_PRESET_COMMUNITIES.map((community) => (
                      <option key={community} value={community}>
                        {community}
                      </option>
                    ))}
                  </optgroup>
                  {companies.length > 0 && (
                    <optgroup label="Empresas cargadas en el sistema">
                      {companies.map((c) => (
                        <option key={c.id} value={`company:${c.id}`}>
                          {c.nombre}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Otra">
                    <option value="__custom__">Escribir otra comunidad / empresa...</option>
                  </optgroup>
                </select>
              </div>
            </div>

            {delivCommunitySelection === '__custom__' && (
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Nombre de comunidad o empresa (opción libre)
                </label>
                <input
                  required
                  value={delivCustomCommunity}
                  onChange={(e) => setDelivCustomCommunity(e.target.value)}
                  placeholder="Ej. Cámara de Comercio, Clínica Mayo, Expo Tucumán..."
                  className="w-full px-3 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Enlace Drive / Publicación (opcional)
              </label>
              <input
                value={delivEnlace}
                onChange={(e) => setDelivEnlace(e.target.value)}
                placeholder="https://drive.google.com/... o https://instagram.com/reel/..."
                className="w-full px-3 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 text-white text-xs font-bold rounded-xl transition-opacity hover:opacity-90 flex items-center justify-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              <Plus className="w-4 h-4" />
              <span>Guardar Pieza / Acción</span>
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-xl px-4 py-3">
              <div className="text-sm font-bold text-[#101014] dark:text-white">
                Historial del Mes ({filteredDeliverables.length})
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-neutral-500" />
                  <select
                    value={delivMonthFilter}
                    onChange={(e) => setDelivMonthFilter(e.target.value)}
                    className="bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg px-2.5 py-1 font-semibold text-xs"
                  >
                    <option value="all">Todos los meses</option>
                    {delivMonthOptions.map((ym) => (
                      <option key={ym} value={ym}>
                        {formatMonthLabel(ym)}
                      </option>
                    ))}
                  </select>
                </div>
                <select
                  value={delivFormatFilter}
                  onChange={(e) => setDelivFormatFilter(e.target.value)}
                  className="bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg px-2.5 py-1 text-xs max-w-[210px]"
                >
                  <option value="Todos">Todos los tipos</option>
                  {delivTypeFilterOptions.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Mini barra de contadores rápidos del mes seleccionado */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 truncate">
                    Reels armados
                  </div>
                  <div className="text-xl font-bold font-mono text-[#101014] dark:text-white leading-tight mt-0.5">
                    {monthQuickCounters.reelsArmados}
                  </div>
                </div>
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white"
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                >
                  <Clapperboard className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 truncate">
                    Sorteos realizados
                  </div>
                  <div className="text-xl font-bold font-mono text-[#101014] dark:text-white leading-tight mt-0.5">
                    {monthQuickCounters.sorteosRealizados}
                  </div>
                </div>
                <div className="w-8 h-8 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] flex items-center justify-center shrink-0">
                  <Gift className="w-4 h-4" />
                </div>
              </div>

              <div className="bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 truncate">
                    Kits / Piezas B2B
                  </div>
                  <div className="text-xl font-bold font-mono text-[#101014] dark:text-white leading-tight mt-0.5">
                    {monthQuickCounters.kitsPiezasB2b}
                  </div>
                </div>
                <div className="w-8 h-8 rounded-lg bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] text-[#101014] dark:text-white flex items-center justify-center shrink-0">
                  <Briefcase className="w-4 h-4" />
                </div>
              </div>
            </div>

            {filteredDeliverables.length === 0 ? (
              <div className="bg-[#F8F6F4] dark:bg-[#14141A] border border-dashed border-[#D8D3CC] dark:border-[#2A2A35] rounded-2xl p-8 text-center text-xs text-neutral-500">
                No hay piezas ni acciones registradas para este filtro.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredDeliverables.map((item) => {
                  const status = resolveMarketingDeliverableStatus(item);
                  const statusTone =
                    status === 'Publicado'
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900/60'
                      : status === 'En Edición (Canva/CapCut)'
                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/60'
                      : 'bg-neutral-200/80 dark:bg-neutral-800 text-[#101014] dark:text-neutral-200 border-neutral-300 dark:border-neutral-700';

                  return (
                    <article
                      key={item.id}
                      className="bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-neutral-500">
                          <span className="font-mono">{item.fecha}</span>
                          <span>·</span>
                          <span style={{ color: 'var(--brand-primary)' }}>{item.categoria}</span>
                          {item.canal && (
                            <>
                              <span>·</span>
                              <span>{item.canal}</span>
                            </>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-[#101014] dark:text-white mt-1 leading-snug">
                          {item.titulo}
                        </h3>
                        <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          Comunidad / Empresa:{' '}
                          <span className="font-medium text-neutral-700 dark:text-neutral-300">
                            {item.empresaNombre || 'Institucional / Marca Propia'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => cycleDeliverableStatus(item)}
                          title="Clic para cambiar estado: Idea / Guion → En Edición → Publicado"
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-opacity hover:opacity-85 cursor-pointer whitespace-nowrap ${statusTone}`}
                        >
                          {status}
                        </button>
                        {item.enlace && (
                          <a
                            href={normalizeExternalUrl(item.enlace)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={item.enlace}
                            className="px-2.5 py-1.5 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-[11px] font-semibold text-[#101014] dark:text-white hover:border-[#101014] dark:hover:border-neutral-400 inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>{getExternalLinkLabel(item.enlace)}</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteMarketingReelSorteo(item.id)}
                          aria-label="Eliminar pieza"
                          className="p-2 text-neutral-400 hover:text-[#DC2626] rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-MÓDULO 3: REPORTES DE RENDIMIENTO (MULTI-CSV + GEMINI VISION)   */}
      {/* =================================================================== */}
      {activeSub === 'reportes' && (
        <div className="space-y-6">
          <div className="bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-2xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#101014] dark:text-white">
                  Cargar Reporte de Rendimiento Digital
                </h2>
                <p className="text-xs text-neutral-500">
                  Subí entre 5 y 10 archivos CSV de Meta Business Suite (Alcance, Visualizaciones,
                  Visitas, Interacciones, Clics, Seguidores, Contenido, Ads) o analizá hasta 10
                  capturas con IA Vision
                </p>
              </div>

              <div className="inline-flex p-1 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-xl shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setReportMode('csv');
                    setReportError('');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    reportMode === 'csv'
                      ? 'bg-[#101014] dark:bg-white text-white dark:text-[#101014]'
                      : 'text-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Importar CSVs Meta</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReportMode('vision');
                    setReportError('');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    reportMode === 'vision'
                      ? 'bg-[#101014] dark:bg-white text-white dark:text-[#101014]'
                      : 'text-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Capturas con IA</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Etiqueta del período
                </label>
                <input
                  value={reportPeriod}
                  onChange={(e) => {
                    setReportPeriod(e.target.value);
                    setReportPeriodEdited(true);
                  }}
                  placeholder="Ej. Diciembre 2026 o 1 al 30 Noviembre 2026"
                  className="w-full px-3 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Contexto o foco del informe (opcional)
                </label>
                <input
                  value={reportContext}
                  onChange={(e) => setReportContext(e.target.value)}
                  placeholder="Ej. Campaña Fiestas, cobertura Colegio de Abogados, pauta Reels..."
                  className="w-full px-3 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-sm"
                />
              </div>
            </div>

            {reportMode === 'csv' ? (
              <div className="space-y-4">
                <label className="block border-2 border-dashed border-[#D8D3CC] dark:border-[#2E2E3A] hover:border-[#101014] dark:hover:border-neutral-400 rounded-xl p-6 text-center cursor-pointer bg-white dark:bg-[#1B1B23] transition-colors">
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleCsvFiles(e.target.files)}
                  />
                  <Upload className="w-6 h-6 text-neutral-400 mx-auto mb-2" />
                  <div className="text-sm font-semibold text-[#101014] dark:text-white">
                    {stagedCsvs.length === 0
                      ? 'Elegí de 5 a 10 archivos `.CSV` de Meta Business Suite'
                      : `Agregar más archivos .CSV al lote (${stagedCsvs.length}/12 cargados)`}
                  </div>
                  <p className="text-xs text-neutral-500 mt-1">
                    Lee UTF-16/UTF-8 de Meta, series diarias, Contenido/Reels, Meta Ads y Audiencia
                    sin duplicar métricas
                  </p>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleLoadSampleCsvPack}
                    className="text-xs font-semibold underline text-neutral-600 dark:text-neutral-300 hover:text-[#101014] dark:hover:text-white cursor-pointer"
                  >
                    Cargar pack demo (7 CSVs reales de Meta)
                  </button>
                  {stagedCsvs.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearCsvBatch}
                      className="text-xs font-semibold text-neutral-500 hover:text-[#DC2626] cursor-pointer"
                    >
                      Limpiar lote ({stagedCsvs.length})
                    </button>
                  )}
                </div>

                {/* Per-file audit breakdown for the 5-10 CSVs */}
                {csvBundle && csvBundle.files.length > 0 && (
                  <div className="bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-xl p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[#101014] dark:text-white">
                          Auditoría de archivos leídos ({csvBundle.files.length} CSV
                          {csvBundle.files.length === 1 ? '' : 's'})
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          {csvBundle.dateFrom && csvBundle.dateTo
                            ? `Rango detectado: ${csvBundle.dateFrom} al ${csvBundle.dateTo}`
                            : 'Revisá qué métrica aportó cada archivo antes de generar el informe.'}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={reportBusy}
                        onClick={() => void handleGenerateAiCsvReport()}
                        className="px-4 py-2 text-white text-xs font-bold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                        style={{ backgroundColor: 'var(--brand-primary)' }}
                      >
                        {reportBusy ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Analizando {csvBundle.files.length} CSVs con IA...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Generar Informe Detallado con IA</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="divide-y divide-[#EFECE7] dark:divide-[#262632]">
                      {csvBundle.files.map((f) => {
                        const summaryValues = Object.entries(f.totals)
                          .filter(([, v]) => typeof v === 'number' && v > 0)
                          .map(([k, v]) => `${k}: ${formatNumber(Number(v))}`);

                        return (
                          <div
                            key={f.fileName}
                            className="py-2.5 flex items-start justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                {f.category !== 'otro' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                ) : (
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                )}
                                <span className="font-semibold text-[#101014] dark:text-white truncate">
                                  {f.fileName}
                                </span>
                                <span className="text-[11px] font-semibold text-neutral-500">
                                  · {f.categoryLabel}
                                </span>
                                <span className="text-[11px] font-mono text-neutral-400">
                                  ({f.rowCount} filas)
                                </span>
                              </div>
                              <div className="text-[11px] text-neutral-600 dark:text-neutral-300 pl-5">
                                {summaryValues.length > 0 && (
                                  <span className="font-mono font-semibold text-[#101014] dark:text-neutral-100 mr-2">
                                    {summaryValues.join(' · ')}
                                  </span>
                                )}
                                {f.platformBreakdown &&
                                  (f.platformBreakdown.instagram !== undefined ||
                                    f.platformBreakdown.facebook !== undefined) && (
                                    <span className="text-neutral-500 mr-2">
                                      [
                                      {f.platformBreakdown.instagram !== undefined
                                        ? `IG: ${formatNumber(f.platformBreakdown.instagram)}`
                                        : ''}
                                      {f.platformBreakdown.instagram !== undefined &&
                                      f.platformBreakdown.facebook !== undefined
                                        ? ' / '
                                        : ''}
                                      {f.platformBreakdown.facebook !== undefined
                                        ? `FB: ${formatNumber(f.platformBreakdown.facebook)}`
                                        : ''}
                                      ]
                                    </span>
                                  )}
                                {f.note && <span className="text-neutral-500">{f.note}</span>}
                                {f.warnings.length > 0 && (
                                  <span className="text-amber-700 dark:text-amber-400">
                                    {f.warnings.join(' ')}
                                  </span>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleRemoveCsvFile(f.fileName)}
                              aria-label={`Quitar ${f.fileName}`}
                              className="p-1 text-neutral-400 hover:text-[#DC2626] cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {/* Derived Funnel KPIs bar */}
                    {csvBundle.alcance > 0 && (
                      <div className="pt-2 border-t border-[#EFECE7] dark:border-[#262632] grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        <div className="bg-[#F8F6F4] dark:bg-[#14141A] rounded-lg px-3 py-2">
                          <div className="text-neutral-500">Frecuencia (Vis/Alc)</div>
                          <div className="font-mono font-bold text-sm text-[#101014] dark:text-white">
                            {csvBundle.derivedKpis.frecuencia}x
                          </div>
                        </div>
                        <div className="bg-[#F8F6F4] dark:bg-[#14141A] rounded-lg px-3 py-2">
                          <div className="text-neutral-500">Tasa Interacción</div>
                          <div className="font-mono font-bold text-sm text-[#101014] dark:text-white">
                            {csvBundle.derivedKpis.tasaInteraccionPct}%
                          </div>
                        </div>
                        <div className="bg-[#F8F6F4] dark:bg-[#14141A] rounded-lg px-3 py-2">
                          <div className="text-neutral-500">CTR Clics / Alcance</div>
                          <div
                            className="font-mono font-bold text-sm"
                            style={{ color: 'var(--brand-primary)' }}
                          >
                            {csvBundle.derivedKpis.ctrPct}%
                          </div>
                        </div>
                        <div className="bg-[#F8F6F4] dark:bg-[#14141A] rounded-lg px-3 py-2">
                          <div className="text-neutral-500">Visitas Perfil / Alc.</div>
                          <div className="font-mono font-bold text-sm text-[#101014] dark:text-white">
                            {csvBundle.derivedKpis.tasaVisitaPerfilPct}%
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <label className="block border-2 border-dashed border-[#D8D3CC] dark:border-[#2E2E3A] hover:border-[#101014] dark:hover:border-neutral-400 rounded-xl p-6 text-center cursor-pointer bg-white dark:bg-[#1B1B23] transition-colors">
                  <input
                    ref={visionInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    disabled={reportBusy}
                    className="hidden"
                    onChange={(e) => void handleStageVisionFiles(e.target.files)}
                  />
                  <ImageIcon className="w-6 h-6 text-neutral-400 mx-auto mb-2" />
                  <div className="text-sm font-semibold text-[#101014] dark:text-white">
                    {stagedScreenshots.length === 0
                      ? 'Subí capturas de pantalla de estadísticas (hasta 10 imágenes)'
                      : `Agregar más capturas (${stagedScreenshots.length}/10 cargadas)`}
                  </div>
                  <p className="text-xs text-neutral-500 mt-1">
                    Compatible con capturas de Meta Business Suite, Instagram Insights, Facebook,
                    Meta Ads y LinkedIn (se optimizan automáticamente antes de analizar)
                  </p>
                </label>

                {stagedScreenshots.length > 0 && (
                  <div className="bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-xl p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="text-xs font-bold text-[#101014] dark:text-white">
                        Capturas listas para analizar ({stagedScreenshots.length}/10)
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={reportBusy}
                          onClick={() => {
                            setStagedScreenshots([]);
                            setVisionAudit(null);
                          }}
                          className="text-xs font-semibold text-neutral-500 hover:text-[#DC2626] cursor-pointer"
                        >
                          Limpiar
                        </button>
                        <button
                          type="button"
                          disabled={reportBusy}
                          onClick={() => void handleAnalyzeStagedScreenshots()}
                          className="px-4 py-2 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                          style={{ backgroundColor: 'var(--brand-primary)' }}
                        >
                          {reportBusy ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Leyendo {stagedScreenshots.length} capturas con IA...</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>
                                Analizar {stagedScreenshots.length} captura
                                {stagedScreenshots.length === 1 ? '' : 's'} y generar informe
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                      {stagedScreenshots.map((shot, idx) => (
                        <div
                          key={shot.id}
                          className="relative group border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg overflow-hidden bg-[#F8F6F4] dark:bg-[#14141A]"
                        >
                          <img
                            src={shot.previewUrl}
                            alt={shot.name}
                            className="w-full h-24 object-cover"
                          />
                          <button
                            type="button"
                            disabled={reportBusy}
                            onClick={() => handleRemoveScreenshot(shot.id)}
                            aria-label={`Quitar ${shot.name}`}
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#101014]/80 text-white flex items-center justify-center hover:bg-[#DC2626] cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                          <div className="px-2 py-1 text-[10px] truncate text-neutral-600 dark:text-neutral-300">
                            #{idx + 1} · {shot.name} ({shot.sizeKb} KB)
                          </div>
                        </div>
                      ))}
                    </div>

                    {visionAudit &&
                      visionAudit.detallePorCaptura &&
                      visionAudit.detallePorCaptura.length > 0 && (
                        <div className="pt-3 border-t border-[#EFECE7] dark:border-[#262632] space-y-1.5">
                          <div className="text-[11px] font-bold text-[#101014] dark:text-white">
                            Auditoría de lectura IA Vision
                            {visionAudit.plataformasDetectadas &&
                            visionAudit.plataformasDetectadas.length > 0
                              ? ` · ${visionAudit.plataformasDetectadas.join(', ')}`
                              : ''}
                          </div>
                          <ul className="space-y-1 text-[11px] text-neutral-600 dark:text-neutral-300">
                            {visionAudit.detallePorCaptura.map((line, i) => (
                              <li key={i} className="flex items-start gap-1.5">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                <span>{line}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                  </div>
                )}
              </div>
            )}

            {reportError && (
              <div className="text-xs font-medium text-[#DC2626] dark:text-red-400 bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 rounded-lg p-3">
                {reportError}
              </div>
            )}

            {/* Editable Preview before Saving */}
            {draftReport && (
              <div className="bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-[#101014] dark:text-white">
                      Vista previa editable ({draftReport.origen}
                      {draftReport.aiGenerated ? ' · Informe IA generado' : ' · Resumen base CSV'})
                    </div>
                    <p className="text-[11px] text-neutral-500">
                      Podés ajustar cualquier número o párrafo antes de guardarlo en el historial
                      compartido.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyReportText(draftReport.analisisEjecutivo, 'draft')
                      }
                      className="px-3 py-2 bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#2A2A35] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer hover:border-[#101014]"
                    >
                      {copiedId === 'draft' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar informe</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleCommitReport}
                      className="px-4 py-2 text-white text-xs font-bold rounded-lg cursor-pointer"
                      style={{ backgroundColor: 'var(--brand-primary)' }}
                    >
                      Guardar reporte en historial
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {(
                    [
                      ['alcance', 'Alcance'],
                      ['visualizaciones', 'Visualizaciones'],
                      ['visitasPerfil', 'Visitas Perfil'],
                      ['interacciones', 'Interacciones'],
                      ['clicsEnlace', 'Clics a Web'],
                      ['nuevosSeguidores', 'Nuevos Seg.'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                        {label}
                      </label>
                      <input
                        type="number"
                        value={draftReport[field]}
                        onChange={(e) =>
                          setDraftReport((prev) =>
                            prev ? { ...prev, [field]: Number(e.target.value) || 0 } : prev
                          )
                        }
                        className="w-full px-2.5 py-1.5 bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-sm font-mono font-bold tabular-nums"
                      />
                    </div>
                  ))}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-neutral-500 mb-1">
                    Informe Ejecutivo Detallado (editable)
                  </label>
                  <textarea
                    rows={12}
                    value={draftReport.analisisEjecutivo}
                    onChange={(e) =>
                      setDraftReport((prev) =>
                        prev ? { ...prev, analisisEjecutivo: e.target.value } : prev
                      )
                    }
                    className="w-full px-3 py-2.5 bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#2A2A35] rounded-lg text-xs leading-relaxed font-sans"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Saved Reports History */}
          <div className="bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E6E2DC] dark:border-[#24242E] font-bold text-sm text-[#101014] dark:text-white">
              Historial de Reportes ({metaReports.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/60 dark:bg-[#1B1B23] text-neutral-500 border-b border-[#E6E2DC] dark:border-[#24242E]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Período</th>
                    <th className="py-2.5 px-3 font-semibold">Origen</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Alcance</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Visualiz.</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Interacc.</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Clics</th>
                    <th className="py-2.5 px-4 font-semibold">Informe Ejecutivo</th>
                    <th className="py-2.5 px-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E2DC] dark:divide-[#24242E] bg-white dark:bg-[#14141A]">
                  {metaReports.map((r) => {
                    const isExpanded = expandedReportId === r.id;
                    return (
                      <React.Fragment key={r.id}>
                        <tr className="hover:bg-[#FAF8F6] dark:hover:bg-[#191922]">
                          <td className="py-3 px-4 font-semibold">
                            <div>{r.periodo}</div>
                            <div className="text-[10px] font-mono text-neutral-400">
                              {r.fechaCarga}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-neutral-500">{r.origen}</td>
                          <td className="py-3 px-3 text-right font-mono font-bold tabular-nums">
                            {formatNumber(r.alcance)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            {formatNumber(r.visualizaciones)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            {formatNumber(r.interacciones)}
                          </td>
                          <td
                            className="py-3 px-3 text-right font-mono font-bold tabular-nums"
                            style={{ color: 'var(--brand-primary)' }}
                          >
                            {formatNumber(r.clicsEnlace)}
                          </td>
                          <td className="py-3 px-4 text-neutral-600 dark:text-neutral-300 max-w-xs">
                            <p className="line-clamp-2 whitespace-pre-line">{r.analisisEjecutivo}</p>
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedReportId(isExpanded ? null : r.id)
                                }
                                title={isExpanded ? 'Ocultar informe' : 'Ver informe completo'}
                                className="px-2 py-1 rounded-md border border-[#E6E2DC] dark:border-[#2A2A35] text-[11px] font-semibold text-[#101014] dark:text-neutral-200 hover:border-[#101014] inline-flex items-center gap-1 cursor-pointer"
                              >
                                {isExpanded ? (
                                  <>
                                    <ChevronUp className="w-3 h-3" />
                                    <span>Cerrar</span>
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown className="w-3 h-3" />
                                    <span>Ver</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyReportText(r.analisisEjecutivo || '', r.id)
                                }
                                title="Copiar informe"
                                className="p-1.5 text-neutral-500 hover:text-[#101014] dark:hover:text-white cursor-pointer"
                              >
                                {copiedId === r.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteMetaReport(r.id)}
                                aria-label="Eliminar reporte"
                                className="p-1.5 text-neutral-400 hover:text-[#DC2626] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-[#FAF8F6] dark:bg-[#181820]">
                            <td colSpan={8} className="px-5 py-4">
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
                                  <div className="flex flex-wrap gap-3 font-mono">
                                    <span>Visitas perfil: {formatNumber(r.visitasPerfil)}</span>
                                    <span>·</span>
                                    <span>Nuevos seg.: {formatNumber(r.nuevosSeguidores)}</span>
                                    {r.alcance > 0 && (
                                      <>
                                        <span>·</span>
                                        <span>
                                          Eng:{' '}
                                          {(
                                            Math.round((r.interacciones / r.alcance) * 10000) / 100
                                          )}
                                          %
                                        </span>
                                        <span>·</span>
                                        <span>
                                          CTR:{' '}
                                          {(Math.round((r.clicsEnlace / r.alcance) * 10000) / 100)}%
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopyReportText(r.analisisEjecutivo || '', r.id)
                                    }
                                    className="text-xs font-semibold underline text-[#101014] dark:text-white cursor-pointer"
                                  >
                                    {copiedId === r.id
                                      ? 'Informe copiado'
                                      : 'Copiar informe completo'}
                                  </button>
                                </div>
                                <div className="whitespace-pre-wrap text-xs leading-relaxed text-[#101014] dark:text-neutral-200 bg-white dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-xl p-4">
                                  {r.analisisEjecutivo || 'Sin análisis registrado.'}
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
          </div>
        </div>
      )}

      <QuickTaskModal
        open={taskModalOpen}
        defaultSector="Marketing"
        companies={companies}
        onClose={() => setTaskModalOpen(false)}
        onCreateTask={(task) => {
          onAddPlanTask(task);
        }}
      />
    </div>
  );
};
