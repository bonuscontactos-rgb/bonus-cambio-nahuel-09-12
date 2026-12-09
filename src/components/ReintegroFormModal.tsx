import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ExternalLink, Plus, Upload, X } from 'lucide-react';
import type { Company } from '../types';
import {
  REINTEGRO_PROGRAM_META,
  type ReintegroFileRef,
  type ReintegroProgram,
  type ReintegroRequest,
  type ReintegrosConfig,
} from '../types/reintegros';
import { sanitizeFirestoreId } from '../utils/calculations';
import { getArgentinaNowDateTimeLocal, getSafeExternalUrl } from '../utils/commercialHelpers';
import {
  calculatePromoDuplicaAssist,
  findOptionIdBySemantic,
  findPossibleDuplicateRequests,
  formatArsAmount,
  getProgramDropdownKeys,
  validateAttachmentFile,
} from '../utils/reintegrosHelpers';

interface ReintegroFormModalProps {
  open: boolean;
  defaultProgram: ReintegroProgram;
  companies: Company[];
  existingRequests: ReintegroRequest[];
  config: ReintegrosConfig;
  onClose: () => void;
  onCreate: (request: ReintegroRequest) => void;
}

export const ReintegroFormModal: React.FC<ReintegroFormModalProps> = ({
  open,
  defaultProgram,
  companies,
  existingRequests,
  config,
  onClose,
  onCreate,
}) => {
  const [program, setProgram] = useState<ReintegroProgram>(defaultProgram);
  const [fechaHoraSolicitud, setFechaHoraSolicitud] = useState(getArgentinaNowDateTimeLocal());
  const [nombreApellido, setNombreApellido] = useState('');
  const [dni, setDni] = useState('');
  const [alias, setAlias] = useState('');
  const [tipoUsuarioId, setTipoUsuarioId] = useState('empresa');
  const [empresaId, setEmpresaId] = useState('');
  const [empresaNombre, setEmpresaNombre] = useState('');
  const [comercio, setComercio] = useState('');
  const [domicilioComercio, setDomicilioComercio] = useState('');
  const [montoCompra, setMontoCompra] = useState('');
  const [montoSolicitado, setMontoSolicitado] = useState('');
  const [telefono, setTelefono] = useState('');
  const [ticketUrl, setTicketUrl] = useState('');
  const [ticketUpload, setTicketUpload] = useState<ReintegroFileRef | null>(null);
  const [uploadError, setUploadError] = useState('');

  // Program-specific fields
  const [motivoReclamo, setMotivoReclamo] = useState('');
  const [porcentajeDescuento, setPorcentajeDescuento] = useState('');
  const [montoFinalCompra, setMontoFinalCompra] = useState('');
  const [tipoComodinId, setTipoComodinId] = useState(
    config.dropdowns.tiposComodin.find((o) => o.active)?.id || 'comodin_libre'
  );
  const [observacionMiguel, setObservacionMiguel] = useState('');
  const [markAsUnread, setMarkAsUnread] = useState(true);

  useEffect(() => {
    if (!open) return;
    setProgram(defaultProgram);
    setFechaHoraSolicitud(getArgentinaNowDateTimeLocal());
    setNombreApellido('');
    setDni('');
    setAlias('');
    setTipoUsuarioId(config.dropdowns.tiposUsuario.find((o) => o.active)?.id || 'empresa');
    setEmpresaId('');
    setEmpresaNombre('');
    setComercio('');
    setDomicilioComercio('');
    setMontoCompra('');
    setMontoSolicitado('');
    setTelefono('');
    setTicketUrl('');
    setTicketUpload(null);
    setUploadError('');
    setMotivoReclamo('');
    setPorcentajeDescuento('');
    setMontoFinalCompra('');
    setTipoComodinId(
      config.dropdowns.tiposComodin.find((o) => o.active)?.id || 'comodin_libre'
    );
    setObservacionMiguel('');
    setMarkAsUnread(true);
  }, [open, defaultProgram, config]);

  const parsedCompra = montoCompra.trim() ? Number(montoCompra) : null;
  const parsedSolicitado = montoSolicitado.trim() ? Number(montoSolicitado) : null;
  const parsedPct = porcentajeDescuento.trim() ? Number(porcentajeDescuento) : null;
  const parsedFinal = montoFinalCompra.trim() ? Number(montoFinalCompra) : null;

  const promoAssist = useMemo(() => {
    if (program !== 'promo_duplica') return null;
    return calculatePromoDuplicaAssist(
      Number.isFinite(parsedCompra) ? parsedCompra : null,
      Number.isFinite(parsedPct) ? parsedPct : null,
      Number.isFinite(parsedSolicitado) ? parsedSolicitado : null,
      config.topePromoDuplica
    );
  }, [program, parsedCompra, parsedPct, parsedSolicitado, config.topePromoDuplica]);

  const duplicateMatches = useMemo(() => {
    if (!dni.trim() && !ticketUrl.trim()) return [];
    return findPossibleDuplicateRequests(
      {
        program,
        dni,
        fechaHoraSolicitud,
        comercio,
        montoSolicitado: Number.isFinite(parsedSolicitado) ? parsedSolicitado : null,
        ticketUrl,
      },
      existingRequests
    );
  }, [program, dni, fechaHoraSolicitud, comercio, parsedSolicitado, ticketUrl, existingRequests]);

  if (!open) return null;

  const sortedCompanies = [...companies].sort((a, b) => a.nombre.localeCompare(b.nombre));
  const safeTicketUrl = getSafeExternalUrl(ticketUrl);

  const handleSelectCentralCompany = (selectedId: string) => {
    setEmpresaId(selectedId);
    const found = companies.find((c) => c.id === selectedId);
    if (found) {
      setEmpresaNombre(found.nombre);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateAttachmentFile(file);
    if (!check.valid) {
      setUploadError(check.error || 'Archivo inválido.');
      return;
    }
    setUploadError('');
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setTicketUpload({
        name: file.name,
        url: safeTicketUrl || '',
        dataUrl,
        mimeType: file.type,
        source: 'upload',
        uploadedAt: new Date().toISOString(),
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombreApellido.trim()) return;

    const nowIso = new Date().toISOString();
    const id = sanitizeFirestoreId(
      program === 'magoya' ? 'mag' : program === 'promo_duplica' ? 'pdp' : 'com'
    );
    const keys = getProgramDropdownKeys(program);

    let ticketFile: ReintegroFileRef | null = null;
    if (ticketUpload) {
      ticketFile = { ...ticketUpload, url: safeTicketUrl || ticketUpload.url || '' };
    } else if (safeTicketUrl) {
      ticketFile = {
        name: safeTicketUrl.includes('drive.google.com') ? 'Ticket en Google Drive' : 'Enlace de ticket',
        url: safeTicketUrl,
        source: safeTicketUrl.includes('drive.google.com') ? 'drive' : 'link',
        uploadedAt: nowIso,
      };
    }

    const request: ReintegroRequest = {
      id,
      program,
      source: 'manual',
      isUnread: markAsUnread,
      fechaHoraSolicitud: fechaHoraSolicitud || getArgentinaNowDateTimeLocal(),
      nombreApellido: nombreApellido.trim(),
      dni: dni.trim(),
      alias: alias.trim(),
      tipoUsuarioId,
      empresaId: empresaId || '',
      empresaNombre: empresaNombre.trim(),
      comercio: comercio.trim(),
      domicilioComercio: domicilioComercio.trim(),
      montoCompra: parsedCompra !== null && Number.isFinite(parsedCompra) ? parsedCompra : null,
      montoSolicitado:
        parsedSolicitado !== null && Number.isFinite(parsedSolicitado) ? parsedSolicitado : null,
      telefono: telefono.trim(),
      ticketFile,
      motivoReclamo: program === 'magoya' ? motivoReclamo.trim() : '',
      porcentajeDescuento:
        program === 'promo_duplica' && parsedPct !== null && Number.isFinite(parsedPct)
          ? parsedPct
          : null,
      montoFinalCompra:
        program === 'promo_duplica' && parsedFinal !== null && Number.isFinite(parsedFinal)
          ? parsedFinal
          : null,
      tipoComodinId: program === 'comodin' ? tipoComodinId : '',
      correspondeId:
        program === 'comodin'
          ? findOptionIdBySemantic(config.dropdowns.comodinCorresponde, 'pending', 'pendiente')
          : 'pendiente',
      motivoNoCorresponde: '',
      esPremiumVerificado: false,
      condicionHabilitacionNota: '',
      // Ticket digital can start empty ("sin seleccionar") until verified
      estadoTicketId: '',
      observacionMiguel: observacionMiguel.trim(),
      datosParaRamiroCustom: '',
      estadoRevisionId: findOptionIdBySemantic(config.dropdowns[keys.revision], 'pending', 'pendiente'),
      transferenciaId: findOptionIdBySemantic(
        config.dropdowns[keys.transferencia],
        'pending',
        'pendiente'
      ),
      observacionRamiro: '',
      controlComprobanteId: findOptionIdBySemantic(
        config.dropdowns[keys.comprobante],
        'pending',
        'pendiente'
      ),
      comprobanteFile: null,
      excepcionComprobanteMotivo: '',
      estadoOperacionId: findOptionIdBySemantic(
        config.dropdowns[keys.operacion],
        'pending',
        'pendiente'
      ),
      montoValidado: null,
      montoReintegrado: null,
      fechaTransferencia: '',
      fechaCierre: '',
      auditLog: [
        {
          id: sanitizeFirestoreId('aud'),
          timestamp: getArgentinaNowDateTimeLocal(),
          usuario: 'Miguel',
          action: 'Creación manual',
          detail: `Solicitud de ${REINTEGRO_PROGRAM_META[program].label} creada manualmente en NEXUS.`,
        },
      ],
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };

    onCreate(request);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl my-auto">
        <div className="px-6 py-4 border-b border-[#E2E6EC] dark:border-[#262A36] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-[#101014] dark:text-[#F3F4F6]">
              Nueva solicitud — {REINTEGRO_PROGRAM_META[program].label}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Carga operativa manual dentro de Reintegros y beneficios (exclusivo Miguel).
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
          {/* Selector de programa + Fecha */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#101014] dark:text-[#F3F4F6] mb-1">
                Tipo de beneficio *
              </label>
              <select
                value={program}
                onChange={(e) => setProgram(e.target.value as ReintegroProgram)}
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-semibold text-[#101014] dark:text-[#F3F4F6]"
              >
                <option value="magoya">Magoya</option>
                <option value="promo_duplica">Promo Duplica</option>
                <option value="comodin">Comodines</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Fecha y hora de solicitud
              </label>
              <input
                type="datetime-local"
                value={fechaHoraSolicitud}
                onChange={(e) => setFechaHoraSolicitud(e.target.value)}
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-mono text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>
          </div>

          {duplicateMatches.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Posible solicitud duplicada detectada ({duplicateMatches.length})</span>
              </div>
              {duplicateMatches.slice(0, 3).map((m) => (
                <p key={m.existingId} className="text-[11px]">
                  • {m.existingName || 'Sin nombre'} — {m.existingCommerce || 'Sin comercio'} (
                  {m.reasons.join(' · ')})
                </p>
              ))}
              <p className="text-[11px] opacity-85">
                Podés continuar y guardarla si corresponde a un caso distinto del mismo usuario.
              </p>
            </div>
          )}

          {/* Datos del usuario */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E2E6EC] dark:border-[#262A36]">
            <div>
              <label className="block text-xs font-bold text-[#101014] dark:text-[#F3F4F6] mb-1">
                Apellido y nombre *
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={nombreApellido}
                onChange={(e) => setNombreApellido(e.target.value)}
                placeholder="Nombre completo del usuario"
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6] focus:outline-none focus:border-[#E52421]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                DNI en Bonus Ticket
              </label>
              <input
                type="text"
                maxLength={30}
                value={dni}
                onChange={(e) => setDni(e.target.value)}
                placeholder="Ej.: 34.567.890"
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Alias para transferencia
              </label>
              <input
                type="text"
                maxLength={120}
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                placeholder="Ej.: nombre.apellido.mp"
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Teléfono de contacto
              </label>
              <input
                type="text"
                maxLength={50}
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="Ej.: 381 555-1234"
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Tipo de usuario
              </label>
              <select
                value={tipoUsuarioId}
                onChange={(e) => setTipoUsuarioId(e.target.value)}
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
              >
                {config.dropdowns.tiposUsuario
                  .filter((o) => o.active)
                  .map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Vincular empresa existente (opcional)
              </label>
              <select
                value={empresaId}
                onChange={(e) => handleSelectCentralCompany(e.target.value)}
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
              >
                <option value="">Sin vincular / Usuario individual</option>
                {sortedCompanies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Empresa o institución (texto libre si no figura en cartera)
              </label>
              <input
                type="text"
                maxLength={160}
                value={empresaNombre}
                onChange={(e) => {
                  setEmpresaNombre(e.target.value);
                  if (empresaId) setEmpresaId('');
                }}
                placeholder="No modifica automáticamente la cartera comercial de Empresas"
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>
          </div>

          {/* Datos del comercio y compra */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E2E6EC] dark:border-[#262A36]">
            {program === 'comodin' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#101014] dark:text-[#F3F4F6] mb-1">
                  Tipo de comodín utilizado
                </label>
                <select
                  value={tipoComodinId}
                  onChange={(e) => setTipoComodinId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-semibold text-[#101014] dark:text-[#F3F4F6]"
                >
                  {config.dropdowns.tiposComodin
                    .filter((o) => o.active)
                    .map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                {program === 'comodin' ? 'Comercio / prestador' : 'Comercio donde utilizó Bonus Ticket'}
              </label>
              <input
                type="text"
                maxLength={160}
                value={comercio}
                onChange={(e) => setComercio(e.target.value)}
                placeholder="Nombre del comercio"
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Domicilio o sucursal
              </label>
              <input
                type="text"
                maxLength={220}
                value={domicilioComercio}
                onChange={(e) => setDomicilioComercio(e.target.value)}
                placeholder="Dirección o sucursal"
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                {program === 'promo_duplica' ? 'Monto de compra sin descuento ($)' : 'Monto de la compra ($)'}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={montoCompra}
                onChange={(e) => setMontoCompra(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-mono text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>

            {program === 'promo_duplica' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Porcentaje de descuento realizado (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    value={porcentajeDescuento}
                    onChange={(e) => setPorcentajeDescuento(e.target.value)}
                    placeholder="Ej.: 20"
                    className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-mono text-[#101014] dark:text-[#F3F4F6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                    Monto final abonado con descuento ($)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={montoFinalCompra}
                    onChange={(e) => setMontoFinalCompra(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-mono text-[#101014] dark:text-[#F3F4F6]"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Monto solicitado a reintegrar ($)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={montoSolicitado}
                onChange={(e) => setMontoSolicitado(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-mono text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>

            {promoAssist?.canCalculate && (
              <div
                className={`sm:col-span-2 p-3 rounded-xl border text-xs ${
                  promoAssist.hasMismatchWarning
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800/60 text-amber-900 dark:text-amber-200'
                    : 'bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800/50 text-sky-900 dark:text-sky-200'
                }`}
              >
                <div className="font-semibold">
                  Cálculo orientativo Promo Duplica:{' '}
                  <span className="font-mono">{formatArsAmount(promoAssist.suggestedReintegro)}</span>
                  {promoAssist.cappedByTope
                    ? ` (tope vigente ${formatArsAmount(config.topePromoDuplica)})`
                    : ''}
                </div>
                {promoAssist.hasMismatchWarning && (
                  <p className="text-[11px] mt-1">
                    Advertencia: el monto solicitado difiere en{' '}
                    {formatArsAmount(Math.abs(promoAssist.differenceVsRequested || 0))} respecto del
                    cálculo orientativo. El monto informado por el usuario se conserva sin cambios.
                  </p>
                )}
              </div>
            )}

            {program === 'magoya' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                  Motivo del reclamo
                </label>
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={motivoReclamo}
                  onChange={(e) => setMotivoReclamo(e.target.value)}
                  placeholder="Qué ocurrió en el comercio..."
                  className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
                />
              </div>
            )}
          </div>

          {/* Ticket de compra */}
          <div className="space-y-2.5 pt-2 border-t border-[#E2E6EC] dark:border-[#262A36]">
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
              Ticket de compra (enlace de Google Drive o archivo)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                maxLength={1000}
                value={ticketUrl}
                onChange={(e) => setTicketUrl(e.target.value)}
                placeholder="https://drive.google.com/file/d/..."
                className="flex-1 min-w-[200px] px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
              />
              {safeTicketUrl && (
                <a
                  href={safeTicketUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-lg bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-semibold flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir</span>
                </a>
              )}
              <label className="px-3 py-2 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] bg-[#F5F6F8] dark:bg-[#1A1D26] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6] flex items-center gap-1.5 cursor-pointer hover:border-[#E52421]">
                <Upload className="w-3.5 h-3.5" />
                <span>Subir archivo</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
            {ticketUpload && (
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center justify-between bg-emerald-50 dark:bg-emerald-950/30 px-3 py-1.5 rounded-lg">
                <span className="truncate">Archivo listo: {ticketUpload.name}</span>
                <button
                  type="button"
                  onClick={() => setTicketUpload(null)}
                  className="text-red-600 font-semibold ml-2 cursor-pointer"
                >
                  Quitar
                </button>
              </div>
            )}
            {uploadError && <p className="text-[11px] text-red-600">{uploadError}</p>}
          </div>

          <div className="space-y-2 pt-2 border-t border-[#E2E6EC] dark:border-[#262A36]">
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
              Observación inicial de Miguel
            </label>
            <textarea
              rows={2}
              maxLength={1500}
              value={observacionMiguel}
              onChange={(e) => setObservacionMiguel(e.target.value)}
              placeholder="Notas operativas internas o para Ramiro..."
              className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
            />
            <label className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={markAsUnread}
                onChange={(e) => setMarkAsUnread(e.target.checked)}
                className="rounded border-neutral-300"
              />
              <span>Marcar como solicitud nueva sin leer (sumar al contador de novedades)</span>
            </label>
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
              <span>Crear solicitud</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
