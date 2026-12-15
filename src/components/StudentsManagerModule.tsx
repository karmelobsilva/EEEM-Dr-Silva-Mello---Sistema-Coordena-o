import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Pause,
  Play,
  Plus,
  Search,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import {
  AcompanhamentoSetorial,
  Student,
  StudentContact,
  Turno,
  UserPermissions,
  UserRole,
} from '../types/school';
import {
  formatDateBr,
  generateUuid,
  normalizeDateIso,
  normalizeTextKey,
  normalizeTurma,
  parseSpreadsheetRowToStudent,
  sanitizeExternalUrl,
} from '../lib/normalizers';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { DrivePhoto } from './ui/DrivePhoto';

interface BatchErrorItem {
  studentId: string;
  studentName: string;
  error: string;
}

const ALL_SETORES: AcompanhamentoSetorial[] = ['APOIE', 'AEE', 'PEDAGÓGICO'];

const SETOR_TAG_STYLES: Record<AcompanhamentoSetorial, string> = {
  AEE: 'border-purple-200 bg-purple-100 text-purple-900',
  APOIE: 'border-teal-200 bg-teal-100 text-teal-900',
  PEDAGÓGICO: 'border-amber-200 bg-amber-100 text-amber-900',
};

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

interface StudentsManagerModuleProps {
  anoLetivo: string;
  turno: Turno;
  onChangeTurno: (t: Turno) => void;
  accessToken: string | null;
  students: Student[];
  matutinoStudents?: Student[];
  integralStudents?: Student[];
  onEnsureBothShiftsLoaded?: () => Promise<void>;
  userRole: UserRole;
  permissions: UserPermissions;
  onSaveStudent: (
    student: Student,
    previousStudent?: Student,
    syncDoc?: boolean
  ) => Promise<void>;
  onInternalTransfer: (params: {
    student: Student;
    originTurno: Turno;
    originTurma: string;
    destTurno: Turno;
    destTurma: string;
  }) => Promise<void>;
  onExternalTransfer: (params: {
    student: Student;
    originTurno: Turno;
    originTurma: string;
    transferDate: string;
  }) => Promise<void>;
  onUpdateAcompanhamentos: (
    student: Student,
    next: AcompanhamentoSetorial[]
  ) => Promise<void>;
  onBatchTagAee: (studentIds: string[]) => Promise<number>;
  onBatchSaveStudentsJson: (newStudents: Student[]) => Promise<Student[]>;
  onSyncStudentsBatch: (
    batch: Student[]
  ) => Promise<{
    synced: Student[];
    errors: BatchErrorItem[];
  }>;
  onDeleteStudent: (student: Student) => Promise<void>;
  onOpenDossier: (student: Student) => void;
}

const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 650;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const StudentsManagerModule: React.FC<StudentsManagerModuleProps> = ({
  anoLetivo,
  turno,
  onChangeTurno,
  accessToken,
  students,
  matutinoStudents,
  integralStudents,
  onEnsureBothShiftsLoaded,
  userRole,
  permissions,
  onSaveStudent,
  onInternalTransfer,
  onExternalTransfer,
  onUpdateAcompanhamentos,
  onBatchTagAee,
  onBatchSaveStudentsJson,
  onSyncStudentsBatch,
  onDeleteStudent,
  onOpenDossier,
}) => {
  const isAdmin = userRole === 'ADMIN';
  const canManageStudents = isAdmin || permissions.acessarEstudantes;
  const canViewSectors =
    isAdmin ||
    permissions.visualizarAcompanhamentoSetorial ||
    permissions.gerenciarAcompanhamentoSetorial;
  const canManageSectors = isAdmin || permissions.gerenciarAcompanhamentoSetorial;
  const canViewDossier = isAdmin || permissions.visualizarFichaIndividual;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const aeeFileInputRef = useRef<HTMLInputElement | null>(null);
  const manualFormRef = useRef<HTMLElement | null>(null);

  // Filtros do Painel 5 (Lista Geral)
  const [search, setSearch] = useState('');
  const [filterTurma, setFilterTurma] = useState('TODAS');
  const [filterSetor, setFilterSetor] = useState<'TODOS' | AcompanhamentoSetorial>('TODOS');
  const [filterStatus, setFilterStatus] = useState<'TODOS' | 'ATIVO' | 'TRANSFERIDO'>('TODOS');

  // Painel 2: Formulário individual
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [idSeges, setIdSeges] = useState('');
  const [nomeCompleto, setNomeCompleto] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');
  const [anoEscolaridade, setAnoEscolaridade] = useState('');
  const [turma, setTurma] = useState('Turma 01');
  const [studentTurno, setStudentTurno] = useState<Turno>(turno);
  const [mae, setMae] = useState('');
  const [pai, setPai] = useState('');
  const [enderecoUnificado, setEnderecoUnificado] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [contatos, setContatos] = useState<StudentContact[]>([
    { nome: '', telefone: '', parentesco: 'Mãe' },
  ]);
  const [syncDocOnSave, setSyncDocOnSave] = useState(true);

  // Painel 3: Transferência de Estudantes (Interna & Externa)
  const [transferTab, setTransferTab] = useState<'INTERNA' | 'EXTERNA'>('INTERNA');
  const [isLoadingOtherShift, setIsLoadingOtherShift] = useState(false);
  const requestedBothRef = useRef(false);

  // Estados da Transferência Interna
  const [internalOriginTurno, setInternalOriginTurno] = useState<Turno>(turno);
  const [internalOriginTurma, setInternalOriginTurma] = useState('');
  const [internalStudentId, setInternalStudentId] = useState('');
  const [internalDestTurno, setInternalDestTurno] = useState<Turno>(turno);
  const [internalDestTurmaChoice, setInternalDestTurmaChoice] = useState('');
  const [internalDestTurmaCustom, setInternalDestTurmaCustom] = useState('');
  const [internalError, setInternalError] = useState<string | null>(null);
  const [pendingInternalTransfer, setPendingInternalTransfer] = useState<{
    student: Student;
    originTurno: Turno;
    originTurma: string;
    destTurno: Turno;
    destTurma: string;
  } | null>(null);

  // Estados da Transferência Externa (Transferido de Escola)
  const [externalOriginTurno, setExternalOriginTurno] = useState<Turno>(turno);
  const [externalOriginTurma, setExternalOriginTurma] = useState('');
  const [externalStudentId, setExternalStudentId] = useState('');
  const [externalTransferDate, setExternalTransferDate] = useState(getTodayIso());
  const [externalError, setExternalError] = useState<string | null>(null);
  const [pendingExternalTransfer, setPendingExternalTransfer] = useState<{
    student: Student;
    originTurno: Turno;
    originTurma: string;
    transferDate: string;
  } | null>(null);

  // Painel 4: Registro de Acompanhamento dos Estudantes (compacto por seleção)
  const [quickTurma, setQuickTurma] = useState('');
  const [quickStudentId, setQuickStudentId] = useState('');
  const [quickSetor, setQuickSetor] = useState<AcompanhamentoSetorial>('APOIE');
  const [isUpdatingSector, setIsUpdatingSector] = useState(false);

  // Modal de Importação AEE (acionado no Painel 1)
  const [showAeeModal, setShowAeeModal] = useState(false);
  const [aeeFileName, setAeeFileName] = useState('');
  const [aeeMatches, setAeeMatches] = useState<Student[]>([]);
  const [aeeUnmatchedNames, setAeeUnmatchedNames] = useState<string[]>([]);
  const [aeeImportError, setAeeImportError] = useState<string | null>(null);
  const [isSavingAeeBatch, setIsSavingAeeBatch] = useState(false);

  // Painel 1: Importador em lote (.xlsx / .csv)
  const [importPreview, setImportPreview] = useState<
    Array<Omit<Student, 'student_id' | 'created_at' | 'updated_at'>>
  >([]);
  const [detectedSheetName, setDetectedSheetName] = useState<string>('');
  const [importError, setImportError] = useState<string | null>(null);
  const [createDocsOnImport, setCreateDocsOnImport] = useState(true);

  // Fila de geração em lotes (5 alunos por lote)
  const [docQueue, setDocQueue] = useState<Student[]>([]);
  const [queueTotal, setQueueTotal] = useState(0);
  const [queueCompleted, setQueueCompleted] = useState(0);
  const [queueRunning, setQueueRunning] = useState(false);
  const [queuePaused, setQueuePaused] = useState(false);
  const [queueErrors, setQueueErrors] = useState<BatchErrorItem[]>([]);
  const pauseRef = useRef(false);
  const abortRef = useRef(false);

  // Confirmações gerais
  const [pendingSave, setPendingSave] = useState<Student | null>(null);
  const [pendingBatchConfirm, setPendingBatchConfirm] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Student | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    return () => {
      abortRef.current = true;
    };
  }, []);

  // Garante carregamento das turmas dos dois turnos ao usar o painel de transferência
  const ensureBothShiftsReady = async () => {
    if (!onEnsureBothShiftsLoaded || requestedBothRef.current) return;
    requestedBothRef.current = true;
    setIsLoadingOtherShift(true);
    try {
      await onEnsureBothShiftsLoaded();
    } finally {
      setIsLoadingOtherShift(false);
    }
  };

  useEffect(() => {
    if (!canManageStudents) return;
    if (
      internalOriginTurno !== turno ||
      internalDestTurno !== turno ||
      externalOriginTurno !== turno
    ) {
      void ensureBothShiftsReady();
    }
  }, [
    canManageStudents,
    internalOriginTurno,
    internalDestTurno,
    externalOriginTurno,
    turno,
  ]);

  const getShiftStudents = (targetTurno: Turno): Student[] => {
    if (targetTurno === turno) return students;
    if (targetTurno === 'Matutino') return matutinoStudents || [];
    return integralStudents || [];
  };

  const turmas = useMemo(() => {
    const set = new Set(students.map((s) => s.turma));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [students]);

  // Dados computados para Transferência Interna
  const internalOriginStudentsAll = useMemo(
    () => getShiftStudents(internalOriginTurno),
    [internalOriginTurno, turno, students, matutinoStudents, integralStudents]
  );

  const internalOriginTurmas = useMemo(() => {
    const set = new Set(
      internalOriginStudentsAll
        .filter((s) => s.status !== 'Transferido')
        .map((s) => s.turma)
    );
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [internalOriginStudentsAll]);

  const effectiveInternalOriginTurma = useMemo(() => {
    if (internalOriginTurma && internalOriginTurmas.includes(internalOriginTurma)) {
      return internalOriginTurma;
    }
    return internalOriginTurmas[0] || '';
  }, [internalOriginTurma, internalOriginTurmas]);

  const internalSelectableStudents = useMemo(() => {
    if (!effectiveInternalOriginTurma) return [];
    return internalOriginStudentsAll
      .filter(
        (s) =>
          s.turma === effectiveInternalOriginTurma && s.status !== 'Transferido'
      )
      .sort((a, b) => a.nome_completo.localeCompare(b.nome_completo, 'pt-BR'));
  }, [internalOriginStudentsAll, effectiveInternalOriginTurma]);

  const internalDestShiftStudents = useMemo(
    () => getShiftStudents(internalDestTurno),
    [internalDestTurno, turno, students, matutinoStudents, integralStudents]
  );

  const internalDestTurmas = useMemo(() => {
    const set = new Set(internalDestShiftStudents.map((s) => s.turma));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [internalDestShiftStudents]);

  const effectiveInternalDestTurmaChoice = useMemo(() => {
    if (internalDestTurmaChoice === '__NOVA__') return '__NOVA__';
    if (
      internalDestTurmaChoice &&
      internalDestTurmas.includes(internalDestTurmaChoice)
    ) {
      return internalDestTurmaChoice;
    }
    if (internalDestTurmas.length > 0) {
      const different = internalDestTurmas.find(
        (t) => !(internalDestTurno === internalOriginTurno && t === effectiveInternalOriginTurma)
      );
      return different || internalDestTurmas[0];
    }
    return '__NOVA__';
  }, [
    internalDestTurmaChoice,
    internalDestTurmas,
    internalDestTurno,
    internalOriginTurno,
    effectiveInternalOriginTurma,
  ]);

  // Dados computados para Transferência Externa
  const externalOriginStudentsAll = useMemo(
    () => getShiftStudents(externalOriginTurno),
    [externalOriginTurno, turno, students, matutinoStudents, integralStudents]
  );

  const externalOriginTurmas = useMemo(() => {
    const set = new Set(
      externalOriginStudentsAll
        .filter((s) => s.status !== 'Transferido')
        .map((s) => s.turma)
    );
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [externalOriginStudentsAll]);

  const effectiveExternalOriginTurma = useMemo(() => {
    if (externalOriginTurma && externalOriginTurmas.includes(externalOriginTurma)) {
      return externalOriginTurma;
    }
    return externalOriginTurmas[0] || '';
  }, [externalOriginTurma, externalOriginTurmas]);

  const externalSelectableStudents = useMemo(() => {
    if (!effectiveExternalOriginTurma) return [];
    return externalOriginStudentsAll
      .filter(
        (s) =>
          s.turma === effectiveExternalOriginTurma && s.status !== 'Transferido'
      )
      .sort((a, b) => a.nome_completo.localeCompare(b.nome_completo, 'pt-BR'));
  }, [externalOriginStudentsAll, effectiveExternalOriginTurma]);

  // Dados do Painel 4 (Acompanhamento compacto por seleção)
  const effectiveQuickTurma = useMemo(() => {
    if (quickTurma && turmas.includes(quickTurma)) return quickTurma;
    return turmas[0] || '';
  }, [quickTurma, turmas]);

  const quickStudentsInTurma = useMemo(() => {
    if (!effectiveQuickTurma) return [];
    return students
      .filter(
        (s) =>
          s.turma === effectiveQuickTurma &&
          (s.status !== 'Transferido' || (s.acompanhamentos || []).length > 0)
      )
      .sort((a, b) => a.nome_completo.localeCompare(b.nome_completo, 'pt-BR'));
  }, [students, effectiveQuickTurma]);

  const selectedQuickStudent = useMemo(() => {
    if (!quickStudentId) return null;
    return students.find((s) => s.student_id === quickStudentId) || null;
  }, [students, quickStudentId]);

  const sectorTotals = useMemo(() => {
    const counts: Record<AcompanhamentoSetorial, number> = {
      APOIE: 0,
      AEE: 0,
      PEDAGÓGICO: 0,
    };
    for (const st of students) {
      for (const sec of st.acompanhamentos || []) {
        counts[sec] += 1;
      }
    }
    return counts;
  }, [students]);

  const studentsMissingDoc = useMemo(
    () => students.filter((s) => !s.google_doc_id),
    [students]
  );

  // Dados do Painel 5 (Lista Geral)
  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => (filterTurma === 'TODAS' ? true : s.turma === filterTurma))
      .filter((s) =>
        filterSetor === 'TODOS'
          ? true
          : (s.acompanhamentos || []).includes(filterSetor)
      )
      .filter((s) => {
        if (filterStatus === 'ATIVO') return s.status !== 'Transferido';
        if (filterStatus === 'TRANSFERIDO') return s.status === 'Transferido';
        return true;
      })
      .filter((s) =>
        !q
          ? true
          : s.nome_completo.toLowerCase().includes(q) ||
            s.turma.toLowerCase().includes(q) ||
            (s.id_seges || '').toLowerCase().includes(q) ||
            s.filiacao.mae.toLowerCase().includes(q)
      )
      .sort(
        (a, b) =>
          a.turma.localeCompare(b.turma, 'pt-BR') ||
          a.nome_completo.localeCompare(b.nome_completo, 'pt-BR')
      );
  }, [students, filterTurma, filterSetor, filterStatus, search]);

  const resetForm = () => {
    setEditingStudent(null);
    setIdSeges('');
    setNomeCompleto('');
    setDataNascimento('');
    setAnoEscolaridade('');
    setTurma('Turma 01');
    setStudentTurno(turno);
    setMae('');
    setPai('');
    setEnderecoUnificado('');
    setFotoUrl('');
    setContatos([{ nome: '', telefone: '', parentesco: 'Mãe' }]);
  };

  const handleStartEdit = (st: Student) => {
    setEditingStudent(st);
    setIdSeges(st.id_seges || '');
    setNomeCompleto(st.nome_completo);
    setDataNascimento(st.data_nascimento);
    setAnoEscolaridade(st.ano_escolaridade || '');
    setTurma(st.turma);
    setStudentTurno(st.turno);
    setMae(st.filiacao.mae);
    setPai(st.filiacao.pai);
    setEnderecoUnificado(st.endereco_unificado || '');
    setFotoUrl(st.foto_url);
    setContatos(
      st.contatos.length > 0
        ? st.contatos
        : [{ nome: '', telefone: '', parentesco: 'Mãe' }]
    );
    manualFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePrepareSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomeCompleto.trim()) return;

    const now = new Date().toISOString();
    const cleanedContacts = contatos
      .map((c) => ({
        nome: c.nome.trim(),
        telefone: c.telefone.trim(),
        parentesco: c.parentesco.trim() || 'Responsável',
      }))
      .filter((c) => c.nome || c.telefone);

    const payload: Student = {
      student_id: editingStudent?.student_id || generateUuid(),
      id_seges: idSeges.trim() || undefined,
      nome_completo: nomeCompleto.trim().replace(/\s+/g, ' '),
      data_nascimento: normalizeDateIso(dataNascimento),
      ano_escolaridade: anoEscolaridade.trim() || undefined,
      endereco_unificado: enderecoUnificado.trim() || undefined,
      filiacao: {
        mae: mae.trim(),
        pai: pai.trim(),
      },
      contatos: cleanedContacts,
      turma: normalizeTurma(turma),
      turno: studentTurno,
      foto_url: sanitizeExternalUrl(fotoUrl),
      foto_drive_id: editingStudent?.foto_drive_id,
      historico_2025: editingStudent?.historico_2025,
      historico_ano_anterior: editingStudent?.historico_ano_anterior,
      acompanhamentos: editingStudent?.acompanhamentos,
      status: editingStudent?.status,
      data_transferencia: editingStudent?.data_transferencia,
      google_doc_id: editingStudent?.google_doc_id,
      google_doc_url: editingStudent?.google_doc_url,
      created_at: editingStudent?.created_at || now,
      updated_at: now,
    };

    setPendingSave(payload);
  };

  const handlePrepareInternalTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    setInternalError(null);

    const student = internalSelectableStudents.find(
      (s) => s.student_id === internalStudentId
    );
    if (!student) {
      setInternalError('Selecione um estudante ativo na turma de origem.');
      return;
    }

    const rawDestTurma =
      effectiveInternalDestTurmaChoice === '__NOVA__'
        ? internalDestTurmaCustom.trim()
        : effectiveInternalDestTurmaChoice;

    if (!rawDestTurma) {
      setInternalError('Informe ou selecione a turma de destino.');
      return;
    }

    const normalizedDest = normalizeTurma(rawDestTurma);
    if (
      internalOriginTurno === internalDestTurno &&
      student.turma === normalizedDest
    ) {
      setInternalError(
        'O turno e a turma de destino devem ser diferentes da origem.'
      );
      return;
    }

    setPendingInternalTransfer({
      student,
      originTurno: internalOriginTurno,
      originTurma: student.turma,
      destTurno: internalDestTurno,
      destTurma: normalizedDest,
    });
  };

  const handlePrepareExternalTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    setExternalError(null);

    const student = externalSelectableStudents.find(
      (s) => s.student_id === externalStudentId
    );
    if (!student) {
      setExternalError('Selecione um estudante ativo para registrar transferência.');
      return;
    }
    if (!externalTransferDate) {
      setExternalError('Informe a data da transferência de escola.');
      return;
    }

    setPendingExternalTransfer({
      student,
      originTurno: externalOriginTurno,
      originTurma: student.turma,
      transferDate: externalTransferDate,
    });
  };

  const handleOpenAeeModal = () => {
    setAeeFileName('');
    setAeeMatches([]);
    setAeeUnmatchedNames([]);
    setAeeImportError(null);
    setShowAeeModal(true);
  };

  const handleAeeFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setAeeImportError(null);
    setAeeMatches([]);
    setAeeUnmatchedNames([]);
    const file = e.target.files?.[0];
    if (!file) return;
    setAeeFileName(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) {
        setAeeImportError('Planilha AEE sem abas legíveis.');
        return;
      }
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        workbook.Sheets[sheetName],
        { defval: '' }
      );
      if (rows.length === 0) {
        setAeeImportError('A planilha AEE está vazia.');
        return;
      }

      const bySeges = new Map<string, Student>();
      const byName = new Map<string, Student>();
      for (const st of students) {
        if (st.id_seges) {
          bySeges.set(normalizeTextKey(st.id_seges), st);
        }
        byName.set(normalizeTextKey(st.nome_completo), st);
      }

      const matchedMap = new Map<string, Student>();
      const unmatched: string[] = [];

      for (const row of rows) {
        let rawSeges = '';
        let rawNome = '';
        for (const [k, v] of Object.entries(row)) {
          const nk = normalizeTextKey(k);
          const sv = String(v ?? '').trim();
          if (!sv) continue;
          if (
            nk === 'idseges' ||
            nk === 'seges' ||
            nk === 'matricula' ||
            nk === 'numeromatricula' ||
            nk === 'codigomatricula' ||
            nk === 'ra'
          ) {
            rawSeges = sv;
          }
          if (
            nk === 'nomecompleto' ||
            nk === 'nome' ||
            nk === 'estudante' ||
            nk === 'aluno' ||
            nk === 'discente' ||
            nk === 'nomedoaluno' ||
            nk === 'nomedoestudante'
          ) {
            rawNome = sv;
          }
        }
        if (!rawNome && !rawSeges) {
          const firstVal = String(Object.values(row)[0] ?? '').trim();
          if (firstVal) rawNome = firstVal;
        }

        const found =
          (rawSeges ? bySeges.get(normalizeTextKey(rawSeges)) : undefined) ||
          (rawNome ? byName.get(normalizeTextKey(rawNome)) : undefined);

        if (found) {
          matchedMap.set(found.student_id, found);
        } else if (rawNome || rawSeges) {
          unmatched.push(rawNome || `SEGES ${rawSeges}`);
        }
      }

      const matchedList = Array.from(matchedMap.values());
      if (matchedList.length === 0) {
        setAeeImportError(
          `Nenhum estudante do turno ${turno} foi localizado na planilha (verifique ID_SEGES ou Nome_Completo).`
        );
      }
      setAeeMatches(matchedList);
      setAeeUnmatchedNames(unmatched);
    } catch (err) {
      setAeeImportError(
        err instanceof Error ? err.message : 'Erro ao ler planilha AEE.'
      );
    } finally {
      if (aeeFileInputRef.current) aeeFileInputRef.current.value = '';
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    setDetectedSheetName('');
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
        setImportError('A planilha enviada não possui nenhuma aba legível.');
        return;
      }

      // Seleciona na ordem: Importacao_Estudantes -> Estudantes -> primeira aba
      const targetSheet =
        workbook.SheetNames.find(
          (name) => normalizeTextKey(name) === 'importacaoestudantes'
        ) ||
        workbook.SheetNames.find((name) => normalizeTextKey(name) === 'estudantes') ||
        workbook.SheetNames[0];

      setDetectedSheetName(targetSheet);

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        workbook.Sheets[targetSheet],
        { defval: '' }
      );
      const parsed = rows
        .map((r) => parseSpreadsheetRowToStudent(r, turno))
        .filter(
          (item): item is Omit<Student, 'student_id' | 'created_at' | 'updated_at'> =>
            item !== null
        );

      if (parsed.length === 0) {
        setImportError(
          `Nenhum estudante válido encontrado na aba "${targetSheet}". Verifique se existe a coluna "Nome_Completo" ou "nome_completo".`
        );
        return;
      }
      setImportPreview(parsed);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'erro desconhecido';
      setImportError(
        `Não foi possível ler a planilha (.xlsx/.csv): ${detail}`
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadTemplate = () => {
    const templateRows = [
      {
        ID_SEGES: '2026001234',
        Nome_Completo: 'Ana Beatriz Costa Silva',
        Data_Nascimento: '15/04/2009',
        Turno: turno,
        Ano_Escolaridade: '1ª Série EM',
        Turma: 'Turma 01',
        Filiacao_1: 'Maria Helena Costa',
        Filiacao_2: 'Carlos Eduardo Silva',
        Nome_Responsavel: 'Maria Helena Costa',
        Parentesco_Responsavel: 'Mãe',
        Telefones: '(27) 99999-1111; (27) 98888-0000',
        Endereco_Unificado: 'Rua Principal, 120 - Guarapari/ES',
      },
      {
        ID_SEGES: '2026005678',
        Nome_Completo: 'Lucas Gabriel Ferreira',
        Data_Nascimento: '22/08/2008',
        Turno: turno,
        Ano_Escolaridade: '2ª Série EM',
        Turma: 'Turma 02',
        Filiacao_1: 'Patrícia Ferreira',
        Filiacao_2: '',
        Nome_Responsavel: 'Patrícia Ferreira',
        Parentesco_Responsavel: 'Mãe',
        Telefones: '(27) 99999-2222',
        Endereco_Unificado: 'Av. Central, 45 - Guarapari/ES',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(templateRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Importacao_Estudantes');
    XLSX.writeFile(wb, `modelo_seges_silva_mello_${turno}.xlsx`);
  };

  const runBatchQueue = async (itemsToSync: Student[], startIndex = 0) => {
    if (itemsToSync.length === 0) return;

    pauseRef.current = false;
    abortRef.current = false;
    setQueuePaused(false);
    setQueueRunning(true);

    try {
      for (let i = startIndex; i < itemsToSync.length; i += BATCH_SIZE) {
        if (abortRef.current || pauseRef.current) {
          break;
        }

        const slice = itemsToSync.slice(i, i + BATCH_SIZE);
        try {
          const result = await onSyncStudentsBatch(slice);
          if (result.errors.length > 0) {
            setQueueErrors((prev) => [...prev, ...result.errors]);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Falha no lote';
          setQueueErrors((prev) => [
            ...prev,
            ...slice.map((s) => ({
              studentId: s.student_id,
              studentName: s.nome_completo,
              error: msg,
            })),
          ]);
        }

        const nextDone = Math.min(i + slice.length, itemsToSync.length);
        setQueueCompleted(nextDone);

        if (nextDone < itemsToSync.length && !pauseRef.current && !abortRef.current) {
          await sleep(BATCH_DELAY_MS);
        }
      }
    } finally {
      setQueueRunning(false);
    }
  };

  const startBatchQueue = (targetStudents: Student[]) => {
    setDocQueue(targetStudents);
    setQueueTotal(targetStudents.length);
    setQueueCompleted(0);
    setQueueErrors([]);
    void runBatchQueue(targetStudents, 0);
  };

  const handlePauseResumeQueue = () => {
    if (queueRunning) {
      pauseRef.current = true;
      setQueuePaused(true);
    } else if (queuePaused && queueCompleted < docQueue.length) {
      void runBatchQueue(docQueue, queueCompleted);
    }
  };

  const handleClearQueue = () => {
    abortRef.current = true;
    pauseRef.current = true;
    setQueueRunning(false);
    setQueuePaused(false);
    setDocQueue([]);
    setQueueTotal(0);
    setQueueCompleted(0);
    setQueueErrors([]);
  };

  const transferredCount = useMemo(
    () => students.filter((s) => s.status === 'Transferido').length,
    [students]
  );

  return (
    <div className="space-y-6">
      {/* Cabeçalho da Aba Estudantes */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-lg font-bold text-[#1C2F57]">
              Estudantes — {anoLetivo} ({turno})
            </h1>
            <p className="text-xs text-[#475569]">
              Importação em lote, cadastro individual, transferências internas/externas, acompanhamento setorial e lista geral.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#475569] tabular-nums">
            <span>
              Total no turno: <strong className="text-[#1C2F57]">{students.length}</strong>
            </span>
            {transferredCount > 0 && (
              <span className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[#DC2626]">
                Transferidos: {transferredCount}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* PAINEL 1 — Inclusão de Estudantes por Planilha de Dados (inclui Importar Planilha AEE) */}
      {(canManageStudents || canManageSectors) && (
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-[#F08A1D]/15 p-2.5 text-[#D97706] shrink-0">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-[#1C2F57]">
                  1. Inclusão de Estudantes por Planilha de Dados (.xlsx / .csv)
                </h2>
                <p className="text-xs text-[#475569]">
                  {canManageStudents
                    ? 'Importação em lote para base_estudantes.json, criação de Google Docs em lotes de 5 e marcação de estudantes AEE.'
                    : 'Importação de planilha AEE para marcação sigilosa dos estudantes cadastrados.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {canManageStudents && (
                <>
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5 text-[#F08A1D]" />
                    <span>Baixar Planilha Modelo (12 Colunas)</span>
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-4 py-2 text-xs font-semibold text-white hover:bg-[#142240] whitespace-nowrap shrink-0"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Selecionar Planilha</span>
                  </button>
                </>
              )}

              {canManageSectors && (
                <button
                  type="button"
                  onClick={handleOpenAeeModal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-purple-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-800 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Importar Planilha AEE</span>
                </button>
              )}
            </div>
          </div>

          {canManageStudents && importError && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#DC2626]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{importError}</span>
            </div>
          )}

          {/* Painel de Progresso de Lotes Google Docs */}
          {canManageStudents && queueTotal > 0 && (
            <div className="mt-5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {queueCompleted >= queueTotal && !queueRunning ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <FileText className="h-4 w-4 text-[#1C2F57]" />
                  )}
                  <div>
                    <p className="text-xs font-bold text-[#1C2F57]">
                      Geração de Google Docs em Lotes — {queueCompleted} de {queueTotal}{' '}
                      concluídos
                    </p>
                    <p className="text-[11px] text-[#475569]">
                      {queueRunning
                        ? 'Processando em lotes de 5 alunos com intervalo anti-bloqueio...'
                        : queuePaused
                        ? 'Fila pausada pelo operador. Clique em Retomar para continuar.'
                        : queueErrors.length > 0
                        ? `Processamento encerrado com ${queueErrors.length} falha(s) registrada(s).`
                        : 'Todos os documentos do lote foram sincronizados no Google Drive.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {queueCompleted < queueTotal && (
                    <button
                      type="button"
                      onClick={handlePauseResumeQueue}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50"
                    >
                      {queueRunning ? (
                        <>
                          <Pause className="h-3.5 w-3.5 text-[#F08A1D]" />
                          <span>Pausar</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Retomar</span>
                        </>
                      )}
                    </button>
                  )}

                  {!queueRunning && (
                    <button
                      type="button"
                      onClick={handleClearQueue}
                      className="rounded-lg border border-[#E2E8F0] bg-white p-1.5 text-[#475569] hover:bg-slate-100"
                      title="Fechar painel de progresso"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-[#1C2F57] transition-all duration-300"
                  style={{
                    width: `${
                      queueTotal > 0 ? Math.round((queueCompleted / queueTotal) * 100) : 0
                    }%`,
                  }}
                />
              </div>

              {queueErrors.length > 0 && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                  <p className="text-[11px] font-bold text-[#DC2626] mb-1.5">
                    Log Explícito de Erros ({queueErrors.length})
                  </p>
                  <ul className="max-h-32 overflow-y-auto space-y-1 text-[11px] text-red-800">
                    {queueErrors.map((err, i) => (
                      <li key={`${err.studentId}-${i}`}>
                        <strong>{err.studentName}:</strong> {err.error}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Alerta de Docs Pendentes */}
          {canManageStudents &&
            studentsMissingDoc.length > 0 &&
            !queueRunning &&
            queueTotal === 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <span>
                  Existem <strong>{studentsMissingDoc.length}</strong> estudante(s) neste
                  turno que ainda não possuem Google Doc criado no Drive (também criado
                  automaticamente ao abrir a ficha ou registrar ocorrência).
                </span>
                <button
                  type="button"
                  onClick={() => startBatchQueue(studentsMissingDoc)}
                  className="rounded-lg bg-[#F08A1D] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#D97706] whitespace-nowrap shrink-0"
                >
                  Gerar {studentsMissingDoc.length} Docs Pendentes (Lotes de 5)
                </button>
              </div>
            )}

          {canManageStudents && importPreview.length > 0 && (
            <div className="mt-5 space-y-4 border-t border-[#E2E8F0] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A]">
                    Pré-visualização ({importPreview.length} estudantes · Aba:{' '}
                    <span className="text-[#1C2F57]">{detectedSheetName}</span>)
                  </h3>
                  <p className="text-xs text-[#475569]">
                    A base JSON é salva imediatamente (&lt; 2s) antes da fila de Docs.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-xs text-[#0F172A]">
                    <input
                      type="checkbox"
                      checked={createDocsOnImport}
                      onChange={(e) => setCreateDocsOnImport(e.target.checked)}
                      className="h-4 w-4 accent-[#1C2F57]"
                    />
                    <span>Gerar Google Docs em lotes após salvar JSON</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setImportPreview([])}
                    className="rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#475569]"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingBatchConfirm(true)}
                    className="rounded-lg bg-[#F08A1D] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#D97706]"
                  >
                    Confirmar Importação
                  </button>
                </div>
              </div>

              <div className="max-h-72 overflow-auto rounded-xl border border-[#E2E8F0]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">ID SEGES</th>
                      <th className="px-3 py-2 font-semibold">Nome Completo</th>
                      <th className="px-3 py-2 font-semibold">Turno / Turma</th>
                      <th className="px-3 py-2 font-semibold">Escolaridade</th>
                      <th className="px-3 py-2 font-semibold">Nascimento</th>
                      <th className="px-3 py-2 font-semibold">Filiação</th>
                      <th className="px-3 py-2 font-semibold">Telefones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {importPreview.slice(0, 120).map((row, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-mono text-[11px] text-[#475569]">
                          {row.id_seges || '—'}
                        </td>
                        <td className="px-3 py-2 font-medium text-[#0F172A]">
                          {row.nome_completo}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {row.turno} · {row.turma}
                        </td>
                        <td className="px-3 py-2 text-[#475569]">
                          {row.ano_escolaridade || '—'}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums">
                          {formatDateBr(row.data_nascimento)}
                        </td>
                        <td className="px-3 py-2 text-[#475569]">
                          {[row.filiacao.mae, row.filiacao.pai]
                            .filter(Boolean)
                            .join(' / ') || '—'}
                        </td>
                        <td className="px-3 py-2 text-[#475569]">
                          {row.contatos.map((c) => c.telefone).join(' · ') || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* PAINEL 2 — Inclusão Manual de Estudante */}
      {canManageStudents && (
        <section
          ref={manualFormRef}
          className="rounded-xl border border-[#E2E8F0] bg-white p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
            <div className="flex items-center gap-2.5">
              <div className="rounded-lg bg-[#1C2F57]/10 p-2 text-[#1C2F57] shrink-0">
                <UserPlus className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-[#1C2F57]">
                  {editingStudent
                    ? `2. Editar Cadastro: ${editingStudent.nome_completo}`
                    : '2. Inclusão Manual de Estudante'}
                </h2>
                <p className="text-xs text-[#475569]">
                  Cadastro individual de novo estudante e atualização de dados cadastrais no Google Drive.
                </p>
              </div>
            </div>
            {editingStudent && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#475569] hover:bg-slate-50"
              >
                Cancelar edição
              </button>
            )}
          </div>

          <form onSubmit={handlePrepareSave} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  ID SEGES
                </label>
                <input
                  type="text"
                  value={idSeges}
                  onChange={(e) => setIdSeges(e.target.value)}
                  placeholder="Opcional"
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-xs text-[#0F172A]"
                />
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Nome Completo
                </label>
                <input
                  type="text"
                  required
                  value={nomeCompleto}
                  onChange={(e) => setNomeCompleto(e.target.value)}
                  placeholder="Nome completo do estudante"
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Nascimento
                </label>
                <input
                  type="date"
                  value={dataNascimento}
                  onChange={(e) => setDataNascimento(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-xs text-[#0F172A]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Turno
                </label>
                <select
                  value={studentTurno}
                  onChange={(e) => setStudentTurno(e.target.value as Turno)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                >
                  <option value="Matutino">Matutino</option>
                  <option value="Integral">Integral</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Turma
                </label>
                <input
                  type="text"
                  required
                  value={turma}
                  onChange={(e) => setTurma(e.target.value)}
                  placeholder="Ex.: Turma 01"
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Ano / Escolaridade
                </label>
                <input
                  type="text"
                  value={anoEscolaridade}
                  onChange={(e) => setAnoEscolaridade(e.target.value)}
                  placeholder="Ex.: 1ª Série EM"
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Filiação 1 (Mãe)
                </label>
                <input
                  type="text"
                  value={mae}
                  onChange={(e) => setMae(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Filiação 2 (Pai)
                </label>
                <input
                  type="text"
                  value={pai}
                  onChange={(e) => setPai(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  URL da Foto (opcional)
                </label>
                <input
                  type="url"
                  value={fotoUrl}
                  onChange={(e) => setFotoUrl(e.target.value)}
                  placeholder="https://..."
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F172A]">
                Endereço Unificado
              </label>
              <input
                type="text"
                value={enderecoUnificado}
                onChange={(e) => setEnderecoUnificado(e.target.value)}
                placeholder="Rua, número, bairro, município..."
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
              />
            </div>

            {/* Lista Estruturada de Contatos */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1C2F57]">
                  Contatos Familiares Normalizados
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setContatos((prev) => [
                      ...prev,
                      { nome: '', telefone: '', parentesco: 'Responsável' },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1C2F57] hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Adicionar contato</span>
                </button>
              </div>

              {contatos.map((c, idx) => (
                <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <input
                    type="text"
                    value={c.nome}
                    onChange={(e) => {
                      const next = [...contatos];
                      next[idx] = { ...next[idx], nome: e.target.value };
                      setContatos(next);
                    }}
                    placeholder="Nome do responsável"
                    className="sm:col-span-5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={c.telefone}
                    onChange={(e) => {
                      const next = [...contatos];
                      next[idx] = { ...next[idx], telefone: e.target.value };
                      setContatos(next);
                    }}
                    placeholder="Telefone / WhatsApp"
                    className="sm:col-span-4 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-mono text-xs"
                  />
                  <div className="sm:col-span-3 flex gap-2">
                    <input
                      type="text"
                      value={c.parentesco}
                      onChange={(e) => {
                        const next = [...contatos];
                        next[idx] = { ...next[idx], parentesco: e.target.value };
                        setContatos(next);
                      }}
                      placeholder="Parentesco"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs"
                    />
                    {contatos.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setContatos((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded-lg border border-[#E2E8F0] bg-white px-2 text-[#DC2626] hover:bg-red-50"
                        aria-label="Remover contato"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={syncDocOnSave}
                  onChange={(e) => setSyncDocOnSave(e.target.checked)}
                  className="h-4 w-4 accent-[#1C2F57]"
                />
                <span>Criar/Atualizar Google Doc individual na pasta da turma</span>
              </label>

              <button
                type="submit"
                className="rounded-lg bg-[#1C2F57] px-5 py-2 text-xs font-semibold text-white hover:bg-[#142240]"
              >
                {editingStudent ? 'Salvar Alterações' : 'Cadastrar Estudante'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* PAINEL 3 — Transferência de Estudantes (Interna & Externa) */}
      {canManageStudents && (
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-5">
          <div className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-[#1C2F57] p-2.5 text-white shrink-0">
                <ArrowRightLeft className="h-5 w-5 text-[#F08A1D]" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-[#1C2F57]">
                  3. Transferência de Estudantes
                </h2>
                <p className="text-xs text-[#475569]">
                  Realize transferências internas (entre turmas/turnos com movimentação do Google Doc) ou registre transferência externa de escola.
                </p>
              </div>
            </div>

            <div className="flex items-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1 shrink-0">
              <button
                type="button"
                onClick={() => setTransferTab('INTERNA')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                  transferTab === 'INTERNA'
                    ? 'bg-[#1C2F57] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>Transferência Interna (Turma / Turno)</span>
              </button>
              <button
                type="button"
                onClick={() => setTransferTab('EXTERNA')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                  transferTab === 'EXTERNA'
                    ? 'bg-[#DC2626] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <UserMinus className="h-3.5 w-3.5" />
                <span>Transferido de Escola</span>
              </button>
            </div>
          </div>

          {transferTab === 'INTERNA' ? (
            <form onSubmit={handlePrepareInternalTransfer} className="space-y-4">
              {internalError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{internalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    1. Turno Origem
                  </label>
                  <select
                    value={internalOriginTurno}
                    onChange={(e) => {
                      setInternalOriginTurno(e.target.value as Turno);
                      setInternalOriginTurma('');
                      setInternalStudentId('');
                      setInternalError(null);
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#1C2F57]"
                  >
                    <option value="Matutino">Matutino</option>
                    <option value="Integral">Integral</option>
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    2. Turma Origem
                  </label>
                  <select
                    value={effectiveInternalOriginTurma}
                    onChange={(e) => {
                      setInternalOriginTurma(e.target.value);
                      setInternalStudentId('');
                      setInternalError(null);
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                  >
                    {internalOriginTurmas.length === 0 && (
                      <option value="">
                        {isLoadingOtherShift ? 'Carregando...' : 'Sem turmas'}
                      </option>
                    )}
                    {internalOriginTurmas.map((tm) => (
                      <option key={tm} value={tm}>
                        {tm}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    3. Estudante
                  </label>
                  <select
                    required
                    value={internalStudentId}
                    onChange={(e) => {
                      setInternalStudentId(e.target.value);
                      setInternalError(null);
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
                  >
                    <option value="">
                      Selecione ({internalSelectableStudents.length} ativos)...
                    </option>
                    {internalSelectableStudents.map((st) => (
                      <option key={st.student_id} value={st.student_id}>
                        {st.nome_completo}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    4. Turno Destino
                  </label>
                  <select
                    value={internalDestTurno}
                    onChange={(e) => {
                      setInternalDestTurno(e.target.value as Turno);
                      setInternalDestTurmaChoice('');
                      setInternalError(null);
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#1C2F57]"
                  >
                    <option value="Matutino">Matutino</option>
                    <option value="Integral">Integral</option>
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    5. Turma Destino
                  </label>
                  <select
                    value={effectiveInternalDestTurmaChoice}
                    onChange={(e) => {
                      setInternalDestTurmaChoice(e.target.value);
                      setInternalError(null);
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                  >
                    {internalDestTurmas.map((tm) => (
                      <option key={tm} value={tm}>
                        {tm}
                      </option>
                    ))}
                    <option value="__NOVA__">+ Digitar nova turma...</option>
                  </select>
                  {effectiveInternalDestTurmaChoice === '__NOVA__' && (
                    <input
                      type="text"
                      required
                      value={internalDestTurmaCustom}
                      onChange={(e) => setInternalDestTurmaCustom(e.target.value)}
                      placeholder="Ex.: Turma 06"
                      className="mt-2 w-full rounded-lg border border-[#1C2F57]/40 bg-white px-3 py-2 text-xs text-[#0F172A]"
                    />
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                <p className="text-xs text-[#475569]">
                  Atualiza <span className="font-mono">base_estudantes.json</span>, preserva todo o histórico de ocorrências/atrasos entre turnos e move o Google Doc do estudante da pasta de origem para a pasta da turma de destino no Google Drive.
                </p>
                <button
                  type="submit"
                  disabled={!internalStudentId || isLoadingOtherShift}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-4 py-2 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5 text-[#F08A1D]" />
                  <span>Confirmar Transferência Interna</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handlePrepareExternalTransfer} className="space-y-4">
              {externalError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{externalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    1. Turno
                  </label>
                  <select
                    value={externalOriginTurno}
                    onChange={(e) => {
                      setExternalOriginTurno(e.target.value as Turno);
                      setExternalOriginTurma('');
                      setExternalStudentId('');
                      setExternalError(null);
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#1C2F57]"
                  >
                    <option value="Matutino">Matutino</option>
                    <option value="Integral">Integral</option>
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    2. Turma de Origem
                  </label>
                  <select
                    value={effectiveExternalOriginTurma}
                    onChange={(e) => {
                      setExternalOriginTurma(e.target.value);
                      setExternalStudentId('');
                      setExternalError(null);
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                  >
                    {externalOriginTurmas.length === 0 && (
                      <option value="">
                        {isLoadingOtherShift ? 'Carregando...' : 'Sem turmas'}
                      </option>
                    )}
                    {externalOriginTurmas.map((tm) => (
                      <option key={tm} value={tm}>
                        {tm}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    3. Estudante
                  </label>
                  <select
                    required
                    value={externalStudentId}
                    onChange={(e) => {
                      setExternalStudentId(e.target.value);
                      setExternalError(null);
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
                  >
                    <option value="">
                      Selecione ({externalSelectableStudents.length} ativos)...
                    </option>
                    {externalSelectableStudents.map((st) => (
                      <option key={st.student_id} value={st.student_id}>
                        {st.nome_completo}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    4. Data da Transferência
                  </label>
                  <input
                    type="date"
                    required
                    value={externalTransferDate}
                    onChange={(e) => {
                      setExternalTransferDate(e.target.value);
                      setExternalError(null);
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-xs text-[#0F172A]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/60 px-4 py-3">
                <div className="text-xs text-[#7F1D1D] space-y-1">
                  <p className="font-bold flex items-center gap-1.5 text-[#DC2626]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>Efeitos automáticos da transferência externa:</span>
                  </p>
                  <p>
                    1) Mantém o Google Doc na pasta da turma de origem e insere aviso destacado com a data. · 2) Exibe tag vermelha na Ficha Individual e bloqueia novos atrasos e ocorrências. · 3) Encerra automaticamente eventuais alertas ativos na Central de Alertas.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={!externalStudentId || !externalTransferDate || isLoadingOtherShift}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <UserMinus className="h-3.5 w-3.5" />
                  <span>Registrar Transferido de Escola</span>
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* PAINEL 4 — Registro de Acompanhamento dos Estudantes (APOIE, AEE, PEDAGÓGICO) */}
      {canViewSectors && (
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-5">
          <div className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-[#1C2F57] p-2.5 text-white shrink-0">
                <Shield className="h-5 w-5 text-[#F08A1D]" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-[#1C2F57]">
                  4. Registro de Acompanhamento dos Estudantes
                </h2>
                <p className="text-xs text-[#475569]">
                  Painel sigiloso por seleção individual (uso exclusivo do sistema — nunca exportado ao Google Docs).
                </p>
              </div>
            </div>
          </div>

          {/* Cards resumidos de contagem por setor */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {ALL_SETORES.map((s) => (
              <div
                key={s}
                className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3"
              >
                <div>
                  <p className="text-xs font-semibold text-[#475569]">
                    Total {s}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#64748B]">
                    Estudantes ativos no setor
                  </p>
                </div>
                <span className="font-display text-2xl font-bold tabular-nums text-[#1C2F57]">
                  {sectorTotals[s]}
                </span>
              </div>
            ))}
          </div>

          {/* Seletor de Turma, Estudante e Setor para Registrar ou Encerrar */}
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!canManageSectors || !selectedQuickStudent) return;
                if (selectedQuickStudent.status === 'Transferido') return;
                const current = selectedQuickStudent.acompanhamentos || [];
                if (current.includes(quickSetor)) return;
                setIsUpdatingSector(true);
                try {
                  await onUpdateAcompanhamentos(selectedQuickStudent, [
                    ...current,
                    quickSetor,
                  ]);
                } finally {
                  setIsUpdatingSector(false);
                }
              }}
              className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end"
            >
              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  1. Turma
                </label>
                <select
                  value={effectiveQuickTurma}
                  onChange={(e) => {
                    setQuickTurma(e.target.value);
                    setQuickStudentId('');
                  }}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                >
                  {turmas.length === 0 && <option value="">Sem turmas</option>}
                  {turmas.map((tm) => (
                    <option key={tm} value={tm}>
                      {tm}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  2. Estudante
                </label>
                <select
                  value={quickStudentId}
                  onChange={(e) => setQuickStudentId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
                >
                  <option value="">
                    Selecione ({quickStudentsInTurma.length} na turma)...
                  </option>
                  {quickStudentsInTurma.map((st) => {
                    const activeCount = (st.acompanhamentos || []).length;
                    const suffix =
                      st.status === 'Transferido'
                        ? ' (Transferido)'
                        : activeCount > 0
                        ? ` (${st.acompanhamentos?.join(', ')})`
                        : '';
                    return (
                      <option key={st.student_id} value={st.student_id}>
                        {st.nome_completo}
                        {suffix}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  3. Setor
                </label>
                <select
                  value={quickSetor}
                  onChange={(e) => setQuickSetor(e.target.value as AcompanhamentoSetorial)}
                  disabled={!canManageSectors}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#1C2F57] disabled:opacity-60"
                >
                  {ALL_SETORES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {canManageSectors && (
                <div className="md:col-span-3">
                  <button
                    type="submit"
                    disabled={
                      isUpdatingSector ||
                      !selectedQuickStudent ||
                      selectedQuickStudent.status === 'Transferido' ||
                      (selectedQuickStudent.acompanhamentos || []).includes(quickSetor)
                    }
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1C2F57] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>
                      {isUpdatingSector
                        ? 'Salvando...'
                        : selectedQuickStudent &&
                          (selectedQuickStudent.acompanhamentos || []).includes(quickSetor)
                        ? `Já possui ${quickSetor}`
                        : 'Registrar Acompanhamento'}
                    </span>
                  </button>
                </div>
              )}
            </form>

            {/* Ações individuais para o estudante selecionado no momento */}
            {!selectedQuickStudent ? (
              <p className="border-t border-[#E2E8F0] pt-3 text-xs text-[#475569]">
                Selecione a turma e o estudante acima para registrar um novo setor ou encerrar acompanhamentos ativos deste estudante.
              </p>
            ) : (
              <div className="border-t border-[#E2E8F0] pt-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-[#1C2F57]">
                      {selectedQuickStudent.nome_completo}
                    </span>
                    <span className="text-[#475569]">
                      · {selectedQuickStudent.turma} · {selectedQuickStudent.turno}
                    </span>
                    {selectedQuickStudent.status === 'Transferido' && (
                      <span className="font-bold text-[#DC2626]">
                        · Transferido de escola
                      </span>
                    )}
                    {canViewDossier && (
                      <button
                        type="button"
                        onClick={() => onOpenDossier(selectedQuickStudent)}
                        className="font-semibold text-[#1C2F57] underline hover:text-[#F08A1D]"
                      >
                        Abrir Ficha Individual
                      </button>
                    )}
                  </div>

                  {(selectedQuickStudent.acompanhamentos || []).length === 0 ? (
                    <p className="text-xs text-[#475569]">
                      Nenhum acompanhamento setorial ativo para este estudante.
                    </p>
                  ) : (
                    <p className="text-xs text-[#475569]">
                      Acompanhamentos ativos:{' '}
                      <strong className="text-[#0F172A]">
                        {(selectedQuickStudent.acompanhamentos || []).join(' · ')}
                      </strong>
                    </p>
                  )}
                </div>

                {canManageSectors &&
                  (selectedQuickStudent.acompanhamentos || []).length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {(selectedQuickStudent.acompanhamentos || []).map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          disabled={isUpdatingSector}
                          onClick={async () => {
                            setIsUpdatingSector(true);
                            try {
                              await onUpdateAcompanhamentos(
                                selectedQuickStudent,
                                (selectedQuickStudent.acompanhamentos || []).filter(
                                  (item) => item !== sec
                                )
                              );
                            } finally {
                              setIsUpdatingSector(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-red-50 disabled:opacity-50 whitespace-nowrap"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Encerrar {sec}</span>
                        </button>
                      ))}

                      {(selectedQuickStudent.acompanhamentos || []).length > 1 && (
                        <button
                          type="button"
                          disabled={isUpdatingSector}
                          onClick={async () => {
                            setIsUpdatingSector(true);
                            try {
                              await onUpdateAcompanhamentos(selectedQuickStudent, []);
                            } finally {
                              setIsUpdatingSector(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
                        >
                          <span>Encerrar Todos</span>
                        </button>
                      )}
                    </div>
                  )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* PAINEL 5 — Lista Geral de Todos os Estudantes Cadastrados */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              5. Lista Geral de Estudantes Cadastrados ({filteredStudents.length})
            </h2>
            <p className="text-xs text-[#475569]">
              Ano Letivo {anoLetivo} · Turno {turno}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
              {(['Matutino', 'Integral'] as Turno[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setFilterTurma('TODAS');
                    onChangeTurno(t);
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    turno === t
                      ? 'bg-[#1C2F57] text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <select
              value={filterStatus}
              onChange={(e) =>
                setFilterStatus(
                  e.target.value as 'TODOS' | 'ATIVO' | 'TRANSFERIDO'
                )
              }
              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A]"
              aria-label="Filtrar por situação cadastral"
            >
              <option value="TODOS">Todos os status</option>
              <option value="ATIVO">Somente Ativos</option>
              <option value="TRANSFERIDO">Somente Transferidos</option>
            </select>

            {canViewSectors && (
              <select
                value={filterSetor}
                onChange={(e) =>
                  setFilterSetor(e.target.value as 'TODOS' | AcompanhamentoSetorial)
                }
                className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C2F57]"
              >
                <option value="TODOS">Todos os setores</option>
                {ALL_SETORES.map((s) => (
                  <option key={s} value={s}>
                    Com {s}
                  </option>
                ))}
              </select>
            )}

            <select
              value={filterTurma}
              onChange={(e) => setFilterTurma(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="TODAS">Todas as turmas</option>
              {turmas.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome, SEGES ou mãe..."
                className="w-56 rounded-lg border border-[#E2E8F0] pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>
        </div>

        {filteredStudents.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#475569]">
            Nenhum estudante encontrado para os filtros atuais.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Estudante</th>
                  <th className="px-3.5 py-2.5 font-semibold">Turma / Série</th>
                  {canViewSectors && (
                    <th className="px-3.5 py-2.5 font-semibold">Acompanhamento</th>
                  )}
                  <th className="px-3.5 py-2.5 font-semibold">Contatos</th>
                  <th className="px-3.5 py-2.5 font-semibold">Google Doc</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredStudents.map((st) => {
                  const safeDoc = sanitizeExternalUrl(st.google_doc_url);
                  const activeSectors = st.acompanhamentos || [];
                  const isTransferred = st.status === 'Transferido';
                  const transferDateBr = st.data_transferencia
                    ? formatDateBr(st.data_transferencia)
                    : '';

                  return (
                    <tr
                      key={st.student_id}
                      className={
                        isTransferred
                          ? 'bg-red-50/35 hover:bg-red-50/60'
                          : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="px-3.5 py-3">
                        <div className="flex items-center gap-2.5">
                          <DrivePhoto
                            accessToken={accessToken}
                            driveFileId={st.foto_drive_id}
                            externalUrl={st.foto_url}
                            studentName={st.nome_completo}
                            className="h-9 w-9 rounded-lg shrink-0"
                            textClassName="text-[11px] font-bold"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold text-[#0F172A]">
                                {st.nome_completo}
                              </p>
                              {isTransferred && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-[#DC2626] px-2 py-0.5 text-[10px] font-bold text-white">
                                  {transferDateBr
                                    ? `TRANSFERIDO EM ${transferDateBr}`
                                    : 'TRANSFERIDO DE ESCOLA'}
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-[10px] text-[#475569]">
                              {st.id_seges
                                ? `SEGES: ${st.id_seges} · Nasc.: ${formatDateBr(
                                    st.data_nascimento
                                  )}`
                                : `Nasc.: ${formatDateBr(st.data_nascimento)}`}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3.5 py-3 font-medium text-[#1C2F57] whitespace-nowrap">
                        <span>{st.turma}</span>
                        {st.ano_escolaridade && (
                          <span className="block text-[11px] font-normal text-[#475569]">
                            {st.ano_escolaridade}
                          </span>
                        )}
                      </td>
                      {canViewSectors && (
                        <td className="px-3.5 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {activeSectors.length === 0 ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              activeSectors.map((sec) => (
                                <span
                                  key={sec}
                                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold ${SETOR_TAG_STYLES[sec]}`}
                                >
                                  {sec}
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                      )}
                      <td className="px-3.5 py-3 text-[#475569]">
                        {st.contatos[0]
                          ? `${st.contatos[0].telefone} (${st.contatos[0].parentesco})`
                          : '—'}
                      </td>
                      <td className="px-3.5 py-3">
                        {safeDoc ? (
                          <a
                            href={safeDoc}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#1C2F57] hover:underline"
                          >
                            <ExternalLink className="h-3 w-3 text-[#F08A1D]" />
                            <span>Abrir Doc</span>
                          </a>
                        ) : (
                          <span className="text-slate-400">Sob demanda</span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canViewDossier && (
                            <button
                              type="button"
                              onClick={() => onOpenDossier(st)}
                              title="Abrir Dossiê"
                              className="rounded-md border border-[#E2E8F0] p-1.5 text-[#1C2F57] hover:bg-slate-100"
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canManageStudents && (
                            <button
                              type="button"
                              onClick={() => handleStartEdit(st)}
                              title="Editar cadastro"
                              className="rounded-md border border-[#E2E8F0] p-1.5 text-[#475569] hover:bg-slate-100"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setPendingDelete(st)}
                              title="Remover estudante"
                              className="rounded-md border border-[#E2E8F0] p-1.5 text-[#DC2626] hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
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

      {/* Confirmação de Cadastro / Edição */}
      <ConfirmDialog
        open={Boolean(pendingSave)}
        title={
          editingStudent
            ? 'Confirmar atualização de cadastro do estudante?'
            : 'Confirmar inclusão de estudante no Google Drive?'
        }
        description="O cadastro normalizado será gravado em base_estudantes.json no turno selecionado."
        details={
          pendingSave
            ? [
                `Estudante: ${pendingSave.nome_completo}`,
                `Destino: ${anoLetivo} · ${pendingSave.turno} · ${pendingSave.turma}`,
                syncDocOnSave
                  ? 'Google Doc individual será criado/atualizado automaticamente.'
                  : 'Somente atualização cadastral JSON.',
              ]
            : undefined
        }
        confirmLabel="Salvar no Drive"
        isProcessing={isProcessing}
        onCancel={() => setPendingSave(null)}
        onConfirm={async () => {
          if (!pendingSave) return;
          setIsProcessing(true);
          try {
            await onSaveStudent(
              pendingSave,
              editingStudent || undefined,
              syncDocOnSave
            );
            setPendingSave(null);
            resetForm();
          } finally {
            setIsProcessing(false);
          }
        }}
      />

      {/* Confirmação de Transferência Interna */}
      <ConfirmDialog
        open={Boolean(pendingInternalTransfer)}
        title="Confirmar transferência interna de estudante?"
        description="O estudante será atualizado no JSON e seu arquivo Google Doc será movido fisicamente no Google Drive para a pasta da turma de destino."
        details={
          pendingInternalTransfer
            ? [
                `Estudante: ${pendingInternalTransfer.student.nome_completo}`,
                `Origem: ${pendingInternalTransfer.originTurno} · ${pendingInternalTransfer.originTurma}`,
                `Destino: ${pendingInternalTransfer.destTurno} · ${pendingInternalTransfer.destTurma}`,
              ]
            : undefined
        }
        confirmLabel="Transferir e Mover Doc"
        isProcessing={isProcessing}
        onCancel={() => setPendingInternalTransfer(null)}
        onConfirm={async () => {
          if (!pendingInternalTransfer) return;
          setIsProcessing(true);
          setInternalError(null);
          try {
            await onInternalTransfer(pendingInternalTransfer);
            setPendingInternalTransfer(null);
            setInternalStudentId('');
            setInternalDestTurmaCustom('');
          } catch (err) {
            setInternalError(
              err instanceof Error
                ? err.message
                : 'Falha ao executar transferência interna.'
            );
            setPendingInternalTransfer(null);
          } finally {
            setIsProcessing(false);
          }
        }}
      />

      {/* Confirmação de Transferência Externa */}
      <ConfirmDialog
        open={Boolean(pendingExternalTransfer)}
        variant="danger"
        title="Confirmar transferência externa (Transferido de Escola)?"
        description="O Google Doc permanecerá na pasta de origem com aviso destacado. O estudante receberá tag vermelha, ficará bloqueado para novos atrasos e ocorrências, e eventuais alertas ativos serão encerrados."
        details={
          pendingExternalTransfer
            ? [
                `Estudante: ${pendingExternalTransfer.student.nome_completo}`,
                `Turma / Turno de origem: ${pendingExternalTransfer.originTurma} (${pendingExternalTransfer.originTurno})`,
                `Data da Transferência: ${formatDateBr(pendingExternalTransfer.transferDate)}`,
              ]
            : undefined
        }
        confirmLabel="Confirmar Transferência Externa"
        isProcessing={isProcessing}
        onCancel={() => setPendingExternalTransfer(null)}
        onConfirm={async () => {
          if (!pendingExternalTransfer) return;
          setIsProcessing(true);
          setExternalError(null);
          try {
            await onExternalTransfer(pendingExternalTransfer);
            setPendingExternalTransfer(null);
            setExternalStudentId('');
          } catch (err) {
            setExternalError(
              err instanceof Error
                ? err.message
                : 'Falha ao registrar transferência externa.'
            );
            setPendingExternalTransfer(null);
          } finally {
            setIsProcessing(false);
          }
        }}
      />

      {/* Confirmação de Importação em Lote */}
      <ConfirmDialog
        open={pendingBatchConfirm}
        title={`Confirmar importação de ${importPreview.length} estudante(s)?`}
        description="Etapa 1 grava imediatamente todos os registros no JSON do turno. Etapa 2 cria os Google Docs em lotes seguros de 5 alunos."
        details={[
          `Quantidade de registros validados: ${importPreview.length}`,
          createDocsOnImport
            ? 'Fila de lotes de 5 Google Docs iniciará logo após gravar a base JSON.'
            : 'Os Google Docs serão criados sob demanda quando a ficha for aberta.',
        ]}
        confirmLabel="Gravar Base Agora"
        isProcessing={isProcessing}
        onCancel={() => setPendingBatchConfirm(false)}
        onConfirm={async () => {
          setIsProcessing(true);
          try {
            const now = new Date().toISOString();
            const prepared: Student[] = importPreview.map((row) => ({
              ...row,
              student_id: generateUuid(),
              created_at: now,
              updated_at: now,
            }));
            const savedStudents = await onBatchSaveStudentsJson(prepared);
            setPendingBatchConfirm(false);
            setImportPreview([]);
            if (createDocsOnImport && savedStudents.length > 0) {
              startBatchQueue(savedStudents);
            }
          } catch (err) {
            setImportError(
              err instanceof Error ? err.message : 'Falha ao salvar base JSON.'
            );
          } finally {
            setIsProcessing(false);
          }
        }}
      />

      {/* Confirmação de Exclusão */}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        variant="danger"
        title="Confirmar remoção do estudante?"
        description="O estudante será removido do cadastro ativo em base_estudantes.json neste turno/ano."
        details={
          pendingDelete
            ? [
                `Estudante: ${pendingDelete.nome_completo}`,
                `Turma: ${pendingDelete.turma} (${pendingDelete.turno})`,
              ]
            : undefined
        }
        confirmLabel="Remover Estudante"
        isProcessing={isProcessing}
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          setIsProcessing(true);
          try {
            await onDeleteStudent(pendingDelete);
            setPendingDelete(null);
          } finally {
            setIsProcessing(false);
          }
        }}
      />

      {/* Modal Dedicado de Importação de Planilha AEE */}
      {showAeeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="aee-modal-title"
        >
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xl">
            <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#1C2F57] px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <Sparkles className="h-5 w-5 text-[#F08A1D]" />
                <div>
                  <h2 id="aee-modal-title" className="text-sm font-bold sm:text-base">
                    Importar Planilha AEE (.xlsx / .csv)
                  </h2>
                  <p className="text-[11px] text-slate-200">
                    Marca automaticamente a tag AEE nos estudantes cadastrados (uso sigiloso, não vai aos Google Docs)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAeeModal(false)}
                className="rounded-lg p-1.5 text-slate-200 hover:bg-white/15 hover:text-white"
                aria-label="Fechar modal AEE"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="rounded-xl border border-dashed border-purple-300 bg-purple-50/40 p-5 text-center space-y-3">
                <p className="text-xs text-[#475569]">
                  Envie uma planilha contendo coluna de <strong>Matrícula / ID SEGES</strong> ou{' '}
                  <strong>Nome Completo</strong> para localizar os estudantes do turno{' '}
                  <strong>{turno}</strong>.
                </p>
                <input
                  ref={aeeFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleAeeFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => aeeFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{aeeFileName ? `Trocar arquivo (${aeeFileName})` : 'Selecionar Planilha AEE'}</span>
                </button>
              </div>

              {aeeImportError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#DC2626]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{aeeImportError}</span>
                </div>
              )}

              {aeeMatches.length > 0 && (
                <div className="rounded-xl border border-purple-200 bg-[#F8FAFC] p-4 space-y-3">
                  <p className="text-xs font-bold text-[#1C2F57]">
                    {aeeMatches.length} estudante(s) localizado(s) para marcação AEE
                  </p>
                  <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto">
                    {aeeMatches.map((m) => {
                      const alreadyAee = (m.acompanhamentos || []).includes('AEE');
                      return (
                        <span
                          key={m.student_id}
                          className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                            alreadyAee
                              ? 'border-slate-200 bg-slate-100 text-[#475569]'
                              : 'border-purple-200 bg-purple-50 text-purple-950'
                          }`}
                        >
                          {m.nome_completo} ({m.turma}){alreadyAee ? ' · já possui AEE' : ''}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {aeeUnmatchedNames.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-1.5">
                  <p className="text-xs font-semibold text-amber-900">
                    {aeeUnmatchedNames.length} registro(s) não localizado(s) no turno {turno}:
                  </p>
                  <p className="text-[11px] text-amber-800 max-h-24 overflow-y-auto">
                    {aeeUnmatchedNames.join(', ')}
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setShowAeeModal(false)}
                className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-slate-50"
              >
                Fechar
              </button>
              <button
                type="button"
                disabled={isSavingAeeBatch || aeeMatches.length === 0}
                onClick={async () => {
                  setIsSavingAeeBatch(true);
                  try {
                    await onBatchTagAee(aeeMatches.map((m) => m.student_id));
                    setAeeMatches([]);
                    setAeeUnmatchedNames([]);
                    setShowAeeModal(false);
                  } finally {
                    setIsSavingAeeBatch(false);
                  }
                }}
                className="rounded-lg bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
              >
                {isSavingAeeBatch
                  ? 'Aplicando marcação AEE...'
                  : `Confirmar Tag AEE (${aeeMatches.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
