import React from 'react';
import {
  Archive,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarDays,
  Camera,
  ClipboardList,
  Clock,
  Settings,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  ActiveModule,
  Occurrence,
  Student,
  Turno,
  UserPermissions,
  UserRole,
} from '../types/school';

interface HubHomeProps {
  anoLetivo: string;
  turno: Turno;
  students: Student[];
  occurrences: Occurrence[];
  atrasosCount: number;
  overdueConvocacoesCount: number;
  alertCount: number;
  alertThreshold: number;
  userRole: UserRole;
  permissions: UserPermissions;
  lockersSummary?: {
    total: number;
    ocupados: number;
    vazios: number;
  };
  onSelectModule: (mod: ActiveModule) => void;
}

export const HubHome: React.FC<HubHomeProps> = ({
  anoLetivo,
  turno,
  students,
  occurrences,
  atrasosCount,
  overdueConvocacoesCount,
  alertCount,
  alertThreshold,
  userRole,
  permissions,
  lockersSummary,
  onSelectModule,
}) => {
  const docsSincronizados = students.filter((s) => Boolean(s.google_doc_id)).length;
  const isAdmin = userRole === 'ADMIN';
  const canAccessEstudantes =
    isAdmin ||
    permissions.acessarEstudantes ||
    permissions.visualizarAcompanhamentoSetorial ||
    permissions.gerenciarAcompanhamentoSetorial;

  const cards: Array<{
    id: ActiveModule;
    title: string;
    subtitle: string;
    metric: string;
    icon: React.FC<{ className?: string }>;
    visible: boolean;
    tone: 'navy' | 'amber' | 'red' | 'slate';
  }> = [
    {
      id: 'ocorrencias',
      title: 'Ocorrências',
      subtitle: 'Registro disciplinar e Google Docs',
      metric: `${occurrences.length} registros`,
      icon: ClipboardList,
      visible:
        isAdmin ||
        permissions.visualizarOcorrencias ||
        permissions.registrarOcorrencias,
      tone: 'navy',
    },
    {
      id: 'convocacoes',
      title: 'Convocações',
      subtitle: 'Agenda de atendimento às famílias',
      metric:
        overdueConvocacoesCount > 0
          ? `${overdueConvocacoesCount} atrasada(s)`
          : 'Agenda por turno',
      icon: CalendarClock,
      visible: isAdmin || permissions.gerenciarConvocacoes,
      tone: overdueConvocacoesCount > 0 ? 'red' : 'amber',
    },
    {
      id: 'atrasos',
      title: 'Atrasos',
      subtitle: 'Toque rápido na foto · Ciclo de 3',
      metric: `${atrasosCount} em ${anoLetivo}`,
      icon: Clock,
      visible: isAdmin || permissions.registrarAtrasos,
      tone: 'amber',
    },
    {
      id: 'alertas',
      title: 'Central de Alertas',
      subtitle: `Monitoramento ≥ ${alertThreshold} registros`,
      metric: alertCount > 0 ? `${alertCount} ativo(s)` : 'Sem alertas',
      icon: ShieldAlert,
      visible:
        isAdmin ||
        permissions.acessarCentralAlertas ||
        permissions.resetarAlertas ||
        permissions.encaminharConselhoTutelar,
      tone: alertCount > 0 ? 'red' : 'slate',
    },
    {
      id: 'estudantes',
      title: 'Estudantes',
      subtitle: 'Cadastro, planilhas e APOIE / AEE',
      metric: `${students.length} no ${turno}`,
      icon: Users,
      visible: canAccessEstudantes,
      tone: 'navy',
    },
    {
      id: 'carometro',
      title: 'Carômetro',
      subtitle: 'Fotos por turma e importação PDF',
      metric: `${students.length} fichas`,
      icon: Camera,
      visible: isAdmin || permissions.visualizarCarometro,
      tone: 'slate',
    },
    {
      id: 'estatisticas',
      title: 'Estatísticas',
      subtitle: 'Gráficos e comparativos por turma',
      metric: 'Indicadores',
      icon: BarChart3,
      visible: isAdmin || permissions.visualizarEstatisticas,
      tone: 'slate',
    },
    {
      id: 'regimento',
      title: 'Regimento 2026',
      subtitle: 'Artigos 219, 226, 231 e medidas',
      metric: 'Consulta rápida',
      icon: BookOpen,
      visible: isAdmin || permissions.visualizarRegimento,
      tone: 'slate',
    },
    {
      id: 'calendario',
      title: 'Calendário SEDU',
      subtitle: `Datas letivas e eventos ${anoLetivo}`,
      metric: '202 dias letivos',
      icon: CalendarDays,
      visible:
        isAdmin ||
        permissions.visualizarCalendario ||
        permissions.gerenciarCalendario,
      tone: 'slate',
    },
    {
      id: 'espacos',
      title: 'Espaços',
      subtitle: 'Auditório, laboratórios e quadra',
      metric: 'Reservas',
      icon: Building2,
      visible: true,
      tone: 'slate',
    },
    {
      id: 'armarios',
      title: 'Armários',
      subtitle: 'Mapa visual de ocupação por setor',
      metric:
        lockersSummary && lockersSummary.total > 0
          ? `${lockersSummary.ocupados}/${lockersSummary.total} ocupados`
          : 'Sem blocos',
      icon: Archive,
      visible:
        isAdmin ||
        permissions.visualizarArmarios ||
        permissions.gerenciarArmarios,
      tone: 'slate',
    },
  ];

  const toneClasses = {
    navy: {
      box: 'bg-[#1C2F57] text-white shadow-sm',
      border: 'border-[#E2E8F0] hover:border-[#1C2F57]',
      metric: 'text-[#1C2F57]',
    },
    amber: {
      box: 'bg-[#F08A1D] text-white shadow-sm',
      border: 'border-[#E2E8F0] hover:border-[#F08A1D]',
      metric: 'text-[#D97706]',
    },
    red: {
      box: 'bg-[#DC2626] text-white shadow-sm',
      border: 'border-red-200 hover:border-[#DC2626]',
      metric: 'text-[#DC2626] font-bold',
    },
    slate: {
      box: 'bg-[#F1F5F9] text-[#1C2F57] border border-[#E2E8F0]',
      border: 'border-[#E2E8F0] hover:border-[#1C2F57]/60',
      metric: 'text-[#475569]',
    },
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho Institucional Compacto */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div className="hidden items-center gap-2 sm:flex shrink-0">
              <img
                src="/images/logo-silva-mello.png"
                alt="Brasão EEEM Dr. Silva Mello"
                className="h-14 w-14 object-contain"
              />
              <img
                src="/images/logo-escola-do-futuro.png"
                alt="Selo Programa Escola do Futuro"
                className="h-12 w-12 object-contain"
              />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#F08A1D]">
                SEDU-ES · Programa Escola do Futuro
              </p>
              <h1 className="font-display text-2xl font-bold text-[#1C2F57]">
                EEEM Dr. Silva Mello
              </h1>
              <p className="mt-0.5 text-xs text-[#475569]">
                <strong className="text-[#0F172A]">Ano {anoLetivo}</strong>
                <span className="mx-2">·</span>
                <strong className="text-[#0F172A]">Turno {turno}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="grid grid-cols-4 gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-center">
              <div>
                <p className="text-[10px] font-medium text-[#475569]">Estudantes</p>
                <p className="font-display text-lg font-bold text-[#1C2F57] tabular-nums">
                  {students.length}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-[#475569]">Ocorrências</p>
                <p className="font-display text-lg font-bold text-[#0F172A] tabular-nums">
                  {occurrences.length}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-[#475569]">Alertas</p>
                <p
                  className={`font-display text-lg font-bold tabular-nums ${
                    alertCount > 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'
                  }`}
                >
                  {alertCount}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-medium text-[#475569]">Docs</p>
                <p className="font-display text-lg font-bold text-[#F08A1D] tabular-nums">
                  {docsSincronizados}
                </p>
              </div>
            </div>

            {(isAdmin || permissions.acessarAdministracao) && (
              <button
                type="button"
                onClick={() => onSelectModule('admin')}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1C2F57] px-4 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#142240] whitespace-nowrap shrink-0"
              >
                <Settings className="h-4 w-4" />
                <span>Administração</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Grid Visual de Módulos */}
      <section>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {cards
            .filter((c) => c.visible)
            .map((card) => {
              const Icon = card.icon;
              const style = toneClasses[card.tone];
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onSelectModule(card.id)}
                  className={`group flex flex-col justify-between rounded-xl border bg-white p-5 text-left transition-all hover:shadow-md focus-visible:outline-2 focus-visible:outline-[#1C2F57] ${style.border}`}
                >
                  <div className="flex items-start gap-4">
                    <div
                      className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl transition-transform group-hover:scale-105 ${style.box}`}
                    >
                      <Icon className="h-7 w-7" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-base font-bold text-[#0F172A] group-hover:text-[#1C2F57]">
                        {card.title}
                      </h2>
                      <p className="mt-0.5 text-xs text-[#475569] line-clamp-2">
                        {card.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#F1F5F9] pt-3 text-xs">
                    <span className={`font-medium tabular-nums ${style.metric}`}>
                      {card.metric}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#1C2F57] group-hover:text-[#F08A1D]">
                      <span>Abrir</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </button>
              );
            })}
        </div>
      </section>
    </div>
  );
};
