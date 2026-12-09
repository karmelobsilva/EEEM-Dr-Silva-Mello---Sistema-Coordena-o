import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AtrasoRecord,
  Student,
  Turno,
  UserPermissions,
  UserRole,
} from '../types/school';
import { formatDateBr } from '../lib/normalizers';
import { DrivePhoto } from './ui/DrivePhoto';
import { ConfirmDialog } from './ui/ConfirmDialog';

interface AtrasosModuleProps {
  anoLetivo: string;
  turno: Turno;
  onChangeTurno: (t: Turno) => void;
  accessToken: string | null;
  students: Student[];
  atrasos: AtrasoRecord[];
  userRole: UserRole;
  permissions: UserPermissions;
  onRegisterAtraso: (
    student: Student,
    date: string,
    observacao?: string
  ) => Promise<{ autoCreatedOccurrence: boolean }>;
  onDeleteAtraso: (atraso: AtrasoRecord) => Promise<void>;
  onOpenDossier: (student: Student) => void;
}

const MONTHS_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAYS_SHORT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export const AtrasosModule: React.FC<AtrasosModuleProps> = ({
  anoLetivo,
  turno,
  onChangeTurno,
  accessToken,
  students,
  atrasos,
  userRole,
  permissions,
  onRegisterAtraso,
  onDeleteAtraso,
  onOpenDossier,
}) => {
  const canRegister = userRole === 'ADMIN' || permissions.registrarAtrasos;
  const todayIso = getTodayIso();

  const [selectedTurma, setSelectedTurma] = useState<string>('TODAS');
  const [searchQuery, setSearchQuery] = useState('');

  // Bottom-sheet / Modal de lançamento de atraso para o estudante clicado
  const [activeStudent, setActiveStudent] = useState<Student | null>(null);
  const [delayDate, setDelayDate] = useState<string>(todayIso);
  const [delayObs, setDelayObs] = useState<string>('');
  const [calMonthDate, setCalMonthDate] = useState<string>(todayIso);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<{
    autoCreated: boolean;
    studentName: string;
    date: string;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AtrasoRecord | null>(null);

  // Agrupamento de atrasos por estudante
  const delaysByStudent = useMemo(() => {
    const map = new Map<string, AtrasoRecord[]>();
    for (const a of atrasos) {
      const list = map.get(a.student_id) || [];
      list.push(a);
      map.set(a.student_id, list);
    }
    return map;
  }, [atrasos]);

  // Turmas disponíveis no turno
  const turmas = useMemo(() => {
    const set = new Set(students.map((s) => s.turma));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [students]);

  // Estudantes agrupados por turma (respeitando filtro)
  const groupedByTurma = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = students
      .filter((s) => (selectedTurma === 'TODAS' ? true : s.turma === selectedTurma))
      .filter((s) =>
        !q
          ? true
          : s.nome_completo.toLowerCase().includes(q) ||
            s.turma.toLowerCase().includes(q) ||
            (s.id_seges || '').toLowerCase().includes(q)
      )
      .sort(
        (a, b) =>
          a.turma.localeCompare(b.turma, 'pt-BR') ||
          a.nome_completo.localeCompare(b.nome_completo, 'pt-BR')
      );

    const groups = new Map<string, Student[]>();
    for (const st of filtered) {
      const arr = groups.get(st.turma) || [];
      arr.push(st);
      groups.set(st.turma, arr);
    }
    return Array.from(groups.entries());
  }, [students, selectedTurma, searchQuery]);

  const activeStudentDelays = useMemo(() => {
    if (!activeStudent) return [];
    return (delaysByStudent.get(activeStudent.student_id) || [])
      .slice()
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [activeStudent, delaysByStudent]);

  const activeStudentPendingDelays = useMemo(
    () => activeStudentDelays.filter((d) => !d.convertido_em_ocorrencia_id),
    [activeStudentDelays]
  );

  const activeStudentLoggedDates = useMemo(
    () => new Set(activeStudentDelays.map((d) => d.data)),
    [activeStudentDelays]
  );

  // Calendário mensal do modal
  const [calYear, calMonth] = useMemo(() => {
    const [y, m] = calMonthDate.split('-').map(Number);
    return [y || 2026, (m || 1) - 1];
  }, [calMonthDate]);

  const monthCells = useMemo(() => {
    const firstWeekday = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: Array<{ day: number; iso: string } | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        iso: `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(
          2,
          '0'
        )}`,
      });
    }
    return cells;
  }, [calYear, calMonth]);

  const handleOpenStudentSheet = (st: Student) => {
    setActiveStudent(st);
    setDelayDate(todayIso);
    setCalMonthDate(todayIso);
    setDelayObs('');
    setLastFeedback(null);
  };

  const handleSubmitDelay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRegister || !activeStudent || !delayDate) return;
    setIsSubmitting(true);
    try {
      const res = await onRegisterAtraso(
        activeStudent,
        delayDate,
        delayObs.trim() || undefined
      );
      setLastFeedback({
        autoCreated: res.autoCreatedOccurrence,
        studentName: activeStudent.nome_completo,
        date: delayDate,
      });
      setDelayObs('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalPendingCycleCount = useMemo(
    () => atrasos.filter((a) => !a.convertido_em_ocorrencia_id).length,
    [atrasos]
  );
  const totalConvertedCount = useMemo(
    () => atrasos.filter((a) => Boolean(a.convertido_em_ocorrencia_id)).length,
    [atrasos]
  );

  return (
    <div className="space-y-4">
      {/* Cabeçalho Mobile-First Compacto */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F08A1D] text-white shrink-0">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-base font-bold text-[#1C2F57] sm:text-lg">
                Registro Rápido de Atrasos
              </h1>
              <p className="text-xs text-[#475569]">
                Toque na foto do estudante · A cada <strong>3 atrasos</strong> gera ocorrência no Art. 219, Inciso I
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-semibold tabular-nums">
            <span className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[#1C2F57]">
              Pendentes: {totalPendingCycleCount}
            </span>
            <span className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[#475569]">
              Convertidos: {totalConvertedCount}
            </span>
          </div>
        </div>

        {/* Controles grandes para toque (Mobile-First >= 44px) */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="flex items-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1 shrink-0">
            {(['Matutino', 'Integral'] as Turno[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setSelectedTurma('TODAS');
                  onChangeTurno(t);
                }}
                className={`min-h-[44px] flex-1 rounded-lg px-4 text-xs font-bold transition-colors sm:flex-initial ${
                  turno === t
                    ? 'bg-[#1C2F57] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar estudante por nome ou turma..."
              className="min-h-[44px] w-full rounded-xl border border-[#E2E8F0] pl-10 pr-3 text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
            />
          </div>
        </div>

        {/* Filtro horizontal de Turmas com alvo >= 44px */}
        {turmas.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedTurma('TODAS')}
              className={`min-h-[44px] shrink-0 rounded-xl px-4 text-xs font-bold transition-colors ${
                selectedTurma === 'TODAS'
                  ? 'bg-[#F08A1D] text-white'
                  : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
              }`}
            >
              Todas as Turmas ({students.length})
            </button>
            {turmas.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedTurma(t)}
                className={`min-h-[44px] shrink-0 rounded-xl px-4 text-xs font-bold transition-colors ${
                  selectedTurma === t
                    ? 'bg-[#F08A1D] text-white'
                    : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Grade de Turmas e Fotos dos Estudantes */}
      {groupedByTurma.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white py-12 text-center text-sm text-[#475569]">
          Nenhum estudante encontrado em {anoLetivo} ({turno}).
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByTurma.map(([turmaName, turmaStudents]) => (
            <section
              key={turmaName}
              className="rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5"
            >
              <div className="mb-3 flex items-center justify-between border-b border-[#E2E8F0] pb-2.5">
                <h2 className="font-display text-sm font-bold text-[#1C2F57] sm:text-base">
                  {turmaName}
                </h2>
                <span className="font-mono text-xs font-semibold text-[#475569] tabular-nums">
                  {turmaStudents.length} estudante(s)
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {turmaStudents.map((st) => {
                  const stDelays = delaysByStudent.get(st.student_id) || [];
                  const pendingCount = stDelays.filter(
                    (d) => !d.convertido_em_ocorrencia_id
                  ).length;

                  return (
                    <button
                      key={st.student_id}
                      type="button"
                      onClick={() => handleOpenStudentSheet(st)}
                      className={`group flex flex-col items-center rounded-xl border p-3 text-center transition-all active:scale-[0.98] ${
                        pendingCount >= 2
                          ? 'border-amber-300 bg-amber-50/50 hover:border-[#F08A1D]'
                          : 'border-[#E2E8F0] bg-[#F8FAFC]/60 hover:border-[#1C2F57] hover:bg-white'
                      }`}
                    >
                      <div className="relative">
                        <DrivePhoto
                          accessToken={accessToken}
                          driveFileId={st.foto_drive_id}
                          externalUrl={st.foto_url}
                          studentName={st.nome_completo}
                          className="h-24 w-20 rounded-xl shadow-xs sm:h-28 sm:w-24"
                          textClassName="font-display text-xl font-bold"
                        />
                        {pendingCount > 0 && (
                          <span
                            className={`absolute -right-2 -top-2 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold shadow-xs tabular-nums ${
                              pendingCount >= 2
                                ? 'bg-[#DC2626] text-white'
                                : 'bg-[#F08A1D] text-white'
                            }`}
                          >
                            {pendingCount}/3
                          </span>
                        )}
                      </div>

                      <p className="mt-2.5 line-clamp-2 text-xs font-bold leading-snug text-[#0F172A] group-hover:text-[#1C2F57]">
                        {st.nome_completo}
                      </p>
                      <span className="mt-1 font-mono text-[10px] text-[#475569] tabular-nums">
                        {stDelays.length > 0
                          ? `${stDelays.length} atraso(s) no ano`
                          : 'Sem atrasos'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Modal / Bottom Sheet Mobile-First para Lançamento de Data do Atraso */}
      {activeStudent && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#E2E8F0] bg-white shadow-2xl sm:rounded-2xl">
            {/* Cabeçalho do Sheet */}
            <div className="flex items-center justify-between gap-3 bg-[#1C2F57] px-5 py-4 text-white">
              <div className="flex items-center gap-3 min-w-0">
                <DrivePhoto
                  accessToken={accessToken}
                  driveFileId={activeStudent.foto_drive_id}
                  externalUrl={activeStudent.foto_url}
                  studentName={activeStudent.nome_completo}
                  className="h-12 w-10 rounded-lg shrink-0"
                  textClassName="text-sm font-bold"
                />
                <div className="min-w-0">
                  <h3 className="truncate font-display text-sm font-bold sm:text-base">
                    {activeStudent.nome_completo}
                  </h3>
                  <p className="text-xs text-slate-200">
                    {activeStudent.turma} · Ciclo atual:{' '}
                    <strong className="text-[#F08A1D]">
                      {activeStudentPendingDelays.length}/3 atrasos pendentes
                    </strong>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = activeStudent;
                    setActiveStudent(null);
                    onOpenDossier(target);
                  }}
                  title="Abrir Ficha Individual"
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
                >
                  <FileText className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveStudent(null)}
                  aria-label="Fechar"
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Corpo rolável */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {lastFeedback && (
                <div
                  role="status"
                  className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
                    lastFeedback.autoCreated
                      ? 'border-amber-300 bg-amber-50 text-amber-950'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-bold">
                      Atraso de {formatDateBr(lastFeedback.date)} registrado!
                    </p>
                    {lastFeedback.autoCreated && (
                      <p className="mt-0.5">
                        3 atrasos atingidos: ocorrência gerada automaticamente no{' '}
                        <strong>Art. 219, Inciso I</strong> e sincronizada com o Google Doc.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {activeStudentPendingDelays.length === 2 && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F08A1D]" />
                  <span>
                    Este é o <strong>3º atraso pendente</strong> de{' '}
                    {activeStudent.nome_completo}. Ao confirmar, o sistema gerará
                    automaticamente uma ocorrência leve no{' '}
                    <strong>Art. 219, Inciso I</strong> (<em>chegar atrasado às aulas</em>).
                  </span>
                </div>
              )}

              {!canRegister ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Seu perfil possui apenas permissão de consulta para atrasos.
                </div>
              ) : (
                <form onSubmit={handleSubmitDelay} className="space-y-4">
                  {/* Data manual + atalho Hoje */}
                  <div>
                    <label className="block text-xs font-bold text-[#1C2F57]">
                      Data do Atraso (entrada manual ou selecione no calendário)
                    </label>
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        type="date"
                        required
                        value={delayDate}
                        onChange={(e) => {
                          setDelayDate(e.target.value);
                          if (e.target.value) setCalMonthDate(e.target.value);
                        }}
                        className="min-h-[48px] flex-1 rounded-xl border border-[#E2E8F0] px-3.5 font-mono text-sm font-semibold text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setDelayDate(todayIso);
                          setCalMonthDate(todayIso);
                        }}
                        className="min-h-[48px] rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 text-xs font-bold text-[#1C2F57] hover:bg-slate-100"
                      >
                        Hoje
                      </button>
                    </div>
                  </div>

                  {/* Calendário visual interativo do mês */}
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1C2F57]">
                        <CalendarIcon className="h-4 w-4 text-[#F08A1D]" />
                        <span>
                          {MONTHS_PT[calMonth]} {calYear}
                        </span>
                      </span>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const prev = new Date(calYear, calMonth - 1, 1);
                            setCalMonthDate(
                              `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(
                                2,
                                '0'
                              )}-01`
                            );
                          }}
                          className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#1C2F57]"
                          aria-label="Mês anterior"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const nxt = new Date(calYear, calMonth + 1, 1);
                            setCalMonthDate(
                              `${nxt.getFullYear()}-${String(nxt.getMonth() + 1).padStart(
                                2,
                                '0'
                              )}-01`
                            );
                          }}
                          className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#1C2F57]"
                          aria-label="Próximo mês"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-[#475569]">
                      {WEEKDAYS_SHORT.map((w, i) => (
                        <div key={i} className="py-1">
                          {w}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-1">
                      {monthCells.map((cell, idx) => {
                        if (!cell) return <div key={`empty-${idx}`} className="h-11" />;
                        const isSelected = delayDate === cell.iso;
                        const isToday = todayIso === cell.iso;
                        const hasLogged = activeStudentLoggedDates.has(cell.iso);

                        return (
                          <button
                            key={cell.iso}
                            type="button"
                            onClick={() => setDelayDate(cell.iso)}
                            className={`relative flex h-11 items-center justify-center rounded-xl font-mono text-xs font-bold transition-colors ${
                              isSelected
                                ? 'bg-[#1C2F57] text-white'
                                : hasLogged
                                ? 'border border-amber-300 bg-amber-100 text-amber-950'
                                : isToday
                                ? 'border border-[#F08A1D] bg-white text-[#F08A1D]'
                                : 'bg-white text-[#0F172A] hover:bg-slate-100'
                            }`}
                          >
                            {cell.day}
                            {hasLogged && (
                              <span
                                className={`absolute bottom-1 h-1.5 w-1.5 rounded-full ${
                                  isSelected ? 'bg-[#F08A1D]' : 'bg-[#DC2626]'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <p className="text-[11px] text-[#475569]">
                      Dias com ponto vermelho indicam atrasos já lançados para este estudante.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#475569]">
                      Observação / Horário de chegada (opcional)
                    </label>
                    <input
                      type="text"
                      value={delayObs}
                      onChange={(e) => setDelayObs(e.target.value)}
                      placeholder="Ex.: Chegou às 07h25"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E2E8F0] px-3.5 text-sm text-[#0F172A]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting || !delayDate}
                    className="min-h-[48px] w-full rounded-xl bg-[#F08A1D] px-4 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#D97706] disabled:opacity-50"
                  >
                    {isSubmitting
                      ? 'Registrando atraso...'
                      : `Confirmar Atraso (${formatDateBr(delayDate)})`}
                  </button>
                </form>
              )}

              {/* Histórico de atrasos do estudante */}
              <div className="border-t border-[#E2E8F0] pt-4">
                <h4 className="text-xs font-bold uppercase tracking-wide text-[#475569]">
                  Histórico de Atrasos ({activeStudentDelays.length})
                </h4>

                {activeStudentDelays.length === 0 ? (
                  <p className="mt-2 text-xs text-[#475569]">
                    Nenhum atraso registrado para este estudante em {anoLetivo}.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {activeStudentDelays.map((item) => (
                      <li
                        key={item.atraso_id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-[#1C2F57] tabular-nums">
                              {formatDateBr(item.data)}
                            </span>
                            {item.convertido_em_ocorrencia_id ? (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                Convertido em Art. 219 I
                              </span>
                            ) : (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                No ciclo atual
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[11px] text-[#475569]">
                            {item.observacao ? `${item.observacao} · ` : ''}
                            Por: {item.registrado_por}
                          </p>
                        </div>

                        {canRegister && !item.convertido_em_ocorrencia_id && (
                          <button
                            type="button"
                            onClick={() => setPendingDelete(item)}
                            title="Remover lançamento de atraso"
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#DC2626] hover:bg-red-50 shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        variant="danger"
        title="Remover registro de atraso?"
        description="O atraso selecionado ainda não foi convertido em ocorrência e será removido de base_atrasos.json."
        details={
          pendingDelete
            ? [
                `Estudante: ${pendingDelete.student_name}`,
                `Data: ${formatDateBr(pendingDelete.data)}`,
              ]
            : undefined
        }
        confirmLabel="Remover Atraso"
        isProcessing={isSubmitting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          setIsSubmitting(true);
          try {
            await onDeleteAtraso(pendingDelete);
            setPendingDelete(null);
          } finally {
            setIsSubmitting(false);
          }
        }}
      />
    </div>
  );
};
