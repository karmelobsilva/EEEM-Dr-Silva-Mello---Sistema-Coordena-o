import React from 'react';
import {
  Archive,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  Camera,
  ClipboardList,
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
  alertCount: number;
  alertThreshold: number;
  userRole: UserRole;
  permissions: UserPermissions;
  onSelectModule: (mod: ActiveModule) => void;
}

export const HubHome: React.FC<HubHomeProps> = ({
  anoLetivo,
  turno,
  students,
  occurrences,
  alertCount,
  alertThreshold,
  userRole,
  permissions,
  onSelectModule,
}) => {
  const docsSincronizados = students.filter((s) => Boolean(s.google_doc_id)).length;

  const cards: Array<{
    id: ActiveModule;
    title: string;
    description: string;
    meta: string;
    icon: React.FC<{ className?: string }>;
    visible: boolean;
    accent?: boolean;
    alertHighlight?: boolean;
  }> = [
    {
      id: 'ocorrencias',
      title: 'Controle de Ocorrências Disciplinares',
      description:
        'Registro em cascata por turma, estudante e artigo do Regimento 2026, com sincronização em blocos no Google Docs.',
      meta: `${occurrences.length} registros em ${anoLetivo}`,
      icon: ClipboardList,
      visible:
        userRole === 'ADMIN' ||
        permissions.visualizarOcorrencias ||
        permissions.registrarOcorrencias,
      accent: true,
    },
    {
      id: 'alertas',
      title: 'Central de Alertas Disciplinares',
      description:
        'Monitoramento prioritário de reincidência com encaminhamentos pedagógicos e resolução auditada no Google Drive.',
      meta:
        alertCount > 0
          ? `${alertCount} alerta(s) ativo(s) (≥ ${alertThreshold})`
          : `Sem alertas ativos (≥ ${alertThreshold})`,
      icon: ShieldAlert,
      visible:
        userRole === 'ADMIN' ||
        permissions.visualizarOcorrencias ||
        permissions.resetarAlertas,
      alertHighlight: alertCount > 0,
    },
    {
      id: 'estatisticas',
      title: 'Painel Estatístico & Indicadores',
      description:
        'Gráficos interativos por classificação, comparativo entre turmas, evolução mensal e ranking de reincidência.',
      meta: `${alertCount} estudantes em alerta (≥ ${alertThreshold})`,
      icon: BarChart3,
      visible: userRole === 'ADMIN' || permissions.visualizarOcorrencias,
    },
    {
      id: 'carometro',
      title: 'Carômetro dos Estudantes',
      description:
        'Galeria fotográfica por Turno e Turma com importação inteligente de PDF de Carômetro e envio ao Google Drive.',
      meta: `${students.length} estudantes no turno ${turno}`,
      icon: Camera,
      visible: userRole === 'ADMIN' || permissions.visualizarCarometro,
    },
    {
      id: 'regimento',
      title: 'Regimento Escolar (Versão 2026)',
      description:
        'Texto integral dos Artigos 214, 219, 226 e 231, além das Medidas Educativas e Disciplinares (Arts. 220, 221, 227 e 232).',
      meta: 'Regimento EEEM Dr. Silva Mello',
      icon: BookOpen,
      visible: true,
    },
    {
      id: 'calendario',
      title: 'Calendário Escolar SEDU 2026',
      description:
        'Calendário Oficial SEDU-ES 2026 (202 dias letivos) integrado com visualizador PDF e agenda de eventos da escola.',
      meta: `Cronograma ${anoLetivo}`,
      icon: CalendarDays,
      visible: true,
    },
    {
      id: 'espacos',
      title: 'Reserva de Espaços Alternativos',
      description:
        'Agendamento compartilhado de Auditório, Laboratórios, Biblioteca e Quadra com bloqueio automático de conflitos.',
      meta: 'Agenda compartilhada no Drive',
      icon: Building2,
      visible: true,
    },
    {
      id: 'armarios',
      title: 'Gestão de Armários Escolares',
      description:
        'Módulo em preparação (Fase 2), estruturado para vinculação futura por chave única do estudante e turno.',
      meta: 'Em Desenvolvimento · Fase 2',
      icon: Archive,
      visible: true,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Cabeçalho Institucional do Hub */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="hidden items-center gap-2.5 sm:flex shrink-0">
              <img
                src="/images/logo-silva-mello.png"
                alt="Brasão EEEM Dr. Silva Mello"
                className="h-16 w-16 object-contain"
              />
              <img
                src="/images/logo-escola-do-futuro.png"
                alt="Selo Programa Escola do Futuro"
                className="h-14 w-14 object-contain"
              />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#F08A1D]">
                Hub Institucional · SEDU-ES · Programa Escola do Futuro
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-[#1C2F57] sm:text-3xl">
                EEEM Dr. Silva Mello
              </h1>
              <p className="mt-1.5 text-sm text-[#475569]">
                Contexto ativo: <strong className="text-[#0F172A]">Ano Letivo {anoLetivo}</strong>
                <span className="mx-2" aria-hidden="true">·</span>
                <strong className="text-[#0F172A]">Turno {turno}</strong>
                <span className="mx-2" aria-hidden="true">·</span>
                <span>Persistência exclusiva no Google Drive</span>
              </p>
            </div>
          </div>

          {userRole === 'ADMIN' && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onSelectModule('estudantes')}
                className="inline-flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-xs font-semibold text-[#1C2F57] transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <Users className="h-4 w-4 text-[#F08A1D]" />
                <span>Estudantes &amp; Planilha</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectModule('admin')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1C2F57] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#142240] whitespace-nowrap shrink-0"
              >
                <Settings className="h-4 w-4" />
                <span>Administração &amp; Acessos</span>
              </button>
            </div>
          )}
        </div>

        {/* Faixa de Resumo Quantitativo */}
        <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[#E2E8F0] pt-6 sm:grid-cols-4">
          <div>
            <p className="text-xs font-medium text-[#475569]">
              Estudantes ({turno})
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#1C2F57] tabular-nums">
              {students.length}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#475569]">
              Ocorrências em {anoLetivo}
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#0F172A] tabular-nums">
              {occurrences.length}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#475569]">
              Alertas de Reincidência
            </p>
            <p
              className={`mt-1 font-display text-2xl font-bold tabular-nums ${
                alertCount > 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'
              }`}
            >
              {alertCount}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#475569]">
              Fichas Google Docs
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#F08A1D] tabular-nums">
              {docsSincronizados}
            </p>
          </div>
        </div>
      </section>

      {/* Grid de Módulos */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[#0F172A]">
            Módulos do Sistema
          </h2>
          <span className="text-xs text-[#475569]">
            Selecione um módulo para gerenciar os registros do turno {turno}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {cards
            .filter((c) => c.visible)
            .map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onSelectModule(card.id)}
                  className={`group flex flex-col justify-between rounded-xl border bg-white p-6 text-left transition-all hover:shadow-md focus-visible:outline-2 focus-visible:outline-[#1C2F57] ${
                    card.alertHighlight
                      ? 'border-red-200 hover:border-[#DC2626]/60'
                      : 'border-[#E2E8F0] hover:border-[#1C2F57]/50'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                          card.accent
                            ? 'bg-[#1C2F57] text-white'
                            : card.alertHighlight
                              ? 'bg-[#DC2626] text-white'
                              : 'bg-[#F8FAFC] text-[#1C2F57] border border-[#E2E8F0]'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <span
                        className={`text-xs font-medium tabular-nums ${
                          card.alertHighlight ? 'font-bold text-[#DC2626]' : 'text-[#475569]'
                        }`}
                      >
                        {card.meta}
                      </span>
                    </div>

                    <h3 className="mt-4 font-display text-base font-bold text-[#0F172A] group-hover:text-[#1C2F57]">
                      {card.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                      {card.description}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center gap-1.5 text-xs font-semibold text-[#1C2F57] group-hover:text-[#F08A1D]">
                    <span>Acessar módulo</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              );
            })}
        </div>
      </section>
    </div>
  );
};
