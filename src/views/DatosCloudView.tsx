import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  CloudUpload,
  Download,
  Loader2,
  LogIn,
  LogOut,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { BonusTicketState, TeamMember } from '../types';
import type { UniversalImportCommitPayload } from '../types/importer';
import { CURRENT_PERIOD } from '../data/seedData';
import { exportDashboardConsolidatedExcel } from '../utils/planHelpers';
import { GoogleCalendarConfigSection } from '../components/GoogleCalendarConfigSection';
import { UniversalImporterPanel } from '../components/UniversalImporterPanel';
import type { GoogleCalendarConfig } from '../types/calendar';
import { DEFAULT_ADMIN_EMAILS, isAdminEmail } from '../lib/firebase';
import {
  applyRestoredSystemSettings,
  downloadFullJsonBackup,
  parseAndValidateBackupJson,
} from '../utils/backupHelpers';

interface DatosCloudViewProps {
  state: BonusTicketState;
  activeMember: TeamMember;
  authToken: string;
  calendarConfig: GoogleCalendarConfig;
  onUpdateCalendarConfig: (next: GoogleCalendarConfig) => void;
  firebaseUser: User | null;
  cloudSyncActive: boolean;
  cloudBusy: boolean;
  cloudError: string;
  allowedEmails: string[];
  canManageTeamEmails: boolean;
  sharedWorkspaceId: string;
  databaseId: string;
  onUpdateAllowedEmails: (emails: string[]) => Promise<void>;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onPushLocalToCloud: () => Promise<void>;
  onCommitUniversalImport: (
    payload: UniversalImportCommitPayload
  ) => Promise<{ syncedToCloud: boolean; cloudError?: string }>;
  onRestoreState: (nextState: BonusTicketState) => void;
  onResetSeedData: () => void;
  onClearAllData: () => void;
}

export const DatosCloudView: React.FC<DatosCloudViewProps> = ({
  state,
  activeMember,
  authToken,
  calendarConfig,
  onUpdateCalendarConfig,
  firebaseUser,
  cloudSyncActive,
  cloudBusy,
  cloudError,
  allowedEmails,
  canManageTeamEmails,
  sharedWorkspaceId,
  databaseId,
  onUpdateAllowedEmails,
  onSignInGoogle,
  onSignOutGoogle,
  onPushLocalToCloud,
  onCommitUniversalImport,
  onRestoreState,
  onClearAllData,
}) => {
  const brandName =
    state.config?.brandName && state.config.brandName !== 'Syncro'
      ? state.config.brandName
      : 'Bonus Ticket';

  const [confirmClear, setConfirmClear] = useState(false);
  const [backupMessage, setBackupMessage] = useState('');
  const [cloudMessage, setCloudMessage] = useState('');
  const [newTeamEmail, setNewTeamEmail] = useState('');
  const [teamEmailFeedback, setTeamEmailFeedback] = useState('');

  const handlePushClick = async () => {
    setCloudMessage('');
    try {
      await onPushLocalToCloud();
      setCloudMessage(
        `Datos locales sincronizados en la nube compartida (${state.companies.length} empresas y ${state.payments.length} registros de cobranza).`
      );
    } catch {
      // Error surfaced via cloudError
    }
  };

  const handleAddTeamEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeamEmailFeedback('');
    const clean = newTeamEmail.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setTeamEmailFeedback('Ingresá un correo de Google válido (ej. nombre@gmail.com).');
      return;
    }
    if (allowedEmails.includes(clean)) {
      setTeamEmailFeedback('Ese correo ya está autorizado en el equipo.');
      return;
    }
    try {
      await onUpdateAllowedEmails([...allowedEmails, clean]);
      setNewTeamEmail('');
      setTeamEmailFeedback(`Correo ${clean} autorizado. Ya puede conectarse y ver/editar los datos compartidos.`);
    } catch {
      // Error surfaced via cloudError
    }
  };

  const handleRemoveTeamEmail = async (emailToRemove: string) => {
    if (isAdminEmail(emailToRemove)) return;
    setTeamEmailFeedback('');
    try {
      await onUpdateAllowedEmails(allowedEmails.filter((e) => e !== emailToRemove));
      setTeamEmailFeedback(`Acceso revocado para ${emailToRemove}.`);
    } catch {
      // Error surfaced via cloudError
    }
  };

  const handleExportJsonBackup = async () => {
    const result = await downloadFullJsonBackup(state, activeMember, brandName, {
      activePeriod: CURRENT_PERIOD,
      cloudSyncActive,
    });
    setBackupMessage(
      `Backup maestro descargado (${result.filename}) con ${result.counts.totalRecords} registros.`
    );
  };

  const handleImportJsonBackup = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    const parsed = await parseAndValidateBackupJson(text, state);
    if (!parsed.ok) {
      setBackupMessage(parsed.error);
      return;
    }
    applyRestoredSystemSettings(parsed.systemSettings);
    onRestoreState(parsed.state);
    setBackupMessage(
      `Respaldo restaurado: ${parsed.counts.companies} empresas y ${parsed.counts.totalRecords} registros totales cargados${cloudSyncActive ? ' y sincronizados en la nube compartida.' : '.'}`
    );
  };

  const effectiveAllowedList = Array.from(
    new Set([...DEFAULT_ADMIN_EMAILS, ...(allowedEmails || [])])
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1">
            Migración sin re-tipear + Base de Datos Compartida en la Nube
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#101014] dark:text-[#F3F4F6] tracking-tight">
            Datos y Cloud
          </h1>
        </div>
        <button
          type="button"
          onClick={() => exportDashboardConsolidatedExcel(state, CURRENT_PERIOD, brandName)}
          className="px-3.5 py-2 bg-[#F8F6F4] dark:bg-[#16161D] border border-[#E6E2DC] dark:border-[#24242E] hover:border-[#101014] text-[#101014] dark:text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap self-start md:self-auto cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Exportar Consolidado Excel</span>
        </button>
      </div>

      {/* PANEL 0: Nube Compartida del Equipo (Firebase Firestore) */}
      <section className="bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                firebaseUser && cloudSyncActive
                  ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                  : 'bg-neutral-200/80 dark:bg-[#1F2230] text-neutral-600 dark:text-neutral-300'
              }`}
            >
              {firebaseUser && cloudSyncActive ? (
                <Cloud className="w-5 h-5" />
              ) : (
                <CloudOff className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-[#101014] dark:text-white">
                Nube Compartida del Equipo (Firebase Firestore)
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {firebaseUser && cloudSyncActive
                  ? `Conectado como ${firebaseUser.displayName || firebaseUser.email || 'Cuenta Google'} (${firebaseUser.email || ''}). Todos los cambios se guardan en tiempo real en el espacio único del equipo (${sharedWorkspaceId}).`
                  : 'Conectá tu cuenta Google autorizada para acceder y guardar empresas, cobranzas, tareas y marketing en la base compartida de Bonus Ticket.'}
              </p>
            </div>
          </div>

          <span
            className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap self-start sm:self-center ${
              firebaseUser && cloudSyncActive
                ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                : 'bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
            }`}
          >
            {firebaseUser && cloudSyncActive ? 'Nube compartida activa' : 'Solo local'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!firebaseUser ? (
            <button
              type="button"
              disabled={cloudBusy}
              onClick={() => {
                setCloudMessage('');
                void onSignInGoogle();
              }}
              className="px-4 py-2.5 bg-[#E52421] hover:bg-[#C91D1A] disabled:opacity-60 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-2 cursor-pointer"
            >
              {cloudBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              <span>{cloudBusy ? 'Conectando...' : 'Conectar Nube del Equipo (Google)'}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={cloudBusy || !cloudSyncActive}
                onClick={() => void handlePushClick()}
                className="px-4 py-2.5 bg-[#101014] dark:bg-white hover:opacity-90 disabled:opacity-60 text-white dark:text-[#101014] text-xs font-bold rounded-lg transition-opacity flex items-center gap-2 cursor-pointer"
              >
                {cloudBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CloudUpload className="w-4 h-4" />
                )}
                <span>{cloudBusy ? 'Sincronizando...' : 'Subir datos locales a la nube'}</span>
              </button>

              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => {
                  setCloudMessage('');
                  void onSignOutGoogle();
                }}
                className="px-4 py-2.5 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] hover:border-[#101014] dark:hover:border-neutral-400 disabled:opacity-60 text-[#101014] dark:text-[#F3F4F6] text-xs font-semibold rounded-lg transition-colors flex items-center gap-2 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Desconectar cuenta</span>
              </button>
            </>
          )}
        </div>

        {cloudError && (
          <div className="text-xs font-semibold text-[#DC2626] dark:text-red-400 flex items-start gap-1.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl p-3">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{cloudError}</span>
          </div>
        )}

        {cloudMessage && !cloudError && (
          <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{cloudMessage}</span>
          </div>
        )}

        {/* Equipo Autorizado para la Nube Compartida */}
        <div className="bg-white dark:bg-[#181922] border border-[#E6E2DC] dark:border-[#242634] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#E52421]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#101014] dark:text-white">
                Equipo Autorizado (Nube Compartida)
              </h3>
            </div>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Base activa: <code className="font-mono text-[11px]">{databaseId}</code>
            </span>
          </div>

          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Agregá acá los correos de Google de cada integrante (Ramiro, Miguel, Nahuel, Marketing). Una vez autorizados, todos ven y editan las mismas empresas, cobranzas, tareas y campañas en tiempo real.
          </p>

          <div className="flex flex-wrap gap-2">
            {effectiveAllowedList.map((email) => {
              const admin = isAdminEmail(email);
              return (
                <div
                  key={email}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F8F6F4] dark:bg-[#222431] border border-[#E6E2DC] dark:border-[#2E3142] text-xs text-[#101014] dark:text-neutral-200"
                >
                  {admin && <ShieldCheck className="w-3.5 h-3.5 text-[#E52421] shrink-0" />}
                  <span className="font-medium">{email}</span>
                  {admin ? (
                    <span className="text-[10px] font-bold uppercase text-[#E52421]">Admin</span>
                  ) : (
                    firebaseUser &&
                    cloudSyncActive &&
                    canManageTeamEmails && (
                      <button
                        type="button"
                        disabled={cloudBusy}
                        onClick={() => void handleRemoveTeamEmail(email)}
                        title={`Quitar acceso a ${email}`}
                        className="p-0.5 text-neutral-400 hover:text-[#E52421] transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>

          {firebaseUser && cloudSyncActive && canManageTeamEmails ? (
            <form onSubmit={(e) => void handleAddTeamEmail(e)} className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="email"
                value={newTeamEmail}
                onChange={(e) => setNewTeamEmail(e.target.value)}
                placeholder="correo.companero@gmail.com"
                className="flex-1 px-3 py-2 bg-[#F8F6F4] dark:bg-[#12131A] border border-[#E6E2DC] dark:border-[#2E3142] rounded-lg text-xs text-[#101014] dark:text-white focus:outline-none focus:border-[#E52421]"
              />
              <button
                type="submit"
                disabled={cloudBusy || !newTeamEmail.trim()}
                className="px-4 py-2 bg-[#101014] dark:bg-[#E52421] hover:opacity-90 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-opacity flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Autorizar correo</span>
              </button>
            </form>
          ) : (
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {firebaseUser
                ? 'Solo los administradores (claudio91soto@gmail.com o bonusticket2025@gmail.com) pueden agregar o quitar correos autorizados.'
                : 'Iniciá sesión con una cuenta administradora de Google para agregar los correos del equipo.'}
            </p>
          )}

          {teamEmailFeedback && (
            <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{teamEmailFeedback}</span>
            </div>
          )}
        </div>
      </section>

      {/* PANEL 1: Universal Excel / CSV Importer */}
      <UniversalImporterPanel
        state={state}
        activeMember={activeMember}
        brandName={brandName}
        cloudSyncActive={cloudSyncActive}
        onCommitImport={onCommitUniversalImport}
      />

      {/* PANEL 2B: Google Calendar Connection & Institutional Setup (Disponible para todas las áreas) */}
      <GoogleCalendarConfigSection
        authToken={authToken}
        activeMember={activeMember}
        calendarConfig={calendarConfig}
        onUpdateCalendarConfig={onUpdateCalendarConfig}
        cloudSyncActive={cloudSyncActive}
      />

      {/* PANEL 3: Respaldo JSON y Limpieza de Base */}
      <section className="bg-[#F8F6F4] dark:bg-[#14141A] border border-[#E6E2DC] dark:border-[#24242E] rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-[#101014] dark:text-white">
            Respaldo JSON y Limpieza de Datos
          </h2>
          <p className="text-xs text-neutral-500">
            Exportá una copia completa en JSON, restaurá desde archivo o limpiá la base de datos de{' '}
            {brandName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleExportJsonBackup()}
            className="px-4 py-2 bg-[#101014] dark:bg-white text-white dark:text-[#101014] text-xs font-bold rounded-lg flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Descargar Respaldo JSON</span>
          </button>

          <label className="px-4 py-2 bg-white dark:bg-[#1B1B23] border border-[#E6E2DC] dark:border-[#2A2A35] text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Restaurar desde JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleImportJsonBackup(e.target.files?.[0] ?? null)}
            />
          </label>

          {confirmClear ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearAllData();
                  setConfirmClear(false);
                  setBackupMessage(
                    cloudSyncActive
                      ? 'Base local y nube limpiadas por completo (se conservó tu configuración).'
                      : 'Base local limpiada por completo (se conservó tu configuración).'
                  );
                }}
                className="px-4 py-2 bg-[#DC2626] text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                Confirmar limpieza total
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-3 py-2 text-xs text-neutral-500 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="px-4 py-2 bg-white dark:bg-[#1B1B23] border border-red-200 dark:border-red-900/55 text-[#DC2626] dark:text-red-400 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpiar datos</span>
            </button>
          )}
        </div>

        {backupMessage && (
          <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            <span>{backupMessage}</span>
          </div>
        )}
      </section>
    </div>
  );
};
