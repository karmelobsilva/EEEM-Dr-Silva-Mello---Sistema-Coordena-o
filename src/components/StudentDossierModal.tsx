import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FilePlus2,
  FileText,
  Lock,
  MapPin,
  Phone,
  RefreshCw,
  Save,
  Shield,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AcompanhamentoSetorial,
  AlertResetLog,
  ClassificacaoOcorrencia,
  ConvocacaoRecord,
  ConvocacaoSetor,
  HistoricoAnoAnterior,
  Occurrence,
  Student,
} from '../types/school';
import {
  filterRegimentoByClassificacao,
  REGIMENTO_SEDU_ES,
} from '../data/regimento-sedu';
import { classifySuspensionDays, getCyclicAlertMetrics } from '../lib/alerts';
import {
  formatDateBr,
  formatDateTimeBr,
  isStudentAdult,
  sanitizeExternalUrl,
} from '../lib/normalizers';
import { SeverityTag } from './ui/SeverityTag';
import { DrivePhoto } from './ui/DrivePhoto';

const SETOR_TAG_STYLES: Record<AcompanhamentoSetorial, string> = {
  AEE: 'border-purple-200 bg-purple-100 text-purple-900',
  APOIE: 'border-teal-200 bg-teal-100 text-teal-900',
  PEDAGÓGICO: 'border-amber-200 bg-amber-100 text-amber-900',
};

const CONVOCACAO_SETOR_BADGE_STYLES: Record<ConvocacaoSetor, string> = {
  COORDENAÇÃO: 'border-blue-300 bg-blue-100 text-blue-900',
  PEDAGÓGICO: 'border-emerald-300 bg-emerald-100 text-emerald-900',
  APIOE: 'border-purple-300 bg-purple-100 text-purple-900',
};

function buildInitialHistorico(student: Student): HistoricoAnoAnterior {
  const h = student.historico_ano_anterior;
  return {
    atosLeves: typeof h?.atosLeves === 'number' ? Math.max(0, h.atosLeves) : 0,
    atosGraves: typeof h?.atosGraves === 'number' ? Math.max(0, h.atosGraves) : 0,
    atosInfracionais:
      typeof h?.atosInfracionais === 'number' ? Math.max(0, h.atosInfracionais) : 0,
    suspensoes: h?.suspensoes || '',
    observacoes: h?.observacoes ?? student.historico_2025 ?? '',
  };
}

function stripAutoSuspensionSuffix(text: string): string {
  return text
    .replace(/\s*·?\s*Suspensão disciplinar de \d+ dia\(s\)\.?/gi, '')
    .trim();
}

interface StudentDossierModalProps {
  student: Student | null;
  accessToken: string | null;
  occurrences: Occurrence[];
  auditLogs: AlertResetLog[];
  convocacoes?: ConvocacaoRecord[];
  anoLetivo: string;
  alertThreshold: number;
  effectiveCount: number;
  isSyncingDoc: boolean;
  canViewAcompanhamentos?: boolean;
  canEditOccurrences?: boolean;
  canManageConvocacoes?: boolean;
  onSyncDoc: (student: Student) => Promise<void>;
  onSaveHistoryAnoAnterior: (
    student: Student,
    historico: HistoricoAnoAnterior
  ) => Promise<void>;
  onUpdateOccurrence?: (occ: Occurrence) => Promise<void>;
  onConcludeConvocacao?: (record: ConvocacaoRecord) => Promise<void>;
  onAddTermoCienciaDoc?: (
    record: ConvocacaoRecord,
    student: Student
  ) => Promise<void>;
  onToggleConvocacaoAssinaturaMaiorIdade?: (
    record: ConvocacaoRecord,
    value: boolean
  ) => Promise<void>;
  onSavePedagogicoComunicado?: (
    student: Student,
    comunicado: boolean,
    data?: string
  ) => Promise<void>;
  onAddPatrulhaEscolarRegistro?: (
    student: Student,
    data: string,
    observacao?: string
  ) => Promise<void>;
  onRemovePatrulhaEscolarRegistro?: (
    student: Student,
    registroId: string
  ) => Promise<void>;
  onOpenResetAlert?: (student: Student) => void;
  onClose: () => void;
}

export const StudentDossierModal: React.FC<StudentDossierModalProps> = ({
  student,
  accessToken,
  occurrences,
  auditLogs,
  convocacoes = [],
  anoLetivo,
  alertThreshold,
  effectiveCount,
  isSyncingDoc,
  canViewAcompanhamentos = false,
  canEditOccurrences = false,
  canManageConvocacoes = false,
  onSyncDoc,
  onSaveHistoryAnoAnterior,
  onUpdateOccurrence,
  onConcludeConvocacao,
  onAddTermoCienciaDoc,
  onToggleConvocacaoAssinaturaMaiorIdade,
  onSavePedagogicoComunicado,
  onAddPatrulhaEscolarRegistro,
  onRemovePatrulhaEscolarRegistro,
  onOpenResetAlert,
  onClose,
}) => {
  const [historyDraft, setHistoryDraft] = useState<HistoricoAnoAnterior>({
    atosLeves: 0,
    atosGraves: 0,
    atosInfracionais: 0,
    suspensoes: '',
    observacoes: '',
  });
  const [saveState, setSaveState] = useState<
    'idle' | 'pending' | 'saving' | 'saved' | 'error'
  >('idle');
  const [saveErrorMsg, setSaveErrorMsg] = useState<string>('');
  const lastSavedKeyRef = useRef<string>('');
  const studentIdRef = useRef<string>('');

  // Estados de edição de ocorrência na Ficha Individual
  const [editingOcc, setEditingOcc] = useState<Occurrence | null>(null);
  const [editData, setEditData] = useState('');
  const [editClassificacao, setEditClassificacao] =
    useState<ClassificacaoOcorrencia>('LEVE');
  const [editRegId, setEditRegId] = useState('');
  const [editRelato, setEditRelato] = useState('');
  const [editMedida, setEditMedida] = useState('');
  const [editSuspensaoOption, setEditSuspensaoOption] = useState<
    'NENHUMA' | '2' | '5' | 'OUTRA'
  >('NENHUMA');
  const [editSuspensaoDiasCustom, setEditSuspensaoDiasCustom] = useState('1');
  const [editAssinadoMaiorIdade, setEditAssinadoMaiorIdade] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingOcc, setIsSavingOcc] = useState(false);

  // Estados de Conclusão de Atendimento & Termo de Ciência no Google Docs
  const [concludingConvId, setConcludingConvId] = useState<string | null>(null);
  const [insertingTermoConvId, setInsertingTermoConvId] = useState<string | null>(
    null
  );
  const [togglingMaiorIdadeConvId, setTogglingMaiorIdadeConvId] = useState<string | null>(
    null
  );
  const [attendanceError, setAttendanceError] = useState<string | null>(null);

  // Estados para indicadores institucionais: Lista do Pedagógico & Patrulha Escolar
  const todayIsoLocal = new Date().toISOString().slice(0, 10);
  const [pedagogicoComunicado, setPedagogicoComunicado] = useState(false);
  const [pedagogicoData, setPedagogicoData] = useState(todayIsoLocal);
  const [isSavingPedagogico, setIsSavingPedagogico] = useState(false);
  const [pedagogicoSavedMsg, setPedagogicoSavedMsg] = useState<string | null>(null);

  const [patrulhaData, setPatrulhaData] = useState(todayIsoLocal);
  const [patrulhaObs, setPatrulhaObs] = useState('');
  const [isSavingPatrulha, setIsSavingPatrulha] = useState(false);

  useEffect(() => {
    if (!student) {
      studentIdRef.current = '';
      setEditingOcc(null);
      setAttendanceError(null);
      return;
    }
    if (studentIdRef.current !== student.student_id) {
      studentIdRef.current = student.student_id;
      const initial = buildInitialHistorico(student);
      setHistoryDraft(initial);
      lastSavedKeyRef.current = JSON.stringify(initial);
      setSaveState('idle');
      setSaveErrorMsg('');
      setEditingOcc(null);
      setEditError(null);
      setAttendanceError(null);
      setPedagogicoComunicado(Boolean(student.pedagogico_pais_comunicados));
      setPedagogicoData(student.pedagogico_comunicado_data || todayIsoLocal);
      setPedagogicoSavedMsg(null);
      setPatrulhaData(todayIsoLocal);
      setPatrulhaObs('');
    }
  }, [student, todayIsoLocal]);

  // Auto-save com debounce de 1,5s após alteração dos campos do ano anterior
  useEffect(() => {
    if (!student) return;
    const draftKey = JSON.stringify(historyDraft);
    if (draftKey === lastSavedKeyRef.current) return;

    setSaveState('pending');
    const timer = setTimeout(async () => {
      setSaveState('saving');
      setSaveErrorMsg('');
      try {
        await onSaveHistoryAnoAnterior(student, historyDraft);
        lastSavedKeyRef.current = draftKey;
        setSaveState('saved');
      } catch (err) {
        setSaveState('error');
        setSaveErrorMsg(
          err instanceof Error ? err.message : 'Falha ao sincronizar histórico.'
        );
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [historyDraft, student, onSaveHistoryAnoAnterior]);

  const editRegimentoOptions = useMemo(() => {
    const filtered = filterRegimentoByClassificacao(editClassificacao).filter(
      (item) => item.id !== 'art219-I' || (editingOcc && editingOcc.artigo === item.artigo && editingOcc.inciso === item.inciso)
    );
    if (filtered.length > 0) return filtered;
    return REGIMENTO_SEDU_ES.filter(
      (item) => item.id !== 'art219-I' || (editingOcc && editingOcc.artigo === item.artigo && editingOcc.inciso === item.inciso)
    );
  }, [editClassificacao, editingOcc]);

  const selectedEditRegItem = useMemo(
    () =>
      REGIMENTO_SEDU_ES.find((r) => r.id === editRegId) || editRegimentoOptions[0],
    [editRegId, editRegimentoOptions]
  );

  if (!student) return null;

  const handleManualSaveHistory = async () => {
    setSaveState('saving');
    setSaveErrorMsg('');
    const draftKey = JSON.stringify(historyDraft);
    try {
      await onSaveHistoryAnoAnterior(student, historyDraft);
      lastSavedKeyRef.current = draftKey;
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      setSaveErrorMsg(
        err instanceof Error ? err.message : 'Falha ao sincronizar histórico.'
      );
    }
  };

  const handleStartEditOccurrence = (occ: Occurrence) => {
    setEditingOcc(occ);
    setEditData(occ.data);
    setEditClassificacao(occ.classificacao);
    const matchedReg = REGIMENTO_SEDU_ES.find(
      (r) => r.artigo === occ.artigo && r.inciso === occ.inciso
    );
    setEditRegId(matchedReg?.id || '');
    setEditRelato(occ.relato);
    setEditMedida(occ.medida_aplicada || '');
    const dias =
      typeof occ.suspensao_dias === 'number'
        ? occ.suspensao_dias
        : classifySuspensionDays(occ) ?? 0;
    if (dias === 2) {
      setEditSuspensaoOption('2');
      setEditSuspensaoDiasCustom('2');
    } else if (dias === 5) {
      setEditSuspensaoOption('5');
      setEditSuspensaoDiasCustom('5');
    } else if (dias > 0) {
      setEditSuspensaoOption('OUTRA');
      setEditSuspensaoDiasCustom(String(dias));
    } else {
      setEditSuspensaoOption('NENHUMA');
      setEditSuspensaoDiasCustom('1');
    }
    setEditAssinadoMaiorIdade(Boolean(occ.assinado_proprio_estudante));
    setEditError(null);
  };

  const handleSubmitEditOccurrence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOcc || !onUpdateOccurrence) return;
    setEditError(null);

    if (!editRelato.trim()) {
      setEditError('Informe o relato da ocorrência.');
      return;
    }

    let resolvedSuspensaoDias = 0;
    if (editSuspensaoOption === '2') {
      resolvedSuspensaoDias = 2;
    } else if (editSuspensaoOption === '5') {
      resolvedSuspensaoDias = 5;
    } else if (editSuspensaoOption === 'OUTRA') {
      const parsed = parseInt(editSuspensaoDiasCustom, 10);
      if (Number.isNaN(parsed) || parsed < 1) {
        setEditError('Informe uma quantidade válida de dias de suspensão (mínimo 1).');
        return;
      }
      resolvedSuspensaoDias = parsed;
    }

    const baseMedida =
      stripAutoSuspensionSuffix(editMedida) ||
      selectedEditRegItem?.medidaSugerida ||
      '';
    let finalMedida = baseMedida;
    if (resolvedSuspensaoDias > 0 && !finalMedida.toLowerCase().includes('suspens')) {
      finalMedida = finalMedida
        ? `${finalMedida} · Suspensão disciplinar de ${resolvedSuspensaoDias} dia(s).`
        : `Suspensão disciplinar de ${resolvedSuspensaoDias} dia(s).`;
    }

    const updatedOcc: Occurrence = {
      ...editingOcc,
      data: editData || editingOcc.data,
      classificacao: editClassificacao,
      artigo: selectedEditRegItem?.artigo || editingOcc.artigo,
      inciso: selectedEditRegItem?.inciso || editingOcc.inciso,
      texto_regimento: selectedEditRegItem?.texto || editingOcc.texto_regimento,
      relato: editRelato.trim(),
      medida_aplicada: finalMedida,
      suspensao_dias: resolvedSuspensaoDias,
      assinado_proprio_estudante: editAssinadoMaiorIdade || undefined,
      updated_at: new Date().toISOString(),
    };

    setIsSavingOcc(true);
    try {
      await onUpdateOccurrence(updatedOcc);
      setEditingOcc(null);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Não foi possível salvar a edição.'
      );
    } finally {
      setIsSavingOcc(false);
    }
  };

  const handleConcludeClick = async (record: ConvocacaoRecord) => {
    if (!onConcludeConvocacao) return;
    setAttendanceError(null);
    setConcludingConvId(record.id);
    try {
      await onConcludeConvocacao(record);
    } catch (err) {
      setAttendanceError(
        err instanceof Error ? err.message : 'Erro ao concluir atendimento.'
      );
    } finally {
      setConcludingConvId(null);
    }
  };

  const handleInsertTermoClick = async (record: ConvocacaoRecord) => {
    if (!onAddTermoCienciaDoc || record.status !== 'CONCLUIDA') return;
    setAttendanceError(null);
    setInsertingTermoConvId(record.id);
    try {
      await onAddTermoCienciaDoc(record, student);
    } catch (err) {
      setAttendanceError(
        err instanceof Error
          ? err.message
          : 'Falha ao inserir Termo de Ciência no Google Docs.'
      );
    } finally {
      setInsertingTermoConvId(null);
    }
  };

  const studentOccurrences = occurrences
    .filter((o) => o.student_id === student.student_id)
    .sort((a, b) => b.data.localeCompare(a.data));

  const studentResets = auditLogs
    .filter((l) => l.student_id === student.student_id)
    .sort((a, b) => b.reset_at.localeCompare(a.reset_at));

  const studentConvocacoes = convocacoes
    .filter(
      (c) =>
        c.student_id === student.student_id &&
        (!c.ano_letivo || c.ano_letivo === anoLetivo) &&
        c.status !== 'ENCAMINHADA_CONSELHO_TUTELAR'
    )
    .slice()
    .sort(
      (a, b) =>
        b.updated_at.localeCompare(a.updated_at) ||
        b.dataConvocacao.localeCompare(a.dataConvocacao)
    );

  const safeDocUrl = sanitizeExternalUrl(student.google_doc_url);
  const isTransferred = student.status === 'Transferido';
  const transferDateBr = student.data_transferencia
    ? formatDateBr(student.data_transferencia)
    : '';
  const alertMetrics = getCyclicAlertMetrics(
    student.student_id,
    occurrences,
    auditLogs,
    alertThreshold
  );
  const isAlert = !isTransferred && alertMetrics.hasActiveAlert;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dossier-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xl">
        {/* Cabeçalho Institucional */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] bg-[#1C2F57] px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <img
              src="/images/logo-silva-mello.png"
              alt="Brasão EEEM Dr. Silva Mello"
              className="h-10 w-10 rounded-lg bg-white p-1 object-contain"
            />
            <div>
              <p className="text-[11px] font-medium text-slate-200">
                SEDU-ES · EEEM Dr. Silva Mello · Programa Escola do Futuro
              </p>
              <h2 id="dossier-modal-title" className="text-base font-bold">
                Ficha Individual de Acompanhamento Disciplinar ({anoLetivo})
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSyncDoc(student)}
              disabled={isSyncingDoc}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F08A1D] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#D97706] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncingDoc ? 'animate-spin' : ''}`} />
              <span>{isSyncingDoc ? 'Sincronizando...' : 'Sincronizar Google Doc'}</span>
            </button>

            {safeDocUrl && (
              <a
                href={safeDocUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/25 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Abrir no Google Docs</span>
              </a>
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-200 transition-colors hover:bg-white/15 hover:text-white"
              aria-label="Fechar dossiê"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Corpo com scroll */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Bloco 1: Identificação */}
          <div className="flex flex-col gap-5 border-b border-[#E2E8F0] pb-6 sm:flex-row sm:items-start">
            <DrivePhoto
              accessToken={accessToken}
              driveFileId={student.foto_drive_id}
              externalUrl={student.foto_url}
              studentName={student.nome_completo}
              className="h-28 w-24 rounded-xl shrink-0"
              textClassName="font-display text-2xl font-bold"
            />

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-xl font-bold text-[#0F172A]">
                    {student.nome_completo}
                  </h3>
                  {isTransferred && (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-red-400 bg-[#DC2626] px-2.5 py-1 text-xs font-bold text-white shadow-xs">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {transferDateBr
                        ? `TRANSFERIDO EM ${transferDateBr}`
                        : 'TRANSFERIDO DE ESCOLA'}
                    </span>
                  )}
                </div>
                {isAlert && (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-bold text-[#DC2626]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    ALERTA ATIVO ({effectiveCount}/{alertThreshold})
                  </span>
                )}
              </div>

              {isTransferred && (
                <div
                  role="status"
                  className="mt-2.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]"
                >
                  Estudante transferido(a) de escola
                  {transferDateBr ? ` em ${transferDateBr}` : ''}. O histórico
                  escolar foi mantido para consulta e novos lançamentos de ocorrências
                  e atrasos estão bloqueados.
                </div>
              )}

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                <span className="font-medium text-[#0F172A]">{student.turno}</span>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[#0F172A]">{student.turma}</span>
                {student.ano_escolaridade && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{student.ano_escolaridade}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>Nascimento: {formatDateBr(student.data_nascimento)}</span>
                {student.id_seges && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px]">
                      SEGES: {student.id_seges}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px]">
                  UUID: {student.student_id.slice(0, 8)}
                </span>
              </div>

              {student.endereco_unificado && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-[#475569]">
                  <MapPin className="h-3.5 w-3.5 text-[#F08A1D] shrink-0" />
                  <span>{student.endereco_unificado}</span>
                </p>
              )}

              {canViewAcompanhamentos && (student.acompanhamentos || []).length > 0 && (
                <div className="mt-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C2F57]">
                      <Shield className="h-3.5 w-3.5 text-[#F08A1D]" />
                      <span>Acompanhamento Setorial Ativo</span>
                    </span>
                    <span className="text-[10px] font-medium text-[#475569]">
                      Somente visualização · Não exportado ao Google Docs
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {(student.acompanhamentos || []).map((setor) => (
                      <span
                        key={setor}
                        className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-bold ${SETOR_TAG_STYLES[setor]}`}
                      >
                        {setor}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg bg-[#F8FAFC] p-3 border border-[#E2E8F0]">
                  <p className="text-xs font-semibold text-[#1C2F57]">Filiação</p>
                  <p className="mt-1 text-xs text-[#475569]">
                    <strong className="text-[#0F172A]">Mãe:</strong>{' '}
                    {student.filiacao.mae || 'Não informada'}
                  </p>
                  <p className="mt-0.5 text-xs text-[#475569]">
                    <strong className="text-[#0F172A]">Pai:</strong>{' '}
                    {student.filiacao.pai || 'Não informado'}
                  </p>
                </div>

                <div className="rounded-lg bg-[#F8FAFC] p-3 border border-[#E2E8F0]">
                  <p className="text-xs font-semibold text-[#1C2F57]">
                    Contatos de Emergência
                  </p>
                  {student.contatos.length === 0 ? (
                    <p className="mt-1 text-xs text-[#475569]">Nenhum contato cadastrado.</p>
                  ) : (
                    <ul className="mt-1 space-y-1">
                      {student.contatos.map((c, idx) => (
                        <li
                          key={idx}
                          className="flex items-center gap-1.5 text-xs text-[#475569]"
                        >
                          <Phone className="h-3 w-3 text-[#F08A1D] shrink-0" />
                          <span className="font-medium text-[#0F172A]">{c.nome}</span>
                          <span>({c.parentesco})</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{c.telefone}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Bloco de Atendimento aos Responsáveis & Termo de Ciência no Google Docs */}
          {studentConvocacoes.length > 0 && (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#1C2F57]">
                  <UserCheck className="h-4 w-4 text-[#F08A1D]" />
                  <span>
                    Atendimento Presencial & Termo de Ciência ({studentConvocacoes.length})
                  </span>
                </div>
                <span className="text-[11px] font-medium text-[#475569]">
                  1º Conclua o atendimento · 2º Insira o Termo de Ciência no Google Docs
                </span>
              </div>

              {attendanceError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#DC2626]">
                  {attendanceError}
                </div>
              )}

              <div className="space-y-3">
                {studentConvocacoes.map((conv) => {
                  const isConcluded = conv.status === 'CONCLUIDA';
                  const isConcluding = concludingConvId === conv.id;
                  const isInsertingTermo = insertingTermoConvId === conv.id;

                  return (
                    <div
                      key={conv.id}
                      className={`rounded-xl border p-4 space-y-3 bg-white ${
                        isConcluded ? 'border-emerald-200' : 'border-[#E2E8F0]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-[#1C2F57]">
                              {conv.numeroConvocacao}ª Convocação
                            </span>
                            <span
                              className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-bold ${
                                CONVOCACAO_SETOR_BADGE_STYLES[conv.setor]
                              }`}
                            >
                              {conv.setor}
                            </span>
                            {isConcluded ? (
                              <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                <CheckCircle2 className="h-3 w-3" />
                                Atendimento Concluído
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                <CalendarIcon className="h-3 w-3" />
                                {conv.status === 'AGENDADA'
                                  ? 'Atendimento Agendado'
                                  : conv.status === 'NAO_COMPARECEU'
                                  ? 'Não Compareceu'
                                  : conv.status === 'SEM_RETORNO'
                                  ? 'Sem Retorno do Responsável'
                                  : 'Aguardando Atendimento'}
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-[#475569]">
                            Responsável convocado:{' '}
                            <strong className="text-[#0F172A]">
                              {conv.responsavelConvocado}
                            </strong>{' '}
                            · Convocação em{' '}
                            <span className="font-mono tabular-nums">
                              {formatDateBr(conv.dataConvocacao)}
                            </span>
                            {conv.dataAtendimento && (
                              <>
                                {' '}
                                · Atendimento:{' '}
                                <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                                  {formatDateBr(conv.dataAtendimento)}
                                  {conv.horarioAtendimento
                                    ? ` às ${conv.horarioAtendimento}`
                                    : ''}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-[#E2E8F0]">
                        {!isConcluded ? (
                          <button
                            type="button"
                            disabled={!canManageConvocacoes || !onConcludeConvocacao || isConcluding}
                            onClick={() => handleConcludeClick(conv)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#142240] disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>
                              {isConcluding
                                ? 'Concluindo atendimento...'
                                : 'Concluir Atendimento'}
                            </span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                            <Check className="h-3.5 w-3.5" />
                            <span>
                              Atendimento concluído
                              {conv.concluidoAt
                                ? ` em ${formatDateTimeBr(conv.concluidoAt)}`
                                : ''}
                            </span>
                          </span>
                        )}

                        <button
                          type="button"
                          disabled={
                            !isConcluded ||
                            !canManageConvocacoes ||
                            !onAddTermoCienciaDoc ||
                            isInsertingTermo
                          }
                          onClick={() => handleInsertTermoClick(conv)}
                          title={
                            !isConcluded
                              ? 'Conclua o atendimento primeiro para liberar o Termo de Ciência'
                              : 'Inserir Termo de Ciência formal ao final do Google Doc'
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                            isConcluded
                              ? 'bg-[#F08A1D] text-white hover:bg-[#D97706] disabled:opacity-50'
                              : 'border border-[#E2E8F0] bg-slate-100 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          {isConcluded ? (
                            <FilePlus2 className="h-3.5 w-3.5" />
                          ) : (
                            <Lock className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {isInsertingTermo
                              ? 'Inserindo no Google Docs...'
                              : conv.termoCienciaAdicionadoAt
                              ? 'Adicionar Novo Termo de Ciência no Google Docs'
                              : 'Adicionar Termo de Ciência no Google Docs'}
                          </span>
                        </button>
                      </div>

                      {!isConcluded && (
                        <p className="flex items-center gap-1.5 text-[11px] text-[#475569]">
                          <Lock className="h-3 w-3 text-slate-400 shrink-0" />
                          <span>
                            Bloqueado até que o botão{' '}
                            <strong className="text-[#1C2F57]">
                              Concluir Atendimento
                            </strong>{' '}
                            seja acionado.
                          </span>
                        </p>
                      )}

                      {onToggleConvocacaoAssinaturaMaiorIdade &&
                        isStudentAdult(student.data_nascimento) && (
                          <label className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2 text-[11px] text-[#0F172A] cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={togglingMaiorIdadeConvId === conv.id}
                              checked={Boolean(conv.assinado_proprio_estudante)}
                              onChange={async (e) => {
                                const nextVal = e.target.checked;
                                setTogglingMaiorIdadeConvId(conv.id);
                                try {
                                  await onToggleConvocacaoAssinaturaMaiorIdade(conv, nextVal);
                                } finally {
                                  setTogglingMaiorIdadeConvId(null);
                                }
                              }}
                              className="mt-0.5 h-3.5 w-3.5 accent-[#1C2F57] shrink-0"
                            />
                            <span>
                              <strong className="text-[#1C2F57]">
                                O próprio estudante (maior de 18 anos) assinou os termos
                              </strong>{' '}
                              devido ao não comparecimento do responsável.
                            </span>
                          </label>
                        )}

                      {conv.termoCienciaAdicionadoAt && (
                        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Termo de Ciência inserido ao final do Google Doc em{' '}
                            {formatDateTimeBr(conv.termoCienciaAdicionadoAt)}.
                          </span>
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bloco 1.5: Registros Institucionais (Lista do Pedagógico & Patrulha Escolar) */}
          {(onSavePedagogicoComunicado || onAddPatrulhaEscolarRegistro) && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {onSavePedagogicoComunicado && (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#1C2F57]">
                      <UserCheck className="h-4 w-4 text-[#F08A1D]" />
                      <span>Lista do Pedagógico — Comunicação</span>
                    </div>
                    {pedagogicoSavedMsg && (
                      <span className="text-[11px] font-semibold text-emerald-700">
                        {pedagogicoSavedMsg}
                      </span>
                    )}
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-[#0F172A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pedagogicoComunicado}
                      onChange={(e) => setPedagogicoComunicado(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#1C2F57] shrink-0"
                    />
                    <span>
                      <strong>Responsáveis comunicados (Lista do Pedagógico)</strong>
                    </span>
                  </label>

                  <div className="flex flex-wrap items-end gap-2">
                    <div className="flex-1 min-w-[140px]">
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Data da comunicação
                      </label>
                      <input
                        type="date"
                        value={pedagogicoData}
                        disabled={!pedagogicoComunicado}
                        onChange={(e) => setPedagogicoData(e.target.value)}
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A] disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isSavingPedagogico}
                      onClick={async () => {
                        setIsSavingPedagogico(true);
                        setPedagogicoSavedMsg(null);
                        try {
                          await onSavePedagogicoComunicado(
                            student,
                            pedagogicoComunicado,
                            pedagogicoComunicado ? pedagogicoData : undefined
                          );
                          setPedagogicoSavedMsg('Salvo');
                        } finally {
                          setIsSavingPedagogico(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>{isSavingPedagogico ? 'Salvando...' : 'Salvar'}</span>
                    </button>
                  </div>
                </div>
              )}

              {onAddPatrulhaEscolarRegistro && (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#1C2F57]">
                      <Shield className="h-4 w-4 text-[#F08A1D]" />
                      <span>Reunião com a Patrulha Escolar</span>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[#475569] tabular-nums">
                      {(student.patrulha_escolar_registros || []).length} registro(s)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-end">
                    <div className="sm:col-span-5">
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Data da reunião
                      </label>
                      <input
                        type="date"
                        value={patrulhaData}
                        onChange={(e) => setPatrulhaData(e.target.value)}
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A]"
                      />
                    </div>
                    <div className="sm:col-span-7">
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Observação breve (opcional)
                      </label>
                      <input
                        type="text"
                        value={patrulhaObs}
                        onChange={(e) => setPatrulhaObs(e.target.value)}
                        placeholder="Ex.: Orientação preventiva..."
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isSavingPatrulha || !patrulhaData}
                      onClick={async () => {
                        setIsSavingPatrulha(true);
                        try {
                          await onAddPatrulhaEscolarRegistro(
                            student,
                            patrulhaData,
                            patrulhaObs.trim() || undefined
                          );
                          setPatrulhaObs('');
                        } finally {
                          setIsSavingPatrulha(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>
                        {isSavingPatrulha
                          ? 'Registrando...'
                          : 'Registrar Reunião com Patrulha'}
                      </span>
                    </button>
                  </div>

                  {(student.patrulha_escolar_registros || []).length > 0 && (
                    <ul className="space-y-1.5 border-t border-[#E2E8F0] pt-2.5 text-[11px]">
                      {(student.patrulha_escolar_registros || [])
                        .slice()
                        .sort((a, b) => b.data.localeCompare(a.data))
                        .map((reg) => (
                          <li
                            key={reg.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5"
                          >
                            <span className="min-w-0 truncate text-[#0F172A]">
                              <strong className="font-mono tabular-nums text-[#1C2F57]">
                                {formatDateBr(reg.data)}
                              </strong>
                              {reg.observacao ? ` · ${reg.observacao}` : ''}
                            </span>
                            {onRemovePatrulhaEscolarRegistro && (
                              <button
                                type="button"
                                onClick={() => onRemovePatrulhaEscolarRegistro(student, reg.id)}
                                title="Remover registro"
                                className="rounded p-1 text-[#DC2626] hover:bg-red-50 shrink-0"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Bloco 2: Histórico Disciplinar do Ano Anterior (Manual + Tabela Google Docs) */}
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#1C2F57]">
                <FileText className="h-4 w-4 text-[#F08A1D]" />
                <span>Histórico Disciplinar do Ano Anterior</span>
              </div>

              <div className="flex items-center gap-3">
                {saveState === 'pending' && (
                  <span className="text-[11px] font-medium text-[#475569]">
                    Aguardando pausa para salvar...
                  </span>
                )}
                {saveState === 'saving' && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D97706]">
                    <RefreshCw className="h-3 w-3 animate-spin" />
                    Salvando...
                  </span>
                )}
                {saveState === 'saved' && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <Check className="h-3.5 w-3.5" />
                    Sincronizado com o Google Drive
                  </span>
                )}
                {saveState === 'error' && (
                  <span className="text-[11px] font-semibold text-[#DC2626]">
                    {saveErrorMsg || 'Erro ao salvar'}
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleManualSaveHistory}
                  disabled={saveState === 'saving'}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Salvar e Sincronizar com Google Doc</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">
                  Número de atos disciplinares leves
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={historyDraft.atosLeves}
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    setHistoryDraft((prev) => ({
                      ...prev,
                      atosLeves: Number.isNaN(parsed) ? 0 : Math.max(0, parsed),
                    }));
                  }}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold tabular-nums text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">
                  Número de atos disciplinares graves
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={historyDraft.atosGraves}
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    setHistoryDraft((prev) => ({
                      ...prev,
                      atosGraves: Number.isNaN(parsed) ? 0 : Math.max(0, parsed),
                    }));
                  }}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold tabular-nums text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">
                  Número de atos infracionais
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={historyDraft.atosInfracionais}
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    setHistoryDraft((prev) => ({
                      ...prev,
                      atosInfracionais: Number.isNaN(parsed) ? 0 : Math.max(0, parsed),
                    }));
                  }}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold tabular-nums text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">
                Identificação das suspensões
              </label>
              <textarea
                rows={2}
                value={historyDraft.suspensoes}
                onChange={(e) =>
                  setHistoryDraft((prev) => ({ ...prev, suspensoes: e.target.value }))
                }
                placeholder="Informe datas, motivos ou períodos de suspensões no ano anterior (ou deixe em branco se não houver)."
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs leading-relaxed text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                Observações complementares do ano anterior (opcional)
              </label>
              <textarea
                rows={2}
                value={historyDraft.observacoes || ''}
                onChange={(e) =>
                  setHistoryDraft((prev) => ({ ...prev, observacoes: e.target.value }))
                }
                placeholder="Anotações adicionais sobre termos de compromisso ou histórico do ano anterior. Sincronizado automaticamente na tabela do Google Doc."
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs leading-relaxed text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
              />
            </div>
          </div>

          {/* Bloco 3: Ocorrências Cronológicas */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <h4 className="font-display text-sm font-bold text-[#0F172A]">
                  Registros Disciplinares em {anoLetivo} ({studentOccurrences.length})
                </h4>
                <p className="text-xs text-[#475569]">
                  Contagem ativa para alerta de reincidência: {effectiveCount} de{' '}
                  {alertThreshold}
                </p>
              </div>
              {!isTransferred && onOpenResetAlert && effectiveCount > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenResetAlert(student)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <UserCheck className="h-3.5 w-3.5 text-[#F08A1D]" />
                  <span>Encaminhar / Resolver Alerta</span>
                </button>
              )}
            </div>

            {studentOccurrences.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] py-8 text-center text-sm text-[#475569]">
                Nenhuma ocorrência disciplinar registrada para este estudante em{' '}
                {anoLetivo}.
              </div>
            ) : (
              <div className="space-y-3">
                {studentOccurrences.map((occ) => {
                  const suspDays =
                    typeof occ.suspensao_dias === 'number'
                      ? occ.suspensao_dias > 0
                        ? occ.suspensao_dias
                        : null
                      : classifySuspensionDays(occ);

                  return (
                    <div
                      key={occ.occurrence_id}
                      className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold tabular-nums text-[#0F172A]">
                            {formatDateBr(occ.data)}
                          </span>
                          <SeverityTag classificacao={occ.classificacao} />
                          <span className="text-xs font-semibold text-[#1C2F57]">
                            {occ.artigo} · Inciso {occ.inciso}
                          </span>
                          {suspDays && suspDays > 0 && (
                            <span className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-[#DC2626]">
                              Suspensão: {suspDays} dia(s)
                            </span>
                          )}
                          {occ.assinado_proprio_estudante && (
                            <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-900">
                              Assinado pelo próprio estudante (18+)
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-[11px] text-[#475569]">
                            Responsável:{' '}
                            <strong className="text-[#0F172A]">
                              {occ.responsavel_registro
                                .replace(/\s*\([^)]*@[^)]*\)\s*/g, '')
                                .trim()}
                            </strong>
                          </span>

                          {canEditOccurrences && onUpdateOccurrence && (
                            <button
                              type="button"
                              onClick={() => handleStartEditOccurrence(occ)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#1C2F57] hover:bg-slate-100"
                            >
                              <Edit3 className="h-3 w-3 text-[#F08A1D]" />
                              <span>Editar Ocorrência</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="text-xs italic text-[#475569]">
                        “{occ.texto_regimento}”
                      </p>
                      <p className="text-xs text-[#0F172A]">{occ.relato}</p>
                      {occ.medida_aplicada && (
                        <p className="text-xs text-[#475569]">
                          <strong className="text-[#1C2F57]">
                            Medida / Encaminhamento:
                          </strong>{' '}
                          {occ.medida_aplicada}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bloco 4: Encaminhamentos e Resoluções de Alertas */}
          {studentResets.length > 0 && (
            <div>
              <h4 className="font-display text-sm font-bold text-[#0F172A] mb-2">
                Histórico de Encaminhamentos e Resoluções de Alertas ({studentResets.length})
              </h4>
              <div className="space-y-2">
                {studentResets.map((r) => (
                  <div
                    key={r.reset_id}
                    className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#475569]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[#0F172A] font-medium">
                      <span>
                        {r.tipo_encaminhamento
                          ? `${r.tipo_encaminhamento} — `
                          : ''}
                        Responsável:{' '}
                        {r.administrador_responsavel
                          .replace(/\s*\([^)]*@[^)]*\)\s*/g, '')
                          .trim()}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-[#475569]">
                        {formatDateTimeBr(r.reset_at)} · Contagem anterior:{' '}
                        {r.contagem_anterior}
                      </span>
                    </div>
                    <p className="mt-1">
                      <strong>Descrição / Justificativa:</strong> {r.justificativa}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Submodal de Edição de Ocorrência (inclusive adição/alteração de suspensão) */}
      {editingOcc && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-occ-title"
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#1C2F57] px-5 py-3.5 text-white">
              <div>
                <h3 id="edit-occ-title" className="font-display text-sm font-bold">
                  Editar Ocorrência — {student.nome_completo}
                </h3>
                <p className="text-[11px] text-slate-200">
                  Alterações atualizam base_ocorrencias.json e o Google Doc do estudante
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOcc(null)}
                className="rounded-lg p-1 text-slate-200 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitEditOccurrence}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              {editError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#DC2626]">
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Data da Ocorrência
                  </label>
                  <input
                    type="date"
                    required
                    value={editData}
                    onChange={(e) => setEditData(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Classificação
                  </label>
                  <select
                    value={editClassificacao}
                    onChange={(e) => {
                      const next = e.target.value as ClassificacaoOcorrencia;
                      setEditClassificacao(next);
                      const list = filterRegimentoByClassificacao(next).filter(
                        (item) => item.id !== 'art219-I'
                      );
                      if (list[0]) setEditRegId(list[0].id);
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                  >
                    <option value="LEVE">Leve (Art. 219)</option>
                    <option value="GRAVE">Grave (Art. 226)</option>
                    <option value="INFRACIONAL">Infracional (Art. 231)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Enquadramento Regimental (Artigo e Inciso)
                </label>
                <select
                  value={selectedEditRegItem?.id || ''}
                  onChange={(e) => setEditRegId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                >
                  {editRegimentoOptions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.artigo}, Inciso {item.inciso} — {item.titulo}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Relato / Descrição do Fato
                </label>
                <textarea
                  rows={3}
                  required
                  value={editRelato}
                  onChange={(e) => setEditRelato(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              {/* Controle de Suspensão */}
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2.5">
                <label className="block text-xs font-semibold text-[#1C2F57]">
                  Aplicação de Suspensão (alimenta Painel de Estatísticas)
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    value={editSuspensaoOption}
                    onChange={(e) =>
                      setEditSuspensaoOption(
                        e.target.value as 'NENHUMA' | '2' | '5' | 'OUTRA'
                      )
                    }
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A]"
                  >
                    <option value="NENHUMA">Sem suspensão</option>
                    <option value="2">Suspensão de 2 dias (Art. 227)</option>
                    <option value="5">Suspensão de 5 dias (Art. 232)</option>
                    <option value="OUTRA">Outra quantidade de dias</option>
                  </select>

                  {editSuspensaoOption === 'OUTRA' && (
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={editSuspensaoDiasCustom}
                        onChange={(e) => setEditSuspensaoDiasCustom(e.target.value)}
                        className="w-24 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold tabular-nums text-[#0F172A]"
                      />
                      <span className="text-xs text-[#475569]">dia(s) letivo(s)</span>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Medida Educativa / Encaminhamento
                </label>
                <textarea
                  rows={2}
                  value={editMedida}
                  onChange={(e) => setEditMedida(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              {isStudentAdult(student.data_nascimento) && (
                <label className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2 text-xs text-[#0F172A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editAssinadoMaiorIdade}
                    onChange={(e) => setEditAssinadoMaiorIdade(e.target.checked)}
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

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setEditingOcc(null)}
                  disabled={isSavingOcc}
                  className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingOcc}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-4 py-2 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>
                    {isSavingOcc ? 'Salvando e sincronizando...' : 'Salvar Alterações'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
