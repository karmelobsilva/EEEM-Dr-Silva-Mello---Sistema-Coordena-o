import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  ExternalLink,
  FileText,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  AlertResetLog,
  ClassificacaoOcorrencia,
  Occurrence,
  Student,
  Turno,
  UserPermissions,
  UserRole,
} from '../types/school';
import {
  filterRegimentoByClassificacao,
  REGIMENTO_SEDU_ES,
} from '../data/regimento-sedu';
import {
  formatDateBr,
  generateUuid,
  isStudentAdult,
  sanitizeExternalUrl,
} from '../lib/normalizers';
import { classifySuspensionDays, getCyclicAlertMetrics } from '../lib/alerts';
import { SeverityTag } from './ui/SeverityTag';
import { ConfirmDialog } from './ui/ConfirmDialog';

const MEDIDAS_PADRONIZADAS = [
  'Advertência verbal e registro',
  'Advertência verbal, registro e suspensão',
  'Orientação pedagógica e diálogo com o estudante',
  'Convocação dos responsáveis',
  'Registro para acompanhamento',
  'Encaminhamento à Direção / Conselho de Escola',
] as const;

const MEDIDA_OUTRO_KEY = '__OUTRO__';

function isSuspensaoMedida(text: string): boolean {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .includes('suspens');
}

interface OccurrencesModuleProps {
  anoLetivo: string;
  turno: Turno;
  onChangeTurno: (t: Turno) => void;
  students: Student[];
  occurrences: Occurrence[];
  auditLogs: AlertResetLog[];
  alertThreshold: number;
  userDisplayName: string;
  userRole: UserRole;
  permissions: UserPermissions;
  getEffectiveAlertCount: (studentId: string) => number;
  onSaveOccurrence: (occ: Occurrence, isEdit: boolean) => Promise<void>;
  onDeleteOccurrence: (occ: Occurrence) => Promise<void>;
  onResetStudentAlert: (student: Student, justificativa: string) => Promise<void>;
  onOpenDossier: (student: Student) => void;
}

export const OccurrencesModule: React.FC<OccurrencesModuleProps> = ({
  anoLetivo,
  turno,
  students,
  occurrences,
  auditLogs,
  alertThreshold,
  userDisplayName,
  userRole,
  permissions,
  getEffectiveAlertCount,
  onSaveOccurrence,
  onDeleteOccurrence,
  onResetStudentAlert,
  onOpenDossier,
}) => {
  const canCreateOrEdit = userRole === 'ADMIN' || permissions.registrarOcorrencias;
  const canResetAlert = userRole === 'ADMIN' || permissions.resetarAlertas;
  const canViewDossier =
    userRole === 'ADMIN' || permissions.visualizarFichaIndividual;

  const turmasDisponiveis = useMemo(() => {
    const set = new Set(students.map((s) => s.turma));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [students]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedTurma, setSelectedTurma] = useState<string>('');
  const [studentQuery, setStudentQuery] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [dataOcorrencia, setDataOcorrencia] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [classificacao, setClassificacao] =
    useState<ClassificacaoOcorrencia>('LEVE');
  const [selectedRegId, setSelectedRegId] = useState<string>('');
  const [relato, setRelato] = useState<string>('');
  const [medidaPreset, setMedidaPreset] = useState<string>(MEDIDAS_PADRONIZADAS[0]);
  const [medidaComplemento, setMedidaComplemento] = useState<string>('');
  const [suspensaoOption, setSuspensaoOption] = useState<'2' | '5' | 'OUTRA'>('2');
  const [suspensaoDiasCustom, setSuspensaoDiasCustom] = useState<string>('1');
  const [assinadoProprioEstudante, setAssinadoProprioEstudante] = useState(false);

  const [historySearch, setHistorySearch] = useState('');
  const [historyFilterClass, setHistoryFilterClass] = useState<
    ClassificacaoOcorrencia | 'TODAS'
  >('TODAS');
  const [historyFilterTurma, setHistoryFilterTurma] = useState<string>('TODAS');
  const [onlyAlerts, setOnlyAlerts] = useState(false);

  const [pendingSaveOcc, setPendingSaveOcc] = useState<Occurrence | null>(null);
  const [pendingDeleteOcc, setPendingDeleteOcc] = useState<Occurrence | null>(null);
  const [resetTargetStudent, setResetTargetStudent] = useState<Student | null>(null);
  const [resetJustificativa, setResetJustificativa] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const studentsFilteredForForm = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return students
      .filter((s) => (!selectedTurma ? true : s.turma === selectedTurma))
      .filter((s) =>
        !q
          ? true
          : s.nome_completo.toLowerCase().includes(q) ||
            s.turma.toLowerCase().includes(q)
      )
      .sort((a, b) => a.nome_completo.localeCompare(b.nome_completo, 'pt-BR'));
  }, [students, selectedTurma, studentQuery]);

  const editingExistingOcc = useMemo(
    () => (editingId ? occurrences.find((o) => o.occurrence_id === editingId) || null : null),
    [editingId, occurrences]
  );

  // Remove Art. 219 — Inciso I da seleção manual (atrasos são registrados exclusivamente pela aba Atrasos)
  const regimentoOptions = useMemo(() => {
    const isEditingArt219I = (item: { id: string; artigo: string; inciso: string }) =>
      item.id === 'art219-I' &&
      Boolean(
        editingExistingOcc &&
          editingExistingOcc.artigo === item.artigo &&
          editingExistingOcc.inciso === item.inciso
      );
    const suggested = filterRegimentoByClassificacao(classificacao).filter(
      (item) => item.id !== 'art219-I' || isEditingArt219I(item)
    );
    if (suggested.length > 0) return suggested;
    return REGIMENTO_SEDU_ES.filter(
      (item) => item.id !== 'art219-I' || isEditingArt219I(item)
    );
  }, [classificacao, editingExistingOcc]);

  const selectedRegItem = useMemo(
    () =>
      regimentoOptions.find((r) => r.id === selectedRegId) || regimentoOptions[0],
    [selectedRegId, regimentoOptions]
  );

  const medidaRequiresSuspensao = useMemo(() => {
    const activeLabel =
      medidaPreset === MEDIDA_OUTRO_KEY ? medidaComplemento : medidaPreset;
    return isSuspensaoMedida(activeLabel);
  }, [medidaPreset, medidaComplemento]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.student_id === selectedStudentId) || null,
    [students, selectedStudentId]
  );

  const studentById = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of students) map.set(s.student_id, s);
    return map;
  }, [students]);

  const alertStudents = useMemo(() => {
    return students
      .filter((s) => s.status !== 'Transferido')
      .map((s) => {
        const metrics = getCyclicAlertMetrics(
          s.student_id,
          occurrences,
          auditLogs,
          alertThreshold
        );
        return {
          student: s,
          count: metrics.effectiveCount,
          metrics,
        };
      })
      .filter((item) => item.metrics.hasActiveAlert)
      .sort(
        (a, b) =>
          Number(b.metrics.triggeredBySevere) - Number(a.metrics.triggeredBySevere) ||
          b.count - a.count
      );
  }, [students, occurrences, auditLogs, alertThreshold]);

  const alertedStudentIds = useMemo(
    () => new Set(alertStudents.map((item) => item.student.student_id)),
    [alertStudents]
  );

  const filteredOccurrences = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return occurrences
      .filter((occ) =>
        historyFilterClass === 'TODAS' ? true : occ.classificacao === historyFilterClass
      )
      .filter((occ) =>
        historyFilterTurma === 'TODAS' ? true : occ.turma === historyFilterTurma
      )
      .filter((occ) => (onlyAlerts ? alertedStudentIds.has(occ.student_id) : true))
      .filter((occ) => {
        if (!q) return true;
        const st = studentById.get(occ.student_id);
        return (
          (st?.nome_completo || '').toLowerCase().includes(q) ||
          occ.turma.toLowerCase().includes(q) ||
          occ.artigo.toLowerCase().includes(q) ||
          occ.relato.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.data.localeCompare(a.data) || b.created_at.localeCompare(a.created_at));
  }, [
    occurrences,
    historyFilterClass,
    historyFilterTurma,
    onlyAlerts,
    historySearch,
    studentById,
    getEffectiveAlertCount,
    alertThreshold,
  ]);

  const handleClassificacaoChange = (nextClass: ClassificacaoOcorrencia) => {
    setClassificacao(nextClass);
    const list = filterRegimentoByClassificacao(nextClass).filter(
      (item) => item.id !== 'art219-I'
    );
    if (list[0]) {
      setSelectedRegId(list[0].id);
    }
    if (nextClass === 'RELATO') {
      setMedidaPreset('Registro para acompanhamento');
    }
  };

  const handleRegimentoChange = (regId: string) => {
    setSelectedRegId(regId);
  };

  const resetForm = () => {
    setEditingId(null);
    setRelato('');
    setMedidaPreset(MEDIDAS_PADRONIZADAS[0]);
    setMedidaComplemento('');
    setSuspensaoOption('2');
    setSuspensaoDiasCustom('1');
    setAssinadoProprioEstudante(false);
    setFormError(null);
  };

  const handleStartEdit = (occ: Occurrence) => {
    setEditingId(occ.occurrence_id);
    setSelectedTurma(occ.turma);
    setSelectedStudentId(occ.student_id);
    setDataOcorrencia(occ.data);
    setClassificacao(occ.classificacao);
    const matchedReg = REGIMENTO_SEDU_ES.find(
      (r) => r.artigo === occ.artigo && r.inciso === occ.inciso
    );
    if (matchedReg) setSelectedRegId(matchedReg.id);
    setRelato(occ.relato);

    const cleanedMedida = (occ.medida_aplicada || '')
      .replace(/\s*·?\s*Suspensão disciplinar de \d+ dia\(s\)\.?/gi, '')
      .trim();
    const matchedPreset = MEDIDAS_PADRONIZADAS.find(
      (m) => cleanedMedida === m || cleanedMedida.startsWith(`${m} — `)
    );
    if (matchedPreset) {
      setMedidaPreset(matchedPreset);
      setMedidaComplemento(
        cleanedMedida.length > matchedPreset.length
          ? cleanedMedida.slice(matchedPreset.length + 3).trim()
          : ''
      );
    } else if (cleanedMedida) {
      setMedidaPreset(MEDIDA_OUTRO_KEY);
      setMedidaComplemento(cleanedMedida);
    } else {
      setMedidaPreset(MEDIDAS_PADRONIZADAS[0]);
      setMedidaComplemento('');
    }

    const dias =
      typeof occ.suspensao_dias === 'number'
        ? occ.suspensao_dias
        : classifySuspensionDays(occ) ?? 0;
    if (dias === 5) {
      setSuspensaoOption('5');
      setSuspensaoDiasCustom('5');
    } else if (dias > 0 && dias !== 2) {
      setSuspensaoOption('OUTRA');
      setSuspensaoDiasCustom(String(dias));
    } else {
      setSuspensaoOption('2');
      setSuspensaoDiasCustom('2');
    }
    setAssinadoProprioEstudante(Boolean(occ.assinado_proprio_estudante));
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePrepareSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedStudent) {
      setFormError('Selecione um estudante para vincular o registro.');
      return;
    }
    if (!editingId && selectedStudent.status === 'Transferido') {
      const dt = selectedStudent.data_transferencia
        ? ` em ${formatDateBr(selectedStudent.data_transferencia)}`
        : '';
      setFormError(
        `Estudante transferido(a) de escola${dt}. Novos lançamentos de ocorrências estão bloqueados.`
      );
      return;
    }
    if (!selectedRegItem) {
      setFormError('Selecione o artigo e inciso do Regimento Escolar.');
      return;
    }
    if (!relato.trim()) {
      setFormError('Descreva o fato observado no campo Relato / Descrição.');
      return;
    }

    let resolvedSuspensaoDias: number | undefined = editingId ? 0 : undefined;
    if (medidaRequiresSuspensao) {
      if (suspensaoOption === '2') {
        resolvedSuspensaoDias = 2;
      } else if (suspensaoOption === '5') {
        resolvedSuspensaoDias = 5;
      } else if (suspensaoOption === 'OUTRA') {
        const parsed = parseInt(suspensaoDiasCustom, 10);
        if (Number.isNaN(parsed) || parsed < 1) {
          setFormError('Informe uma quantidade válida de dias de suspensão (mínimo 1 dia).');
          return;
        }
        resolvedSuspensaoDias = parsed;
      }
    }

    const baseMedida =
      medidaPreset === MEDIDA_OUTRO_KEY
        ? medidaComplemento.trim()
        : medidaComplemento.trim()
        ? `${medidaPreset} — ${medidaComplemento.trim()}`
        : medidaPreset;

    if (!baseMedida) {
      setFormError('Selecione ou especifique a medida educativa / encaminhamento.');
      return;
    }

    let finalMedida = baseMedida;
    if (
      medidaRequiresSuspensao &&
      resolvedSuspensaoDias &&
      resolvedSuspensaoDias > 0
    ) {
      finalMedida = `${baseMedida} · Suspensão disciplinar de ${resolvedSuspensaoDias} dia(s).`;
    }

    const now = new Date().toISOString();
    const existing = editingId
      ? occurrences.find((o) => o.occurrence_id === editingId)
      : undefined;

    const studentIsAdult = isStudentAdult(selectedStudent.data_nascimento);

    const payload: Occurrence = {
      occurrence_id: editingId || generateUuid(),
      student_id: selectedStudent.student_id,
      ano_letivo: anoLetivo,
      turno,
      turma: selectedStudent.turma,
      data: dataOcorrencia,
      classificacao,
      artigo: selectedRegItem.artigo,
      inciso: selectedRegItem.inciso,
      texto_regimento: selectedRegItem.texto,
      relato: relato.trim(),
      medida_aplicada: finalMedida,
      suspensao_dias: resolvedSuspensaoDias,
      assinado_proprio_estudante:
        studentIsAdult && assinadoProprioEstudante ? true : undefined,
      responsavel_registro: userDisplayName,
      created_at: existing?.created_at || now,
      updated_at: now,
    };

    setPendingSaveOcc(payload);
  };

  return (
    <div className="space-y-6">
      {/* Faixa de Alertas de Reincidência Ativos */}
      {alertStudents.length > 0 && (
        <section className="rounded-xl border border-red-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="rounded-lg bg-red-50 p-2 text-[#DC2626]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-sm font-bold text-[#0F172A]">
                  Estudantes em Alerta de Reincidência ({alertStudents.length})
                </h2>
                <p className="text-xs text-[#475569]">
                  Leves: limiar de {alertThreshold} registro(s) · Graves e Infracionais: alerta imediato · Relatos não contabilizam ({turno} · {anoLetivo})
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {alertStudents.map(({ student, count }) => (
              <div
                key={student.student_id}
                className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3"
              >
                <div className="min-w-0">
                  {canViewDossier ? (
                    <button
                      type="button"
                      onClick={() => onOpenDossier(student)}
                      className="truncate text-left text-sm font-semibold text-[#1C2F57] hover:underline block w-full"
                    >
                      {student.nome_completo}
                    </button>
                  ) : (
                    <p className="truncate text-left text-sm font-semibold text-[#1C2F57] block w-full">
                      {student.nome_completo}
                    </p>
                  )}
                  <p className="text-xs text-[#475569] tabular-nums">
                    {student.turma} ·{' '}
                    <span className="font-semibold text-[#DC2626]">
                      {count} ocorrências ativas
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {canViewDossier && (
                    <button
                      type="button"
                      onClick={() => onOpenDossier(student)}
                      className="rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#1C2F57] hover:bg-slate-50"
                    >
                      Dossiê
                    </button>
                  )}
                  {canResetAlert && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetTargetStudent(student);
                        setResetJustificativa('');
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-[#F08A1D] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#D97706]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Resolver</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Formulário Inteligente em Cascata */}
      {canCreateOrEdit ? (
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#1C2F57]">
                {editingId
                  ? 'Editar Ocorrência Disciplinar'
                  : 'Registrar Nova Ocorrência Disciplinar'}
              </h2>
              <p className="mt-0.5 text-xs text-[#475569]">
                Salva no Google Drive e sincroniza automaticamente na Ficha Google Doc
                em blocos formatados de texto.
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#475569] hover:bg-slate-50"
              >
                Cancelar edição
              </button>
            )}
          </div>

          {students.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-sm text-[#475569]">
              Nenhum estudante cadastrado no turno <strong>{turno}</strong> em{' '}
              <strong>{anoLetivo}</strong>. Solicite ao Administrador o cadastro ou
              importação de planilha em <em>Estudantes &amp; Planilha</em>.
            </div>
          ) : (
            <form onSubmit={handlePrepareSave} className="mt-5 space-y-5">
              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-[#DC2626]"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    1. Turma
                  </label>
                  <select
                    value={selectedTurma}
                    onChange={(e) => {
                      setSelectedTurma(e.target.value);
                      setSelectedStudentId('');
                    }}
                    className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                  >
                    <option value="">Todas as turmas</option>
                    {turmasDisponiveis.map((tm) => (
                      <option key={tm} value={tm}>
                        {tm}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Filtrar estudante
                  </label>
                  <div className="relative mt-1.5">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={studentQuery}
                      onChange={(e) => setStudentQuery(e.target.value)}
                      placeholder="Buscar por nome..."
                      className="w-full rounded-lg border border-[#E2E8F0] pl-9 pr-3 py-2 text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="md:col-span-5">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    2. Estudante ({studentsFilteredForForm.length})
                  </label>
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    required
                    className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                  >
                    <option value="">Selecione o estudante...</option>
                    {studentsFilteredForForm.map((s) => {
                      const isTransferred = s.status === 'Transferido';
                      const dt = s.data_transferencia
                        ? ` em ${formatDateBr(s.data_transferencia)}`
                        : '';
                      return (
                        <option
                          key={s.student_id}
                          value={s.student_id}
                          disabled={!editingId && isTransferred}
                        >
                          {s.nome_completo} ({s.turma})
                          {isTransferred ? ` — TRANSFERIDO${dt} (bloqueado)` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Classificação
                  </label>
                  <select
                    value={classificacao}
                    onChange={(e) =>
                      handleClassificacaoChange(
                        e.target.value as ClassificacaoOcorrencia
                      )
                    }
                    className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                  >
                    <option value="LEVE">Leve</option>
                    <option value="GRAVE">Grave</option>
                    <option value="INFRACIONAL">Ato Infracional</option>
                    <option value="RELATO">Relato</option>
                  </select>
                </div>

                <div className="md:col-span-6">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Artigo e Inciso (Regimento Escolar 2026)
                  </label>
                  <select
                    value={selectedRegItem?.id || ''}
                    onChange={(e) => handleRegimentoChange(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                  >
                    {regimentoOptions.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.artigo} · Inciso {item.inciso} — {item.titulo}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Data do Fato
                  </label>
                  <input
                    type="date"
                    value={dataOcorrencia}
                    onChange={(e) => setDataOcorrencia(e.target.value)}
                    required
                    className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                  />
                </div>
              </div>

              {classificacao === 'RELATO' && (
                <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-950">
                  <strong>Registro de Relato:</strong> relatos não contabilizam para alertas
                  disciplinares e são gravados em uma seção separada (<em>Registros de Relatos e Observações</em>) no Google Docs.
                </div>
              )}

              {selectedRegItem && (
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <p className="text-xs font-semibold text-[#1C2F57]">
                    Enquadramento Regimental (Por Extenso) · {selectedRegItem.artigo},
                    Inciso {selectedRegItem.inciso}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                    “{selectedRegItem.texto}”
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="md:col-span-6">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Relato / Descrição do Fato
                  </label>
                  <textarea
                    rows={3}
                    value={relato}
                    onChange={(e) => setRelato(e.target.value)}
                    required
                    placeholder="Descreva objetivamente os fatos, local, horário e envolvidos..."
                    className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-6 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A]">
                      Medida Educativa / Encaminhamento Aplicado
                    </label>
                    <select
                      value={medidaPreset}
                      onChange={(e) => setMedidaPreset(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                    >
                      {MEDIDAS_PADRONIZADAS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                      <option value={MEDIDA_OUTRO_KEY}>Outro (especificar)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#475569]">
                      {medidaPreset === MEDIDA_OUTRO_KEY
                        ? 'Especificar Medida / Encaminhamento*'
                        : 'Complemento da Medida (opcional)'}
                    </label>
                    <input
                      type="text"
                      value={medidaComplemento}
                      onChange={(e) => setMedidaComplemento(e.target.value)}
                      required={medidaPreset === MEDIDA_OUTRO_KEY}
                      placeholder={
                        medidaPreset === MEDIDA_OUTRO_KEY
                          ? 'Descreva a medida aplicada...'
                          : 'Detalhes adicionais, se houver...'
                      }
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                    />
                  </div>

                  {medidaRequiresSuspensao && (
                    <div className="grid grid-cols-1 gap-3 rounded-lg border border-orange-200 bg-orange-50/50 p-3 sm:grid-cols-12">
                      <div
                        className={
                          suspensaoOption === 'OUTRA' ? 'sm:col-span-8' : 'sm:col-span-12'
                        }
                      >
                        <label className="block text-xs font-semibold text-[#9A3412]">
                          Quantidade de dias de suspensão (alimenta Estatísticas)
                        </label>
                        <select
                          value={suspensaoOption}
                          onChange={(e) =>
                            setSuspensaoOption(e.target.value as '2' | '5' | 'OUTRA')
                          }
                          className="mt-1.5 w-full rounded-lg border border-orange-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                        >
                          <option value="2">2 dias</option>
                          <option value="5">5 dias</option>
                          <option value="OUTRA">Outra quantidade de dias</option>
                        </select>
                      </div>
                      {suspensaoOption === 'OUTRA' && (
                        <div className="sm:col-span-4">
                          <label className="block text-xs font-semibold text-[#9A3412]">
                            Qtd. Dias
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={suspensaoDiasCustom}
                            onChange={(e) => setSuspensaoDiasCustom(e.target.value)}
                            className="mt-1.5 w-full rounded-lg border border-orange-300 bg-white px-3 py-2 font-mono text-sm font-semibold text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A]">
                      Responsável pelo Registro
                    </label>
                    <input
                      type="text"
                      value={userDisplayName}
                      readOnly
                      className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] bg-slate-50 px-3 py-2 text-xs font-medium text-[#475569]"
                    />
                  </div>
                </div>
              </div>

              {selectedStudent && isStudentAdult(selectedStudent.data_nascimento) && (
                <label className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/60 px-3.5 py-2.5 text-xs text-[#0F172A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assinadoProprioEstudante}
                    onChange={(e) => setAssinadoProprioEstudante(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#1C2F57] shrink-0"
                  />
                  <span>
                    <strong className="text-[#1C2F57]">
                      O próprio estudante (maior de 18 anos) assinou os termos
                    </strong>{' '}
                    devido ao não comparecimento do responsável.
                  </span>
                </label>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {selectedStudent && canViewDossier ? (
                  <button
                    type="button"
                    onClick={() => onOpenDossier(selectedStudent)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C2F57] hover:underline"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#F08A1D]" />
                    <span>
                      Visualizar dossiê atual de {selectedStudent.nome_completo}
                    </span>
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1C2F57] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#142240] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  <span>
                    {editingId
                      ? 'Atualizar e Sincronizar Doc'
                      : 'Registrar e Sincronizar Doc'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </section>
      ) : (
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-xs text-[#475569]">
          Seu perfil possui acesso apenas para consulta dos registros disciplinares.
        </section>
      )}

      {/* Histórico de Ocorrências */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col gap-4 border-b border-[#E2E8F0] pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F172A]">
              Histórico de Ocorrências ({filteredOccurrences.length})
            </h2>
            <p className="text-xs text-[#475569]">
              Ano Letivo {anoLetivo} · Turno {turno}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Buscar aluno, artigo ou relato..."
                className="w-56 rounded-lg border border-[#E2E8F0] pl-8 pr-3 py-1.5 text-xs text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
              />
            </div>

            <select
              value={historyFilterTurma}
              onChange={(e) => setHistoryFilterTurma(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
            >
              <option value="TODAS">Todas as turmas</option>
              {turmasDisponiveis.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              value={historyFilterClass}
              onChange={(e) =>
                setHistoryFilterClass(
                  e.target.value as ClassificacaoOcorrencia | 'TODAS'
                )
              }
              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
            >
              <option value="TODAS">Todas classificações</option>
              <option value="LEVE">Leve</option>
              <option value="GRAVE">Grave</option>
              <option value="INFRACIONAL">Ato Infracional</option>
              <option value="RELATO">Relato</option>
            </select>

            <button
              type="button"
              onClick={() => setOnlyAlerts((v) => !v)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                onlyAlerts
                  ? 'border-[#DC2626] bg-red-50 text-[#DC2626]'
                  : 'border-[#E2E8F0] bg-white text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Somente em alerta
            </button>
          </div>
        </div>

        {filteredOccurrences.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#475569]">
            Nenhuma ocorrência encontrada para os filtros selecionados.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                <tr>
                  <th className="px-3.5 py-3 font-semibold">Data</th>
                  <th className="px-3.5 py-3 font-semibold">Estudante &amp; Turma</th>
                  <th className="px-3.5 py-3 font-semibold">Classificação</th>
                  <th className="px-3.5 py-3 font-semibold">Regimento</th>
                  <th className="px-3.5 py-3 font-semibold">Relato &amp; Medida</th>
                  <th className="px-3.5 py-3 font-semibold">Responsável</th>
                  <th className="px-3.5 py-3 font-semibold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredOccurrences.map((occ) => {
                  const st = studentById.get(occ.student_id);
                  const activeCount = getEffectiveAlertCount(occ.student_id);
                  const isAlert = alertedStudentIds.has(occ.student_id);
                  const safeDocUrl = sanitizeExternalUrl(st?.google_doc_url);
                  const cleanAuthor = occ.responsavel_registro
                    .replace(/\s*\([^)]*@[^)]*\)\s*/g, '')
                    .trim();

                  return (
                    <tr key={occ.occurrence_id} className="hover:bg-slate-50/70">
                      <td className="px-3.5 py-3 font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                        {formatDateBr(occ.data)}
                      </td>
                      <td className="px-3.5 py-3">
                        {st ? (
                          <div>
                            {canViewDossier ? (
                              <button
                                type="button"
                                onClick={() => onOpenDossier(st)}
                                className="font-semibold text-[#1C2F57] hover:underline text-left"
                              >
                                {st.nome_completo}
                              </button>
                            ) : (
                              <span className="font-semibold text-[#1C2F57] text-left block">
                                {st.nome_completo}
                              </span>
                            )}
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#475569]">
                              <span>{occ.turma}</span>
                              {st.status === 'Transferido' && (
                                <span className="rounded bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white">
                                  {st.data_transferencia
                                    ? `TRANSFERIDO EM ${formatDateBr(st.data_transferencia)}`
                                    : 'TRANSFERIDO'}
                                </span>
                              )}
                              {st.status !== 'Transferido' && isAlert && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-[#DC2626]">
                                    Alerta ({activeCount})
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[#475569]">
                            Estudante removido ({occ.turma})
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3">
                        <SeverityTag classificacao={occ.classificacao} />
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap font-medium text-[#1C2F57]">
                        {occ.artigo} · Inc. {occ.inciso}
                      </td>
                      <td className="px-3.5 py-3 max-w-md">
                        <p className="text-[#0F172A] line-clamp-2">{occ.relato}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#475569]">
                          <span className="line-clamp-1">Medida: {occ.medida_aplicada}</span>
                          {typeof occ.suspensao_dias === 'number' && occ.suspensao_dias > 0 && (
                            <span className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-[#DC2626] whitespace-nowrap">
                              Suspensão: {occ.suspensao_dias} dia(s)
                            </span>
                          )}
                          {occ.assinado_proprio_estudante && (
                            <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-900 whitespace-nowrap">
                              Assin. próprio estudante (18+)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-[#475569] whitespace-nowrap">
                        {cleanAuthor}
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {st && canViewDossier && (
                            <button
                              type="button"
                              onClick={() => onOpenDossier(st)}
                              title="Abrir Dossiê no Sistema"
                              className="rounded-md border border-[#E2E8F0] p-1.5 text-[#1C2F57] hover:bg-slate-100"
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {safeDocUrl && (
                            <a
                              href={safeDocUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Abrir Google Doc no Drive"
                              className="rounded-md border border-[#E2E8F0] p-1.5 text-[#F08A1D] hover:bg-slate-100"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          {canCreateOrEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleStartEdit(occ)}
                                title="Editar ocorrência"
                                className="rounded-md border border-[#E2E8F0] p-1.5 text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteOcc(occ)}
                                title="Excluir ocorrência"
                                className="rounded-md border border-[#E2E8F0] p-1.5 text-[#DC2626] hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingSaveOcc)}
        title={
          editingId
            ? 'Confirmar atualização de ocorrência e Google Doc?'
            : 'Confirmar registro de ocorrência e sincronização no Google Docs?'
        }
        description="Esta operação atualizará o arquivo base_ocorrencias.json no Google Drive e sincronizará a ficha individual do estudante no Google Docs."
        details={
          pendingSaveOcc
            ? [
                `Estudante: ${studentById.get(pendingSaveOcc.student_id)?.nome_completo || '—'} (${pendingSaveOcc.turma})`,
                `Classificação: ${pendingSaveOcc.classificacao} · ${pendingSaveOcc.artigo}, Inciso ${pendingSaveOcc.inciso}`,
                `Data: ${formatDateBr(pendingSaveOcc.data)}`,
                pendingSaveOcc.suspensao_dias
                  ? `Suspensão: ${pendingSaveOcc.suspensao_dias} dia(s)`
                  : 'Sem suspensão aplicada',
              ]
            : undefined
        }
        confirmLabel={editingId ? 'Atualizar e Sincronizar' : 'Salvar e Sincronizar'}
        isProcessing={isSubmitting}
        onCancel={() => setPendingSaveOcc(null)}
        onConfirm={async () => {
          if (!pendingSaveOcc) return;
          setIsSubmitting(true);
          try {
            await onSaveOccurrence(pendingSaveOcc, Boolean(editingId));
            setPendingSaveOcc(null);
            resetForm();
          } finally {
            setIsSubmitting(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteOcc)}
        variant="danger"
        title="Excluir registro disciplinar?"
        description="A ocorrência será removida de base_ocorrencias.json e a ficha no Google Doc do estudante será atualizada automaticamente."
        details={
          pendingDeleteOcc
            ? [
                `Estudante: ${studentById.get(pendingDeleteOcc.student_id)?.nome_completo || '—'}`,
                `Data: ${formatDateBr(pendingDeleteOcc.data)} · ${pendingDeleteOcc.artigo}, Inciso ${pendingDeleteOcc.inciso}`,
              ]
            : undefined
        }
        confirmLabel="Excluir Ocorrência"
        isProcessing={isSubmitting}
        onCancel={() => setPendingDeleteOcc(null)}
        onConfirm={async () => {
          if (!pendingDeleteOcc) return;
          setIsSubmitting(true);
          try {
            await onDeleteOccurrence(pendingDeleteOcc);
            setPendingDeleteOcc(null);
          } finally {
            setIsSubmitting(false);
          }
        }}
      />

      {resetTargetStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-amber-50 p-2 text-[#F08A1D]">
                <UserCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#0F172A]">
                  Resolver Alerta de Reincidência
                </h3>
                <p className="mt-1 text-xs text-[#475569]">
                  Estudante: <strong>{resetTargetStudent.nome_completo}</strong> (
                  {resetTargetStudent.turma}) · Contagem ativa:{' '}
                  <strong>{getEffectiveAlertCount(resetTargetStudent.student_id)}</strong>
                </p>
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-[#0F172A]">
                Justificativa / Encaminhamento realizado
              </label>
              <textarea
                rows={3}
                value={resetJustificativa}
                onChange={(e) => setResetJustificativa(e.target.value)}
                placeholder="Ex.: Reunião presencial realizada com os responsáveis com assinatura de Termo de Compromisso..."
                className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setResetTargetStudent(null)}
                disabled={isSubmitting}
                className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={resetJustificativa.trim().length < 5 || isSubmitting}
                onClick={async () => {
                  setIsSubmitting(true);
                  try {
                    await onResetStudentAlert(
                      resetTargetStudent,
                      resetJustificativa.trim()
                    );
                    setResetTargetStudent(null);
                    setResetJustificativa('');
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                className="rounded-lg bg-[#F08A1D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D97706] disabled:opacity-50"
              >
                {isSubmitting ? 'Registrando...' : 'Confirmar Resolução'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
