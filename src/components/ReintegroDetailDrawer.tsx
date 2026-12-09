import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BadgePercent,
  Ban,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Gift,
  History,
  Link2,
  Lock,
  MessageCircle,
  Minus,
  Pencil,
  Receipt,
  RotateCcw,
  Save,
  ShieldCheck,
  Store,
  Trash2,
  Unlink,
  Upload,
  UploadCloud,
  User,
  X,
} from 'lucide-react';
import type { Company } from '../types';
import {
  REINTEGRO_PROGRAM_META,
  type ConsolidatedReintegroRecord,
  type ReintegroFileRef,
  type ReintegroProgram,
  type ReintegroRequest,
  type ReintegrosConfig,
} from '../types/reintegros';
import { sanitizeFirestoreId } from '../utils/calculations';
import {
  formatDateTimeAr,
  formatShortDateAr,
  getArgentinaNowDateTimeLocal,
  getArgentinaTodayYmd,
  getSafeExternalUrl,
  normalizeArgentineWhatsApp,
} from '../utils/commercialHelpers';
import {
  buildWhatsAppUrlWithMessage,
  calculatePromoDuplicaAssist,
  canSendComodinToRamiro,
  evaluateManualClose,
  findOptionIdBySemantic,
  findPossibleDuplicateRequests,
  findReintegroOption,
  formatArsAmount,
  getComodinValidationStatus,
  getPreviewableImageUrl,
  getProgramDropdownKeys,
  getTemplateKeyForTarget,
  hasSemantic,
  isRequestClosed,
  isRequestRejected,
  isTransferCompleted,
  renderReintegroWhatsAppMessage,
  validateAttachmentFile,
} from '../utils/reintegrosHelpers';

interface ReintegroDetailDrawerProps {
  request: ReintegroRequest;
  allRequests: ReintegroRequest[];
  linkedConsolidated?: ConsolidatedReintegroRecord;
  companies: Company[];
  config: ReintegrosConfig;
  onClose: () => void;
  onSave: (updated: ReintegroRequest) => void;
  onConfirmManualClose: (
    updatedRequest: ReintegroRequest,
    consolidateEconomic: boolean
  ) => void;
  onReopenRequest: (request: ReintegroRequest) => void;
  onMoveToTrash: (request: ReintegroRequest, reason: string) => void;
}

type ProgressStageStatus = 'completed' | 'current' | 'pending' | 'skipped' | 'rejected';

interface ProgressStage {
  id: 'recepcion' | 'validacion' | 'transferencia' | 'cierre';
  label: string;
  caption: string;
  status: ProgressStageStatus;
}

function getProgramVisualIdentity(program: ReintegroProgram): {
  icon: React.ComponentType<{ className?: string }>;
  iconContainerClass: string;
} {
  if (program === 'promo_duplica') {
    return {
      icon: BadgePercent,
      iconContainerClass:
        'bg-red-50 dark:bg-red-950/50 text-[#E52421] dark:text-red-400 border-red-200/80 dark:border-red-900/60',
    };
  }
  if (program === 'comodin') {
    return {
      icon: Gift,
      iconContainerClass:
        'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-900/60',
    };
  }
  return {
    icon: ShieldCheck,
    iconContainerClass:
      'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-900/60',
  };
}

const INPUT_CLASS =
  'w-full px-3 py-2 bg-white dark:bg-[#191C26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6] placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#E52421]/25 focus:border-[#E52421]/60 transition-colors';

const LABEL_CLASS =
  'block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1.5';

const SECTION_CARD_CLASS =
  'bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#242836] rounded-2xl p-5 space-y-4';

export const ReintegroDetailDrawer: React.FC<ReintegroDetailDrawerProps> = ({
  request,
  allRequests,
  linkedConsolidated,
  companies,
  config,
  onClose,
  onSave,
  onConfirmManualClose,
  onReopenRequest,
  onMoveToTrash,
}) => {
  const keys = getProgramDropdownKeys(request.program);

  // Editable fields state
  const [fechaHoraSolicitud, setFechaHoraSolicitud] = useState(request.fechaHoraSolicitud);
  const [nombreApellido, setNombreApellido] = useState(request.nombreApellido);
  const [dni, setDni] = useState(request.dni);
  const [alias, setAlias] = useState(request.alias);
  const [tipoUsuarioId, setTipoUsuarioId] = useState(request.tipoUsuarioId);
  const [empresaId, setEmpresaId] = useState(request.empresaId || '');
  const [empresaNombre, setEmpresaNombre] = useState(request.empresaNombre);
  const [telefono, setTelefono] = useState(request.telefono);

  const [comercio, setComercio] = useState(request.comercio);
  const [domicilioComercio, setDomicilioComercio] = useState(request.domicilioComercio);
  const [montoCompra, setMontoCompra] = useState(
    request.montoCompra !== null ? String(request.montoCompra) : ''
  );
  const [montoSolicitado, setMontoSolicitado] = useState(
    request.montoSolicitado !== null ? String(request.montoSolicitado) : ''
  );

  // Program-specific
  const [motivoReclamo, setMotivoReclamo] = useState(request.motivoReclamo || '');
  const [porcentajeDescuento, setPorcentajeDescuento] = useState(
    request.porcentajeDescuento !== null && request.porcentajeDescuento !== undefined
      ? String(request.porcentajeDescuento)
      : ''
  );
  const [montoFinalCompra, setMontoFinalCompra] = useState(
    request.montoFinalCompra !== null && request.montoFinalCompra !== undefined
      ? String(request.montoFinalCompra)
      : ''
  );
  const [tipoComodinId, setTipoComodinId] = useState(request.tipoComodinId || '');
  const [correspondeId, setCorrespondeId] = useState(request.correspondeId || 'pendiente');
  const [motivoNoCorresponde, setMotivoNoCorresponde] = useState(
    request.motivoNoCorresponde || ''
  );
  const [esPremiumVerificado, setEsPremiumVerificado] = useState(
    Boolean(request.esPremiumVerificado)
  );
  const [condicionHabilitacionNota, setCondicionHabilitacionNota] = useState(
    request.condicionHabilitacionNota || ''
  );

  // Operational controls
  const [estadoTicketId, setEstadoTicketId] = useState(request.estadoTicketId || '');
  const [observacionMiguel, setObservacionMiguel] = useState(request.observacionMiguel || '');
  const [estadoRevisionId, setEstadoRevisionId] = useState(request.estadoRevisionId);
  const [transferenciaId, setTransferenciaId] = useState(request.transferenciaId);
  const [observacionRamiro, setObservacionRamiro] = useState(request.observacionRamiro || '');
  const [controlComprobanteId, setControlComprobanteId] = useState(request.controlComprobanteId);
  const [excepcionComprobanteMotivo, setExcepcionComprobanteMotivo] = useState(
    request.excepcionComprobanteMotivo || ''
  );
  const [montoValidado, setMontoValidado] = useState(
    request.montoValidado !== null ? String(request.montoValidado) : ''
  );
  const [montoReintegrado, setMontoReintegrado] = useState(
    request.montoReintegrado !== null ? String(request.montoReintegrado) : ''
  );
  const [fechaTransferencia, setFechaTransferencia] = useState(request.fechaTransferencia || '');
  const [fechaCierre, setFechaCierre] = useState(request.fechaCierre || '');

  // Files (Ticket + Comprobante)
  const [ticketFile, setTicketFile] = useState<ReintegroFileRef | null>(request.ticketFile || null);
  const [ticketLinkInput, setTicketLinkInput] = useState(request.ticketFile?.url || '');
  const [ticketErr, setTicketErr] = useState('');

  const [comprobanteFile, setComprobanteFile] = useState<ReintegroFileRef | null>(
    request.comprobanteFile || null
  );
  const [comprobanteLinkInput, setComprobanteLinkInput] = useState(
    request.comprobanteFile?.url || ''
  );
  const [comprobanteErr, setComprobanteErr] = useState('');

  // Custom editable WhatsApp message to Ramiro & User
  const [customRamiroMsg, setCustomRamiroMsg] = useState(request.datosParaRamiroCustom || '');
  const [useCustomRamiroMsg, setUseCustomRamiroMsg] = useState(
    Boolean(request.datosParaRamiroCustom)
  );
  const [customUserMsg, setCustomUserMsg] = useState('');
  const [useCustomUserMsg, setUseCustomUserMsg] = useState(false);

  // Dialogs & feedback
  const [savedNotice, setSavedNotice] = useState('');
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [trashModalOpen, setTrashModalOpen] = useState(false);
  const [trashReason, setTrashReason] = useState('');
  const [previewLightbox, setPreviewLightbox] = useState<{ title: string; src: string } | null>(
    null
  );

  useEffect(() => {
    setFechaHoraSolicitud(request.fechaHoraSolicitud);
    setNombreApellido(request.nombreApellido);
    setDni(request.dni);
    setAlias(request.alias);
    setTipoUsuarioId(request.tipoUsuarioId);
    setEmpresaId(request.empresaId || '');
    setEmpresaNombre(request.empresaNombre);
    setTelefono(request.telefono);
    setComercio(request.comercio);
    setDomicilioComercio(request.domicilioComercio);
    setMontoCompra(request.montoCompra !== null ? String(request.montoCompra) : '');
    setMontoSolicitado(request.montoSolicitado !== null ? String(request.montoSolicitado) : '');
    setMotivoReclamo(request.motivoReclamo || '');
    setPorcentajeDescuento(
      request.porcentajeDescuento !== null && request.porcentajeDescuento !== undefined
        ? String(request.porcentajeDescuento)
        : ''
    );
    setMontoFinalCompra(
      request.montoFinalCompra !== null && request.montoFinalCompra !== undefined
        ? String(request.montoFinalCompra)
        : ''
    );
    setTipoComodinId(request.tipoComodinId || '');
    setCorrespondeId(request.correspondeId || 'pendiente');
    setMotivoNoCorresponde(request.motivoNoCorresponde || '');
    setEsPremiumVerificado(Boolean(request.esPremiumVerificado));
    setCondicionHabilitacionNota(request.condicionHabilitacionNota || '');
    setEstadoTicketId(request.estadoTicketId || '');
    setObservacionMiguel(request.observacionMiguel || '');
    setEstadoRevisionId(request.estadoRevisionId);
    setTransferenciaId(request.transferenciaId);
    setObservacionRamiro(request.observacionRamiro || '');
    setControlComprobanteId(request.controlComprobanteId);
    setExcepcionComprobanteMotivo(request.excepcionComprobanteMotivo || '');
    setMontoValidado(request.montoValidado !== null ? String(request.montoValidado) : '');
    setMontoReintegrado(request.montoReintegrado !== null ? String(request.montoReintegrado) : '');
    setFechaTransferencia(request.fechaTransferencia || '');
    setFechaCierre(request.fechaCierre || '');
    setTicketFile(request.ticketFile || null);
    setTicketLinkInput(request.ticketFile?.url || '');
    setComprobanteFile(request.comprobanteFile || null);
    setComprobanteLinkInput(request.comprobanteFile?.url || '');
    setCustomRamiroMsg(request.datosParaRamiroCustom || '');
    setUseCustomRamiroMsg(Boolean(request.datosParaRamiroCustom));
    setUseCustomUserMsg(false);
    setCustomUserMsg('');
  }, [request]);

  const toNumOrNull = (val: string): number | null => {
    const t = val.trim();
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  // Live draft object reflecting current edits (for summary cards, progress, WhatsApp previews, Promo assist, Comodin gate, Close check)
  const draftRequest: ReintegroRequest = useMemo(() => {
    return {
      ...request,
      fechaHoraSolicitud,
      nombreApellido: nombreApellido.trim(),
      dni: dni.trim(),
      alias: alias.trim(),
      tipoUsuarioId,
      empresaId,
      empresaNombre: empresaNombre.trim(),
      telefono: telefono.trim(),
      comercio: comercio.trim(),
      domicilioComercio: domicilioComercio.trim(),
      montoCompra: toNumOrNull(montoCompra),
      montoSolicitado: toNumOrNull(montoSolicitado),
      motivoReclamo: motivoReclamo.trim(),
      porcentajeDescuento: toNumOrNull(porcentajeDescuento),
      montoFinalCompra: toNumOrNull(montoFinalCompra),
      tipoComodinId,
      correspondeId,
      motivoNoCorresponde: motivoNoCorresponde.trim(),
      esPremiumVerificado,
      condicionHabilitacionNota: condicionHabilitacionNota.trim(),
      estadoTicketId,
      observacionMiguel: observacionMiguel.trim(),
      datosParaRamiroCustom: useCustomRamiroMsg ? customRamiroMsg : '',
      estadoRevisionId,
      transferenciaId,
      observacionRamiro: observacionRamiro.trim(),
      controlComprobanteId,
      excepcionComprobanteMotivo: excepcionComprobanteMotivo.trim(),
      montoValidado: toNumOrNull(montoValidado),
      montoReintegrado: toNumOrNull(montoReintegrado),
      fechaTransferencia,
      fechaCierre,
      ticketFile,
      comprobanteFile,
    };
  }, [
    request,
    fechaHoraSolicitud,
    nombreApellido,
    dni,
    alias,
    tipoUsuarioId,
    empresaId,
    empresaNombre,
    telefono,
    comercio,
    domicilioComercio,
    montoCompra,
    montoSolicitado,
    motivoReclamo,
    porcentajeDescuento,
    montoFinalCompra,
    tipoComodinId,
    correspondeId,
    motivoNoCorresponde,
    esPremiumVerificado,
    condicionHabilitacionNota,
    estadoTicketId,
    observacionMiguel,
    useCustomRamiroMsg,
    customRamiroMsg,
    estadoRevisionId,
    transferenciaId,
    observacionRamiro,
    controlComprobanteId,
    excepcionComprobanteMotivo,
    montoValidado,
    montoReintegrado,
    fechaTransferencia,
    fechaCierre,
    ticketFile,
    comprobanteFile,
  ]);

  const alreadyClosed = isRequestClosed(request, config);
  const draftTransferred = isTransferCompleted(draftRequest, config);
  const draftRejected = isRequestRejected(draftRequest, config);
  const draftRevisionApproved =
    hasSemantic(config.dropdowns[keys.revision], draftRequest.estadoRevisionId, 'approved') ||
    (request.program === 'comodin' &&
      hasSemantic(config.dropdowns.comodinCorresponde, draftRequest.correspondeId, 'comodin_yes'));

  const promoAssist = useMemo(() => {
    if (request.program !== 'promo_duplica') return null;
    return calculatePromoDuplicaAssist(
      draftRequest.montoCompra,
      draftRequest.porcentajeDescuento,
      draftRequest.montoSolicitado,
      config.topePromoDuplica
    );
  }, [
    request.program,
    draftRequest.montoCompra,
    draftRequest.porcentajeDescuento,
    draftRequest.montoSolicitado,
    config.topePromoDuplica,
  ]);

  const comodinValidation = getComodinValidationStatus(correspondeId, config);
  const comodinSendGate = canSendComodinToRamiro(draftRequest, config);
  const closeEval = evaluateManualClose(draftRequest, config);

  // Operational 4-stage progress derived strictly from existing request states (zero parallel rules)
  const progressStages: ProgressStage[] = useMemo(() => {
    const closedWithoutRefund = alreadyClosed && !draftTransferred;

    // 1. Recepción
    const stage1: ProgressStage = {
      id: 'recepcion',
      label: 'Recepción',
      caption: draftRequest.fechaHoraSolicitud
        ? formatShortDateAr(draftRequest.fechaHoraSolicitud.slice(0, 10))
        : 'Ingresada',
      status: 'completed',
    };

    // 2. Validación
    let stage2Status: ProgressStageStatus = 'current';
    let stage2Caption = 'En revisión';
    if (draftRejected) {
      stage2Status = 'rejected';
      stage2Caption =
        request.program === 'comodin' && comodinValidation.code === 'no_corresponde'
          ? 'No corresponde'
          : 'Rechazada';
    } else if (draftRevisionApproved || draftTransferred) {
      stage2Status = 'completed';
      stage2Caption =
        request.program === 'comodin' ? 'Habilitado' : 'Aprobada';
    } else if (closedWithoutRefund) {
      stage2Status = 'completed';
      stage2Caption = 'Revisada';
    }

    const stage2: ProgressStage = {
      id: 'validacion',
      label: 'Validación',
      caption: stage2Caption,
      status: stage2Status,
    };

    // 3. Transferencia (never displayed as completed when rejected or closed without refund)
    let stage3Status: ProgressStageStatus = 'pending';
    let stage3Caption = 'Pendiente';
    if (draftTransferred) {
      stage3Status = 'completed';
      stage3Caption = draftRequest.fechaTransferencia
        ? formatShortDateAr(draftRequest.fechaTransferencia)
        : 'Realizada';
    } else if (draftRejected || closedWithoutRefund) {
      stage3Status = 'skipped';
      stage3Caption = 'Sin transferencia';
    } else if (draftRevisionApproved) {
      stage3Status = 'current';
      stage3Caption = 'Pendiente de pago';
    }

    const stage3: ProgressStage = {
      id: 'transferencia',
      label: 'Transferencia',
      caption: stage3Caption,
      status: stage3Status,
    };

    // 4. Cierre
    let stage4Status: ProgressStageStatus = 'pending';
    let stage4Caption = 'Pendiente';
    if (alreadyClosed) {
      stage4Status = 'completed';
      stage4Caption = linkedConsolidated
        ? 'Consolidada'
        : draftTransferred
          ? 'Cerrada'
          : 'Sin reintegro';
    } else if (draftTransferred || draftRejected) {
      stage4Status = 'current';
      stage4Caption = draftRejected ? 'Lista p/ cerrar sin pago' : 'Lista para cierre';
    }

    const stage4: ProgressStage = {
      id: 'cierre',
      label: 'Cierre',
      caption: stage4Caption,
      status: stage4Status,
    };

    return [stage1, stage2, stage3, stage4];
  }, [
    alreadyClosed,
    draftTransferred,
    draftRejected,
    draftRevisionApproved,
    draftRequest.fechaHoraSolicitud,
    draftRequest.fechaTransferencia,
    request.program,
    comodinValidation.code,
    linkedConsolidated,
  ]);

  // Header status bubble derived from real operational state
  const headerStatusBubble = useMemo(() => {
    if (alreadyClosed) {
      if (linkedConsolidated || draftTransferred) {
        return {
          label: linkedConsolidated ? 'Cerrada y consolidada' : 'Operación cerrada',
          className:
            'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60',
        };
      }
      return {
        label: 'Cerrada sin reintegro',
        className:
          'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border-neutral-300 dark:border-neutral-700',
      };
    }
    if (draftRejected) {
      return {
        label:
          request.program === 'comodin' && comodinValidation.code === 'no_corresponde'
            ? 'No corresponde'
            : 'Rechazada · Pendiente de cierre',
        className:
          'bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300 border-red-200/80 dark:border-red-800/60',
      };
    }
    if (draftTransferred) {
      return {
        label: 'Transferida · Pendiente de cierre',
        className:
          'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200/80 dark:border-blue-800/60',
      };
    }
    return {
      label: 'Pendiente de cierre',
      className:
        'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60',
    };
  }, [
    alreadyClosed,
    linkedConsolidated,
    draftTransferred,
    draftRejected,
    request.program,
    comodinValidation.code,
  ]);

  const generatedRamiroMsg = useMemo(() => {
    const key = getTemplateKeyForTarget(request.program, 'ramiro');
    return renderReintegroWhatsAppMessage(config.templates[key], draftRequest, config);
  }, [request.program, config, draftRequest]);

  const activeRamiroMsg = useCustomRamiroMsg ? customRamiroMsg : generatedRamiroMsg;
  const ramiroWa = buildWhatsAppUrlWithMessage(config.ramiroPhone, activeRamiroMsg);

  const generatedUserMsg = useMemo(() => {
    const key = getTemplateKeyForTarget(request.program, 'usuario');
    return renderReintegroWhatsAppMessage(config.templates[key], draftRequest, config);
  }, [request.program, config, draftRequest]);

  const activeUserMsg = useCustomUserMsg ? customUserMsg : generatedUserMsg;
  const userDirectWa = normalizeArgentineWhatsApp(telefono);
  const userMsgWa = buildWhatsAppUrlWithMessage(telefono, activeUserMsg);

  const ticketPreviewSrc = getPreviewableImageUrl(ticketFile);
  const comprobantePreviewSrc = getPreviewableImageUrl(comprobanteFile);
  const safeTicketExternal = ticketFile?.url ? getSafeExternalUrl(ticketFile.url) : '';
  const safeComprobanteExternal = comprobanteFile?.url
    ? getSafeExternalUrl(comprobanteFile.url)
    : '';

  const duplicateMatches = useMemo(() => {
    return findPossibleDuplicateRequests(
      {
        id: request.id,
        program: request.program,
        dni: draftRequest.dni,
        fechaHoraSolicitud: draftRequest.fechaHoraSolicitud,
        comercio: draftRequest.comercio,
        montoSolicitado: draftRequest.montoSolicitado,
        ticketUrl: draftRequest.ticketFile?.url,
      },
      allRequests
    );
  }, [request.id, request.program, draftRequest, allRequests]);

  const sortedCompanies = useMemo(
    () => [...companies].sort((a, b) => a.nombre.localeCompare(b.nombre)),
    [companies]
  );

  const appendAudit = (
    base: ReintegroRequest,
    action: string,
    detail: string
  ): ReintegroRequest => ({
    ...base,
    updatedAtIso: new Date().toISOString(),
    auditLog: [
      {
        id: sanitizeFirestoreId('aud'),
        timestamp: getArgentinaNowDateTimeLocal(),
        usuario: 'Miguel',
        action,
        detail,
      },
      ...(base.auditLog || []),
    ].slice(0, 80),
  });

  const handleSaveAll = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const updated = appendAudit(
      draftRequest,
      'Edición de ficha',
      'Cambios guardados en la ficha operativa.'
    );
    onSave(updated);
    setSavedNotice('Cambios guardados correctamente.');
    window.setTimeout(() => setSavedNotice(''), 2800);
  };

  const handleToggleUnread = () => {
    const nextUnread = !request.isUnread;
    const updated = appendAudit(
      { ...draftRequest, isUnread: nextUnread },
      nextUnread ? 'Marcada como no leída' : 'Marcada como leída',
      nextUnread
        ? 'La solicitud volvió a figurar como nueva sin leer.'
        : 'La solicitud se marcó como leída sin alterar su estado operativo.'
    );
    onSave(updated);
  };

  const handleAttachUpload = (
    file: File | undefined,
    target: 'ticket' | 'comprobante'
  ) => {
    if (!file) return;
    const check = validateAttachmentFile(file);
    if (!check.valid) {
      if (target === 'ticket') setTicketErr(check.error || 'Archivo inválido.');
      else setComprobanteErr(check.error || 'Archivo inválido.');
      return;
    }
    if (target === 'ticket') setTicketErr('');
    else setComprobanteErr('');

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const fileRef: ReintegroFileRef = {
        name: file.name,
        url:
          (target === 'ticket'
            ? getSafeExternalUrl(ticketLinkInput)
            : getSafeExternalUrl(comprobanteLinkInput)) || '',
        dataUrl,
        mimeType: file.type,
        source: 'upload',
        uploadedAt: new Date().toISOString(),
      };
      if (target === 'ticket') {
        setTicketFile(fileRef);
      } else {
        setComprobanteFile(fileRef);
        const loadedId = findOptionIdBySemantic(
          config.dropdowns[keys.comprobante],
          'receipt_loaded',
          'recibido_cargado'
        );
        setControlComprobanteId(loadedId);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApplyLink = (target: 'ticket' | 'comprobante') => {
    const raw = target === 'ticket' ? ticketLinkInput.trim() : comprobanteLinkInput.trim();
    if (!raw) return;
    const safe = getSafeExternalUrl(raw);
    if (!safe) {
      if (target === 'ticket') {
        setTicketErr('Ingresá un enlace válido que comience con https:// o http://');
      } else {
        setComprobanteErr('Ingresá un enlace válido que comience con https:// o http://');
      }
      return;
    }
    if (target === 'ticket') {
      setTicketErr('');
      setTicketFile({
        name: safe.includes('drive.google.com')
          ? 'Ticket en Google Drive'
          : ticketFile?.name || 'Enlace de ticket',
        url: safe,
        dataUrl: ticketFile?.dataUrl,
        mimeType: ticketFile?.mimeType,
        source: safe.includes('drive.google.com') ? 'drive' : 'link',
        uploadedAt: new Date().toISOString(),
      });
    } else {
      setComprobanteErr('');
      setComprobanteFile({
        name: safe.includes('drive.google.com')
          ? 'Comprobante en Google Drive'
          : comprobanteFile?.name || 'Enlace de comprobante',
        url: safe,
        dataUrl: comprobanteFile?.dataUrl,
        mimeType: comprobanteFile?.mimeType,
        source: safe.includes('drive.google.com') ? 'drive' : 'link',
        uploadedAt: new Date().toISOString(),
      });
      const loadedId = findOptionIdBySemantic(
        config.dropdowns[keys.comprobante],
        'receipt_loaded',
        'recibido_cargado'
      );
      setControlComprobanteId(loadedId);
    }
  };

  const handleLogWhatsAppOpen = (target: 'ramiro' | 'usuario') => {
    const ts = getArgentinaNowDateTimeLocal();
    const updated = appendAudit(
      {
        ...draftRequest,
        whatsappRamiroOpenedAt: target === 'ramiro' ? ts : draftRequest.whatsappRamiroOpenedAt,
        whatsappUsuarioOpenedAt: target === 'usuario' ? ts : draftRequest.whatsappUsuarioOpenedAt,
      },
      target === 'ramiro'
        ? 'Apertura de WhatsApp a Ramiro'
        : 'Apertura de WhatsApp al usuario',
      'Se registró la apertura de la conversación de WhatsApp (el envío se confirma manualmente en WhatsApp).'
    );
    onSave(updated);
  };

  const handleExecuteClose = (withRefund: boolean) => {
    const today = getArgentinaTodayYmd();
    const closedOptId = findOptionIdBySemantic(
      config.dropdowns[keys.operacion],
      'closed',
      'cerrada'
    );
    const updated = appendAudit(
      {
        ...draftRequest,
        estadoOperacionId: closedOptId,
        fechaCierre: draftRequest.fechaCierre || today,
        closedAtIso: new Date().toISOString(),
      },
      withRefund ? 'Cierre manual con reintegro consolidado' : 'Cierre manual sin reintegro',
      withRefund
        ? `Solicitud cerrada manualmente por ${formatArsAmount(draftRequest.montoReintegrado)} (transferencia ${formatShortDateAr(draftRequest.fechaTransferencia)}). Incorporada al Registro consolidado.`
        : 'Solicitud cerrada manualmente sin generar movimiento económico en el Registro consolidado.'
    );
    onConfirmManualClose(updated, withRefund);
    setCloseModalOpen(false);
    setSavedNotice(
      withRefund
        ? 'Solicitud cerrada y consolidada económicamente.'
        : 'Solicitud cerrada sin movimiento económico.'
    );
    window.setTimeout(() => setSavedNotice(''), 3500);
  };

  const renderSelectChip = (
    value: string,
    onChange: (next: string) => void,
    options: ReintegrosConfig['dropdowns']['estadoTicket'],
    allowEmpty = false,
    emptyLabel = 'Sin verificar'
  ) => {
    const selected = findReintegroOption(options, value);
    const visible = options.filter((o) => o.active || o.id === value);
    return (
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg text-xs font-bold border border-black/10 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#E52421]/30 cursor-pointer transition-colors"
        style={
          selected
            ? { backgroundColor: selected.bgColor, color: selected.textColor }
            : { backgroundColor: '#F3F4F6', color: '#4B5563' }
        }
      >
        {allowEmpty && (
          <option value="" className="bg-white text-[#101014]">
            {emptyLabel}
          </option>
        )}
        {visible.map((opt) => (
          <option key={opt.id} value={opt.id} className="bg-white text-[#101014]">
            {opt.label}
          </option>
        ))}
      </select>
    );
  };

  const programMeta = REINTEGRO_PROGRAM_META[request.program];
  const programVisual = getProgramVisualIdentity(request.program);
  const ProgramIcon = programVisual.icon;

  const sourceLabel =
    request.source === 'apps_script'
      ? 'Formulario (Apps Script)'
      : request.source === 'excel'
        ? 'Importación Excel'
        : 'Carga manual';

  const tipoComodinSelectedLabel =
    request.program === 'comodin' && tipoComodinId
      ? findReintegroOption(config.dropdowns.tiposComodin, tipoComodinId)?.label || tipoComodinId
      : '';

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex justify-end">
      <div className="w-full max-w-4xl bg-[#F5F6F8] dark:bg-[#0D0F14] border-l border-[#E2E6EC] dark:border-[#242836] h-full flex flex-col shadow-2xl">
        {/* 1. ENCABEZADO JERARQUIZADO DE LA SOLICITUD */}
        <header className="px-6 py-4 bg-white dark:bg-[#141720] border-b border-[#E2E6EC] dark:border-[#242836] shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div
                className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${programVisual.iconContainerClass}`}
              >
                <ProgramIcon className="w-5 h-5" />
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="text-xs font-bold tracking-tight text-[#101014] dark:text-[#F3F4F6]">
                    {programMeta.label}
                  </span>
                  {tipoComodinSelectedLabel && (
                    <>
                      <span className="text-neutral-300 dark:text-neutral-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs font-medium text-indigo-700 dark:text-indigo-300">
                        {tipoComodinSelectedLabel}
                      </span>
                    </>
                  )}
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${headerStatusBubble.className}`}
                  >
                    {headerStatusBubble.label}
                  </span>
                </div>

                <h2 className="text-lg font-bold text-[#101014] dark:text-[#F3F4F6] leading-snug truncate">
                  {nombreApellido || 'Solicitud sin nombre'}
                </h2>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="inline-flex items-center gap-1 font-medium text-neutral-700 dark:text-neutral-200">
                    <Store className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                    <span className="truncate max-w-[240px]">{comercio || 'Sin comercio'}</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {fechaHoraSolicitud
                      ? formatDateTimeAr(fechaHoraSolicitud)
                      : 'Sin fecha de solicitud'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{sourceLabel}</span>
                </div>

                <div className="text-[11px] font-mono text-neutral-400 dark:text-neutral-500 tabular-nums">
                  ID interno: {request.id}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleUnread}
                title={request.isUnread ? 'Marcar como leída' : 'Marcar como no leída'}
                className="px-3 py-2 rounded-xl border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F9FAFB] dark:bg-[#191C26] hover:border-[#101014] dark:hover:border-neutral-400 text-xs font-semibold text-neutral-700 dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                {request.isUnread ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {request.isUnread ? 'Marcar leída' : 'Marcar no leída'}
                </span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar ficha"
                className="p-2 rounded-xl text-neutral-500 hover:text-[#101014] dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-[#1E222E] cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        {/* CUERPO PRINCIPAL DEL PANEL OPERATIVO */}
        <form onSubmit={handleSaveAll} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Avisos en vivo (Guardado / Duplicados) */}
          {savedNotice && (
            <div className="px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}

          {duplicateMatches.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300/80 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Posibles duplicados encontrados en {programMeta.label} ({duplicateMatches.length})
                </span>
              </div>
              {duplicateMatches.map((m) => (
                <p key={m.existingId} className="text-[11px] text-amber-800 dark:text-amber-200/90">
                  • {m.existingName} ({m.existingId}) — {m.reasons.join(' · ')}
                </p>
              ))}
            </div>
          )}

          {/* 2. TARJETAS DE RESUMEN ECONÓMICO (3 columnas horizontales) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {/* Tarjeta 1: Monto de compra (Neutro) */}
            <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#242836] rounded-2xl p-4 flex flex-col justify-between gap-1.5">
              <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                {request.program === 'promo_duplica'
                  ? 'Monto de compra (original)'
                  : 'Monto de compra'}
              </div>
              <div className="text-2xl font-bold tracking-tight text-[#101014] dark:text-[#F3F4F6] tabular-nums">
                {formatArsAmount(draftRequest.montoCompra)}
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate tabular-nums">
                {request.program === 'promo_duplica'
                  ? draftRequest.porcentajeDescuento !== null
                    ? `Desc. ${draftRequest.porcentajeDescuento}% · Final abonado: ${formatArsAmount(draftRequest.montoFinalCompra)}`
                    : `Tope Promo Duplica: ${formatArsAmount(config.topePromoDuplica)}`
                  : request.program === 'comodin'
                    ? `Tope comodín: ${formatArsAmount(config.topeComodin)}`
                    : domicilioComercio
                      ? `${comercio || 'Comercio'} · ${domicilioComercio}`
                      : comercio || 'Importe informado del ticket'}
              </div>
            </div>

            {/* Tarjeta 2: Monto solicitado (Ámbar) */}
            <div className="bg-amber-50/75 dark:bg-amber-950/25 border border-amber-200/90 dark:border-amber-800/50 rounded-2xl p-4 flex flex-col justify-between gap-1.5">
              <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Monto solicitado
              </div>
              <div className="text-2xl font-bold tracking-tight text-amber-950 dark:text-amber-100 tabular-nums">
                {formatArsAmount(draftRequest.montoSolicitado)}
              </div>
              <div className="text-[11px] text-amber-800/90 dark:text-amber-300/90 truncate tabular-nums">
                {request.program === 'promo_duplica' && promoAssist?.canCalculate
                  ? promoAssist.hasMismatchWarning
                    ? `Orientativo: ${formatArsAmount(promoAssist.suggestedReintegro)} (con diferencia)`
                    : `Coincide con cálculo orientativo (${formatArsAmount(promoAssist.suggestedReintegro)})`
                  : request.program === 'comodin'
                    ? draftRequest.montoValidado !== null
                      ? `Validado Miguel: ${formatArsAmount(draftRequest.montoValidado)}`
                      : 'Requiere monto validado para envío'
                    : draftRequest.montoValidado !== null
                      ? `Validado Miguel: ${formatArsAmount(draftRequest.montoValidado)}`
                      : 'Según formulario del usuario'}
              </div>
            </div>

            {/* Tarjeta 3: Monto efectivamente reintegrado (Verde) */}
            <div className="bg-emerald-50/75 dark:bg-emerald-950/25 border border-emerald-200/90 dark:border-emerald-800/50 rounded-2xl p-4 flex flex-col justify-between gap-1.5">
              <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                Monto efectivamente reintegrado
              </div>
              <div className="text-2xl font-bold tracking-tight text-emerald-950 dark:text-emerald-100 tabular-nums">
                {formatArsAmount(draftRequest.montoReintegrado)}
              </div>
              <div className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90 truncate tabular-nums">
                {linkedConsolidated
                  ? `Consolidado · ${fechaTransferencia ? formatShortDateAr(fechaTransferencia) : 'Registrado'}`
                  : draftTransferred
                    ? fechaTransferencia
                      ? `Transferido el ${formatShortDateAr(fechaTransferencia)}`
                      : 'Transferencia marcada como realizada'
                    : draftRejected || (alreadyClosed && !draftTransferred)
                      ? 'Sin movimiento económico'
                      : 'Pendiente de transferencia'}
              </div>
            </div>
          </div>

          {/* 3. INDICADOR HORIZONTAL DE PROGRESO (4 etapas reales) */}
          <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#242836] rounded-2xl px-5 py-4">
            <div className="grid grid-cols-4 gap-2 relative">
              {progressStages.map((stage, idx) => {
                const isLast = idx === progressStages.length - 1;
                const nextStage = !isLast ? progressStages[idx + 1] : null;
                const connectorCompleted =
                  stage.status === 'completed' &&
                  nextStage &&
                  (nextStage.status === 'completed' || nextStage.status === 'current');
                const connectorSkipped =
                  stage.status === 'rejected' ||
                  stage.status === 'skipped' ||
                  nextStage?.status === 'skipped';

                return (
                  <div key={stage.id} className="relative flex flex-col items-center text-center">
                    {/* Horizontal connector line to next stage */}
                    {!isLast && (
                      <div
                        aria-hidden="true"
                        className={`hidden sm:block absolute top-4 left-[calc(50%+18px)] right-[calc(-50%+18px)] h-[2px] ${
                          connectorCompleted
                            ? 'bg-emerald-500 dark:bg-emerald-500'
                            : connectorSkipped
                              ? 'border-t-2 border-dashed border-neutral-300 dark:border-neutral-700 bg-transparent'
                              : 'bg-neutral-200 dark:bg-[#262B3A]'
                        }`}
                      />
                    )}

                    {/* Stage Circle */}
                    <div
                      className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                        stage.status === 'completed'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : stage.status === 'current'
                            ? 'bg-[#E52421] text-white ring-4 ring-[#E52421]/15'
                            : stage.status === 'rejected'
                              ? 'bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300 border border-red-300 dark:border-red-800'
                              : stage.status === 'skipped'
                                ? 'bg-neutral-100 dark:bg-[#1B1F2B] text-neutral-400 dark:text-neutral-500 border border-dashed border-neutral-300 dark:border-neutral-600'
                                : 'bg-neutral-100 dark:bg-[#1B1F2B] text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-[#2B3040]'
                      }`}
                    >
                      {stage.status === 'completed' ? (
                        <Check className="w-4 h-4 stroke-[2.5]" />
                      ) : stage.status === 'rejected' ? (
                        <Ban className="w-4 h-4" />
                      ) : stage.status === 'skipped' ? (
                        <Minus className="w-4 h-4" />
                      ) : (
                        <span className="tabular-nums">{idx + 1}</span>
                      )}
                    </div>

                    <div
                      className={`mt-2 text-xs font-semibold leading-tight ${
                        stage.status === 'current'
                          ? 'text-[#101014] dark:text-white'
                          : stage.status === 'completed'
                            ? 'text-emerald-800 dark:text-emerald-300'
                            : stage.status === 'rejected'
                              ? 'text-red-700 dark:text-red-300'
                              : 'text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      {stage.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400 leading-tight tabular-nums">
                      {stage.caption}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. BLOQUE: DATOS DEL USUARIO */}
          <section className={SECTION_CARD_CLASS}>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E6EC]/80 dark:border-[#242836]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#F5F6F8] dark:bg-[#1C202E] text-neutral-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                    Datos del usuario
                  </h3>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Identidad, datos bancarios y vinculación con cartera
                  </p>
                </div>
              </div>

              {userDirectWa.valid ? (
                <a
                  href={userDirectWa.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp ({userDirectWa.displayNormalized})</span>
                </a>
              ) : (
                <span className="text-[11px] text-neutral-400">
                  Cargá un teléfono argentino válido para WhatsApp
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className={LABEL_CLASS}>Apellido y nombre</label>
                <input
                  type="text"
                  value={nombreApellido}
                  onChange={(e) => setNombreApellido(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>DNI</label>
                <input
                  type="text"
                  value={dni}
                  onChange={(e) => setDni(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Teléfono</label>
                <input
                  type="text"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Alias transferencia</label>
                <input
                  type="text"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Tipo de usuario</label>
                <select
                  value={tipoUsuarioId}
                  onChange={(e) => setTipoUsuarioId(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {config.dropdowns.tiposUsuario
                    .filter((o) => o.active || o.id === tipoUsuarioId)
                    .map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLASS}>Empresa en cartera (opcional)</label>
                <select
                  value={empresaId}
                  onChange={(e) => {
                    setEmpresaId(e.target.value);
                    const found = companies.find((c) => c.id === e.target.value);
                    if (found) setEmpresaNombre(found.nombre);
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="">Sin vincular</option>
                  {sortedCompanies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className={LABEL_CLASS}>Empresa o institución informada</label>
                <input
                  type="text"
                  value={empresaNombre}
                  onChange={(e) => setEmpresaNombre(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </section>

          {/* BLOQUE: DATOS DE LA SOLICITUD */}
          <section className={SECTION_CARD_CLASS}>
            <div className="flex items-center gap-2.5 pb-3 border-b border-[#E2E6EC]/80 dark:border-[#242836]">
              <div className="w-8 h-8 rounded-lg bg-[#F5F6F8] dark:bg-[#1C202E] text-neutral-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                <ClipboardList className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                  Datos de la solicitud
                </h3>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Información declarada para {programMeta.label}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className={LABEL_CLASS}>Fecha y hora solicitud</label>
                <input
                  type="datetime-local"
                  value={fechaHoraSolicitud}
                  onChange={(e) => setFechaHoraSolicitud(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Comercio</label>
                <input
                  type="text"
                  value={comercio}
                  onChange={(e) => setComercio(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Domicilio / sucursal</label>
                <input
                  type="text"
                  value={domicilioComercio}
                  onChange={(e) => setDomicilioComercio(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>
                  {request.program === 'promo_duplica'
                    ? 'Monto original sin descuento ($)'
                    : 'Monto de la compra ($)'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={montoCompra}
                  onChange={(e) => setMontoCompra(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>

              {request.program === 'promo_duplica' && (
                <>
                  <div>
                    <label className={LABEL_CLASS}>% Descuento aplicado</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      value={porcentajeDescuento}
                      onChange={(e) => setPorcentajeDescuento(e.target.value)}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Monto final abonado ($)</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={montoFinalCompra}
                      onChange={(e) => setMontoFinalCompra(e.target.value)}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                </>
              )}

              <div>
                <label className={LABEL_CLASS}>Monto solicitado por el usuario ($)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={montoSolicitado}
                  onChange={(e) => setMontoSolicitado(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>

              {request.program === 'comodin' && (
                <div>
                  <label className={LABEL_CLASS}>Tipo de comodín</label>
                  <select
                    value={tipoComodinId}
                    onChange={(e) => setTipoComodinId(e.target.value)}
                    className={`${INPUT_CLASS} font-semibold`}
                  >
                    <option value="">Seleccionar comodín...</option>
                    {config.dropdowns.tiposComodin
                      .filter((o) => o.active || o.id === tipoComodinId)
                      .map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {request.program === 'magoya' && (
                <div className="sm:col-span-3">
                  <label className={LABEL_CLASS}>Motivo del reclamo (Qué ocurrió)</label>
                  <textarea
                    rows={2}
                    value={motivoReclamo}
                    onChange={(e) => setMotivoReclamo(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              )}
            </div>

            {/* Comparativa económica Promo Duplica (refinada con divisores hairline, sin cartas anidadas) */}
            {request.program === 'promo_duplica' && (
              <div className="pt-3 border-t border-[#E2E6EC]/80 dark:border-[#242836] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#101014] dark:text-[#F3F4F6]">
                    Comparativa económica Promo Duplica
                  </span>
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                    Tope vigente: {formatArsAmount(config.topePromoDuplica)}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E6EC] dark:divide-[#242836] rounded-xl bg-[#F9FAFB] dark:bg-[#191C26] border border-[#E2E6EC] dark:border-[#242836] overflow-hidden">
                  <div className="p-3">
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Original</div>
                    <div className="font-bold font-mono text-xs text-[#101014] dark:text-[#F3F4F6] tabular-nums mt-0.5">
                      {formatArsAmount(draftRequest.montoCompra)}
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Descuento</div>
                    <div className="font-bold font-mono text-xs text-[#101014] dark:text-[#F3F4F6] tabular-nums mt-0.5">
                      {draftRequest.porcentajeDescuento !== null
                        ? `${draftRequest.porcentajeDescuento}%`
                        : '—'}
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Final abonado
                    </div>
                    <div className="font-bold font-mono text-xs text-[#101014] dark:text-[#F3F4F6] tabular-nums mt-0.5">
                      {formatArsAmount(draftRequest.montoFinalCompra)}
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Solicitado
                    </div>
                    <div className="font-bold font-mono text-xs text-amber-800 dark:text-amber-300 tabular-nums mt-0.5">
                      {formatArsAmount(draftRequest.montoSolicitado)}
                    </div>
                  </div>
                  <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/30">
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                      Orientativo
                    </div>
                    <div className="font-bold font-mono text-xs text-emerald-800 dark:text-emerald-200 tabular-nums mt-0.5">
                      {promoAssist?.canCalculate
                        ? formatArsAmount(promoAssist.suggestedReintegro)
                        : '—'}
                    </div>
                  </div>
                </div>

                {promoAssist?.hasMismatchWarning && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300/80 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200">
                    <span className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Diferencia de{' '}
                        <strong className="tabular-nums">
                          {formatArsAmount(Math.abs(promoAssist.differenceVsRequested || 0))}
                        </strong>{' '}
                        entre lo solicitado y el cálculo orientativo. El monto del usuario no se
                        sobrescribe automáticamente.
                      </span>
                    </span>
                    {promoAssist.suggestedReintegro !== null && (
                      <button
                        type="button"
                        onClick={() => setMontoValidado(String(promoAssist.suggestedReintegro))}
                        className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap"
                      >
                        Aplicar {formatArsAmount(promoAssist.suggestedReintegro)} como validado
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 5. BLOQUE: TICKET DE COMPRA (Zona con bordes discontinuos e íconos) */}
          <section className={SECTION_CARD_CLASS}>
            <div className="flex items-center gap-2.5 pb-3 border-b border-[#E2E6EC]/80 dark:border-[#242836]">
              <div className="w-8 h-8 rounded-lg bg-[#F5F6F8] dark:bg-[#1C202E] text-neutral-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                  Ticket de compra
                </h3>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Documento adjunto por el usuario o enlace de Google Drive
                </p>
              </div>
            </div>

            {ticketFile ? (
              <div className="flex flex-col sm:flex-row items-start gap-4 p-4 rounded-xl bg-[#F9FAFB] dark:bg-[#191C26] border border-[#E2E6EC] dark:border-[#2B3040]">
                {ticketPreviewSrc ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewLightbox({
                        title: ticketFile.name || 'Ticket',
                        src: ticketPreviewSrc,
                      })
                    }
                    title="Ampliar vista previa del ticket"
                    className="w-24 h-24 rounded-xl overflow-hidden border border-[#E2E6EC] dark:border-[#2B3040] shrink-0 bg-neutral-100 dark:bg-[#101218] cursor-pointer hover:opacity-90 transition-opacity"
                  >
                    <img
                      src={ticketPreviewSrc}
                      alt="Vista previa ticket"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#2B3040] flex items-center justify-center shrink-0">
                    <FileText className="w-7 h-7 text-neutral-400" />
                  </div>
                )}

                <div className="flex-1 min-w-0 space-y-2">
                  <div>
                    <div className="text-xs font-bold text-[#101014] dark:text-[#F3F4F6] truncate">
                      {ticketFile.name}
                    </div>
                    {safeTicketExternal && (
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                        {safeTicketExternal}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {safeTicketExternal && (
                      <a
                        href={safeTicketExternal}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>
                          {safeTicketExternal.includes('drive.google.com')
                            ? 'Abrir en Google Drive'
                            : 'Abrir original'}
                        </span>
                      </a>
                    )}
                    {ticketFile.dataUrl && (
                      <a
                        href={ticketFile.dataUrl}
                        download={ticketFile.name || 'ticket'}
                        className="px-3 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-white dark:bg-[#141720] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] inline-flex items-center gap-1.5 hover:border-[#101014] dark:hover:border-neutral-400 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Descargar</span>
                      </a>
                    )}
                    <label className="px-3 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-white dark:bg-[#141720] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] inline-flex items-center gap-1.5 cursor-pointer hover:border-[#E52421] transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Reemplazar archivo</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                        onChange={(e) => handleAttachUpload(e.target.files?.[0], 'ticket')}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setTicketFile(null);
                        setTicketLinkInput('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      <span>Desvincular</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-[#D1D6E0] dark:border-[#2E3446] bg-[#F9FAFB] dark:bg-[#191C26]/70 hover:border-[#E52421]/60 dark:hover:border-[#E52421]/60 transition-colors cursor-pointer text-center">
                <div className="w-10 h-10 rounded-xl bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#2B3040] flex items-center justify-center text-neutral-500 dark:text-neutral-300">
                  <UploadCloud className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-[#101014] dark:text-[#F3F4F6]">
                    Subir imagen o PDF del ticket de compra
                  </div>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    PNG, JPG, WEBP, GIF o PDF · o vinculá un enlace de Google Drive debajo
                  </p>
                </div>
                <span className="mt-1 px-3.5 py-1.5 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-semibold inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Seleccionar archivo</span>
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                  onChange={(e) => handleAttachUpload(e.target.files?.[0], 'ticket')}
                  className="hidden"
                />
              </label>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Link2 className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ticketLinkInput}
                  onChange={(e) => setTicketLinkInput(e.target.value)}
                  placeholder="Pegar o reemplazar enlace de Google Drive / URL del ticket..."
                  className={`${INPUT_CLASS} pl-8`}
                />
              </div>
              <button
                type="button"
                onClick={() => handleApplyLink('ticket')}
                className="px-3.5 py-2 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                Vincular enlace
              </button>
              {!ticketFile && (
                <label className="px-3.5 py-2 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-white dark:bg-[#191C26] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] inline-flex items-center gap-1.5 cursor-pointer hover:border-[#E52421] transition-colors whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Subir archivo</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                    onChange={(e) => handleAttachUpload(e.target.files?.[0], 'ticket')}
                    className="hidden"
                  />
                </label>
              )}
            </div>
            {ticketErr && <p className="text-[11px] text-red-600 dark:text-red-400">{ticketErr}</p>}
          </section>

          {/* BLOQUE: VALIDACIÓN OPERATIVA */}
          <section className={SECTION_CARD_CLASS}>
            <div className="flex items-center gap-2.5 pb-3 border-b border-[#E2E6EC]/80 dark:border-[#242836]">
              <div className="w-8 h-8 rounded-lg bg-[#F5F6F8] dark:bg-[#1C202E] text-neutral-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                  Validación operativa
                </h3>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Control de requisitos, estado de revisión y monto aprobado por Miguel
                </p>
              </div>
            </div>

            {request.program === 'comodin' && (
              <div className="p-4 rounded-xl bg-[#F9FAFB] dark:bg-[#191C26] border border-[#E2E6EC] dark:border-[#2B3040] space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
                  <div>
                    <label className={LABEL_CLASS}>¿Corresponde?</label>
                    {renderSelectChip(
                      correspondeId,
                      setCorrespondeId,
                      config.dropdowns.comodinCorresponde
                    )}
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Validación del comodín</label>
                    <div
                      className={`px-3 py-2 rounded-lg text-xs font-bold text-center border ${
                        comodinValidation.code === 'habilitar'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60'
                          : comodinValidation.code === 'no_corresponde'
                            ? 'bg-red-100 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/60'
                            : 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60'
                      }`}
                    >
                      {comodinValidation.label}
                    </div>
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>
                      Monto final validado ($) · Tope {formatArsAmount(config.topeComodin)}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={montoValidado}
                      onChange={(e) => setMontoValidado(e.target.value)}
                      placeholder="Ingresar expresamente..."
                      className={`${INPUT_CLASS} font-mono font-bold tabular-nums`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <label className="flex items-center gap-2 text-xs text-[#101014] dark:text-[#F3F4F6] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={esPremiumVerificado}
                      onChange={(e) => setEsPremiumVerificado(e.target.checked)}
                      className="rounded border-neutral-300 text-[#E52421] focus:ring-[#E52421]"
                    />
                    <span>Membresía Premium / condición de habilitación verificada por Miguel</span>
                  </label>
                  <input
                    type="text"
                    value={condicionHabilitacionNota}
                    onChange={(e) => setCondicionHabilitacionNota(e.target.value)}
                    placeholder="Detalle de condición de habilitación (opcional)"
                    className={INPUT_CLASS}
                  />
                </div>

                {comodinValidation.code === 'no_corresponde' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-red-700 dark:text-red-300 mb-1.5">
                      Motivo por el cual no corresponde
                    </label>
                    <input
                      type="text"
                      value={motivoNoCorresponde}
                      onChange={(e) => setMotivoNoCorresponde(e.target.value)}
                      placeholder="Registrar el motivo de la decisión..."
                      className="w-full px-3 py-2 bg-red-50/70 dark:bg-red-950/25 border border-red-200 dark:border-red-900 rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-red-500/25"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {request.program !== 'comodin' && (
                <div>
                  <label className={LABEL_CLASS}>Estado del ticket digital</label>
                  {renderSelectChip(
                    estadoTicketId,
                    setEstadoTicketId,
                    config.dropdowns.estadoTicket,
                    true,
                    'Sin seleccionar (pendiente de verificar)'
                  )}
                </div>
              )}

              <div>
                <label className={LABEL_CLASS}>Estado de revisión</label>
                {renderSelectChip(
                  estadoRevisionId,
                  setEstadoRevisionId,
                  config.dropdowns[keys.revision]
                )}
              </div>

              {request.program !== 'comodin' && (
                <div>
                  <label className={LABEL_CLASS}>Monto validado por Miguel ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={montoValidado}
                    onChange={(e) => setMontoValidado(e.target.value)}
                    placeholder="Opcional / monto aprobado"
                    className={`${INPUT_CLASS} font-mono tabular-nums`}
                  />
                </div>
              )}
            </div>

            <div>
              <label className={LABEL_CLASS}>
                {request.program === 'magoya'
                  ? 'Observación de Miguel para Ramiro'
                  : 'Observación de Miguel'}
              </label>
              <textarea
                rows={2}
                value={observacionMiguel}
                onChange={(e) => setObservacionMiguel(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </section>

          {/* 6. BLOQUE: COMUNICACIÓN CON RAMIRO (Vista previa estilo WhatsApp) */}
          <section className={SECTION_CARD_CLASS}>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E6EC]/80 dark:border-[#242836]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                    Comunicación con Ramiro
                  </h3>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {request.whatsappRamiroOpenedAt
                      ? `Última apertura registrada: ${formatDateTimeAr(request.whatsappRamiroOpenedAt)} (no garantiza envío efectivo)`
                      : 'Vista previa del mensaje listo para enviar por WhatsApp'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!useCustomRamiroMsg) {
                    setCustomRamiroMsg(generatedRamiroMsg);
                    setUseCustomRamiroMsg(true);
                  } else {
                    setUseCustomRamiroMsg(false);
                    setCustomRamiroMsg('');
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F9FAFB] dark:bg-[#191C26] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] hover:border-[#E52421] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 text-[#E52421]" />
                <span>
                  {useCustomRamiroMsg
                    ? 'Restaurar mensaje automático'
                    : 'Editar texto antes de enviar'}
                </span>
              </button>
            </div>

            {/* WhatsApp-style conversation preview */}
            <div className="rounded-xl bg-[#EFEAE2] dark:bg-[#0B141A] border border-[#DFD8CE] dark:border-[#1E2B33] p-4">
              <div className="flex items-center justify-between text-[11px] text-neutral-600 dark:text-neutral-400 mb-2.5 px-1">
                <span className="font-semibold">Destinatario: Ramiro</span>
                <span>
                  {useCustomRamiroMsg ? 'Editando mensaje personalizado' : 'Plantilla automática'}
                </span>
              </div>

              <div className="ml-auto max-w-[94%] rounded-2xl rounded-tr-sm bg-[#D9FDD3] dark:bg-[#005C4B] border border-[#C3EAB9] dark:border-[#0B715E] px-3.5 py-3 shadow-xs">
                {useCustomRamiroMsg ? (
                  <textarea
                    rows={7}
                    value={activeRamiroMsg}
                    onChange={(e) => setCustomRamiroMsg(e.target.value)}
                    className="w-full bg-white/85 dark:bg-[#0B141A]/60 border border-emerald-600/30 rounded-lg px-2.5 py-2 text-xs text-[#111B21] dark:text-[#E9EDEF] leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-600/35"
                  />
                ) : (
                  <div className="text-xs text-[#111B21] dark:text-[#E9EDEF] whitespace-pre-wrap leading-relaxed break-words">
                    {activeRamiroMsg}
                  </div>
                )}
                <div className="mt-1.5 flex items-center justify-end gap-1 text-[10px] text-[#54656F] dark:text-[#A3C5BD]">
                  <span>Vista previa</span>
                  <CheckCheck className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>

            {!config.ramiroPhone && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Configurá el teléfono de Ramiro en la pestaña <strong>Configuración</strong> para
                habilitar el envío directo.
              </p>
            )}
            {!comodinSendGate.allowed && (
              <p className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{comodinSendGate.reason}</span>
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Abre WhatsApp con el destinatario y el texto listo sin enviarlo automáticamente.
              </span>
              {ramiroWa.valid && comodinSendGate.allowed ? (
                <a
                  href={ramiroWa.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleLogWhatsAppOpen('ramiro')}
                  className="px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Enviar datos a Ramiro</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="px-4 py-2 rounded-xl bg-neutral-200 dark:bg-[#242836] text-neutral-400 text-xs font-bold inline-flex items-center gap-2 cursor-not-allowed whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Enviar datos a Ramiro</span>
                </button>
              )}
            </div>
          </section>

          {/* BLOQUE: CONTROL DE TRANSFERENCIA */}
          <section className={SECTION_CARD_CLASS}>
            <div className="flex items-center gap-2.5 pb-3 border-b border-[#E2E6EC]/80 dark:border-[#242836]">
              <div className="w-8 h-8 rounded-lg bg-[#F5F6F8] dark:bg-[#1C202E] text-neutral-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                <ArrowLeftRight className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                  Control de transferencia
                </h3>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Registro del pago efectivo, fecha e indicaciones de Ramiro
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className={LABEL_CLASS}>Transferencia realizada</label>
                {renderSelectChip(
                  transferenciaId,
                  setTransferenciaId,
                  config.dropdowns[keys.transferencia]
                )}
              </div>
              <div>
                <label className={LABEL_CLASS}>Monto efectivamente reintegrado ($)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={montoReintegrado}
                  onChange={(e) => setMontoReintegrado(e.target.value)}
                  placeholder="Importe transferido"
                  className={`${INPUT_CLASS} font-mono font-bold tabular-nums`}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Fecha efectiva de transferencia</label>
                <input
                  type="date"
                  value={fechaTransferencia}
                  onChange={(e) => setFechaTransferencia(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
              <div className="sm:col-span-3">
                <label className={LABEL_CLASS}>Observación de Ramiro</label>
                <textarea
                  rows={2}
                  value={observacionRamiro}
                  onChange={(e) => setObservacionRamiro(e.target.value)}
                  placeholder="Comentarios o novedades de la transferencia..."
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </section>

          {/* 5. BLOQUE: COMPROBANTE DE REINTEGRO (Zona con bordes discontinuos e íconos) */}
          <section className={SECTION_CARD_CLASS}>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E6EC]/80 dark:border-[#242836]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#F5F6F8] dark:bg-[#1C202E] text-neutral-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                  <FileCheck2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                    Comprobante de reintegro
                  </h3>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Respaldo de la transferencia efectuada
                  </p>
                </div>
              </div>
              <div className="w-56">
                {renderSelectChip(
                  controlComprobanteId,
                  setControlComprobanteId,
                  config.dropdowns[keys.comprobante]
                )}
              </div>
            </div>

            {comprobanteFile ? (
              <div className="flex flex-col sm:flex-row items-start gap-4 p-4 rounded-xl bg-[#F9FAFB] dark:bg-[#191C26] border border-[#E2E6EC] dark:border-[#2B3040]">
                {comprobantePreviewSrc ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewLightbox({
                        title: comprobanteFile.name || 'Comprobante',
                        src: comprobantePreviewSrc,
                      })
                    }
                    title="Ampliar vista previa del comprobante"
                    className="w-24 h-24 rounded-xl overflow-hidden border border-[#E2E6EC] dark:border-[#2B3040] shrink-0 bg-neutral-100 dark:bg-[#101218] cursor-pointer hover:opacity-90 transition-opacity"
                  >
                    <img
                      src={comprobantePreviewSrc}
                      alt="Vista previa comprobante"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#2B3040] flex items-center justify-center shrink-0">
                    <FileText className="w-7 h-7 text-neutral-400" />
                  </div>
                )}

                <div className="flex-1 min-w-0 space-y-2">
                  <div>
                    <div className="text-xs font-bold text-[#101014] dark:text-[#F3F4F6] truncate">
                      {comprobanteFile.name}
                    </div>
                    {safeComprobanteExternal && (
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                        {safeComprobanteExternal}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {safeComprobanteExternal && (
                      <a
                        href={safeComprobanteExternal}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir comprobante</span>
                      </a>
                    )}
                    {comprobanteFile.dataUrl && (
                      <a
                        href={comprobanteFile.dataUrl}
                        download={comprobanteFile.name || 'comprobante'}
                        className="px-3 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-white dark:bg-[#141720] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] inline-flex items-center gap-1.5 hover:border-[#101014] dark:hover:border-neutral-400 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Descargar para adjuntar en WhatsApp</span>
                      </a>
                    )}
                    <label className="px-3 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-white dark:bg-[#141720] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] inline-flex items-center gap-1.5 cursor-pointer hover:border-[#E52421] transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Reemplazar archivo</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                        onChange={(e) => handleAttachUpload(e.target.files?.[0], 'comprobante')}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setComprobanteFile(null);
                        setComprobanteLinkInput('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      <span>Quitar</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-[#D1D6E0] dark:border-[#2E3446] bg-[#F9FAFB] dark:bg-[#191C26]/70 hover:border-[#E52421]/60 dark:hover:border-[#E52421]/60 transition-colors cursor-pointer text-center">
                <div className="w-10 h-10 rounded-xl bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#2B3040] flex items-center justify-center text-neutral-500 dark:text-neutral-300">
                  <UploadCloud className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-[#101014] dark:text-[#F3F4F6]">
                    Adjuntar comprobante de transferencia (imagen o PDF)
                  </div>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    PNG, JPG, WEBP, GIF o PDF · o pegá su enlace de Google Drive debajo
                  </p>
                </div>
                <span className="mt-1 px-3.5 py-1.5 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-semibold inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Subir imagen/PDF</span>
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                  onChange={(e) => handleAttachUpload(e.target.files?.[0], 'comprobante')}
                  className="hidden"
                />
              </label>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Link2 className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={comprobanteLinkInput}
                  onChange={(e) => setComprobanteLinkInput(e.target.value)}
                  placeholder="Enlace de Google Drive del comprobante..."
                  className={`${INPUT_CLASS} pl-8`}
                />
              </div>
              <button
                type="button"
                onClick={() => handleApplyLink('comprobante')}
                className="px-3.5 py-2 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                Vincular enlace
              </button>
              {!comprobanteFile && (
                <label className="px-3.5 py-2 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-white dark:bg-[#191C26] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] inline-flex items-center gap-1.5 cursor-pointer hover:border-[#E52421] transition-colors whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Subir imagen/PDF</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                    onChange={(e) => handleAttachUpload(e.target.files?.[0], 'comprobante')}
                    className="hidden"
                  />
                </label>
              )}
            </div>
            {comprobanteErr && (
              <p className="text-[11px] text-red-600 dark:text-red-400">{comprobanteErr}</p>
            )}

            <div className="pt-2 border-t border-[#E2E6EC]/70 dark:border-[#242836]">
              <label className={LABEL_CLASS}>
                Excepción expresa sin comprobante (solo si corresponde cerrar con reintegro sin
                archivo)
              </label>
              <input
                type="text"
                value={excepcionComprobanteMotivo}
                onChange={(e) => setExcepcionComprobanteMotivo(e.target.value)}
                placeholder="Ej.: Transferencia verificada en extracto bancario..."
                className={INPUT_CLASS}
              />
            </div>
          </section>

          {/* 6. BLOQUE: COMUNICACIÓN CON EL USUARIO (Vista previa estilo WhatsApp) */}
          <section className={SECTION_CARD_CLASS}>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E6EC]/80 dark:border-[#242836]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                    Comunicación con el usuario
                  </h3>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {request.whatsappUsuarioOpenedAt
                      ? `Última apertura registrada: ${formatDateTimeAr(request.whatsappUsuarioOpenedAt)} (no garantiza envío)`
                      : 'Mensaje personalizado de aviso por WhatsApp'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!useCustomUserMsg) {
                    setCustomUserMsg(generatedUserMsg);
                    setUseCustomUserMsg(true);
                  } else {
                    setUseCustomUserMsg(false);
                    setCustomUserMsg('');
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F9FAFB] dark:bg-[#191C26] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] hover:border-[#E52421] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 text-[#E52421]" />
                <span>{useCustomUserMsg ? 'Restaurar plantilla' : 'Editar mensaje'}</span>
              </button>
            </div>

            {/* WhatsApp-style conversation preview */}
            <div className="rounded-xl bg-[#EFEAE2] dark:bg-[#0B141A] border border-[#DFD8CE] dark:border-[#1E2B33] p-4">
              <div className="flex items-center justify-between text-[11px] text-neutral-600 dark:text-neutral-400 mb-2.5 px-1">
                <span className="font-semibold truncate">
                  Destinatario: {nombreApellido || 'Usuario'}
                  {userDirectWa.valid ? ` (${userDirectWa.displayNormalized})` : ''}
                </span>
                <span className="shrink-0">
                  {useCustomUserMsg ? 'Editando mensaje' : 'Plantilla automática'}
                </span>
              </div>

              <div className="ml-auto max-w-[94%] rounded-2xl rounded-tr-sm bg-[#D9FDD3] dark:bg-[#005C4B] border border-[#C3EAB9] dark:border-[#0B715E] px-3.5 py-3 shadow-xs">
                {useCustomUserMsg ? (
                  <textarea
                    rows={5}
                    value={activeUserMsg}
                    onChange={(e) => setCustomUserMsg(e.target.value)}
                    className="w-full bg-white/85 dark:bg-[#0B141A]/60 border border-emerald-600/30 rounded-lg px-2.5 py-2 text-xs text-[#111B21] dark:text-[#E9EDEF] leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-600/35"
                  />
                ) : (
                  <div className="text-xs text-[#111B21] dark:text-[#E9EDEF] whitespace-pre-wrap leading-relaxed break-words">
                    {activeUserMsg}
                  </div>
                )}
                <div className="mt-1.5 flex items-center justify-end gap-1 text-[10px] text-[#54656F] dark:text-[#A3C5BD]">
                  <span>Vista previa</span>
                  <CheckCheck className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400 max-w-md">
                WhatsApp Web/App no permite adjuntar archivos automáticamente por enlace; descargá
                el comprobante arriba para adjuntarlo manualmente.
              </span>
              {userMsgWa.valid ? (
                <a
                  href={userMsgWa.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleLogWhatsAppOpen('usuario')}
                  className="px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Avisar al usuario por WhatsApp</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="px-4 py-2 rounded-xl bg-neutral-200 dark:bg-[#242836] text-neutral-400 text-xs font-bold inline-flex items-center gap-2 cursor-not-allowed whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Avisar al usuario por WhatsApp</span>
                </button>
              )}
            </div>
          </section>

          {/* 7. BLOQUE: CIERRE MANUAL Y CONSOLIDACIÓN (Acciones diferenciadas + eliminación aislada) */}
          <section className={SECTION_CARD_CLASS}>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E6EC]/80 dark:border-[#242836]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#F5F6F8] dark:bg-[#1C202E] text-neutral-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                    Cierre manual y consolidación
                  </h3>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Impacto en el Registro consolidado y acciones de gestión
                  </p>
                </div>
              </div>

              {fechaCierre && (
                <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                  Cerrada el {formatShortDateAr(fechaCierre)}
                </span>
              )}
            </div>

            <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
              Una solicitud solo impacta en el <strong>Registro consolidado</strong> y los resúmenes
              económicos cuando confirmás manualmente su cierre con reintegro.
            </p>

            {/* Primary operational actions */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-[#101014] dark:bg-white hover:opacity-90 text-white dark:text-[#101014] text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-opacity whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                <span>Guardar cambios</span>
              </button>

              {alreadyClosed ? (
                <button
                  type="button"
                  onClick={() => {
                    onReopenRequest(draftRequest);
                    setSavedNotice(
                      'Solicitud reabierta. El registro consolidado quedó sincronizado.'
                    );
                    window.setTimeout(() => setSavedNotice(''), 3000);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shadow-sm"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reabrir solicitud</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCloseModalOpen(true)}
                  className="px-4 py-2.5 rounded-xl bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shadow-sm"
                >
                  <Lock className="w-4 h-4" />
                  <span>Cerrar solicitud</span>
                </button>
              )}
            </div>

            {/* Visually separated destructive action zone */}
            <div className="pt-4 mt-2 border-t border-dashed border-[#E2E6EC] dark:border-[#2A2F40] flex flex-wrap items-center justify-between gap-3">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Si esta solicitud fue cargada por error o está duplicada, podés enviarla a la
                Papelera sin perder su identificador de origen.
              </div>
              <button
                type="button"
                onClick={() => setTrashModalOpen(true)}
                className="px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/50 dark:bg-red-950/25 text-red-700 dark:text-red-400 hover:bg-red-100/70 dark:hover:bg-red-950/50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Enviar a Papelera</span>
              </button>
            </div>
          </section>

          {/* 7. HISTORIAL DE MODIFICACIONES (Línea de tiempo cronológica) */}
          <section className={SECTION_CARD_CLASS}>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E6EC]/80 dark:border-[#242836]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#F5F6F8] dark:bg-[#1C202E] text-neutral-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                    Historial de modificaciones
                  </h3>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Trazabilidad cronológica de ediciones, aperturas de WhatsApp y cierres
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 tabular-nums">
                {request.auditLog?.length || 0}{' '}
                {(request.auditLog?.length || 0) === 1 ? 'evento' : 'eventos'}
              </span>
            </div>

            {(request.auditLog || []).length === 0 ? (
              <p className="text-xs text-neutral-400 py-2">Sin eventos registrados todavía.</p>
            ) : (
              <div className="max-h-60 overflow-y-auto pr-2">
                <ol className="relative ml-2.5 border-l border-[#E2E6EC] dark:border-[#2A2F40] space-y-4 py-1">
                  {request.auditLog.map((ev, idx) => {
                    const isCloseEvent = ev.action.toLowerCase().includes('cierre');
                    const isReopenEvent = ev.action.toLowerCase().includes('reabierta');
                    return (
                      <li key={ev.id} className="pl-5 relative">
                        <span
                          aria-hidden="true"
                          className={`absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full ring-4 ring-white dark:ring-[#141720] ${
                            isCloseEvent
                              ? 'bg-emerald-600'
                              : isReopenEvent
                                ? 'bg-amber-500'
                                : idx === 0
                                  ? 'bg-[#E52421]'
                                  : 'bg-neutral-300 dark:bg-neutral-600'
                          }`}
                        />
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#101014] dark:text-[#F3F4F6]">
                              {ev.action}
                            </div>
                            <p className="text-[11px] text-neutral-600 dark:text-neutral-300 mt-0.5 leading-relaxed">
                              {ev.detail}
                            </p>
                          </div>
                          <div className="text-[11px] font-mono text-neutral-400 dark:text-neutral-500 whitespace-nowrap shrink-0 sm:text-right tabular-nums">
                            <div>{formatDateTimeAr(ev.timestamp)}</div>
                            <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400">
                              {ev.usuario}
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </section>
        </form>
      </div>

      {/* Modal confirmación Cierre manual */}
      {closeModalOpen && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-[#101014] dark:text-[#F3F4F6]">
              Confirmar cierre manual de solicitud
            </h3>

            {closeEval.canCloseWithRefund ? (
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                <p className="font-bold">Lista para consolidar económicamente</p>
                <p>
                  Se generará un único registro en el <strong>Registro consolidado</strong> por{' '}
                  <strong className="tabular-nums">
                    {formatArsAmount(draftRequest.montoReintegrado)}
                  </strong>{' '}
                  con fecha de transferencia{' '}
                  <strong className="tabular-nums">
                    {formatShortDateAr(draftRequest.fechaTransferencia)}
                  </strong>
                  .
                </p>
                {closeEval.hasReceiptException && (
                  <p className="text-[11px] italic">
                    Con excepción expresa de comprobante: {draftRequest.excepcionComprobanteMotivo}
                  </p>
                )}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
                <p className="font-bold">Requisitos faltantes para consolidar un reintegro:</p>
                <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                  {closeEval.missingForRefund.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
                <p className="text-[11px] pt-1">
                  Si la solicitud fue rechazada o concluye sin pago, podés cerrarla sin generar
                  movimiento económico.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCloseModalOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-neutral-600 dark:text-neutral-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleExecuteClose(false)}
                className="px-3.5 py-2 rounded-lg bg-neutral-700 hover:bg-neutral-800 text-white text-xs font-bold cursor-pointer"
              >
                Cerrar sin movimiento económico
              </button>
              {closeEval.canCloseWithRefund && (
                <button
                  type="button"
                  onClick={() => handleExecuteClose(true)}
                  className="px-4 py-2 rounded-lg bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-bold cursor-pointer"
                >
                  Confirmar cierre y consolidar
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal enviar a Papelera */}
      {trashModalOpen && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141720] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-[#101014] dark:text-[#F3F4F6]">
              ¿Enviar solicitud a la Papelera?
            </h3>
            <p className="text-xs text-neutral-600 dark:text-neutral-300">
              La solicitud se excluirá de la tabla operativa, de las notificaciones y de los
              resúmenes económicos. Su identificador de origen se conservará para evitar
              reimportaciones automáticas. No se eliminan respuestas originales de Google Forms ni
              archivos en Google Drive.
            </p>
            {linkedConsolidated && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 font-semibold">
                Advertencia económica: esta solicitud tiene un reintegro consolidado de{' '}
                <span className="tabular-nums">
                  {formatArsAmount(linkedConsolidated.montoReintegrado)}
                </span>
                . Al enviarla a la Papelera, ese importe dejará de contabilizarse en el consolidado
                y los resúmenes.
              </div>
            )}
            <input
              type="text"
              value={trashReason}
              onChange={(e) => setTrashReason(e.target.value)}
              placeholder="Motivo de eliminación (opcional)"
              className={INPUT_CLASS}
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setTrashModalOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onMoveToTrash(draftRequest, trashReason.trim());
                  setTrashModalOpen(false);
                  onClose();
                }}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                Confirmar envío a Papelera
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Preview Lightbox */}
      {previewLightbox && (
        <div
          className="fixed inset-0 z-[70] bg-black/80 flex items-center justify-center p-6"
          onClick={() => setPreviewLightbox(null)}
        >
          <div
            className="max-w-4xl max-h-[90vh] bg-[#101218] rounded-2xl overflow-hidden flex flex-col border border-white/15"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex items-center justify-between text-white text-xs font-bold border-b border-white/10">
              <span className="truncate">{previewLightbox.title}</span>
              <button
                type="button"
                onClick={() => setPreviewLightbox(null)}
                className="p-1 hover:bg-white/10 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewLightbox.src}
              alt={previewLightbox.title}
              referrerPolicy="no-referrer"
              className="max-h-[80vh] object-contain bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};
