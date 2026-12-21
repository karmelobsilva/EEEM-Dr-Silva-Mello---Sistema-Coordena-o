import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  Gavel,
  Search,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import {
  AlertResetLog,
  ConvocacaoRecord,
  Occurrence,
  Student,
  Turno,
  UserPermissions,
  UserRole,
} from '../types/school';
import {
  AlertPriorityLevel,
  getAlertPriorityInfo,
  getCyclicAlertMetrics,
} from '../lib/alerts';
import { formatDateBr, formatDateTimeBr } from '../lib/normalizers';
import { DrivePhoto } from './ui/DrivePhoto';

interface AlertsCenterModuleProps {
  anoLetivo: string;
  turno: Turno;
  accessToken: string | null;
  students: Student[];
  occurrences: Occurrence[];
  auditLogs: AlertResetLog[];
  convocacoes: ConvocacaoRecord[];
  alertThreshold: number;
  userDisplayName: string;
  userRole: UserRole;
  permissions: UserPermissions;
  getEffectiveAlertCount: (studentId: string) => number;
  onResolveAlert: (params: {
    student: Student;
    tipoEncaminhamento: string;
    descricao: string;
    dataAtendimento: string;
    marcarResolvido: boolean;
  }) => Promise<void>;
  onForwardToConselhoTutelar: (params: {
    student: Student;
    descricao: string;
    dataAtendimento: string;
  }) => Promise<void>;
  onRedirectToConvocacoes: (student: Student) => void;
  onOpenDossier: (student: Student) => void;
}

const REUNIAO_RESPONSAVEIS_LABEL = 'Reunião com responsáveis';
const CONSELHO_TUTELAR_LABEL = 'Encaminhamento ao Conselho Tutelar / Rede de Proteção';

const TIPOS_ENCAMINHAMENTO = [
  REUNIAO_RESPONSAVEIS_LABEL,
  'Reunião com a Patrulha Escolar',
  'Acompanhamento Pedagógico / Mediação de Conflitos',
  CONSELHO_TUTELAR_LABEL,
  'Deliberação do Conselho de Escola',
  'Orientação Disciplinar / Busca Ativa',
  'Outro Encaminhamento Institucional',
];

const PRIORITY_CARD_STYLES: Record<
  AlertPriorityLevel,
  {
    container: string;
    badge: string;
    label: string;
  }
> = {
  RED: {
    container: 'border-red-300 bg-red-50/45',
    badge: 'bg-[#DC2626] text-white',
    label: 'Prioridade Máxima · Sem Convocação',
  },
  ORANGE: {
    container: 'border-orange-300 bg-orange-50/50',
    badge: 'bg-[#F08A1D] text-white',
    label: 'Prioridade Intermediária · Convocação Sem Horário',
  },
  BLUE: {
    container: 'border-blue-300 bg-blue-50/45',
    badge: 'bg-[#2563EB] text-white',
    label: 'Agendado na Agenda',
  },
};

export const AlertsCenterModule: React.FC<AlertsCenterModuleProps> = ({
  anoLetivo,
  turno,
  accessToken,
  students,
  occurrences,
  auditLogs,
  convocacoes,
  alertThreshold,
  userDisplayName,
  userRole,
  permissions,
  getEffectiveAlertCount,
  onResolveAlert,
  onForwardToConselhoTutelar,
  onRedirectToConvocacoes,
  onOpenDossier,
}) => {
  const canResolve = userRole === 'ADMIN' || permissions.resetarAlertas;
  const canForwardConselho =
    userRole === 'ADMIN' || permissions.encaminharConselhoTutelar;
  const canViewDossier =
    userRole === 'ADMIN' || permissions.visualizarFichaIndividual;

  const [search, setSearch] = useState('');
  const [targetStudent, setTargetStudent] = useState<Student | null>(null);
  const [tipoEncaminhamento, setTipoEncaminhamento] = useState(TIPOS_ENCAMINHAMENTO[0]);
  const [dataAtendimento, setDataAtendimento] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [descricao, setDescricao] = useState('');
  const [marcarResolvido, setMarcarResolvido] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Modal rápido de Conselho Tutelar
  const [conselhoStudent, setConselhoStudent] = useState<Student | null>(null);
  const [conselhoData, setConselhoData] = useState(new Date().toISOString().slice(0, 10));
  const [conselhoObs, setConselhoObs] = useState('');
  const [conselhoError, setConselhoError] = useState<string | null>(null);

  const alertedStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => s.status !== 'Transferido')
      .map((s) => {
        const metrics = getCyclicAlertMetrics(
          s.student_id,
          occurrences,
          auditLogs,
          alertThreshold
        );
        const activeCount = metrics.effectiveCount;
        const studentOccs = occurrences.filter((o) => o.student_id === s.student_id);
        const byType = {
          LEVE: studentOccs.filter((o) => o.classificacao === 'LEVE').length,
          GRAVE: studentOccs.filter((o) => o.classificacao === 'GRAVE').length,
          INFRACIONAL: studentOccs.filter((o) => o.classificacao === 'INFRACIONAL').length,
          RELATO: studentOccs.filter((o) => o.classificacao === 'RELATO').length,
        };
        const priority = getAlertPriorityInfo(s.student_id, convocacoes, anoLetivo);

        return {
          student: s,
          activeCount,
          leveEffective: metrics.leveEffective,
          triggeredByLeves: metrics.triggeredByLeves,
          triggeredBySevere: metrics.triggeredBySevere,
          pendingGraveCount: metrics.pendingGraveCount,
          pendingInfracionalCount: metrics.pendingInfracionalCount,
          hasActiveAlert: metrics.hasActiveAlert,
          totalCount: metrics.totalOccurrences,
          completedCycles: metrics.completedCycles,
          byType,
          priority,
        };
      })
      .filter((item) => item.hasActiveAlert)
      .filter((item) =>
        !q
          ? true
          : item.student.nome_completo.toLowerCase().includes(q) ||
            item.student.turma.toLowerCase().includes(q)
      )
      .sort(
        (a, b) =>
          a.priority.priorityRank - b.priority.priorityRank ||
          Number(b.triggeredBySevere) - Number(a.triggeredBySevere) ||
          b.activeCount - a.activeCount ||
          b.totalCount - a.totalCount
      );
  }, [students, occurrences, auditLogs, convocacoes, anoLetivo, alertThreshold, search]);

  const sortedAuditLogs = useMemo(() => {
    return [...auditLogs].sort((a, b) => b.reset_at.localeCompare(a.reset_at));
  }, [auditLogs]);

  const handleOpenModal = (student: Student) => {
    setTargetStudent(student);
    setTipoEncaminhamento(TIPOS_ENCAMINHAMENTO[0]);
    setDataAtendimento(new Date().toISOString().slice(0, 10));
    setDescricao('');
    setMarcarResolvido(false);
    setModalError(null);
  };

  const handleOpenConselhoModal = (student: Student) => {
    setConselhoStudent(student);
    setConselhoData(new Date().toISOString().slice(0, 10));
    setConselhoObs('');
    setConselhoError(null);
  };

  const isReuniaoSelected = tipoEncaminhamento === REUNIAO_RESPONSAVEIS_LABEL;

  return (
    <div className="space-y-6">
      {/* Cabeçalho e KPIs */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-red-50 p-2.5 text-[#DC2626] shrink-0">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-[#1C2F57]">
                Central de Alertas Disciplinares ({alertedStudents.length} ativos)
              </h1>
              <p className="text-xs text-[#475569]">
                Leves: alerta cíclico a cada <strong>{alertThreshold} registro(s)</strong> ·{' '}
                Graves e Atos Infracionais: <strong>alerta imediato</strong> · Relatos não
                contabilizam ({turno} · {anoLetivo}).
              </p>
            </div>
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar estudante ou turma..."
              className="w-full rounded-lg border border-[#E2E8F0] pl-8 pr-3 py-2 text-xs text-[#0F172A]"
            />
          </div>
        </div>

        {/* Legenda de Prioridade Dinâmica */}
        <div className="flex flex-wrap items-center gap-3 border-t border-[#E2E8F0] pt-3 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[#DC2626]">
            <span className="h-2 w-2 rounded-full bg-[#DC2626]" />
            Vermelho: Sem convocação (Prioridade Máxima)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-orange-200 bg-orange-50 px-2.5 py-1 text-[#C2410C]">
            <span className="h-2 w-2 rounded-full bg-[#F08A1D]" />
            Laranja/Âmbar: Convocação sem data/horário
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[#1D4ED8]">
            <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
            Azul/Âmbar: Atendimento agendado na agenda
          </span>
        </div>
      </section>

      {/* Lista Prioritária de Alertas Ativos */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <h2 className="font-display text-sm font-bold text-[#0F172A] mb-4">
          Estudantes em Alerta Prioritário ({alertedStudents.length})
        </h2>

        {alertedStudents.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-emerald-200 bg-emerald-50/40 py-12 text-center">
            <CheckCircle2 className="h-8 w-8 text-emerald-600" />
            <p className="mt-2 text-sm font-semibold text-[#0F172A]">
              Nenhum estudante com alerta ativo no turno {turno}
            </p>
            <p className="mt-1 text-xs text-[#475569]">
              Nenhum estudante atingiu o limiar de {alertThreshold} ocorrências leves nem
              possui ocorrências graves/infracionais pendentes.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {alertedStudents.map(
              ({
                student,
                leveEffective,
                triggeredByLeves,
                triggeredBySevere,
                pendingGraveCount,
                pendingInfracionalCount,
                totalCount,
                completedCycles,
                byType,
                priority,
              }) => {
                const style = PRIORITY_CARD_STYLES[priority.level];
                const conv = priority.activeConvocacao;

                return (
                  <div
                    key={student.student_id}
                    className={`flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${style.container}`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <DrivePhoto
                        accessToken={accessToken}
                        driveFileId={student.foto_drive_id}
                        externalUrl={student.foto_url}
                        studentName={student.nome_completo}
                        className="h-12 w-12 rounded-lg shrink-0"
                        textClassName="text-xs font-bold"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-sm font-bold text-[#0F172A]">
                            {student.nome_completo}
                          </h3>
                          {triggeredByLeves && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${style.badge}`}
                            >
                              {priority.level === 'BLUE' ? (
                                <Clock className="h-3 w-3 text-amber-300" />
                              ) : (
                                <AlertTriangle className="h-3 w-3" />
                              )}
                              Ciclo Leves: {leveEffective}/{alertThreshold}
                            </span>
                          )}
                          {triggeredBySevere && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#DC2626] px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
                              <ShieldAlert className="h-3 w-3" />
                              {pendingInfracionalCount > 0 && pendingGraveCount > 0
                                ? `Imediato: ${pendingGraveCount} Grave(s) · ${pendingInfracionalCount} Infracional(is)`
                                : pendingInfracionalCount > 0
                                ? `Imediato: ${pendingInfracionalCount} Ato(s) Infracional(is)`
                                : `Imediato: ${pendingGraveCount} Grave(s)`}
                            </span>
                          )}
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              priority.level === 'BLUE'
                                ? 'border border-amber-300 bg-amber-100 text-amber-950'
                                : 'bg-white/80 text-[#0F172A] border border-black/10'
                            }`}
                          >
                            {priority.level === 'BLUE' && conv?.dataAtendimento
                              ? `Agendado: ${formatDateBr(conv.dataAtendimento)}${
                                  conv.horarioAtendimento ? ` às ${conv.horarioAtendimento}` : ''
                                }`
                              : style.label}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#475569]">
                          {student.turma} · {student.turno} · Total histórico no ano:{' '}
                          <strong className="text-[#0F172A]">{totalCount}</strong>
                          {completedCycles > 0 && (
                            <> · Reincidência ({completedCycles} ciclo(s) concluído(s))</>
                          )}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                          <span className="rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
                            Leves: {byType.LEVE}
                          </span>
                          <span className="rounded bg-orange-100 px-2 py-0.5 font-medium text-orange-900">
                            Graves: {byType.GRAVE}
                          </span>
                          <span className="rounded bg-red-100 px-2 py-0.5 font-medium text-[#DC2626]">
                            Infracionais: {byType.INFRACIONAL}
                          </span>
                          <span className="rounded bg-blue-100 px-2 py-0.5 font-medium text-blue-900">
                            Relatos: {byType.RELATO}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canViewDossier && (
                        <button
                          type="button"
                          onClick={() => onOpenDossier(student)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50 whitespace-nowrap"
                        >
                          <FileText className="h-3.5 w-3.5 text-[#F08A1D]" />
                          <span>Abrir Dossiê</span>
                        </button>
                      )}

                      {canResolve && (
                        <button
                          type="button"
                          onClick={() => handleOpenModal(student)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#142240] whitespace-nowrap"
                        >
                          <UserCheck className="h-3.5 w-3.5 text-[#F08A1D]" />
                          <span>Registrar Encaminhamento</span>
                        </button>
                      )}

                      {canForwardConselho && (
                        <button
                          type="button"
                          onClick={() => handleOpenConselhoModal(student)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-[#DC2626] hover:bg-red-50 whitespace-nowrap"
                        >
                          <Gavel className="h-3.5 w-3.5" />
                          <span>Encaminhar ao Conselho Tutelar</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              }
            )}
          </div>
        )}
      </section>

      {/* Histórico Permanente de Encaminhamentos e Resoluções */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <h2 className="font-display text-sm font-bold text-[#0F172A]">
          Histórico de Encaminhamentos e Resoluções ({sortedAuditLogs.length})
        </h2>
        <p className="mt-0.5 text-xs text-[#475569]">
          Registro permanente em{' '}
          <span className="font-mono">log_auditoria_alertas.json</span> preservando
          todas as ocorrências originais do estudante.
        </p>

        {sortedAuditLogs.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#CBD5E1] py-8 text-center text-xs text-[#475569]">
            Nenhum encaminhamento ou resolução de alerta registrado neste turno.
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {sortedAuditLogs.map((log) => (
              <div
                key={log.reset_id}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#1C2F57]">
                      {log.student_name}
                    </span>
                    <span className="text-[#475569]">({log.turma})</span>
                    {log.tipo_encaminhamento && (
                      <span className="rounded bg-white border border-[#E2E8F0] px-2 py-0.5 text-[11px] font-semibold text-[#0F172A]">
                        {log.tipo_encaminhamento}
                      </span>
                    )}
                    {log.resolvido !== false ? (
                      <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        Alerta Concluído
                      </span>
                    ) : (
                      <span className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        Em Acompanhamento (Alerta Ativo)
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-[#475569]">
                    Atendimento: {formatDateBr(log.data_atendimento || log.reset_at.slice(0, 10))}{' '}
                    · Gravado em {formatDateTimeBr(log.reset_at)}
                  </span>
                </div>
                <p className="mt-2 text-[#0F172A]">{log.justificativa}</p>
                <p className="mt-1 text-[11px] text-[#475569]">
                  <strong>Responsável pelo Atendimento:</strong>{' '}
                  {log.administrador_responsavel
                    .replace(/\s*\([^)]*@[^)]*\)\s*/g, '')
                    .trim()}{' '}
                  · Contagem no momento do registro: {log.contagem_anterior}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal de Encaminhamento */}
      {targetStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-amber-50 p-2 text-[#F08A1D]">
                <UserCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1C2F57]">
                  Registrar Encaminhamento
                </h3>
                <p className="mt-1 text-xs text-[#475569]">
                  Estudante: <strong>{targetStudent.nome_completo}</strong> (
                  {targetStudent.turma}) · Ocorrências no ciclo:{' '}
                  <strong>{getEffectiveAlertCount(targetStudent.student_id)}</strong>
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Tipo de Encaminhamento
                  </label>
                  <select
                    value={tipoEncaminhamento}
                    onChange={(e) => {
                      const nextTipo = e.target.value;
                      setTipoEncaminhamento(nextTipo);
                      if (nextTipo === REUNIAO_RESPONSAVEIS_LABEL) {
                        setMarcarResolvido(false);
                      } else {
                        setMarcarResolvido(true);
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                  >
                    {TIPOS_ENCAMINHAMENTO.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Data do Encaminhamento (opcional)
                  </label>
                  <input
                    type="date"
                    value={dataAtendimento}
                    onChange={(e) => setDataAtendimento(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-xs text-[#0F172A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Responsável pelo Registro
                </label>
                <input
                  type="text"
                  value={userDisplayName}
                  readOnly
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-slate-50 px-3 py-2 text-xs font-medium text-[#475569]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Descrição Detalhada e Providências (opcional)
                </label>
                <textarea
                  rows={3}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Descreva os encaminhamentos realizados, acordos ou observações..."
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              {isReuniaoSelected ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                  <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-[#F08A1D]" />
                  <span>
                    Ao confirmar, você será direcionado automaticamente para a{' '}
                    <strong>Agenda de Convocações</strong> com{' '}
                    <strong>{targetStudent.nome_completo}</strong> selecionado. O alerta{' '}
                    <strong>permanece ativo</strong> até o atendimento ser marcado como{' '}
                    <strong>Concluído</strong> na aba Convocações (ou encaminhado ao Conselho Tutelar).
                  </span>
                </div>
              ) : (
                <label className="flex items-start gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={marcarResolvido}
                    onChange={(e) => setMarcarResolvido(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#1C2F57]"
                  />
                  <span>
                    <strong>
                      Concluir alerta e encerrar ciclo atual do estudante
                    </strong>
                    <span className="block text-[11px] text-[#475569]">
                      O histórico é preservado. Novos alertas serão disparados ao fechar novo ciclo de {alertThreshold} leves ou a cada ocorrência grave/infracional.
                    </span>
                  </span>
                </label>
              )}

              {modalError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#DC2626]">
                  {modalError}
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setTargetStudent(null)}
                disabled={isSubmitting}
                className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  setIsSubmitting(true);
                  setModalError(null);
                  try {
                    const effectiveDesc =
                      descricao.trim() ||
                      (isReuniaoSelected
                        ? 'Encaminhado para reunião com os responsáveis via Agenda de Convocações.'
                        : `${tipoEncaminhamento} registrado pela equipe escolar.`);
                    const effectiveDate =
                      dataAtendimento || new Date().toISOString().slice(0, 10);

                    await onResolveAlert({
                      student: targetStudent,
                      tipoEncaminhamento,
                      descricao: effectiveDesc,
                      dataAtendimento: effectiveDate,
                      marcarResolvido: isReuniaoSelected ? false : marcarResolvido,
                    });

                    const redirectTarget = isReuniaoSelected ? targetStudent : null;
                    setTargetStudent(null);
                    if (redirectTarget) {
                      onRedirectToConvocacoes(redirectTarget);
                    }
                  } catch (err) {
                    setModalError(
                      err instanceof Error
                        ? err.message
                        : 'Não foi possível concluir o salvamento no Google Drive.'
                    );
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                className="rounded-lg bg-[#1C2F57] px-4 py-2 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-50"
              >
                {isSubmitting
                  ? 'Salvando no Drive...'
                  : isReuniaoSelected
                  ? 'Salvar e Abrir Convocações'
                  : 'Confirmar Encaminhamento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Rápido: Encaminhar ao Conselho Tutelar */}
      {conselhoStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-red-50 p-2 text-[#DC2626]">
                <Gavel className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1C2F57]">
                  Encaminhar ao Conselho Tutelar
                </h3>
                <p className="mt-1 text-xs text-[#475569]">
                  Estudante: <strong>{conselhoStudent.nome_completo}</strong> (
                  {conselhoStudent.turma}). O alerta será encerrado e contabilizado nas Estatísticas.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Data do Encaminhamento
                </label>
                <input
                  type="date"
                  value={conselhoData}
                  onChange={(e) => setConselhoData(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-xs text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Observações / Número do Ofício (opcional)
                </label>
                <textarea
                  rows={3}
                  value={conselhoObs}
                  onChange={(e) => setConselhoObs(e.target.value)}
                  placeholder="Ex.: Ofício nº 12/2026 encaminhado após tentativas sem retorno..."
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              {conselhoError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#DC2626]">
                  {conselhoError}
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConselhoStudent(null)}
                disabled={isSubmitting}
                className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-[#475569]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  setIsSubmitting(true);
                  setConselhoError(null);
                  try {
                    await onForwardToConselhoTutelar({
                      student: conselhoStudent,
                      descricao:
                        conselhoObs.trim() ||
                        'Caso encaminhado formalmente ao Conselho Tutelar pela Central de Alertas.',
                      dataAtendimento:
                        conselhoData || new Date().toISOString().slice(0, 10),
                    });
                    setConselhoStudent(null);
                  } catch (err) {
                    setConselhoError(
                      err instanceof Error
                        ? err.message
                        : 'Falha ao encaminhar ao Conselho Tutelar.'
                    );
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {isSubmitting ? 'Registrando...' : 'Confirmar Conselho Tutelar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

