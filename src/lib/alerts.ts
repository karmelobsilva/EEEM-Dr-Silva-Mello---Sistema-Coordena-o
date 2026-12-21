import { AlertResetLog, ConvocacaoRecord, Occurrence } from '../types/school';

export type AlertPriorityLevel = 'RED' | 'ORANGE' | 'BLUE';

export interface AlertPriorityInfo {
  level: AlertPriorityLevel;
  /** 0 = Vermelho (Máxima), 1 = Laranja/Âmbar (Intermediária), 2 = Azul/Amarelo (Agendada) */
  priorityRank: number;
  activeConvocacao: ConvocacaoRecord | null;
}

export interface CyclicAlertMetrics {
  /** Total de ocorrências disciplinares não-relato (LEVE + GRAVE + INFRACIONAL) */
  totalOccurrences: number;
  /** Ocorrências leves cobertas por alertas já concluídos */
  coveredOccurrences: number;
  /** Quantidade efetiva no ciclo atual (leves pendentes + graves/infracionais imediatas pendentes) */
  effectiveCount: number;
  /** Quantidade de alertas já concluídos/resolvidos */
  completedCycles: number;
  /** Total acumulado de ocorrências LEVES */
  leveTotal: number;
  /** Ocorrências LEVES pendentes dentro do ciclo atual */
  leveEffective: number;
  /** Total acumulado de ocorrências GRAVES */
  graveTotal: number;
  /** Total acumulado de atos INFRACIONAIS */
  infracionalTotal: number;
  /** IDs de ocorrências GRAVES/INFRACIONAIS ainda não atendidas/cobertas por alerta resolvido */
  pendingGraveInfracionalIds: string[];
  /** Quantidade de ocorrências GRAVES pendentes de alerta imediato */
  pendingGraveCount: number;
  /** Quantidade de atos INFRACIONAIS pendentes de alerta imediato */
  pendingInfracionalCount: number;
  /** Indica se o estudante atingiu regra de disparo (ciclo de LEVES ou GRAVE/INFRACIONAL imediato) */
  hasActiveAlert: boolean;
  /** Indica se o alerta foi acionado por ciclo de ocorrências LEVES */
  triggeredByLeves: boolean;
  /** Indica se o alerta foi acionado imediatamente por GRAVE ou INFRACIONAL */
  triggeredBySevere: boolean;
}

function stripAccentsLower(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Calcula as métricas de alerta do estudante conforme as regras institucionais:
 * - RELATO: nunca contabiliza para alertas (ignorado completamente).
 * - LEVE: dispara alerta cíclico ao atingir `alertThreshold` (ex.: limiar 2 -> 2ª, 4ª, 6ª leve).
 * - GRAVE e INFRACIONAL: disparam alerta imediato para cada registro, independente do limiar.
 */
export function getCyclicAlertMetrics(
  studentId: string,
  occurrences: Occurrence[],
  auditLogs: AlertResetLog[],
  alertThreshold: number
): CyclicAlertMetrics {
  const safeThreshold = Math.max(1, Math.floor(alertThreshold || 1));

  // Exclui estritamente RELATO de qualquer contabilização de alerta
  const disciplinaryOccs = occurrences.filter(
    (o) => o.student_id === studentId && o.classificacao !== 'RELATO'
  );
  const leveOccs = disciplinaryOccs.filter((o) => o.classificacao === 'LEVE');
  const graveOccs = disciplinaryOccs.filter((o) => o.classificacao === 'GRAVE');
  const infracionalOccs = disciplinaryOccs.filter(
    (o) => o.classificacao === 'INFRACIONAL'
  );

  const leveTotal = leveOccs.length;
  const graveTotal = graveOccs.length;
  const infracionalTotal = infracionalOccs.length;
  const totalOccurrences = disciplinaryOccs.length;

  const resolvedLogs = auditLogs
    .filter((l) => l.student_id === studentId && l.resolvido !== false)
    .slice()
    .sort((a, b) => a.reset_at.localeCompare(b.reset_at));

  // Cobertura cíclica de ocorrências LEVES
  let coveredOccurrences = 0;
  const coveredSevereIds = new Set<string>();
  let latestLegacyResetAt = '';

  for (const log of resolvedLogs) {
    if (typeof log.ciclo_coberto_ate === 'number' && log.ciclo_coberto_ate >= 0) {
      coveredOccurrences = Math.max(coveredOccurrences, log.ciclo_coberto_ate);
    } else {
      const levesAtReset = leveOccs.filter((o) => o.created_at <= log.reset_at).length;
      const cycleMultiple = Math.floor(levesAtReset / safeThreshold) * safeThreshold;
      const inferred =
        cycleMultiple > 0 ? cycleMultiple : Math.min(leveTotal, levesAtReset);
      coveredOccurrences = Math.max(coveredOccurrences, inferred);
    }

    if (Array.isArray(log.coberto_grave_infracional_ids)) {
      for (const id of log.coberto_grave_infracional_ids) {
        if (id) coveredSevereIds.add(id);
      }
    } else if (log.reset_at > latestLegacyResetAt) {
      latestLegacyResetAt = log.reset_at;
    }
  }

  // Garante que registros legados não silenciarão graves/infracionais futuros
  const severeOccs = disciplinaryOccs.filter(
    (o) => o.classificacao === 'GRAVE' || o.classificacao === 'INFRACIONAL'
  );
  const pendingSevere = severeOccs.filter((o) => {
    if (coveredSevereIds.has(o.occurrence_id)) return false;
    if (latestLegacyResetAt && o.created_at <= latestLegacyResetAt) return false;
    return true;
  });

  const pendingGraveInfracionalIds = pendingSevere.map((o) => o.occurrence_id);
  const pendingGraveCount = pendingSevere.filter(
    (o) => o.classificacao === 'GRAVE'
  ).length;
  const pendingInfracionalCount = pendingSevere.filter(
    (o) => o.classificacao === 'INFRACIONAL'
  ).length;

  const leveEffective = Math.max(0, leveTotal - coveredOccurrences);
  const triggeredByLeves = leveEffective >= safeThreshold;
  const triggeredBySevere = pendingSevere.length > 0;
  const hasActiveAlert = triggeredByLeves || triggeredBySevere;

  // effectiveCount mantém retrocompatibilidade numérica destacando pendentes reais
  const effectiveCount = leveEffective + pendingSevere.length;

  return {
    totalOccurrences,
    coveredOccurrences,
    effectiveCount,
    completedCycles: resolvedLogs.length,
    leveTotal,
    leveEffective,
    graveTotal,
    infracionalTotal,
    pendingGraveInfracionalIds,
    pendingGraveCount,
    pendingInfracionalCount,
    hasActiveAlert,
    triggeredByLeves,
    triggeredBySevere,
  };
}

/**
 * Calcula o novo marco `ciclo_coberto_ate` para ocorrências LEVES ao concluir/encerrar um alerta.
 * Se ainda não fechou um múltiplo exato de leves (ex.: alerta disparado só por Grave/Infracional),
 * preserva o `previousCovered` para não apagar leves acumuladas do ciclo em aberto.
 */
export function computeNextCoveredCycleCount(
  leveTotal: number,
  previousCovered: number,
  alertThreshold: number
): number {
  const safeThreshold = Math.max(1, Math.floor(alertThreshold || 1));
  const fullCycles = Math.floor(leveTotal / safeThreshold) * safeThreshold;
  return Math.max(previousCovered, fullCycles);
}

/**
 * Determina a cor e prioridade dinâmica do alerta conforme status na Agenda de Convocações:
 * - RED (0): Alerta pendente, sem convocação criada.
 * - ORANGE (1): Convocação criada, sem data/hora agendada.
 * - BLUE (2): Convocação agendada com data e horário definidos.
 */
export function getAlertPriorityInfo(
  studentId: string,
  convocacoes: ConvocacaoRecord[],
  anoLetivo: string
): AlertPriorityInfo {
  const activeForStudent = convocacoes
    .filter(
      (c) =>
        c.student_id === studentId &&
        (!c.ano_letivo || c.ano_letivo === anoLetivo) &&
        c.status !== 'CONCLUIDA' &&
        c.status !== 'ENCAMINHADA_CONSELHO_TUTELAR'
    )
    .slice()
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  if (activeForStudent.length === 0) {
    return {
      level: 'RED',
      priorityRank: 0,
      activeConvocacao: null,
    };
  }

  const scheduled = activeForStudent.find(
    (c) =>
      c.status === 'AGENDADA' &&
      Boolean(c.dataAtendimento && c.dataAtendimento.trim()) &&
      Boolean(c.horarioAtendimento && c.horarioAtendimento.trim())
  );

  if (scheduled) {
    return {
      level: 'BLUE',
      priorityRank: 2,
      activeConvocacao: scheduled,
    };
  }

  return {
    level: 'ORANGE',
    priorityRank: 1,
    activeConvocacao: activeForStudent[0],
  };
}

/**
 * Identifica suspensões de 2 dias ou 5 dias usando o campo estruturado `suspensao_dias`
 * com fallback textual na medida aplicada ou relato para registros legados.
 */
export function classifySuspensionDays(occ: Occurrence): 2 | 5 | null {
  if (typeof occ.suspensao_dias === 'number') {
    if (occ.suspensao_dias === 2) return 2;
    if (occ.suspensao_dias === 5) return 5;
    if (occ.suspensao_dias >= 0) return null;
  }

  const measure = stripAccentsLower(occ.medida_aplicada || '');
  const relato = stripAccentsLower(occ.relato || '');

  const detectIn = (text: string): 2 | 5 | null => {
    if (!text.includes('suspens')) return null;
    if (/\b0?5\s*(dias?|d)\b/.test(text) || text.includes('cinco dias')) return 5;
    if (/\b0?2\s*(dias?|d)\b/.test(text) || text.includes('dois dias')) return 2;
    return null;
  };

  return detectIn(measure) ?? detectIn(relato);
}

export function isConselhoTutelarLog(log: AlertResetLog): boolean {
  const tipo = stripAccentsLower(log.tipo_encaminhamento || '');
  return tipo.includes('conselho tutelar');
}

export function isPatrulhaEscolarLog(log: AlertResetLog): boolean {
  const tipo = stripAccentsLower(log.tipo_encaminhamento || '');
  const desc = stripAccentsLower(log.justificativa || '');
  return tipo.includes('patrulha escolar') || desc.includes('patrulha escolar');
}
