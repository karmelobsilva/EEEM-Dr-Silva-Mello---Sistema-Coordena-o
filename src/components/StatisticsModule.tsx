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
import { CalendarDays, Download, Gavel, Printer, ShieldAlert } from 'lucide-react';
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
} from '../lib/alerts';
import { formatDateBr } from '../lib/normalizers';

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

const CLASSIFICACAO_LABELS: Record<ClassificacaoOcorrencia, string> = {
  LEVE: 'Leve',
  GRAVE: 'Grave',
  INFRACIONAL: 'Ato Infracional',
  RELATO: 'Relato',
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

const WEEKDAY_BUCKETS = [
  { dayIndex: 1, dia: 'Segunda' },
  { dayIndex: 2, dia: 'Terça' },
  { dayIndex: 3, dia: 'Quarta' },
  { dayIndex: 4, dia: 'Quinta' },
  { dayIndex: 5, dia: 'Sexta' },
  { dayIndex: 6, dia: 'Sábado' },
] as const;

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
  const [filterTurno, setFilterTurno] = useState<Turno | 'Ambos'>(activeTurno);
  const [filterTurma, setFilterTurma] = useState<string>('TODAS');
  const [filterClass, setFilterClass] = useState<ClassificacaoOcorrencia | 'TODAS'>('TODAS');
  const [filterStudentId, setFilterStudentId] = useState<string>('TODOS');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  useEffect(() => {
    setFilterTurno(activeTurno);
    setFilterTurma('TODAS');
    setFilterStudentId('TODOS');
  }, [activeTurno]);

  const canExport = userRole === 'ADMIN' || permissions.exportarRelatorios;
  const canViewDossier =
    userRole === 'ADMIN' || permissions.visualizarFichaIndividual;

  const handleTurnoFilterChange = async (next: Turno | 'Ambos') => {
    setFilterTurno(next);
    setFilterTurma('TODAS');
    setFilterStudentId('TODOS');
    if (next === 'Ambos') {
      await onLoadBothShifts();
    }
  };

  const combinedStudents = useMemo(() => {
    if (filterTurno === 'Matutino') return matutinoStudents;
    if (filterTurno === 'Integral') return integralStudents;
    return [...matutinoStudents, ...integralStudents];
  }, [filterTurno, matutinoStudents, integralStudents]);

  const combinedOccurrences = useMemo(() => {
    if (filterTurno === 'Matutino') return matutinoOccurrences;
    if (filterTurno === 'Integral') return integralOccurrences;
    return [...matutinoOccurrences, ...integralOccurrences];
  }, [filterTurno, matutinoOccurrences, integralOccurrences]);

  const combinedAuditLogs = useMemo(() => {
    if (filterTurno === 'Matutino') return matutinoAuditLogs;
    if (filterTurno === 'Integral') return integralAuditLogs;
    return [...matutinoAuditLogs, ...integralAuditLogs];
  }, [filterTurno, matutinoAuditLogs, integralAuditLogs]);

  const turmas = useMemo(() => {
    const set = new Set(combinedStudents.map((s) => s.turma));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [combinedStudents]);

  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of combinedStudents) map.set(s.student_id, s);
    return map;
  }, [combinedStudents]);

  const filteredOccurrences = useMemo(() => {
    return combinedOccurrences.filter((occ) => {
      if (filterTurma !== 'TODAS' && occ.turma !== filterTurma) return false;
      if (filterClass !== 'TODAS' && occ.classificacao !== filterClass) return false;
      if (filterStudentId !== 'TODOS' && occ.student_id !== filterStudentId) return false;
      if (startDate && occ.data < startDate) return false;
      if (endDate && occ.data > endDate) return false;
      return true;
    });
  }, [
    combinedOccurrences,
    filterTurma,
    filterClass,
    filterStudentId,
    startDate,
    endDate,
  ]);

  // Cálculo de alertas ativos respeitando o limiar cíclico de cada estudante
  const studentsInAlert = useMemo(() => {
    let totalAlerts = 0;
    for (const st of combinedStudents) {
      if (st.status === 'Transferido') continue;
      if (filterTurma !== 'TODAS' && st.turma !== filterTurma) continue;
      const metrics = getCyclicAlertMetrics(
        st.student_id,
        combinedOccurrences,
        combinedAuditLogs,
        alertThreshold
      );
      if (metrics.effectiveCount >= alertThreshold) {
        totalAlerts += 1;
      }
    }
    return totalAlerts;
  }, [
    combinedAuditLogs,
    combinedOccurrences,
    combinedStudents,
    filterTurma,
    alertThreshold,
  ]);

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

    const linkedConvocacaoIds = new Set<string>();
    let conselhoTutelar = 0;

    for (const log of combinedAuditLogs) {
      if (!isConselhoTutelarLog(log)) continue;
      if (filterTurma !== 'TODAS' && log.turma !== filterTurma) continue;
      if (filterStudentId !== 'TODOS' && log.student_id !== filterStudentId) continue;
      const logDate = log.data_atendimento || log.reset_at.slice(0, 10);
      if (startDate && logDate < startDate) continue;
      if (endDate && logDate > endDate) continue;
      conselhoTutelar += 1;
      if (log.convocacao_id) linkedConvocacaoIds.add(log.convocacao_id);
    }

    for (const c of convocacoes) {
      if (c.status !== 'ENCAMINHADA_CONSELHO_TUTELAR') continue;
      if (linkedConvocacaoIds.has(c.id)) continue;
      if (c.ano_letivo && c.ano_letivo !== anoLetivo) continue;
      if (filterTurno !== 'Ambos' && c.student_turno !== filterTurno) continue;
      if (filterTurma !== 'TODAS' && c.turma !== filterTurma) continue;
      if (filterStudentId !== 'TODOS' && c.student_id !== filterStudentId) continue;
      const refDate = (c.encaminhadoConselhoTutelarAt || c.updated_at).slice(0, 10);
      if (startDate && refDate < startDate) continue;
      if (endDate && refDate > endDate) continue;
      conselhoTutelar += 1;
    }

    return {
      total: filteredOccurrences.length,
      leves,
      graves,
      infracionais,
      relatos,
      alertas: studentsInAlert,
      suspensoes2Dias,
      suspensoes5Dias,
      conselhoTutelar,
    };
  }, [
    filteredOccurrences,
    studentsInAlert,
    combinedAuditLogs,
    convocacoes,
    anoLetivo,
    filterTurno,
    filterTurma,
    filterStudentId,
    startDate,
    endDate,
  ]);

  const pieData = useMemo(() => {
    const items: Array<{
      name: string;
      value: number;
      color: string;
    }> = [
      { name: 'Leve', value: kpis.leves, color: CLASSIFICACAO_COLORS.LEVE },
      { name: 'Grave', value: kpis.graves, color: CLASSIFICACAO_COLORS.GRAVE },
      {
        name: 'Ato Infracional',
        value: kpis.infracionais,
        color: CLASSIFICACAO_COLORS.INFRACIONAL,
      },
      { name: 'Relato', value: kpis.relatos, color: CLASSIFICACAO_COLORS.RELATO },
    ];
    return items.filter((i) => i.value > 0);
  }, [kpis]);

  const turmaChartData = useMemo(() => {
    const map = new Map<string, number>();
    for (const occ of filteredOccurrences) {
      const label =
        filterTurno === 'Ambos' ? `${occ.turma} (${occ.turno[0]})` : occ.turma;
      map.set(label, (map.get(label) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([turma, total]) => ({ turma, total }))
      .sort((a, b) => a.turma.localeCompare(b.turma, 'pt-BR'));
  }, [filteredOccurrences, filterTurno]);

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

  const handleExportCsv = () => {
    const header = [
      'Data',
      'Ano Letivo',
      'Turno',
      'Turma',
      'Estudante',
      'Classificacao',
      'Artigo',
      'Inciso',
      'Relato',
      'Medida Aplicada',
      'Responsavel',
    ];
    const rows = filteredOccurrences.map((occ) => {
      const st = studentById.get(occ.student_id);
      return [
        formatDateBr(occ.data),
        occ.ano_letivo,
        occ.turno,
        occ.turma,
        st?.nome_completo || occ.student_id,
        CLASSIFICACAO_LABELS[occ.classificacao],
        occ.artigo,
        occ.inciso,
        occ.relato.replace(/[\r\n]+/g, ' '),
        occ.medida_aplicada.replace(/[\r\n]+/g, ' '),
        occ.responsavel_registro,
      ];
    });

    const csvContent = [header, ...rows]
      .map((line) =>
        line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';')
      )
      .join('\r\n');

    const blob = new Blob(['\uFEFF' + csvContent], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `relatorio_disciplinar_silva_mello_${anoLetivo}_${filterTurno}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho exclusivo para Impressão / PDF */}
      <div className="hidden print-only border-b border-slate-300 pb-4 mb-4">
        <h1 className="text-lg font-bold text-[#1C2F57]">
          EEEM Dr. Silva Mello — Relatório Estatístico Disciplinar ({anoLetivo})
        </h1>
        <p className="text-xs text-[#475569]">
          Turno: {filterTurno} · Turma: {filterTurma} · Total de registros:{' '}
          {kpis.total}
        </p>
      </div>

      {/* Filtros Combináveis */}
      <section className="no-print rounded-xl border border-[#E2E8F0] bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-[#E2E8F0] pb-4">
          <div>
            <h1 className="font-display text-lg font-bold text-[#1C2F57]">
              Painel Estatístico &amp; Indicadores Disciplinares
            </h1>
            <p className="text-xs text-[#475569]">
              Filtros combináveis em tempo real · {isLoadingAmbos ? 'Carregando ambos os turnos...' : `${filteredOccurrences.length} ocorrências analisadas`}
            </p>
          </div>

          {canExport && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5 text-[#F08A1D]" />
                <span>Exportar CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#142240] whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Imprimir / Salvar PDF</span>
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="block text-[11px] font-semibold text-[#475569]">
              Ano Letivo
            </label>
            <div
              className="mt-1 flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 font-mono text-xs font-bold text-[#1C2F57] select-none"
              title="A alteração do ano letivo é restrita à aba Administração"
            >
              {anoLetivo}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#475569]">
              Turno
            </label>
            <select
              value={filterTurno}
              onChange={(e) =>
                handleTurnoFilterChange(e.target.value as Turno | 'Ambos')
              }
              className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
            >
              <option value="Matutino">Matutino</option>
              <option value="Integral">Integral</option>
              <option value="Ambos">Ambos os Turnos</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#475569]">
              Turma
            </label>
            <select
              value={filterTurma}
              onChange={(e) => setFilterTurma(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
            >
              <option value="TODAS">Todas</option>
              {turmas.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#475569]">
              Classificação
            </label>
            <select
              value={filterClass}
              onChange={(e) =>
                setFilterClass(
                  e.target.value as ClassificacaoOcorrencia | 'TODAS'
                )
              }
              className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
            >
              <option value="TODAS">Todas</option>
              <option value="LEVE">Leve</option>
              <option value="GRAVE">Grave</option>
              <option value="INFRACIONAL">Ato Infracional</option>
              <option value="RELATO">Relato</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#475569]">
              Data Inicial
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#475569]">
              Data Final
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="w-full sm:w-80">
            <select
              value={filterStudentId}
              onChange={(e) => setFilterStudentId(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
              aria-label="Filtrar por estudante"
            >
              <option value="TODOS">Todos os estudantes ({combinedStudents.length})</option>
              {combinedStudents
                .slice()
                .sort((a, b) => a.nome_completo.localeCompare(b.nome_completo, 'pt-BR'))
                .map((s) => (
                  <option key={s.student_id} value={s.student_id}>
                    {s.nome_completo} ({s.turma} · {s.turno})
                  </option>
                ))}
            </select>
          </div>

          {(filterTurma !== 'TODAS' ||
            filterClass !== 'TODAS' ||
            filterStudentId !== 'TODOS' ||
            startDate ||
            endDate) && (
            <button
              type="button"
              onClick={() => {
                setFilterTurma('TODAS');
                setFilterClass('TODAS');
                setFilterStudentId('TODOS');
                setStartDate('');
                setEndDate('');
              }}
              className="text-xs font-semibold text-[#1C2F57] hover:underline"
            >
              Limpar filtros
            </button>
          )}
        </div>
      </section>

      {/* KPIs */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs font-medium text-[#475569]">Total</p>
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

      {/* Cards Destacados: Suspensões (2 e 5 dias) e Conselho Tutelar */}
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
              Medidas regimentais de até 02 dias letivos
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
              Medidas regimentais de 05 dias letivos
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-100 text-[#DC2626] shrink-0">
            <ShieldAlert className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-[#1C2F57]/25 bg-[#1C2F57]/[0.03] p-5">
          <div>
            <p className="text-xs font-semibold text-[#1C2F57]">
              Encaminhamentos ao Conselho Tutelar
            </p>
            <p className="mt-1 font-display text-3xl font-bold text-[#1C2F57] tabular-nums">
              {kpis.conselhoTutelar}
            </p>
            <p className="mt-0.5 text-[11px] text-[#475569]">
              Total encaminhado via Alertas e Convocações
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1C2F57] text-white shrink-0">
            <Gavel className="h-5 w-5 text-[#F08A1D]" />
          </div>
        </div>
      </section>

      {/* Gráficos Principais */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-5">
          <h2 className="font-display text-sm font-bold text-[#0F172A]">
            Distribuição por Classificação
          </h2>
          <p className="text-xs text-[#475569]">Proporção semântica dos registros</p>

          <div className="mt-4 h-72">
            {pieData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#475569]">
                Sem dados para o filtro atual.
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
          <p className="text-xs text-[#475569]">Volume absoluto por agrupamento</p>

          <div className="mt-4 h-72">
            {turmaChartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#475569]">
                Sem dados para o filtro atual.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={turmaChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="turma" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="total" name="Ocorrências" fill="#1C2F57" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* Ocorrências por Dia da Semana + Evolução Mensal */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-5">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#F08A1D]" />
            <h2 className="font-display text-sm font-bold text-[#0F172A]">
              Ocorrências por Dia da Semana
            </h2>
          </div>
          <p className="text-xs text-[#475569]">
            Distribuição semanal de Segunda a Sábado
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
            Distribuição temporal ao longo do calendário escolar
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

      {/* Rankings */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="font-display text-sm font-bold text-[#0F172A]">
            Ranking de Reincidência por Estudante
          </h2>
          <p className="text-xs text-[#475569]">
            Maiores concentrações no recorte selecionado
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
                      item.total >= alertThreshold
                        ? 'text-[#DC2626]'
                        : 'text-[#0F172A]'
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
