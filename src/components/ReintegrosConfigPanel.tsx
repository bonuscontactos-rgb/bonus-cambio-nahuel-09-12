import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CloudOff,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_REINTEGRO_TEMPLATES,
  type ReintegroDropdownKey,
  type ReintegroDropdownOption,
  type ReintegroRequest,
  type ReintegrosConfig,
  type ReintegroTemplateKey,
} from '../types/reintegros';
import { normalizeArgentineWhatsApp } from '../utils/commercialHelpers';

interface ReintegrosConfigPanelProps {
  config: ReintegrosConfig;
  requests: ReintegroRequest[];
  onSaveConfig: (
    nextConfig: ReintegrosConfig,
    reassignment?: {
      dropdownKey: ReintegroDropdownKey;
      fromOptionId: string;
      toOptionId: string;
    }
  ) => void;
}

const DROPDOWN_GROUPS: Array<{ key: ReintegroDropdownKey; label: string; group: string }> = [
  { key: 'estadoTicket', label: 'Estado del ticket digital', group: 'General' },
  { key: 'tiposUsuario', label: 'Tipos de usuario', group: 'General' },
  { key: 'tiposComodin', label: 'Tipos de comodines', group: 'Comodines' },
  { key: 'comodinCorresponde', label: 'Comodines: ¿Corresponde?', group: 'Comodines' },
  { key: 'magoyaRevision', label: 'Magoya: Estado de revisión', group: 'Magoya' },
  { key: 'magoyaTransferencia', label: 'Magoya: Transferencia', group: 'Magoya' },
  { key: 'magoyaComprobante', label: 'Magoya: Control comprobante', group: 'Magoya' },
  { key: 'magoyaOperacion', label: 'Magoya: Estado operación', group: 'Magoya' },
  { key: 'promoRevision', label: 'Promo Duplica: Estado revisión', group: 'Promo Duplica' },
  { key: 'promoTransferencia', label: 'Promo Duplica: Transferencia', group: 'Promo Duplica' },
  { key: 'promoComprobante', label: 'Promo Duplica: Comprobante', group: 'Promo Duplica' },
  { key: 'promoOperacion', label: 'Promo Duplica: Estado operación', group: 'Promo Duplica' },
  { key: 'comodinRevision', label: 'Comodines: Estado revisión', group: 'Comodines' },
  { key: 'comodinTransferencia', label: 'Comodines: Transferencia', group: 'Comodines' },
  { key: 'comodinComprobante', label: 'Comodines: Comprobante', group: 'Comodines' },
  { key: 'comodinOperacion', label: 'Comodines: Estado operación', group: 'Comodines' },
];

const TEMPLATE_ITEMS: Array<{ key: ReintegroTemplateKey; label: string; vars: string[] }> = [
  {
    key: 'magoyaRamiro',
    label: 'Magoya a Ramiro',
    vars: ['{fechaSolicitud}', '{nombre}', '{dni}', '{alias}', '{tipoUsuario}', '{empresa}', '{estadoTicket}', '{comercio}', '{domicilio}', '{montoCompra}', '{montoSolicitado}', '{motivoReclamo}', '{observacionMiguel}', '{linkTicket}'],
  },
  {
    key: 'promoRamiro',
    label: 'Promo Duplica a Ramiro',
    vars: ['{fechaSolicitud}', '{nombre}', '{dni}', '{alias}', '{tipoUsuario}', '{empresa}', '{comercio}', '{domicilio}', '{montoCompra}', '{porcentajeDescuento}', '{montoFinalCompra}', '{montoValidado}', '{estadoTicket}', '{observacionMiguel}', '{linkTicket}'],
  },
  {
    key: 'comodinRamiro',
    label: 'Comodines a Ramiro',
    vars: ['{fechaSolicitud}', '{nombre}', '{dni}', '{alias}', '{tipoUsuario}', '{empresa}', '{tipoComodin}', '{comercio}', '{domicilio}', '{montoCompra}', '{montoValidado}', '{observacionMiguel}', '{linkTicket}'],
  },
  {
    key: 'magoyaUsuario',
    label: 'Magoya al usuario',
    vars: ['{nombre}', '{comercio}', '{montoReintegrado}'],
  },
  {
    key: 'promoUsuario',
    label: 'Promo Duplica al usuario',
    vars: ['{nombre}', '{comercio}', '{montoReintegrado}'],
  },
  {
    key: 'comodinUsuario',
    label: 'Comodines al usuario',
    vars: ['{nombre}', '{tipoComodin}', '{montoReintegrado}', '{comercio}'],
  },
];

const COLOR_PRESETS = [
  { bg: '#DCFCE7', text: '#166534' },
  { bg: '#FEF3C7', text: '#92400E' },
  { bg: '#FEE2E2', text: '#991B1B' },
  { bg: '#DBEAFE', text: '#1E40AF' },
  { bg: '#EDE9FE', text: '#5B21B6' },
  { bg: '#E5E7EB', text: '#374151' },
];

export const ReintegrosConfigPanel: React.FC<ReintegrosConfigPanelProps> = ({
  config,
  requests,
  onSaveConfig,
}) => {
  const [section, setSection] = useState<'general' | 'desplegables' | 'plantillas' | 'sync'>(
    'general'
  );
  const [ramiroPhone, setRamiroPhone] = useState(config.ramiroPhone);
  const [topePromo, setTopePromo] = useState(String(config.topePromoDuplica));
  const [topeComodin, setTopeComodin] = useState(String(config.topeComodin));
  const [templates, setTemplates] = useState(config.templates);
  const [activeTemplate, setActiveTemplate] = useState<ReintegroTemplateKey>('magoyaRamiro');
  const [activeDropdown, setActiveDropdown] = useState<ReintegroDropdownKey>('estadoTicket');
  const [newLabel, setNewLabel] = useState('');
  const [newBg, setNewBg] = useState('#DBEAFE');
  const [newText, setNewText] = useState('#1E40AF');
  const [endpointInput, setEndpointInput] = useState(config.syncSettings.appsScriptEndpoint);
  const [savedBanner, setSavedBanner] = useState('');

  // Reassignment modal before deleting an option in use
  const [deleteTarget, setDeleteTarget] = useState<{
    option: ReintegroDropdownOption;
    usageCount: number;
    reassignTo: string;
  } | null>(null);

  const ramiroWaCheck = normalizeArgentineWhatsApp(ramiroPhone);

  const countOptionUsage = (key: ReintegroDropdownKey, optionId: string): number => {
    return requests.filter((r) => {
      if (key === 'estadoTicket') return r.estadoTicketId === optionId;
      if (key === 'tiposUsuario') return r.tipoUsuarioId === optionId;
      if (key === 'tiposComodin') return r.tipoComodinId === optionId;
      if (key === 'comodinCorresponde') return r.program === 'comodin' && r.correspondeId === optionId;
      if (key === 'magoyaRevision') return r.program === 'magoya' && r.estadoRevisionId === optionId;
      if (key === 'promoRevision') return r.program === 'promo_duplica' && r.estadoRevisionId === optionId;
      if (key === 'comodinRevision') return r.program === 'comodin' && r.estadoRevisionId === optionId;
      if (key === 'magoyaTransferencia') return r.program === 'magoya' && r.transferenciaId === optionId;
      if (key === 'promoTransferencia') return r.program === 'promo_duplica' && r.transferenciaId === optionId;
      if (key === 'comodinTransferencia') return r.program === 'comodin' && r.transferenciaId === optionId;
      if (key === 'magoyaComprobante') return r.program === 'magoya' && r.controlComprobanteId === optionId;
      if (key === 'promoComprobante') return r.program === 'promo_duplica' && r.controlComprobanteId === optionId;
      if (key === 'comodinComprobante') return r.program === 'comodin' && r.controlComprobanteId === optionId;
      if (key === 'magoyaOperacion') return r.program === 'magoya' && r.estadoOperacionId === optionId;
      if (key === 'promoOperacion') return r.program === 'promo_duplica' && r.estadoOperacionId === optionId;
      if (key === 'comodinOperacion') return r.program === 'comodin' && r.estadoOperacionId === optionId;
      return false;
    }).length;
  };

  const notifySaved = (msg: string) => {
    setSavedBanner(msg);
    window.setTimeout(() => setSavedBanner(''), 2800);
  };

  const handleSaveGeneral = () => {
    const p = Number(topePromo);
    const c = Number(topeComodin);
    onSaveConfig({
      ...config,
      ramiroPhone: ramiroPhone.trim(),
      topePromoDuplica: Number.isFinite(p) && p >= 0 ? p : config.topePromoDuplica,
      topeComodin: Number.isFinite(c) && c >= 0 ? c : config.topeComodin,
    });
    notifySaved('Parámetros generales guardados (los importes históricos cerrados no se modifican).');
  };

  const handleSaveTemplates = () => {
    onSaveConfig({
      ...config,
      templates,
    });
    notifySaved('Plantillas de WhatsApp guardadas correctamente.');
  };

  const handleSaveSync = () => {
    const clean = endpointInput.trim();
    const isHttps = /^https:\/\/.+/.test(clean);
    onSaveConfig({
      ...config,
      syncSettings: {
        ...config.syncSettings,
        appsScriptEndpoint: isHttps ? clean : '',
        configured: false, // Stays explicitly unconfigured until live Apps Script bridge is deployed
        lastSyncError:
          clean && !isHttps
            ? 'La URL del futuro endpoint debe comenzar con https://'
            : '',
      },
    });
    notifySaved('Parámetros de preparación guardados (la integración externa aún no está conectada).');
  };

  const currentOptions = useMemo(
    () => [...config.dropdowns[activeDropdown]].sort((a, b) => a.order - b.order),
    [config.dropdowns, activeDropdown]
  );

  const updateDropdownList = (
    nextList: ReintegroDropdownOption[],
    reassignment?: { fromOptionId: string; toOptionId: string }
  ) => {
    const reordered = nextList.map((o, idx) => ({ ...o, order: idx }));
    onSaveConfig(
      {
        ...config,
        dropdowns: {
          ...config.dropdowns,
          [activeDropdown]: reordered,
        },
      },
      reassignment ? { dropdownKey: activeDropdown, ...reassignment } : undefined
    );
  };

  const handleAddOption = () => {
    const clean = newLabel.trim();
    if (!clean) return;
    const baseSlug = clean
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 32);
    const id = `${baseSlug || 'opt'}_${Date.now().toString(36).slice(-4)}`;
    updateDropdownList([
      ...currentOptions,
      {
        id,
        label: clean,
        bgColor: newBg,
        textColor: newText,
        order: currentOptions.length,
        active: true,
        semantic: 'none',
      },
    ]);
    setNewLabel('');
    notifySaved('Nueva opción agregada.');
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= currentOptions.length) return;
    const copy = [...currentOptions];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    updateDropdownList(copy);
  };

  const handleRequestDeleteOption = (opt: ReintegroDropdownOption) => {
    if (currentOptions.length <= 1) return;
    if (opt.semantic && opt.semantic !== 'none') return; // Protected operational role
    const usage = countOptionUsage(activeDropdown, opt.id);
    if (usage === 0) {
      updateDropdownList(currentOptions.filter((o) => o.id !== opt.id));
      notifySaved('Opción eliminada.');
      return;
    }
    const fallback = currentOptions.find((o) => o.id !== opt.id)?.id || '';
    setDeleteTarget({ option: opt, usageCount: usage, reassignTo: fallback });
  };

  const activeTemplateSpec = TEMPLATE_ITEMS.find((t) => t.key === activeTemplate)!;

  return (
    <div className="space-y-5">
      {savedBanner && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'general', label: 'Teléfono de Ramiro y Topes', icon: Sliders },
          { id: 'desplegables', label: 'Desplegables, Colores y Comodines', icon: Sliders },
          { id: 'plantillas', label: 'Plantillas de mensajes WhatsApp', icon: MessageSquare },
          { id: 'sync', label: 'Sincronización Apps Script', icon: CloudOff },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id as typeof section)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                active
                  ? 'bg-[#101014] dark:bg-white text-white dark:text-[#101014]'
                  : 'bg-[#F5F6F8] dark:bg-[#14161D] text-neutral-600 dark:text-neutral-300 border border-[#E2E6EC] dark:border-[#262A36]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Section 1: Ramiro Phone & Caps */}
      {section === 'general' && (
        <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl p-6 space-y-5 max-w-2xl">
          <div>
            <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
              Teléfono de Ramiro (destinatario de transferencias)
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Se configura exclusivamente desde esta pantalla (no está escrito en el código fuente).
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={ramiroPhone}
                onChange={(e) => setRamiroPhone(e.target.value)}
                placeholder="Ej.: 381 555-1234 o +54 9 381..."
                className="flex-1 min-w-[240px] px-3.5 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-mono text-[#101014] dark:text-[#F3F4F6]"
              />
              {ramiroPhone.trim() && (
                <span
                  className={`text-xs font-semibold ${
                    ramiroWaCheck.valid ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {ramiroWaCheck.valid
                    ? `Válido: ${ramiroWaCheck.displayNormalized}`
                    : 'Formato argentino incompleto'}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#E2E6EC] dark:border-[#262A36]">
            <div>
              <label className="block text-xs font-bold text-[#101014] dark:text-[#F3F4F6] mb-1">
                Tope orientativo Promo Duplica ($)
              </label>
              <input
                type="number"
                min="0"
                step="100"
                value={topePromo}
                onChange={(e) => setTopePromo(e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-mono font-bold text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#101014] dark:text-[#F3F4F6] mb-1">
                Tope de referencia Comodines ($)
              </label>
              <input
                type="number"
                min="0"
                step="100"
                value={topeComodin}
                onChange={(e) => setTopeComodin(e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-mono font-bold text-[#101014] dark:text-[#F3F4F6]"
              />
            </div>
          </div>

          <p className="text-[11px] text-neutral-500">
            Los cambios en los topes se aplican solo a revisiones futuras y nunca alteran los
            importes históricos de operaciones ya cerradas.
          </p>

          <button
            type="button"
            onClick={handleSaveGeneral}
            className="px-4 py-2 rounded-xl bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Guardar parámetros</span>
          </button>
        </div>
      )}

      {/* Section 2: Dropdowns & Colors */}
      {section === 'desplegables' && (
        <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                Administración de desplegables y chips
              </h3>
              <p className="text-xs text-neutral-500">
                Cambiar el nombre o color de una opción conserva su identificador interno y sus
                automatizaciones.
              </p>
            </div>
            <select
              value={activeDropdown}
              onChange={(e) => setActiveDropdown(e.target.value as ReintegroDropdownKey)}
              className="px-3.5 py-2 rounded-xl bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-bold text-[#101014] dark:text-[#F3F4F6]"
            >
              {DROPDOWN_GROUPS.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            {currentOptions.map((opt, idx) => {
              const usage = countOptionUsage(activeDropdown, opt.id);
              const isProtected = Boolean(opt.semantic && opt.semantic !== 'none');
              return (
                <div
                  key={opt.id}
                  className="flex flex-wrap items-center gap-2.5 p-2.5 rounded-xl bg-[#F9FAFB] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040]"
                >
                  <div className="flex flex-col gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      className="p-0.5 text-neutral-400 hover:text-[#101014] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === currentOptions.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      className="p-0.5 text-neutral-400 hover:text-[#101014] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <input
                    type="text"
                    value={opt.label}
                    onChange={(e) => {
                      const next = currentOptions.map((o) =>
                        o.id === opt.id ? { ...o, label: e.target.value } : o
                      );
                      updateDropdownList(next);
                    }}
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6]"
                  />

                  <span
                    className="px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap"
                    style={{ backgroundColor: opt.bgColor, color: opt.textColor }}
                  >
                    {opt.label || 'Vista previa'}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      title="Color de fondo"
                      value={opt.bgColor}
                      onChange={(e) => {
                        const next = currentOptions.map((o) =>
                          o.id === opt.id ? { ...o, bgColor: e.target.value } : o
                        );
                        updateDropdownList(next);
                      }}
                      className="w-7 h-7 rounded cursor-pointer border-0"
                    />
                    <input
                      type="color"
                      title="Color de texto"
                      value={opt.textColor}
                      onChange={(e) => {
                        const next = currentOptions.map((o) =>
                          o.id === opt.id ? { ...o, textColor: e.target.value } : o
                        );
                        updateDropdownList(next);
                      }}
                      className="w-7 h-7 rounded cursor-pointer border-0"
                    />
                  </div>

                  <label className="flex items-center gap-1 text-[11px] text-neutral-500 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={opt.active}
                      disabled={isProtected}
                      onChange={(e) => {
                        const next = currentOptions.map((o) =>
                          o.id === opt.id ? { ...o, active: e.target.checked } : o
                        );
                        updateDropdownList(next);
                      }}
                    />
                    <span>Activa</span>
                  </label>

                  <span className="text-[11px] text-neutral-400 font-mono">({usage} usos)</span>

                  {isProtected ? (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-neutral-200 dark:bg-[#242836] text-neutral-500 font-semibold">
                      Rol base
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={currentOptions.length <= 1}
                      onClick={() => handleRequestDeleteOption(opt)}
                      className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg disabled:opacity-30 cursor-pointer"
                      title="Eliminar opción"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add new option */}
          <div className="pt-3 border-t border-[#E2E6EC] dark:border-[#262A36] flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Nueva opción..."
              className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-xs text-[#101014] dark:text-[#F3F4F6]"
            />
            <div className="flex items-center gap-1">
              {COLOR_PRESETS.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setNewBg(p.bg);
                    setNewText(p.text);
                  }}
                  className="w-6 h-6 rounded-full border border-black/15 cursor-pointer"
                  style={{ backgroundColor: p.bg }}
                  title="Usar paleta"
                />
              ))}
            </div>
            <button
              type="button"
              onClick={handleAddOption}
              className="px-3.5 py-2 rounded-lg bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar opción</span>
            </button>
          </div>
        </div>
      )}

      {/* Section 3: WhatsApp Templates */}
      {section === 'plantillas' && (
        <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#101014] dark:text-[#F3F4F6]">
                Plantillas de mensajes de WhatsApp
              </h3>
              <p className="text-xs text-neutral-500">
                Las líneas cuyas variables opcionales estén vacías se omiten automáticamente al
                generar el mensaje.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setTemplates((prev) => ({
                  ...prev,
                  [activeTemplate]: DEFAULT_REINTEGRO_TEMPLATES[activeTemplate],
                }))
              }
              className="px-3 py-1.5 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-neutral-600 dark:text-neutral-300 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar inicial</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {TEMPLATE_ITEMS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTemplate(t.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  activeTemplate === t.key
                    ? 'bg-[#E52421] text-white'
                    : 'bg-[#F5F6F8] dark:bg-[#1A1D26] text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-neutral-500 font-semibold mr-1">Variables disponibles:</span>
            {activeTemplateSpec.vars.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() =>
                  setTemplates((prev) => ({
                    ...prev,
                    [activeTemplate]: `${prev[activeTemplate]}${prev[activeTemplate].endsWith(' ') || prev[activeTemplate].endsWith('\n') ? '' : ' '}${v}`,
                  }))
                }
                className="px-2 py-0.5 rounded bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] font-mono text-[#101014] dark:text-[#F3F4F6] hover:border-[#E52421] cursor-pointer"
              >
                {v}
              </button>
            ))}
          </div>

          <textarea
            rows={12}
            value={templates[activeTemplate]}
            onChange={(e) =>
              setTemplates((prev) => ({ ...prev, [activeTemplate]: e.target.value }))
            }
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-mono text-[#101014] dark:text-[#F3F4F6]"
          />

          <button
            type="button"
            onClick={handleSaveTemplates}
            className="px-4 py-2 rounded-xl bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Guardar plantillas</span>
          </button>
        </div>
      )}

      {/* Section 4: Apps Script Readiness */}
      {section === 'sync' && (
        <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl p-6 space-y-4 max-w-2xl">
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">
                Integración con Google Forms / Apps Script pendiente de configuración externa
              </div>
              <p>
                NEXUS ya está preparado para recibir solicitudes externas con identificador estable
                de origen, evitar duplicados en reintentos, vincular tickets de Google Drive y
                preservar las ediciones operativas de Miguel. En esta etapa no se realizan conexiones
                ni se simulan sincronizaciones exitosas.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#101014] dark:text-[#F3F4F6] mb-1">
              URL futura del puente autenticado de Google Apps Script (opcional)
            </label>
            <input
              type="text"
              value={endpointInput}
              onChange={(e) => setEndpointInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/... (se activará en etapa de integración)"
              className="w-full px-3.5 py-2 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-mono text-[#101014] dark:text-[#F3F4F6]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#F9FAFB] dark:bg-[#101218] p-3.5 rounded-xl border border-[#E2E6EC] dark:border-[#262A36]">
            <div>
              <div className="text-neutral-500">Última sincronización exitosa</div>
              <div className="font-bold font-mono mt-0.5">
                {config.syncSettings.lastSuccessfulSyncAt || 'Sin sincronizaciones todavía'}
              </div>
            </div>
            <div>
              <div className="text-neutral-500">Estado de integración</div>
              <div className="font-bold text-amber-700 dark:text-amber-300 mt-0.5">
                No configurada (modo local / Firebase)
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSaveSync}
            className="px-4 py-2 rounded-xl bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Guardar parámetros</span>
          </button>
        </div>
      )}

      {/* Reassignment Modal when deleting a used option */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-[#101014] dark:text-[#F3F4F6]">
              Reasignar registros antes de eliminar
            </h3>
            <p className="text-xs text-neutral-600 dark:text-neutral-300">
              La opción <strong>{deleteTarget.option.label}</strong> está siendo utilizada en{' '}
              <strong>{deleteTarget.usageCount}</strong> solicitud(es). Elegí a qué opción querés
              reasignarlas antes de eliminarla:
            </p>
            <select
              value={deleteTarget.reassignTo}
              onChange={(e) =>
                setDeleteTarget({ ...deleteTarget, reassignTo: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-[#101014] dark:text-[#F3F4F6]"
            >
              {currentOptions
                .filter((o) => o.id !== deleteTarget.option.id)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
            </select>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  updateDropdownList(
                    currentOptions.filter((o) => o.id !== deleteTarget.option.id),
                    {
                      fromOptionId: deleteTarget.option.id,
                      toOptionId: deleteTarget.reassignTo,
                    }
                  );
                  setDeleteTarget(null);
                  notifySaved('Registros reasignados y opción eliminada.');
                }}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                Reasignar y eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
