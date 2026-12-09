import React, { useEffect, useState } from 'react';
import { ExternalLink, MessageCircle, Plus, X } from 'lucide-react';
import { TUCUMAN_LOCALIDADES, type Company } from '../types';
import type { CommercialDropdownConfig, CommercialRecord } from '../types/commercial';
import { sanitizeFirestoreId } from '../utils/calculations';
import {
  findOptionById,
  getArgentinaTodayYmd,
  getSafeExternalUrl,
  normalizeArgentineWhatsApp,
} from '../utils/commercialHelpers';

interface CommercialCompanyModalProps {
  open: boolean;
  config: CommercialDropdownConfig;
  rubros?: string[];
  onClose: () => void;
  onCreateProspect: (payload: {
    company: Company;
    record: CommercialRecord;
    requestedInteresadoId: string;
  }) => void;
}

export const CommercialCompanyModal: React.FC<CommercialCompanyModalProps> = ({
  open,
  config,
  onClose,
  onCreateProspect,
}) => {
  const defaultInteresado =
    config.interesado.find((o) => o.id === 'en_revision' && o.active)?.id ||
    config.interesado.find(
      (o) => o.active && o.automationRole !== 'activate' && o.automationRole !== 'reject'
    )?.id ||
    config.interesado[0]?.id ||
    'en_revision';

  const defaultCall =
    config.estadoLlamada.find((o) => o.id === 'pendiente' && o.active)?.id ||
    config.estadoLlamada.find((o) => o.active)?.id ||
    'pendiente';

  const defaultOrigin =
    config.origenContacto.find((o) => o.id === 'prospeccion_individual' && o.active)?.id ||
    config.origenContacto.find((o) => o.active)?.id ||
    'prospeccion_individual';

  const [nombre, setNombre] = useState('');
  const [localidad, setLocalidad] = useState('San Miguel de Tucumán');
  const [linkPropuesta, setLinkPropuesta] = useState('');
  const [interesadoId, setInteresadoId] = useState(defaultInteresado);
  const [estadoLlamadaId, setEstadoLlamadaId] = useState(defaultCall);
  const [contactoPrincipal, setContactoPrincipal] = useState('');
  const [telefonoPrincipal, setTelefonoPrincipal] = useState('');
  const [segundoContacto, setSegundoContacto] = useState('');
  const [segundoTelefono, setSegundoTelefono] = useState('');
  const [detalles, setDetalles] = useState('');
  const [fechaContactoInicial, setFechaContactoInicial] = useState(getArgentinaTodayYmd());
  const [fechaUltimoContacto, setFechaUltimoContacto] = useState('');
  const [fechaProximoSeguimiento, setFechaProximoSeguimiento] = useState('');
  const [origenContactoId, setOrigenContactoId] = useState(defaultOrigin);
  const [eventoReferencia, setEventoReferencia] = useState('');

  useEffect(() => {
    if (!open) return;
    setNombre('');
    setLocalidad('San Miguel de Tucumán');
    setLinkPropuesta('');
    setInteresadoId(defaultInteresado);
    setEstadoLlamadaId(defaultCall);
    setContactoPrincipal('');
    setTelefonoPrincipal('');
    setSegundoContacto('');
    setSegundoTelefono('');
    setDetalles('');
    setFechaContactoInicial(getArgentinaTodayYmd());
    setFechaUltimoContacto('');
    setFechaProximoSeguimiento('');
    setOrigenContactoId(defaultOrigin);
    setEventoReferencia('');
  }, [open, defaultInteresado, defaultCall, defaultOrigin]);

  if (!open) return null;

  const primaryWa = normalizeArgentineWhatsApp(telefonoPrincipal);
  const secondaryWa = normalizeArgentineWhatsApp(segundoTelefono);
  const safeProposalUrl = getSafeExternalUrl(linkPropuesta);
  const selectedInteresado = findOptionById(config.interesado, interesadoId);
  const selectedCall = findOptionById(config.estadoLlamada, estadoLlamadaId);

  const activeInteresadoOptions = config.interesado.filter(
    (o) => o.active || o.id === interesadoId
  );
  const activeCallOptions = config.estadoLlamada.filter(
    (o) => o.active || o.id === estadoLlamadaId
  );
  const activeOriginOptions = config.origenContacto.filter(
    (o) => o.active || o.id === origenContactoId
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = nombre.trim();
    if (!cleanName) return;

    const loc =
      TUCUMAN_LOCALIDADES.find((l) => l.name === localidad) || TUCUMAN_LOCALIDADES[0];
    const companyId = sanitizeFirestoreId('emp');
    const nowIso = new Date().toISOString();

    const newCompany: Company = {
      id: companyId,
      nombre: cleanName,
      cuit: '',
      estado: 'Prospecto',
      localidad: loc.name,
      direccion: '',
      lat: loc.lat,
      lng: loc.lng,
      empleados: 0,
      contactoPrincipal: contactoPrincipal.trim(),
      telefonoPrincipal: telefonoPrincipal.trim(),
      contactoDifusion: '',
      telefonoDifusion: '',
      mailDifusion: '',
      linkBaseEmpleados: '',
      fechaBaseEmpleados: '',
      linkContrato: '',
      linkPropuesta: linkPropuesta.trim(),
      nivelFidelizacion: 'Fidelización Presencial',
      contactoCobranza: '',
      telefonoCobro: '',
      mailCobro: '',
      diaVencimiento: '10',
      facturacionControlada: false,
      precioIndividual: 0,
      proximaFechaFacturar: '',
      fechaProximoAumento: '',
      frecuenciaActualizacion: 'Manual',
      formulaAumento: 'porcentaje',
      valorAumento: 0,
    };

    const isAutomationInteresado =
      selectedInteresado?.automationRole === 'activate' ||
      selectedInteresado?.automationRole === 'reject';

    const newRecord: CommercialRecord = {
      id: companyId,
      empresaId: companyId,
      interesadoId: isAutomationInteresado ? defaultInteresado : interesadoId,
      estadoLlamadaId,
      segundoContacto: segundoContacto.trim(),
      segundoTelefono: segundoTelefono.trim(),
      detalles: detalles.trim(),
      fechaContactoInicial: fechaContactoInicial || getArgentinaTodayYmd(),
      fechaUltimoContacto: fechaUltimoContacto || '',
      fechaProximoSeguimiento: fechaProximoSeguimiento || '',
      origenContactoId,
      eventoReferencia: eventoReferencia.trim(),
      fechaCambioEstado: '',
      ultimoUsuarioCambioEstado: '',
      hasCommercialTracking: true,
      archivedFromTracking: false,
      reopenedAt: '',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };

    onCreateProspect({
      company: newCompany,
      record: newRecord,
      requestedInteresadoId: interesadoId,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl my-auto">
        <div className="px-6 py-4 border-b border-[#E2E6EC] dark:border-[#262A36] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-[#101014] dark:text-[#F3F4F6]">
              Nueva empresa prospecto
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Se incorporará a la base central de Empresas como Prospecto y al CRM comercial.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-[#1E222E] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Datos principales de empresa */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#101014] dark:text-[#F3F4F6] mb-1">
                Empresa / Institución *
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej.: Sanatorio Regional, Municipalidad, Empresa SA..."
                className="w-full px-3.5 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-sm text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:border-[#E52421]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Localidad
              </label>
              <select
                value={localidad}
                onChange={(e) => setLocalidad(e.target.value)}
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-medium text-[#101014] dark:text-[#F3F4F6]"
              >
                {TUCUMAN_LOCALIDADES.map((loc) => (
                  <option key={loc.name} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </select>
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
                  placeholder="https://drive.google.com/... o enlace al PDF de la propuesta"
                  className="flex-1 px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:border-[#E52421]"
                />
                {safeProposalUrl ? (
                  <a
                    href={safeProposalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="px-3 py-2 rounded-lg bg-neutral-200 dark:bg-[#242836] text-neutral-400 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-not-allowed"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Situación comercial y Estado de llamada (independientes) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E2E6EC] dark:border-[#262A36]">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Interesado
              </label>
              <select
                value={interesadoId}
                onChange={(e) => setInteresadoId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-xs font-bold border border-transparent focus:outline-none cursor-pointer"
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
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Estado de llamada
              </label>
              <select
                value={estadoLlamadaId}
                onChange={(e) => setEstadoLlamadaId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-xs font-bold border border-transparent focus:outline-none cursor-pointer"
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

          {/* Contactos opcionales + WhatsApp independiente */}
          <div className="space-y-3 pt-2 border-t border-[#E2E6EC] dark:border-[#262A36]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Contactos (opcionales al crear)
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                      title={`Abrir WhatsApp (${primaryWa.displayNormalized})`}
                      className="px-2.5 py-2 rounded-lg bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-semibold flex items-center gap-1 shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WA</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      title="Cargá un número argentino válido para habilitar WhatsApp"
                      className="px-2.5 py-2 rounded-lg bg-neutral-200 dark:bg-[#242836] text-neutral-400 text-xs font-semibold flex items-center gap-1 shrink-0 cursor-not-allowed"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WA</span>
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Segundo contacto (opcional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={segundoContacto}
                  onChange={(e) => setSegundoContacto(e.target.value)}
                  placeholder="Nombre y apellido"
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
                    placeholder="Ej.: 381 444-5678"
                    className="flex-1 px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                  />
                  {secondaryWa.valid ? (
                    <a
                      href={secondaryWa.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Abrir WhatsApp secundario (${secondaryWa.displayNormalized})`}
                      className="px-2.5 py-2 rounded-lg bg-[#25D366] hover:bg-[#1FB858] text-white text-xs font-semibold flex items-center gap-1 shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WA 2</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      title="Cargá un segundo número argentino válido"
                      className="px-2.5 py-2 rounded-lg bg-neutral-200 dark:bg-[#242836] text-neutral-400 text-xs font-semibold flex items-center gap-1 shrink-0 cursor-not-allowed"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WA 2</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Origen y Fechas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E2E6EC] dark:border-[#262A36]">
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
                placeholder="Ej.: Ronda de Negocios FET, referido por..."
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>

            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Contacto inicial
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
                  Último contacto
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

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Detalles / Observaciones generales
              </label>
              <textarea
                rows={3}
                maxLength={2000}
                value={detalles}
                onChange={(e) => setDetalles(e.target.value)}
                placeholder="Resumen del estado de la negociación, necesidades o notas privadas..."
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#E2E6EC] dark:border-[#262A36] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-[#1E222E] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Crear empresa prospecto</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
