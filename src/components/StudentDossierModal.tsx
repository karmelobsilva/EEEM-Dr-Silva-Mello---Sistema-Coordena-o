import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  FileText,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Shield,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AcompanhamentoSetorial,
  AlertResetLog,
  HistoricoAnoAnterior,
  Occurrence,
  Student,
} from '../types/school';
import {
  formatDateBr,
  formatDateTimeBr,
  sanitizeExternalUrl,
} from '../lib/normalizers';
import { SeverityTag } from './ui/SeverityTag';
import { DrivePhoto } from './ui/DrivePhoto';

const SETOR_TAG_STYLES: Record<AcompanhamentoSetorial, string> = {
  AEE: 'border-purple-200 bg-purple-100 text-purple-900',
  APOIE: 'border-teal-200 bg-teal-100 text-teal-900',
  PEDAGÓGICO: 'border-amber-200 bg-amber-100 text-amber-900',
};

const ALL_SETORES: AcompanhamentoSetorial[] = ['APOIE', 'AEE', 'PEDAGÓGICO'];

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

interface StudentDossierModalProps {
  student: Student | null;
  accessToken: string | null;
  occurrences: Occurrence[];
  auditLogs: AlertResetLog[];
  anoLetivo: string;
  alertThreshold: number;
  effectiveCount: number;
  isSyncingDoc: boolean;
  canViewAcompanhamentos?: boolean;
  canManageAcompanhamentos?: boolean;
  onUpdateAcompanhamentos?: (
    student: Student,
    next: AcompanhamentoSetorial[]
  ) => Promise<void>;
  onSyncDoc: (student: Student) => Promise<void>;
  onSaveHistoryAnoAnterior: (
    student: Student,
    historico: HistoricoAnoAnterior
  ) => Promise<void>;
  onOpenResetAlert?: (student: Student) => void;
  onClose: () => void;
}

export const StudentDossierModal: React.FC<StudentDossierModalProps> = ({
  student,
  accessToken,
  occurrences,
  auditLogs,
  anoLetivo,
  alertThreshold,
  effectiveCount,
  isSyncingDoc,
  canViewAcompanhamentos = false,
  canManageAcompanhamentos = false,
  onUpdateAcompanhamentos,
  onSyncDoc,
  onSaveHistoryAnoAnterior,
  onOpenResetAlert,
  onClose,
}) => {
  const [isUpdatingSector, setIsUpdatingSector] = useState(false);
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

  useEffect(() => {
    if (!student) {
      studentIdRef.current = '';
      return;
    }
    if (studentIdRef.current !== student.student_id) {
      studentIdRef.current = student.student_id;
      const initial = buildInitialHistorico(student);
      setHistoryDraft(initial);
      lastSavedKeyRef.current = JSON.stringify(initial);
      setSaveState('idle');
      setSaveErrorMsg('');
    }
  }, [student]);

  // Auto-save com debounce de 1,5s após alteração dos campos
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

  const studentOccurrences = occurrences
    .filter((o) => o.student_id === student.student_id)
    .sort((a, b) => b.data.localeCompare(a.data));

  const studentResets = auditLogs
    .filter((l) => l.student_id === student.student_id)
    .sort((a, b) => b.reset_at.localeCompare(a.reset_at));

  const safeDocUrl = sanitizeExternalUrl(student.google_doc_url);
  const isAlert = effectiveCount >= alertThreshold;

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
                <h3 className="font-display text-xl font-bold text-[#0F172A]">
                  {student.nome_completo}
                </h3>
                {isAlert && (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-bold text-[#DC2626]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    ALERTA ATIVO ({effectiveCount}/{alertThreshold})
                  </span>
                )}
              </div>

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

              {(canViewAcompanhamentos || canManageAcompanhamentos) && (
                <div className="mt-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C2F57]">
                      <Shield className="h-3.5 w-3.5 text-[#F08A1D]" />
                      <span>Acompanhamento Setorial</span>
                    </span>
                    <span className="text-[10px] font-medium text-[#475569]">
                      Sigiloso · Não exportado ao Google Docs
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {(student.acompanhamentos || []).length === 0 ? (
                      <span className="text-xs text-[#475569]">
                        Nenhum acompanhamento setorial ativo.
                      </span>
                    ) : (
                      (student.acompanhamentos || []).map((setor) => (
                        <span
                          key={setor}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold ${SETOR_TAG_STYLES[setor]}`}
                        >
                          <span>{setor}</span>
                          {canManageAcompanhamentos && onUpdateAcompanhamentos && (
                            <button
                              type="button"
                              disabled={isUpdatingSector}
                              onClick={async () => {
                                setIsUpdatingSector(true);
                                try {
                                  const next = (student.acompanhamentos || []).filter(
                                    (s) => s !== setor
                                  );
                                  await onUpdateAcompanhamentos(student, next);
                                } finally {
                                  setIsUpdatingSector(false);
                                }
                              }}
                              title={`Encerrar / remover acompanhamento ${setor}`}
                              className="rounded p-0.5 hover:bg-black/10 disabled:opacity-40"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      ))
                    )}

                    {canManageAcompanhamentos &&
                      onUpdateAcompanhamentos &&
                      ALL_SETORES.filter(
                        (s) => !(student.acompanhamentos || []).includes(s)
                      ).map((setor) => (
                        <button
                          key={setor}
                          type="button"
                          disabled={isUpdatingSector}
                          onClick={async () => {
                            setIsUpdatingSector(true);
                            try {
                              const next = [...(student.acompanhamentos || []), setor];
                              await onUpdateAcompanhamentos(student, next);
                            } finally {
                              setIsUpdatingSector(false);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-dashed border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#475569] hover:border-[#1C2F57] hover:text-[#1C2F57] disabled:opacity-40"
                        >
                          <Plus className="h-3 w-3" />
                          <span>{setor}</span>
                        </button>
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
              {onOpenResetAlert && effectiveCount > 0 && (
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
                {studentOccurrences.map((occ) => (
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
                      </div>
                      <span className="text-[11px] text-[#475569]">
                        Responsável:{' '}
                        <strong className="text-[#0F172A]">
                          {occ.responsavel_registro
                            .replace(/\s*\([^)]*@[^)]*\)\s*/g, '')
                            .trim()}
                        </strong>
                      </span>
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
                ))}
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
    </div>
  );
};
