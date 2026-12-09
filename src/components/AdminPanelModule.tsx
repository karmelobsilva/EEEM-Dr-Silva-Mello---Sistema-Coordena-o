import React, { useState } from 'react';
import {
  Building2,
  CalendarPlus,
  Check,
  Edit3,
  History,
  Plus,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import {
  AlertResetLog,
  DEFAULT_USER_PERMISSIONS,
  SpaceResource,
  SystemConfig,
  SystemUser,
  UserPermissions,
} from '../types/school';
import { DEFAULT_SPACES } from '../lib/google-drive';
import { formatDateBr, formatDateTimeBr, generateUuid } from '../lib/normalizers';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { DeleteYearModal } from './ui/DeleteYearModal';

interface AdminPanelModuleProps {
  config: SystemConfig;
  currentAdminEmail: string;
  anoLetivo: string;
  auditLogs: AlertResetLog[];
  onSaveConfig: (nextConfig: SystemConfig) => Promise<void>;
  onCreateYear: (year: string) => Promise<void>;
  onDeleteYear: (year: string) => Promise<void>;
}

const PERMISSION_LABELS: Array<{ key: keyof UserPermissions; label: string }> = [
  { key: 'visualizarOcorrencias', label: 'Visualizar Ocorrências' },
  { key: 'registrarOcorrencias', label: 'Registrar Ocorrências' },
  { key: 'visualizarCarometro', label: 'Visualizar Carômetro' },
  { key: 'resetarAlertas', label: 'Resolver / Resetar Alertas' },
  { key: 'exportarRelatorios', label: 'Exportar Relatórios' },
  { key: 'gerenciarCalendario', label: 'Gerenciar Calendário' },
  { key: 'pode_reservar_espacos', label: 'Reservar Espaços' },
  { key: 'visualizarAcompanhamentoSetorial', label: 'Ver Acompanhamento Setorial' },
  { key: 'gerenciarAcompanhamentoSetorial', label: 'Gerenciar APOIE / AEE / Pedagógico' },
  { key: 'gerenciarConvocacoes', label: 'Gerenciar Convocações e Agenda' },
  { key: 'registrarAtrasos', label: 'Registrar Atrasos' },
];

export const AdminPanelModule: React.FC<AdminPanelModuleProps> = ({
  config,
  currentAdminEmail,
  anoLetivo,
  auditLogs,
  onSaveConfig,
  onCreateYear,
  onDeleteYear,
}) => {
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminDisplayName, setNewAdminDisplayName] = useState('');
  const [editingAdminEmail, setEditingAdminEmail] = useState<string | null>(null);
  const [editingAdminName, setEditingAdminName] = useState('');

  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserDisplayName, setNewUserDisplayName] = useState('');
  const [newUserPerms, setNewUserPerms] = useState<UserPermissions>({
    ...DEFAULT_USER_PERMISSIONS,
  });
  const [editingUserEmail, setEditingUserEmail] = useState<string | null>(null);
  const [editingUserName, setEditingUserName] = useState('');

  const [newSpaceName, setNewSpaceName] = useState('');
  const [newSpaceCapacity, setNewSpaceCapacity] = useState('');
  const [newSpaceDesc, setNewSpaceDesc] = useState('');

  const [thresholdInput, setThresholdInput] = useState<number>(
    config.alertThreshold
  );
  const [newYearInput, setNewYearInput] = useState<string>(
    String(Number(config.years[config.years.length - 1] || 2026) + 1)
  );

  const [pendingConfigSave, setPendingConfigSave] = useState<{
    next: SystemConfig;
    summary: string;
  } | null>(null);
  const [pendingNewYear, setPendingNewYear] = useState<string | null>(null);
  const [yearToDelete, setYearToDelete] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const configuredSpaces: SpaceResource[] =
    config.espacosAlternativos && config.espacosAlternativos.length > 0
      ? config.espacosAlternativos
      : DEFAULT_SPACES;

  const handleAddAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    const email = newAdminEmail.trim().toLowerCase();
    const displayName = newAdminDisplayName.trim();
    if (!email || !displayName || config.admins.includes(email)) return;

    const nextConfig: SystemConfig = {
      ...config,
      admins: [...config.admins, email],
      adminProfiles: {
        ...(config.adminProfiles || {}),
        [email]: displayName,
      },
      users: config.users.filter((u) => u.email.toLowerCase() !== email),
    };
    setPendingConfigSave({
      next: nextConfig,
      summary: `Conceder perfil Administrador para ${displayName} (${email})`,
    });
  };

  const handleSaveAdminDisplayName = (email: string) => {
    const cleaned = editingAdminName.trim();
    if (!cleaned) return;
    const normalizedEmail = email.toLowerCase();
    setPendingConfigSave({
      next: {
        ...config,
        adminProfiles: {
          ...(config.adminProfiles || {}),
          [normalizedEmail]: cleaned,
        },
      },
      summary: `Atualizar nome de exibição do administrador (${normalizedEmail}) para "${cleaned}"`,
    });
    setEditingAdminEmail(null);
  };

  const handleRemoveAdmin = (email: string) => {
    if (config.admins.length <= 1) return;
    if (email.toLowerCase() === currentAdminEmail.toLowerCase()) return;

    const nextProfiles = { ...(config.adminProfiles || {}) };
    delete nextProfiles[email.toLowerCase()];

    setPendingConfigSave({
      next: {
        ...config,
        admins: config.admins.filter((a) => a !== email),
        adminProfiles: nextProfiles,
      },
      summary: `Remover privilégio de Administrador de ${email}`,
    });
  };

  const handleAddStandardUser = (e: React.FormEvent) => {
    e.preventDefault();
    const email = newUserEmail.trim().toLowerCase();
    const displayName = newUserDisplayName.trim();
    if (!email || !displayName) return;

    const userObj: SystemUser = {
      email,
      nome_exibicao: displayName,
      name: displayName,
      permissions: { ...newUserPerms },
      addedAt: new Date().toISOString(),
      addedBy: currentAdminEmail,
    };

    const nextUsers = [
      ...config.users.filter((u) => u.email.toLowerCase() !== email),
      userObj,
    ];

    setPendingConfigSave({
      next: { ...config, users: nextUsers },
      summary: `Salvar usuário ${displayName} (${email}) e suas permissões`,
    });
  };

  const handleSaveUserDisplayName = (userEmail: string) => {
    const cleaned = editingUserName.trim();
    if (!cleaned) return;
    const nextUsers = config.users.map((u) =>
      u.email === userEmail
        ? { ...u, nome_exibicao: cleaned, name: cleaned }
        : u
    );
    setPendingConfigSave({
      next: { ...config, users: nextUsers },
      summary: `Atualizar nome de exibição de ${userEmail} para "${cleaned}"`,
    });
    setEditingUserEmail(null);
  };

  const handleToggleExistingUserPerm = (
    userEmail: string,
    key: keyof UserPermissions
  ) => {
    const nextUsers = config.users.map((u) => {
      if (u.email !== userEmail) return u;
      return {
        ...u,
        permissions: {
          ...u.permissions,
          [key]: !u.permissions[key],
        },
      };
    });

    setPendingConfigSave({
      next: { ...config, users: nextUsers },
      summary: `Alterar permissão "${key}" do usuário ${userEmail}`,
    });
  };

  const handleRemoveStandardUser = (userEmail: string) => {
    setPendingConfigSave({
      next: {
        ...config,
        users: config.users.filter((u) => u.email !== userEmail),
      },
      summary: `Remover acesso padrão do usuário ${userEmail}`,
    });
  };

  const handleAddSpace = (e: React.FormEvent) => {
    e.preventDefault();
    const nome = newSpaceName.trim();
    if (!nome) return;
    const nextSpaces: SpaceResource[] = [
      ...configuredSpaces,
      {
        id: `esp-${generateUuid().slice(0, 8)}`,
        nome,
        capacidade: newSpaceCapacity.trim() || undefined,
        descricao: newSpaceDesc.trim() || undefined,
        ativo: true,
      },
    ];
    setPendingConfigSave({
      next: { ...config, espacosAlternativos: nextSpaces },
      summary: `Cadastrar espaço alternativo "${nome}"`,
    });
  };

  const handleToggleSpaceActive = (spaceId: string) => {
    const target = configuredSpaces.find((s) => s.id === spaceId);
    if (!target) return;
    const nextSpaces = configuredSpaces.map((s) =>
      s.id === spaceId ? { ...s, ativo: !s.ativo } : s
    );
    setPendingConfigSave({
      next: { ...config, espacosAlternativos: nextSpaces },
      summary: `${target.ativo ? 'Desativar' : 'Reativar'} espaço "${target.nome}"`,
    });
  };

  const handleRemoveSpace = (spaceId: string) => {
    const target = configuredSpaces.find((s) => s.id === spaceId);
    if (!target) return;
    const nextSpaces = configuredSpaces.filter((s) => s.id !== spaceId);
    setPendingConfigSave({
      next: { ...config, espacosAlternativos: nextSpaces },
      summary: `Remover espaço alternativo "${target.nome}"`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Gestão de Administradores & Usuários */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 lg:col-span-5">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#1C2F57]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#1C2F57]">
                Administradores do Sistema ({config.admins.length})
              </h2>
              <p className="text-xs text-[#475569]">
                O Nome de Exibição definido abaixo assina registros e reservas (sem exibir e-mail).
              </p>
            </div>
          </div>

          <form onSubmit={handleAddAdmin} className="mt-4 space-y-2.5">
            <input
              type="text"
              required
              value={newAdminDisplayName}
              onChange={(e) => setNewAdminDisplayName(e.target.value)}
              placeholder="Nome de Exibição (ex.: Coord. Maria Clara)"
              className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
            />
            <div className="flex gap-2">
              <input
                type="email"
                required
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="e-mail@educador.edu.es.gov.br"
                className="flex-1 rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-[#1C2F57] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#142240] whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Adicionar</span>
              </button>
            </div>
          </form>

          <ul className="mt-4 divide-y divide-[#E2E8F0] border-t border-[#E2E8F0]">
            {config.admins.map((admin) => {
              const normalized = admin.toLowerCase();
              const isSelf = normalized === currentAdminEmail.toLowerCase();
              const currentProfileName =
                config.adminProfiles?.[normalized] || '';
              const isEditing = editingAdminEmail === normalized;

              return (
                <li
                  key={admin}
                  className="flex items-start justify-between gap-2 py-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingAdminName}
                          onChange={(e) => setEditingAdminName(e.target.value)}
                          placeholder="Nome de Exibição"
                          className="w-full rounded-md border border-[#1C2F57] px-2 py-1 text-xs text-[#0F172A]"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveAdminDisplayName(normalized)}
                          className="rounded-md bg-[#1C2F57] p-1.5 text-white hover:bg-[#142240]"
                          title="Salvar nome de exibição"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingAdminEmail(null)}
                          className="rounded-md border border-[#E2E8F0] p-1.5 text-[#475569] hover:bg-slate-50"
                          title="Cancelar"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="truncate font-semibold text-[#0F172A]">
                          {currentProfileName || 'Nome de exibição não definido'}
                        </p>
                        <p className="truncate text-[11px] text-[#475569]">
                          {admin}
                          {isSelf && (
                            <span className="ml-1.5 font-semibold text-[#F08A1D]">
                              · Sessão atual
                            </span>
                          )}
                        </p>
                      </>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAdminEmail(normalized);
                          setEditingAdminName(currentProfileName);
                        }}
                        className="rounded-md p-1.5 text-[#1C2F57] hover:bg-slate-100"
                        title="Editar Nome de Exibição"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {!isSelf && config.admins.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveAdmin(admin)}
                          className="rounded-md p-1.5 text-[#DC2626] hover:bg-red-50"
                          title="Remover administrador"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* Gestão de Usuários Padrão e Permissões Granulares */}
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 lg:col-span-7">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-[#F08A1D]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#1C2F57]">
                Usuários Padrão &amp; Permissões Granulares ({config.users.length})
              </h2>
              <p className="text-xs text-[#475569]">
                Defina o Nome de Exibição obrigatório e as permissões individuais de cada servidor.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleAddStandardUser}
            className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={newUserDisplayName}
                onChange={(e) => setNewUserDisplayName(e.target.value)}
                placeholder="Nome de Exibição* (ex.: Prof. João Silva)"
                className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
              />
              <input
                type="email"
                required
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                placeholder="E-mail institucional do servidor*"
                className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {PERMISSION_LABELS.map((p) => (
                <label
                  key={p.key}
                  className="flex items-center gap-2 text-xs text-[#0F172A] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={newUserPerms[p.key]}
                    onChange={(e) =>
                      setNewUserPerms((prev) => ({
                        ...prev,
                        [p.key]: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 accent-[#1C2F57]"
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-4 py-2 text-xs font-semibold text-white hover:bg-[#142240]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Cadastrar / Atualizar Usuário</span>
              </button>
            </div>
          </form>

          {config.users.length === 0 ? (
            <p className="mt-4 text-center text-xs text-[#475569] py-4">
              Nenhum usuário padrão cadastrado além dos administradores.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {config.users.map((u) => {
                const displayName = u.nome_exibicao || u.name || '';
                const isEditing = editingUserEmail === u.email;

                return (
                  <div
                    key={u.email}
                    className="rounded-lg border border-[#E2E8F0] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {isEditing ? (
                        <div className="flex flex-1 items-center gap-2">
                          <input
                            type="text"
                            value={editingUserName}
                            onChange={(e) => setEditingUserName(e.target.value)}
                            placeholder="Nome de Exibição"
                            className="flex-1 rounded-md border border-[#1C2F57] px-2.5 py-1 text-xs text-[#0F172A]"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveUserDisplayName(u.email)}
                            className="rounded-md bg-[#1C2F57] p-1.5 text-white hover:bg-[#142240]"
                            title="Salvar nome"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingUserEmail(null)}
                            className="rounded-md border border-[#E2E8F0] p-1.5 text-[#475569] hover:bg-slate-50"
                            title="Cancelar"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-[#0F172A]">
                              {displayName || 'Sem nome definido'}
                            </p>
                            <p className="truncate text-[11px] text-[#475569]">
                              {u.email}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUserEmail(u.email);
                                setEditingUserName(displayName);
                              }}
                              className="rounded-md p-1.5 text-[#1C2F57] hover:bg-slate-100"
                              title="Editar Nome de Exibição"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveStandardUser(u.email)}
                              className="rounded-md p-1.5 text-[#DC2626] hover:bg-red-50"
                              title="Remover usuário"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {PERMISSION_LABELS.map((p) => (
                        <label
                          key={p.key}
                          className="flex items-center gap-1.5 text-[11px] text-[#475569] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(u.permissions[p.key])}
                            onChange={() =>
                              handleToggleExistingUserPerm(u.email, p.key)
                            }
                            className="h-3.5 w-3.5 accent-[#1C2F57]"
                          />
                          <span>{p.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Espaços Alternativos Cadastrados */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex items-center gap-2.5">
          <Building2 className="h-5 w-5 text-[#1C2F57]" />
          <div>
            <h2 className="font-display text-base font-bold text-[#1C2F57]">
              Espaços Alternativos Cadastrados ({configuredSpaces.length})
            </h2>
            <p className="text-xs text-[#475569]">
              Ambientes escolares disponíveis para agendamento no módulo Reserva de Espaços Alternativos.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleAddSpace}
          className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:grid-cols-12"
        >
          <input
            type="text"
            required
            value={newSpaceName}
            onChange={(e) => setNewSpaceName(e.target.value)}
            placeholder="Nome do espaço* (ex.: Sala Maker)"
            className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] sm:col-span-4"
          />
          <input
            type="text"
            value={newSpaceCapacity}
            onChange={(e) => setNewSpaceCapacity(e.target.value)}
            placeholder="Capacidade (ex.: 35 lugares)"
            className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] sm:col-span-3"
          />
          <input
            type="text"
            value={newSpaceDesc}
            onChange={(e) => setNewSpaceDesc(e.target.value)}
            placeholder="Descrição breve / recursos"
            className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] sm:col-span-3"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#1C2F57] px-3 py-2 text-xs font-semibold text-white hover:bg-[#142240] sm:col-span-2 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Adicionar</span>
          </button>
        </form>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {configuredSpaces.map((sp) => (
            <div
              key={sp.id}
              className={`flex items-start justify-between gap-2 rounded-lg border p-3.5 ${
                sp.ativo
                  ? 'border-[#E2E8F0] bg-white'
                  : 'border-slate-200 bg-slate-50 opacity-70'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#0F172A]">{sp.nome}</p>
                {sp.capacidade && (
                  <p className="text-[11px] font-medium text-[#F08A1D]">
                    {sp.capacidade}
                  </p>
                )}
                {sp.descricao && (
                  <p className="mt-1 text-[11px] text-[#475569]">
                    {sp.descricao}
                  </p>
                )}
              </div>
              <div className="flex flex-col items-end gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleSpaceActive(sp.id)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    sp.ativo
                      ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                  }`}
                >
                  {sp.ativo ? 'Ativo' : 'Inativo'}
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveSpace(sp.id)}
                  className="rounded-md p-1 text-[#DC2626] hover:bg-red-50"
                  title="Remover espaço"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Gestão de Anos Letivos & Parâmetros de Alerta */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 lg:col-span-7">
          <div className="flex items-center gap-2.5">
            <CalendarPlus className="h-5 w-5 text-[#1C2F57]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#1C2F57]">
                Gestão de Anos Letivos (Google Drive)
              </h2>
              <p className="text-xs text-[#475569]">
                Crie novos anos letivos mantendo os anteriores intactos ou execute
                exclusão segura em 3 etapas.
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2">
            <input
              type="text"
              value={newYearInput}
              onChange={(e) => setNewYearInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="Ex.: 2028"
              className="w-32 rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-xs text-[#0F172A]"
            />
            <button
              type="button"
              disabled={
                newYearInput.length !== 4 || config.years.includes(newYearInput)
              }
              onClick={() => setPendingNewYear(newYearInput)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-4 py-2 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Criar Ano Letivo</span>
            </button>
          </div>

          <div className="mt-4 divide-y divide-[#E2E8F0] border-t border-[#E2E8F0]">
            {config.years.map((yr) => (
              <div
                key={yr}
                className="flex items-center justify-between py-2.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#1C2F57]">
                    {yr}
                  </span>
                  {yr === anoLetivo && (
                    <span className="text-[11px] font-semibold text-[#F08A1D]">
                      · Em exibição
                    </span>
                  )}
                </div>

                {config.years.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setYearToDelete(yr)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-[#DC2626] hover:bg-red-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Excluir Ano</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 lg:col-span-5">
          <div className="flex items-center gap-2.5">
            <UserCog className="h-5 w-5 text-[#F08A1D]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#1C2F57]">
                Limiar de Alerta de Reincidência
              </h2>
              <p className="text-xs text-[#475569]">
                Quantidade de ocorrências ativas que dispara o alerta disciplinar.
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <input
              type="number"
              min={2}
              max={30}
              value={thresholdInput}
              onChange={(e) => setThresholdInput(Number(e.target.value) || 6)}
              className="w-24 rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-sm font-bold text-[#0F172A] tabular-nums"
            />
            <button
              type="button"
              onClick={() =>
                setPendingConfigSave({
                  next: { ...config, alertThreshold: thresholdInput },
                  summary: `Alterar limiar de alerta de reincidência para ${thresholdInput} ocorrências`,
                })
              }
              className="rounded-lg bg-[#1C2F57] px-4 py-2 text-xs font-semibold text-white hover:bg-[#142240]"
            >
              Atualizar Limiar
            </button>
          </div>
        </section>
      </div>

      {/* Auditoria de Resets e Encaminhamentos */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex items-center gap-2.5 border-b border-[#E2E8F0] pb-4">
          <History className="h-5 w-5 text-[#1C2F57]" />
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Log Auditável de Resets &amp; Encaminhamentos ({auditLogs.length})
            </h2>
            <p className="text-xs text-[#475569]">
              Registros gravados em{' '}
              <span className="font-mono">log_auditoria_alertas.json</span> no
              ano letivo {anoLetivo}.
            </p>
          </div>
        </div>

        {auditLogs.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#475569]">
            Nenhum reset ou encaminhamento registrado neste turno/ano.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Data/Hora</th>
                  <th className="px-3 py-2 font-semibold">Estudante &amp; Turma</th>
                  <th className="px-3 py-2 font-semibold">Contagem</th>
                  <th className="px-3 py-2 font-semibold">Responsável</th>
                  <th className="px-3 py-2 font-semibold">Encaminhamento / Justificativa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {auditLogs
                  .slice()
                  .sort((a, b) => b.reset_at.localeCompare(a.reset_at))
                  .map((log) => {
                    const cleanAuthor = log.administrador_responsavel
                      .replace(/\s*\([^)]*@[^)]*\)\s*/g, '')
                      .trim();
                    return (
                      <tr key={log.reset_id}>
                        <td className="px-3 py-2.5 font-mono tabular-nums whitespace-nowrap">
                          {formatDateTimeBr(log.reset_at)}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-[#0F172A]">
                          {log.student_name} · {log.turma}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-bold text-[#DC2626] tabular-nums">
                          {log.contagem_anterior}
                        </td>
                        <td className="px-3 py-2.5 text-[#475569]">
                          {cleanAuthor}
                        </td>
                        <td className="px-3 py-2.5 text-[#0F172A]">
                          {log.tipo_encaminhamento && (
                            <span className="block font-semibold text-[#1C2F57]">
                              {log.tipo_encaminhamento}
                              {log.data_atendimento
                                ? ` (${formatDateBr(log.data_atendimento)})`
                                : ''}
                            </span>
                          )}
                          <span>{log.justificativa}</span>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingConfigSave)}
        title="Confirmar atualização de configuração institucional?"
        description="Esta alteração atualizará config_sistema.json no Google Drive da escola."
        details={pendingConfigSave ? [pendingConfigSave.summary] : undefined}
        confirmLabel="Salvar Configuração"
        isProcessing={isProcessing}
        onCancel={() => setPendingConfigSave(null)}
        onConfirm={async () => {
          if (!pendingConfigSave) return;
          setIsProcessing(true);
          try {
            await onSaveConfig(pendingConfigSave.next);
            setPendingConfigSave(null);
            setNewAdminEmail('');
            setNewAdminDisplayName('');
            setNewUserEmail('');
            setNewUserDisplayName('');
            setNewSpaceName('');
            setNewSpaceCapacity('');
            setNewSpaceDesc('');
          } finally {
            setIsProcessing(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingNewYear)}
        title={`Criar Ano Letivo ${pendingNewYear}?`}
        description="Será criada uma nova pasta anual no Google Drive com os turnos Matutino e Integral vazios, mantendo todos os anos anteriores intactos."
        confirmLabel="Criar Ano Letivo"
        isProcessing={isProcessing}
        onCancel={() => setPendingNewYear(null)}
        onConfirm={async () => {
          if (!pendingNewYear) return;
          setIsProcessing(true);
          try {
            await onCreateYear(pendingNewYear);
            setPendingNewYear(null);
          } finally {
            setIsProcessing(false);
          }
        }}
      />

      <DeleteYearModal
        open={Boolean(yearToDelete)}
        year={yearToDelete || ''}
        adminEmail={currentAdminEmail}
        isProcessing={isProcessing}
        onCancel={() => setYearToDelete(null)}
        onConfirm={async () => {
          if (!yearToDelete) return;
          setIsProcessing(true);
          try {
            await onDeleteYear(yearToDelete);
            setYearToDelete(null);
          } finally {
            setIsProcessing(false);
          }
        }}
      />
    </div>
  );
};
