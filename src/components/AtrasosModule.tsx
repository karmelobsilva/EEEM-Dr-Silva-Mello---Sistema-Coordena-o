import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileText,
  History,
  Search,
  Square,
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
  atrasoThreshold?: number;
  userRole: UserRole;
  permissions: UserPermissions;
  onBatchRegisterAtrasos: (
    students: Student[],
    date: string,
    observacao?: string
  ) => Promise<{ savedCount: number; autoOccurrenceStudents: string[] }>;
  onDeleteAtraso: (atraso: AtrasoRecord) => Promise<void>;
  onOpenDossier: (student: Student) => void;
}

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
  atrasoThreshold = 3,
  userRole,
  permissions,
  onBatchRegisterAtrasos,
  onDeleteAtraso,
  onOpenDossier,
}) => {
  const safeThreshold = Math.max(1, Math.floor(atrasoThreshold || 3));
  const warnThreshold = Math.max(0, safeThreshold - 1);
  const canRegister = userRole === 'ADMIN' || permissions.registrarAtrasos;
  const canViewDossier =
    userRole === 'ADMIN' || permissions.visualizarFichaIndividual;
  const todayIso = getTodayIso();

  // Passo 1: Data única no topo (pré-preenchida com hoje) + filtros
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [batchObs, setBatchObs] = useState<string>('');
  const [selectedTurma, setSelectedTurma] = useState<string>('TODAS');
  const [searchQuery, setSearchQuery] = useState('');

  // Passo 2: Seleção múltipla nos cards
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Passo 3: Submissão em lote e feedback
  const [isSubmittingBatch, setIsSubmittingBatch] = useState(false);
  const [batchFeedback, setBatchFeedback] = useState<{
    date: string;
    savedCount: number;
    autoOccurrenceStudents: string[];
  } | null>(null);

  // Modal secundário apenas para consultar histórico e excluir atraso não convertido
  const [historyStudent, setHistoryStudent] = useState<Student | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AtrasoRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const delaysByStudent = useMemo(() => {
    const map = new Map<string, AtrasoRecord[]>();
    for (const a of atrasos) {
      const list = map.get(a.student_id) || [];
      list.push(a);
      map.set(a.student_id, list);
    }
    return map;
  }, [atrasos]);

  const studentsWithDelayOnSelectedDate = useMemo(() => {
    const set = new Set<string>();
    if (!selectedDate) return set;
    for (const a of atrasos) {
      if (a.data === selectedDate) {
        set.add(a.student_id);
      }
    }
    return set;
  }, [atrasos, selectedDate]);

  const turmas = useMemo(() => {
    const set = new Set(students.map((s) => s.turma));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students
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
  }, [students, selectedTurma, searchQuery]);

  const groupedByTurma = useMemo(() => {
    const groups = new Map<string, Student[]>();
    for (const st of filteredStudents) {
      const arr = groups.get(st.turma) || [];
      arr.push(st);
      groups.set(st.turma, arr);
    }
    return Array.from(groups.entries());
  }, [filteredStudents]);

  const selectedStudentsList = useMemo(
    () => students.filter((s) => selectedIds.has(s.student_id)),
    [students, selectedIds]
  );

  const studentsReachingThreshold = useMemo(() => {
    return selectedStudentsList.filter((st) => {
      const stDelays = delaysByStudent.get(st.student_id) || [];
      const pending = stDelays.filter((d) => !d.convertido_em_ocorrencia_id).length;
      return pending >= warnThreshold;
    });
  }, [selectedStudentsList, delaysByStudent, warnThreshold]);

  const historyStudentDelays = useMemo(() => {
    if (!historyStudent) return [];
    return (delaysByStudent.get(historyStudent.student_id) || [])
      .slice()
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [historyStudent, delaysByStudent]);

  const toggleStudentSelection = (studentId: string) => {
    if (!canRegister) return;
    const st = students.find((s) => s.student_id === studentId);
    if (!st || st.status === 'Transferido') return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }
      return next;
    });
  };

  const handleSelectVisible = () => {
    if (!canRegister) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const st of filteredStudents) {
        if (st.status === 'Transferido') continue;
        next.add(st.student_id);
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleConfirmBatch = async () => {
    if (!canRegister || selectedStudentsList.length === 0 || !selectedDate) return;
    setIsSubmittingBatch(true);
    try {
      const res = await onBatchRegisterAtrasos(
        selectedStudentsList,
        selectedDate,
        batchObs.trim() || undefined
      );
      setBatchFeedback({
        date: selectedDate,
        savedCount: res.savedCount,
        autoOccurrenceStudents: res.autoOccurrenceStudents,
      });
      setSelectedIds(new Set());
      setBatchObs('');
    } finally {
      setIsSubmittingBatch(false);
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
    <div className="space-y-4 pb-24">
      {/* Cabeçalho + Passo 1: Seletor Único de Data no Topo */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F08A1D] text-white shrink-0">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-base font-bold text-[#1C2F57] sm:text-lg">
                Registro Diário em Lote de Atrasos
              </h1>
              <p className="text-xs text-[#475569]">
                1º Escolha a data · 2º Selecione os alunos atrasados · 3º Confirme em lote ({safeThreshold}º atraso gera{' '}
                <strong>Art. 219, Inciso I</strong>)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs font-semibold tabular-nums">
            <span className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[#1C2F57]">
              Pendentes no ciclo: {totalPendingCycleCount}
            </span>
            <span className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[#475569]">
              Convertidos: {totalConvertedCount}
            </span>
          </div>
        </div>

        {/* Passo 1: Data do Atraso + Observação do lote */}
        <div className="rounded-xl border border-[#1C2F57]/20 bg-[#F8FAFC] p-3.5 sm:p-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-5">
              <label
                htmlFor="batch-delay-date"
                className="flex items-center gap-1.5 text-xs font-bold text-[#1C2F57]"
              >
                <CalendarIcon className="h-4 w-4 text-[#F08A1D]" />
                <span>Passo 1 · Data do Atraso</span>
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="batch-delay-date"
                  type="date"
                  required
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="min-h-[44px] flex-1 rounded-xl border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm font-bold text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayIso)}
                  className="min-h-[44px] rounded-xl border border-[#E2E8F0] bg-white px-4 text-xs font-bold text-[#1C2F57] hover:bg-slate-100"
                >
                  Hoje
                </button>
              </div>
            </div>

            <div className="lg:col-span-7">
              <label
                htmlFor="batch-delay-obs"
                className="block text-xs font-semibold text-[#475569]"
              >
                Observação / Horário de chegada para o lote (opcional)
              </label>
              <input
                id="batch-delay-obs"
                type="text"
                value={batchObs}
                onChange={(e) => setBatchObs(e.target.value)}
                placeholder="Ex.: Entrada após 07h20"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Feedback do último lote registrado */}
        {batchFeedback && (
          <div
            role="status"
            className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-xs ${
              batchFeedback.autoOccurrenceStudents.length > 0
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-bold">
                  {batchFeedback.savedCount} atraso(s) registrado(s) em{' '}
                  {formatDateBr(batchFeedback.date)}!
                </p>
                {batchFeedback.autoOccurrenceStudents.length > 0 && (
                  <p className="mt-0.5">
                    Ocorrência automática (<strong>Art. 219, Inciso I</strong>) e Google Doc atualizados para:{' '}
                    <strong>{batchFeedback.autoOccurrenceStudents.join(', ')}</strong>.
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setBatchFeedback(null)}
              className="rounded-lg p-1 hover:bg-black/5"
              aria-label="Fechar aviso"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {!canRegister && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
            Seu perfil possui apenas permissão de consulta para atrasos.
          </div>
        )}

        {/* Turno + Busca */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="flex items-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1 shrink-0">
            {(['Matutino', 'Integral'] as Turno[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setSelectedTurma('TODAS');
                  setSelectedIds(new Set());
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
              placeholder="Buscar estudante por nome, turma ou SEGES..."
              className="min-h-[44px] w-full rounded-xl border border-[#E2E8F0] pl-10 pr-3 text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
            />
          </div>
        </div>

        {/* Filtro horizontal de Turmas */}
        {turmas.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedTurma('TODAS')}
              className={`min-h-[42px] shrink-0 rounded-xl px-4 text-xs font-bold transition-colors ${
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
                className={`min-h-[42px] shrink-0 rounded-xl px-4 text-xs font-bold transition-colors ${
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

        {/* Barra de controle de seleção (Passo 2) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-3 py-1.5 font-bold text-white tabular-nums">
              <CheckSquare className="h-3.5 w-3.5 text-[#F08A1D]" />
              <span>{selectedIds.size} aluno(s) selecionado(s)</span>
            </span>
            {studentsReachingThreshold.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-950">
                <AlertTriangle className="h-3.5 w-3.5 text-[#F08A1D]" />
                <span>
                  {studentsReachingThreshold.length} atingirá(ão) o {safeThreshold}º atraso (Art. 219 I)
                </span>
              </span>
            )}
          </div>

          {canRegister && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectVisible}
                disabled={
                  filteredStudents.filter((s) => s.status !== 'Transferido').length === 0
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50 disabled:opacity-50"
              >
                <CheckSquare className="h-3.5 w-3.5" />
                <span>
                  Selecionar visíveis (
                  {filteredStudents.filter((s) => s.status !== 'Transferido').length})
                </span>
              </button>
              <button
                type="button"
                onClick={handleClearSelection}
                disabled={selectedIds.size === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569] hover:bg-slate-50 disabled:opacity-40"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Limpar seleção</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Passo 2: Grade de Turmas e Cards Multi-selecionáveis */}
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
                  const isSelected = selectedIds.has(st.student_id);
                  const alreadyLoggedToday = studentsWithDelayOnSelectedDate.has(
                    st.student_id
                  );

                  const isTransferred = st.status === 'Transferido';
                  const transferDateBr = st.data_transferencia
                    ? formatDateBr(st.data_transferencia)
                    : '';

                  return (
                    <div
                      key={st.student_id}
                      role="button"
                      tabIndex={isTransferred ? -1 : 0}
                      aria-pressed={!isTransferred && isSelected}
                      aria-disabled={isTransferred}
                      onClick={() => {
                        if (!isTransferred) toggleStudentSelection(st.student_id);
                      }}
                      onKeyDown={(e) => {
                        if (isTransferred) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleStudentSelection(st.student_id);
                        }
                      }}
                      className={`group relative flex flex-col items-center rounded-xl border-2 p-3 text-center transition-all select-none ${
                        isTransferred
                          ? 'cursor-not-allowed border-red-200 bg-red-50/50 opacity-85'
                          : isSelected
                          ? 'cursor-pointer border-[#1C2F57] bg-[#1C2F57]/5 shadow-md ring-2 ring-[#F08A1D]/50'
                          : pendingCount >= warnThreshold && warnThreshold > 0
                          ? 'cursor-pointer border-amber-300 bg-amber-50/40 hover:border-[#F08A1D]'
                          : 'cursor-pointer border-[#E2E8F0] bg-[#F8FAFC]/60 hover:border-[#1C2F57] hover:bg-white'
                      }`}
                    >
                      {/* Badge de seleção (canto superior esquerdo) */}
                      {!isTransferred && (
                        <span
                          className={`absolute left-2.5 top-2.5 z-10 flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                            isSelected
                              ? 'border-[#1C2F57] bg-[#1C2F57] text-white'
                              : 'border-[#CBD5E1] bg-white/90 text-transparent group-hover:border-[#1C2F57]'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      )}

                      <div className="relative mt-1">
                        <DrivePhoto
                          accessToken={accessToken}
                          driveFileId={st.foto_drive_id}
                          externalUrl={st.foto_url}
                          studentName={st.nome_completo}
                          className="h-24 w-20 rounded-xl shadow-xs sm:h-28 sm:w-24"
                          textClassName="font-display text-xl font-bold"
                        />
                        {!isTransferred && pendingCount > 0 && (
                          <span
                            className={`absolute -right-2 -top-2 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold shadow-xs tabular-nums ${
                              pendingCount >= warnThreshold && warnThreshold > 0
                                ? 'bg-[#DC2626] text-white'
                                : 'bg-[#F08A1D] text-white'
                            }`}
                          >
                            {pendingCount}/{safeThreshold}
                          </span>
                        )}
                      </div>

                      <p className="mt-2.5 line-clamp-2 text-xs font-bold leading-snug text-[#0F172A] group-hover:text-[#1C2F57]">
                        {st.nome_completo}
                      </p>

                      {isTransferred ? (
                        <div className="mt-1.5 flex flex-col items-center gap-1">
                          <span className="rounded-md bg-[#DC2626] px-2 py-0.5 text-[10px] font-bold text-white">
                            {transferDateBr
                              ? `TRANSFERIDO EM ${transferDateBr}`
                              : 'TRANSFERIDO'}
                          </span>
                          <span className="text-[10px] font-medium text-[#DC2626]">
                            Bloqueado para atrasos
                          </span>
                        </div>
                      ) : (
                        <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
                          <span className="font-mono text-[10px] text-[#475569] tabular-nums">
                            {stDelays.length > 0
                              ? `${stDelays.length} atraso(s)`
                              : 'Sem atrasos'}
                          </span>
                          {alreadyLoggedToday && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800">
                              Já lançado
                            </span>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setHistoryStudent(st);
                        }}
                        className="mt-2 inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#1C2F57] hover:bg-slate-100"
                      >
                        <History className="h-3 w-3 text-[#F08A1D]" />
                        <span>Histórico</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Passo 3: Barra Fixa Inferior de Confirmação em Lote */}
      {canRegister && selectedIds.size > 0 && (
        <div className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 rounded-2xl border border-[#1C2F57]/20 bg-[#1C2F57] px-4 py-3.5 text-white shadow-2xl sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-200">
                Data selecionada:{' '}
                <strong className="font-mono text-white">
                  {selectedDate ? formatDateBr(selectedDate) : '—'}
                </strong>
                {batchObs.trim() ? ` · "${batchObs.trim()}"` : ''}
              </p>
              <p className="truncate text-[11px] text-slate-300">
                {selectedStudentsList.map((s) => s.nome_completo).join(', ')}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleClearSelection}
                disabled={isSubmittingBatch}
                className="rounded-xl border border-white/25 px-3 py-2.5 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50"
              >
                Limpar
              </button>
              <button
                type="button"
                disabled={isSubmittingBatch || !selectedDate}
                onClick={handleConfirmBatch}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#F08A1D] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#D97706] disabled:opacity-50 sm:text-sm"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  {isSubmittingBatch
                    ? 'Registrando em lote...'
                    : `Registrar Atrasos na Data Selecionada (${selectedIds.size} ${
                        selectedIds.size === 1 ? 'aluno' : 'alunos'
                      })`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal apenas para consulta do Histórico de Atrasos e exclusão individual */}
      {historyStudent && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#E2E8F0] bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between gap-3 bg-[#1C2F57] px-5 py-4 text-white">
              <div className="flex items-center gap-3 min-w-0">
                <DrivePhoto
                  accessToken={accessToken}
                  driveFileId={historyStudent.foto_drive_id}
                  externalUrl={historyStudent.foto_url}
                  studentName={historyStudent.nome_completo}
                  className="h-12 w-10 rounded-lg shrink-0"
                  textClassName="text-sm font-bold"
                />
                <div className="min-w-0">
                  <h3 className="truncate font-display text-sm font-bold sm:text-base">
                    {historyStudent.nome_completo}
                  </h3>
                  <p className="text-xs text-slate-200">
                    {historyStudent.turma} ·{' '}
                    {historyStudent.status === 'Transferido' ? (
                      <span className="font-bold text-red-300">
                        Transferido
                        {historyStudent.data_transferencia
                          ? ` em ${formatDateBr(historyStudent.data_transferencia)}`
                          : ''}
                      </span>
                    ) : (
                      <>
                        Ciclo atual:{' '}
                        <strong className="text-[#F08A1D]">
                          {
                            historyStudentDelays.filter(
                              (d) => !d.convertido_em_ocorrencia_id
                            ).length
                          }
                          /{safeThreshold} atrasos pendentes
                        </strong>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {canViewDossier && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = historyStudent;
                      setHistoryStudent(null);
                      onOpenDossier(target);
                    }}
                    title="Abrir Ficha Individual"
                    className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
                  >
                    <FileText className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setHistoryStudent(null)}
                  aria-label="Fechar"
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              <h4 className="text-xs font-bold uppercase tracking-wide text-[#475569]">
                Histórico de Atrasos em {anoLetivo} ({historyStudentDelays.length})
              </h4>

              {historyStudentDelays.length === 0 ? (
                <p className="mt-3 text-xs text-[#475569]">
                  Nenhum atraso registrado para este estudante em {anoLetivo}.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {historyStudentDelays.map((item) => (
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
        isProcessing={isDeleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          setIsDeleting(true);
          try {
            await onDeleteAtraso(pendingDelete);
            setPendingDelete(null);
          } finally {
            setIsDeleting(false);
          }
        }}
      />
    </div>
  );
};
