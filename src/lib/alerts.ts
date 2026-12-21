import { AlertResetLog, ConvocacaoRecord, Occurrence } from '../types/school';

export type AlertPriorityLevel = 'RED' | 'ORANGE' | 'BLUE';

export interface AlertPriorityInfo {
  level: AlertPriorityLevel;
  /** 0 = Vermelho (Máxima), 1 = Laranja/Âmbar (Intermediária), 2 = Azul/Amarelo (Agendada) */
  priorityRank: number;
  activeConvocacao: ConvocacaoRecord | null;
}

export interface CyclicAlertMetrics {
  totalOccurrences: number;
  coveredOccurrences: number;
  effectiveCount: number;
  completedCycles: number;
}

function stripAccentsLower(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Calcula a contagem efetiva de ocorrências dentro do ciclo atual do alerta.
 * Ex.: limiar 2 -> alerta na 2ª ocorrência; após concluído -> novo alerta na 4ª, 6ª, etc.
 */
export function getCyclicAlertMetrics(
  studentId: string,
  occurrences: Occurrence[],
  auditLogs: AlertResetLog[],
  alertThreshold: number
): CyclicAlertMetrics {
  const safeThreshold = Math.max(1, Math.floor(alertThreshold || 1));
  const studentOccs = occurrences.filter((o) => o.student_id === studentId);
  const totalOccurrences = studentOccs.length;

  const resolvedLogs = auditLogs
    .filter((l) => l.student_id === studentId && l.resolvido !== false)
    .slice()
    .sort((a, b) => a.reset_at.localeCompare(b.reset_at));

  let coveredOccurrences = 0;
  for (const log of resolvedLogs) {
    if (typeof log.ciclo_coberto_ate === 'number' && log.ciclo_coberto_ate >= 0) {
      coveredOccurrences = Math.max(coveredOccurrences, log.ciclo_coberto_ate);
    } else {
      const countAtReset = studentOccs.filter((o) => o.created_at <= log.reset_at).length;
      const cycleMultiple = Math.floor(countAtReset / safeThreshold) * safeThreshold;
      const inferred =
        cycleMultiple > 0 ? cycleMultiple : Math.min(totalOccurrences, countAtReset);
      coveredOccurrences = Math.max(coveredOccurrences, inferred);
    }
  }

  const effectiveCount = Math.max(0, totalOccurrences - coveredOccurrences);
  return {
    totalOccurrences,
    coveredOccurrences,
    effectiveCount,
    completedCycles: resolvedLogs.length,
  };
}

/**
 * Calcula o novo marco `ciclo_coberto_ate` ao concluir/encerrar um alerta.
 */
export function computeNextCoveredCycleCount(
  totalOccurrences: number,
  previousCovered: number,
  alertThreshold: number
): number {
  const safeThreshold = Math.max(1, Math.floor(alertThreshold || 1));
  const fullCycles = Math.floor(totalOccurrences / safeThreshold) * safeThreshold;
  return Math.max(previousCovered, fullCycles > 0 ? fullCycles : totalOccurrences);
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
