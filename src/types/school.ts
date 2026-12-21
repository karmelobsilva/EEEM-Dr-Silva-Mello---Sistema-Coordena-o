export type Turno = 'Matutino' | 'Integral';

export type ClassificacaoOcorrencia = 'LEVE' | 'GRAVE' | 'INFRACIONAL' | 'RELATO';

export type UserRole = 'ADMIN' | 'USER';

export type AcompanhamentoSetorial = 'APOIE' | 'AEE' | 'PEDAGÓGICO';

export type ConvocacaoSetor = 'COORDENAÇÃO' | 'PEDAGÓGICO' | 'APIOE';

export type AgendaTurno = 'Matutino' | 'Vespertino' | 'Noturno';

export type ConvocacaoStatus =
  | 'PENDENTE'
  | 'AGENDADA'
  | 'CONCLUIDA'
  | 'NAO_COMPARECEU'
  | 'SEM_RETORNO'
  | 'ENCAMINHADA_CONSELHO_TUTELAR';

export interface UserPermissions {
  acessarHub: boolean;
  acessarEstudantes: boolean;
  visualizarAcompanhamentoSetorial: boolean;
  gerenciarAcompanhamentoSetorial: boolean;
  visualizarFichaIndividual: boolean;
  visualizarOcorrencias: boolean;
  registrarOcorrencias: boolean;
  registrarAtrasos: boolean;
  gerenciarConvocacoes: boolean;
  acessarCentralAlertas: boolean;
  resetarAlertas: boolean;
  encaminharConselhoTutelar: boolean;
  visualizarCalendario: boolean;
  gerenciarCalendario: boolean;
  visualizarEstatisticas: boolean;
  exportarRelatorios: boolean;
  visualizarRegimento: boolean;
  visualizarCarometro: boolean;
  pode_reservar_espacos: boolean;
  visualizarArmarios: boolean;
  gerenciarArmarios: boolean;
  acessarAdministracao: boolean;
}

export const DEFAULT_USER_PERMISSIONS: UserPermissions = {
  acessarHub: true,
  acessarEstudantes: false,
  visualizarAcompanhamentoSetorial: false,
  gerenciarAcompanhamentoSetorial: false,
  visualizarFichaIndividual: true,
  visualizarOcorrencias: true,
  registrarOcorrencias: false,
  registrarAtrasos: true,
  gerenciarConvocacoes: true,
  acessarCentralAlertas: true,
  resetarAlertas: false,
  encaminharConselhoTutelar: false,
  visualizarCalendario: true,
  gerenciarCalendario: false,
  visualizarEstatisticas: true,
  exportarRelatorios: true,
  visualizarRegimento: true,
  visualizarCarometro: true,
  pode_reservar_espacos: false,
  visualizarArmarios: true,
  gerenciarArmarios: false,
  acessarAdministracao: false,
};

export const FULL_ADMIN_PERMISSIONS: UserPermissions = {
  acessarHub: true,
  acessarEstudantes: true,
  visualizarAcompanhamentoSetorial: true,
  gerenciarAcompanhamentoSetorial: true,
  visualizarFichaIndividual: true,
  visualizarOcorrencias: true,
  registrarOcorrencias: true,
  registrarAtrasos: true,
  gerenciarConvocacoes: true,
  acessarCentralAlertas: true,
  resetarAlertas: true,
  encaminharConselhoTutelar: true,
  visualizarCalendario: true,
  gerenciarCalendario: true,
  visualizarEstatisticas: true,
  exportarRelatorios: true,
  visualizarRegimento: true,
  visualizarCarometro: true,
  pode_reservar_espacos: true,
  visualizarArmarios: true,
  gerenciarArmarios: true,
  acessarAdministracao: true,
};

export interface SystemUser {
  email: string;
  nome_exibicao: string;
  name?: string;
  permissions: UserPermissions;
  addedAt: string;
  addedBy: string;
}

export type CalendarEventCategory =
  | 'CONSELHO'
  | 'RECESSO'
  | 'LETIVO'
  | 'AVALIACAO'
  | 'REUNIAO'
  | 'FEIRA'
  | 'MOSTRA'
  | 'CULMINANCIA'
  | 'OUTROS';

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  category: CalendarEventCategory;
  turno: Turno | 'Ambos';
  description: string;
  anoLetivo: string;
  createdBy: string;
  source?: 'ESCOLA' | 'SEDU';
  seduOfficialId?: string;
  seriesId?: string;
}

export interface SpaceResource {
  id: string;
  nome: string;
  capacidade?: string;
  descricao?: string;
  ativo: boolean;
}

export interface SpaceReservation {
  id: string;
  spaceId: string;
  spaceName: string;
  date: string;
  turno: Turno;
  horario: string;
  responsavel: string;
  responsavelEmail: string;
  atividade: string;
  observacoes?: string;
  created_at: string;
  updated_at: string;
}

export type LockerSector =
  | 'Corredor 1'
  | 'Hall da Coordenação'
  | 'Corredor 2'
  | 'Corredor da Biblioteca';

export type LockerStatus = 'VAZIO' | 'OCUPADO' | 'MANUTENCAO';

export interface LockerBlock {
  id: string;
  nome: string;
  setor: LockerSector;
  numeroInicial: number;
  quantidade: 16;
  criadoPor: string;
  created_at: string;
}

export interface LockerRecord {
  id: string;
  blockId: string;
  numero: number;
  setor: LockerSector;
  status: LockerStatus;
  student_id?: string;
  student_name?: string;
  turma?: string;
  turno?: Turno;
  observacao?: string;
  assignedAt?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface LockersData {
  blocos: LockerBlock[];
  armarios: LockerRecord[];
  updatedAt: string;
}

export interface SystemConfig {
  admins: string[];
  adminProfiles?: Record<string, string>;
  users: SystemUser[];
  years: string[];
  alertThreshold: number;
  atrasoThreshold?: number;
  calendarEvents: CalendarEvent[];
  seduSyncedYears?: string[];
  espacosAlternativos?: SpaceResource[];
  updatedAt: string;
}

export interface StudentContact {
  nome: string;
  telefone: string;
  parentesco: string;
}

export interface HistoricoAnoAnterior {
  atosLeves: number;
  atosGraves: number;
  atosInfracionais: number;
  suspensoes: string;
  observacoes?: string;
}

export type StudentStatus = 'Ativo' | 'Transferido';

export interface PatrulhaEscolarRecord {
  id: string;
  data: string;
  observacao?: string;
  registradoPor: string;
  created_at: string;
}

export interface StudentTransferRecord {
  tipo: 'INTERNA' | 'EXTERNA';
  data: string;
  origemTurno: Turno;
  origemTurma: string;
  destinoTurno?: Turno;
  destinoTurma?: string;
  registradoPor: string;
  created_at: string;
}

export interface Student {
  student_id: string;
  id_seges?: string;
  nome_completo: string;
  data_nascimento: string;
  ano_escolaridade?: string;
  endereco_unificado?: string;
  filiacao: {
    mae: string;
    pai: string;
  };
  contatos: StudentContact[];
  turma: string;
  turno: Turno;
  foto_url: string;
  foto_drive_id?: string;
  historico_2025?: string;
  historico_ano_anterior?: HistoricoAnoAnterior;
  acompanhamentos?: AcompanhamentoSetorial[];
  pedagogico_pais_comunicados?: boolean;
  pedagogico_comunicado_data?: string;
  patrulha_escolar_registros?: PatrulhaEscolarRecord[];
  transfer_history?: StudentTransferRecord[];
  status?: StudentStatus;
  data_transferencia?: string;
  google_doc_id?: string;
  google_doc_url?: string;
  created_at: string;
  updated_at: string;
}

export interface Occurrence {
  occurrence_id: string;
  student_id: string;
  ano_letivo: string;
  turno: Turno;
  turma: string;
  data: string;
  classificacao: ClassificacaoOcorrencia;
  artigo: string;
  inciso: string;
  texto_regimento: string;
  relato: string;
  medida_aplicada: string;
  suspensao_dias?: number;
  assinado_proprio_estudante?: boolean;
  responsavel_registro: string;
  created_at: string;
  updated_at: string;
  doc_synced_at?: string;
}

export interface AlertResetLog {
  reset_id: string;
  student_id: string;
  student_name: string;
  turma: string;
  turno: Turno;
  ano_letivo: string;
  contagem_anterior: number;
  administrador_responsavel: string;
  justificativa: string;
  tipo_encaminhamento?: string;
  data_atendimento?: string;
  resolvido?: boolean;
  ciclo_coberto_ate?: number;
  coberto_grave_infracional_ids?: string[];
  convocacao_id?: string;
  reset_at: string;
}

export interface ConvocacaoHistoricoTentativa {
  numero: number;
  dataConvocacao: string;
  dataAtendimento?: string;
  horarioAtendimento?: string;
  desfecho: 'CONCLUIDA' | 'NAO_COMPARECEU' | 'SEM_RETORNO' | 'CONSELHO_TUTELAR';
  registradoPor: string;
  registradoEm: string;
  observacao?: string;
}

export interface ConvocacaoRecord {
  id: string;
  student_id: string;
  student_name: string;
  turma: string;
  student_turno: Turno;
  ano_letivo: string;
  dataConvocacao: string;
  setor: ConvocacaoSetor;
  turnoAgenda: AgendaTurno;
  responsavelConvocado: string;
  dataAtendimento?: string;
  horarioAtendimento?: string;
  numeroConvocacao: number;
  status: ConvocacaoStatus;
  observacoes?: string;
  concluidoAt?: string;
  semRetornoAt?: string;
  assinado_proprio_estudante?: boolean;
  termoCienciaAdicionadoAt?: string;
  encaminhadoConselhoTutelarAt?: string;
  historicoTentativas: ConvocacaoHistoricoTentativa[];
  criadoPor: string;
  created_at: string;
  updated_at: string;
}

export interface AtrasoRecord {
  atraso_id: string;
  student_id: string;
  student_name: string;
  turma: string;
  turno: Turno;
  ano_letivo: string;
  data: string;
  observacao?: string;
  registrado_por: string;
  convertido_em_ocorrencia_id?: string;
  created_at: string;
}

export interface DriveShiftIds {
  turnoFolderId: string;
  studentsFileId: string;
  occurrencesFileId: string;
  auditLogFileId: string;
  atrasosFileId: string;
  turmaFolderIds: Record<string, string>;
}

export type SystemAuditActionType =
  | 'IMPORTACAO_ESTUDANTES'
  | 'REGISTRO_OCORRENCIA'
  | 'EDICAO_SUSPENSAO'
  | 'REGISTRO_ATRASO'
  | 'CONVOCACAO_ATENDIMENTO'
  | 'ACOMPANHAMENTO_SETORIAL'
  | 'PERMISSOES_ANO_LETIVO'
  | 'ALERTA_ENCAMINHAMENTO'
  | 'TRANSFERENCIA_ESTUDANTE'
  | 'GESTAO_ARMARIOS';

export interface SystemAuditEntry {
  id: string;
  actionType: SystemAuditActionType;
  actionLabel: string;
  description: string;
  actorName: string;
  actorEmail: string;
  turno?: Turno;
  anoLetivo?: string;
  studentName?: string;
  turma?: string;
  legacyResetId?: string;
  timestamp: string;
}

export interface DriveWorkspaceContext {
  rootFolderId: string;
  configFileId: string;
  reservationsFileId?: string;
  convocacoesFileId?: string;
  armariosFileId?: string;
  systemAuditFileId?: string;
  carometroFolderId?: string;
  yearFolderIds: Record<string, string>;
  shiftIds: Record<string, DriveShiftIds>; // key: `${ano}_${turno}`
}

export type ActiveModule =
  | 'hub'
  | 'ocorrencias'
  | 'convocacoes'
  | 'atrasos'
  | 'alertas'
  | 'estatisticas'
  | 'carometro'
  | 'regimento'
  | 'calendario'
  | 'espacos'
  | 'armarios'
  | 'estudantes'
  | 'admin';

export interface AuthSession {
  email: string;
  displayName: string;
  photoURL?: string;
  accessToken: string;
}
