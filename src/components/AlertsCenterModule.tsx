import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Search,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import {
  AlertResetLog,
  Occurrence,
  Student,
  Turno,
  UserPermissions,
  UserRole,
} from '../types/school';
import { formatDateBr, formatDateTimeBr } from '../lib/normalizers';
import { DrivePhoto } from './ui/DrivePhoto';

interface AlertsCenterModuleProps {
  anoLetivo: string;
  turno: Turno;
  accessToken: string | null;
  students: Student[];
  occurrences: Occurrence[];
  auditLogs: AlertResetLog[];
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
  onOpenDossier: (student: Student) => void;
}

const TIPOS_ENCAMINHAMENTO = [
  'Reunião com Responsáveis e Termo de Compromisso',
  'Acompanhamento Pedagógico / Mediação de Conflitos',
  'Encaminhamento ao Conselho Tutelar / Rede de Proteção',
  'Deliberação do Conselho de Escola',
  'Orientação Disciplinar / Busca Ativa',
  'Outro Encaminhamento Institucional',
];

export const AlertsCenterModule: React.FC<AlertsCenterModuleProps> = ({
  anoLetivo,
  turno,
  accessToken,
  students,
  occurrences,
  auditLogs,
  alertThreshold,
  userDisplayName,
  userRole,
  permissions,
  getEffectiveAlertCount,
  onResolveAlert,
  onOpenDossier,
}) => {
  const canResolve = userRole === 'ADMIN' || permissions.resetarAlertas;

  const [search, setSearch] = useState('');
  const [targetStudent, setTargetStudent] = useState<Student | null>(null);
  const [tipoEncaminhamento, setTipoEncaminhamento] = useState(TIPOS_ENCAMINHAMENTO[0]);
  const [dataAtendimento, setDataAtendimento] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [descricao, setDescricao] = useState('');
  const [marcarResolvido, setMarcarResolvido] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const alertedStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .map((s) => {
        const activeCount = getEffectiveAlertCount(s.student_id);
        const studentOccs = occurrences.filter((o) => o.student_id === s.student_id);
        const byType = {
          LEVE: studentOccs.filter((o) => o.classificacao === 'LEVE').length,
          GRAVE: studentOccs.filter((o) => o.classificacao === 'GRAVE').length,
          INFRACIONAL: studentOccs.filter((o) => o.classificacao === 'INFRACIONAL').length,
          RELATO: studentOccs.filter((o) => o.classificacao === 'RELATO').length,
        };
        return {
          student: s,
          activeCount,
          totalCount: studentOccs.length,
          byType,
        };
      })
      .filter((item) => item.activeCount >= alertThreshold)
      .filter((item) =>
        !q
          ? true
          : item.student.nome_completo.toLowerCase().includes(q) ||
            item.student.turma.toLowerCase().includes(q)
      )
      .sort((a, b) => b.activeCount - a.activeCount);
  }, [students, occurrences, getEffectiveAlertCount, alertThreshold, search]);

  const sortedAuditLogs = useMemo(() => {
    return [...auditLogs].sort((a, b) => b.reset_at.localeCompare(a.reset_at));
  }, [auditLogs]);

  const handleOpenModal = (student: Student) => {
    setTargetStudent(student);
    setTipoEncaminhamento(TIPOS_ENCAMINHAMENTO[0]);
    setDataAtendimento(new Date().toISOString().slice(0, 10));
    setDescricao('');
    setMarcarResolvido(true);
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho e KPIs */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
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
                Estudantes que atingiram ou ultrapassaram o limiar de{' '}
                <strong>{alertThreshold} ocorrências</strong> no turno {turno} (
                {anoLetivo}).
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
              Todos os estudantes estão abaixo do limiar de {alertThreshold} registros
              ou já tiveram seus alertas encaminhados e resolvidos.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {alertedStudents.map(({ student, activeCount, totalCount, byType }) => (
              <div
                key={student.student_id}
                className="flex flex-col gap-4 rounded-xl border border-red-200 bg-[#F8FAFC] p-4 sm:flex-row sm:items-center sm:justify-between"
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
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#DC2626] px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
                        <AlertTriangle className="h-3 w-3" />
                        {activeCount} ativas (de {alertThreshold})
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#475569]">
                      {student.turma} · {student.turno} · Total histórico no ano:{' '}
                      {totalCount}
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
                  <button
                    type="button"
                    onClick={() => onOpenDossier(student)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50 whitespace-nowrap"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#F08A1D]" />
                    <span>Abrir Dossiê</span>
                  </button>

                  {canResolve && (
                    <button
                      type="button"
                      onClick={() => handleOpenModal(student)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#142240] whitespace-nowrap"
                    >
                      <UserCheck className="h-3.5 w-3.5 text-[#F08A1D]" />
                      <span>Registrar Encaminhamento / Resolver Alerta</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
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
                    {log.resolvido !== false && (
                      <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        Alerta Resolvido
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
                  · Contagem no momento do atendimento: {log.contagem_anterior}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal de Encaminhamento e Resolução */}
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
                  Registrar Encaminhamento / Resolver Alerta
                </h3>
                <p className="mt-1 text-xs text-[#475569]">
                  Estudante: <strong>{targetStudent.nome_completo}</strong> (
                  {targetStudent.turma}) · Ocorrências ativas:{' '}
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
                    onChange={(e) => setTipoEncaminhamento(e.target.value)}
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
                    Data do Atendimento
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
                  Responsável pelo Atendimento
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
                  Descrição Detalhada e Providências
                </label>
                <textarea
                  rows={4}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Descreva os encaminhamentos realizados, acordos com os responsáveis e medidas adotadas..."
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              <label className="flex items-start gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={marcarResolvido}
                  onChange={(e) => setMarcarResolvido(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#1C2F57]"
                />
                <span>
                  <strong>
                    Marcar alerta como resolvido e retirar estudante da lista ativa de
                    alertas
                  </strong>
                  <span className="block text-[11px] text-[#475569]">
                    O histórico completo de ocorrências permanece preservado no dossiê e
                    no Google Doc.
                  </span>
                </span>
              </label>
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
                disabled={descricao.trim().length < 5 || isSubmitting}
                onClick={async () => {
                  setIsSubmitting(true);
                  try {
                    await onResolveAlert({
                      student: targetStudent,
                      tipoEncaminhamento,
                      descricao: descricao.trim(),
                      dataAtendimento,
                      marcarResolvido,
                    });
                    setTargetStudent(null);
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                className="rounded-lg bg-[#1C2F57] px-4 py-2 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-50"
              >
                {isSubmitting ? 'Salvando no Drive...' : 'Confirmar Encaminhamento'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
