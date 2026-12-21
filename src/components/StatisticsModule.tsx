import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CalendarDays,
  Download,
  Gavel,
  Printer,
  ShieldAlert,
  Table2,
} from 'lucide-react';
import {
  AlertResetLog,
  ClassificacaoOcorrencia,
  ConvocacaoRecord,
  Occurrence,
  Student,
  Turno,
  UserPermissions,
  UserRole,
} from '../types/school';
import {
  classifySuspensionDays,
  getCyclicAlertMetrics,
  isConselhoTutelarLog,
  isPatrulhaEscolarLog,
} from '../lib/alerts';
import { formatDateBr } from '../lib/normalizers';
import { getTrimesterSpecs } from '../lib/sedu-sync';

interface StatisticsModuleProps {
  anoLetivo: string;
  activeTurno: Turno;
  matutinoStudents: Student[];
  matutinoOccurrences: Occurrence[];
  matutinoAuditLogs: AlertResetLog[];
  integralStudents: Student[];
  integralOccurrences: Occurrence[];
  integralAuditLogs: AlertResetLog[];
  convocacoes?: ConvocacaoRecord[];
  isLoadingAmbos: boolean;
  onLoadBothShifts: () => Promise<void>;
  alertThreshold: number;
  userRole: UserRole;
  permissions: UserPermissions;
  onOpenDossier: (student: Student) => void;
}

const CLASSIFICACAO_COLORS: Record<ClassificacaoOcorrencia, string> = {
  LEVE: '#EAB308',
  GRAVE: '#F97316',
  INFRACIONAL: '#DC2626',
  RELATO: '#3B82F6',
};

const MESES_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const MESES_LONGOS_PT = [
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

const WEEKDAY_BUCKETS = [
  { dayIndex: 1, dia: 'Segunda' },
  { dayIndex: 2, dia: 'Terça' },
  { dayIndex: 3, dia: 'Quarta' },
  { dayIndex: 4, dia: 'Quinta' },
  { dayIndex: 5, dia: 'Sexta' },
  { dayIndex: 6, dia: 'Sábado' },
] as const;

type PeriodPreset = 'MES_ATUAL' | 'T1' | 'T2' | 'T3' | 'ANO' | 'CUSTOM';

interface MatrixRow {
  id: string;
  label: string;
  hint?: string;
  values: Record<string, number>;
  total: number;
}

function getCurrentMonthRange(): { start: string; end: string; label: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const lastDay = new Date(y, m + 1, 0).getDate();
  return {
    start: `${y}-${String(m + 1).padStart(2, '0')}-01`,
    end: `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
    label: `${MESES_LONGOS_PT[m]} de ${y}`,
  };
}

function isDateInRange(dateIso: string | undefined, start: string, end: string): boolean {
  if (!dateIso) return false;
  const day = dateIso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  if (start && day < start) return false;
  if (end && day > end) return false;
  return true;
}

function sanitizeCsvCell(val: string | number): string {
  const str = String(val).replace(/[\r\n]+/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export const StatisticsModule: React.FC<StatisticsModuleProps> = ({
  anoLetivo,
  activeTurno,
  matutinoStudents,
  matutinoOccurrences,
  matutinoAuditLogs,
  integralStudents,
  integralOccurrences,
  integralAuditLogs,
  convocacoes = [],
  isLoadingAmbos,
  onLoadBothShifts,
  alertThreshold,
  userRole,
  permissions,
  onOpenDossier,
}) => {
  const trimesterSpecs = useMemo(() => getTrimesterSpecs(anoLetivo), [anoLetivo]);
  const defaultYearRange = useMemo(
    () => ({
      start: `${anoLetivo}-01-01`,
      end: `${anoLetivo}-12-31`,
    }),
    [anoLetivo]
  );

  const [filterTurno, setFilterTurno] = useState<Turno>(activeTurno);
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('ANO');
  const [startDate, setStartDate] = useState<string>(`${anoLetivo}-01-01`);
  const [endDate, setEndDate] = useState<string>(`${anoLetivo}-12-31`);

  useEffect(() => {
    setFilterTurno(activeTurno);
  }, [activeTurno]);

  useEffect(() => {
    if (periodPreset === 'ANO') {
      setStartDate(`${anoLetivo}-01-01`);
      setEndDate(`${anoLetivo}-12-31`);
    }
  }, [anoLetivo, periodPreset]);

  const canExport = userRole === 'ADMIN' || permissions.exportarRelatorios;
  const canViewDossier =
    userRole === 'ADMIN' || permissions.visualizarFichaIndividual;

  const handleTurnoFilterChange = async (next: Turno) => {
    setFilterTurno(next);
    const targetStudents = next === 'Matutino' ? matutinoStudents : integralStudents;
    if (targetStudents.length === 0) {
      await onLoadBothShifts();
    }
  };

  const applyPreset = (preset: PeriodPreset) => {
    setPeriodPreset(preset);
    if (preset === 'MES_ATUAL') {
      const m = getCurrentMonthRange();
      setStartDate(m.start);
      setEndDate(m.end);
      return;
    }
    if (preset === 'T1' || preset === 'T2' || preset === 'T3') {
      const key = preset.slice(1);
      const spec = trimesterSpecs.find((t) => t.key === key);
      if (spec) {
        setStartDate(spec.startDate);
        setEndDate(spec.endDate);
      }
      return;
    }
    if (preset === 'ANO') {
      setStartDate(defaultYearRange.start);
      setEndDate(defaultYearRange.end);
    }
  };

  const periodLabel = useMemo(() => {
    if (periodPreset === 'MES_ATUAL') return getCurrentMonthRange().label;
    if (periodPreset === 'T1') return `1º Trimestre (${anoLetivo})`;
    if (periodPreset === 'T2') return `2º Trimestre (${anoLetivo})`;
    if (periodPreset === 'T3') return `3º Trimestre (${anoLetivo})`;
    if (periodPreset === 'ANO') return `Ano Letivo ${anoLetivo}`;
    if (startDate && endDate) return `${formatDateBr(startDate)} a ${formatDateBr(endDate)}`;
    if (startDate) return `a partir de ${formatDateBr(startDate)}`;
    if (endDate) return `até ${formatDateBr(endDate)}`;
    return `período selecionado`;
  }, [periodPreset, anoLetivo, startDate, endDate]);

  const shiftStudents = useMemo(
    () => (filterTurno === 'Matutino' ? matutinoStudents : integralStudents),
    [filterTurno, matutinoStudents, integralStudents]
  );

  const shiftOccurrences = useMemo(
    () => (filterTurno === 'Matutino' ? matutinoOccurrences : integralOccurrences),
    [filterTurno, matutinoOccurrences, integralOccurrences]
  );

  const shiftAuditLogs = useMemo(
    () => (filterTurno === 'Matutino' ? matutinoAuditLogs : integralAuditLogs),
    [filterTurno, matutinoAuditLogs, integralAuditLogs]
  );

  // Todos os estudantes carregados (útil para encontrar transfer_history originado neste turno)
  const allLoadedStudents = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of [...matutinoStudents, ...integralStudents]) {
      map.set(s.student_id, s);
    }
    return Array.from(map.values());
  }, [matutinoStudents, integralStudents]);

  const shiftConvocacoes = useMemo(
    () =>
      convocacoes.filter(
        (c) =>
          (!c.ano_letivo || c.ano_letivo === anoLetivo) &&
          (!c.student_turno || c.student_turno === filterTurno)
      ),
    [convocacoes, anoLetivo, filterTurno]
  );

  // Colunas 100% dinâmicas baseadas nas turmas reais cadastradas no turno selecionado
  const dynamicTurmas = useMemo(() => {
    const set = new Set<string>();
    for (const st of shiftStudents) {
      if (st.turma?.trim()) set.add(st.turma.trim());
    }
    for (const occ of shiftOccurrences) {
      if (occ.turma?.trim()) set.add(occ.turma.trim());
    }
    for (const c of shiftConvocacoes) {
      if (c.turma?.trim()) set.add(c.turma.trim());
    }
    for (const st of allLoadedStudents) {
      for (const tr of st.transfer_history || []) {
        if (tr.origemTurno === filterTurno && tr.origemTurma?.trim()) {
          set.add(tr.origemTurma.trim());
        }
      }
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
    );
  }, [shiftStudents, shiftOccurrences, shiftConvocacoes, allLoadedStudents, filterTurno]);

  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of shiftStudents) map.set(s.student_id, s);
    return map;
  }, [shiftStudents]);

  const filteredOccurrences = useMemo(() => {
    return shiftOccurrences.filter((occ) =>
      isDateInRange(occ.data, startDate, endDate)
    );
  }, [shiftOccurrences, startDate, endDate]);

  // Cálculo da Matriz Institucional (11 linhas x N turmas dinâmicas + Total do Turno)
  const matrixRows: MatrixRow[] = useMemo(() => {
    const initSets = (): Record<string, Set<string>> => {
      const rec: Record<string, Set<string>> = {};
      for (const tm of dynamicTurmas) rec[tm] = new Set<string>();
      return rec;
    };
    const initCounts = (): Record<string, number> => {
      const rec: Record<string, number> = {};
      for (const tm of dynamicTurmas) rec[tm] = 0;
      return rec;
    };
    const addCount = (rec: Record<string, number>, turma: string | undefined, qty = 1) => {
      const key = turma?.trim();
      if (!key || !(key in rec)) return;
      rec[key] += qty;
    };
    const addSet = (
      rec: Record<string, Set<string>>,
      turma: string | undefined,
      id: string
    ) => {
      const key = turma?.trim();
      if (!key || !(key in rec)) return;
      rec[key].add(id);
    };
    const finalizeCounts = (rec: Record<string, number>) => {
      let total = 0;
      for (const tm of dynamicTurmas) total += rec[tm] || 0;
      return { values: rec, total };
    };
    const finalizeSets = (rec: Record<string, Set<string>>) => {
      const values: Record<string, number> = {};
      let total = 0;
      for (const tm of dynamicTurmas) {
        const size = rec[tm]?.size || 0;
        values[tm] = size;
        total += size;
      }
      return { values, total };
    };

    // 1. Responsáveis convocados
    const row1 = initCounts();
    // 2. Responsáveis atendidos (concluídos no período)
    const row2 = initCounts();
    // 3. Sem retorno do responsável
    const row3Ids = initSets();
    // 4. Agendaram e não vieram / serão reagendados
    const row4Ids = initSets();
    // 5. Alunos maiores de idade que assinaram por si
    const row5Students = initSets();
    // 6. Responsáveis atendidos mais de uma vez (por estudante)
    const concludedPerStudentByTurma = new Map<string, Map<string, number>>();
    // 7. Estudantes em acompanhamento pedagógico com responsáveis comunicados/convocados
    const row7Students = initSets();
    // 8. Transferidos ou remanejados
    const row8Students = initSets();
    // 9. Alunos de suspensão
    const row9Students = initSets();
    // 10. Reunião com a Patrulha Escolar
    const row10Students = initSets();
    // 11. Encaminhados ao Conselho Tutelar
    const row11Students = initSets();

    for (const c of shiftConvocacoes) {
      const student = studentById.get(c.student_id);
      const turmaKey = c.turma?.trim() || student?.turma?.trim();

      const hasConvocationInPeriod = isDateInRange(c.dataConvocacao, startDate, endDate);
      if (hasConvocationInPeriod) {
        addCount(row1, turmaKey);
      }

      const concludedRefDate =
        c.concluidoAt?.slice(0, 10) ||
        c.dataAtendimento ||
        (c.status === 'CONCLUIDA' ? c.updated_at?.slice(0, 10) : undefined);

      const concludedInPeriod =
        c.status === 'CONCLUIDA' && isDateInRange(concludedRefDate, startDate, endDate);

      if (concludedInPeriod) {
        addCount(row2, turmaKey);
        if (turmaKey && dynamicTurmas.includes(turmaKey)) {
          const perTurma =
            concludedPerStudentByTurma.get(turmaKey) || new Map<string, number>();
          perTurma.set(c.student_id, (perTurma.get(c.student_id) || 0) + 1);
          concludedPerStudentByTurma.set(turmaKey, perTurma);
        }
      }

      const semRetornoByStatus =
        c.status === 'SEM_RETORNO' &&
        isDateInRange(c.semRetornoAt || c.updated_at, startDate, endDate);
      const semRetornoByAttempt = (c.historicoTentativas || []).some(
        (h) =>
          h.desfecho === 'SEM_RETORNO' &&
          isDateInRange(h.registradoEm || h.dataAtendimento, startDate, endDate)
      );
      if (semRetornoByStatus || semRetornoByAttempt) {
        addSet(row3Ids, turmaKey, c.id);
      }

      const naoCompareceuByStatus =
        c.status === 'NAO_COMPARECEU' &&
        isDateInRange(c.dataAtendimento || c.updated_at, startDate, endDate);
      const naoCompareceuByAttempt = (c.historicoTentativas || []).some(
        (h) =>
          h.desfecho === 'NAO_COMPARECEU' &&
          isDateInRange(h.dataAtendimento || h.registradoEm, startDate, endDate)
      );
      if (naoCompareceuByStatus || naoCompareceuByAttempt) {
        addSet(row4Ids, turmaKey, c.id);
      }

      if (
        c.assinado_proprio_estudante &&
        isDateInRange(
          c.concluidoAt?.slice(0, 10) || c.dataAtendimento || c.dataConvocacao,
          startDate,
          endDate
        )
      ) {
        addSet(row5Students, turmaKey, c.student_id);
      }

      // Cruzamento automático: estudantes em acompanhamento PEDAGÓGICO com convocação/atendimento no período
      if (
        student?.acompanhamentos?.includes('PEDAGÓGICO') &&
        (hasConvocationInPeriod ||
          concludedInPeriod ||
          isDateInRange(c.dataAtendimento, startDate, endDate))
      ) {
        addSet(row7Students, turmaKey, c.student_id);
      }

      if (
        c.status === 'ENCAMINHADA_CONSELHO_TUTELAR' &&
        isDateInRange(c.encaminhadoConselhoTutelarAt || c.updated_at, startDate, endDate)
      ) {
        addSet(row11Students, turmaKey, c.student_id);
      }
    }

    // 6. Atendidos mais de uma vez
    const row6 = initCounts();
    for (const [turmaKey, mapStudents] of concludedPerStudentByTurma.entries()) {
      let multi = 0;
      for (const count of mapStudents.values()) {
        if (count >= 2) multi += 1;
      }
      row6[turmaKey] = multi;
    }

    // Ocorrências no período (itens 5 e 9)
    for (const occ of filteredOccurrences) {
      if (occ.assinado_proprio_estudante) {
        addSet(row5Students, occ.turma, occ.student_id);
      }
      const suspDias =
        typeof occ.suspensao_dias === 'number' && occ.suspensao_dias > 0
          ? occ.suspensao_dias
          : classifySuspensionDays(occ);
      if (suspDias && suspDias > 0) {
        addSet(row9Students, occ.turma, occ.student_id);
      }
    }

    // Estudantes (itens 7 via comunicação manual complementar, 8 externo legado e 10)
    for (const st of shiftStudents) {
      if (
        st.acompanhamentos?.includes('PEDAGÓGICO') &&
        st.pedagogico_pais_comunicados &&
        isDateInRange(st.pedagogico_comunicado_data, startDate, endDate)
      ) {
        addSet(row7Students, st.turma, st.student_id);
      }

      if (
        st.status === 'Transferido' &&
        isDateInRange(st.data_transferencia, startDate, endDate)
      ) {
        addSet(row8Students, st.turma, st.student_id);
      }

      for (const reg of st.patrulha_escolar_registros || []) {
        if (isDateInRange(reg.data, startDate, endDate)) {
          addSet(row10Students, st.turma, st.student_id);
        }
      }
    }

    // Histórico estruturado de transferências internas e externas (atribui à turma de origem do turno)
    for (const st of allLoadedStudents) {
      for (const tr of st.transfer_history || []) {
        if (tr.origemTurno === filterTurno && isDateInRange(tr.data, startDate, endDate)) {
          addSet(row8Students, tr.origemTurma, `${st.student_id}_${tr.data}_${tr.tipo}`);
        }
      }
    }

    // Logs de alerta (itens 10 e 11)
    for (const log of shiftAuditLogs) {
      const refDate = log.data_atendimento || log.reset_at?.slice(0, 10);
      if (!isDateInRange(refDate, startDate, endDate)) continue;
      if (isPatrulhaEscolarLog(log)) {
        addSet(row10Students, log.turma, log.student_id);
      }
      if (isConselhoTutelarLog(log)) {
        addSet(row11Students, log.turma, log.student_id);
      }
    }

    return [
      {
        id: 'convocados',
        label: 'Nº de responsáveis convocados',
        hint: 'Convocações emitidas no período',
        ...finalizeCounts(row1),
      },
      {
        id: 'atendidos',
        label: 'Nº de responsáveis atendidos',
        hint: 'Atendimentos concluídos',
        ...finalizeCounts(row2),
      },
      {
        id: 'sem_retorno',
        label: 'Nº de responsáveis que não conseguimos retorno',
        hint: 'Status "Sem Retorno" em Convocações',
        ...finalizeSets(row3Ids),
      },
      {
        id: 'nao_vieram',
        label: 'Nº de responsáveis que agendaram e não vieram e serão reagendados',
        hint: 'Registros marcados como "Não Compareceu"',
        ...finalizeSets(row4Ids),
      },
      {
        id: 'maiores_assinaram',
        label:
          'Alunos maiores de idade que assinaram por si os termos de ocorrência pelo não comparecimento do responsável',
        hint: 'Estudantes 18+ com assinatura registrada em Convocação ou Ocorrência',
        ...finalizeSets(row5Students),
      },
      {
        id: 'atendidos_mais_uma_vez',
        label:
          'Dentre os responsáveis atendidos, número daqueles que foram atendidos mais de uma vez',
        hint: 'Estudantes com 2 ou mais atendimentos concluídos no período',
        ...finalizeCounts(row6),
      },
      {
        id: 'pedagogico_comunicados',
        label:
          'Estudantes em acompanhamento pedagógico com responsáveis comunicados/convocados',
        hint: 'Cruzamento automático: tag PEDAGÓGICO + convocação/comunicação no período',
        ...finalizeSets(row7Students),
      },
      {
        id: 'transferidos_remanejados',
        label: 'Alunos transferidos ou remanejados',
        hint: 'Transferências internas e externas registradas',
        ...finalizeSets(row8Students),
      },
      {
        id: 'suspensao',
        label: 'Alunos de suspensão',
        hint: 'Estudantes com ocorrência de suspensão no período',
        ...finalizeSets(row9Students),
      },
      {
        id: 'patrulha_escolar',
        label: 'Alunos que tiveram em reunião com a Patrulha Escolar',
        hint: 'Via Ficha Individual ou Central de Alertas',
        ...finalizeSets(row10Students),
      },
      {
        id: 'conselho_tutelar',
        label: 'Alunos encaminhados ao Conselho Tutelar',
        hint: 'Via Central de Alertas ou Convocações',
        ...finalizeSets(row11Students),
      },
    ];
  }, [
    dynamicTurmas,
    shiftConvocacoes,
    studentById,
    filteredOccurrences,
    shiftStudents,
    allLoadedStudents,
    shiftAuditLogs,
    filterTurno,
    startDate,
    endDate,
  ]);

  // Alertas ativos e KPIs resumidos (mantendo separação entre Suspensões de 2 e 5 dias)
  const kpis = useMemo(() => {
    let leves = 0;
    let graves = 0;
    let infracionais = 0;
    let relatos = 0;
    let suspensoes2Dias = 0;
    let suspensoes5Dias = 0;

    for (const occ of filteredOccurrences) {
      if (occ.classificacao === 'LEVE') leves += 1;
      else if (occ.classificacao === 'GRAVE') graves += 1;
      else if (occ.classificacao === 'INFRACIONAL') infracionais += 1;
      else if (occ.classificacao === 'RELATO') relatos += 1;

      const susp = classifySuspensionDays(occ);
      if (susp === 2) suspensoes2Dias += 1;
      else if (susp === 5) suspensoes5Dias += 1;
    }

    let alertas = 0;
    for (const st of shiftStudents) {
      if (st.status === 'Transferido') continue;
      const metrics = getCyclicAlertMetrics(
        st.student_id,
        shiftOccurrences,
        shiftAuditLogs,
        alertThreshold
      );
      if (metrics.hasActiveAlert) alertas += 1;
    }

    const conselhoRow = matrixRows.find((r) => r.id === 'conselho_tutelar');

    return {
      total: filteredOccurrences.length,
      leves,
      graves,
      infracionais,
      relatos,
      alertas,
      suspensoes2Dias,
      suspensoes5Dias,
      conselhoTutelar: conselhoRow?.total || 0,
    };
  }, [
    filteredOccurrences,
    shiftStudents,
    shiftOccurrences,
    shiftAuditLogs,
    alertThreshold,
    matrixRows,
  ]);

  const pieData = useMemo(
    () =>
      [
        { name: 'Leve', value: kpis.leves, color: CLASSIFICACAO_COLORS.LEVE },
        { name: 'Grave', value: kpis.graves, color: CLASSIFICACAO_COLORS.GRAVE },
        {
          name: 'Ato Infracional',
          value: kpis.infracionais,
          color: CLASSIFICACAO_COLORS.INFRACIONAL,
        },
        { name: 'Relato', value: kpis.relatos, color: CLASSIFICACAO_COLORS.RELATO },
      ].filter((i) => i.value > 0),
    [kpis]
  );

  const turmaChartData = useMemo(() => {
    const map = new Map<string, number>();
    for (const occ of filteredOccurrences) {
      map.set(occ.turma, (map.get(occ.turma) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([turma, total]) => ({ turma, total }))
      .sort((a, b) => a.turma.localeCompare(b.turma, 'pt-BR', { numeric: true }));
  }, [filteredOccurrences]);

  const weekdayChartData = useMemo(() => {
    const counts = new Map<number, number>();
    for (const occ of filteredOccurrences) {
      const [y, m, d] = occ.data.split('-').map(Number);
      if (!y || !m || !d) continue;
      const dayOfWeek = new Date(y, m - 1, d).getDay();
      counts.set(dayOfWeek, (counts.get(dayOfWeek) || 0) + 1);
    }
    return WEEKDAY_BUCKETS.map((b) => ({
      dia: b.dia,
      ocorrencias: counts.get(b.dayIndex) || 0,
    }));
  }, [filteredOccurrences]);

  const monthlyData = useMemo(() => {
    const counts = new Array(12).fill(0) as number[];
    for (const occ of filteredOccurrences) {
      const m = Number(occ.data.slice(5, 7));
      if (m >= 1 && m <= 12) counts[m - 1] += 1;
    }
    return MESES_PT.map((mes, idx) => ({
      mes,
      ocorrencias: counts[idx],
    }));
  }, [filteredOccurrences]);

  const rankingEstudantes = useMemo(() => {
    const map = new Map<string, number>();
    for (const occ of filteredOccurrences) {
      map.set(occ.student_id, (map.get(occ.student_id) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([studentId, total]) => ({
        student: studentById.get(studentId),
        studentId,
        total,
      }))
      .filter((item) => item.student)
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [filteredOccurrences, studentById]);

  const rankingArtigos = useMemo(() => {
    const map = new Map<string, { label: string; total: number }>();
    for (const occ of filteredOccurrences) {
      const key = `${occ.artigo} · Inc. ${occ.inciso}`;
      const existing = map.get(key);
      if (existing) existing.total += 1;
      else map.set(key, { label: key, total: 1 });
    }
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [filteredOccurrences]);

  const handleExportMatrixCsv = () => {
    const header = ['Indicador Institucional', ...dynamicTurmas, 'Total do Turno'];
    const rows = matrixRows.map((row) => [
      row.label,
      ...dynamicTurmas.map((tm) => row.values[tm] || 0),
      row.total,
    ]);
    rows.push([]);
    rows.push(['Suspensões de 2 dias (ocorrências)', kpis.suspensoes2Dias]);
    rows.push(['Suspensões de 5 dias (ocorrências)', kpis.suspensoes5Dias]);

    const csvContent = [
      [`EEEM Dr. Silva Mello — Relatório Estatístico por Turma (${anoLetivo})`],
      [`Turno: ${filterTurno}`, `Período: ${periodLabel}`],
      [],
      header,
      ...rows,
    ]
      .map((line) => line.map(sanitizeCsvCell).join(';'))
      .join('\r\n');

    const blob = new Blob(['\uFEFF' + csvContent], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `estatisticas_matriz_${anoLetivo}_${filterTurno.toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho exclusivo para Impressão / PDF */}
      <div className="hidden print-only border-b border-slate-300 pb-4 mb-4">
        <h1 className="text-lg font-bold text-[#1C2F57]">
          EEEM Dr. Silva Mello — Relatório Estatístico por Turma ({anoLetivo})
        </h1>
        <p className="text-xs text-[#475569]">
          Turno: {filterTurno} · Período: {periodLabel} · Turmas: {dynamicTurmas.length}
        </p>
      </div>

      {/* Filtros Superiores: Turno + Período Personalizado + Atalhos */}
      <section className="no-print rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-[#E2E8F0] pb-4">
          <div>
            <h1 className="font-display text-lg font-bold text-[#1C2F57]">
              Painel de Estatísticas &amp; Matriz por Turma
            </h1>
            <p className="text-xs text-[#475569]">
              Colunas geradas automaticamente pelas turmas reais do turno ·{' '}
              {isLoadingAmbos
                ? 'Carregando dados dos turnos...'
                : `${dynamicTurmas.length} turma(s) em ${filterTurno} · ${periodLabel}`}
            </p>
          </div>

          {canExport && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportMatrixCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5 text-[#F08A1D]" />
                <span>Exportar Relatório (CSV)</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#142240] whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Imprimir Tabela / PDF</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            {/* Seletor de Turno */}
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                Turno de Análise
              </label>
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(['Matutino', 'Integral'] as Turno[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTurnoFilterChange(t)}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      filterTurno === t
                        ? 'bg-[#1C2F57] text-white shadow-xs'
                        : 'text-[#475569] hover:bg-white/70 hover:text-[#0F172A]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Datas Personalizadas */}
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                Data Inicial
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPeriodPreset('CUSTOM');
                }}
                className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-mono text-xs text-[#0F172A]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                Data Final
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPeriodPreset('CUSTOM');
                }}
                className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-mono text-xs text-[#0F172A]"
              />
            </div>
          </div>

          {/* Atalhos Rápidos de Período */}
          <div>
            <span className="block text-[11px] font-semibold text-[#475569] mb-1">
              Atalhos de Período
            </span>
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'MES_ATUAL', label: 'Mês Atual' },
                  { id: 'T1', label: '1º Trimestre' },
                  { id: 'T2', label: '2º Trimestre' },
                  { id: 'T3', label: '3º Trimestre' },
                  { id: 'ANO', label: 'Ano Letivo Completo' },
                ] as Array<{ id: PeriodPreset; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => applyPreset(item.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    periodPreset === item.id
                      ? 'bg-white text-[#1C2F57] shadow-xs'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* TABELA MATRIZ DINÂMICA (11 Indicadores Institucionais x Turmas Reais) */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
          <div className="flex items-center gap-2">
            <Table2 className="h-4 w-4 text-[#F08A1D] shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold text-[#1C2F57]">
                Quadro Consolidado por Turma — Turno {filterTurno}
              </h2>
              <p className="text-xs text-[#475569]">
                Período: <strong className="text-[#0F172A]">{periodLabel}</strong> ·{' '}
                {dynamicTurmas.length} turma(s) real(is) carregada(s) do Google Drive
              </p>
            </div>
          </div>
          <span className="font-mono text-[11px] font-semibold text-[#475569] tabular-nums">
            {shiftStudents.length} estudante(s) no turno
          </span>
        </div>

        {dynamicTurmas.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] py-10 text-center text-sm text-[#475569]">
            Nenhuma turma cadastrada no turno <strong>{filterTurno}</strong> para{' '}
            <strong>{anoLetivo}</strong>. Importe ou cadastre estudantes na aba{' '}
            <em>Estudantes</em> para gerar as colunas automaticamente.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
            <table className="min-w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#1C2F57] text-white">
                  <th className="sticky left-0 z-10 min-w-[290px] border-b border-r border-white/15 bg-[#1C2F57] px-4 py-3 text-left font-semibold">
                    Indicador de Acompanhamento
                  </th>
                  {dynamicTurmas.map((turma) => (
                    <th
                      key={turma}
                      className="min-w-[82px] border-b border-r border-white/15 px-3 py-3 text-right font-mono font-semibold whitespace-nowrap tabular-nums"
                    >
                      {turma}
                    </th>
                  ))}
                  <th className="min-w-[110px] border-b border-white/15 bg-[#142240] px-4 py-3 text-right font-bold whitespace-nowrap">
                    Total do Turno
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {matrixRows.map((row, idx) => (
                  <tr
                    key={row.id}
                    className={
                      idx % 2 === 0
                        ? 'bg-white hover:bg-slate-50'
                        : 'bg-[#F8FAFC] hover:bg-slate-100/70'
                    }
                  >
                    <td
                      className={`sticky left-0 z-10 border-r border-[#E2E8F0] px-4 py-3 align-top ${
                        idx % 2 === 0 ? 'bg-white' : 'bg-[#F8FAFC]'
                      }`}
                    >
                      <p className="font-semibold text-[#0F172A] leading-snug">
                        {idx + 1}. {row.label}
                      </p>
                      {row.hint && (
                        <p className="mt-0.5 text-[10px] text-[#64748B]">{row.hint}</p>
                      )}
                    </td>
                    {dynamicTurmas.map((turma) => {
                      const val = row.values[turma] || 0;
                      return (
                        <td
                          key={turma}
                          className={`border-r border-[#E2E8F0] px-3 py-3 text-right font-mono tabular-nums ${
                            val > 0
                              ? 'font-bold text-[#1C2F57]'
                              : 'text-slate-400'
                          }`}
                        >
                          {val}
                        </td>
                      );
                    })}
                    <td className="bg-slate-100/80 px-4 py-3 text-right font-mono text-sm font-bold text-[#1C2F57] tabular-nums">
                      {row.total}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Cards Destacados: Suspensões de 2 e 5 dias + Conselho Tutelar */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-xl border border-orange-200 bg-orange-50/50 p-5">
          <div>
            <p className="text-xs font-semibold text-orange-900">
              Suspensões de 2 dias
            </p>
            <p className="mt-1 font-display text-3xl font-bold text-[#EA580C] tabular-nums">
              {kpis.suspensoes2Dias}
            </p>
            <p className="mt-0.5 text-[11px] text-[#475569]">
              Ocorrências com suspensão de 02 dias no período
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-100 text-[#EA580C] shrink-0">
            <ShieldAlert className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50/50 p-5">
          <div>
            <p className="text-xs font-semibold text-red-900">
              Suspensões de 5 dias
            </p>
            <p className="mt-1 font-display text-3xl font-bold text-[#DC2626] tabular-nums">
              {kpis.suspensoes5Dias}
            </p>
            <p className="mt-0.5 text-[11px] text-[#475569]">
              Ocorrências com suspensão de 05 dias no período
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-100 text-[#DC2626] shrink-0">
            <ShieldAlert className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-[#1C2F57]/25 bg-[#1C2F57]/[0.03] p-5">
          <div>
            <p className="text-xs font-semibold text-[#1C2F57]">
              Conselho Tutelar
            </p>
            <p className="mt-1 font-display text-3xl font-bold text-[#1C2F57] tabular-nums">
              {kpis.conselhoTutelar}
            </p>
            <p className="mt-0.5 text-[11px] text-[#475569]">
              Estudantes encaminhados no período selecionado
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1C2F57] text-white shrink-0">
            <Gavel className="h-5 w-5 text-[#F08A1D]" />
          </div>
        </div>
      </section>

      {/* KPIs de Ocorrências */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs font-medium text-[#475569]">Total Ocorr.</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#1C2F57] tabular-nums">
            {kpis.total}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs font-medium text-[#A16207]">Leves</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#EAB308] tabular-nums">
            {kpis.leves}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs font-medium text-[#C2410C]">Graves</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#F97316] tabular-nums">
            {kpis.graves}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs font-medium text-[#B91C1C]">Infracionais</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#DC2626] tabular-nums">
            {kpis.infracionais}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs font-medium text-[#1D4ED8]">Relatos</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#3B82F6] tabular-nums">
            {kpis.relatos}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs font-medium text-[#475569]">Em Alerta</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#DC2626] tabular-nums">
            {kpis.alertas}
          </p>
        </div>
      </section>

      {/* Gráfico de Ocorrências por Dia da Semana + Evolução Mensal */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-5">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#F08A1D]" />
            <h2 className="font-display text-sm font-bold text-[#0F172A]">
              Ocorrências por Dia da Semana
            </h2>
          </div>
          <p className="text-xs text-[#475569]">
            Distribuição semanal de Segunda a Sábado ({periodLabel})
          </p>

          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekdayChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="dia" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Bar
                  dataKey="ocorrencias"
                  name="Ocorrências"
                  fill="#F08A1D"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-7">
          <h2 className="font-display text-sm font-bold text-[#0F172A]">
            Evolução Mensal de Ocorrências ({anoLetivo})
          </h2>
          <p className="text-xs text-[#475569]">
            Distribuição temporal no turno {filterTurno}
          </p>

          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="ocorrencias"
                  name="Ocorrências"
                  stroke="#1C2F57"
                  strokeWidth={2}
                  fill="#1C2F57"
                  fillOpacity={0.14}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Classificação e Comparativo por Turma */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-5">
          <h2 className="font-display text-sm font-bold text-[#0F172A]">
            Distribuição por Classificação
          </h2>
          <p className="text-xs text-[#475569]">Proporção semântica dos registros</p>

          <div className="mt-4 h-72">
            {pieData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#475569]">
                Sem dados para o período atual.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={90}
                    paddingAngle={2}
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-7">
          <h2 className="font-display text-sm font-bold text-[#0F172A]">
            Comparativo de Ocorrências por Turma
          </h2>
          <p className="text-xs text-[#475569]">Volume absoluto no período selecionado</p>

          <div className="mt-4 h-72">
            {turmaChartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#475569]">
                Sem dados para o período atual.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={turmaChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="turma" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar
                    dataKey="total"
                    name="Ocorrências"
                    fill="#1C2F57"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* Rankings */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="font-display text-sm font-bold text-[#0F172A]">
            Ranking de Reincidência por Estudante
          </h2>
          <p className="text-xs text-[#475569]">
            Maiores concentrações no período selecionado
          </p>

          <div className="mt-4 space-y-2.5">
            {rankingEstudantes.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#475569]">
                Nenhum registro no período filtrado.
              </p>
            ) : (
              rankingEstudantes.map((item, idx) => (
                <div
                  key={item.studentId}
                  className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] pb-2 last:border-b-0"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs font-bold text-[#475569] tabular-nums w-5">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      {canViewDossier ? (
                        <button
                          type="button"
                          onClick={() => item.student && onOpenDossier(item.student)}
                          className="truncate text-left text-xs font-semibold text-[#1C2F57] hover:underline block"
                        >
                          {item.student?.nome_completo}
                        </button>
                      ) : (
                        <span className="truncate text-left text-xs font-semibold text-[#1C2F57] block">
                          {item.student?.nome_completo}
                        </span>
                      )}
                      <p className="text-[11px] text-[#475569]">
                        {item.student?.turma} · {item.student?.turno}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      item.total >= alertThreshold ? 'text-[#DC2626]' : 'text-[#0F172A]'
                    }`}
                  >
                    {item.total}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="font-display text-sm font-bold text-[#0F172A]">
            Artigos do Regimento SEDU-ES Mais Frequentes
          </h2>
          <p className="text-xs text-[#475569]">
            Enquadramentos disciplinares predominantes
          </p>

          <div className="mt-4 space-y-2.5">
            {rankingArtigos.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#475569]">
                Nenhum registro no período filtrado.
              </p>
            ) : (
              rankingArtigos.map((art, idx) => (
                <div
                  key={art.label}
                  className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] pb-2 last:border-b-0"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs font-bold text-[#475569] tabular-nums w-5">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="truncate text-xs font-medium text-[#0F172A]">
                      {art.label}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#1C2F57] tabular-nums">
                    {art.total}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
