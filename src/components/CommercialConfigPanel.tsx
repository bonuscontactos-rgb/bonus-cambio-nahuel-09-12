import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CommercialDropdownConfig,
  CommercialDropdownKey,
  CommercialDropdownOption,
  CommercialInteraction,
  CommercialRecord,
} from '../types/commercial';

interface CommercialConfigPanelProps {
  config: CommercialDropdownConfig;
  records: CommercialRecord[];
  interactions: CommercialInteraction[];
  onSaveConfig: (
    nextConfig: CommercialDropdownConfig,
    reassignment?: {
      dropdownKey: CommercialDropdownKey;
      fromOptionId: string;
      toOptionId: string;
    }
  ) => void;
}

const DROPDOWN_TABS: Array<{
  key: CommercialDropdownKey;
  label: string;
  description: string;
}> = [
  {
    key: 'interesado',
    label: 'Interesado',
    description:
      'Opciones de situación comercial. Las opciones vinculadas a automatización conservan su función aunque cambies su nombre o color.',
  },
  {
    key: 'estadoLlamada',
    label: 'Estado de llamada',
    description: 'Estados telefónicos independientes del interés comercial.',
  },
  {
    key: 'origenContacto',
    label: 'Origen del contacto',
    description: 'Canales o fuentes por las que ingresó cada empresa prospecto.',
  },
  {
    key: 'tipoInteraccion',
    label: 'Tipo de interacción',
    description: 'Tipos disponibles al registrar gestiones en el historial comercial.',
  },
];

const COLOR_PRESETS: Array<{ name: string; bg: string; text: string }> = [
  { name: 'Verde', bg: '#DCFCE7', text: '#166534' },
  { name: 'Rojo', bg: '#FEE2E2', text: '#991B1B' },
  { name: 'Amarillo', bg: '#FEF3C7', text: '#92400E' },
  { name: 'Azul', bg: '#DBEAFE', text: '#1E40AF' },
  { name: 'Gris', bg: '#E5E7EB', text: '#374151' },
  { name: 'Violeta', bg: '#EDE9FE', text: '#5B21B6' },
  { name: 'Naranja', bg: '#FFEDD5', text: '#9A3412' },
  { name: 'Turquesa', bg: '#CCFBF1', text: '#115E59' },
];

export const CommercialConfigPanel: React.FC<CommercialConfigPanelProps> = ({
  config,
  records,
  interactions,
  onSaveConfig,
}) => {
  const [activeKey, setActiveKey] = useState<CommercialDropdownKey>('interesado');
  const [newLabel, setNewLabel] = useState('');
  const [newBg, setNewBg] = useState('#DBEAFE');
  const [newText, setNewText] = useState('#1E40AF');
  const [feedback, setFeedback] = useState('');

  // Reassignment modal state when deleting a used option
  const [pendingDelete, setPendingDelete] = useState<{
    option: CommercialDropdownOption;
    usageCount: number;
    replacementId: string;
  } | null>(null);

  const options = useMemo(
    () => [...config[activeKey]].sort((a, b) => a.order - b.order),
    [config, activeKey]
  );

  const activeTabMeta = DROPDOWN_TABS.find((t) => t.key === activeKey)!;

  const getUsageCount = (key: CommercialDropdownKey, optionId: string): number => {
    if (key === 'interesado') {
      return records.filter((r) => r.interesadoId === optionId).length;
    }
    if (key === 'estadoLlamada') {
      return records.filter((r) => r.estadoLlamadaId === optionId).length;
    }
    if (key === 'origenContacto') {
      return records.filter((r) => r.origenContactoId === optionId).length;
    }
    return interactions.filter((i) => i.tipoInteraccionId === optionId).length;
  };

  const notify = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 3000);
  };

  const commitOptions = (
    nextList: CommercialDropdownOption[],
    reassignment?: {
      dropdownKey: CommercialDropdownKey;
      fromOptionId: string;
      toOptionId: string;
    },
    message?: string
  ) => {
    const ordered = nextList.map((opt, idx) => ({ ...opt, order: idx }));
    onSaveConfig(
      {
        ...config,
        [activeKey]: ordered,
        updatedAt: new Date().toISOString(),
      },
      reassignment
    );
    if (message) notify(message);
  };

  const handleAddOption = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newLabel.trim();
    if (!clean) return;
    if (options.length >= 40) {
      notify('Se alcanzó el límite máximo de 40 opciones para este desplegable.');
      return;
    }
    const id = `opt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const nextOption: CommercialDropdownOption = {
      id,
      label: clean.slice(0, 80),
      bgColor: newBg,
      textColor: newText,
      order: options.length,
      active: true,
      ...(activeKey === 'interesado' ? { automationRole: 'none' } : {}),
      ...(activeKey === 'tipoInteraccion' ? { countsAsEffectiveContact: true } : {}),
    };
    commitOptions([...options, nextOption], undefined, `Opción "${clean}" agregada.`);
    setNewLabel('');
  };

  const handleUpdateOption = (
    optionId: string,
    patch: Partial<CommercialDropdownOption>
  ) => {
    const next = options.map((o) => (o.id === optionId ? { ...o, ...patch } : o));
    commitOptions(next);
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= options.length) return;
    const copy = [...options];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    commitOptions(copy, undefined, 'Orden actualizado.');
  };

  const handleRequestDelete = (option: CommercialDropdownOption) => {
    if (options.length <= 1) {
      notify('Cada desplegable debe conservar al menos una opción.');
      return;
    }
    if (option.automationRole === 'activate' || option.automationRole === 'reject') {
      const othersWithSameRole = options.filter(
        (o) => o.id !== option.id && o.automationRole === option.automationRole
      );
      if (othersWithSameRole.length === 0) {
        notify(
          'Esta opción controla una automatización comercial (Activa / Rechazada). Podés renombrarla o cambiarle el color, pero no eliminarla.'
        );
        return;
      }
    }

    const usageCount = getUsageCount(activeKey, option.id);
    const replacementCandidate =
      options.find((o) => o.id !== option.id && o.active)?.id ||
      options.find((o) => o.id !== option.id)?.id ||
      '';

    if (usageCount > 0) {
      setPendingDelete({
        option,
        usageCount,
        replacementId: replacementCandidate,
      });
      return;
    }

    const next = options.filter((o) => o.id !== option.id);
    commitOptions(next, undefined, `Opción "${option.label}" eliminada.`);
  };

  const handleConfirmReassignDelete = () => {
    if (!pendingDelete || !pendingDelete.replacementId) return;
    const next = options.filter((o) => o.id !== pendingDelete.option.id);
    commitOptions(
      next,
      {
        dropdownKey: activeKey,
        fromOptionId: pendingDelete.option.id,
        toOptionId: pendingDelete.replacementId,
      },
      `Opción "${pendingDelete.option.label}" eliminada y ${pendingDelete.usageCount} registro(s) reasignado(s).`
    );
    setPendingDelete(null);
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#F8F6F4] dark:bg-[#14161D] border border-[#E6E2DC] dark:border-[#262A36] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#101014] dark:text-[#F3F4F6] flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#E52421]" />
              <span>Personalización de desplegables — Seguimiento comercial</span>
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Los cambios se aplican solo a Seguimiento comercial, se sincronizan con Firebase y
              mantienen un identificador interno estable para no romper registros ni automatizaciones.
            </p>
          </div>

          {feedback && (
            <div className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}
        </div>

        {/* Selector de desplegable */}
        <div className="flex flex-wrap items-center gap-2">
          {DROPDOWN_TABS.map((tab) => {
            const active = activeKey === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveKey(tab.key)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#101014] dark:bg-white text-white dark:text-[#101014]'
                    : 'bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] text-neutral-600 dark:text-neutral-300 hover:border-[#101014]'
                }`}
              >
                {tab.label} ({config[tab.key].length})
              </button>
            );
          })}
        </div>

        <p className="text-xs text-neutral-600 dark:text-neutral-300">{activeTabMeta.description}</p>
      </div>

      {/* Lista editable de opciones */}
      <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl overflow-hidden">
        <div className="divide-y divide-[#E2E6EC] dark:divide-[#262A36]">
          {options.map((opt, idx) => {
            const usageCount = getUsageCount(activeKey, opt.id);
            const isAutomation =
              opt.automationRole === 'activate' || opt.automationRole === 'reject';

            return (
              <div
                key={opt.id}
                className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                  opt.active ? '' : 'opacity-60 bg-neutral-50/70 dark:bg-[#101218]'
                }`}
              >
                {/* Left: order + preview + label input */}
                <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      aria-label="Subir orden"
                      className="p-1 rounded border border-[#E2E6EC] dark:border-[#2B3040] text-neutral-500 hover:text-[#101014] dark:hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === options.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      aria-label="Bajar orden"
                      className="p-1 rounded border border-[#E2E6EC] dark:border-[#2B3040] text-neutral-500 hover:text-[#101014] dark:hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Live Bubble Preview */}
                  <span
                    className="px-3 py-1 rounded-full text-xs font-bold shrink-0 min-w-[120px] text-center border border-black/5"
                    style={{ backgroundColor: opt.bgColor, color: opt.textColor }}
                  >
                    {opt.label}
                  </span>

                  <input
                    type="text"
                    maxLength={80}
                    value={opt.label}
                    onChange={(e) => handleUpdateOption(opt.id, { label: e.target.value })}
                    aria-label="Nombre visible de la opción"
                    className="flex-1 min-w-[160px] px-3 py-1.5 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-semibold text-[#101014] dark:text-[#F3F4F6]"
                  />

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                    <span className="font-mono bg-neutral-100 dark:bg-[#1E222E] px-1.5 py-0.5 rounded">
                      {usageCount} uso(s)
                    </span>
                    {opt.automationRole === 'activate' && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-semibold flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        Pasa a Activa
                      </span>
                    )}
                    {opt.automationRole === 'reject' && (
                      <span className="px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300 font-semibold flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        Pasa a Rechazada
                      </span>
                    )}
                  </div>
                </div>

                {/* Right: Colors + Active toggle + Delete */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className="flex items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                    <span>Fondo</span>
                    <input
                      type="color"
                      value={opt.bgColor}
                      onChange={(e) =>
                        handleUpdateOption(opt.id, { bgColor: e.target.value.toUpperCase() })
                      }
                      className="w-7 h-7 rounded border border-[#E2E6EC] dark:border-[#2B3040] cursor-pointer bg-transparent"
                    />
                  </label>

                  <label className="flex items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                    <span>Texto</span>
                    <input
                      type="color"
                      value={opt.textColor}
                      onChange={(e) =>
                        handleUpdateOption(opt.id, { textColor: e.target.value.toUpperCase() })
                      }
                      className="w-7 h-7 rounded border border-[#E2E6EC] dark:border-[#2B3040] cursor-pointer bg-transparent"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={isAutomation && opt.active}
                    onClick={() => handleUpdateOption(opt.id, { active: !opt.active })}
                    title={
                      isAutomation
                        ? 'Las opciones con automatización permanecen activas'
                        : opt.active
                          ? 'Desactivar opción'
                          : 'Activar opción'
                    }
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      opt.active
                        ? 'border-[#E2E6EC] dark:border-[#2B3040] text-neutral-600 dark:text-neutral-300'
                        : 'border-amber-300 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {opt.active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    <span>{opt.active ? 'Activa' : 'Inactiva'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isAutomation}
                    onClick={() => handleRequestDelete(opt)}
                    title={
                      isAutomation
                        ? 'No se puede eliminar una opción con automatización comercial'
                        : 'Eliminar opción'
                    }
                    className="p-2 rounded-lg border border-red-200 dark:border-red-900/50 text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add new option form */}
      <form
        onSubmit={handleAddOption}
        className="bg-[#F8F6F4] dark:bg-[#14161D] border border-[#E6E2DC] dark:border-[#262A36] rounded-2xl p-5 space-y-4"
      >
        <div className="text-xs font-bold text-[#101014] dark:text-white">
          Agregar nueva opción a "{activeTabMeta.label}"
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
              Nombre de la opción
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Ej.: Esperando aprobación de directorio..."
              className="w-full px-3 py-2 bg-white dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs text-[#101014] dark:text-[#F3F4F6]"
            />
          </div>

          <label className="flex flex-col gap-1 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
            <span>Fondo</span>
            <input
              type="color"
              value={newBg}
              onChange={(e) => setNewBg(e.target.value.toUpperCase())}
              className="w-10 h-9 rounded border border-[#E2E6EC] dark:border-[#2B3040] cursor-pointer bg-transparent"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
            <span>Texto</span>
            <input
              type="color"
              value={newText}
              onChange={(e) => setNewText(e.target.value.toUpperCase())}
              className="w-10 h-9 rounded border border-[#E2E6EC] dark:border-[#2B3040] cursor-pointer bg-transparent"
            />
          </label>

          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              Vista previa
            </span>
            <span
              className="px-3 py-2 rounded-full text-xs font-bold border border-black/5"
              style={{ backgroundColor: newBg, color: newText }}
            >
              {newLabel.trim() || 'Ejemplo'}
            </span>
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#E52421] hover:bg-[#C91D1A] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Agregar opción</span>
          </button>
        </div>

        {/* Quick presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400 mr-1">
            Combinaciones rápidas:
          </span>
          {COLOR_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                setNewBg(preset.bg);
                setNewText(preset.text);
              }}
              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border border-black/5 cursor-pointer"
              style={{ backgroundColor: preset.bg, color: preset.text }}
            >
              {preset.name}
            </button>
          ))}
        </div>
      </form>

      {/* Safe Deletion with Reassignment Modal */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#14161D] border border-[#E2E6EC] dark:border-[#262A36] rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
                <h3 className="text-sm font-bold text-[#101014] dark:text-white">
                  Opción en uso — Reasignar registros
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="text-neutral-400 hover:text-neutral-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
              La opción <strong>"{pendingDelete.option.label}"</strong> está siendo utilizada por{' '}
              <strong>{pendingDelete.usageCount}</strong> registro(s). Elegí a qué opción querés
              reasignarlos antes de eliminarla para no perder información ni historial:
            </p>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1">
                Reasignar registros existentes a:
              </label>
              <select
                value={pendingDelete.replacementId}
                onChange={(e) =>
                  setPendingDelete((prev) =>
                    prev ? { ...prev, replacementId: e.target.value } : null
                  )
                }
                className="w-full px-3 py-2 bg-[#F5F6F8] dark:bg-[#1A1D26] border border-[#E2E6EC] dark:border-[#2B3040] rounded-lg text-xs font-semibold text-[#101014] dark:text-[#F3F4F6]"
              >
                {options
                  .filter((o) => o.id !== pendingDelete.option.id)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-3.5 py-2 rounded-lg border border-[#E2E6EC] dark:border-[#2B3040] text-xs font-semibold text-neutral-600 dark:text-neutral-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmReassignDelete}
                className="px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold cursor-pointer"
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
