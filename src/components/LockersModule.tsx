import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Lock,
  MapPin,
  Plus,
  Search,
  Trash2,
  Unlock,
  UserRound,
  Wrench,
  X,
} from 'lucide-react';
import {
  LockerBlock,
  LockerRecord,
  LockersData,
  LockerSector,
  Student,
  Turno,
  UserPermissions,
  UserRole,
} from '../types/school';
import { generateUuid } from '../lib/normalizers';
import { ConfirmDialog } from './ui/ConfirmDialog';

export const LOCKER_SECTORS: LockerSector[] = [
  'Corredor 1',
  'Hall da Coordenação',
  'Corredor 2',
  'Corredor da Biblioteca',
];

const BLOCK_SIZE = 16;

interface LockersModuleProps {
  anoLetivo: string;
  turno: Turno;
  students: Student[];
  isLoadingStudents?: boolean;
  lockersData: LockersData;
  userDisplayName: string;
  userRole: UserRole;
  permissions: UserPermissions;
  onSaveLockersData: (
    nextData: LockersData,
    audit?: {
      description: string;
      studentName?: string;
      turma?: string;
      targetTurno?: Turno;
    }
  ) => Promise<void>;
  onOpenDossierById?: (studentId: string) => void;
}

function formatLockerNumber(num: number): string {
  return String(num).padStart(2, '0');
}

function suggestBlockName(existingCount: number): string {
  if (existingCount < 26) {
    return `Bloco ${String.fromCharCode(65 + existingCount)}`;
  }
  return `Bloco ${existingCount + 1}`;
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const LockersModule: React.FC<LockersModuleProps> = ({
  anoLetivo,
  turno,
  students,
  isLoadingStudents = false,
  lockersData,
  userDisplayName,
  userRole,
  permissions,
  onSaveLockersData,
  onOpenDossierById,
}) => {
  const canManage = userRole === 'ADMIN' || permissions.gerenciarArmarios;
  const canViewDossier =
    userRole === 'ADMIN' || permissions.visualizarFichaIndividual;

  const [selectedSector, setSelectedSector] = useState<LockerSector | 'TODOS'>(
    'TODOS'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Modal: Adicionar Bloco
  const [isAddBlockOpen, setIsAddBlockOpen] = useState(false);
  const [blockSector, setBlockSector] = useState<LockerSector>('Corredor 1');
  const [blockStartInput, setBlockStartInput] = useState('1');
  const [blockNameInput, setBlockNameInput] = useState('');
  const [blockFormError, setBlockFormError] = useState<string | null>(null);

  // Modal: Detalhe / Ação de Armário
  const [activeLockerId, setActiveLockerId] = useState<string | null>(null);
  const [lockerModalMode, setLockerModalMode] = useState<
    'VIEW' | 'ASSIGN' | 'EDIT' | 'MAINTENANCE'
  >('VIEW');
  const [filterTurno, setFilterTurno] = useState<Turno | 'TODOS'>('TODOS');
  const [selectedTurma, setSelectedTurma] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [lockerObs, setLockerObs] = useState('');
  const [lockerFormError, setLockerFormError] = useState<string | null>(null);

  // Confirmações
  const [confirmReleaseOpen, setConfirmReleaseOpen] = useState(false);
  const [blockToDelete, setBlockToDelete] = useState<LockerBlock | null>(null);

  const blocks = useMemo(
    () =>
      [...lockersData.blocos].sort((a, b) => {
        const sIdxA = LOCKER_SECTORS.indexOf(a.setor);
        const sIdxB = LOCKER_SECTORS.indexOf(b.setor);
        if (sIdxA !== sIdxB) return sIdxA - sIdxB;
        return a.numeroInicial - b.numeroInicial;
      }),
    [lockersData.blocos]
  );

  const lockersByBlock = useMemo(() => {
    const map = new Map<string, LockerRecord[]>();
    for (const locker of lockersData.armarios) {
      const list = map.get(locker.blockId) || [];
      list.push(locker);
      map.set(locker.blockId, list);
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.numero - b.numero);
    }
    return map;
  }, [lockersData.armarios]);

  const activeLocker = useMemo(
    () => lockersData.armarios.find((a) => a.id === activeLockerId) || null,
    [lockersData.armarios, activeLockerId]
  );

  const activeLockerBlock = useMemo(
    () =>
      activeLocker
        ? lockersData.blocos.find((b) => b.id === activeLocker.blockId) || null
        : null,
    [activeLocker, lockersData.blocos]
  );

  const existingNumbersSet = useMemo(() => {
    return new Set(lockersData.armarios.map((a) => a.numero));
  }, [lockersData.armarios]);

  const studentsByIdMap = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of students) {
      map.set(s.student_id, s);
    }
    return map;
  }, [students]);

  const activeLockerStudent = useMemo(
    () =>
      activeLocker?.student_id
        ? studentsByIdMap.get(activeLocker.student_id) || null
        : null,
    [activeLocker, studentsByIdMap]
  );

  const studentLockerMap = useMemo(() => {
    const map = new Map<string, LockerRecord>();
    for (const locker of lockersData.armarios) {
      if (locker.status === 'OCUPADO' && locker.student_id) {
        map.set(locker.student_id, locker);
      }
    }
    return map;
  }, [lockersData.armarios]);

  const stats = useMemo(() => {
    const total = lockersData.armarios.length;
    let ocupados = 0;
    let vazios = 0;
    let manutencao = 0;
    for (const a of lockersData.armarios) {
      if (a.status === 'OCUPADO') ocupados++;
      else if (a.status === 'MANUTENCAO') manutencao++;
      else vazios++;
    }
    return { total, ocupados, vazios, manutencao };
  }, [lockersData.armarios]);

  const sectorCounts = useMemo(() => {
    const counts: Record<LockerSector, { total: number; ocupados: number; blocos: number }> = {
      'Corredor 1': { total: 0, ocupados: 0, blocos: 0 },
      'Hall da Coordenação': { total: 0, ocupados: 0, blocos: 0 },
      'Corredor 2': { total: 0, ocupados: 0, blocos: 0 },
      'Corredor da Biblioteca': { total: 0, ocupados: 0, blocos: 0 },
    };
    for (const b of lockersData.blocos) {
      if (counts[b.setor]) counts[b.setor].blocos++;
    }
    for (const a of lockersData.armarios) {
      if (counts[a.setor]) {
        counts[a.setor].total++;
        if (a.status === 'OCUPADO') counts[a.setor].ocupados++;
      }
    }
    return counts;
  }, [lockersData.blocos, lockersData.armarios]);

  // Busca
  const normalizedQuery = useMemo(
    () => normalizeSearch(searchQuery),
    [searchQuery]
  );

  const matchingLockerIds = useMemo(() => {
    if (!normalizedQuery) return new Set<string>();
    const numericQuery = /^\d+$/.test(normalizedQuery)
      ? parseInt(normalizedQuery, 10)
      : null;
    const matches = new Set<string>();
    for (const a of lockersData.armarios) {
      const numStr = formatLockerNumber(a.numero);
      const rawNumStr = String(a.numero);
      const nameMatch = a.student_name
        ? normalizeSearch(a.student_name).includes(normalizedQuery)
        : false;
      const turmaMatch = a.turma
        ? normalizeSearch(a.turma).includes(normalizedQuery)
        : false;
      const obsMatch = a.observacao
        ? normalizeSearch(a.observacao).includes(normalizedQuery)
        : false;
      const numMatch =
        numStr.includes(normalizedQuery) ||
        rawNumStr.includes(normalizedQuery) ||
        (numericQuery !== null && a.numero === numericQuery);

      if (numMatch || nameMatch || turmaMatch || obsMatch) {
        matches.add(a.id);
      }
    }
    return matches;
  }, [lockersData.armarios, normalizedQuery]);

  // Opções de Turma / Estudante para vínculo
  const availableStudentsByTurno = useMemo(() => {
    if (filterTurno === 'TODOS') return students;
    return students.filter((s) => s.turno === filterTurno);
  }, [students, filterTurno]);

  const turmaOptions = useMemo(() => {
    const map = new Map<string, { label: string; turma: string; turno: Turno }>();
    for (const s of availableStudentsByTurno) {
      const key = `${s.turno}::${s.turma}`;
      if (!map.has(key)) {
        map.set(key, {
          label: `${s.turma} (${s.turno})`,
          turma: s.turma,
          turno: s.turno,
        });
      }
    }
    return Array.from(map.entries())
      .map(([key, val]) => ({ key, ...val }))
      .sort((a, b) => {
        if (a.turno !== b.turno) return a.turno.localeCompare(b.turno);
        return a.turma.localeCompare(b.turma, 'pt-BR', { numeric: true });
      });
  }, [availableStudentsByTurno]);

  const studentsInSelectedTurma = useMemo(() => {
    if (!selectedTurma) return [];
    const [tTurno, tName] = selectedTurma.split('::');
    return students
      .filter((s) => s.turno === tTurno && s.turma === tName)
      .sort((a, b) => a.nome_completo.localeCompare(b.nome_completo, 'pt-BR'));
  }, [students, selectedTurma]);

  const selectedStudentObj = useMemo(
    () => students.find((s) => s.student_id === selectedStudentId) || null,
    [students, selectedStudentId]
  );

  const selectedStudentExistingLocker = useMemo(() => {
    if (!selectedStudentId) return null;
    const existing = studentLockerMap.get(selectedStudentId);
    if (!existing || existing.id === activeLockerId) return null;
    return existing;
  }, [selectedStudentId, studentLockerMap, activeLockerId]);

  // Validação em tempo real do novo bloco
  const parsedStartNum = parseInt(blockStartInput, 10);
  const blockRangeValidation = useMemo(() => {
    if (!Number.isInteger(parsedStartNum) || parsedStartNum < 1) {
      return {
        valid: false,
        endNum: null,
        duplicates: [] as number[],
        error: 'Informe um número inicial inteiro maior ou igual a 1.',
      };
    }
    const endNum = parsedStartNum + BLOCK_SIZE - 1;
    const duplicates: number[] = [];
    for (let n = parsedStartNum; n <= endNum; n++) {
      if (existingNumbersSet.has(n)) {
        duplicates.push(n);
      }
    }
    if (duplicates.length > 0) {
      const sample = duplicates
        .slice(0, 6)
        .map((n) => formatLockerNumber(n))
        .join(', ');
      const suffix = duplicates.length > 6 ? '...' : '';
      return {
        valid: false,
        endNum,
        duplicates,
        error: `Já existem armários cadastrados nesta faixa (${sample}${suffix}). Escolha outra numeração inicial.`,
      };
    }
    return { valid: true, endNum, duplicates: [], error: null };
  }, [parsedStartNum, existingNumbersSet]);

  const openAddBlockModal = () => {
    const maxNum = lockersData.armarios.reduce(
      (max, a) => (a.numero > max ? a.numero : max),
      0
    );
    setBlockSector(selectedSector === 'TODOS' ? 'Corredor 1' : selectedSector);
    setBlockStartInput(String(maxNum + 1));
    setBlockNameInput(suggestBlockName(lockersData.blocos.length));
    setBlockFormError(null);
    setIsAddBlockOpen(true);
  };

  const handleCreateBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (!blockRangeValidation.valid || !blockRangeValidation.endNum) {
      setBlockFormError(blockRangeValidation.error || 'Faixa inválida.');
      return;
    }

    const now = new Date().toISOString();
    const blockId = generateUuid();
    const finalName =
      blockNameInput.trim() || suggestBlockName(lockersData.blocos.length);

    const newBlock: LockerBlock = {
      id: blockId,
      nome: finalName,
      setor: blockSector,
      numeroInicial: parsedStartNum,
      quantidade: 16,
      criadoPor: userDisplayName || 'Sistema',
      created_at: now,
    };

    const newLockers: LockerRecord[] = [];
    for (let i = 0; i < BLOCK_SIZE; i++) {
      const num = parsedStartNum + i;
      newLockers.push({
        id: generateUuid(),
        blockId,
        numero: num,
        setor: blockSector,
        status: 'VAZIO',
        updatedAt: now,
        updatedBy: userDisplayName || 'Sistema',
      });
    }

    const nextData: LockersData = {
      blocos: [...lockersData.blocos, newBlock],
      armarios: [...lockersData.armarios, ...newLockers],
      updatedAt: now,
    };

    setIsSaving(true);
    try {
      await onSaveLockersData(nextData, {
        description: `Bloco "${finalName}" cadastrado no setor ${blockSector} (armários ${formatLockerNumber(
          parsedStartNum
        )} a ${formatLockerNumber(blockRangeValidation.endNum)}).`,
      });
      setIsAddBlockOpen(false);
    } catch {
      // Erro já exibido via toast
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteBlock = async () => {
    if (!blockToDelete || !canManage) return;
    const now = new Date().toISOString();
    const nextData: LockersData = {
      blocos: lockersData.blocos.filter((b) => b.id !== blockToDelete.id),
      armarios: lockersData.armarios.filter((a) => a.blockId !== blockToDelete.id),
      updatedAt: now,
    };
    setIsSaving(true);
    try {
      await onSaveLockersData(nextData, {
        description: `Bloco "${blockToDelete.nome}" removido do setor ${blockToDelete.setor} (armários ${formatLockerNumber(
          blockToDelete.numeroInicial
        )} a ${formatLockerNumber(blockToDelete.numeroInicial + 15)}).`,
      });
      setBlockToDelete(null);
    } catch {
      // Toast já exibido
    } finally {
      setIsSaving(false);
    }
  };

  const openLockerModal = (locker: LockerRecord) => {
    setActiveLockerId(locker.id);
    setLockerFormError(null);
    setLockerObs(locker.observacao || '');
    setFilterTurno('TODOS');

    if (locker.status === 'OCUPADO') {
      setLockerModalMode('VIEW');
      setSelectedTurma(
        locker.turno && locker.turma ? `${locker.turno}::${locker.turma}` : ''
      );
      setSelectedStudentId(locker.student_id || '');
    } else if (locker.status === 'VAZIO') {
      setLockerModalMode(canManage ? 'ASSIGN' : 'VIEW');
      setSelectedTurma('');
      setSelectedStudentId('');
    } else {
      setLockerModalMode('VIEW');
      setSelectedTurma('');
      setSelectedStudentId('');
    }
  };

  const closeLockerModal = () => {
    setActiveLockerId(null);
    setConfirmReleaseOpen(false);
    setLockerFormError(null);
  };

  const handleAssignStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLocker || !canManage) return;
    if (!selectedStudentObj) {
      setLockerFormError('Selecione uma turma e um estudante para vincular.');
      return;
    }
    if (selectedStudentObj.status === 'Transferido') {
      setLockerFormError(
        'Não é possível vincular armário a um estudante transferido.'
      );
      return;
    }

    const now = new Date().toISOString();
    const isEdit = activeLocker.status === 'OCUPADO';
    const nextLockers = lockersData.armarios.map((a) => {
      if (a.id !== activeLocker.id) return a;
      return {
        ...a,
        status: 'OCUPADO' as const,
        student_id: selectedStudentObj.student_id,
        student_name: selectedStudentObj.nome_completo,
        turma: selectedStudentObj.turma,
        turno: selectedStudentObj.turno,
        observacao: lockerObs.trim() || undefined,
        assignedAt: now,
        updatedAt: now,
        updatedBy: userDisplayName || 'Sistema',
      };
    });

    const nextData: LockersData = {
      ...lockersData,
      armarios: nextLockers,
      updatedAt: now,
    };

    setIsSaving(true);
    try {
      await onSaveLockersData(nextData, {
        description: isEdit
          ? `Armário ${formatLockerNumber(activeLocker.numero)} (${activeLocker.setor}) atualizado para ${selectedStudentObj.nome_completo} (${selectedStudentObj.turma}).`
          : `Armário ${formatLockerNumber(activeLocker.numero)} (${activeLocker.setor}) vinculado a ${selectedStudentObj.nome_completo} (${selectedStudentObj.turma}).`,
        studentName: selectedStudentObj.nome_completo,
        turma: selectedStudentObj.turma,
        targetTurno: selectedStudentObj.turno,
      });
      closeLockerModal();
    } catch {
      // Toast já exibido
    } finally {
      setIsSaving(false);
    }
  };

  const handleReleaseLocker = async () => {
    if (!activeLocker || !canManage) return;
    const now = new Date().toISOString();
    const prevName = activeLocker.student_name || 'Estudante';
    const prevTurma = activeLocker.turma;
    const prevTurno = activeLocker.turno;

    const nextLockers = lockersData.armarios.map((a) => {
      if (a.id !== activeLocker.id) return a;
      return {
        id: a.id,
        blockId: a.blockId,
        numero: a.numero,
        setor: a.setor,
        status: 'VAZIO' as const,
        updatedAt: now,
        updatedBy: userDisplayName || 'Sistema',
      };
    });

    const nextData: LockersData = {
      ...lockersData,
      armarios: nextLockers,
      updatedAt: now,
    };

    setIsSaving(true);
    try {
      await onSaveLockersData(nextData, {
        description: `Armário ${formatLockerNumber(activeLocker.numero)} (${activeLocker.setor}) liberado (anteriormente com ${prevName}).`,
        studentName: prevName,
        turma: prevTurma,
        targetTurno: prevTurno,
      });
      closeLockerModal();
    } catch {
      // Toast já exibido
    } finally {
      setIsSaving(false);
    }
  };

  const handleSetMaintenance = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeLocker || !canManage) return;
    const now = new Date().toISOString();

    const nextLockers = lockersData.armarios.map((a) => {
      if (a.id !== activeLocker.id) return a;
      return {
        id: a.id,
        blockId: a.blockId,
        numero: a.numero,
        setor: a.setor,
        status: 'MANUTENCAO' as const,
        observacao: lockerObs.trim() || 'Em manutenção / bloqueado',
        updatedAt: now,
        updatedBy: userDisplayName || 'Sistema',
      };
    });

    const nextData: LockersData = {
      ...lockersData,
      armarios: nextLockers,
      updatedAt: now,
    };

    setIsSaving(true);
    try {
      await onSaveLockersData(nextData, {
        description: `Armário ${formatLockerNumber(activeLocker.numero)} (${activeLocker.setor}) marcado em manutenção.`,
      });
      closeLockerModal();
    } catch {
      // Toast já exibido
    } finally {
      setIsSaving(false);
    }
  };

  const handleReactivateLocker = async () => {
    if (!activeLocker || !canManage) return;
    const now = new Date().toISOString();

    const nextLockers = lockersData.armarios.map((a) => {
      if (a.id !== activeLocker.id) return a;
      return {
        id: a.id,
        blockId: a.blockId,
        numero: a.numero,
        setor: a.setor,
        status: 'VAZIO' as const,
        updatedAt: now,
        updatedBy: userDisplayName || 'Sistema',
      };
    });

    const nextData: LockersData = {
      ...lockersData,
      armarios: nextLockers,
      updatedAt: now,
    };

    setIsSaving(true);
    try {
      await onSaveLockersData(nextData, {
        description: `Armário ${formatLockerNumber(activeLocker.numero)} (${activeLocker.setor}) reativado e disponível para uso.`,
      });
      closeLockerModal();
    } catch {
      // Toast já exibido
    } finally {
      setIsSaving(false);
    }
  };

  const visibleSectors = useMemo(
    () =>
      selectedSector === 'TODOS' ? LOCKER_SECTORS : [selectedSector],
    [selectedSector]
  );

  const deleteBlockOccupiedCount = useMemo(() => {
    if (!blockToDelete) return 0;
    return lockersData.armarios.filter(
      (a) => a.blockId === blockToDelete.id && a.status === 'OCUPADO'
    ).length;
  }, [blockToDelete, lockersData.armarios]);

  return (
    <div className="space-y-6">
      {/* Cabeçalho + KPIs + Ação de Cadastro de Bloco */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1C2F57] text-white">
                <Archive className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold tracking-tight text-[#0F172A]">
                  Mapa de Armários Escolares
                </h2>
                <p className="text-xs text-[#64748B]">
                  Visualização por setor físico em blocos fixos de 16 armários (4×4) • Ano letivo {anoLetivo}
                </p>
              </div>
            </div>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={openAddBlockModal}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1C2F57] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#142240] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Adicionar Bloco de Armários
            </button>
          )}
        </div>

        {/* Contadores rápidos */}
        <div
          className={`mt-5 grid gap-3 ${
            stats.manutencao > 0
              ? 'grid-cols-2 lg:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-3'
          }`}
        >
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Total de Armários
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A]">
              {stats.total}
            </p>
            <p className="text-[11px] text-[#64748B]">
              {blocks.length} {blocks.length === 1 ? 'bloco cadastrado' : 'blocos cadastrados'}
            </p>
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50/70 px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-800">
              Ocupados
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-900">
              {stats.ocupados}
            </p>
            <p className="text-[11px] text-rose-700">
              {stats.total > 0
                ? `${Math.round((stats.ocupados / stats.total) * 100)}% de ocupação`
                : '0% de ocupação'}
            </p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
              Vazios
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-900">
              {stats.vazios}
            </p>
            <p className="text-[11px] text-emerald-700">
              Disponíveis para vínculo
            </p>
          </div>
          {stats.manutencao > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                Em Manutenção
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-900">
                {stats.manutencao}
              </p>
              <p className="text-[11px] text-amber-700">
                Bloqueados temporariamente
              </p>
            </div>
          )}
        </div>

        {/* Barra de busca + Legenda visual */}
        <div className="mt-5 flex flex-col gap-3 border-t border-[#E2E8F0] pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nº do armário, nome do estudante ou turma..."
              className="w-full rounded-lg border border-[#CBD5E1] bg-white py-2 pl-9 pr-9 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1C2F57] focus:outline-none focus:ring-2 focus:ring-[#1C2F57]/15"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#94A3B8] hover:bg-slate-100 hover:text-[#475569]"
                aria-label="Limpar busca"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[#334155]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border-2 border-emerald-500 bg-emerald-100" />
              Vazio / Disponível
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border-2 border-rose-500 bg-rose-100" />
              Ocupado
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border-2 border-amber-500 bg-amber-100" />
              Em Manutenção / Bloqueado
            </span>
          </div>
        </div>

        {normalizedQuery && (
          <div className="mt-3 flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span>
              {matchingLockerIds.size === 0
                ? `Nenhum armário encontrado para "${searchQuery}".`
                : `${matchingLockerIds.size} ${
                    matchingLockerIds.size === 1
                      ? 'armário corresponde'
                      : 'armários correspondem'
                  } à busca "${searchQuery}".`}
            </span>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="font-semibold underline hover:text-amber-950"
            >
              Limpar filtro
            </button>
          </div>
        )}
      </section>

      {/* Filtro de Setores */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedSector('TODOS')}
          className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
            selectedSector === 'TODOS'
              ? 'border-[#1C2F57] bg-[#1C2F57] text-white'
              : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#1C2F57]/40 hover:text-[#0F172A]'
          }`}
        >
          Todos os Setores
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
              selectedSector === 'TODOS'
                ? 'bg-white/20 text-white'
                : 'bg-slate-100 text-[#475569]'
            }`}
          >
            {stats.total}
          </span>
        </button>

        {LOCKER_SECTORS.map((sector) => {
          const info = sectorCounts[sector];
          const isActive = selectedSector === sector;
          return (
            <button
              key={sector}
              type="button"
              onClick={() => setSelectedSector(sector)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                isActive
                  ? 'border-[#1C2F57] bg-[#1C2F57] text-white'
                  : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#1C2F57]/40 hover:text-[#0F172A]'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              {sector}
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-[#475569]'
                }`}
              >
                {info.ocupados}/{info.total}
              </span>
            </button>
          );
        })}
      </div>

      {/* Mapa de Setores e Blocos 4x4 */}
      {blocks.length === 0 ? (
        <section className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-[#1C2F57]">
            <Archive className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-base font-bold text-[#0F172A]">
            Nenhum bloco de armários cadastrado
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#64748B]">
            Comece adicionando os blocos físicos da escola por setor. Cada bloco cria automaticamente 16 armários numerados em sequência (grade 4×4).
          </p>
          {canManage && (
            <button
              type="button"
              onClick={openAddBlockModal}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1C2F57] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#142240]"
            >
              <Plus className="h-4 w-4" />
              Adicionar Primeiro Bloco
            </button>
          )}
        </section>
      ) : (
        <div className="space-y-6">
          {visibleSectors.map((sector) => {
            const sectorBlocks = blocks.filter((b) => b.setor === sector);
            if (selectedSector === 'TODOS' && sectorBlocks.length === 0) {
              return null;
            }
            const info = sectorCounts[sector];

            return (
              <section
                key={sector}
                className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F1F5F9] text-[#1C2F57]">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="font-display text-base font-bold text-[#0F172A]">
                        {sector}
                      </h3>
                      <p className="text-[11px] text-[#64748B]">
                        {sectorBlocks.length}{' '}
                        {sectorBlocks.length === 1 ? 'bloco' : 'blocos'} •{' '}
                        {info.ocupados} ocupados de {info.total}
                      </p>
                    </div>
                  </div>
                </div>

                {sectorBlocks.length === 0 ? (
                  <div className="mt-4 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-8 text-center">
                    <p className="text-sm text-[#64748B]">
                      Nenhum bloco cadastrado em <strong>{sector}</strong> ainda.
                    </p>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => {
                          const maxNum = lockersData.armarios.reduce(
                            (max, a) => (a.numero > max ? a.numero : max),
                            0
                          );
                          setBlockSector(sector);
                          setBlockStartInput(String(maxNum + 1));
                          setBlockNameInput(suggestBlockName(lockersData.blocos.length));
                          setBlockFormError(null);
                          setIsAddBlockOpen(true);
                        }}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#1C2F57] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C2F57] transition-colors hover:bg-[#1C2F57] hover:text-white"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar bloco neste setor
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2 2xl:grid-cols-3">
                    {sectorBlocks.map((block) => {
                      const blockLockers = lockersByBlock.get(block.id) || [];
                      const blockOcupados = blockLockers.filter(
                        (a) => a.status === 'OCUPADO'
                      ).length;
                      const rangeEnd = block.numeroInicial + block.quantidade - 1;

                      return (
                        <div
                          key={block.id}
                          className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4"
                        >
                          <div className="mb-3 flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="font-display text-sm font-bold text-[#0F172A]">
                                  {block.nome}
                                </h4>
                                <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#1C2F57] border border-[#CBD5E1] tabular-nums">
                                  {formatLockerNumber(block.numeroInicial)}–{formatLockerNumber(rangeEnd)}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-[#64748B]">
                                {blockOcupados}/{blockLockers.length} ocupados
                              </p>
                            </div>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => setBlockToDelete(block)}
                                className="rounded-lg p-1.5 text-[#94A3B8] transition-colors hover:bg-red-50 hover:text-[#DC2626]"
                                title={`Remover ${block.nome}`}
                                aria-label={`Remover ${block.nome}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Grade fixa 4x4 (16 armários por bloco) */}
                          <div className="grid grid-cols-4 gap-2">
                            {blockLockers.map((locker) => {
                              const isMatch =
                                normalizedQuery && matchingLockerIds.has(locker.id);
                              const isDimmed =
                                normalizedQuery && !matchingLockerIds.has(locker.id);

                              const statusClasses =
                                locker.status === 'OCUPADO'
                                  ? 'bg-rose-100 border-rose-500 text-rose-900 hover:bg-rose-200'
                                  : locker.status === 'MANUTENCAO'
                                    ? 'bg-amber-100 border-amber-500 text-amber-900 hover:bg-amber-200'
                                    : 'bg-emerald-100 border-emerald-500 text-emerald-900 hover:bg-emerald-200';

                              const liveStudent = locker.student_id
                                ? studentsByIdMap.get(locker.student_id)
                                : undefined;
                              const isTransferredOccupant =
                                locker.status === 'OCUPADO' &&
                                liveStudent?.status === 'Transferido';

                              const tooltip =
                                locker.status === 'OCUPADO'
                                  ? `Armário ${formatLockerNumber(locker.numero)} — ${liveStudent?.nome_completo || locker.student_name || 'Ocupado'} (${liveStudent?.turma || locker.turma || ''}${liveStudent?.turno || locker.turno ? ` • ${liveStudent?.turno || locker.turno}` : ''})${isTransferredOccupant ? ' • ESTUDANTE TRANSFERIDO' : ''}`
                                  : locker.status === 'MANUTENCAO'
                                    ? `Armário ${formatLockerNumber(locker.numero)} — Em manutenção${locker.observacao ? `: ${locker.observacao}` : ''}`
                                    : `Armário ${formatLockerNumber(locker.numero)} — Vazio / Disponível`;

                              return (
                                <button
                                  key={locker.id}
                                  type="button"
                                  onClick={() => openLockerModal(locker)}
                                  title={tooltip}
                                  className={`group relative flex h-14 flex-col items-center justify-center rounded-lg border-2 px-1 transition-all focus:outline-none focus:ring-2 focus:ring-[#1C2F57] ${statusClasses} ${
                                    isMatch
                                      ? 'ring-2 ring-[#F08A1D] ring-offset-2 scale-[1.04] z-10 shadow-md'
                                      : ''
                                  } ${isDimmed ? 'opacity-30' : ''}`}
                                >
                                  {isTransferredOccupant && (
                                    <span
                                      className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-500 ring-1 ring-white"
                                      aria-label="Estudante transferido"
                                    />
                                  )}
                                  <span className="font-mono text-sm font-bold leading-none tabular-nums">
                                    {formatLockerNumber(locker.numero)}
                                  </span>
                                  <span className="mt-1 flex max-w-full items-center gap-0.5 truncate text-[9px] font-semibold leading-none opacity-85">
                                    {locker.status === 'OCUPADO' ? (
                                      <span className="truncate">
                                        {(liveStudent?.nome_completo || locker.student_name)
                                          ? (liveStudent?.nome_completo || locker.student_name || '').split(' ')[0]
                                          : 'Ocup.'}
                                      </span>
                                    ) : locker.status === 'MANUTENCAO' ? (
                                      <>
                                        <Wrench className="h-2.5 w-2.5 shrink-0" />
                                        <span>Manut.</span>
                                      </>
                                    ) : (
                                      <span>Livre</span>
                                    )}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Modal: Adicionar Bloco de 16 Armários */}
      {isAddBlockOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-block-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="add-block-title"
                  className="font-display text-base font-bold text-[#0F172A]"
                >
                  Adicionar Bloco de Armários
                </h3>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Cada bloco possui tamanho fixo de <strong>16 armários</strong> (grade física 4×4).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddBlockOpen(false)}
                disabled={isSaving}
                className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-slate-100 hover:text-[#475569]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBlock} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#334155]">
                  Setor / Posicionamento na Escola
                </label>
                <select
                  value={blockSector}
                  onChange={(e) => setBlockSector(e.target.value as LockerSector)}
                  className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none focus:ring-2 focus:ring-[#1C2F57]/15"
                >
                  {LOCKER_SECTORS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155]">
                  Numeração Inicial
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={blockStartInput}
                  onChange={(e) => {
                    setBlockStartInput(e.target.value);
                    setBlockFormError(null);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none focus:ring-2 focus:ring-[#1C2F57]/15"
                />
                {blockRangeValidation.valid && blockRangeValidation.endNum && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Serão criados os armários{' '}
                    <span className="font-mono font-bold">
                      {formatLockerNumber(parsedStartNum)}
                    </span>{' '}
                    a{' '}
                    <span className="font-mono font-bold">
                      {formatLockerNumber(blockRangeValidation.endNum)}
                    </span>{' '}
                    (16 unidades).
                  </p>
                )}
                {!blockRangeValidation.valid && blockRangeValidation.error && (
                  <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-[#DC2626]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{blockRangeValidation.error}</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155]">
                  Identificação do Bloco{' '}
                  <span className="font-normal text-[#94A3B8]">(opcional)</span>
                </label>
                <input
                  type="text"
                  value={blockNameInput}
                  onChange={(e) => setBlockNameInput(e.target.value)}
                  placeholder="Ex.: Bloco A, Bloco B..."
                  className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1C2F57] focus:outline-none focus:ring-2 focus:ring-[#1C2F57]/15"
                />
              </div>

              {blockFormError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#DC2626]">
                  {blockFormError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddBlockOpen(false)}
                  disabled={isSaving}
                  className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#475569] hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving || !blockRangeValidation.valid}
                  className="rounded-lg bg-[#1C2F57] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#142240] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSaving ? 'Salvando...' : 'Criar Bloco (16)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Detalhes e Ações do Armário */}
      {activeLocker && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="locker-modal-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-xl border-2 font-mono text-lg font-bold tabular-nums ${
                    activeLocker.status === 'OCUPADO'
                      ? 'border-rose-500 bg-rose-100 text-rose-900'
                      : activeLocker.status === 'MANUTENCAO'
                        ? 'border-amber-500 bg-amber-100 text-amber-900'
                        : 'border-emerald-500 bg-emerald-100 text-emerald-900'
                  }`}
                >
                  {formatLockerNumber(activeLocker.numero)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3
                      id="locker-modal-title"
                      className="font-display text-base font-bold text-[#0F172A]"
                    >
                      Armário {formatLockerNumber(activeLocker.numero)}
                    </h3>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        activeLocker.status === 'OCUPADO'
                          ? 'bg-rose-100 text-rose-800'
                          : activeLocker.status === 'MANUTENCAO'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {activeLocker.status === 'OCUPADO'
                        ? 'Ocupado'
                        : activeLocker.status === 'MANUTENCAO'
                          ? 'Manutenção'
                          : 'Disponível'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    {activeLockerBlock?.nome || 'Bloco'} • {activeLocker.setor}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeLockerModal}
                disabled={isSaving}
                className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-slate-100 hover:text-[#475569]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* MODO VISUALIZAÇÃO — ARMÁRIO OCUPADO */}
            {activeLocker.status === 'OCUPADO' && lockerModalMode === 'VIEW' && (
              <div className="mt-5 space-y-4">
                {activeLockerStudent?.status === 'Transferido' && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <span>
                      Este estudante consta como <strong>Transferido</strong> no cadastro. Recomenda-se liberar este armário assim que a chave for devolvida.
                    </span>
                  </div>
                )}

                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <UserRound className="mt-0.5 h-4 w-4 text-[#1C2F57] shrink-0" />
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Estudante
                      </p>
                      <p className="text-sm font-bold text-[#0F172A]">
                        {activeLockerStudent?.nome_completo ||
                          activeLocker.student_name ||
                          'Não informado'}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 border-t border-[#E2E8F0] pt-2.5">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Turma
                      </p>
                      <p className="text-sm font-semibold text-[#0F172A]">
                        {activeLockerStudent?.turma || activeLocker.turma || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Turno
                      </p>
                      <p className="text-sm font-semibold text-[#0F172A]">
                        {activeLockerStudent?.turno || activeLocker.turno || turno}
                      </p>
                    </div>
                  </div>
                  {activeLocker.observacao && (
                    <div className="border-t border-[#E2E8F0] pt-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Observação
                      </p>
                      <p className="text-xs text-[#334155]">
                        {activeLocker.observacao}
                      </p>
                    </div>
                  )}
                </div>

                {canViewDossier && activeLocker.student_id && onOpenDossierById && (
                  <button
                    type="button"
                    onClick={() => {
                      const sid = activeLocker.student_id!;
                      closeLockerModal();
                      onOpenDossierById(sid);
                    }}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#1C2F57] bg-white px-4 py-2 text-sm font-semibold text-[#1C2F57] transition-colors hover:bg-[#1C2F57] hover:text-white"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Abrir Ficha Individual do Estudante
                  </button>
                )}

                {canManage ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setLockerModalMode('EDIT');
                        setLockerFormError(null);
                      }}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-slate-50"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      Editar / Trocar Estudante
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReleaseOpen(true)}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-3 py-2 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      Liberar Armário
                    </button>
                  </div>
                ) : (
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-[#64748B]">
                    Modo visualização: solicite permissão à Administração para vincular, trocar ou liberar armários.
                  </p>
                )}
              </div>
            )}

            {/* MODO VISUALIZAÇÃO — ARMÁRIO EM MANUTENÇÃO */}
            {activeLocker.status === 'MANUTENCAO' && (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <div className="flex items-start gap-2.5">
                    <Wrench className="mt-0.5 h-4 w-4 text-amber-700 shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-amber-900">
                        Armário bloqueado para manutenção
                      </p>
                      <p className="mt-1 text-xs text-amber-800">
                        {activeLocker.observacao || 'Sem detalhes registrados.'}
                      </p>
                    </div>
                  </div>
                </div>
                {canManage ? (
                  <div className="flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={closeLockerModal}
                      disabled={isSaving}
                      className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#475569] hover:bg-slate-50"
                    >
                      Fechar
                    </button>
                    <button
                      type="button"
                      onClick={handleReactivateLocker}
                      disabled={isSaving}
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {isSaving ? 'Salvando...' : 'Reativar Armário (Marcar Vazio)'}
                    </button>
                  </div>
                ) : (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={closeLockerModal}
                      className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#475569]"
                    >
                      Fechar
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* MODO VISUALIZAÇÃO — ARMÁRIO VAZIO SEM PERMISSÃO */}
            {activeLocker.status === 'VAZIO' && !canManage && (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
                  Este armário está <strong>livre e disponível</strong>. Você possui acesso de visualização; para vincular um estudante, solicite permissão de gerenciamento à Administração.
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={closeLockerModal}
                    className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#475569]"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            )}

            {/* MODO VINCULAR / EDITAR ESTUDANTE OU MARCAR MANUTENÇÃO */}
            {canManage &&
              (lockerModalMode === 'ASSIGN' ||
                lockerModalMode === 'EDIT' ||
                lockerModalMode === 'MAINTENANCE') && (
                <div className="mt-5 space-y-4">
                  {/* Alternância rápida Vincular vs Manutenção */}
                  <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setLockerModalMode(
                          activeLocker.status === 'OCUPADO' ? 'EDIT' : 'ASSIGN'
                        );
                        setLockerFormError(null);
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        lockerModalMode !== 'MAINTENANCE'
                          ? 'bg-white text-[#1C2F57] shadow-sm'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      {activeLocker.status === 'OCUPADO'
                        ? 'Trocar Estudante'
                        : 'Vincular Estudante'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLockerModalMode('MAINTENANCE');
                        setLockerFormError(null);
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        lockerModalMode === 'MAINTENANCE'
                          ? 'bg-amber-100 text-amber-900 shadow-sm'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      <Wrench className="h-3.5 w-3.5" />
                      Marcar Manutenção
                    </button>
                  </div>

                  {lockerModalMode === 'MAINTENANCE' ? (
                    <form onSubmit={handleSetMaintenance} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#334155]">
                          Motivo / Observação da Manutenção
                        </label>
                        <textarea
                          rows={3}
                          value={lockerObs}
                          onChange={(e) => setLockerObs(e.target.value)}
                          placeholder="Ex.: Fechadura danificada, porta empenada, aguardando chave..."
                          className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            activeLocker.status === 'OCUPADO'
                              ? setLockerModalMode('VIEW')
                              : closeLockerModal()
                          }
                          disabled={isSaving}
                          className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#475569] hover:bg-slate-50"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={isSaving}
                          className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                        >
                          <Lock className="h-4 w-4" />
                          {isSaving ? 'Salvando...' : 'Bloquear para Manutenção'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleAssignStudent} className="space-y-3.5">
                      {isLoadingStudents && (
                        <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
                          Carregando lista completa de estudantes (Matutino e Integral)...
                        </p>
                      )}

                      <div>
                        <label className="block text-xs font-semibold text-[#334155]">
                          Filtrar Turno
                        </label>
                        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                          {(['TODOS', 'Matutino', 'Integral'] as const).map(
                            (opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => {
                                  setFilterTurno(opt);
                                  setSelectedTurma('');
                                  setSelectedStudentId('');
                                }}
                                className={`rounded-lg border py-1.5 text-xs font-semibold transition-colors ${
                                  filterTurno === opt
                                    ? 'border-[#1C2F57] bg-[#1C2F57] text-white'
                                    : 'border-[#CBD5E1] bg-white text-[#475569] hover:bg-slate-50'
                                }`}
                              >
                                {opt === 'TODOS' ? 'Todos' : opt}
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#334155]">
                          Turma
                        </label>
                        <select
                          value={selectedTurma}
                          onChange={(e) => {
                            setSelectedTurma(e.target.value);
                            setSelectedStudentId('');
                            setLockerFormError(null);
                          }}
                          required
                          className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none focus:ring-2 focus:ring-[#1C2F57]/15"
                        >
                          <option value="">Selecione a turma...</option>
                          {turmaOptions.map((t) => (
                            <option key={t.key} value={t.key}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#334155]">
                          Nome do Estudante
                        </label>
                        <select
                          value={selectedStudentId}
                          onChange={(e) => {
                            setSelectedStudentId(e.target.value);
                            setLockerFormError(null);
                          }}
                          required
                          disabled={!selectedTurma}
                          className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1C2F57] focus:outline-none focus:ring-2 focus:ring-[#1C2F57]/15 disabled:bg-slate-100 disabled:text-[#94A3B8]"
                        >
                          <option value="">
                            {selectedTurma
                              ? 'Selecione o estudante...'
                              : 'Escolha uma turma primeiro'}
                          </option>
                          {studentsInSelectedTurma.map((s) => {
                            const existing = studentLockerMap.get(s.student_id);
                            const isOtherLocker =
                              existing && existing.id !== activeLocker.id;
                            const isTransferred = s.status === 'Transferido';
                            return (
                              <option
                                key={s.student_id}
                                value={s.student_id}
                                disabled={isTransferred}
                              >
                                {s.nome_completo}
                                {isTransferred ? ' (Transferido)' : ''}
                                {!isTransferred && isOtherLocker
                                  ? ` — Já possui Armário ${formatLockerNumber(existing.numero)}`
                                  : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      {selectedStudentExistingLocker && (
                        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                          <span>
                            Atenção: este estudante já está vinculado ao{' '}
                            <strong>
                              Armário {formatLockerNumber(selectedStudentExistingLocker.numero)}
                            </strong>{' '}
                            ({selectedStudentExistingLocker.setor}).
                          </span>
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-semibold text-[#334155]">
                          Observação / Chave{' '}
                          <span className="font-normal text-[#94A3B8]">
                            (opcional)
                          </span>
                        </label>
                        <input
                          type="text"
                          value={lockerObs}
                          onChange={(e) => setLockerObs(e.target.value)}
                          placeholder="Ex.: Chave reserva entregue, cadeado próprio..."
                          className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1C2F57] focus:outline-none focus:ring-2 focus:ring-[#1C2F57]/15"
                        />
                      </div>

                      {lockerFormError && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#DC2626]">
                          {lockerFormError}
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            activeLocker.status === 'OCUPADO'
                              ? setLockerModalMode('VIEW')
                              : closeLockerModal()
                          }
                          disabled={isSaving}
                          className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#475569] hover:bg-slate-50"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={isSaving || !selectedStudentId}
                          className="inline-flex items-center gap-2 rounded-lg bg-[#1C2F57] px-4 py-2 text-sm font-semibold text-white hover:bg-[#142240] disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {isSaving
                            ? 'Salvando...'
                            : activeLocker.status === 'OCUPADO'
                              ? 'Salvar Alteração'
                              : 'Vincular Armário'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
          </div>
        </div>
      )}

      {/* Confirmação: Liberar Armário */}
      <ConfirmDialog
        open={confirmReleaseOpen && Boolean(activeLocker)}
        title={`Liberar Armário ${activeLocker ? formatLockerNumber(activeLocker.numero) : ''}`}
        description={`Deseja desvincular ${activeLocker?.student_name || 'o estudante atual'} deste armário e marcá-lo novamente como disponível (Vazio)?`}
        confirmLabel="Liberar Armário"
        variant="danger"
        isProcessing={isSaving}
        onConfirm={handleReleaseLocker}
        onCancel={() => setConfirmReleaseOpen(false)}
      />

      {/* Confirmação: Remover Bloco */}
      <ConfirmDialog
        open={Boolean(blockToDelete)}
        title={`Remover ${blockToDelete?.nome || 'Bloco'}`}
        description={
          deleteBlockOccupiedCount > 0
            ? `Este bloco possui ${deleteBlockOccupiedCount} armário(s) ocupado(s). Ao remover o bloco, os 16 registros deste bloco serão excluídos do mapa.`
            : 'Deseja remover permanentemente este bloco de 16 armários do mapa?'
        }
        details={
          blockToDelete
            ? [
                `Setor: ${blockToDelete.setor}`,
                `Numeração: ${formatLockerNumber(blockToDelete.numeroInicial)} a ${formatLockerNumber(
                  blockToDelete.numeroInicial + 15
                )}`,
              ]
            : undefined
        }
        confirmLabel="Remover Bloco"
        variant="danger"
        isProcessing={isSaving}
        onConfirm={handleDeleteBlock}
        onCancel={() => setBlockToDelete(null)}
      />
    </div>
  );
};
