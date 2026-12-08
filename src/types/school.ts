export type Turno = 'Matutino' | 'Integral';

export type ClassificacaoOcorrencia = 'LEVE' | 'GRAVE' | 'INFRACIONAL' | 'RELATO';

export type UserRole = 'ADMIN' | 'USER';

export interface UserPermissions {
  visualizarOcorrencias: boolean;
  registrarOcorrencias: boolean;
  visualizarCarometro: boolean;
  resetarAlertas: boolean;
  exportarRelatorios: boolean;
  gerenciarCalendario: boolean;
  pode_reservar_espacos: boolean;
}

export const DEFAULT_USER_PERMISSIONS: UserPermissions = {
  visualizarOcorrencias: true,
  registrarOcorrencias: false,
  visualizarCarometro: true,
  resetarAlertas: false,
  exportarRelatorios: true,
  gerenciarCalendario: false,
  pode_reservar_espacos: false,
};

export const FULL_ADMIN_PERMISSIONS: UserPermissions = {
  visualizarOcorrencias: true,
  registrarOcorrencias: true,
  visualizarCarometro: true,
  resetarAlertas: true,
  exportarRelatorios: true,
  gerenciarCalendario: true,
  pode_reservar_espacos: true,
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
  | 'REUNIAO';

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  endDate?: string;
  category: CalendarEventCategory;
  turno: Turno | 'Ambos';
  description: string;
  anoLetivo: string;
  createdBy: string;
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

export interface SystemConfig {
  admins: string[];
  adminProfiles?: Record<string, string>;
  users: SystemUser[];
  years: string[];
  alertThreshold: number;
  calendarEvents: CalendarEvent[];
  espacosAlternativos?: SpaceResource[];
  updatedAt: string;
}

export interface StudentContact {
  nome: string;
  telefone: string;
  parentesco: string;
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
  reset_at: string;
}

export interface DriveShiftIds {
  turnoFolderId: string;
  studentsFileId: string;
  occurrencesFileId: string;
  auditLogFileId: string;
  turmaFolderIds: Record<string, string>;
}

export interface DriveWorkspaceContext {
  rootFolderId: string;
  configFileId: string;
  reservationsFileId?: string;
  carometroFolderId?: string;
  yearFolderIds: Record<string, string>;
  shiftIds: Record<string, DriveShiftIds>; // key: `${ano}_${turno}`
}

export type ActiveModule =
  | 'hub'
  | 'ocorrencias'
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
