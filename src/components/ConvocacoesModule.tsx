import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Gavel,
  History,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  AgendaTurno,
  ConvocacaoHistoricoTentativa,
  ConvocacaoRecord,
  ConvocacaoSetor,
  Student,
  Turno,
  UserPermissions,
  UserRole,
} from '../types/school';
import {
  formatDateBr,
  formatDateTimeBr,
  generateUuid,
  isStudentAdult,
} from '../lib/normalizers';
import { ConfirmDialog } from './ui/ConfirmDialog';

interface ConvocacoesModuleProps {
  anoLetivo: string;
  activeTurno: Turno;
  students: Student[];
  convocacoes: ConvocacaoRecord[];
  userDisplayName: string;
  userRole: UserRole;
  permissions: UserPermissions;
  preselectedStudentId?: string | null;
  onConsumePreselectedStudent?: () => void;
  onSaveConvocacoes: (next: ConvocacaoRecord[]) => Promise<void>;
  onConcludeConvocacao?: (record: ConvocacaoRecord) => Promise<void>;
  onForwardToConselhoTutelar?: (
    record: ConvocacaoRecord,
    observacao?: string
  ) => Promise<void>;
  onToggleConvocacaoAssinaturaMaiorIdade?: (
    record: ConvocacaoRecord,
    value: boolean
  ) => Promise<void>;
  onOpenDossierById: (studentId: string) => void;
}

const SETORES: ConvocacaoSetor[] = ['COORDENAÇÃO', 'PEDAGÓGICO', 'APIOE'];
const TURNOS_AGENDA: AgendaTurno[] = ['Matutino', 'Vespertino', 'Noturno'];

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

const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getNowHm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function addDaysIso(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function getSundayOfWeek(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const diff = dt.getDay();
  dt.setDate(dt.getDate() - diff);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function isAppointmentOverdue(c: ConvocacaoRecord, todayIso: string, nowHm: string): boolean {
  if (
    c.status === 'CONCLUIDA' ||
    c.status === 'ENCAMINHADA_CONSELHO_TUTELAR' ||
    c.status === 'SEM_RETORNO'
  ) {
    return false;
  }
  if (!c.dataAtendimento) return false;
  if (c.dataAtendimento < todayIso) return true;
  if (c.dataAtendimento === todayIso && c.horarioAtendimento) {
    return c.horarioAtendimento < nowHm;
  }
  return false;
}

const TURNO_STYLE: Record<
  AgendaTurno,
  { badge: string; border: string; headerBg: string; headerText: string; dot: string }
> = {
  Matutino: {
    badge: 'bg-[#1C2F57] text-white',
    border: 'border-[#1C2F57]/25',
    headerBg: 'bg-[#1C2F57]',
    headerText: 'text-white',
    dot: 'bg-[#1C2F57]',
  },
  Vespertino: {
    badge: 'bg-[#F08A1D] text-white',
    border: 'border-[#F08A1D]/35',
    headerBg: 'bg-[#F08A1D]',
    headerText: 'text-white',
    dot: 'bg-[#F08A1D]',
  },
  Noturno: {
    badge: 'bg-slate-700 text-white',
    border: 'border-slate-300',
    headerBg: 'bg-slate-700',
    headerText: 'text-white',
    dot: 'bg-slate-700',
  },
};

const SETOR_BADGE_STYLES: Record<ConvocacaoSetor, string> = {
  COORDENAÇÃO: 'border-blue-300 bg-blue-100 text-blue-900',
  PEDAGÓGICO: 'border-emerald-300 bg-emerald-100 text-emerald-900',
  APIOE: 'border-purple-300 bg-purple-100 text-purple-900',
};

export const ConvocacoesModule: React.FC<ConvocacoesModuleProps> = ({
  anoLetivo,
  activeTurno,
  students,
  convocacoes,
  userDisplayName,
  userRole,
  permissions,
  preselectedStudentId,
  onConsumePreselectedStudent,
  onSaveConvocacoes,
  onConcludeConvocacao,
  onForwardToConselhoTutelar,
  onToggleConvocacaoAssinaturaMaiorIdade,
  onOpenDossierById,
}) => {
  const canManage = userRole === 'ADMIN' || permissions.gerenciarConvocacoes;
  const canForwardConselho =
    userRole === 'ADMIN' || permissions.encaminharConselhoTutelar;
  const canViewDossier =
    userRole === 'ADMIN' || permissions.visualizarFichaIndividual;
  const todayIso = getTodayIso();
  const nowHm = getNowHm();

  // Formulário de nova convocação
  const [filterTurmaForm, setFilterTurmaForm] = useState('TODAS');
  const [studentQueryForm, setStudentQueryForm] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [dataConvocacao, setDataConvocacao] = useState(todayIso);
  const [setor, setSetor] = useState<ConvocacaoSetor>('COORDENAÇÃO');
  const [turnoAgenda, setTurnoAgenda] = useState<AgendaTurno>('Matutino');
  const [responsavelConvocado, setResponsavelConvocado] = useState('');
  const [dataAtendimentoForm, setDataAtendimentoForm] = useState('');
  const [horarioAtendimentoForm, setHorarioAtendimentoForm] = useState('');
  const [observacoesForm, setObservacoesForm] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Pré-seleção automática ao vir da Central de Alertas ("Reunião com responsáveis")
  React.useEffect(() => {
    if (!preselectedStudentId) return;
    const found = students.find((s) => s.student_id === preselectedStudentId);
    if (found) {
      setFilterTurmaForm('TODAS');
      setStudentQueryForm('');
      setSelectedStudentId(found.student_id);
      setResponsavelConvocado(found.filiacao?.mae || found.filiacao?.pai || '');
      setObservacoesForm((prev) =>
        prev || 'Reunião com responsáveis solicitada pela Central de Alertas.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    onConsumePreselectedStudent?.();
  }, [preselectedStudentId, students, onConsumePreselectedStudent]);

  // Edição inline de agendamento após criar ou ao reconvocar
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [scheduleDateDraft, setScheduleDateDraft] = useState('');
  const [scheduleTimeDraft, setScheduleTimeDraft] = useState('');
  const [scheduleTurnoDraft, setScheduleTurnoDraft] = useState<AgendaTurno>('Matutino');

  // Calendário interativo (Mês / Semana)
  const [calendarView, setCalendarView] = useState<'MES' | 'SEMANA'>('SEMANA');
  const [cursorDate, setCursorDate] = useState<string>(todayIso);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [calendarTurnoFilter, setCalendarTurnoFilter] = useState<'TODOS' | AgendaTurno>('TODOS');

  // Filtros da lista de cards
  const [statusFilter, setStatusFilter] = useState<
    | 'ATIVAS'
    | 'AGENDADA'
    | 'PENDENTE'
    | 'NAO_COMPARECEU'
    | 'SEM_RETORNO'
    | 'CONCLUIDA'
    | 'ENCAMINHADA_CONSELHO_TUTELAR'
    | 'TODAS'
  >('ATIVAS');
  const [setorFilter, setSetorFilter] = useState<'TODOS' | ConvocacaoSetor>('TODOS');
  const [listTurnoFilter, setListTurnoFilter] = useState<'TODOS' | AgendaTurno>('TODOS');
  const [listFilterTurma, setListFilterTurma] = useState<string>('TODAS');
  const [listDateFrom, setListDateFrom] = useState<string>('');
  const [listDateTo, setListDateTo] = useState<string>('');
  const [listSearch, setListSearch] = useState('');
  const [togglingAdultId, setTogglingAdultId] = useState<string | null>(null);

  // Histórico expandido, Conselho Tutelar & exclusão
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [pendingConselhoRecord, setPendingConselhoRecord] = useState<ConvocacaoRecord | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ConvocacaoRecord | null>(null);

  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    for (const st of students) map.set(st.student_id, st);
    return map;
  }, [students]);

  const turmas = useMemo(() => {
    const s = new Set(students.map((st) => st.turma));
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [students]);

  const formStudents = useMemo(() => {
    const q = studentQueryForm.trim().toLowerCase();
    return students
      .filter((s) => (filterTurmaForm === 'TODAS' ? true : s.turma === filterTurmaForm))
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
  }, [students, filterTurmaForm, studentQueryForm]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.student_id === selectedStudentId) || null,
    [students, selectedStudentId]
  );

  // Filiação suggestions for selected student
  const filiacaoSuggestions = useMemo(() => {
    if (!selectedStudent) return [];
    const list: Array<{ label: string; value: string }> = [];
    if (selectedStudent.filiacao?.mae?.trim()) {
      list.push({ label: 'Filiação 1 (Mãe)', value: selectedStudent.filiacao.mae.trim() });
    }
    if (selectedStudent.filiacao?.pai?.trim()) {
      list.push({ label: 'Filiação 2 (Pai)', value: selectedStudent.filiacao.pai.trim() });
    }
    return list;
  }, [selectedStudent]);

  const shiftConvocacoes = useMemo(() => {
    return convocacoes.filter(
      (c) =>
        (!c.student_turno || c.student_turno === activeTurno) &&
        (!c.ano_letivo || c.ano_letivo === anoLetivo)
    );
  }, [convocacoes, activeTurno, anoLetivo]);

  // Alertas de agendamentos atrasados
  const overdueConvocacoes = useMemo(() => {
    return shiftConvocacoes
      .filter((c) => isAppointmentOverdue(c, todayIso, nowHm))
      .sort((a, b) => (a.dataAtendimento || '').localeCompare(b.dataAtendimento || ''));
  }, [shiftConvocacoes, todayIso, nowHm]);

  // Criar nova convocação
  const handleCreateConvocacao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !selectedStudent || !responsavelConvocado.trim()) return;

    setIsSaving(true);
    try {
      const now = new Date().toISOString();
      const hasSchedule = Boolean(dataAtendimentoForm);
      const newRecord: ConvocacaoRecord = {
        id: generateUuid(),
        student_id: selectedStudent.student_id,
        student_name: selectedStudent.nome_completo,
        turma: selectedStudent.turma,
        student_turno: selectedStudent.turno,
        ano_letivo: anoLetivo,
        dataConvocacao,
        setor,
        turnoAgenda,
        responsavelConvocado: responsavelConvocado.trim(),
        dataAtendimento: dataAtendimentoForm || undefined,
        horarioAtendimento: horarioAtendimentoForm || undefined,
        numeroConvocacao: 1,
        status: hasSchedule ? 'AGENDADA' : 'PENDENTE',
        observacoes: observacoesForm.trim() || undefined,
        historicoTentativas: [],
        criadoPor: userDisplayName,
        created_at: now,
        updated_at: now,
      };

      const next = [newRecord, ...convocacoes];
      await onSaveConvocacoes(next);

      // Se criou sem data/horário de atendimento, abre edição imediata no card criado
      if (!hasSchedule) {
        setEditingScheduleId(newRecord.id);
        setScheduleDateDraft(todayIso);
        setScheduleTimeDraft('08:00');
        setScheduleTurnoDraft(turnoAgenda);
      }

      setSelectedStudentId('');
      setResponsavelConvocado('');
      setDataAtendimentoForm('');
      setHorarioAtendimentoForm('');
      setObservacoesForm('');
    } finally {
      setIsSaving(false);
    }
  };

  // Salvar Data e Horário de Atendimento no card
  const startEditingSchedule = (c: ConvocacaoRecord) => {
    setEditingScheduleId(c.id);
    setScheduleDateDraft(c.dataAtendimento || todayIso);
    setScheduleTimeDraft(c.horarioAtendimento || '08:00');
    setScheduleTurnoDraft(c.turnoAgenda);
  };

  const handleSaveSchedule = async (record: ConvocacaoRecord) => {
    if (!canManage || !scheduleDateDraft) return;
    setIsSaving(true);
    try {
      const now = new Date().toISOString();
      const next = convocacoes.map((c) =>
        c.id === record.id
          ? {
              ...c,
              dataAtendimento: scheduleDateDraft,
              horarioAtendimento: scheduleTimeDraft || undefined,
              turnoAgenda: scheduleTurnoDraft,
              status: 'AGENDADA' as const,
              updated_at: now,
            }
          : c
      );
      await onSaveConvocacoes(next);
      setEditingScheduleId(null);
    } finally {
      setIsSaving(false);
    }
  };

  // Marcar Atendimento Concluído (e dar baixa em eventual alerta ativo do estudante)
  const handleMarkConcluida = async (record: ConvocacaoRecord) => {
    if (!canManage) return;
    setIsSaving(true);
    try {
      const now = new Date().toISOString();
      const attempt: ConvocacaoHistoricoTentativa = {
        numero: record.numeroConvocacao,
        dataConvocacao: record.dataConvocacao,
        dataAtendimento: record.dataAtendimento,
        horarioAtendimento: record.horarioAtendimento,
        desfecho: 'CONCLUIDA',
        registradoPor: userDisplayName,
        registradoEm: now,
      };
      const updatedRecord: ConvocacaoRecord = {
        ...record,
        status: 'CONCLUIDA',
        historicoTentativas: [...(record.historicoTentativas || []), attempt],
        updated_at: now,
      };
      const next = convocacoes.map((c) => (c.id === record.id ? updatedRecord : c));
      await onSaveConvocacoes(next);
      if (onConcludeConvocacao) {
        await onConcludeConvocacao(updatedRecord);
      }
      if (editingScheduleId === record.id) setEditingScheduleId(null);
    } finally {
      setIsSaving(false);
    }
  };

  // Encaminhar convocação sem comparecimento/resposta ao Conselho Tutelar
  const handleConfirmForwardConselho = async (record: ConvocacaoRecord) => {
    if (!canForwardConselho) return;
    setIsSaving(true);
    try {
      const now = new Date().toISOString();
      const attempt: ConvocacaoHistoricoTentativa = {
        numero: record.numeroConvocacao,
        dataConvocacao: record.dataConvocacao,
        dataAtendimento: record.dataAtendimento,
        horarioAtendimento: record.horarioAtendimento,
        desfecho: 'CONSELHO_TUTELAR',
        registradoPor: userDisplayName,
        registradoEm: now,
        observacao: 'Encaminhado ao Conselho Tutelar por ausência de comparecimento/resposta.',
      };
      const updatedRecord: ConvocacaoRecord = {
        ...record,
        status: 'ENCAMINHADA_CONSELHO_TUTELAR',
        encaminhadoConselhoTutelarAt: now,
        historicoTentativas: [...(record.historicoTentativas || []), attempt],
        updated_at: now,
      };
      const next = convocacoes.map((c) => (c.id === record.id ? updatedRecord : c));
      await onSaveConvocacoes(next);
      if (onForwardToConselhoTutelar) {
        await onForwardToConselhoTutelar(updatedRecord);
      }
      if (editingScheduleId === record.id) setEditingScheduleId(null);
      setPendingConselhoRecord(null);
    } finally {
      setIsSaving(false);
    }
  };

  // Marcar Não Compareceu -> registra histórico e abre automaticamente convocação sequencial (2ª, 3ª...)
  const handleMarkNaoCompareceu = async (record: ConvocacaoRecord) => {
    if (!canManage) return;
    setIsSaving(true);
    try {
      const now = new Date().toISOString();
      const attempt: ConvocacaoHistoricoTentativa = {
        numero: record.numeroConvocacao,
        dataConvocacao: record.dataConvocacao,
        dataAtendimento: record.dataAtendimento,
        horarioAtendimento: record.horarioAtendimento,
        desfecho: 'NAO_COMPARECEU',
        registradoPor: userDisplayName,
        registradoEm: now,
      };
      const nextNumero = record.numeroConvocacao + 1;
      const next = convocacoes.map((c) =>
        c.id === record.id
          ? {
              ...c,
              numeroConvocacao: nextNumero,
              dataConvocacao: todayIso,
              dataAtendimento: undefined,
              horarioAtendimento: undefined,
              status: 'PENDENTE' as const,
              historicoTentativas: [...(c.historicoTentativas || []), attempt],
              updated_at: now,
            }
          : c
      );
      await onSaveConvocacoes(next);

      // Abre automaticamente o editor de agendamento para a próxima convocação sequencial
      setEditingScheduleId(record.id);
      setScheduleDateDraft(addDaysIso(todayIso, 1));
      setScheduleTimeDraft(record.horarioAtendimento || '08:00');
      setScheduleTurnoDraft(record.turnoAgenda);
    } finally {
      setIsSaving(false);
    }
  };

  // Marcar Sem Retorno do Responsável (alimenta indicador 4 das Estatísticas)
  const handleMarkSemRetorno = async (record: ConvocacaoRecord) => {
    if (!canManage) return;
    setIsSaving(true);
    try {
      const now = new Date().toISOString();
      const attempt: ConvocacaoHistoricoTentativa = {
        numero: record.numeroConvocacao,
        dataConvocacao: record.dataConvocacao,
        dataAtendimento: record.dataAtendimento,
        horarioAtendimento: record.horarioAtendimento,
        desfecho: 'SEM_RETORNO',
        registradoPor: userDisplayName,
        registradoEm: now,
        observacao: 'Sem retorno do responsável após tentativa de contato/convocação.',
      };
      const next = convocacoes.map((c) =>
        c.id === record.id
          ? {
              ...c,
              status: 'SEM_RETORNO' as const,
              semRetornoAt: now,
              historicoTentativas: [...(c.historicoTentativas || []), attempt],
              updated_at: now,
            }
          : c
      );
      await onSaveConvocacoes(next);
      if (editingScheduleId === record.id) setEditingScheduleId(null);
    } finally {
      setIsSaving(false);
    }
  };

  // Lista filtrada
  const filteredConvocacoes = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return shiftConvocacoes
      .filter((c) => {
        if (statusFilter === 'ATIVAS') {
          return c.status !== 'CONCLUIDA' && c.status !== 'ENCAMINHADA_CONSELHO_TUTELAR';
        }
        if (statusFilter === 'NAO_COMPARECEU') {
          return (
            c.status === 'NAO_COMPARECEU' ||
            (c.historicoTentativas || []).some((h) => h.desfecho === 'NAO_COMPARECEU')
          );
        }
        if (statusFilter === 'TODAS') return true;
        return c.status === statusFilter;
      })
      .filter((c) => (setorFilter === 'TODOS' ? true : c.setor === setorFilter))
      .filter((c) => (listTurnoFilter === 'TODOS' ? true : c.turnoAgenda === listTurnoFilter))
      .filter((c) => (listFilterTurma === 'TODAS' ? true : c.turma === listFilterTurma))
      .filter((c) => {
        if (!listDateFrom && !listDateTo) return true;
        const dates = [
          c.dataConvocacao?.slice(0, 10),
          c.dataAtendimento?.slice(0, 10),
          c.concluidoAt?.slice(0, 10),
        ].filter(Boolean) as string[];
        return dates.some(
          (d) => (!listDateFrom || d >= listDateFrom) && (!listDateTo || d <= listDateTo)
        );
      })
      .filter((c) => (selectedDay ? c.dataAtendimento === selectedDay : true))
      .filter((c) =>
        !q
          ? true
          : c.student_name.toLowerCase().includes(q) ||
            c.turma.toLowerCase().includes(q) ||
            c.responsavelConvocado.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const aClosed =
          a.status === 'CONCLUIDA' || a.status === 'ENCAMINHADA_CONSELHO_TUTELAR';
        const bClosed =
          b.status === 'CONCLUIDA' || b.status === 'ENCAMINHADA_CONSELHO_TUTELAR';
        const aOver = isAppointmentOverdue(a, todayIso, nowHm) ? 0 : 1;
        const bOver = isAppointmentOverdue(b, todayIso, nowHm) ? 0 : 1;
        if (aOver !== bOver) return aOver - bOver;
        if (aClosed && !bClosed) return 1;
        if (!aClosed && bClosed) return -1;
        return (a.dataAtendimento || '9999-99-99').localeCompare(
          b.dataAtendimento || '9999-99-99'
        );
      });
  }, [
    shiftConvocacoes,
    statusFilter,
    setorFilter,
    listTurnoFilter,
    listFilterTurma,
    listDateFrom,
    listDateTo,
    selectedDay,
    listSearch,
    todayIso,
    nowHm,
  ]);

  // Datas do calendário (Semana vs Mês)
  const scheduledRecords = useMemo(() => {
    return shiftConvocacoes.filter(
      (c) =>
        Boolean(c.dataAtendimento) &&
        (calendarTurnoFilter === 'TODOS' ? true : c.turnoAgenda === calendarTurnoFilter)
    );
  }, [shiftConvocacoes, calendarTurnoFilter]);

  const scheduledByDate = useMemo(() => {
    const map = new Map<string, ConvocacaoRecord[]>();
    for (const c of scheduledRecords) {
      if (!c.dataAtendimento) continue;
      const arr = map.get(c.dataAtendimento) || [];
      arr.push(c);
      map.set(c.dataAtendimento, arr);
    }
    for (const [k, list] of map.entries()) {
      map.set(
        k,
        list.sort((a, b) =>
          (a.horarioAtendimento || '99:99').localeCompare(b.horarioAtendimento || '99:99')
        )
      );
    }
    return map;
  }, [scheduledRecords]);

  // Dias da semana atual (Seg a Sáb + Dom ou Dom a Sáb)
  const weekDays = useMemo(() => {
    const sun = getSundayOfWeek(cursorDate);
    return Array.from({ length: 7 }, (_, i) => addDaysIso(sun, i));
  }, [cursorDate]);

  // Dias do mês atual
  const [cursorYear, cursorMonth] = useMemo(() => {
    const [y, m] = cursorDate.split('-').map(Number);
    return [y || 2026, (m || 1) - 1];
  }, [cursorDate]);

  const monthCells = useMemo(() => {
    const firstDay = new Date(cursorYear, cursorMonth, 1).getDay();
    const totalDays = new Date(cursorYear, cursorMonth + 1, 0).getDate();
    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) {
      cells.push({
        day: d,
        iso: `${cursorYear}-${String(cursorMonth + 1).padStart(2, '0')}-${String(d).padStart(
          2,
          '0'
        )}`,
      });
    }
    return cells;
  }, [cursorYear, cursorMonth]);

  const handleNavigateCalendar = (dir: -1 | 1) => {
    if (calendarView === 'SEMANA') {
      setCursorDate((prev) => addDaysIso(prev, dir * 7));
    } else {
      const nextDate = new Date(cursorYear, cursorMonth + dir, 1);
      setCursorDate(
        `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}-01`
      );
    }
  };

  const visibleTurnos: AgendaTurno[] =
    calendarTurnoFilter === 'TODOS' ? TURNOS_AGENDA : [calendarTurnoFilter];

  const activeFocusDay = selectedDay || cursorDate;
  const focusDayItems = scheduledByDate.get(activeFocusDay) || [];

  return (
    <div className="space-y-6">
      {/* 1. Painel de Alertas de Agendamentos Atrasados */}
      {overdueConvocacoes.length > 0 && (
        <section
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50/70 p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#DC2626] text-white shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-sm font-bold text-[#991B1B]">
                  Alertas de Agendamentos Atrasados ({overdueConvocacoes.length})
                </h2>
                <p className="text-xs text-red-800">
                  Atendimentos com data/horário ultrapassados e ainda não concluídos.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
            {overdueConvocacoes.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-2 rounded-lg border border-red-200 bg-white p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-[#DC2626]">
                        {item.numeroConvocacao}ª Convocação
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                          SETOR_BADGE_STYLES[item.setor]
                        }`}
                      >
                        {item.setor}
                      </span>
                    </div>
                    <p className="truncate text-xs font-bold text-[#0F172A]">
                      {item.student_name}
                    </p>
                    <p className="text-[11px] text-[#475569]">
                      {item.turma} · Turno {item.turnoAgenda} · Resp.: {item.responsavelConvocado}
                    </p>
                  </div>
                  {canViewDossier && (
                    <button
                      type="button"
                      onClick={() => onOpenDossierById(item.student_id)}
                      title="Abrir Ficha Individual do Estudante"
                      className="rounded-md border border-[#E2E8F0] p-1.5 text-[#1C2F57] hover:bg-slate-100 shrink-0"
                    >
                      <FileText className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-red-100 pt-2">
                  <span className="font-mono text-[11px] font-semibold text-[#DC2626] tabular-nums">
                    Previsto: {formatDateBr(item.dataAtendimento || '')}
                    {item.horarioAtendimento ? ` às ${item.horarioAtendimento}` : ''}
                  </span>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => startEditingSchedule(item)}
                      className="rounded-md bg-[#1C2F57] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#142240]"
                    >
                      Remarcar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2. Formulário de Nova Convocação */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-[#1C2F57] p-2 text-white">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-[#1C2F57]">
                Convocações e Agenda de Atendimento aos Responsáveis
              </h1>
              <p className="text-xs text-[#475569]">
                Registro centralizado no Google Drive · Turno ativo dos alunos: {activeTurno} ({anoLetivo})
              </p>
            </div>
          </div>
        </div>

        {!canManage ? (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            Seu perfil possui acesso apenas de visualização às convocações e agenda.
          </div>
        ) : (
          <form onSubmit={handleCreateConvocacao} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Filtrar Turma (opcional)
                </label>
                <select
                  value={filterTurmaForm}
                  onChange={(e) => setFilterTurmaForm(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                >
                  <option value="TODAS">Todas as turmas</option>
                  {turmas.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Buscar Estudante
                </label>
                <div className="relative mt-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={studentQueryForm}
                    onChange={(e) => setStudentQueryForm(e.target.value)}
                    placeholder="Nome ou SEGES..."
                    className="w-full rounded-lg border border-[#E2E8F0] pl-8 pr-3 py-2 text-xs text-[#0F172A]"
                  />
                </div>
              </div>

              <div className="md:col-span-6">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Estudante Convocado*
                </label>
                <select
                  required
                  value={selectedStudentId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedStudentId(id);
                    const found = students.find((s) => s.student_id === id);
                    if (found) {
                      setResponsavelConvocado(
                        found.filiacao?.mae || found.filiacao?.pai || ''
                      );
                    } else {
                      setResponsavelConvocado('');
                    }
                  }}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
                >
                  <option value="">
                    Selecione o estudante ({formStudents.length} disponível(is))...
                  </option>
                  {formStudents.map((s) => (
                    <option key={s.student_id} value={s.student_id}>
                      {s.nome_completo} — {s.turma} ({s.turno})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Data da Convocação*
                </label>
                <input
                  type="date"
                  required
                  value={dataConvocacao}
                  onChange={(e) => setDataConvocacao(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-xs text-[#0F172A]"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Setor Responsável*
                </label>
                <select
                  value={setor}
                  onChange={(e) => setSetor(e.target.value as ConvocacaoSetor)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#1C2F57]"
                >
                  {SETORES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Turno da Agenda*
                </label>
                <select
                  value={turnoAgenda}
                  onChange={(e) => setTurnoAgenda(e.target.value as AgendaTurno)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A]"
                >
                  {TURNOS_AGENDA.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-5">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Responsável Convocado*
                </label>
                <input
                  type="text"
                  required
                  value={responsavelConvocado}
                  onChange={(e) => setResponsavelConvocado(e.target.value)}
                  placeholder="Clique em uma filiação abaixo ou digite outro nome..."
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
                {selectedStudent && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {filiacaoSuggestions.length > 0 ? (
                      filiacaoSuggestions.map((sug) => (
                        <button
                          key={sug.label}
                          type="button"
                          onClick={() => setResponsavelConvocado(sug.value)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                            responsavelConvocado === sug.value
                              ? 'border-[#1C2F57] bg-[#1C2F57] text-white'
                              : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#1C2F57] hover:bg-slate-100'
                          }`}
                        >
                          {sug.label}: {sug.value}
                        </button>
                      ))
                    ) : (
                      <span className="text-[11px] text-[#475569]">
                        Sem filiação cadastrada para sugestão automática.
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 md:grid-cols-12">
              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-[#475569]">
                  Data do Atendimento (opcional agora)
                </label>
                <input
                  type="date"
                  value={dataAtendimentoForm}
                  onChange={(e) => setDataAtendimentoForm(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-xs text-[#0F172A]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#475569]">
                  Horário (opcional)
                </label>
                <input
                  type="time"
                  value={horarioAtendimentoForm}
                  onChange={(e) => setHorarioAtendimentoForm(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-xs text-[#0F172A]"
                />
              </div>

              <div className="md:col-span-5">
                <label className="block text-xs font-semibold text-[#475569]">
                  Motivo / Observação da Convocação
                </label>
                <input
                  type="text"
                  value={observacoesForm}
                  onChange={(e) => setObservacoesForm(e.target.value)}
                  placeholder="Ex.: Reincidência disciplinar, acompanhamento pedagógico..."
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              <div className="flex items-end md:col-span-2">
                <button
                  type="submit"
                  disabled={isSaving || !selectedStudentId || !responsavelConvocado.trim()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#F08A1D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D97706] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>{isSaving ? 'Salvando...' : 'Criar Convocação'}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* 3. Calendário Interativo (Mês / Semana) separado visualmente por Turno */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-5">
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2.5">
            <CalendarIcon className="h-5 w-5 text-[#1C2F57]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#1C2F57]">
                Agenda Visual de Atendimentos por Turno
              </h2>
              <p className="text-xs text-[#475569]">
                Matutino, Vespertino e Noturno separados visualmente · Clique em um dia para filtrar
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Filtro de Turno */}
            <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
              {(['TODOS', ...TURNOS_AGENDA] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCalendarTurnoFilter(t)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    calendarTurnoFilter === t
                      ? 'bg-[#1C2F57] text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {t === 'TODOS' ? 'Todos Turnos' : t}
                </button>
              ))}
            </div>

            {/* Alternância Mês / Semana */}
            <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
              <button
                type="button"
                onClick={() => setCalendarView('SEMANA')}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  calendarView === 'SEMANA'
                    ? 'bg-[#F08A1D] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Semana
              </button>
              <button
                type="button"
                onClick={() => setCalendarView('MES')}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  calendarView === 'MES'
                    ? 'bg-[#F08A1D] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Mês
              </button>
            </div>

            {/* Navegação de período */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleNavigateCalendar(-1)}
                className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#1C2F57] hover:bg-slate-50"
                aria-label="Período anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCursorDate(todayIso);
                  setSelectedDay(null);
                }}
                className="rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50"
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={() => handleNavigateCalendar(1)}
                className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#1C2F57] hover:bg-slate-50"
                aria-label="Próximo período"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Visualização SEMANA — Faixas separadas por Turno */}
        {calendarView === 'SEMANA' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-[#475569]">
              <span className="font-semibold text-[#1C2F57]">
                Semana de {formatDateBr(weekDays[0])} a {formatDateBr(weekDays[6])}
              </span>
              {selectedDay && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#F08A1D] hover:underline"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Limpar filtro do dia ({formatDateBr(selectedDay)})</span>
                </button>
              )}
            </div>

            {visibleTurnos.map((t) => {
              const style = TURNO_STYLE[t];
              return (
                <div
                  key={t}
                  className={`overflow-hidden rounded-xl border ${style.border}`}
                >
                  <div
                    className={`flex items-center justify-between px-4 py-2 ${style.headerBg} ${style.headerText}`}
                  >
                    <span className="text-xs font-bold uppercase tracking-wider">
                      Agenda {t}
                    </span>
                    <span className="font-mono text-[11px] opacity-90">
                      {
                        weekDays.reduce(
                          (acc, d) =>
                            acc +
                            (scheduledByDate.get(d)?.filter((i) => i.turnoAgenda === t)
                              .length || 0),
                          0
                        )
                      }{' '}
                      atendimento(s) na semana
                    </span>
                  </div>

                  <div className="grid grid-cols-2 divide-y divide-[#E2E8F0] sm:grid-cols-4 md:grid-cols-7 md:divide-x md:divide-y-0">
                    {weekDays.map((iso, idx) => {
                      const items = (scheduledByDate.get(iso) || []).filter(
                        (i) => i.turnoAgenda === t
                      );
                      const isToday = iso === todayIso;
                      const isSel = selectedDay === iso;

                      return (
                        <div
                          key={iso}
                          onClick={() => setSelectedDay(isSel ? null : iso)}
                          className={`min-h-[108px] cursor-pointer p-2.5 transition-colors ${
                            isSel
                              ? 'bg-amber-50/70'
                              : isToday
                              ? 'bg-slate-50'
                              : 'bg-white hover:bg-slate-50/70'
                          }`}
                        >
                          <div className="mb-1.5 flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-[#475569]">
                              {WEEKDAYS_PT[idx]}
                            </span>
                            <span
                              className={`font-mono text-[11px] font-bold tabular-nums ${
                                isToday
                                  ? 'rounded bg-[#F08A1D] px-1.5 py-0.5 text-white'
                                  : 'text-[#1C2F57]'
                              }`}
                            >
                              {iso.slice(8, 10)}/{iso.slice(5, 7)}
                            </span>
                          </div>

                          <div className="space-y-1.5">
                            {items.length === 0 ? (
                              <p className="text-[10px] text-slate-300">—</p>
                            ) : (
                              items.map((ev) => {
                                const over = isAppointmentOverdue(ev, todayIso, nowHm);
                                return (
                                  <div
                                    key={ev.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (canViewDossier) {
                                        onOpenDossierById(ev.student_id);
                                      }
                                    }}
                                    className={`rounded-md border p-1.5 text-[10px] leading-tight transition-colors ${
                                      ev.status === 'CONCLUIDA'
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                        : over
                                        ? 'border-red-300 bg-red-50 text-red-900'
                                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:border-[#1C2F57]'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1 font-mono font-bold">
                                      <span>{ev.horarioAtendimento || '--:--'}</span>
                                      <span>{ev.numeroConvocacao}ª</span>
                                    </div>
                                    <p className="truncate font-semibold">{ev.student_name}</p>
                                    <span
                                      className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                                        SETOR_BADGE_STYLES[ev.setor]
                                      }`}
                                    >
                                      {ev.setor}
                                    </span>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Visualização MÊS + Painéis separados por Turno para o dia selecionado */
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#1C2F57]">
                {MONTHS_PT[cursorMonth]} de {cursorYear}
              </h3>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#475569]">
                {TURNOS_AGENDA.map((t) => (
                  <span key={t} className="inline-flex items-center gap-1.5">
                    <span className={`h-2.5 w-2.5 rounded-full ${TURNO_STYLE[t].dot}`} />
                    {t}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-[#475569]">
              {WEEKDAYS_PT.map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {monthCells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} className="min-h-[78px] rounded-lg bg-slate-50/60" />;
                }
                const dayItems = scheduledByDate.get(cell.iso) || [];
                const isSelected = activeFocusDay === cell.iso;
                const isToday = cell.iso === todayIso;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() =>
                      setSelectedDay(selectedDay === cell.iso ? null : cell.iso)
                    }
                    className={`flex min-h-[78px] flex-col items-start rounded-lg border p-2 text-left transition-colors ${
                      isSelected
                        ? 'border-[#1C2F57] bg-[#1C2F57]/5'
                        : isToday
                        ? 'border-[#F08A1D] bg-amber-50/40'
                        : 'border-[#E2E8F0] bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        isToday ? 'text-[#F08A1D]' : 'text-[#0F172A]'
                      }`}
                    >
                      {cell.day}
                    </span>

                    <div className="mt-1 w-full space-y-1">
                      {TURNOS_AGENDA.map((t) => {
                        const count = dayItems.filter((i) => i.turnoAgenda === t).length;
                        if (count === 0) return null;
                        return (
                          <div
                            key={t}
                            className={`flex items-center justify-between rounded px-1.5 py-0.5 text-[10px] font-semibold ${TURNO_STYLE[t].badge}`}
                          >
                            <span>{t.slice(0, 3)}</span>
                            <span className="font-mono tabular-nums">{count}</span>
                          </div>
                        );
                      })}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Detalhe separado por Turno do dia selecionado */}
            <div className="border-t border-[#E2E8F0] pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[#1C2F57]">
                  Agendamentos em {formatDateBr(activeFocusDay)} ({focusDayItems.length})
                </p>
                {selectedDay && (
                  <button
                    type="button"
                    onClick={() => setSelectedDay(null)}
                    className="text-xs font-semibold text-[#F08A1D] hover:underline"
                  >
                    Mostrar todos os dias na lista abaixo
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {visibleTurnos.map((t) => {
                  const items = focusDayItems.filter((i) => i.turnoAgenda === t);
                  const style = TURNO_STYLE[t];
                  return (
                    <div
                      key={t}
                      className={`overflow-hidden rounded-xl border ${style.border} bg-[#F8FAFC]`}
                    >
                      <div
                        className={`px-3.5 py-2 text-xs font-bold ${style.headerBg} ${style.headerText}`}
                      >
                        Turno {t} ({items.length})
                      </div>
                      <div className="p-3 space-y-2">
                        {items.length === 0 ? (
                          <p className="text-xs text-[#475569]">Nenhum atendimento.</p>
                        ) : (
                          items.map((ev) => (
                            <div
                              key={ev.id}
                              className="flex items-start justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white p-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-mono text-[11px] font-bold text-[#1C2F57]">
                                  {ev.horarioAtendimento || 'Sem horário'} · {ev.numeroConvocacao}ª Conv.
                                </p>
                                <p className="truncate font-semibold text-[#0F172A]">
                                  {ev.student_name}
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#475569]">
                                  <span
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                      SETOR_BADGE_STYLES[ev.setor]
                                    }`}
                                  >
                                    {ev.setor}
                                  </span>
                                  <span className="truncate">{ev.responsavelConvocado}</span>
                                </div>
                              </div>
                              {canViewDossier && (
                                <button
                                  type="button"
                                  onClick={() => onOpenDossierById(ev.student_id)}
                                  title="Abrir Ficha Individual"
                                  className="rounded-md border border-[#E2E8F0] p-1.5 text-[#1C2F57] hover:bg-slate-100 shrink-0"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. Lista e Gestão de Convocações (Agendamento + Comparecimento + Reconvocação) */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Painel de Convocações ({filteredConvocacoes.length})
            </h2>
            <p className="text-xs text-[#475569]">
              Agende horários, registre comparecimento ou abra convocações sequenciais automáticas.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="font-semibold text-[#475569]">Setores:</span>
              {SETORES.map((s) => (
                <span
                  key={s}
                  className={`rounded border px-2 py-0.5 text-[10px] font-bold ${SETOR_BADGE_STYLES[s]}`}
                >
                  {s}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'ATIVAS', label: 'Em Aberto' },
                { id: 'AGENDADA', label: 'Agendadas' },
                { id: 'PENDENTE', label: 'Pendente' },
                { id: 'NAO_COMPARECEU', label: 'Não Compareceu' },
                { id: 'SEM_RETORNO', label: 'Sem Retorno' },
                { id: 'CONCLUIDA', label: 'Concluído' },
                { id: 'ENCAMINHADA_CONSELHO_TUTELAR', label: 'Conselho Tutelar' },
                { id: 'TODAS', label: 'Todas' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-[#1C2F57] text-white'
                    : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <div>
            <label className="block text-[10px] font-semibold text-[#475569] mb-1">
              Data Inicial
            </label>
            <input
              type="date"
              value={listDateFrom}
              onChange={(e) => setListDateFrom(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs"
            />
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[#475569] mb-1">
              Data Final
            </label>
            <input
              type="date"
              value={listDateTo}
              onChange={(e) => setListDateTo(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs"
            />
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[#475569] mb-1">
              Turma
            </label>
            <select
              value={listFilterTurma}
              onChange={(e) => setListFilterTurma(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="TODAS">Todas as turmas</option>
              {turmas.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[#475569] mb-1">
              Setor
            </label>
            <select
              value={setorFilter}
              onChange={(e) => setSetorFilter(e.target.value as 'TODOS' | ConvocacaoSetor)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="TODOS">Todos os setores</option>
              {SETORES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[#475569] mb-1">
              Turno Agenda
            </label>
            <select
              value={listTurnoFilter}
              onChange={(e) => setListTurnoFilter(e.target.value as 'TODOS' | AgendaTurno)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="TODOS">Todos os turnos</option>
              {TURNOS_AGENDA.map((t) => (
                <option key={t} value={t}>
                  Turno {t}
                </option>
              ))}
            </select>
          </div>

          <div className="relative flex-1 min-w-[200px]">
            <label className="block text-[10px] font-semibold text-[#475569] mb-1">
              Nome do Estudante / Responsável
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                placeholder="Buscar estudante ou responsável..."
                className="w-full rounded-lg border border-[#E2E8F0] pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>

          {(listDateFrom || listDateTo || listFilterTurma !== 'TODAS' || setorFilter !== 'TODOS' || listTurnoFilter !== 'TODOS' || listSearch) && (
            <button
              type="button"
              onClick={() => {
                setListDateFrom('');
                setListDateTo('');
                setListFilterTurma('TODAS');
                setSetorFilter('TODOS');
                setListTurnoFilter('TODOS');
                setListSearch('');
              }}
              className="rounded-lg border border-[#E2E8F0] bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
            >
              Limpar filtros
            </button>
          )}
        </div>

        {filteredConvocacoes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] py-10 text-center text-sm text-[#475569]">
            Nenhuma convocação encontrada para os filtros selecionados.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredConvocacoes.map((c) => {
              const over = isAppointmentOverdue(c, todayIso, nowHm);
              const isEditing = editingScheduleId === c.id;
              const historyExpanded = Boolean(expandedHistoryIds[c.id]);

              return (
                <article
                  key={c.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    over
                      ? 'border-red-300 bg-red-50/40'
                      : c.status === 'CONCLUIDA'
                      ? 'border-emerald-200 bg-emerald-50/20'
                      : 'border-[#E2E8F0] bg-white'
                  }`}
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#1C2F57] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                          {c.numeroConvocacao}ª Convocação
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            TURNO_STYLE[c.turnoAgenda].badge
                          }`}
                        >
                          {c.turnoAgenda}
                        </span>
                        <span
                          className={`rounded-md border px-2.5 py-0.5 text-[11px] font-bold ${
                            SETOR_BADGE_STYLES[c.setor]
                          }`}
                        >
                          {c.setor}
                        </span>
                        {c.status === 'CONCLUIDA' ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            Atendimento Concluído
                          </span>
                        ) : c.status === 'ENCAMINHADA_CONSELHO_TUTELAR' ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#1C2F57] px-2 py-0.5 text-[11px] font-bold text-white">
                            <Gavel className="h-3 w-3 text-[#F08A1D]" />
                            Encaminhado ao Conselho Tutelar
                          </span>
                        ) : c.status === 'SEM_RETORNO' ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-orange-300 bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-800">
                            <AlertTriangle className="h-3 w-3" />
                            Sem Retorno do Responsável
                          </span>
                        ) : over ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-red-100 px-2 py-0.5 text-[11px] font-bold text-[#DC2626]">
                            <AlertTriangle className="h-3 w-3" />
                            Agendamento Atrasado
                          </span>
                        ) : c.status === 'AGENDADA' ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            <Clock className="h-3 w-3" />
                            Agendada
                          </span>
                        ) : (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-[#475569]">
                            Aguardando Agendamento
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold text-[#0F172A]">
                          {c.student_name}
                        </h3>
                        <span className="text-xs font-medium text-[#475569]">
                          · {c.turma} ({c.student_turno})
                        </span>
                        {canViewDossier && (
                          <button
                            type="button"
                            onClick={() => onOpenDossierById(c.student_id)}
                            title="Abrir Ficha Individual do Estudante"
                            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-semibold text-[#1C2F57] hover:bg-slate-100"
                          >
                            <FileText className="h-3 w-3 text-[#F08A1D]" />
                            <span>Ficha Individual</span>
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569]">
                        <span>
                          <strong className="text-[#0F172A]">Convocado:</strong>{' '}
                          {c.responsavelConvocado}
                        </span>
                        <span>
                          <strong className="text-[#0F172A]">Emitida em:</strong>{' '}
                          {formatDateBr(c.dataConvocacao)}
                        </span>
                        {c.dataAtendimento && (
                          <span className={over ? 'font-bold text-[#DC2626]' : 'text-[#1C2F57] font-semibold'}>
                            Atendimento: {formatDateBr(c.dataAtendimento)}
                            {c.horarioAtendimento ? ` às ${c.horarioAtendimento}` : ''}
                          </span>
                        )}
                      </div>

                      {c.observacoes && (
                        <p className="text-xs text-[#475569]">
                          <strong className="text-[#0F172A]">Motivo:</strong> {c.observacoes}
                        </p>
                      )}
                    </div>

                    {/* Ações do card */}
                    {(canManage || canForwardConselho) && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {c.status !== 'CONCLUIDA' &&
                          c.status !== 'ENCAMINHADA_CONSELHO_TUTELAR' && (
                            <>
                              {canManage && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      isEditing
                                        ? setEditingScheduleId(null)
                                        : startEditingSchedule(c)
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50"
                                  >
                                    <CalendarClock className="h-3.5 w-3.5 text-[#F08A1D]" />
                                    <span>
                                      {c.dataAtendimento
                                        ? 'Editar Data / Horário'
                                        : 'Agendar Atendimento'}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => handleMarkConcluida(c)}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <UserCheck className="h-3.5 w-3.5" />
                                    <span>Atendimento Concluído</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => handleMarkNaoCompareceu(c)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-red-100 disabled:opacity-50"
                                  >
                                    <UserX className="h-3.5 w-3.5" />
                                    <span>Não Compareceu</span>
                                  </button>

                                  {c.status !== 'SEM_RETORNO' && (
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() => handleMarkSemRetorno(c)}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-100 disabled:opacity-50"
                                    >
                                      <AlertTriangle className="h-3.5 w-3.5" />
                                      <span>Sem Retorno do Responsável</span>
                                    </button>
                                  )}
                                </>
                              )}

                              {canForwardConselho && (
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => setPendingConselhoRecord(c)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1C2F57]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#1C2F57] hover:bg-[#1C2F57]/5 disabled:opacity-50"
                                >
                                  <Gavel className="h-3.5 w-3.5 text-[#F08A1D]" />
                                  <span>Encaminhar ao Conselho Tutelar</span>
                                </button>
                              )}
                            </>
                          )}

                        {canManage && (
                          <button
                            type="button"
                            onClick={() => setPendingDelete(c)}
                            title="Excluir convocação"
                            className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#DC2626] hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Editor inline de Data e Horário do Atendimento */}
                  {isEditing && (
                    <div className="mt-3 flex flex-wrap items-end gap-3 rounded-lg border border-[#1C2F57]/25 bg-[#F8FAFC] p-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#1C2F57]">
                          Data do Atendimento ({c.numeroConvocacao}ª Convocação)
                        </label>
                        <input
                          type="date"
                          value={scheduleDateDraft}
                          onChange={(e) => setScheduleDateDraft(e.target.value)}
                          className="mt-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#1C2F57]">
                          Horário
                        </label>
                        <input
                          type="time"
                          value={scheduleTimeDraft}
                          onChange={(e) => setScheduleTimeDraft(e.target.value)}
                          className="mt-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#1C2F57]">
                          Turno da Agenda
                        </label>
                        <select
                          value={scheduleTurnoDraft}
                          onChange={(e) =>
                            setScheduleTurnoDraft(e.target.value as AgendaTurno)
                          }
                          className="mt-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold"
                        >
                          {TURNOS_AGENDA.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        disabled={isSaving || !scheduleDateDraft}
                        onClick={() => handleSaveSchedule(c)}
                        className="rounded-lg bg-[#1C2F57] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-50"
                      >
                        Salvar Agendamento
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingScheduleId(null)}
                        className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#475569]"
                      >
                        Cancelar
                      </button>
                    </div>
                  )}

                  {/* Regra condicional 18+: Assinatura pelo próprio estudante maior de idade */}
                  {isStudentAdult(studentById.get(c.student_id)?.data_nascimento) && (
                    <label className="mt-3 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2 text-xs text-[#0F172A] cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canManage || togglingAdultId === c.id}
                        checked={Boolean(c.assinado_proprio_estudante)}
                        onChange={async (e) => {
                          const nextVal = e.target.checked;
                          setTogglingAdultId(c.id);
                          try {
                            if (onToggleConvocacaoAssinaturaMaiorIdade) {
                              await onToggleConvocacaoAssinaturaMaiorIdade(c, nextVal);
                            } else {
                              const nextList = convocacoes.map((item) =>
                                item.id === c.id
                                  ? {
                                      ...item,
                                      assinado_proprio_estudante: nextVal || undefined,
                                      updated_at: new Date().toISOString(),
                                    }
                                  : item
                              );
                              await onSaveConvocacoes(nextList);
                            }
                          } finally {
                            setTogglingAdultId(null);
                          }
                        }}
                        className="mt-0.5 h-3.5 w-3.5 accent-[#1C2F57] shrink-0"
                      />
                      <span>
                        <strong className="text-[#1C2F57]">
                          O próprio estudante (maior de 18 anos) assinou os termos devido ao não comparecimento do responsável
                        </strong>
                      </span>
                    </label>
                  )}

                  {/* Histórico de tentativas anteriores (Reconvocações) */}
                  {c.historicoTentativas && c.historicoTentativas.length > 0 && (
                    <div className="mt-3 border-t border-[#E2E8F0] pt-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedHistoryIds((prev) => ({
                            ...prev,
                            [c.id]: !prev[c.id],
                          }))
                        }
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1C2F57] hover:underline"
                      >
                        <History className="h-3.5 w-3.5 text-[#F08A1D]" />
                        <span>
                          {historyExpanded ? 'Ocultar' : 'Ver'} histórico de tentativas (
                          {c.historicoTentativas.length})
                        </span>
                      </button>

                      {historyExpanded && (
                        <ul className="mt-2 space-y-1.5 rounded-lg bg-[#F8FAFC] p-3 text-[11px] text-[#475569]">
                          {c.historicoTentativas.map((h, i) => (
                            <li
                              key={i}
                              className="flex flex-wrap items-center justify-between gap-2"
                            >
                              <span>
                                <strong className="text-[#0F172A]">
                                  {h.numero}ª Convocação:
                                </strong>{' '}
                                {h.desfecho === 'CONCLUIDA'
                                  ? 'Atendimento Concluído'
                                  : h.desfecho === 'CONSELHO_TUTELAR'
                                  ? 'Encaminhado ao Conselho Tutelar'
                                  : h.desfecho === 'SEM_RETORNO'
                                  ? 'Sem Retorno do Responsável'
                                  : 'Não Compareceu'}{' '}
                                {h.dataAtendimento
                                  ? `(previsto para ${formatDateBr(h.dataAtendimento)}${
                                      h.horarioAtendimento
                                        ? ` às ${h.horarioAtendimento}`
                                        : ''
                                    })`
                                  : ''}
                              </span>
                              <span className="font-mono text-[10px]">
                                {h.registradoPor} · {formatDateTimeBr(h.registradoEm)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingConselhoRecord)}
        variant="danger"
        title="Encaminhar estudante ao Conselho Tutelar?"
        description="Esta convocação será encerrada, eventual alerta ativo do estudante será concluído e o caso será contabilizado nas Estatísticas."
        details={
          pendingConselhoRecord
            ? [
                `Estudante: ${pendingConselhoRecord.student_name}`,
                `Turma: ${pendingConselhoRecord.turma} (${pendingConselhoRecord.student_turno})`,
                `${pendingConselhoRecord.numeroConvocacao}ª Convocação · Setor ${pendingConselhoRecord.setor}`,
              ]
            : undefined
        }
        confirmLabel="Confirmar Conselho Tutelar"
        isProcessing={isSaving}
        onCancel={() => setPendingConselhoRecord(null)}
        onConfirm={async () => {
          if (!pendingConselhoRecord) return;
          await handleConfirmForwardConselho(pendingConselhoRecord);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        variant="danger"
        title="Excluir convocação?"
        description="O registro e o histórico desta convocação serão removidos de convocacoes_agenda.json."
        details={
          pendingDelete
            ? [
                `Estudante: ${pendingDelete.student_name}`,
                `${pendingDelete.numeroConvocacao}ª Convocação · ${pendingDelete.setor}`,
              ]
            : undefined
        }
        confirmLabel="Excluir Registro"
        isProcessing={isSaving}
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          setIsSaving(true);
          try {
            await onSaveConvocacoes(
              convocacoes.filter((item) => item.id !== pendingDelete.id)
            );
            setPendingDelete(null);
          } finally {
            setIsSaving(false);
          }
        }}
      />
    </div>
  );
};
