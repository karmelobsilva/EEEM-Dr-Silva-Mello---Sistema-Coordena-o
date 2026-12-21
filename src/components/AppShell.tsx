import React, { useState } from 'react';
import {
  Archive,
  BarChart3,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarDays,
  Camera,
  ClipboardList,
  Clock,
  LayoutGrid,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import {
  ActiveModule,
  Turno,
  UserPermissions,
  UserRole,
} from '../types/school';

interface AppShellProps {
  activeModule: ActiveModule;
  onSelectModule: (mod: ActiveModule) => void;
  anoLetivo: string;
  turno: Turno;
  onChangeTurno: (turno: Turno) => void;
  alertCount: number;
  overdueConvocacoesCount: number;
  userEmail: string;
  userName: string;
  userRole: UserRole;
  permissions: UserPermissions;
  isSyncing: boolean;
  onRefreshDrive: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

const MODULE_LABELS: Record<ActiveModule, string> = {
  hub: 'Hub Institucional',
  ocorrencias: 'Ocorrências Disciplinares',
  convocacoes: 'Convocações e Agenda',
  atrasos: 'Registro Rápido de Atrasos',
  alertas: 'Central de Alertas Disciplinares',
  estatisticas: 'Painel Estatístico',
  carometro: 'Carômetro dos Estudantes',
  regimento: 'Regimento Escolar (SEDU-ES)',
  calendario: 'Calendário Escolar',
  espacos: 'Reserva de Espaços Alternativos',
  armarios: 'Gestão de Armários',
  estudantes: 'Estudantes',
  admin: 'Administração & Acessos',
};

export const AppShell: React.FC<AppShellProps> = ({
  activeModule,
  onSelectModule,
  anoLetivo,
  turno,
  onChangeTurno,
  alertCount,
  overdueConvocacoesCount,
  userEmail,
  userName,
  userRole,
  permissions,
  isSyncing,
  onRefreshDrive,
  onLogout,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isAdmin = userRole === 'ADMIN';

  const navItems: Array<{
    id: ActiveModule;
    label: string;
    icon: React.FC<{ className?: string }>;
    visible: boolean;
    badge?: number;
  }> = [
    {
      id: 'hub',
      label: 'Hub Institucional',
      icon: LayoutGrid,
      visible: isAdmin || permissions.acessarHub,
    },
    {
      id: 'ocorrencias',
      label: 'Ocorrências',
      icon: ClipboardList,
      visible:
        isAdmin ||
        permissions.visualizarOcorrencias ||
        permissions.registrarOcorrencias,
    },
    {
      id: 'convocacoes',
      label: 'Convocações',
      icon: CalendarClock,
      visible: isAdmin || permissions.gerenciarConvocacoes,
      badge: overdueConvocacoesCount,
    },
    {
      id: 'atrasos',
      label: 'Atrasos',
      icon: Clock,
      visible: isAdmin || permissions.registrarAtrasos,
    },
    {
      id: 'alertas',
      label: 'Central de Alertas',
      icon: ShieldAlert,
      visible:
        isAdmin ||
        permissions.acessarCentralAlertas ||
        permissions.resetarAlertas ||
        permissions.encaminharConselhoTutelar,
      badge: alertCount,
    },
    {
      id: 'estatisticas',
      label: 'Estatísticas',
      icon: BarChart3,
      visible: isAdmin || permissions.visualizarEstatisticas,
    },
    {
      id: 'carometro',
      label: 'Carômetro',
      icon: Camera,
      visible: isAdmin || permissions.visualizarCarometro,
    },
    {
      id: 'regimento',
      label: 'Regimento SEDU-ES',
      icon: BookOpen,
      visible: isAdmin || permissions.visualizarRegimento,
    },
    {
      id: 'calendario',
      label: 'Calendário Escolar',
      icon: CalendarDays,
      visible:
        isAdmin ||
        permissions.visualizarCalendario ||
        permissions.gerenciarCalendario,
    },
    {
      id: 'espacos',
      label: 'Espaços Alternativos',
      icon: Building2,
      visible: true,
    },
    {
      id: 'armarios',
      label: 'Armários',
      icon: Archive,
      visible:
        isAdmin ||
        permissions.visualizarArmarios ||
        permissions.gerenciarArmarios,
    },
    {
      id: 'estudantes',
      label: 'Estudantes',
      icon: Users,
      visible:
        isAdmin ||
        permissions.acessarEstudantes ||
        permissions.visualizarAcompanhamentoSetorial ||
        permissions.gerenciarAcompanhamentoSetorial,
    },
    {
      id: 'admin',
      label: 'Administração',
      icon: Settings,
      visible: isAdmin || permissions.acessarAdministracao,
    },
  ];

  const handleNavClick = (id: ActiveModule) => {
    onSelectModule(id);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#1C2F57] text-white">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/images/logo-silva-mello.png"
              alt="Brasão EEEM Dr. Silva Mello"
              className="h-9 w-9 shrink-0 rounded-lg bg-white p-0.5 object-contain"
            />
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold leading-tight">
                EEEM Dr. Silva Mello
              </p>
              <p className="truncate text-[11px] text-slate-300">
                Escola do Futuro · SEDU-ES
              </p>
            </div>
          </div>
          <img
            src="/images/logo-escola-do-futuro.png"
            alt="Selo Programa Escola do Futuro"
            className="h-8 w-8 shrink-0 rounded-full object-contain"
          />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1 text-slate-300 hover:bg-white/10 lg:hidden"
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav
          className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
          aria-label="Navegação principal"
        >
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#F08A1D] text-white shadow-xs'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                        isActive
                          ? 'bg-white text-[#F08A1D]'
                          : 'bg-[#DC2626] text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
        </nav>
      </div>

      <div className="border-t border-white/10 p-4">
        <div className="mb-3">
          <p className="truncate text-xs font-semibold text-white">{userName}</p>
          <p className="truncate text-[11px] text-slate-300">{userEmail}</p>
          <p className="mt-1 text-[11px] font-medium text-[#F08A1D]">
            {userRole === 'ADMIN' ? 'Perfil Administrador' : 'Perfil Usuário'}
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-100 transition-colors hover:bg-white/15 whitespace-nowrap"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          <span>Encerrar Sessão</span>
        </button>
      </div>
    </div>
  );

  const workspaceBgClass =
    turno === 'Matutino' ? 'bg-[#F0F7FF]' : 'bg-[#F2FBF6]';
  const headerBorderClass =
    turno === 'Matutino'
      ? 'border-sky-200/80 bg-white/95 backdrop-blur-xs'
      : 'border-emerald-200/80 bg-white/95 backdrop-blur-xs';

  return (
    <div className={`flex min-h-screen text-[#0F172A] transition-colors duration-200 ${workspaceBgClass}`}>
      {/* Sidebar Desktop */}
      <aside className="no-print hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Sidebar Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full shadow-xl">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className={`no-print sticky top-0 z-30 border-b px-4 py-3 sm:px-6 ${headerBorderClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Zone 1: Breadcrumb */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-lg border border-[#E2E8F0] p-2 text-[#1C2F57] hover:bg-slate-50 lg:hidden"
                aria-label="Abrir menu lateral"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                {(isAdmin || permissions.acessarHub) && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelectModule('hub')}
                      className="font-semibold text-[#1C2F57] hover:underline whitespace-nowrap shrink-0"
                    >
                      Início
                    </button>
                    <span className="text-slate-400" aria-hidden="true">
                      /
                    </span>
                  </>
                )}
                <span className="truncate font-semibold text-[#0F172A]">
                  {MODULE_LABELS[activeModule]}
                </span>
              </div>
            </div>

            {/* Zone 2 & 3: Indicador Informativo de Ano Letivo + Seletor de Turno + Sincronizar */}
            <div className="flex flex-wrap items-center gap-3">
              <div
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-[#475569] select-none"
                title="A alteração do ano letivo é restrita à aba Administração"
              >
                <span className="font-medium">Ano Letivo</span>
                <span className="font-mono font-bold text-[#1C2F57] tabular-nums">
                  {anoLetivo}
                </span>
              </div>

              <div
                className="flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
                role="group"
                aria-label="Seletor de turno"
              >
                {(['Matutino', 'Integral'] as Turno[]).map((t) => {
                  const active = turno === t;
                  const activeClasses =
                    t === 'Matutino'
                      ? 'bg-[#1C2F57] text-white shadow-xs'
                      : 'bg-emerald-700 text-white shadow-xs';
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onChangeTurno(t)}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? activeClasses
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onRefreshDrive}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#142240] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Sincronizando...' : 'Atualizar Drive'}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
};
