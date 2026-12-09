import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Occurrence,
  SpaceReservation,
  Student,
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
  loadSpaceReservations,
  loadYearShiftData,
  saveAtrasosJson,
  saveAuditLogsJson,
  saveConvocacoes,
  saveOccurrencesJson,
  saveSpaceReservations,
  saveStudentsJson,
  saveSystemConfig,
  trashFolder,
  uploadImageToDrive,
} from './lib/google-drive';
import { syncStudentGoogleDoc } from './lib/google-docs';
import { computeNextCoveredCycleCount, getCyclicAlertMetrics } from './lib/alerts';
import { formatDateBr, generateUuid } from './lib/normalizers';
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

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [driveCtx, setDriveCtx] = useState<DriveWorkspaceContext | null>(null);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [reservations, setReservations] = useState<SpaceReservation[]>([]);
  const [convocacoes, setConvocacoes] = useState<ConvocacaoRecord[]>([]);
  const [anoLetivo, setAnoLetivo] = useState<string>('2026');
  const [turno, setTurno] = useState<Turno>('Matutino');
  const [activeModule, setActiveModule] = useState<ActiveModule>('hub');

  const [shiftBundles, setShiftBundles] = useState<Record<string, ShiftDataBundle>>({});
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isLoadingAmbos, setIsLoadingAmbos] = useState<boolean>(false);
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

        const [, loadedReservations, loadedConvocacoes] = await Promise.all([
          loadShiftIntoState(
            authSession.accessToken,
            context,
            preferredYear,
            'Matutino'
          ),
          loadSpaceReservations(authSession.accessToken, context),
          loadConvocacoes(authSession.accessToken, context),
        ]);
        setReservations(loadedReservations);
        setConvocacoes(loadedConvocacoes);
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
    [loadShiftIntoState, handleApiError]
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
      }
    );
    return () => unsub();
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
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

  const handleLogout = async () => {
    await logout();
    setSession(null);
    setDriveCtx(null);
    setConfig(null);
    setWorkspaceError(null);
    setReservations([]);
    setConvocacoes([]);
    setShiftBundles({});
    setDossierStudent(null);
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

  // Troca de Ano Letivo ou Turno
  const handleChangeAno = async (nextYear: string) => {
    setAnoLetivo(nextYear);
    if (!session || !driveCtx) return;
    setIsSyncing(true);
    try {
      await loadShiftIntoState(session.accessToken, driveCtx, nextYear, turno);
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
      const [, loadedReservations, loadedConvocacoes] = await Promise.all([
        loadShiftIntoState(session.accessToken, driveCtx, anoLetivo, turno),
        loadSpaceReservations(session.accessToken, driveCtx),
        loadConvocacoes(session.accessToken, driveCtx),
      ]);
      setReservations(loadedReservations);
      setConvocacoes(loadedConvocacoes);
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
      if (
        c.status === 'CONCLUIDA' ||
        c.status === 'ENCAMINHADA_CONSELHO_TUTELAR' ||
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
  }, [convocacoes]);

  const alertThreshold = config?.alertThreshold ?? 6;

  // Contagem efetiva cíclica de ocorrências (ex.: limiar 2 -> 2ª, concluído -> próximo alerta na 4ª, 6ª...)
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
      (s) => getEffectiveAlertCount(s.student_id) >= alertThreshold
    ).length;
  }, [currentBundle.students, getEffectiveAlertCount, alertThreshold]);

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
    const shiftIds = driveCtx.shiftIds[currentKey];
    if (!shiftIds) return;

    try {
      const nextOccurrences = isEdit
        ? currentBundle.occurrences.map((item) =>
            item.occurrence_id === occ.occurrence_id ? occ : item
          )
        : [...currentBundle.occurrences, occ];

      await saveOccurrencesJson(session.accessToken, shiftIds, nextOccurrences);

      let nextStudents = currentBundle.students;
      const targetStudent = currentBundle.students.find(
        (s) => s.student_id === occ.student_id
      );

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
        if (dossierStudent?.student_id === updatedStudent.student_id) {
          setDossierStudent(updatedStudent);
        }
      }

      setShiftBundles((prev) => ({
        ...prev,
        [currentKey]: {
          ...currentBundle,
          students: nextStudents,
          occurrences: nextOccurrences,
        },
      }));

      showToast(
        'success',
        'Ocorrência salva e Google Doc do estudante sincronizado.'
      );
    } catch (err) {
      handleApiError(err);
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
          metrics.totalOccurrences,
          metrics.coveredOccurrences,
          alertThreshold
        ),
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
              metrics.totalOccurrences,
              metrics.coveredOccurrences,
              alertThreshold
            )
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
          metrics.totalOccurrences,
          metrics.coveredOccurrences,
          alertThreshold
        ),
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
      if (metrics.effectiveCount < alertThreshold) return;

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
          metrics.totalOccurrences,
          metrics.coveredOccurrences,
          alertThreshold
        ),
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
      showToast(
        'success',
        `Atendimento concluído e alerta ativo de ${record.student_name} encerrado.`
      );
    } catch (err) {
      handleApiError(err);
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
          metrics.totalOccurrences,
          metrics.coveredOccurrences,
          alertThreshold
        ),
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

  const handleSaveStudent = async (
    student: Student,
    previousStudent?: Student,
    syncDoc = true
  ) => {
    if (!session || !driveCtx) return;

    try {
      // Caso de transferência de turno (Matutino <-> Integral)
      if (previousStudent && previousStudent.turno !== student.turno) {
        const oldKey = `${anoLetivo}_${previousStudent.turno}`;
        const newKey = `${anoLetivo}_${student.turno}`;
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

        const nextOldStudents = oldData.students.filter(
          (s) => s.student_id !== student.student_id
        );
        await saveStudentsJson(
          session.accessToken,
          oldData.shiftIds,
          nextOldStudents
        );

        let finalStudent = student;
        if (syncDoc) {
          finalStudent = await syncDocForStudent(
            student,
            newData.occurrences,
            student.turno,
            newData.auditLogs
          );
        }
        const nextNewStudents = [...newData.students, finalStudent];
        await saveStudentsJson(
          session.accessToken,
          newData.shiftIds,
          nextNewStudents
        );

        setShiftBundles((prev) => ({
          ...prev,
          [oldKey]: { ...oldData, students: nextOldStudents },
          [newKey]: { ...newData, students: nextNewStudents },
        }));
        showToast(
          'success',
          `Estudante transferido para o turno ${student.turno} (${student.turma}).`
        );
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
      showToast('success', 'Configuração institucional salva no Google Drive.');
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleSaveCalendarEvents = async (nextEvents: CalendarEvent[]) => {
    if (!config) return;
    await handleSaveConfig({ ...config, calendarEvents: nextEvents });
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

  const handleSaveConvocacoes = async (nextConvocacoes: ConvocacaoRecord[]) => {
    if (!session || !driveCtx) return;
    try {
      await saveConvocacoes(session.accessToken, driveCtx, nextConvocacoes);
      setConvocacoes(nextConvocacoes);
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
      showToast('success', 'Acompanhamento setorial atualizado (uso interno).');
    } catch (err) {
      handleApiError(err);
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

  // Registra atraso e aplica regra automática: a cada 3 atrasos não convertidos, gera ocorrência Art. 219 Inciso I
  // Regra crítica: a data do atraso (inclusive o 3º, 6º, 9º...) é sempre salva FIRST no JSON antes da ocorrência/Google Doc.
  const handleRegisterAtraso = async (
    student: Student,
    date: string,
    observacao?: string
  ): Promise<{ autoCreatedOccurrence: boolean }> => {
    if (!session || !driveCtx) return { autoCreatedOccurrence: false };
    const shiftKey = `${anoLetivo}_${student.turno}`;
    const shiftIds = driveCtx.shiftIds[shiftKey];
    if (!shiftIds) return { autoCreatedOccurrence: false };

    const bundle = shiftBundles[shiftKey] || currentBundle;
    const now = new Date().toISOString();
    const newDelay: AtrasoRecord = {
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
    };

    // ETAPA 1: Salvar imediatamente a data do atraso em base_atrasos.json (nunca reverter)
    const savedAtrasos = [...bundle.atrasos, newDelay];
    try {
      await saveAtrasosJson(session.accessToken, shiftIds, savedAtrasos);
      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: { ...bundle, atrasos: savedAtrasos },
      }));
    } catch (err) {
      handleApiError(err);
      throw err;
    }

    const unconvertedForStudent = savedAtrasos
      .filter((a) => a.student_id === student.student_id && !a.convertido_em_ocorrencia_id)
      .sort((a, b) => a.data.localeCompare(b.data));

    if (unconvertedForStudent.length < 3) {
      showToast(
        'success',
        `Atraso de ${student.nome_completo} (${formatDateBr(date)}) registrado (${unconvertedForStudent.length}/3).`
      );
      return { autoCreatedOccurrence: false };
    }

    // ETAPA 2: Disparar ocorrência automática (Art. 219 — Inciso I) de forma isolada
    const threeDelays = unconvertedForStudent.slice(0, 3);
    const convertedIds = new Set(threeDelays.map((d) => d.atraso_id));
    const formattedDates = threeDelays.map((d) => formatDateBr(d.data)).join(', ');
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
      relato: `Acúmulo de 3 atrasos registrados nas datas: ${formattedDates}.`,
      medida_aplicada:
        'Advertência verbal e registro em instrumento próprio da unidade escolar (Art. 221, I e II).',
      responsavel_registro: userDisplayName,
      created_at: now,
      updated_at: now,
    };

    const nextOccurrences = [...bundle.occurrences, autoOcc];
    const convertedAtrasos = savedAtrasos.map((a) =>
      convertedIds.has(a.atraso_id)
        ? { ...a, convertido_em_ocorrencia_id: newOccurrenceId }
        : a
    );

    try {
      await saveOccurrencesJson(session.accessToken, shiftIds, nextOccurrences);
      await saveAtrasosJson(session.accessToken, shiftIds, convertedAtrasos);
      setShiftBundles((prev) => ({
        ...prev,
        [shiftKey]: {
          ...bundle,
          occurrences: nextOccurrences,
          atrasos: convertedAtrasos,
        },
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha externa';
      if (msg === 'AUTH_EXPIRED') {
        handleApiError(err);
      } else {
        showToast(
          'error',
          `A 3ª data de atraso foi salva com sucesso, mas houve falha ao gerar a ocorrência automática: ${msg}`
        );
      }
      return { autoCreatedOccurrence: false };
    }

    // ETAPA 3: Sincronizar Google Doc sem nunca perder o atraso nem a ocorrência já salvos
    try {
      const updatedStudent = await syncDocForStudent(
        student,
        nextOccurrences,
        student.turno,
        bundle.auditLogs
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
          occurrences: nextOccurrences,
          atrasos: convertedAtrasos,
        },
      }));
      if (dossierStudent?.student_id === updatedStudent.student_id) {
        setDossierStudent(updatedStudent);
      }
      showToast(
        'success',
        `3º atraso de ${student.nome_completo}: ocorrência gerada automaticamente (Art. 219, Inciso I) e Google Doc atualizado.`
      );
    } catch (docErr) {
      const msg = docErr instanceof Error ? docErr.message : 'Falha na sincronização';
      if (msg === 'AUTH_EXPIRED') {
        handleApiError(docErr);
      } else {
        showToast(
          'error',
          `3º atraso e ocorrência Art. 219 (Inciso I) salvos no Drive, mas houve falha ao sincronizar o Google Doc: ${msg}`
        );
      }
    }

    return { autoCreatedOccurrence: true };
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
      showToast('success', `Ano letivo ${year} removido com segurança.`);
    } catch (err) {
      handleApiError(err);
    }
  };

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

  const configuredSpaces =
    config.espacosAlternativos && config.espacosAlternativos.length > 0
      ? config.espacosAlternativos
      : DEFAULT_SPACES;

  const canAccessEstudantes =
    userRole === 'ADMIN' ||
    permissions.visualizarAcompanhamentoSetorial ||
    permissions.gerenciarAcompanhamentoSetorial;

  return (
    <AppShell
      activeModule={activeModule}
      onSelectModule={setActiveModule}
      anoLetivo={anoLetivo}
      availableYears={config.years}
      onChangeAno={handleChangeAno}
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

      {activeModule === 'hub' && (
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
          onSelectModule={setActiveModule}
        />
      )}

      {activeModule === 'ocorrencias' && (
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

      {activeModule === 'convocacoes' && (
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
          onOpenDossierById={handleOpenDossierById}
        />
      )}

      {activeModule === 'atrasos' && (
        <AtrasosModule
          anoLetivo={anoLetivo}
          turno={turno}
          onChangeTurno={handleChangeTurno}
          accessToken={session.accessToken}
          students={currentBundle.students}
          atrasos={currentBundle.atrasos}
          userRole={userRole}
          permissions={permissions}
          onRegisterAtraso={handleRegisterAtraso}
          onDeleteAtraso={handleDeleteAtraso}
          onOpenDossier={handleOpenDossier}
        />
      )}

      {activeModule === 'alertas' && (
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

      {activeModule === 'carometro' && (
        <CarometroModule
          anoLetivo={anoLetivo}
          turno={turno}
          onChangeTurno={handleChangeTurno}
          accessToken={session.accessToken}
          students={currentBundle.students}
          alertThreshold={alertThreshold}
          userRole={userRole}
          getEffectiveAlertCount={getEffectiveAlertCount}
          onUploadCarometroPhotos={handleUploadCarometroPhotos}
          onOpenDossier={handleOpenDossier}
        />
      )}

      {activeModule === 'estatisticas' && (
        <StatisticsModule
          anoLetivo={anoLetivo}
          availableYears={config.years}
          onChangeAno={handleChangeAno}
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

      {activeModule === 'regimento' && <RegimentoModule />}

      {activeModule === 'calendario' && (
        <CalendarModule
          anoLetivo={anoLetivo}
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

      {activeModule === 'armarios' && (
        <LockersModule
          anoLetivo={anoLetivo}
          turno={turno}
          students={currentBundle.students}
        />
      )}

      {activeModule === 'estudantes' && canAccessEstudantes && (
        <StudentsManagerModule
          anoLetivo={anoLetivo}
          turno={turno}
          accessToken={session.accessToken}
          students={currentBundle.students}
          userRole={userRole}
          permissions={permissions}
          onSaveStudent={handleSaveStudent}
          onUpdateAcompanhamentos={handleUpdateStudentAcompanhamentos}
          onBatchTagAee={handleBatchTagAee}
          onBatchSaveStudentsJson={handleBatchSaveStudentsJson}
          onSyncStudentsBatch={handleSyncStudentsBatch}
          onDeleteStudent={handleDeleteStudent}
          onOpenDossier={handleOpenDossier}
        />
      )}

      {activeModule === 'admin' && userRole === 'ADMIN' && (
        <AdminPanelModule
          config={config}
          currentAdminEmail={session.email}
          anoLetivo={anoLetivo}
          auditLogs={currentBundle.auditLogs}
          onSaveConfig={handleSaveConfig}
          onCreateYear={handleCreateYear}
          onDeleteYear={handleDeleteYear}
        />
      )}

      <StudentDossierModal
        student={dossierStudent}
        accessToken={session.accessToken}
        occurrences={currentBundle.occurrences}
        auditLogs={currentBundle.auditLogs}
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
        onSyncDoc={handleManualDocSync}
        onSaveHistoryAnoAnterior={handleSaveHistoryAnoAnterior}
        onOpenResetAlert={() => {
          setDossierStudent(null);
          setActiveModule('alertas');
        }}
        onClose={() => setDossierStudent(null)}
      />
    </AppShell>
  );
}
