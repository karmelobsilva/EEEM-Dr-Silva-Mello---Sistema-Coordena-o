import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AcompanhamentoSetorial,
  ActiveModule,
  AlertResetLog,
  AtrasoRecord,
  AuthSession,
  CalendarEvent,
  ConvocacaoRecord,
  DEFAULT_USER_PERMISSIONS,
  DriveWorkspaceContext,
  FULL_ADMIN_PERMISSIONS,
  HistoricoAnoAnterior,
  LockersData,
  Occurrence,
  PatrulhaEscolarRecord,
  SpaceReservation,
  Student,
  StudentTransferRecord,
  SystemAuditActionType,
  SystemAuditEntry,
  SystemConfig,
  Turno,
  UserPermissions,
  UserRole,
} from './types/school';
import {
  googleSignIn,
  initAuth,
  logout,
} from './lib/auth';
import {
  bootstrapDriveWorkspace,
  DEFAULT_SPACES,
  DRIVE_ROOT_ACCESS_DENIED_MESSAGE,
  DriveRootAccessError,
  DriveRootNotConfiguredError,
  ensureCarometroFolder,
  ensureTurmaFolder,
  getUserDisplayName,
  loadConvocacoes,
  loadLockersData,
  loadSpaceReservations,
  loadSystemAuditLogs,
  loadYearShiftData,
  moveFileToFolder,
  saveAtrasosJson,
  saveAuditLogsJson,
  saveConvocacoes,
  saveLockersData,
  saveOccurrencesJson,
  saveSpaceReservations,
  saveStudentsJson,
  saveSystemAuditLogs,
  saveSystemConfig,
  trashFolder,
  uploadImageToDrive,
} from './lib/google-drive';
import {
  appendTermoCienciaGoogleDoc,
  syncStudentGoogleDoc,
} from './lib/google-docs';
import { computeNextCoveredCycleCount, getCyclicAlertMetrics } from './lib/alerts';
import { formatDateBr, generateUuid, normalizeTurma } from './lib/normalizers';
import { LoginScreen } from './components/LoginScreen';
import { AppShell } from './components/AppShell';
import { HubHome } from './components/HubHome';
import { OccurrencesModule } from './components/OccurrencesModule';
import { ConvocacoesModule } from './components/ConvocacoesModule';
import { AtrasosModule } from './components/AtrasosModule';
import { AlertsCenterModule } from './components/AlertsCenterModule';
import { CarometroModule } from './components/CarometroModule';
import { StatisticsModule } from './components/StatisticsModule';
import { RegimentoModule } from './components/RegimentoModule';
import { CalendarModule } from './components/CalendarModule';
import { SpacesBookingModule } from './components/SpacesBookingModule';
import { LockersModule } from './components/LockersModule';
import { StudentsManagerModule } from './components/StudentsManagerModule';
import { AdminPanelModule } from './components/AdminPanelModule';
import { StudentDossierModal } from './components/StudentDossierModal';

interface ShiftDataBundle {
  students: Student[];
  occurrences: Occurrence[];
  auditLogs: AlertResetLog[];
  atrasos: AtrasoRecord[];
}

const ACTION_LABELS_MAP: Record<SystemAuditActionType, string> = {
  IMPORTACAO_ESTUDANTES: 'Importação de Estudantes',
  REGISTRO_OCORRENCIA: 'Registro de Ocorrência',
  EDICAO_SUSPENSAO: 'Edição / Suspensão',
  REGISTRO_ATRASO: 'Registro de Atraso',
  CONVOCACAO_ATENDIMENTO: 'Convocação / Atendimento',
  ACOMPANHAMENTO_SETORIAL: 'Acompanhamento Setorial',
  PERMISSOES_ANO_LETIVO: 'Permissões / Ano Letivo',
  ALERTA_ENCAMINHAMENTO: 'Alertas e Encaminhamentos',
  TRANSFERENCIA_ESTUDANTE: 'Transferência de Estudante',
  GESTAO_ARMARIOS: 'Gestão de Armários',
};

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [driveCtx, setDriveCtx] = useState<DriveWorkspaceContext | null>(null);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [reservations, setReservations] = useState<SpaceReservation[]>([]);
  const [convocacoes, setConvocacoes] = useState<ConvocacaoRecord[]>([]);
  const [lockersData, setLockersData] = useState<LockersData>({
    blocos: [],
    armarios: [],
    updatedAt: '',
  });
  const [systemAuditLogs, setSystemAuditLogs] = useState<SystemAuditEntry[]>([]);
  const systemAuditLogsRef = useRef<SystemAuditEntry[]>([]);
  const [anoLetivo, setAnoLetivo] = useState<string>('2026');
  const [turno, setTurno] = useState<Turno>('Matutino');
  const [hasSelectedShift, setHasSelectedShift] = useState<boolean>(false);
  const [selectingShift, setSelectingShift] = useState<Turno | null>(null);
  const [activeModule, setActiveModule] = useState<ActiveModule>('hub');

  const [shiftBundles, setShiftBundles] = useState<Record<string, ShiftDataBundle>>({});
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isLoadingAmbos, setIsLoadingAmbos] = useState<boolean>(false);
  const lockersAutoLoadYearRef = useRef<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const [dossierStudent, setDossierStudent] = useState<Student | null>(null);
  const [preselectedConvocacaoStudentId, setPreselectedConvocacaoStudentId] =
    useState<string | null>(null);
  const [isSyncingDoc, setIsSyncingDoc] = useState<boolean>(false);
  const [workspaceError, setWorkspaceError] = useState<{
    isAccessDenied: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    systemAuditLogsRef.current = systemAuditLogs;
  }, [systemAuditLogs]);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  }, []);

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof DriveRootAccessError) {
        showToast('error', DRIVE_ROOT_ACCESS_DENIED_MESSAGE);
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro inesperado.';
      if (msg === 'AUTH_EXPIRED') {
        setNeedsAuth(true);
        setSession(null);
        setHasSelectedShift(false);
        setSelectingShift(null);
        setAuthError(
          'Sua sessão do Google Workspace expirou. Entre novamente para continuar.'
        );
        return;
      }
      showToast('error', msg);
    },
    [showToast]
  );

  const loadShiftIntoState = useCallback(
    async (
      accessToken: string,
      ctx: DriveWorkspaceContext,
      year: string,
      targetTurno: Turno
    ) => {
      const data = await loadYearShiftData(accessToken, ctx, year, targetTurno);
      const key = `${year}_${targetTurno}`;
      setShiftBundles((prev) => ({
        ...prev,
        [key]: {
          students: data.students,
          occurrences: data.occurrences,
          auditLogs: data.auditLogs,
          atrasos: data.atrasos,
        },
      }));
    },
    []
  );

  const initializeWorkspace = useCallback(
    async (authSession: AuthSession) => {
      setIsSyncing(true);
      setAuthError(null);
      setWorkspaceError(null);
      try {
        const { context, config: loadedConfig } = await bootstrapDriveWorkspace(
          authSession.accessToken,
          authSession.email,
          authSession.displayName
        );
        setDriveCtx(context);
        setConfig(loadedConfig);

        const preferredYear = loadedConfig.years.includes('2026')
          ? '2026'
          : loadedConfig.years[loadedConfig.years.length - 1] || '2026';
        setAnoLetivo(preferredYear);

        const [
          loadedReservations,
          loadedConvocacoes,
          loadedSystemAudit,
          loadedLockers,
        ] = await Promise.all([
          loadSpaceReservations(authSession.accessToken, context),
          loadConvocacoes(authSession.accessToken, context),
          loadSystemAuditLogs(authSession.accessToken, context),
          loadLockersData(authSession.accessToken, context),
        ]);
        setReservations(loadedReservations);
        setConvocacoes(loadedConvocacoes);
        setSystemAuditLogs(loadedSystemAudit);
        systemAuditLogsRef.current = loadedSystemAudit;
        setLockersData(loadedLockers);
      } catch (err) {
        if (err instanceof DriveRootAccessError) {
          setWorkspaceError({
            isAccessDenied: true,
            message: DRIVE_ROOT_ACCESS_DENIED_MESSAGE,
          });
          return;
        }
        if (err instanceof DriveRootNotConfiguredError) {
          setWorkspaceError({
            isAccessDenied: false,
            message: err.message,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Erro inesperado.';
        if (msg === 'AUTH_EXPIRED') {
          handleApiError(err);
          return;
        }
        setWorkspaceError({
          isAccessDenied: false,
          message: msg,
        });
      } finally {
        setIsSyncing(false);
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    const unsub = initAuth(
      (user, token) => {
        const nextSession: AuthSession = {
          email: (user.email || '').toLowerCase(),
          displayName: user.displayName || user.email || 'Equipe Escolar',
          photoURL: user.photoURL || undefined,
          accessToken: token,
        };
        setSession(nextSession);
        setNeedsAuth(false);
      },
      () => {
        setNeedsAuth(true);
        setSession(null);
        setHasSelectedShift(false);
        setSelectingShift(null);
      }
    );
    return () => unsub();
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    setHasSelectedShift(false);
    try {
      const { user, accessToken } = await googleSignIn();
      const nextSession: AuthSession = {
        email: (user.email || '').toLowerCase(),
        displayName: user.displayName || user.email || 'Equipe Escolar',
        photoURL: user.photoURL || undefined,
        accessToken,
      };
      setSession(nextSession);
      setNeedsAuth(false);
      await initializeWorkspace(nextSession);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Falha ao autenticar no Google.';
      setAuthError(msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSelectShiftAfterLogin = async (chosenTurno: Turno) => {
    if (!session || !driveCtx) return;
    setSelectingShift(chosenTurno);
    setAuthError(null);
    try {
      await loadShiftIntoState(session.accessToken, driveCtx, anoLetivo, chosenTurno);
      setTurno(chosenTurno);
      setHasSelectedShift(true);
    } catch (err) {
      handleApiError(err);
    } finally {
      setSelectingShift(null);
    }
  };

  const handleLogout = async () => {
    await logout();
    setSession(null);
    setDriveCtx(null);
    setConfig(null);
    setWorkspaceError(null);
    setReservations([]);
    setConvocacoes([]);
    setLockersData({ blocos: [], armarios: [], updatedAt: '' });
    setSystemAuditLogs([]);
    systemAuditLogsRef.current = [];
    setShiftBundles({});
    setDossierStudent(null);
    setHasSelectedShift(false);
    setSelectingShift(null);
    setNeedsAuth(true);
    setActiveModule('hub');
  };

  // RBAC: resolve papel, permissões e Nome de Exibição do usuário logado
  const { userRole, permissions, isAuthorized } = useMemo(() => {
    if (!session || !config) {
      return {
        userRole: 'USER' as UserRole,
        permissions: DEFAULT_USER_PERMISSIONS,
        isAuthorized: false,
      };
    }
    const email = session.email.toLowerCase();
    if (config.admins.some((a) => a.toLowerCase() === email)) {
      return {
        userRole: 'ADMIN' as UserRole,
        permissions: FULL_ADMIN_PERMISSIONS,
        isAuthorized: true,
      };
    }
    const matchedUser = config.users.find(
      (u) => u.email.toLowerCase() === email
    );
    if (matchedUser) {
      return {
        userRole: 'USER' as UserRole,
        permissions: matchedUser.permissions,
        isAuthorized: true,
      };
    }
    return {
      userRole: 'USER' as UserRole,
      permissions: DEFAULT_USER_PERMISSIONS,
      isAuthorized: false,
    };
  }, [session, config]);

  const userDisplayName = useMemo(() => {
    if (!session) return '';
    return getUserDisplayName(config, session.email, session.displayName);
  }, [config, session]);

  const appendSystemAudit = useCallback(
    async (params: {
      actionType: SystemAuditActionType;
      description: string;
      studentName?: string;
      turma?: string;
      targetTurno?: Turno;
      targetYear?: string;
      legacyResetId?: string;
    }) => {
      if (!session || !driveCtx) return;
      const entry: SystemAuditEntry = {
        id: generateUuid(),
        actionType: params.actionType,
        actionLabel: ACTION_LABELS_MAP[params.actionType],
        description: params.description,
        actorName: userDisplayName || session.displayName,
        actorEmail: session.email,
        turno: params.targetTurno ?? turno,
        anoLetivo: params.targetYear ?? anoLetivo,
        studentName: params.studentName,
        turma: params.turma,
        legacyResetId: params.legacyResetId,
        timestamp: new Date().toISOString(),
      };
      const nextLogs = [entry, ...systemAuditLogsRef.current];
      systemAuditLogsRef.current = nextLogs;
      setSystemAuditLogs(nextLogs);
      try {
        await saveSystemAuditLogs(session.accessToken, driveCtx, nextLogs);
      } catch {
        // Não bloqueia fluxo principal caso a gravação secundária do log falhe momentaneamente
      }
    },
    [session, driveCtx, userDisplayName, turno, anoLetivo]
  );

  // Troca de Ano Letivo (exclusiva da Administração) ou Turno
  const handleChangeAno = async (nextYear: string) => {
    if (nextYear === anoLetivo) return;
    setAnoLetivo(nextYear);
    if (!session || !driveCtx) return;
    setIsSyncing(true);
    try {
      await loadShiftIntoState(session.accessToken, driveCtx, nextYear, turno);
      await appendSystemAudit({
        actionType: 'PERMISSOES_ANO_LETIVO',
        description: `Ano letivo alterado para ${nextYear}.`,
        targetYear: nextYear,
      });
      showToast('success', `Ano letivo ${nextYear} ativado.`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleChangeTurno = async (nextTurno: Turno) => {
    setTurno(nextTurno);
    if (!session || !driveCtx) return;
    const key = `${anoLetivo}_${nextTurno}`;
    if (!shiftBundles[key]) {
      setIsSyncing(true);
      try {
        await loadShiftIntoState(session.accessToken, driveCtx, anoLetivo, nextTurno);
      } catch (err) {
        handleApiError(err);
      } finally {
        setIsSyncing(false);
      }
    }
  };

  const handleRefreshDrive = async () => {
    if (!session || !driveCtx) return;
    setIsSyncing(true);
    try {
      const { config: freshConfig } = await bootstrapDriveWorkspace(
        session.accessToken,
        session.email,
        session.displayName
      );
      setConfig(freshConfig);
      const [
        ,
        loadedReservations,
        loadedConvocacoes,
        loadedSystemAudit,
        loadedLockers,
      ] = await Promise.all([
        loadShiftIntoState(session.accessToken, driveCtx, anoLetivo, turno),
        loadSpaceReservations(session.accessToken, driveCtx),
        loadConvocacoes(session.accessToken, driveCtx),
        loadSystemAuditLogs(session.accessToken, driveCtx),
        loadLockersData(session.accessToken, driveCtx),
      ]);
      setReservations(loadedReservations);
      setConvocacoes(loadedConvocacoes);
      setSystemAuditLogs(loadedSystemAudit);
      systemAuditLogsRef.current = loadedSystemAudit;
      setLockersData(loadedLockers);
      showToast('success', 'Dados sincronizados com o Google Drive.');
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleLoadBothShifts = async () => {
    if (!session || !driveCtx) return;
    setIsLoadingAmbos(true);
    try {
      await Promise.all([
        loadShiftIntoState(session.accessToken, driveCtx, anoLetivo, 'Matutino'),
        loadShiftIntoState(session.accessToken, driveCtx, anoLetivo, 'Integral'),
      ]);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsLoadingAmbos(false);
    }
  };

  const currentKey = `${anoLetivo}_${turno}`;
  const currentBundle: ShiftDataBundle = shiftBundles[currentKey] || {
    students: [],
    occurrences: [],
    auditLogs: [],
    atrasos: [],
  };
  const matutinoBundle: ShiftDataBundle = shiftBundles[`${anoLetivo}_Matutino`] || {
    students: [],
    occurrences: [],
    auditLogs: [],
    atrasos: [],
  };
  const integralBundle: ShiftDataBundle = shiftBundles[`${anoLetivo}_Integral`] || {
    students: [],
    occurrences: [],
    auditLogs: [],
    atrasos: [],
  };

  const allStudents = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of matutinoBundle.students) map.set(s.student_id, s);
    for (const s of integralBundle.students) map.set(s.student_id, s);
    for (const s of currentBundle.students) map.set(s.student_id, s);
    return Array.from(map.values());
  }, [matutinoBundle.students, integralBundle.students, currentBundle.students]);

  const lockersSummary = useMemo(() => {
    let ocupados = 0;
    let vazios = 0;
    for (const a of lockersData.armarios) {
      if (a.status === 'OCUPADO') ocupados++;
      else if (a.status === 'VAZIO') vazios++;
    }
    return {
      total: lockersData.armarios.length,
      ocupados,
      vazios,
    };
  }, [lockersData.armarios]);

  const overdueConvocacoesCount = useMemo(() => {
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getDate()).padStart(2, '0')}`;
    const nowHm = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    return convocacoes.filter((c) => {
      if (c.student_turno && c.student_turno !== turno) return false;
      if (c.ano_letivo && c.ano_letivo !== anoLetivo) return false;
      if (
        c.status === 'CONCLUIDA' ||
        c.status === 'ENCAMINHADA_CONSELHO_TUTELAR' ||
        c.status === 'SEM_RETORNO' ||
        !c.dataAtendimento
      ) {
        return false;
      }
      if (c.dataAtendimento < todayIso) return true;
      if (c.dataAtendimento === todayIso && c.horarioAtendimento) {
        return c.horarioAtendimento < nowHm;
      }
      return false;
    }).length;
  }, [convocacoes, turno, anoLetivo]);

  const alertThreshold = config?.alertThreshold ?? 6;
  const atrasoThreshold = Math.max(1, Math.floor(config?.atrasoThreshold ?? 3));

  // Contagem efetiva cíclica de ocorrências (ex.: limiar 2 -> 2ª leve; graves/infracionais imediatas; relatos excluídos)
  const getEffectiveAlertCount = useCallback(
    (studentId: string): number => {
      return getCyclicAlertMetrics(
        studentId,
        currentBundle.occurrences,
        currentBundle.auditLogs,
        alertThreshold
      ).effectiveCount;
    },
    [currentBundle.occurrences, currentBundle.auditLogs, alertThreshold]
  );

  const activeAlertCount = useMemo(() => {
    return currentBundle.students.filter(
      (s) =>
        s.status !== 'Transferido' &&
        getCyclicAlertMetrics(
          s.student_id,
          currentBundle.occurrences,
          currentBundle.auditLogs,
          alertThreshold
        ).hasActiveAlert
    ).length;
  }, [currentBundle.students, currentBundle.occurrences, currentBundle.auditLogs, alertThreshold]);

  // ============================================================================
  // MUTATIONS (GOOGLE DRIVE + GOOGLE DOCS)
  // ============================================================================
  const syncDocForStudent = useCallback(
    async (
      student: Student,
      allOccurrencesForShift: Occurrence[],
      targetTurno: Turno,
      alertLogsForShift: AlertResetLog[] = []
    ): Promise<Student> => {
      if (!session || !driveCtx) return student;
      const shiftKey = `${anoLetivo}_${targetTurno}`;
      let shiftIds = driveCtx.shiftIds[shiftKey];
      if (!shiftIds) {
        const loaded = await loadYearShiftData(
          session.accessToken,
          driveCtx,
          anoLetivo,
          targetTurno
        );
        shiftIds = loaded.shiftIds;
      }

      const turmaFolderId = await ensureTurmaFolder(
        session.accessToken,
        shiftIds,
        student.turma
      );
      const { docId, docUrl } = await syncStudentGoogleDoc({
        accessToken: session.accessToken,
        student,
        occurrences: allOccurrencesForShift,
        alertLogs: alertLogsForShift,
        turmaFolderId,
        anoLetivo,
      });

      return {
        ...student,
        google_doc_id: docId,
        google_doc_url: docUrl,
        updated_at: new Date().toISOString(),
      };
    },
    [session, driveCtx, anoLetivo]
  );

  // Abertura da ficha com criação automática (lazy creation) caso o aluno ainda não tenha Google Doc
  const handleOpenDossier = useCallback(
    async (student: Student) => {
      if (userRole !== 'ADMIN' && !permissions.visualizarFichaIndividual) {
        showToast('error', 'Seu perfil não possui permissão para visualizar a Ficha Individual.');
        return;
      }
      setDossierStudent(student);
      if (student.google_doc_id || !session || !driveCtx) return;

      const shiftKey = `${anoLetivo}_${student.turno}`;
      const shiftIds = driveCtx.shiftIds[shiftKey];
      if (!shiftIds) return;

      setIsSyncingDoc(true);
      try {
        const updated = await syncDocForStudent(
          student,
          currentBundle.occurrences,
          student.turno,
          currentBundle.auditLogs
        );
        const nextStudents = currentBundle.students.map((s) =>
          s.student_id === updated.student_id ? updated : s
        );
        await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
        setShiftBundles((prev) => ({
          ...prev,
          [shiftKey]: { ...currentBundle, students: nextStudents },
        }));
        setDossierStudent((prev) =>
          prev?.student_id === updated.student_id ? updated : prev
        );
      } catch (err) {
        handleApiError(err);
      } finally {
        setIsSyncingDoc(false);
      }
    },
    [
      userRole,
      permissions.visualizarFichaIndividual,
      showToast,
      session,
      driveCtx,
      anoLetivo,
      currentBundle,
      syncDocForStudent,
      handleApiError,
    ]
  );

  const handleSaveOccurrence = async (occ: Occurrence, isEdit: boolean) => {
    if (!session || !driveCtx) return;
    const targetTurno = occ.turno || turno;
    const shiftKey = `${anoLetivo}_${targetTurno}`;
    const shiftIds = driveCtx.shiftIds[shiftKey];
    if (!shiftIds) return;
    const bundle = shiftBundles[shiftKey] || currentBundle;

    try {
      const targetStudent = bundle.students.find(
        (s) => s.student_id === occ.student_id
      );

      if (!isEdit && targetStudent?.status === 'Transferido') {
        const msg = `Estudante ${targetStudent.nome_completo} está marcado(a) como Transferido(a) de escola. Novos registros disciplinares estão bloqueados.`;
        showToast('error', msg);
        throw new Error(msg);
      }

      const nextOccurrences = isEdit
        ? bundle.occurrences.map((item) =>
            item.occurrence_id === occ.occurrence_id ? occ : item
          )
        : [...bundle.occurrences, occ];

      await saveOccurrencesJson(session.accessToken, shiftIds, nextOccurrences);

      let nextStudents = bundle.students;

      if (targetStudent) {
        const updatedStudent = await syncDocForStudent(
          targetStudent,
          nextOccurrences,
          targetTurno,
          bundle.auditLogs
        );
        nextStudents = bundle.students.map((s) =>
          s.student_id === updatedStudent.student_id ? updatedStudent : s
        );
        await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
        if (dossierStudent?.student_id === updatedStudent.student_id) {
          setDossierStudent(updatedStudent);
        }
      }

      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: {
          ...bundle,
          students: nextStudents,
          occurrences: nextOccurrences,
        },
      }));

      await appendSystemAudit({
        actionType:
          isEdit || (typeof occ.suspensao_dias === 'number' && occ.suspensao_dias > 0)
            ? 'EDICAO_SUSPENSAO'
            : 'REGISTRO_OCORRENCIA',
        description: `${isEdit ? 'Ocorrência editada' : 'Ocorrência registrada'} (${occ.classificacao} · ${occ.artigo} Inc. ${occ.inciso})${
          typeof occ.suspensao_dias === 'number' && occ.suspensao_dias > 0
            ? ` com suspensão de ${occ.suspensao_dias} dia(s)`
            : ''
        }. Medida: ${occ.medida_aplicada}`,
        studentName: targetStudent?.nome_completo,
        turma: occ.turma,
        targetTurno,
      });

      showToast(
        'success',
        'Ocorrência salva e Google Doc do estudante sincronizado.'
      );
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleDeleteOccurrence = async (occ: Occurrence) => {
    if (!session || !driveCtx) return;
    const shiftIds = driveCtx.shiftIds[currentKey];
    if (!shiftIds) return;

    try {
      const nextOccurrences = currentBundle.occurrences.filter(
        (item) => item.occurrence_id !== occ.occurrence_id
      );
      await saveOccurrencesJson(session.accessToken, shiftIds, nextOccurrences);

      const targetStudent = currentBundle.students.find(
        (s) => s.student_id === occ.student_id
      );
      let nextStudents = currentBundle.students;
      if (targetStudent) {
        const updatedStudent = await syncDocForStudent(
          targetStudent,
          nextOccurrences,
          turno,
          currentBundle.auditLogs
        );
        nextStudents = currentBundle.students.map((s) =>
          s.student_id === updatedStudent.student_id ? updatedStudent : s
        );
        await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
      }

      setShiftBundles((prev) => ({
        ...prev,
        [currentKey]: {
          ...currentBundle,
          students: nextStudents,
          occurrences: nextOccurrences,
        },
      }));

      await appendSystemAudit({
        actionType: 'EDICAO_SUSPENSAO',
        description: `Ocorrência excluída (${occ.classificacao} · ${occ.artigo} Inc. ${occ.inciso}, data ${formatDateBr(occ.data)}).`,
        studentName: targetStudent?.nome_completo,
        turma: occ.turma,
      });

      showToast('success', 'Ocorrência removida e Google Doc atualizado.');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleResetStudentAlert = async (
    student: Student,
    justificativa: string
  ) => {
    if (!session || !driveCtx) return;
    const shiftIds = driveCtx.shiftIds[currentKey];
    if (!shiftIds) return;

    try {
      const metrics = getCyclicAlertMetrics(
        student.student_id,
        currentBundle.occurrences,
        currentBundle.auditLogs,
        alertThreshold
      );
      const logEntry: AlertResetLog = {
        reset_id: generateUuid(),
        student_id: student.student_id,
        student_name: student.nome_completo,
        turma: student.turma,
        turno: student.turno,
        ano_letivo: anoLetivo,
        contagem_anterior: metrics.effectiveCount,
        administrador_responsavel: userDisplayName,
        justificativa,
        resolvido: true,
        ciclo_coberto_ate: computeNextCoveredCycleCount(
          metrics.leveTotal,
          metrics.coveredOccurrences,
          alertThreshold
        ),
        coberto_grave_infracional_ids: metrics.pendingGraveInfracionalIds,
        reset_at: new Date().toISOString(),
      };

      const nextLogs = [...currentBundle.auditLogs, logEntry];
      await saveAuditLogsJson(session.accessToken, shiftIds, nextLogs);
      setShiftBundles((prev) => ({
        ...prev,
        [currentKey]: { ...currentBundle, auditLogs: nextLogs },
      }));

      let nextStudents = currentBundle.students;
      if (student.google_doc_id) {
        const updatedStudent = await syncDocForStudent(
          student,
          currentBundle.occurrences,
          student.turno,
          nextLogs
        );
        nextStudents = currentBundle.students.map((s) =>
          s.student_id === updatedStudent.student_id ? updatedStudent : s
        );
        await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
      }

      setShiftBundles((prev) => ({
        ...prev,
        [currentKey]: {
          ...currentBundle,
          students: nextStudents,
          auditLogs: nextLogs,
        },
      }));

      await appendSystemAudit({
        actionType: 'ALERTA_ENCAMINHAMENTO',
        description: `Alerta concluído (${metrics.effectiveCount} ocorrências no ciclo). Justificativa: ${justificativa}`,
        studentName: student.nome_completo,
        turma: student.turma,
        targetTurno: student.turno,
        legacyResetId: logEntry.reset_id,
      });

      showToast(
        'success',
        `Ciclo de alerta de ${student.nome_completo} concluído e auditado.`
      );
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleResolveAlert = async (params: {
    student: Student;
    tipoEncaminhamento: string;
    descricao: string;
    dataAtendimento: string;
    marcarResolvido: boolean;
  }) => {
    if (!session || !driveCtx) return;
    const shiftIds = driveCtx.shiftIds[currentKey];
    if (!shiftIds) return;

    const { student, tipoEncaminhamento, descricao, dataAtendimento, marcarResolvido } =
      params;

    try {
      const metrics = getCyclicAlertMetrics(
        student.student_id,
        currentBundle.occurrences,
        currentBundle.auditLogs,
        alertThreshold
      );
      const now = new Date().toISOString();
      const logEntry: AlertResetLog = {
        reset_id: generateUuid(),
        student_id: student.student_id,
        student_name: student.nome_completo,
        turma: student.turma,
        turno: student.turno,
        ano_letivo: anoLetivo,
        contagem_anterior: metrics.effectiveCount,
        administrador_responsavel: userDisplayName,
        justificativa: descricao,
        tipo_encaminhamento: tipoEncaminhamento,
        data_atendimento: dataAtendimento,
        resolvido: marcarResolvido,
        ciclo_coberto_ate: marcarResolvido
          ? computeNextCoveredCycleCount(
              metrics.leveTotal,
              metrics.coveredOccurrences,
              alertThreshold
            )
          : undefined,
        coberto_grave_infracional_ids: marcarResolvido
          ? metrics.pendingGraveInfracionalIds
          : undefined,
        reset_at: now,
      };

      const nextLogs = [...currentBundle.auditLogs, logEntry];
      await saveAuditLogsJson(session.accessToken, shiftIds, nextLogs);
      setShiftBundles((prev) => ({
        ...prev,
        [currentKey]: { ...currentBundle, auditLogs: nextLogs },
      }));

      // Caso o usuário tenha escolhido Conselho Tutelar e marcado como concluído, encerra convocações abertas
      if (
        marcarResolvido &&
        tipoEncaminhamento.toLowerCase().includes('conselho tutelar')
      ) {
        const hasOpenConvocacoes = convocacoes.some(
          (c) =>
            c.student_id === student.student_id &&
            (!c.ano_letivo || c.ano_letivo === anoLetivo) &&
            c.status !== 'CONCLUIDA' &&
            c.status !== 'ENCAMINHADA_CONSELHO_TUTELAR'
        );
        if (hasOpenConvocacoes) {
          const nextConvocacoes = convocacoes.map((c) =>
            c.student_id === student.student_id &&
            (!c.ano_letivo || c.ano_letivo === anoLetivo) &&
            c.status !== 'CONCLUIDA' &&
            c.status !== 'ENCAMINHADA_CONSELHO_TUTELAR'
              ? {
                  ...c,
                  status: 'ENCAMINHADA_CONSELHO_TUTELAR' as const,
                  encaminhadoConselhoTutelarAt: now,
                  updated_at: now,
                }
              : c
          );
          await saveConvocacoes(session.accessToken, driveCtx, nextConvocacoes);
          setConvocacoes(nextConvocacoes);
        }
      }

      const updatedStudent = await syncDocForStudent(
        student,
        currentBundle.occurrences,
        student.turno,
        nextLogs
      );
      const nextStudents = currentBundle.students.map((s) =>
        s.student_id === updatedStudent.student_id ? updatedStudent : s
      );
      await saveStudentsJson(session.accessToken, shiftIds, nextStudents);

      setShiftBundles((prev) => ({
        ...prev,
        [currentKey]: {
          ...currentBundle,
          students: nextStudents,
          auditLogs: nextLogs,
        },
      }));
      if (dossierStudent?.student_id === updatedStudent.student_id) {
        setDossierStudent(updatedStudent);
      }

      await appendSystemAudit({
        actionType: 'ALERTA_ENCAMINHAMENTO',
        description: `${tipoEncaminhamento} (${formatDateBr(dataAtendimento)}): ${descricao}${marcarResolvido ? ' [Alerta concluído]' : ' [Em acompanhamento]'}`,
        studentName: student.nome_completo,
        turma: student.turma,
        targetTurno: student.turno,
        legacyResetId: logEntry.reset_id,
      });

      showToast(
        'success',
        marcarResolvido
          ? `Alerta de ${student.nome_completo} concluído e registrado no Google Doc.`
          : `Encaminhamento para ${student.nome_completo} registrado e sincronizado no Google Drive.`
      );
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleForwardAlertToConselhoTutelar = async (params: {
    student: Student;
    descricao: string;
    dataAtendimento: string;
  }) => {
    if (!session || !driveCtx) return;
    const shiftKey = `${anoLetivo}_${params.student.turno}`;
    const shiftIds = driveCtx.shiftIds[shiftKey];
    if (!shiftIds) return;

    try {
      const bundle = shiftBundles[shiftKey] || currentBundle;
      const metrics = getCyclicAlertMetrics(
        params.student.student_id,
        bundle.occurrences,
        bundle.auditLogs,
        alertThreshold
      );
      const now = new Date().toISOString();
      const logEntry: AlertResetLog = {
        reset_id: generateUuid(),
        student_id: params.student.student_id,
        student_name: params.student.nome_completo,
        turma: params.student.turma,
        turno: params.student.turno,
        ano_letivo: anoLetivo,
        contagem_anterior: metrics.effectiveCount,
        administrador_responsavel: userDisplayName,
        justificativa: params.descricao,
        tipo_encaminhamento: 'Encaminhamento ao Conselho Tutelar / Rede de Proteção',
        data_atendimento: params.dataAtendimento,
        resolvido: true,
        ciclo_coberto_ate: computeNextCoveredCycleCount(
          metrics.leveTotal,
          metrics.coveredOccurrences,
          alertThreshold
        ),
        coberto_grave_infracional_ids: metrics.pendingGraveInfracionalIds,
        reset_at: now,
      };

      const nextLogs = [...bundle.auditLogs, logEntry];
      await saveAuditLogsJson(session.accessToken, shiftIds, nextLogs);
      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: { ...bundle, auditLogs: nextLogs },
      }));

      // Encerra eventuais convocações abertas desse estudante na Agenda
      const hasOpenConvocacoes = convocacoes.some(
        (c) =>
          c.student_id === params.student.student_id &&
          (!c.ano_letivo || c.ano_letivo === anoLetivo) &&
          c.status !== 'CONCLUIDA' &&
          c.status !== 'ENCAMINHADA_CONSELHO_TUTELAR'
      );
      if (hasOpenConvocacoes) {
        const nextConvocacoes = convocacoes.map((c) =>
          c.student_id === params.student.student_id &&
          (!c.ano_letivo || c.ano_letivo === anoLetivo) &&
          c.status !== 'CONCLUIDA' &&
          c.status !== 'ENCAMINHADA_CONSELHO_TUTELAR'
            ? {
                ...c,
                status: 'ENCAMINHADA_CONSELHO_TUTELAR' as const,
                encaminhadoConselhoTutelarAt: now,
                updated_at: now,
              }
            : c
        );
        await saveConvocacoes(session.accessToken, driveCtx, nextConvocacoes);
        setConvocacoes(nextConvocacoes);
      }

      const updatedStudent = await syncDocForStudent(
        params.student,
        bundle.occurrences,
        params.student.turno,
        nextLogs
      );
      const nextStudents = bundle.students.map((s) =>
        s.student_id === updatedStudent.student_id ? updatedStudent : s
      );
      await saveStudentsJson(session.accessToken, shiftIds, nextStudents);

      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: {
          ...bundle,
          students: nextStudents,
          auditLogs: nextLogs,
        },
      }));
      if (dossierStudent?.student_id === updatedStudent.student_id) {
        setDossierStudent(updatedStudent);
      }

      await appendSystemAudit({
        actionType: 'ALERTA_ENCAMINHAMENTO',
        description: `Encaminhamento ao Conselho Tutelar (${formatDateBr(params.dataAtendimento)}): ${params.descricao}`,
        studentName: params.student.nome_completo,
        turma: params.student.turma,
        targetTurno: params.student.turno,
        legacyResetId: logEntry.reset_id,
      });

      showToast(
        'success',
        `Caso de ${params.student.nome_completo} encaminhado ao Conselho Tutelar e alerta encerrado.`
      );
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleConcludeConvocacao = async (record: ConvocacaoRecord) => {
    if (!session || !driveCtx) return;
    const targetTurno = record.student_turno;
    const shiftKey = `${anoLetivo}_${targetTurno}`;

    try {
      let bundle = shiftBundles[shiftKey];
      let shiftIds = driveCtx.shiftIds[shiftKey];
      if (!bundle || !shiftIds) {
        const loaded = await loadYearShiftData(
          session.accessToken,
          driveCtx,
          anoLetivo,
          targetTurno
        );
        shiftIds = loaded.shiftIds;
        bundle = {
          students: loaded.students,
          occurrences: loaded.occurrences,
          auditLogs: loaded.auditLogs,
          atrasos: loaded.atrasos,
        };
      }

      const metrics = getCyclicAlertMetrics(
        record.student_id,
        bundle.occurrences,
        bundle.auditLogs,
        alertThreshold
      );
      if (!metrics.hasActiveAlert) return;

      const now = new Date().toISOString();
      const logEntry: AlertResetLog = {
        reset_id: generateUuid(),
        student_id: record.student_id,
        student_name: record.student_name,
        turma: record.turma,
        turno: targetTurno,
        ano_letivo: anoLetivo,
        contagem_anterior: metrics.effectiveCount,
        administrador_responsavel: userDisplayName,
        justificativa: `Atendimento concluído na Agenda de Convocações (${record.setor} · ${record.responsavelConvocado}).`,
        tipo_encaminhamento: 'Atendimento Concluído (Agenda de Convocações)',
        data_atendimento: record.dataAtendimento || now.slice(0, 10),
        resolvido: true,
        ciclo_coberto_ate: computeNextCoveredCycleCount(
          metrics.leveTotal,
          metrics.coveredOccurrences,
          alertThreshold
        ),
        coberto_grave_infracional_ids: metrics.pendingGraveInfracionalIds,
        convocacao_id: record.id,
        reset_at: now,
      };

      const nextLogs = [...bundle.auditLogs, logEntry];
      await saveAuditLogsJson(session.accessToken, shiftIds, nextLogs);

      let nextStudents = bundle.students;
      const targetStudent = bundle.students.find(
        (s) => s.student_id === record.student_id
      );
      if (targetStudent) {
        const updatedStudent = await syncDocForStudent(
          targetStudent,
          bundle.occurrences,
          targetTurno,
          nextLogs
        );
        nextStudents = bundle.students.map((s) =>
          s.student_id === updatedStudent.student_id ? updatedStudent : s
        );
        await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
        if (dossierStudent?.student_id === updatedStudent.student_id) {
          setDossierStudent(updatedStudent);
        }
      }

      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: {
          ...bundle,
          students: nextStudents,
          auditLogs: nextLogs,
        },
      }));
      await appendSystemAudit({
        actionType: 'ALERTA_ENCAMINHAMENTO',
        description: `Alerta encerrado após atendimento concluído na Agenda (${record.setor} · Resp.: ${record.responsavelConvocado}).`,
        studentName: record.student_name,
        turma: record.turma,
        targetTurno,
        legacyResetId: logEntry.reset_id,
      });
      showToast(
        'success',
        `Atendimento concluído e alerta ativo de ${record.student_name} encerrado.`
      );
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleConcludeConvocacaoFromDossier = async (record: ConvocacaoRecord) => {
    if (!session || !driveCtx) return;
    const now = new Date().toISOString();
    const todayDate = now.slice(0, 10);

    const updatedRecord: ConvocacaoRecord = {
      ...record,
      status: 'CONCLUIDA',
      dataAtendimento: record.dataAtendimento || todayDate,
      concluidoAt: now,
      updated_at: now,
      historicoTentativas: [
        ...(record.historicoTentativas || []),
        {
          numero: record.numeroConvocacao,
          dataConvocacao: record.dataConvocacao,
          dataAtendimento: record.dataAtendimento || todayDate,
          horarioAtendimento: record.horarioAtendimento,
          desfecho: 'CONCLUIDA',
          registradoPor: userDisplayName,
          registradoEm: now,
          observacao: 'Atendimento presencial concluído pela Ficha Individual do Estudante.',
        },
      ],
    };

    try {
      const nextConvocacoes = convocacoes.map((c) =>
        c.id === record.id ? updatedRecord : c
      );
      await saveConvocacoes(session.accessToken, driveCtx, nextConvocacoes);
      setConvocacoes(nextConvocacoes);
      await handleConcludeConvocacao(updatedRecord);
      showToast(
        'success',
        `Atendimento de ${record.student_name} concluído. Termo de Ciência liberado para o Google Docs.`
      );
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleAddTermoCienciaDoc = async (
    record: ConvocacaoRecord,
    student: Student
  ) => {
    if (!session || !driveCtx) return;
    if (record.status !== 'CONCLUIDA') {
      throw new Error(
        'Conclua o atendimento antes de inserir o Termo de Ciência no Google Docs.'
      );
    }

    const shiftKey = `${anoLetivo}_${student.turno}`;
    let shiftIds = driveCtx.shiftIds[shiftKey];
    let bundle = shiftBundles[shiftKey];
    if (!shiftIds || !bundle) {
      const loaded = await loadYearShiftData(
        session.accessToken,
        driveCtx,
        anoLetivo,
        student.turno
      );
      shiftIds = loaded.shiftIds;
      bundle = {
        students: loaded.students,
        occurrences: loaded.occurrences,
        auditLogs: loaded.auditLogs,
        atrasos: loaded.atrasos,
      };
    }

    try {
      const turmaFolderId = await ensureTurmaFolder(
        session.accessToken,
        shiftIds,
        student.turma
      );

      const attendanceDate =
        record.dataAtendimento ||
        (record.concluidoAt ? record.concluidoAt.slice(0, 10) : new Date().toISOString().slice(0, 10));

      const { docId, docUrl } = await appendTermoCienciaGoogleDoc({
        accessToken: session.accessToken,
        student,
        responsavelNome: record.responsavelConvocado,
        dataAtendimento: attendanceDate,
        setor: record.setor,
        turmaFolderId,
        anoLetivo,
        occurrences: bundle.occurrences,
        alertLogs: bundle.auditLogs,
      });

      const now = new Date().toISOString();
      const updatedStudent: Student = {
        ...student,
        google_doc_id: docId,
        google_doc_url: docUrl,
        updated_at: now,
      };

      const nextStudents = bundle.students.map((s) =>
        s.student_id === updatedStudent.student_id ? updatedStudent : s
      );
      await saveStudentsJson(session.accessToken, shiftIds, nextStudents);

      const nextConvocacoes = convocacoes.map((c) =>
        c.id === record.id
          ? { ...c, termoCienciaAdicionadoAt: now, updated_at: now }
          : c
      );
      await saveConvocacoes(session.accessToken, driveCtx, nextConvocacoes);

      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: { ...bundle, students: nextStudents },
      }));
      setConvocacoes(nextConvocacoes);
      setDossierStudent((prev) =>
        prev?.student_id === updatedStudent.student_id ? updatedStudent : prev
      );

      await appendSystemAudit({
        actionType: 'CONVOCACAO_ATENDIMENTO',
        description: `Termo de Ciência inserido no Google Doc (${record.setor} · Resp.: ${record.responsavelConvocado}, atendimento em ${formatDateBr(attendanceDate)}).`,
        studentName: student.nome_completo,
        turma: student.turma,
        targetTurno: student.turno,
      });

      showToast(
        'success',
        `Termo de Ciência inserido ao final do Google Doc de ${student.nome_completo}.`
      );
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleForwardConvocacaoToConselhoTutelar = async (
    record: ConvocacaoRecord,
    observacao?: string
  ) => {
    if (!session || !driveCtx) return;
    const targetTurno = record.student_turno;
    const shiftKey = `${anoLetivo}_${targetTurno}`;

    try {
      let bundle = shiftBundles[shiftKey];
      let shiftIds = driveCtx.shiftIds[shiftKey];
      if (!bundle || !shiftIds) {
        const loaded = await loadYearShiftData(
          session.accessToken,
          driveCtx,
          anoLetivo,
          targetTurno
        );
        shiftIds = loaded.shiftIds;
        bundle = {
          students: loaded.students,
          occurrences: loaded.occurrences,
          auditLogs: loaded.auditLogs,
          atrasos: loaded.atrasos,
        };
      }

      const metrics = getCyclicAlertMetrics(
        record.student_id,
        bundle.occurrences,
        bundle.auditLogs,
        alertThreshold
      );
      const now = new Date().toISOString();
      const logEntry: AlertResetLog = {
        reset_id: generateUuid(),
        student_id: record.student_id,
        student_name: record.student_name,
        turma: record.turma,
        turno: targetTurno,
        ano_letivo: anoLetivo,
        contagem_anterior: metrics.effectiveCount,
        administrador_responsavel: userDisplayName,
        justificativa:
          observacao?.trim() ||
          `Encaminhamento ao Conselho Tutelar após ${record.numeroConvocacao}ª convocação sem comparecimento/resposta (${record.setor}).`,
        tipo_encaminhamento: 'Encaminhamento ao Conselho Tutelar / Rede de Proteção',
        data_atendimento: now.slice(0, 10),
        resolvido: true,
        ciclo_coberto_ate: computeNextCoveredCycleCount(
          metrics.leveTotal,
          metrics.coveredOccurrences,
          alertThreshold
        ),
        coberto_grave_infracional_ids: metrics.pendingGraveInfracionalIds,
        convocacao_id: record.id,
        reset_at: now,
      };

      const nextLogs = [...bundle.auditLogs, logEntry];
      await saveAuditLogsJson(session.accessToken, shiftIds, nextLogs);

      let nextStudents = bundle.students;
      const targetStudent = bundle.students.find(
        (s) => s.student_id === record.student_id
      );
      if (targetStudent) {
        const updatedStudent = await syncDocForStudent(
          targetStudent,
          bundle.occurrences,
          targetTurno,
          nextLogs
        );
        nextStudents = bundle.students.map((s) =>
          s.student_id === updatedStudent.student_id ? updatedStudent : s
        );
        await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
        if (dossierStudent?.student_id === updatedStudent.student_id) {
          setDossierStudent(updatedStudent);
        }
      }

      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: {
          ...bundle,
          students: nextStudents,
          auditLogs: nextLogs,
        },
      }));
      await appendSystemAudit({
        actionType: 'ALERTA_ENCAMINHAMENTO',
        description: `Convocação encaminhada ao Conselho Tutelar (${record.numeroConvocacao}ª convocação · Setor ${record.setor}).`,
        studentName: record.student_name,
        turma: record.turma,
        targetTurno,
        legacyResetId: logEntry.reset_id,
      });
      showToast(
        'success',
        `Convocação de ${record.student_name} encaminhada ao Conselho Tutelar e registrada nas Estatísticas.`
      );
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleRedirectToConvocacoes = useCallback(
    (student: Student) => {
      if (student.turno !== turno) {
        void handleChangeTurno(student.turno);
      }
      setPreselectedConvocacaoStudentId(student.student_id);
      setActiveModule('convocacoes');
    },
    [turno]
  );

  const handleManualDocSync = async (student: Student) => {
    if (!session || !driveCtx) return;
    const shiftIds = driveCtx.shiftIds[currentKey];
    if (!shiftIds) return;

    setIsSyncingDoc(true);
    try {
      const updated = await syncDocForStudent(
        student,
        currentBundle.occurrences,
        student.turno,
        currentBundle.auditLogs
      );
      const nextStudents = currentBundle.students.map((s) =>
        s.student_id === updated.student_id ? updated : s
      );
      await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
      setShiftBundles((prev) => ({
        ...prev,
        [currentKey]: { ...currentBundle, students: nextStudents },
      }));
      setDossierStudent(updated);
      showToast('success', 'Google Doc sincronizado com sucesso.');
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsSyncingDoc(false);
    }
  };

  const handleSaveHistoryAnoAnterior = async (
    student: Student,
    historico: HistoricoAnoAnterior
  ) => {
    if (!session || !driveCtx) return;
    const shiftKey = `${anoLetivo}_${student.turno}`;
    const shiftIds = driveCtx.shiftIds[shiftKey];
    if (!shiftIds) return;

    const cleanHistorico: HistoricoAnoAnterior = {
      atosLeves: Math.max(0, Math.floor(historico.atosLeves || 0)),
      atosGraves: Math.max(0, Math.floor(historico.atosGraves || 0)),
      atosInfracionais: Math.max(0, Math.floor(historico.atosInfracionais || 0)),
      suspensoes: historico.suspensoes || '',
      observacoes: historico.observacoes || '',
    };

    const studentWithHistory: Student = {
      ...student,
      historico_ano_anterior: cleanHistorico,
      historico_2025: cleanHistorico.observacoes ?? student.historico_2025,
      updated_at: new Date().toISOString(),
    };

    try {
      const bundle = shiftBundles[shiftKey] || currentBundle;
      const preSavedStudents = bundle.students.map((s) =>
        s.student_id === studentWithHistory.student_id ? studentWithHistory : s
      );
      await saveStudentsJson(session.accessToken, shiftIds, preSavedStudents);

      const updatedWithDoc = await syncDocForStudent(
        studentWithHistory,
        bundle.occurrences,
        student.turno,
        bundle.auditLogs
      );

      const finalStudents = preSavedStudents.map((s) =>
        s.student_id === updatedWithDoc.student_id ? updatedWithDoc : s
      );
      await saveStudentsJson(session.accessToken, shiftIds, finalStudents);

      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: { ...bundle, students: finalStudents },
      }));
      setDossierStudent((prev) =>
        prev?.student_id === updatedWithDoc.student_id ? updatedWithDoc : prev
      );
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleInternalTransferStudent = async (params: {
    student: Student;
    originTurno: Turno;
    originTurma: string;
    destTurno: Turno;
    destTurma: string;
  }) => {
    if (!session || !driveCtx) {
      throw new Error('Sessão do Google Drive indisponível.');
    }
    const { student, originTurno, originTurma, destTurno, destTurma } = params;
    const normalizedDestTurma = normalizeTurma(destTurma);
    if (originTurno === destTurno && originTurma === normalizedDestTurma) {
      throw new Error('Selecione uma turma ou turno de destino diferente da origem.');
    }

    try {
      const originKey = `${anoLetivo}_${originTurno}`;
      const destKey = `${anoLetivo}_${destTurno}`;
      const originData = await loadYearShiftData(
        session.accessToken,
        driveCtx,
        anoLetivo,
        originTurno
      );
      const destData =
        originTurno === destTurno
          ? originData
          : await loadYearShiftData(
              session.accessToken,
              driveCtx,
              anoLetivo,
              destTurno
            );

      const originTurmaFolderId = await ensureTurmaFolder(
        session.accessToken,
        originData.shiftIds,
        originTurma
      );
      const destTurmaFolderId = await ensureTurmaFolder(
        session.accessToken,
        destData.shiftIds,
        normalizedDestTurma
      );

      const expectedDocName = `Ficha Disciplinar - ${student.nome_completo} (${normalizedDestTurma})`;
      if (student.google_doc_id) {
        await moveFileToFolder(
          session.accessToken,
          student.google_doc_id,
          destTurmaFolderId,
          originTurmaFolderId,
          expectedDocName
        );
      }

      const now = new Date().toISOString();
      const transferEntry: StudentTransferRecord = {
        tipo: 'INTERNA',
        data: now.slice(0, 10),
        origemTurno: originTurno,
        origemTurma: originTurma,
        destinoTurno: destTurno,
        destinoTurma: normalizedDestTurma,
        registradoPor: userDisplayName,
        created_at: now,
      };
      const updatedStudentBase: Student = {
        ...student,
        turma: normalizedDestTurma,
        turno: destTurno,
        transfer_history: [...(student.transfer_history || []), transferEntry],
        updated_at: now,
      };

      let nextOriginOccurrences = originData.occurrences;
      let nextOriginAuditLogs = originData.auditLogs;
      let nextOriginAtrasos = originData.atrasos;
      let nextDestOccurrences = destData.occurrences;
      let nextDestAuditLogs = destData.auditLogs;
      let nextDestAtrasos = destData.atrasos;

      if (originTurno !== destTurno) {
        const studentOccs = originData.occurrences
          .filter((o) => o.student_id === student.student_id)
          .map((o) => ({ ...o, turno: destTurno, updated_at: now }));
        const studentLogs = originData.auditLogs
          .filter((l) => l.student_id === student.student_id)
          .map((l) => ({ ...l, turno: destTurno }));
        const studentAtrasos = originData.atrasos
          .filter((a) => a.student_id === student.student_id)
          .map((a) => ({ ...a, turno: destTurno }));

        nextOriginOccurrences = originData.occurrences.filter(
          (o) => o.student_id !== student.student_id
        );
        nextOriginAuditLogs = originData.auditLogs.filter(
          (l) => l.student_id !== student.student_id
        );
        nextOriginAtrasos = originData.atrasos.filter(
          (a) => a.student_id !== student.student_id
        );

        nextDestOccurrences = [...destData.occurrences, ...studentOccs];
        nextDestAuditLogs = [...destData.auditLogs, ...studentLogs];
        nextDestAtrasos = [...destData.atrasos, ...studentAtrasos];

        if (studentOccs.length > 0) {
          await Promise.all([
            saveOccurrencesJson(
              session.accessToken,
              originData.shiftIds,
              nextOriginOccurrences
            ),
            saveOccurrencesJson(
              session.accessToken,
              destData.shiftIds,
              nextDestOccurrences
            ),
          ]);
        }
        if (studentLogs.length > 0) {
          await Promise.all([
            saveAuditLogsJson(
              session.accessToken,
              originData.shiftIds,
              nextOriginAuditLogs
            ),
            saveAuditLogsJson(
              session.accessToken,
              destData.shiftIds,
              nextDestAuditLogs
            ),
          ]);
        }
        if (studentAtrasos.length > 0) {
          await Promise.all([
            saveAtrasosJson(
              session.accessToken,
              originData.shiftIds,
              nextOriginAtrasos
            ),
            saveAtrasosJson(
              session.accessToken,
              destData.shiftIds,
              nextDestAtrasos
            ),
          ]);
        }
      }

      const hasConvUpdates = convocacoes.some(
        (c) =>
          c.student_id === student.student_id &&
          (!c.ano_letivo || c.ano_letivo === anoLetivo) &&
          (c.turma !== normalizedDestTurma || c.student_turno !== destTurno)
      );
      if (hasConvUpdates) {
        const nextConvs = convocacoes.map((c) =>
          c.student_id === student.student_id &&
          (!c.ano_letivo || c.ano_letivo === anoLetivo)
            ? {
                ...c,
                turma: normalizedDestTurma,
                student_turno: destTurno,
                updated_at: now,
              }
            : c
        );
        await saveConvocacoes(session.accessToken, driveCtx, nextConvs);
        setConvocacoes(nextConvs);
      }

      const syncedStudent = await syncDocForStudent(
        updatedStudentBase,
        nextDestOccurrences,
        destTurno,
        nextDestAuditLogs
      );

      if (originTurno === destTurno) {
        const nextStudents = originData.students.map((s) =>
          s.student_id === syncedStudent.student_id ? syncedStudent : s
        );
        await saveStudentsJson(
          session.accessToken,
          originData.shiftIds,
          nextStudents
        );
        setShiftBundles((prev) => ({
          ...prev,
          [originKey]: { ...originData, students: nextStudents },
        }));
      } else {
        const nextOriginStudents = originData.students.filter(
          (s) => s.student_id !== syncedStudent.student_id
        );
        const nextDestStudents = [...destData.students, syncedStudent];
        await Promise.all([
          saveStudentsJson(
            session.accessToken,
            originData.shiftIds,
            nextOriginStudents
          ),
          saveStudentsJson(
            session.accessToken,
            destData.shiftIds,
            nextDestStudents
          ),
        ]);
        setShiftBundles((prev) => ({
          ...prev,
          [originKey]: {
            students: nextOriginStudents,
            occurrences: nextOriginOccurrences,
            auditLogs: nextOriginAuditLogs,
            atrasos: nextOriginAtrasos,
          },
          [destKey]: {
            students: nextDestStudents,
            occurrences: nextDestOccurrences,
            auditLogs: nextDestAuditLogs,
            atrasos: nextDestAtrasos,
          },
        }));
      }

      if (dossierStudent?.student_id === syncedStudent.student_id) {
        setDossierStudent(syncedStudent);
      }

      await appendSystemAudit({
        actionType: 'TRANSFERENCIA_ESTUDANTE',
        description: `Transferência interna de ${originTurno} (${originTurma}) para ${destTurno} (${normalizedDestTurma}) com movimentação física do Google Doc no Drive.`,
        studentName: syncedStudent.nome_completo,
        turma: normalizedDestTurma,
        targetTurno: destTurno,
      });

      showToast(
        'success',
        `${syncedStudent.nome_completo} transferido(a) para ${destTurno} · ${normalizedDestTurma} e Google Doc movido no Drive.`
      );
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleExternalTransferStudent = async (params: {
    student: Student;
    originTurno: Turno;
    originTurma: string;
    transferDate: string;
  }) => {
    if (!session || !driveCtx) {
      throw new Error('Sessão do Google Drive indisponível.');
    }
    const { student, originTurno, originTurma, transferDate } = params;

    try {
      const shiftKey = `${anoLetivo}_${originTurno}`;
      const shiftData = await loadYearShiftData(
        session.accessToken,
        driveCtx,
        anoLetivo,
        originTurno
      );

      // Mantém a pasta da turma de origem e nunca exclui/move o Google Doc
      await ensureTurmaFolder(
        session.accessToken,
        shiftData.shiftIds,
        originTurma
      );

      const now = new Date().toISOString();
      const transferEntry: StudentTransferRecord = {
        tipo: 'EXTERNA',
        data: transferDate,
        origemTurno: originTurno,
        origemTurma: originTurma,
        registradoPor: userDisplayName,
        created_at: now,
      };
      const updatedStudentBase: Student = {
        ...student,
        status: 'Transferido',
        data_transferencia: transferDate,
        transfer_history: [...(student.transfer_history || []), transferEntry],
        updated_at: now,
      };

      // Remove/encerra automaticamente qualquer alerta ativo na Central de Alertas
      const metrics = getCyclicAlertMetrics(
        student.student_id,
        shiftData.occurrences,
        shiftData.auditLogs,
        alertThreshold
      );
      let nextAuditLogs = shiftData.auditLogs;
      let autoClosedAlertLog: AlertResetLog | null = null;

      if (metrics.effectiveCount > 0) {
        autoClosedAlertLog = {
          reset_id: generateUuid(),
          student_id: student.student_id,
          student_name: student.nome_completo,
          turma: originTurma,
          turno: originTurno,
          ano_letivo: anoLetivo,
          contagem_anterior: metrics.effectiveCount,
          administrador_responsavel: userDisplayName,
          justificativa: `Alerta encerrado automaticamente devido à transferência de escola registrada em ${formatDateBr(transferDate)}.`,
          tipo_encaminhamento: 'Encerramento Automático — Estudante Transferido de Escola',
          data_atendimento: transferDate,
          resolvido: true,
          ciclo_coberto_ate: computeNextCoveredCycleCount(
            metrics.leveTotal,
            metrics.coveredOccurrences,
            alertThreshold
          ),
          coberto_grave_infracional_ids: metrics.pendingGraveInfracionalIds,
          reset_at: now,
        };
        nextAuditLogs = [...shiftData.auditLogs, autoClosedAlertLog];
        await saveAuditLogsJson(
          session.accessToken,
          shiftData.shiftIds,
          nextAuditLogs
        );
      }

      // Conclui eventuais convocações abertas para não manter pendências órfãs
      const hasOpenConvocacoes = convocacoes.some(
        (c) =>
          c.student_id === student.student_id &&
          (!c.ano_letivo || c.ano_letivo === anoLetivo) &&
          c.status !== 'CONCLUIDA' &&
          c.status !== 'ENCAMINHADA_CONSELHO_TUTELAR'
      );
      if (hasOpenConvocacoes) {
        const nextConvocacoes = convocacoes.map((c) =>
          c.student_id === student.student_id &&
          (!c.ano_letivo || c.ano_letivo === anoLetivo) &&
          c.status !== 'CONCLUIDA' &&
          c.status !== 'ENCAMINHADA_CONSELHO_TUTELAR'
            ? {
                ...c,
                status: 'CONCLUIDA' as const,
                concluidoAt: now,
                updated_at: now,
              }
            : c
        );
        await saveConvocacoes(session.accessToken, driveCtx, nextConvocacoes);
        setConvocacoes(nextConvocacoes);
      }

      const syncedStudent = await syncDocForStudent(
        updatedStudentBase,
        shiftData.occurrences,
        originTurno,
        nextAuditLogs
      );

      const nextStudents = shiftData.students.map((s) =>
        s.student_id === syncedStudent.student_id ? syncedStudent : s
      );
      await saveStudentsJson(
        session.accessToken,
        shiftData.shiftIds,
        nextStudents
      );

      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: {
          ...shiftData,
          students: nextStudents,
          auditLogs: nextAuditLogs,
        },
      }));

      if (dossierStudent?.student_id === syncedStudent.student_id) {
        setDossierStudent(syncedStudent);
      }

      await appendSystemAudit({
        actionType: 'TRANSFERENCIA_ESTUDANTE',
        description: `Estudante marcado(a) como TRANSFERIDO(A) DE ESCOLA em ${formatDateBr(transferDate)} (${originTurma} · ${originTurno}). Google Doc mantido na pasta de origem com aviso destacado.`,
        studentName: syncedStudent.nome_completo,
        turma: originTurma,
        targetTurno: originTurno,
      });

      if (autoClosedAlertLog) {
        await appendSystemAudit({
          actionType: 'ALERTA_ENCAMINHAMENTO',
          description: `Alerta encerrado automaticamente por transferência externa em ${formatDateBr(transferDate)}.`,
          studentName: syncedStudent.nome_completo,
          turma: originTurma,
          targetTurno: originTurno,
          legacyResetId: autoClosedAlertLog.reset_id,
        });
      }

      showToast(
        'success',
        `Transferência externa de ${syncedStudent.nome_completo} registrada em ${formatDateBr(transferDate)} e Google Doc atualizado na pasta de origem.`
      );
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleSaveStudent = async (
    student: Student,
    previousStudent?: Student,
    syncDoc = true
  ) => {
    if (!session || !driveCtx) return;

    try {
      // Caso de transferência de turno ou turma via edição manual
      if (previousStudent && previousStudent.turno !== student.turno) {
        const oldData = await loadYearShiftData(
          session.accessToken,
          driveCtx,
          anoLetivo,
          previousStudent.turno
        );
        const newData = await loadYearShiftData(
          session.accessToken,
          driveCtx,
          anoLetivo,
          student.turno
        );
        if (student.google_doc_id) {
          const oldFolderId = await ensureTurmaFolder(
            session.accessToken,
            oldData.shiftIds,
            previousStudent.turma
          );
          const newFolderId = await ensureTurmaFolder(
            session.accessToken,
            newData.shiftIds,
            student.turma
          );
          await moveFileToFolder(
            session.accessToken,
            student.google_doc_id,
            newFolderId,
            oldFolderId,
            `Ficha Disciplinar - ${student.nome_completo} (${student.turma})`
          );
        }
        await handleInternalTransferStudent({
          student: {
            ...student,
            turma: previousStudent.turma,
            turno: previousStudent.turno,
          },
          originTurno: previousStudent.turno,
          originTurma: previousStudent.turma,
          destTurno: student.turno,
          destTurma: student.turma,
        });
        // Atualiza eventuais outros campos editados no formulário manual
        const refreshedNew = await loadYearShiftData(
          session.accessToken,
          driveCtx,
          anoLetivo,
          student.turno
        );
        const mergedStudents = refreshedNew.students.map((s) =>
          s.student_id === student.student_id
            ? {
                ...student,
                google_doc_id: s.google_doc_id,
                google_doc_url: s.google_doc_url,
              }
            : s
        );
        await saveStudentsJson(
          session.accessToken,
          refreshedNew.shiftIds,
          mergedStudents
        );
        setShiftBundles((prev) => ({
          ...prev,
          [`${anoLetivo}_${student.turno}`]: {
            ...refreshedNew,
            students: mergedStudents,
          },
        }));
        return;
      }

      // Mesmo turno (criação ou edição/mudança de turma)
      const targetKey = `${anoLetivo}_${student.turno}`;
      const shiftData = await loadYearShiftData(
        session.accessToken,
        driveCtx,
        anoLetivo,
        student.turno
      );

      if (
        previousStudent &&
        previousStudent.turma !== student.turma &&
        student.google_doc_id
      ) {
        const oldFolderId = await ensureTurmaFolder(
          session.accessToken,
          shiftData.shiftIds,
          previousStudent.turma
        );
        const newFolderId = await ensureTurmaFolder(
          session.accessToken,
          shiftData.shiftIds,
          student.turma
        );
        await moveFileToFolder(
          session.accessToken,
          student.google_doc_id,
          newFolderId,
          oldFolderId,
          `Ficha Disciplinar - ${student.nome_completo} (${student.turma})`
        );
      }

      let finalStudent = student;
      if (syncDoc) {
        finalStudent = await syncDocForStudent(
          student,
          shiftData.occurrences,
          student.turno,
          shiftData.auditLogs
        );
      }

      const exists = shiftData.students.some(
        (s) => s.student_id === finalStudent.student_id
      );
      const nextStudents = exists
        ? shiftData.students.map((s) =>
            s.student_id === finalStudent.student_id ? finalStudent : s
          )
        : [...shiftData.students, finalStudent];

      await saveStudentsJson(
        session.accessToken,
        shiftData.shiftIds,
        nextStudents
      );

      setShiftBundles((prev) => ({
        ...prev,
        [targetKey]: { ...shiftData, students: nextStudents },
      }));
      await appendSystemAudit({
        actionType: 'IMPORTACAO_ESTUDANTES',
        description: exists
          ? `Cadastro do estudante atualizado (${finalStudent.turma} · ${finalStudent.turno}).`
          : `Novo estudante cadastrado manualmente (${finalStudent.turma} · ${finalStudent.turno}).`,
        studentName: finalStudent.nome_completo,
        turma: finalStudent.turma,
        targetTurno: finalStudent.turno,
      });
      showToast('success', 'Cadastro de estudante salvo no Google Drive.');
    } catch (err) {
      handleApiError(err);
    }
  };

  // Etapa 1 da importação: gravação instantânea no JSON do Drive
  const handleBatchSaveStudentsJson = async (
    newStudents: Student[]
  ): Promise<Student[]> => {
    if (!session || !driveCtx) {
      throw new Error('Sessão do Google Drive indisponível.');
    }

    try {
      const byTurno: Record<Turno, Student[]> = {
        Matutino: newStudents.filter((s) => s.turno === 'Matutino'),
        Integral: newStudents.filter((s) => s.turno === 'Integral'),
      };

      for (const targetTurno of ['Matutino', 'Integral'] as Turno[]) {
        const list = byTurno[targetTurno];
        if (list.length === 0) continue;

        const targetKey = `${anoLetivo}_${targetTurno}`;
        const shiftData = await loadYearShiftData(
          session.accessToken,
          driveCtx,
          anoLetivo,
          targetTurno
        );

        const nextStudents = [...shiftData.students, ...list];
        await saveStudentsJson(
          session.accessToken,
          shiftData.shiftIds,
          nextStudents
        );

        setShiftBundles((prev) => ({
          ...prev,
          [targetKey]: { ...shiftData, students: nextStudents },
        }));
      }

      await appendSystemAudit({
        actionType: 'IMPORTACAO_ESTUDANTES',
        description: `Importação em lote de ${newStudents.length} estudante(s) via planilha (${byTurno.Matutino.length} Matutino · ${byTurno.Integral.length} Integral).`,
      });

      showToast(
        'success',
        `${newStudents.length} estudante(s) gravado(s) em base_estudantes.json no Google Drive.`
      );
      return newStudents;
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  // Etapa 2 da importação: geração de Google Docs em lotes de 5 com tratamento de erro isolado
  const handleSyncStudentsBatch = async (
    batch: Student[]
  ): Promise<{
    synced: Student[];
    errors: Array<{ studentId: string; studentName: string; error: string }>;
  }> => {
    if (!session || !driveCtx) {
      throw new Error('Sessão do Google Drive indisponível.');
    }

    const synced: Student[] = [];
    const errors: Array<{ studentId: string; studentName: string; error: string }> = [];

    const byTurno: Record<Turno, Student[]> = {
      Matutino: batch.filter((s) => s.turno === 'Matutino'),
      Integral: batch.filter((s) => s.turno === 'Integral'),
    };

    for (const targetTurno of ['Matutino', 'Integral'] as Turno[]) {
      const list = byTurno[targetTurno];
      if (list.length === 0) continue;

      const targetKey = `${anoLetivo}_${targetTurno}`;
      const shiftData = await loadYearShiftData(
        session.accessToken,
        driveCtx,
        anoLetivo,
        targetTurno
      );

      const updatedMap = new Map<string, Student>();

      for (const st of list) {
        try {
          const withDoc = await syncDocForStudent(
            st,
            shiftData.occurrences,
            targetTurno,
            shiftData.auditLogs
          );
          synced.push(withDoc);
          updatedMap.set(withDoc.student_id, withDoc);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Falha desconhecida';
          if (msg === 'AUTH_EXPIRED') {
            handleApiError(err);
            throw err;
          }
          errors.push({
            studentId: st.student_id,
            studentName: st.nome_completo,
            error: msg,
          });
        }
      }

      if (updatedMap.size > 0) {
        const nextStudents = shiftData.students.map(
          (s) => updatedMap.get(s.student_id) || s
        );
        await saveStudentsJson(
          session.accessToken,
          shiftData.shiftIds,
          nextStudents
        );
        setShiftBundles((prev) => ({
          ...prev,
          [targetKey]: { ...shiftData, students: nextStudents },
        }));
      }
    }

    return { synced, errors };
  };

  const handleUploadCarometroPhotos = async (
    assignments: Array<{ studentId: string; blob: Blob; fileName: string }>
  ) => {
    if (!session || !driveCtx || assignments.length === 0) return;
    const shiftIds = driveCtx.shiftIds[currentKey];
    if (!shiftIds) return;

    try {
      const folderId = await ensureCarometroFolder(session.accessToken, driveCtx);
      const updatesByStudentId = new Map<
        string,
        { fileId: string; webViewLink: string }
      >();

      for (const item of assignments) {
        const uploaded = await uploadImageToDrive(
          session.accessToken,
          folderId,
          item.fileName,
          item.blob
        );
        updatesByStudentId.set(item.studentId, uploaded);
      }

      const nextStudents = currentBundle.students.map((st) => {
        const uploaded = updatesByStudentId.get(st.student_id);
        if (!uploaded) return st;
        return {
          ...st,
          foto_drive_id: uploaded.fileId,
          foto_url: uploaded.webViewLink,
          updated_at: new Date().toISOString(),
        };
      });

      await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
      setShiftBundles((prev) => ({
        ...prev,
        [currentKey]: { ...currentBundle, students: nextStudents },
      }));

      showToast(
        'success',
        `${updatesByStudentId.size} foto(s) do Carômetro salva(s) em /Carometro_Fotos/ no Google Drive.`
      );
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleDeleteStudent = async (student: Student) => {
    if (!session || !driveCtx) return;
    const shiftIds = driveCtx.shiftIds[currentKey];
    if (!shiftIds) return;

    try {
      const nextStudents = currentBundle.students.filter(
        (s) => s.student_id !== student.student_id
      );
      await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
      setShiftBundles((prev) => ({
        ...prev,
        [currentKey]: { ...currentBundle, students: nextStudents },
      }));
      await appendSystemAudit({
        actionType: 'IMPORTACAO_ESTUDANTES',
        description: `Cadastro do estudante removido (${student.turma} · ${student.turno}).`,
        studentName: student.nome_completo,
        turma: student.turma,
        targetTurno: student.turno,
      });
      showToast('success', `${student.nome_completo} removido do cadastro.`);
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleSaveConfig = async (nextConfig: SystemConfig) => {
    if (!session || !driveCtx) return;
    try {
      await saveSystemConfig(session.accessToken, driveCtx.configFileId, nextConfig);
      setConfig(nextConfig);
      await appendSystemAudit({
        actionType: 'PERMISSOES_ANO_LETIVO',
        description: `Configuração institucional atualizada (Admins: ${nextConfig.admins.length}, Usuários: ${nextConfig.users.length}, Limiar: ${nextConfig.alertThreshold}).`,
      });
      showToast('success', 'Configuração institucional salva no Google Drive.');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleSaveCalendarEvents = async (nextEvents: CalendarEvent[]) => {
    if (!session || !driveCtx || !config) return;
    const syncedYears = Array.from(
      new Set([
        ...(config.seduSyncedYears || []),
        ...(anoLetivo === '2026' ? ['2026'] : []),
      ])
    );
    const nextConfig: SystemConfig = {
      ...config,
      calendarEvents: nextEvents,
      seduSyncedYears: syncedYears,
    };
    try {
      await saveSystemConfig(session.accessToken, driveCtx.configFileId, nextConfig);
      setConfig(nextConfig);
      await appendSystemAudit({
        actionType: 'PERMISSOES_ANO_LETIVO',
        description: `Agenda do Calendário Escolar atualizada (${nextEvents.length} registro(s) salvo(s)).`,
      });
      showToast('success', 'Agenda escolar atualizada no Google Drive.');
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleSaveReservations = async (nextReservations: SpaceReservation[]) => {
    if (!session || !driveCtx) return;
    try {
      await saveSpaceReservations(
        session.accessToken,
        driveCtx,
        nextReservations
      );
      setReservations(nextReservations);
      showToast('success', 'Agenda de espaços atualizada no Google Drive.');
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleSaveLockersData = async (
    nextData: LockersData,
    audit?: {
      description: string;
      studentName?: string;
      turma?: string;
      targetTurno?: Turno;
    }
  ) => {
    if (!session || !driveCtx) return;
    try {
      await saveLockersData(session.accessToken, driveCtx, nextData);
      setLockersData(nextData);
      if (audit) {
        void appendSystemAudit({
          actionType: 'GESTAO_ARMARIOS',
          description: audit.description,
          studentName: audit.studentName,
          turma: audit.turma,
          targetTurno: audit.targetTurno,
        });
      }
      showToast('success', 'Mapa de armários atualizado no Google Drive.');
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleSaveConvocacoes = async (nextConvocacoes: ConvocacaoRecord[]) => {
    if (!session || !driveCtx) return;
    const prevMap = new Map<string, ConvocacaoRecord>(
      convocacoes.map((c) => [c.id, c])
    );
    try {
      await saveConvocacoes(session.accessToken, driveCtx, nextConvocacoes);
      setConvocacoes(nextConvocacoes);

      // Identifica a convocação criada, atualizada ou excluída para o log auditável
      const created = nextConvocacoes.find((c) => !prevMap.has(c.id));
      const deleted = convocacoes.find(
        (c) => !nextConvocacoes.some((n) => n.id === c.id)
      );
      const updated = nextConvocacoes.find((c) => {
        const old = prevMap.get(c.id);
        return old && old.updated_at !== c.updated_at;
      });

      if (created) {
        await appendSystemAudit({
          actionType: 'CONVOCACAO_ATENDIMENTO',
          description: `Nova convocação (${created.setor} · Resp.: ${created.responsavelConvocado})${created.dataAtendimento ? ` agendada para ${formatDateBr(created.dataAtendimento)}` : ''}.`,
          studentName: created.student_name,
          turma: created.turma,
          targetTurno: created.student_turno,
        });
      } else if (updated) {
        await appendSystemAudit({
          actionType: 'CONVOCACAO_ATENDIMENTO',
          description: `Convocação atualizada (${updated.numeroConvocacao}ª · Status: ${updated.status}${updated.dataAtendimento ? ` · Atendimento: ${formatDateBr(updated.dataAtendimento)}` : ''}).`,
          studentName: updated.student_name,
          turma: updated.turma,
          targetTurno: updated.student_turno,
        });
      } else if (deleted) {
        await appendSystemAudit({
          actionType: 'CONVOCACAO_ATENDIMENTO',
          description: `Registro de convocação removido (${deleted.numeroConvocacao}ª · Setor ${deleted.setor}).`,
          studentName: deleted.student_name,
          turma: deleted.turma,
          targetTurno: deleted.student_turno,
        });
      }

      showToast('success', 'Convocações e agenda atualizadas no Google Drive.');
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  // Acompanhamento setorial: salva SOMENTE no JSON interno (NUNCA exporta para Google Docs)
  const handleUpdateStudentAcompanhamentos = async (
    student: Student,
    nextSetores: AcompanhamentoSetorial[]
  ) => {
    if (!session || !driveCtx) return;
    const shiftKey = `${anoLetivo}_${student.turno}`;
    const shiftIds = driveCtx.shiftIds[shiftKey];
    if (!shiftIds) return;

    try {
      const bundle = shiftBundles[shiftKey] || currentBundle;
      const now = new Date().toISOString();
      const updatedStudent: Student = {
        ...student,
        acompanhamentos: nextSetores.length > 0 ? nextSetores : undefined,
        updated_at: now,
      };
      const nextStudents = bundle.students.map((s) =>
        s.student_id === updatedStudent.student_id ? updatedStudent : s
      );
      await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: { ...bundle, students: nextStudents },
      }));
      setDossierStudent((prev) =>
        prev?.student_id === updatedStudent.student_id ? updatedStudent : prev
      );
      await appendSystemAudit({
        actionType: 'ACOMPANHAMENTO_SETORIAL',
        description:
          nextSetores.length > 0
            ? `Acompanhamento setorial atualizado para: ${nextSetores.join(', ')}.`
            : 'Acompanhamento setorial encerrado/removido.',
        studentName: student.nome_completo,
        turma: student.turma,
        targetTurno: student.turno,
      });
      showToast('success', 'Acompanhamento setorial atualizado (uso interno).');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleToggleConvocacaoAssinaturaMaiorIdade = async (
    record: ConvocacaoRecord,
    value: boolean
  ) => {
    if (!session || !driveCtx) return;
    try {
      const now = new Date().toISOString();
      const nextConvocacoes = convocacoes.map((c) =>
        c.id === record.id
          ? {
              ...c,
              assinado_proprio_estudante: value || undefined,
              updated_at: now,
            }
          : c
      );
      await saveConvocacoes(session.accessToken, driveCtx, nextConvocacoes);
      setConvocacoes(nextConvocacoes);
      await appendSystemAudit({
        actionType: 'CONVOCACAO_ATENDIMENTO',
        description: value
          ? `Termo da ${record.numeroConvocacao}ª convocação marcado como assinado pelo próprio estudante (maior de idade).`
          : `Marcação de assinatura pelo próprio estudante removida da ${record.numeroConvocacao}ª convocação.`,
        studentName: record.student_name,
        turma: record.turma,
        targetTurno: record.student_turno,
      });
      showToast(
        'success',
        value
          ? 'Marcado como assinado pelo próprio estudante (maior de idade).'
          : 'Marcação atualizada.'
      );
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleSavePedagogicoComunicado = async (
    student: Student,
    comunicado: boolean,
    data?: string
  ) => {
    if (!session || !driveCtx) return;
    const shiftKey = `${anoLetivo}_${student.turno}`;
    const shiftIds = driveCtx.shiftIds[shiftKey];
    if (!shiftIds) return;
    try {
      const bundle = shiftBundles[shiftKey] || currentBundle;
      const now = new Date().toISOString();
      const updatedStudent: Student = {
        ...student,
        pedagogico_pais_comunicados: comunicado || undefined,
        pedagogico_comunicado_data: comunicado ? data || now.slice(0, 10) : undefined,
        updated_at: now,
      };
      const nextStudents = bundle.students.map((s) =>
        s.student_id === updatedStudent.student_id ? updatedStudent : s
      );
      await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: { ...bundle, students: nextStudents },
      }));
      setDossierStudent((prev) =>
        prev?.student_id === updatedStudent.student_id ? updatedStudent : prev
      );
      await appendSystemAudit({
        actionType: 'ACOMPANHAMENTO_SETORIAL',
        description: comunicado
          ? `Responsáveis comunicados (Lista do Pedagógico) em ${formatDateBr(data || now.slice(0, 10))}.`
          : 'Marcação de comunicação de responsáveis (Lista do Pedagógico) removida.',
        studentName: student.nome_completo,
        turma: student.turma,
        targetTurno: student.turno,
      });
      showToast('success', 'Status da Lista do Pedagógico salvo no Google Drive.');
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleAddPatrulhaEscolarRegistro = async (
    student: Student,
    data: string,
    observacao?: string
  ) => {
    if (!session || !driveCtx) return;
    const shiftKey = `${anoLetivo}_${student.turno}`;
    const shiftIds = driveCtx.shiftIds[shiftKey];
    if (!shiftIds) return;
    try {
      const bundle = shiftBundles[shiftKey] || currentBundle;
      const now = new Date().toISOString();
      const newEntry: PatrulhaEscolarRecord = {
        id: generateUuid(),
        data,
        observacao,
        registradoPor: userDisplayName,
        created_at: now,
      };
      const updatedStudent: Student = {
        ...student,
        patrulha_escolar_registros: [
          ...(student.patrulha_escolar_registros || []),
          newEntry,
        ],
        updated_at: now,
      };
      const nextStudents = bundle.students.map((s) =>
        s.student_id === updatedStudent.student_id ? updatedStudent : s
      );
      await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: { ...bundle, students: nextStudents },
      }));
      setDossierStudent((prev) =>
        prev?.student_id === updatedStudent.student_id ? updatedStudent : prev
      );
      await appendSystemAudit({
        actionType: 'ALERTA_ENCAMINHAMENTO',
        description: `Reunião com a Patrulha Escolar registrada em ${formatDateBr(data)}${observacao ? ` — ${observacao}` : ''}.`,
        studentName: student.nome_completo,
        turma: student.turma,
        targetTurno: student.turno,
      });
      showToast('success', 'Reunião com a Patrulha Escolar registrada no Google Drive.');
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleRemovePatrulhaEscolarRegistro = async (
    student: Student,
    registroId: string
  ) => {
    if (!session || !driveCtx) return;
    const shiftKey = `${anoLetivo}_${student.turno}`;
    const shiftIds = driveCtx.shiftIds[shiftKey];
    if (!shiftIds) return;
    try {
      const bundle = shiftBundles[shiftKey] || currentBundle;
      const now = new Date().toISOString();
      const nextList = (student.patrulha_escolar_registros || []).filter(
        (r) => r.id !== registroId
      );
      const updatedStudent: Student = {
        ...student,
        patrulha_escolar_registros: nextList.length > 0 ? nextList : undefined,
        updated_at: now,
      };
      const nextStudents = bundle.students.map((s) =>
        s.student_id === updatedStudent.student_id ? updatedStudent : s
      );
      await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: { ...bundle, students: nextStudents },
      }));
      setDossierStudent((prev) =>
        prev?.student_id === updatedStudent.student_id ? updatedStudent : prev
      );
      showToast('success', 'Registro da Patrulha Escolar removido.');
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  const handleBatchTagAee = async (studentIds: string[]): Promise<number> => {
    if (!session || !driveCtx || studentIds.length === 0) return 0;
    const shiftIds = driveCtx.shiftIds[currentKey];
    if (!shiftIds) return 0;

    try {
      const idSet = new Set(studentIds);
      const now = new Date().toISOString();
      let updatedCount = 0;
      const nextStudents = currentBundle.students.map((st) => {
        if (!idSet.has(st.student_id)) return st;
        const current = st.acompanhamentos || [];
        if (current.includes('AEE')) return st;
        updatedCount++;
        return {
          ...st,
          acompanhamentos: [...current, 'AEE' as AcompanhamentoSetorial],
          updated_at: now,
        };
      });

      await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
      setShiftBundles((prev) => ({
        ...prev,
        [currentKey]: { ...currentBundle, students: nextStudents },
      }));
      await appendSystemAudit({
        actionType: 'ACOMPANHAMENTO_SETORIAL',
        description: `Marcação em lote AEE aplicada para ${updatedCount} estudante(s) via planilha.`,
      });
      showToast(
        'success',
        `Marcação AEE aplicada em ${updatedCount} estudante(s) (somente base JSON interna).`
      );
      return updatedCount;
    } catch (err) {
      handleApiError(err);
      throw err;
    }
  };

  // Registro em lote de atrasos: salva TODOS os atrasos FIRST em base_atrasos.json e depois processa ciclos de 3x (Art. 219, Inciso I)
  const handleBatchRegisterAtrasos = async (
    targetStudents: Student[],
    date: string,
    observacao?: string
  ): Promise<{ savedCount: number; autoOccurrenceStudents: string[] }> => {
    const eligibleStudents = targetStudents.filter(
      (s) => s.status !== 'Transferido'
    );
    if (!session || !driveCtx || eligibleStudents.length === 0) {
      return { savedCount: 0, autoOccurrenceStudents: [] };
    }

    const byTurno: Record<Turno, Student[]> = {
      Matutino: eligibleStudents.filter((s) => s.turno === 'Matutino'),
      Integral: eligibleStudents.filter((s) => s.turno === 'Integral'),
    };

    let totalSavedCount = 0;
    const autoOccurrenceStudents: string[] = [];

    for (const targetTurno of ['Matutino', 'Integral'] as Turno[]) {
      const list = byTurno[targetTurno];
      if (list.length === 0) continue;

      const shiftKey = `${anoLetivo}_${targetTurno}`;
      const shiftIds = driveCtx.shiftIds[shiftKey];
      if (!shiftIds) continue;

      const bundle = shiftBundles[shiftKey] || currentBundle;
      const now = new Date().toISOString();

      const newDelays: AtrasoRecord[] = list.map((student) => ({
        atraso_id: generateUuid(),
        student_id: student.student_id,
        student_name: student.nome_completo,
        turma: student.turma,
        turno: student.turno,
        ano_letivo: anoLetivo,
        data: date,
        observacao,
        registrado_por: userDisplayName,
        created_at: now,
      }));

      // ETAPA 1: Salvar imediatamente TODAS as datas de atraso em base_atrasos.json (nunca reverter)
      const savedAtrasos = [...bundle.atrasos, ...newDelays];
      try {
        await saveAtrasosJson(session.accessToken, shiftIds, savedAtrasos);
        totalSavedCount += newDelays.length;
        setShiftBundles((prev) => ({
          ...prev,
          [shiftKey]: { ...bundle, atrasos: savedAtrasos },
        }));
      } catch (err) {
        handleApiError(err);
        throw err;
      }

      // ETAPA 2: Avaliar cada estudante selecionado e gerar ocorrência Art. 219, Inciso I para quem atingir múltiplos de `atrasoThreshold`
      let workingAtrasos = savedAtrasos;
      const newOccurrences: Occurrence[] = [];
      const studentsNeedingDocSync = new Map<string, Student>();

      for (const student of list) {
        let unconverted = workingAtrasos
          .filter(
            (a) => a.student_id === student.student_id && !a.convertido_em_ocorrencia_id
          )
          .sort((a, b) => a.data.localeCompare(b.data));

        while (unconverted.length >= atrasoThreshold) {
          const batchDelays = unconverted.slice(0, atrasoThreshold);
          const convertedIds = new Set(batchDelays.map((d) => d.atraso_id));
          const formattedDates = batchDelays.map((d) => formatDateBr(d.data)).join(', ');
          const newOccurrenceId = generateUuid();

          const autoOcc: Occurrence = {
            occurrence_id: newOccurrenceId,
            student_id: student.student_id,
            ano_letivo: anoLetivo,
            turno: student.turno,
            turma: student.turma,
            data: date,
            classificacao: 'LEVE',
            artigo: 'Art. 219',
            inciso: 'I',
            texto_regimento: 'chegar atrasado às aulas;',
            relato: `Acúmulo de ${atrasoThreshold} atrasos registrados nas datas: ${formattedDates}.`,
            medida_aplicada:
              'Advertência verbal e registro em instrumento próprio da unidade escolar (Art. 221, I e II).',
            responsavel_registro: userDisplayName,
            created_at: now,
            updated_at: now,
          };

          newOccurrences.push(autoOcc);
          workingAtrasos = workingAtrasos.map((a) =>
            convertedIds.has(a.atraso_id)
              ? { ...a, convertido_em_ocorrencia_id: newOccurrenceId }
              : a
          );
          unconverted = unconverted.slice(atrasoThreshold);
          studentsNeedingDocSync.set(student.student_id, student);
          if (!autoOccurrenceStudents.includes(student.nome_completo)) {
            autoOccurrenceStudents.push(student.nome_completo);
          }
        }
      }

      if (newOccurrences.length === 0) continue;

      const nextOccurrences = [...bundle.occurrences, ...newOccurrences];
      try {
        await saveOccurrencesJson(session.accessToken, shiftIds, nextOccurrences);
        await saveAtrasosJson(session.accessToken, shiftIds, workingAtrasos);
        setShiftBundles((prev) => ({
          ...prev,
          [shiftKey]: {
            ...bundle,
            occurrences: nextOccurrences,
            atrasos: workingAtrasos,
          },
        }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Falha externa';
        if (msg === 'AUTH_EXPIRED') {
          handleApiError(err);
        } else {
          showToast(
            'error',
            `Os atrasos foram salvos em base_atrasos.json, mas houve falha ao gerar ocorrências automáticas: ${msg}`
          );
        }
        continue;
      }

      // ETAPA 3: Sincronizar Google Doc dos estudantes com nova ocorrência Art. 219 I
      let nextStudents = bundle.students;
      let studentsModified = false;
      const docErrors: string[] = [];

      for (const st of studentsNeedingDocSync.values()) {
        try {
          const updatedStudent = await syncDocForStudent(
            st,
            nextOccurrences,
            st.turno,
            bundle.auditLogs
          );
          nextStudents = nextStudents.map((s) =>
            s.student_id === updatedStudent.student_id ? updatedStudent : s
          );
          studentsModified = true;
          if (dossierStudent?.student_id === updatedStudent.student_id) {
            setDossierStudent(updatedStudent);
          }
        } catch (docErr) {
          const msg =
            docErr instanceof Error ? docErr.message : 'Falha na sincronização';
          if (msg === 'AUTH_EXPIRED') {
            handleApiError(docErr);
            return { savedCount: totalSavedCount, autoOccurrenceStudents };
          }
          docErrors.push(`${st.nome_completo}: ${msg}`);
        }
      }

      if (studentsModified) {
        try {
          await saveStudentsJson(session.accessToken, shiftIds, nextStudents);
          setShiftBundles((prev) => ({
            ...prev,
            [shiftKey]: {
              ...bundle,
              students: nextStudents,
              occurrences: nextOccurrences,
              atrasos: workingAtrasos,
            },
          }));
        } catch (saveErr) {
          handleApiError(saveErr);
        }
      }

      if (docErrors.length > 0) {
        showToast(
          'error',
          `Atrasos e ocorrências salvos, porém houve falha ao sincronizar Google Doc de: ${docErrors.join('; ')}`
        );
      }
    }

    await appendSystemAudit({
      actionType: 'REGISTRO_ATRASO',
      description: `Registro de atraso em ${formatDateBr(date)} para ${totalSavedCount} estudante(s): ${eligibleStudents
        .slice(0, 6)
        .map((s) => s.nome_completo)
        .join(', ')}${eligibleStudents.length > 6 ? '...' : ''}.${
        autoOccurrenceStudents.length > 0
          ? ` Ocorrência Art. 219 (${atrasoThreshold} atrasos) gerada para: ${autoOccurrenceStudents.join(', ')}.`
          : ''
      }`,
      studentName: eligibleStudents.length === 1 ? eligibleStudents[0].nome_completo : undefined,
      turma: eligibleStudents.length === 1 ? eligibleStudents[0].turma : undefined,
    });

    if (autoOccurrenceStudents.length > 0) {
      showToast(
        'success',
        `${totalSavedCount} atraso(s) salvos em ${formatDateBr(date)}. Ocorrência Art. 219 (Inciso I) gerada para: ${autoOccurrenceStudents.join(', ')}.`
      );
    } else {
      showToast(
        'success',
        `${totalSavedCount} atraso(s) registrado(s) em lote para ${formatDateBr(date)}.`
      );
    }

    return { savedCount: totalSavedCount, autoOccurrenceStudents };
  };

  const handleDeleteAtraso = async (atraso: AtrasoRecord) => {
    if (!session || !driveCtx) return;
    const shiftKey = `${anoLetivo}_${atraso.turno}`;
    const shiftIds = driveCtx.shiftIds[shiftKey];
    if (!shiftIds) return;

    try {
      const bundle = shiftBundles[shiftKey] || currentBundle;
      const nextAtrasos = bundle.atrasos.filter((a) => a.atraso_id !== atraso.atraso_id);
      await saveAtrasosJson(session.accessToken, shiftIds, nextAtrasos);
      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: { ...bundle, atrasos: nextAtrasos },
      }));
      await appendSystemAudit({
        actionType: 'REGISTRO_ATRASO',
        description: `Registro de atraso removido (data ${formatDateBr(atraso.data)}).`,
        studentName: atraso.student_name,
        turma: atraso.turma,
        targetTurno: atraso.turno,
      });
      showToast('success', 'Registro de atraso removido.');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleOpenDossierById = useCallback(
    (studentId: string) => {
      const found =
        currentBundle.students.find((s) => s.student_id === studentId) ||
        matutinoBundle.students.find((s) => s.student_id === studentId) ||
        integralBundle.students.find((s) => s.student_id === studentId);
      if (found) {
        void handleOpenDossier(found);
      } else {
        showToast(
          'error',
          'Estudante não localizado no turno atual. Troque o turno (Matutino/Integral) no topo se necessário.'
        );
      }
    },
    [
      currentBundle.students,
      matutinoBundle.students,
      integralBundle.students,
      handleOpenDossier,
      showToast,
    ]
  );

  const handleCreateYear = async (year: string) => {
    if (!session || !driveCtx || !config) return;
    try {
      const nextYears = Array.from(new Set([...config.years, year])).sort();
      const nextConfig: SystemConfig = { ...config, years: nextYears };
      await saveSystemConfig(session.accessToken, driveCtx.configFileId, nextConfig);
      await loadYearShiftData(session.accessToken, driveCtx, year, 'Matutino');
      await loadYearShiftData(session.accessToken, driveCtx, year, 'Integral');
      setConfig(nextConfig);
      setAnoLetivo(year);
      await appendSystemAudit({
        actionType: 'PERMISSOES_ANO_LETIVO',
        description: `Novo ano letivo ${year} criado e ativado no Google Drive.`,
        targetYear: year,
      });
      showToast('success', `Ano letivo ${year} criado no Google Drive.`);
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleDeleteYear = async (year: string) => {
    if (!session || !driveCtx || !config) return;
    try {
      const folderId = driveCtx.yearFolderIds[year];
      if (folderId) {
        await trashFolder(session.accessToken, folderId);
      }
      const nextYears = config.years.filter((y) => y !== year);
      const nextConfig: SystemConfig = { ...config, years: nextYears };
      await saveSystemConfig(session.accessToken, driveCtx.configFileId, nextConfig);
      setConfig(nextConfig);

      if (anoLetivo === year && nextYears[0]) {
        await handleChangeAno(nextYears[0]);
      }
      await appendSystemAudit({
        actionType: 'PERMISSOES_ANO_LETIVO',
        description: `Ano letivo ${year} removido da pasta central do Google Drive.`,
        targetYear: year,
      });
      showToast('success', `Ano letivo ${year} removido com segurança.`);
    } catch (err) {
      handleApiError(err);
    }
  };

  const isAdmin = userRole === 'ADMIN';
  const canAccessHub = isAdmin || permissions.acessarHub;
  const canAccessOcorrencias =
    isAdmin || permissions.visualizarOcorrencias || permissions.registrarOcorrencias;
  const canAccessConvocacoes = isAdmin || permissions.gerenciarConvocacoes;
  const canAccessAtrasos = isAdmin || permissions.registrarAtrasos;
  const canAccessAlertas =
    isAdmin ||
    permissions.acessarCentralAlertas ||
    permissions.resetarAlertas ||
    permissions.encaminharConselhoTutelar;
  const canAccessEstatisticas = isAdmin || permissions.visualizarEstatisticas;
  const canAccessCarometro = isAdmin || permissions.visualizarCarometro;
  const canAccessRegimento = isAdmin || permissions.visualizarRegimento;
  const canAccessCalendario =
    isAdmin || permissions.visualizarCalendario || permissions.gerenciarCalendario;
  const canAccessArmarios =
    isAdmin || permissions.visualizarArmarios || permissions.gerenciarArmarios;
  const canAccessEstudantes =
    isAdmin ||
    permissions.acessarEstudantes ||
    permissions.visualizarAcompanhamentoSetorial ||
    permissions.gerenciarAcompanhamentoSetorial;
  const canAccessAdmin = isAdmin || permissions.acessarAdministracao;

  useEffect(() => {
    if (!hasSelectedShift || !isAuthorized || activeModule !== 'armarios') {
      lockersAutoLoadYearRef.current = null;
      return;
    }
    if (
      lockersAutoLoadYearRef.current === anoLetivo ||
      (shiftBundles[`${anoLetivo}_Matutino`] &&
        shiftBundles[`${anoLetivo}_Integral`]) ||
      isLoadingAmbos
    ) {
      return;
    }
    lockersAutoLoadYearRef.current = anoLetivo;
    void handleLoadBothShifts();
  }, [hasSelectedShift, isAuthorized, activeModule, anoLetivo, shiftBundles, isLoadingAmbos]);

  useEffect(() => {
    if (!hasSelectedShift || !isAuthorized) return;
    const allowedMap: Record<ActiveModule, boolean> = {
      hub: canAccessHub,
      ocorrencias: canAccessOcorrencias,
      convocacoes: canAccessConvocacoes,
      atrasos: canAccessAtrasos,
      alertas: canAccessAlertas,
      estatisticas: canAccessEstatisticas,
      carometro: canAccessCarometro,
      regimento: canAccessRegimento,
      calendario: canAccessCalendario,
      espacos: true,
      armarios: canAccessArmarios,
      estudantes: canAccessEstudantes,
      admin: canAccessAdmin,
    };
    if (!allowedMap[activeModule]) {
      const order: ActiveModule[] = [
        'hub',
        'ocorrencias',
        'convocacoes',
        'atrasos',
        'alertas',
        'estudantes',
        'carometro',
        'estatisticas',
        'regimento',
        'calendario',
        'espacos',
        'armarios',
        'admin',
      ];
      const fallback = order.find((m) => allowedMap[m]) || 'espacos';
      setActiveModule(fallback);
    }
  }, [
    hasSelectedShift,
    isAuthorized,
    activeModule,
    canAccessHub,
    canAccessOcorrencias,
    canAccessConvocacoes,
    canAccessAtrasos,
    canAccessAlertas,
    canAccessEstatisticas,
    canAccessCarometro,
    canAccessRegimento,
    canAccessCalendario,
    canAccessArmarios,
    canAccessEstudantes,
    canAccessAdmin,
  ]);

  // ============================================================================
  // RENDER
  // ============================================================================
  if (needsAuth || !session) {
    return (
      <LoginScreen
        isLoggingIn={isLoggingIn}
        errorMessage={authError}
        onLogin={handleLogin}
      />
    );
  }

  if (workspaceError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] p-6 text-center">
        <div className="max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-8 shadow-sm">
          <div className="flex items-center justify-center gap-3">
            <img
              src="/images/logo-silva-mello.png"
              alt="Brasão EEEM Dr. Silva Mello"
              className="h-16 w-16 object-contain"
            />
            <img
              src="/images/logo-escola-do-futuro.png"
              alt="Selo Programa Escola do Futuro"
              className="h-14 w-14 object-contain"
            />
          </div>
          <h1 className="mt-4 font-display text-xl font-bold text-[#1C2F57]">
            {workspaceError.isAccessDenied
              ? 'Compartilhamento Necessário no Google Drive'
              : 'Não foi possível conectar à pasta central'}
          </h1>
          <div
            role="alert"
            className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium leading-relaxed text-[#92400E]"
          >
            {workspaceError.message}
          </div>
          <p className="mt-3 text-xs text-[#475569]">
            Conta autenticada: <strong className="text-[#0F172A]">{session.email}</strong>
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => initializeWorkspace(session)}
              disabled={isSyncing}
              className="rounded-lg bg-[#1C2F57] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-60"
            >
              {isSyncing ? 'Verificando acesso...' : 'Tentar novamente'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-[#E2E8F0] bg-white px-5 py-2.5 text-xs font-semibold text-[#475569] hover:bg-slate-50"
            >
              Sair e trocar de conta
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!config || !driveCtx) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] p-6 text-center">
        <div className="flex items-center gap-3">
          <img
            src="/images/logo-silva-mello.png"
            alt="Brasão EEEM Dr. Silva Mello"
            className="h-20 w-20 object-contain"
          />
          <img
            src="/images/logo-escola-do-futuro.png"
            alt="Selo Programa Escola do Futuro"
            className="h-16 w-16 object-contain"
          />
        </div>
        <h1 className="mt-4 font-display text-lg font-bold text-[#1C2F57]">
          Conectando à Pasta Central do Google Drive...
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          Verificando acesso à pasta compartilhada institucional
        </p>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] p-6 text-center">
        <div className="max-w-md rounded-xl border border-[#E2E8F0] bg-white p-8 shadow-sm">
          <img
            src="/images/logo-silva-mello.png"
            alt="Brasão EEEM Dr. Silva Mello"
            className="mx-auto h-16 w-16 object-contain"
          />
          <h1 className="mt-4 font-display text-xl font-bold text-[#1C2F57]">
            Acesso Restrito à Equipe Autorizada
          </h1>
          <p className="mt-2 text-sm text-[#475569]">
            O e-mail <strong className="text-[#0F172A]">{session.email}</strong>{' '}
            não está listado nas permissões de <em>config_sistema.json</em>.
            Solicite habilitação à direção/administração escolar.
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-6 rounded-lg bg-[#1C2F57] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#142240]"
          >
            Sair e trocar de conta
          </button>
        </div>
      </div>
    );
  }

  // Seleção imediata de turno após login na mesma tela central
  if (!hasSelectedShift) {
    return (
      <LoginScreen
        isLoggingIn={false}
        errorMessage={authError}
        onLogin={handleLogin}
        authenticatedUser={{
          displayName: userDisplayName,
          email: session.email,
        }}
        selectingShift={selectingShift}
        onSelectShift={handleSelectShiftAfterLogin}
        onSwitchAccount={handleLogout}
      />
    );
  }

  const configuredSpaces =
    config.espacosAlternativos && config.espacosAlternativos.length > 0
      ? config.espacosAlternativos
      : DEFAULT_SPACES;

  return (
    <AppShell
      activeModule={activeModule}
      onSelectModule={setActiveModule}
      anoLetivo={anoLetivo}
      turno={turno}
      onChangeTurno={handleChangeTurno}
      alertCount={activeAlertCount}
      overdueConvocacoesCount={overdueConvocacoesCount}
      userEmail={session.email}
      userName={userDisplayName}
      userRole={userRole}
      permissions={permissions}
      isSyncing={isSyncing}
      onRefreshDrive={handleRefreshDrive}
      onLogout={handleLogout}
    >
      {toast && (
        <div
          role="status"
          className={`no-print mb-5 rounded-xl border px-4 py-3 text-xs font-medium ${
            toast.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-[#DC2626]'
          }`}
        >
          {toast.message}
        </div>
      )}

      {activeModule === 'hub' && canAccessHub && (
        <HubHome
          anoLetivo={anoLetivo}
          turno={turno}
          students={currentBundle.students}
          occurrences={currentBundle.occurrences}
          atrasosCount={currentBundle.atrasos.length}
          overdueConvocacoesCount={overdueConvocacoesCount}
          alertCount={activeAlertCount}
          alertThreshold={alertThreshold}
          userRole={userRole}
          permissions={permissions}
          lockersSummary={lockersSummary}
          onSelectModule={setActiveModule}
        />
      )}

      {activeModule === 'ocorrencias' && canAccessOcorrencias && (
        <OccurrencesModule
          anoLetivo={anoLetivo}
          turno={turno}
          onChangeTurno={handleChangeTurno}
          students={currentBundle.students}
          occurrences={currentBundle.occurrences}
          auditLogs={currentBundle.auditLogs}
          alertThreshold={alertThreshold}
          userDisplayName={userDisplayName}
          userRole={userRole}
          permissions={permissions}
          getEffectiveAlertCount={getEffectiveAlertCount}
          onSaveOccurrence={handleSaveOccurrence}
          onDeleteOccurrence={handleDeleteOccurrence}
          onResetStudentAlert={handleResetStudentAlert}
          onOpenDossier={handleOpenDossier}
        />
      )}

      {activeModule === 'convocacoes' && canAccessConvocacoes && (
        <ConvocacoesModule
          anoLetivo={anoLetivo}
          activeTurno={turno}
          students={currentBundle.students}
          convocacoes={convocacoes}
          userDisplayName={userDisplayName}
          userRole={userRole}
          permissions={permissions}
          preselectedStudentId={preselectedConvocacaoStudentId}
          onConsumePreselectedStudent={() => setPreselectedConvocacaoStudentId(null)}
          onSaveConvocacoes={handleSaveConvocacoes}
          onConcludeConvocacao={handleConcludeConvocacao}
          onForwardToConselhoTutelar={handleForwardConvocacaoToConselhoTutelar}
          onToggleConvocacaoAssinaturaMaiorIdade={handleToggleConvocacaoAssinaturaMaiorIdade}
          onOpenDossierById={handleOpenDossierById}
        />
      )}

      {activeModule === 'atrasos' && canAccessAtrasos && (
        <AtrasosModule
          anoLetivo={anoLetivo}
          turno={turno}
          onChangeTurno={handleChangeTurno}
          accessToken={session.accessToken}
          students={currentBundle.students}
          atrasos={currentBundle.atrasos}
          atrasoThreshold={atrasoThreshold}
          userRole={userRole}
          permissions={permissions}
          onBatchRegisterAtrasos={handleBatchRegisterAtrasos}
          onDeleteAtraso={handleDeleteAtraso}
          onOpenDossier={handleOpenDossier}
        />
      )}

      {activeModule === 'alertas' && canAccessAlertas && (
        <AlertsCenterModule
          anoLetivo={anoLetivo}
          turno={turno}
          accessToken={session.accessToken}
          students={currentBundle.students}
          occurrences={currentBundle.occurrences}
          auditLogs={currentBundle.auditLogs}
          convocacoes={convocacoes}
          alertThreshold={alertThreshold}
          userDisplayName={userDisplayName}
          userRole={userRole}
          permissions={permissions}
          getEffectiveAlertCount={getEffectiveAlertCount}
          onResolveAlert={handleResolveAlert}
          onForwardToConselhoTutelar={handleForwardAlertToConselhoTutelar}
          onRedirectToConvocacoes={handleRedirectToConvocacoes}
          onOpenDossier={handleOpenDossier}
        />
      )}

      {activeModule === 'carometro' && canAccessCarometro && (
        <CarometroModule
          anoLetivo={anoLetivo}
          turno={turno}
          onChangeTurno={handleChangeTurno}
          accessToken={session.accessToken}
          students={currentBundle.students}
          alertThreshold={alertThreshold}
          userRole={userRole}
          permissions={permissions}
          getEffectiveAlertCount={getEffectiveAlertCount}
          onUploadCarometroPhotos={handleUploadCarometroPhotos}
          onOpenDossier={handleOpenDossier}
        />
      )}

      {activeModule === 'estatisticas' && canAccessEstatisticas && (
        <StatisticsModule
          anoLetivo={anoLetivo}
          activeTurno={turno}
          matutinoStudents={matutinoBundle.students}
          matutinoOccurrences={matutinoBundle.occurrences}
          matutinoAuditLogs={matutinoBundle.auditLogs}
          integralStudents={integralBundle.students}
          integralOccurrences={integralBundle.occurrences}
          integralAuditLogs={integralBundle.auditLogs}
          convocacoes={convocacoes}
          isLoadingAmbos={isLoadingAmbos}
          onLoadBothShifts={handleLoadBothShifts}
          alertThreshold={alertThreshold}
          userRole={userRole}
          permissions={permissions}
          onOpenDossier={handleOpenDossier}
        />
      )}

      {activeModule === 'regimento' && canAccessRegimento && <RegimentoModule />}

      {activeModule === 'calendario' && canAccessCalendario && (
        <CalendarModule
          anoLetivo={anoLetivo}
          activeTurno={turno}
          events={config.calendarEvents}
          userDisplayName={userDisplayName}
          userRole={userRole}
          permissions={permissions}
          onSaveEvents={handleSaveCalendarEvents}
        />
      )}

      {activeModule === 'espacos' && (
        <SpacesBookingModule
          spaces={configuredSpaces}
          reservations={reservations}
          activeTurno={turno}
          userEmail={session.email}
          userDisplayName={userDisplayName}
          userRole={userRole}
          permissions={permissions}
          onSaveReservations={handleSaveReservations}
        />
      )}

      {activeModule === 'armarios' && canAccessArmarios && (
        <LockersModule
          anoLetivo={anoLetivo}
          turno={turno}
          students={allStudents}
          isLoadingStudents={isLoadingAmbos}
          lockersData={lockersData}
          userDisplayName={userDisplayName}
          userRole={userRole}
          permissions={permissions}
          onSaveLockersData={handleSaveLockersData}
          onOpenDossierById={handleOpenDossierById}
        />
      )}

      {activeModule === 'estudantes' && canAccessEstudantes && (
        <StudentsManagerModule
          anoLetivo={anoLetivo}
          turno={turno}
          onChangeTurno={handleChangeTurno}
          accessToken={session.accessToken}
          students={currentBundle.students}
          matutinoStudents={matutinoBundle.students}
          integralStudents={integralBundle.students}
          onEnsureBothShiftsLoaded={handleLoadBothShifts}
          userRole={userRole}
          permissions={permissions}
          onSaveStudent={handleSaveStudent}
          onInternalTransfer={handleInternalTransferStudent}
          onExternalTransfer={handleExternalTransferStudent}
          onUpdateAcompanhamentos={handleUpdateStudentAcompanhamentos}
          onBatchTagAee={handleBatchTagAee}
          onBatchSaveStudentsJson={handleBatchSaveStudentsJson}
          onSyncStudentsBatch={handleSyncStudentsBatch}
          onDeleteStudent={handleDeleteStudent}
          onOpenDossier={handleOpenDossier}
        />
      )}

      {activeModule === 'admin' && canAccessAdmin && (
        <AdminPanelModule
          config={config}
          currentAdminEmail={session.email}
          anoLetivo={anoLetivo}
          auditLogs={currentBundle.auditLogs}
          systemAuditLogs={systemAuditLogs}
          onChangeAno={handleChangeAno}
          onSaveConfig={handleSaveConfig}
          onCreateYear={handleCreateYear}
          onDeleteYear={handleDeleteYear}
        />
      )}

      <StudentDossierModal
        student={dossierStudent}
        accessToken={session.accessToken}
        occurrences={
          dossierStudent
            ? (shiftBundles[`${anoLetivo}_${dossierStudent.turno}`]?.occurrences ??
              currentBundle.occurrences)
            : currentBundle.occurrences
        }
        auditLogs={
          dossierStudent
            ? (shiftBundles[`${anoLetivo}_${dossierStudent.turno}`]?.auditLogs ??
              currentBundle.auditLogs)
            : currentBundle.auditLogs
        }
        convocacoes={convocacoes}
        anoLetivo={anoLetivo}
        alertThreshold={alertThreshold}
        effectiveCount={
          dossierStudent ? getEffectiveAlertCount(dossierStudent.student_id) : 0
        }
        isSyncingDoc={isSyncingDoc}
        canViewAcompanhamentos={
          userRole === 'ADMIN' ||
          permissions.visualizarAcompanhamentoSetorial ||
          permissions.gerenciarAcompanhamentoSetorial
        }
        canEditOccurrences={
          userRole === 'ADMIN' || permissions.registrarOcorrencias
        }
        canManageConvocacoes={
          userRole === 'ADMIN' || permissions.gerenciarConvocacoes
        }
        onSyncDoc={handleManualDocSync}
        onSaveHistoryAnoAnterior={handleSaveHistoryAnoAnterior}
        onUpdateOccurrence={(occ) => handleSaveOccurrence(occ, true)}
        onConcludeConvocacao={handleConcludeConvocacaoFromDossier}
        onAddTermoCienciaDoc={handleAddTermoCienciaDoc}
        onToggleConvocacaoAssinaturaMaiorIdade={handleToggleConvocacaoAssinaturaMaiorIdade}
        onSavePedagogicoComunicado={handleSavePedagogicoComunicado}
        onAddPatrulhaEscolarRegistro={handleAddPatrulhaEscolarRegistro}
        onRemovePatrulhaEscolarRegistro={handleRemovePatrulhaEscolarRegistro}
        onOpenResetAlert={() => {
          setDossierStudent(null);
          setActiveModule('alertas');
        }}
        onClose={() => setDossierStudent(null)}
      />
    </AppShell>
  );
}
