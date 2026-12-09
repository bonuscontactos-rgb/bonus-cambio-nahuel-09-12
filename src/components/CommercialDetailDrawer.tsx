import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  MessageCircle,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { COMPANY_STATUS_OPTIONS, type Company, type TeamMember } from '../types';
import type {
  CommercialDropdownConfig,
  CommercialInteraction,
  CommercialRecord,
} from '../types/commercial';
import { sanitizeFirestoreId } from '../utils/calculations';
import {
  findOptionById,
  formatDateTimeAr,
  formatShortDateAr,
  getArgentinaNowDateTimeLocal,
  getSafeExternalUrl,
  normalizeArgentineWhatsApp,
} from '../utils/commercialHelpers';

interface CommercialDetailDrawerProps {
  company: Company;
  record: CommercialRecord;
  interactions: CommercialInteraction[];
  config: CommercialDropdownConfig;
  activeMember: TeamMember;
  onClose: () => void;
  onSaveFields: (updatedCompany: Company, updatedRecord: CommercialRecord) => void;
  onRequestInteresadoChange: (company: Company, record: CommercialRecord, nextInteresadoId: string) => void;
  onChangeCallStatus: (company: Company, record: CommercialRecord, nextCallId: string) => void;
  onAddInteraction: (
    interaction: CommercialInteraction,
    updateLastContactDate?: string
  ) => void;
  onDeleteInteraction: (interactionId: string) => void;
  onReopenFollowUp: (company: Company, record: CommercialRecord) => void;
  onArchiveTrackingOnly: (empresaId: string) => void;
  onDeleteCompanyPermanently: (empresaId: string) => void;
}

export const CommercialDetailDrawer: React.FC<CommercialDetailDrawerProps> = ({
  company,
  record,
  interactions,
  config,
  activeMember,
  onClose,
  onSaveFields,
  onRequestInteresadoChange,
  onChangeCallStatus,
  onAddInteraction,
  onDeleteInteraction,
  onReopenFollowUp,
  onArchiveTrackingOnly,
  onDeleteCompanyPermanently,
}) => {
  // Editable shared & private fields
  const [nombre, setNombre] = useState(company.nombre);
  const [linkPropuesta, setLinkPropuesta] = useState(company.linkPropuesta || '');
  const [contactoPrincipal, setContactoPrincipal] = useState(company.contactoPrincipal || '');
  const [telefonoPrincipal, setTelefonoPrincipal] = useState(company.telefonoPrincipal || '');
  const [segundoContacto, setSegundoContacto] = useState(record.segundoContacto || '');
  const [segundoTelefono, setSegundoTelefono] = useState(record.segundoTelefono || '');
  const [detalles, setDetalles] = useState(record.detalles || '');
  const [fechaContactoInicial, setFechaContactoInicial] = useState(record.fechaContactoInicial || '');
  const [fechaUltimoContacto, setFechaUltimoContacto] = useState(record.fechaUltimoContacto || '');
  const [fechaProximoSeguimiento, setFechaProximoSeguimiento] = useState(
    record.fechaProximoSeguimiento || ''
  );
  const [origenContactoId, setOrigenContactoId] = useState(record.origenContactoId || 'prospeccion_individual');
  const [eventoReferencia, setEventoReferencia] = useState(record.eventoReferencia || '');
  const [savedNotice, setSavedNotice] = useState('');

  // Interaction composer state ("Registrar gestión")
  const [showInteractionForm, setShowInteractionForm] = useState(false);
  const defaultInteractionType =
    config.tipoInteraccion.find((o) => o.active)?.id || 'llamada';
  const [intFechaHora, setIntFechaHora] = useState(getArgentinaNowDateTimeLocal());
  const [intTipoId, setIntTipoId] = useState(defaultInteractionType);
  const [intPersona, setIntPersona] = useState(company.contactoPrincipal || '');
  const [intComentario, setIntComentario] = useState('');
  const [intEfectivo, setIntEfectivo] = useState(true);

  // Differentiated deletion modal
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [confirmPermanentChecked, setConfirmPermanentChecked] = useState(false);

  // Reopen confirmation
  const [confirmReopen, setConfirmReopen] = useState(false);

  useEffect(() => {
    setNombre(company.nombre);
    setLinkPropuesta(company.linkPropuesta || '');
    setContactoPrincipal(company.contactoPrincipal || '');
    setTelefonoPrincipal(company.telefonoPrincipal || '');
    setSegundoContacto(record.segundoContacto || '');
    setSegundoTelefono(record.segundoTelefono || '');
    setDetalles(record.detalles || '');
    setFechaContactoInicial(record.fechaContactoInicial || '');
    setFechaUltimoContacto(record.fechaUltimoContacto || '');
    setFechaProximoSeguimiento(record.fechaProximoSeguimiento || '');
    setOrigenContactoId(record.origenContactoId || 'prospeccion_individual');
    setEventoReferencia(record.eventoReferencia || '');
  }, [company, record]);

  const sortedInteractions = useMemo(() => {
    return [...interactions]
      .filter((i) => i.empresaId === company.id)
      .sort((a, b) => b.fechaHora.localeCompare(a.fechaHora));
  }, [interactions, company.id]);

  const primaryWa = normalizeArgentineWhatsApp(telefonoPrincipal);
  const secondaryWa = normalizeArgentineWhatsApp(segundoTelefono);
  const safeProposalUrl = getSafeExternalUrl(linkPropuesta);

  const selectedInteresado = findOptionById(config.interesado, record.interesadoId);
  const selectedCall = findOptionById(config.estadoLlamada, record.estadoLlamadaId);

  const activeInteresadoOptions = config.interesado.filter(
    (o) => o.active || o.id === record.interesadoId
  );
  const activeCallOptions = config.estadoLlamada.filter(
    (o) => o.active || o.id === record.estadoLlamadaId
  );
  const activeOriginOptions = config.origenContacto.filter(
    (o) => o.active || o.id === origenContactoId
  );
  const activeInteractionTypeOptions = config.tipoInteraccion.filter(
    (o) => o.active || o.id === intTipoId
  );

  const statusLabel =
    COMPANY_STATUS_OPTIONS.find((s) => s.value === company.estado)?.label || company.estado;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = nombre.trim() || company.nombre;
    const nowIso = new Date().toISOString();

    const updatedCompany: Company = {
      ...company,
      nombre: cleanName,
      linkPropuesta: linkPropuesta.trim(),
      contactoPrincipal: contactoPrincipal.trim(),
      telefonoPrincipal: telefonoPrincipal.trim(),
    };

    const updatedRecord: CommercialRecord = {
      ...record,
      id: company.id,
      empresaId: company.id,
      segundoContacto: segundoContacto.trim(),
      segundoTelefono: segundoTelefono.trim(),
      detalles: detalles.trim(),
      fechaContactoInicial,
      fechaUltimoContacto,
      fechaProximoSeguimiento,
      origenContactoId,
      eventoReferencia: eventoReferencia.trim(),
      hasCommercialTracking: true,
      archivedFromTracking: false,
      createdAtIso: record.createdAtIso || nowIso,
      updatedAtIso: nowIso,
    };

    onSaveFields(updatedCompany, updatedRecord);
    setSavedNotice('Cambios guardados y sincronizados con la base central.');
    window.setTimeout(() => setSavedNotice(''), 3000);
  };

  const handleOpenInteractionForm = () => {
    setIntFechaHora(getArgentinaNowDateTimeLocal());
    setIntTipoId(defaultInteractionType);
    setIntPersona(contactoPrincipal || segundoContacto || '');
    setIntComentario('');
    setIntEfectivo(true);
    setShowInteractionForm(true);
  };

  const handleSubmitInteraction = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanComment = intComentario.trim();
    if (!cleanComment) return;

    const entry: CommercialInteraction = {
      id: sanitizeFirestoreId('cint'),
      empresaId: company.id,
      fechaHora: intFechaHora || getArgentinaNowDateTimeLocal(),
      usuario: activeMember === 'Ramiro' ? 'Ramiro' : 'Miguel',
      tipoInteraccionId: intTipoId,
      personaContactada: intPersona.trim(),
      comentario: cleanComment,
      esContactoEfectivo: intEfectivo,
      esCambioEstado: false,
    };

    const interactionDateYmd = entry.fechaHora.slice(0, 10);
    const shouldUpdateLastContact =
      intEfectivo &&
      interactionDateYmd.length === 10 &&
      (!fechaUltimoContacto || interactionDateYmd >= fechaUltimoContacto);

    if (shouldUpdateLastContact) {
      setFechaUltimoContacto(interactionDateYmd);
    }

    onAddInteraction(entry, shouldUpdateLastContact ? interactionDateYmd : undefined);
    setShowInteractionForm(false);
    setIntComentario('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex justify-end">
      <div className="w-full max-w-3xl bg-white dark:bg-[#101218] border-l border-[#E2E6EC] dark:border-[#262A36] h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E2E6EC] dark:border-[#262A36] flex items-start justify-between gap-4 shrink-0 bg-[#F9FAFB] dark:bg-[#14161D]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  company.estado === 'Activa'
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                    : company.estado === 'Prospecto rechazada'
                      ? 'bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300'
                      : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                }`}
              >
                {statusLabel}
              </span>
              {record.reopenedAt && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300">
                  Reabierta ({formatShortDateAr(record.reopenedAt)})
                </span>
              )}
              <span className="text-[11px] text-neutral-400 font-mono">
                ID: {company.id}
              </span>
            </div>
            <h2 className="text-xl font-bold text-[#101014] dark:text-[#F3F4F6] truncate mt-1">
              {company.nombre}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {company.localidad}
              {company.rubro ? ` · ${company.rubro}` : ''}
              {record.fechaCambioEstado
                ? ` · Último cambio de estado: ${formatShortDateAr(record.fechaCambioEstado)}${record.ultimoUsuarioCambioEstado ? ` (${record.ultimoUsuarioCambioEstado})` : ''}`
                : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ficha comercial"
            className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-[#1F2330] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {savedNotice && (
            <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}

          {/* Reopen banner for rejected companies */}
          {company.estado === 'Prospecto rechazada' && (
            <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  Esta empresa figura como Prospecto rechazada
                </p>
                <p className="text-xs text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                  Podés retomar la negociación sin perder ningún registro del historial anterior.
                </p>
              </div>
              {confirmReopen ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onReopenFollowUp(company, record);
                      setConfirmReopen(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-bold cursor-pointer"
                  >
                    Confirmar reapertura
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReopen(false)}
                    className="px-2.5 py-1.5 text-xs text-neutral-600 dark:text-neutral-300 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReopen(true)}
                  className="px-3.5 py-2 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reabrir seguimiento</span>
                </button>
              )}
            </div>
          )}

          {/* Quick independent commercial status selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#F8F6F4] dark:bg-[#14161D] border border-[#E6E2DC] dark:border-[#262A36] rounded-xl p-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1.5">
                Interesado
              </label>
              <select
                value={record.interesadoId}
                onChange={(e) => onRequestInteresadoChange(company, record, e.target.value)}
                className="w-full px-3 py-2 rounded-full text-xs font-bold border border-black/10 focus:outline-none cursor-pointer"
                style={{
                  backgroundColor: selectedInteresado?.bgColor || '#FEF3C7',
                  color: selectedInteresado?.textColor || '#92400E',
                }}
              >
                {activeInteresadoOptions.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-white text-[#101014]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1.5">
                Estado de llamada (independiente)
              </label>
              <select
                value={record.estadoLlamadaId}
                onChange={(e) => onChangeCallStatus(company, record, e.target.value)}
                className="w-full px-3 py-2 rounded-full text-xs font-bold border border-black/10 focus:outline-none cursor-pointer"
                style={{
                  backgroundColor: selectedCall?.bgColor || '#FEF3C7',
                  color: selectedCall?.textColor || '#92400E',
                }}
              >
                {activeCallOptions.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-white text-[#101014]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Full editable form */}
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Empresa (sincronizado con ficha maestra)
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-sm font-semibold text-[#101014] dark:text-[#F3F4F6]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Link de la propuesta
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={500}
                    value={linkPropuesta}
                    onChange={(e) => setLinkPropuesta(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="flex-1 px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                  />
                  {safeProposalUrl ? (
                    <a
                      href={safeProposalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Abrir documento</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="px-3 py-2 rounded-lg bg-neutral-200 dark:bg-[#242836] text-neutral-400 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-not-allowed"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Abrir documento</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Primary Contact */}
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Persona con la que hablé
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={contactoPrincipal}
                  onChange={(e) => setContactoPrincipal(e.target.value)}
                  placeholder="Nombre y apellido"
                  className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Número de contacto
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={50}
                    value={telefonoPrincipal}
                    onChange={(e) => setTelefonoPrincipal(e.target.value)}
                    placeholder="Ej.: 381 555-1234"
                    className="flex-1 px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                  />
                  {primaryWa.valid ? (
                    <a
                      href={primaryWa.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`WhatsApp principal (${primaryWa.displayNormalized})`}
                      className="px-3 py-2 rounded-lg bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="px-3 py-2 rounded-lg bg-neutral-200 dark:bg-[#242836] text-neutral-400 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-not-allowed"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Secondary Contact */}
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Segundo contacto
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={segundoContacto}
                  onChange={(e) => setSegundoContacto(e.target.value)}
                  placeholder="Nombre y apellido opcional"
                  className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Segundo número de contacto
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={50}
                    value={segundoTelefono}
                    onChange={(e) => setSegundoTelefono(e.target.value)}
                    placeholder="Teléfono opcional"
                    className="flex-1 px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                  />
                  {secondaryWa.valid ? (
                    <a
                      href={secondaryWa.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`WhatsApp secundario (${secondaryWa.displayNormalized})`}
                      className="px-3 py-2 rounded-lg bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WA 2</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="px-3 py-2 rounded-lg bg-neutral-200 dark:bg-[#242836] text-neutral-400 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-not-allowed"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WA 2</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Origen & Referencia */}
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Origen del contacto
                </label>
                <select
                  value={origenContactoId}
                  onChange={(e) => setOrigenContactoId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-medium text-[#101014] dark:text-[#F3F4F6]"
                >
                  {activeOriginOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Evento o referencia
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={eventoReferencia}
                  onChange={(e) => setEventoReferencia(e.target.value)}
                  placeholder="Ronda de negocios, evento o referente"
                  className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                />
              </div>

              {/* Dates */}
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Fecha de contacto inicial
                  </label>
                  <input
                    type="date"
                    value={fechaContactoInicial}
                    onChange={(e) => setFechaContactoInicial(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-mono text-[#101014] dark:text-[#F3F4F6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Fecha de último contacto
                  </label>
                  <input
                    type="date"
                    value={fechaUltimoContacto}
                    onChange={(e) => setFechaUltimoContacto(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-mono text-[#101014] dark:text-[#F3F4F6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Próximo seguimiento
                  </label>
                  <input
                    type="date"
                    value={fechaProximoSeguimiento}
                    onChange={(e) => setFechaProximoSeguimiento(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-mono text-[#101014] dark:text-[#F3F4F6]"
                  />
                </div>
              </div>

              {/* Detalles */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Detalles (observaciones generales privadas)
                </label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={detalles}
                  onChange={(e) => setDetalles(e.target.value)}
                  placeholder="Observaciones generales de la gestión comercial..."
                  className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmPermanentChecked(false);
                  setDeleteDialogOpen(true);
                }}
                className="px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Eliminar / Archivar</span>
              </button>

              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar cambios</span>
              </button>
            </div>
          </form>

          {/* Historial de gestión comercial */}
          <div className="pt-5 border-t border-[#E2E6EC] dark:border-[#262A36] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#E52421]" />
                <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                  Historial de gestión comercial ({sortedInteractions.length})
                </h3>
              </div>

              <button
                type="button"
                onClick={handleOpenInteractionForm}
                className="px-3.5 py-2 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Registrar gestión</span>
              </button>
            </div>

            {/* Interaction Form */}
            {showInteractionForm && (
              <form
                onSubmit={handleSubmitInteraction}
                className="bg-[#F8F6F4] dark:bg-[#14161D] border border-[#E6E2DC] dark:border-[#262A36] rounded-xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#101014] dark:text-white">
                    Nueva interacción · Registrado por {activeMember}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowInteractionForm(false)}
                    className="text-neutral-400 hover:text-neutral-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                      Fecha y hora
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={intFechaHora}
                      onChange={(e) => setIntFechaHora(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-mono text-[#101014] dark:text-[#F3F4F6]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                      Tipo de interacción
                    </label>
                    <select
                      value={intTipoId}
                      onChange={(e) => setIntTipoId(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-medium text-[#101014] dark:text-[#F3F4F6]"
                    >
                      {activeInteractionTypeOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                      Persona contactada
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={intPersona}
                      onChange={(e) => setIntPersona(e.target.value)}
                      placeholder="Ej.: Gerente de RRHH"
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Comentario o descripción de la gestión *
                  </label>
                  <textarea
                    rows={3}
                    required
                    maxLength={2000}
                    value={intComentario}
                    onChange={(e) => setIntComentario(e.target.value)}
                    placeholder="Detalle de lo conversado, acuerdos o resultado del intento de contacto..."
                    className="w-full px-3 py-2 bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer text-[#101014] dark:text-[#F3F4F6] font-medium">
                      <input
                        type="radio"
                        name="contactoEfectivo"
                        checked={intEfectivo}
                        onChange={() => setIntEfectivo(true)}
                      />
                      <span>Contacto efectivo (actualiza último contacto)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-neutral-600 dark:text-neutral-300">
                      <input
                        type="radio"
                        name="contactoEfectivo"
                        checked={!intEfectivo}
                        onChange={() => setIntEfectivo(false)}
                      />
                      <span>Intento sin respuesta (no cambia último contacto)</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-bold cursor-pointer"
                  >
                    Guardar gestión
                  </button>
                </div>
              </form>
            )}

            {/* Chronological list (newest first) */}
            {sortedInteractions.length === 0 ? (
              <div className="bg-[#F9FAFB] dark:bg-[#14161D] border border-dashed border-[#E2E6EC] dark:border-[#262A36] rounded-xl p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                Todavía no hay gestiones registradas para esta empresa. Presioná{' '}
                <strong className="text-[#101014] dark:text-white">Registrar gestión</strong> para
                documentar llamadas, WhatsApp, reuniones o envíos de propuesta.
              </div>
            ) : (
              <div className="space-y-2.5">
                {sortedInteractions.map((inter) => {
                  const typeOpt = findOptionById(config.tipoInteraccion, inter.tipoInteraccionId);
                  return (
                    <article
                      key={inter.id}
                      className="bg-[#F9FAFB] dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-xl p-3.5 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                            style={{
                              backgroundColor: inter.esCambioEstado
                                ? '#E0E7FF'
                                : typeOpt?.bgColor || '#E5E7EB',
                              color: inter.esCambioEstado
                                ? '#3730A3'
                                : typeOpt?.textColor || '#374151',
                            }}
                          >
                            {inter.esCambioEstado
                              ? 'Cambio de estado'
                              : typeOpt?.label || inter.tipoInteraccionId}
                          </span>

                          {!inter.esCambioEstado && !inter.esContactoEfectivo && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300">
                              Intento sin respuesta
                            </span>
                          )}

                          <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatDateTimeAr(inter.fechaHora)}
                          </span>

                          <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 flex items-center gap-1">
                            <User className="w-3 h-3" />
                            {inter.usuario}
                          </span>
                        </div>

                        {!inter.esCambioEstado && (
                          <button
                            type="button"
                            onClick={() => onDeleteInteraction(inter.id)}
                            title="Eliminar esta entrada"
                            className="p-1 text-neutral-400 hover:text-[#DC2626] rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {inter.personaContactada && (
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span>
                            Persona contactada:{' '}
                            <strong className="text-[#101014] dark:text-[#F3F4F6]">
                              {inter.personaContactada}
                            </strong>
                          </span>
                        </div>
                      )}

                      <p className="text-xs text-[#101014] dark:text-[#E5E7EB] whitespace-pre-line leading-relaxed">
                        {inter.comentario}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Differentiated Delete Modal */}
      {deleteDialogOpen && (
        <div className="fixed inset-0 z-60 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
                <h3 className="text-base font-bold text-[#101014] dark:text-white">
                  ¿Qué acción querés realizar sobre {company.nombre}?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteDialogOpen(false)}
                className="p-1 text-neutral-400 hover:text-neutral-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {/* Option 1: Archive/remove commercial tracking ONLY */}
              <div className="p-4 rounded-xl bg-[#F8F6F4] dark:bg-[#1A1D26] border border-[#E6E2DC] dark:border-[#2B3040] space-y-2">
                <div className="text-xs font-bold text-[#101014] dark:text-white flex items-center gap-1.5">
                  <Archive className="w-4 h-4 text-neutral-600 dark:text-neutral-300" />
                  <span>1. Quitar solo del Seguimiento comercial (Recomendado)</span>
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-400">
                  Archiva y retira este seguimiento del CRM comercial.{' '}
                  <strong>La empresa NO se elimina</strong> de la base central ni afecta Empresas,
                  Cobranzas o Marketing.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onArchiveTrackingOnly(company.id);
                    setDeleteDialogOpen(false);
                    onClose();
                  }}
                  className="px-3.5 py-2 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-bold cursor-pointer"
                >
                  Archivar solo el seguimiento comercial
                </button>
              </div>

              {/* Option 2: Permanent deletion from central base */}
              <div className="p-4 rounded-xl bg-red-50/70 dark:bg-red-950/25 border border-red-200 dark:border-red-900/50 space-y-2.5">
                <div className="text-xs font-bold text-[#DC2626] dark:text-red-400 flex items-center gap-1.5">
                  <Trash2 className="w-4 h-4" />
                  <span>2. Eliminar definitivamente de la base central</span>
                </div>
                <p className="text-xs text-red-900/80 dark:text-red-200/80">
                  Esta acción elimina permanentemente a <strong>{company.nombre}</strong> de la base
                  central de Empresas y puede afectar referencias en otros módulos. No se puede
                  deshacer.
                </p>
                <label className="flex items-start gap-2 text-xs text-red-900 dark:text-red-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmPermanentChecked}
                    onChange={(e) => setConfirmPermanentChecked(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Entiendo que esta empresa desaparecerá definitivamente de toda la aplicación.
                  </span>
                </label>
                <button
                  type="button"
                  disabled={!confirmPermanentChecked}
                  onClick={() => {
                    onDeleteCompanyPermanently(company.id);
                    setDeleteDialogOpen(false);
                    onClose();
                  }}
                  className="px-3.5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-45 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
                >
                  Eliminar definitivamente de la base central
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
