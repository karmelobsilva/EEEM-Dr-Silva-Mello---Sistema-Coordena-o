import {
  AlertResetLog,
  AtrasoRecord,
  CalendarEvent,
  ConvocacaoRecord,
  DEFAULT_USER_PERMISSIONS,
  DriveShiftIds,
  DriveWorkspaceContext,
  LockersData,
  Occurrence,
  SpaceReservation,
  SpaceResource,
  Student,
  SystemAuditEntry,
  SystemConfig,
  Turno,
} from '../types/school';
import { INITIAL_ADMIN_EMAIL } from './auth';
import { turmaToFolderName } from './normalizers';
import { mergeStrategicSeduEvents } from './sedu-sync';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export const CONFIG_FILE_NAME = 'config_sistema.json';
export const STUDENTS_FILE_NAME = 'base_estudantes.json';
export const OCCURRENCES_FILE_NAME = 'base_ocorrencias.json';
export const AUDIT_LOG_FILE_NAME = 'log_auditoria_alertas.json';
export const ATRASOS_FILE_NAME = 'base_atrasos.json';
export const RESERVATIONS_FILE_NAME = 'reservas_espacos.json';
export const CONVOCACOES_FILE_NAME = 'convocacoes_agenda.json';
export const LOCKERS_FILE_NAME = 'armarios.json';
export const SYSTEM_AUDIT_LOG_FILE_NAME = 'log_auditoria_sistema.json';
export const CAROMETRO_FOLDER_NAME = 'Carometro_Fotos';

export const DRIVE_ROOT_ACCESS_DENIED_MESSAGE =
  'Acesso pendente: solicite à Coordenação o compartilhamento da pasta central do sistema no Google Drive para o seu e-mail.';

export class DriveRootAccessError extends Error {
  constructor(message = DRIVE_ROOT_ACCESS_DENIED_MESSAGE) {
    super(message);
    this.name = 'DriveRootAccessError';
  }
}

export class DriveRootNotConfiguredError extends Error {
  constructor() {
    super(
      'Pasta central do Google Drive não configurada. Defina NEXT_PUBLIC_GOOGLE_DRIVE_ROOT_FOLDER_ID (ou GOOGLE_DRIVE_ROOT_FOLDER_ID) nas variáveis de ambiente.'
    );
    this.name = 'DriveRootNotConfiguredError';
  }
}

export function getCentralizedRootFolderId(): string {
  const rootId = (
    import.meta.env.NEXT_PUBLIC_GOOGLE_DRIVE_ROOT_FOLDER_ID ||
    import.meta.env.VITE_GOOGLE_DRIVE_ROOT_FOLDER_ID ||
    import.meta.env.VITE_GOOGLE_DRIVE_ROOT_FOLDER_ID_FALLBACK ||
    ''
  ).trim();

  if (!rootId) {
    throw new DriveRootNotConfiguredError();
  }
  return rootId;
}

export const DEFAULT_SPACES: SpaceResource[] = [
  {
    id: 'esp-auditorio',
    nome: 'Auditório',
    capacidade: '120 lugares',
    descricao: 'Eventos escolares, palestras, reuniões ampliadas e apresentações.',
    ativo: true,
  },
  {
    id: 'esp-lab-info',
    nome: 'Laboratório de Informática',
    capacidade: '36 estações',
    descricao: 'Aulas com computadores, avaliações digitais e projetos de tecnologia.',
    ativo: true,
  },
  {
    id: 'esp-lab-ciencias',
    nome: 'Laboratório de Ciências',
    capacidade: '35 estudantes',
    descricao: 'Práticas experimentais de Química, Física e Biologia.',
    ativo: true,
  },
  {
    id: 'esp-sala-video',
    nome: 'Sala de Vídeo / Multimeios',
    capacidade: '40 lugares',
    descricao: 'Projeções audiovisuais, cineclube pedagógico e aulas multimídia.',
    ativo: true,
  },
  {
    id: 'esp-biblioteca',
    nome: 'Biblioteca',
    capacidade: '35 lugares',
    descricao: 'Leitura orientada, pesquisa acadêmica e rodas de conversa.',
    ativo: true,
  },
  {
    id: 'esp-quadra',
    nome: 'Quadra Poliesportiva',
    capacidade: 'Uso coletivo',
    descricao: 'Educação Física, torneios escolares e atividades recreativas.',
    ativo: true,
  },
];

const driveImageBlobCache = new Map<string, string>();

function escapeQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function driveFetch(
  url: string,
  accessToken: string,
  init?: RequestInit,
  attempt = 0
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers || {}),
    },
  });
  if (res.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if ((res.status === 429 || res.status >= 500) && attempt < 3) {
    await sleep(700 * Math.pow(2, attempt));
    return driveFetch(url, accessToken, init, attempt + 1);
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (
      res.status === 403 &&
      (errText.includes('rateLimitExceeded') || errText.includes('userRateLimitExceeded')) &&
      attempt < 3
    ) {
      await sleep(900 * Math.pow(2, attempt));
      return driveFetch(url, accessToken, init, attempt + 1);
    }
    if (
      res.status === 403 &&
      (errText.includes('insufficientFilePermissions') ||
        errText.includes('insufficientPermissions') ||
        errText.includes('cannotAddChildren') ||
        errText.includes('forbidden'))
    ) {
      throw new DriveRootAccessError();
    }
    throw new Error(`Erro Google Drive (${res.status}): ${errText || res.statusText}`);
  }
  return res;
}

export async function verifyRootFolderAccess(
  accessToken: string,
  rootFolderId: string
): Promise<void> {
  const params = new URLSearchParams({
    fields: 'id,name,mimeType,trashed',
    supportsAllDrives: 'true',
  });
  const res = await fetch(
    `${DRIVE_API}/files/${encodeURIComponent(rootFolderId)}?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (res.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if (res.status === 403 || res.status === 404) {
    throw new DriveRootAccessError();
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Erro Google Drive (${res.status}): ${errText || res.statusText}`);
  }

  const meta = (await res.json()) as {
    id?: string;
    mimeType?: string;
    trashed?: boolean;
  };
  if (!meta.id || meta.trashed) {
    throw new DriveRootAccessError();
  }
  if (meta.mimeType !== 'application/vnd.google-apps.folder') {
    throw new Error(
      'O ID configurado em NEXT_PUBLIC_GOOGLE_DRIVE_ROOT_FOLDER_ID não pertence a uma pasta do Google Drive.'
    );
  }
}

export async function findItemByName(
  accessToken: string,
  name: string,
  parentId: string,
  mimeType?: string
): Promise<{ id: string; name: string } | null> {
  if (!parentId) {
    throw new DriveRootNotConfiguredError();
  }
  const clauses = [
    `'${escapeQueryValue(parentId)}' in parents`,
    'trashed = false',
    `name = '${escapeQueryValue(name)}'`,
  ];
  if (mimeType) {
    clauses.push(`mimeType = '${escapeQueryValue(mimeType)}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields: 'files(id, name, mimeType)',
    pageSize: '10',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, accessToken);
  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  return data.files?.[0] || null;
}

export async function ensureFolder(
  accessToken: string,
  name: string,
  parentId: string
): Promise<string> {
  if (!parentId) {
    throw new DriveRootNotConfiguredError();
  }
  const folderMime = 'application/vnd.google-apps.folder';
  const existing = await findItemByName(accessToken, name, parentId, folderMime);
  if (existing) return existing.id;

  const metadata = {
    name,
    mimeType: folderMime,
    parents: [parentId],
  };

  const res = await driveFetch(
    `${DRIVE_API}/files?supportsAllDrives=true&fields=id`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    }
  );
  const created = (await res.json()) as { id: string };
  return created.id;
}

export async function createJsonFile<T>(
  accessToken: string,
  name: string,
  parentId: string,
  initialData: T
): Promise<string> {
  const boundary = `silva_mello_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metadata = JSON.stringify({
    name,
    mimeType: 'application/json',
    parents: [parentId],
  });
  const content = JSON.stringify(initialData, null, 2);

  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(
    `${UPLOAD_API}/files?uploadType=multipart&supportsAllDrives=true&fields=id`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );
  const created = (await res.json()) as { id: string };
  return created.id;
}

export async function readJsonFile<T>(
  accessToken: string,
  fileId: string
): Promise<T> {
  const res = await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    accessToken
  );
  return (await res.json()) as T;
}

export async function writeJsonFile<T>(
  accessToken: string,
  fileId: string,
  data: T
): Promise<void> {
  await driveFetch(
    `${UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=media&supportsAllDrives=true`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(data, null, 2),
    }
  );
}

export async function ensureJsonFile<T>(
  accessToken: string,
  name: string,
  parentId: string,
  defaultData: T
): Promise<{ fileId: string; data: T }> {
  const existing = await findItemByName(accessToken, name, parentId);
  if (existing) {
    const data = await readJsonFile<T>(accessToken, existing.id);
    return { fileId: existing.id, data };
  }
  const fileId = await createJsonFile(accessToken, name, parentId, defaultData);
  return { fileId, data: defaultData };
}

export async function listSubfolders(
  accessToken: string,
  parentId: string
): Promise<Array<{ id: string; name: string }>> {
  if (!parentId) {
    throw new DriveRootNotConfiguredError();
  }
  const params = new URLSearchParams({
    q: `'${escapeQueryValue(parentId)}' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'`,
    fields: 'files(id, name)',
    pageSize: '200',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  const res = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, accessToken);
  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  return data.files || [];
}

export async function moveFileToFolder(
  accessToken: string,
  fileId: string,
  targetParentId: string,
  sourceParentId?: string,
  newFileName?: string
): Promise<void> {
  const metaRes = await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=parents,name&supportsAllDrives=true`,
    accessToken
  );
  const meta = (await metaRes.json()) as { parents?: string[]; name?: string };
  const currentParents = meta.parents || [];
  const parentsToRemove = currentParents.filter((id) => id !== targetParentId);
  if (
    parentsToRemove.length === 0 &&
    currentParents.length === 0 &&
    sourceParentId &&
    sourceParentId !== targetParentId
  ) {
    parentsToRemove.push(sourceParentId);
  }

  const needsAdd = !currentParents.includes(targetParentId);
  const needsRename = Boolean(newFileName && meta.name !== newFileName);
  if (!needsAdd && parentsToRemove.length === 0 && !needsRename) return;

  const params = new URLSearchParams({
    supportsAllDrives: 'true',
  });
  if (needsAdd) {
    params.set('addParents', targetParentId);
  }
  if (parentsToRemove.length > 0) {
    params.set('removeParents', parentsToRemove.join(','));
  }

  const bodyPayload: Record<string, string> = {};
  if (needsRename && newFileName) {
    bodyPayload.name = newFileName;
  }

  await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
    }
  );
}

export async function trashFolder(accessToken: string, folderId: string): Promise<void> {
  await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(folderId)}?supportsAllDrives=true`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
}

export async function uploadImageToDrive(
  accessToken: string,
  folderId: string,
  fileName: string,
  blob: Blob
): Promise<{ fileId: string; webViewLink: string }> {
  const existing = await findItemByName(accessToken, fileName, folderId);

  if (existing) {
    await driveFetch(
      `${UPLOAD_API}/files/${encodeURIComponent(existing.id)}?uploadType=media&supportsAllDrives=true`,
      accessToken,
      {
        method: 'PATCH',
        headers: { 'Content-Type': blob.type || 'image/jpeg' },
        body: blob,
      }
    );
    driveImageBlobCache.delete(existing.id);
    return {
      fileId: existing.id,
      webViewLink: `https://drive.google.com/uc?export=view&id=${existing.id}`,
    };
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob(
      [
        JSON.stringify({
          name: fileName,
          parents: [folderId],
          mimeType: blob.type || 'image/jpeg',
        }),
      ],
      { type: 'application/json' }
    )
  );
  form.append('file', blob);

  const res = await driveFetch(
    `${UPLOAD_API}/files?uploadType=multipart&supportsAllDrives=true&fields=id,webViewLink`,
    accessToken,
    {
      method: 'POST',
      body: form,
    }
  );
  const created = (await res.json()) as { id: string; webViewLink?: string };
  return {
    fileId: created.id,
    webViewLink: `https://drive.google.com/uc?export=view&id=${created.id}`,
  };
}

export async function fetchDriveImageBlobUrl(
  accessToken: string,
  fileId: string
): Promise<string | null> {
  if (!fileId) return null;
  const cached = driveImageBlobCache.get(fileId);
  if (cached) return cached;

  try {
    const res = await driveFetch(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
      accessToken
    );
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    driveImageBlobCache.set(fileId, objectUrl);
    return objectUrl;
  } catch {
    return null;
  }
}

export async function ensureCarometroFolder(
  accessToken: string,
  ctx: DriveWorkspaceContext
): Promise<string> {
  if (ctx.carometroFolderId) return ctx.carometroFolderId;
  const folderId = await ensureFolder(accessToken, CAROMETRO_FOLDER_NAME, ctx.rootFolderId);
  ctx.carometroFolderId = folderId;
  return folderId;
}

export function createDefaultCalendarEvents(year: string, createdBy: string): CalendarEvent[] {
  const base: CalendarEvent[] = [
    {
      id: `cal-${year}-escola-01`,
      title: 'Acolhimento dos Estudantes — EEEM Dr. Silva Mello',
      date: `${year}-02-04`,
      startTime: '07:30',
      endTime: '12:00',
      location: 'EEEM Dr. Silva Mello',
      category: 'LETIVO',
      turno: 'Ambos',
      description: 'Recepção institucional da equipe gestora e pedagógica no início do ano letivo.',
      anoLetivo: year,
      createdBy,
      source: 'ESCOLA',
    },
    {
      id: `cal-${year}-escola-02`,
      title: 'Plantão Pedagógico e Reunião com Famílias — 1º Trimestre',
      date: `${year}-05-23`,
      startTime: '08:00',
      endTime: '12:00',
      location: 'EEEM Dr. Silva Mello',
      category: 'REUNIAO',
      turno: 'Ambos',
      description: 'Atendimento às famílias e devolutiva pedagógica após o Conselho do 1º Trimestre.',
      anoLetivo: year,
      createdBy,
      source: 'ESCOLA',
    },
  ];
  return mergeStrategicSeduEvents(base, year).events;
}

export function getUserDisplayName(
  config: SystemConfig | null,
  email: string,
  fallbackName?: string
): string {
  const normalizedEmail = email.trim().toLowerCase();
  if (config) {
    const adminProfile = config.adminProfiles?.[normalizedEmail];
    if (adminProfile && adminProfile.trim()) {
      return adminProfile.trim();
    }
    const userMatch = config.users.find(
      (u) => u.email.trim().toLowerCase() === normalizedEmail
    );
    if (userMatch) {
      const display = (userMatch.nome_exibicao || userMatch.name || '').trim();
      if (display) return display;
    }
  }
  if (fallbackName && fallbackName.trim() && !fallbackName.includes('@')) {
    return fallbackName.trim();
  }
  // Nunca expõe e-mail completo como assinatura se não houver nome cadastrado
  const localPart = normalizedEmail.split('@')[0] || 'Equipe Escolar';
  return localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export async function bootstrapDriveWorkspace(
  accessToken: string,
  userEmail: string,
  userFallbackName?: string
): Promise<{ context: DriveWorkspaceContext; config: SystemConfig }> {
  const rootFolderId = getCentralizedRootFolderId();
  await verifyRootFolderAccess(accessToken, rootFolderId);

  const normalizedUserEmail = userEmail.trim().toLowerCase();
  const initialAdmins = Array.from(
    new Set([INITIAL_ADMIN_EMAIL, normalizedUserEmail].filter(Boolean))
  );

  const initialAdminProfiles: Record<string, string> = {};
  if (normalizedUserEmail && userFallbackName && !userFallbackName.includes('@')) {
    initialAdminProfiles[normalizedUserEmail] = userFallbackName.trim();
  }

  const defaultConfig: SystemConfig = {
    admins: initialAdmins,
    adminProfiles: initialAdminProfiles,
    users: [],
    years: ['2025', '2026', '2027'],
    alertThreshold: 6,
    atrasoThreshold: 3,
    calendarEvents: createDefaultCalendarEvents('2026', normalizedUserEmail),
    seduSyncedYears: ['2026'],
    espacosAlternativos: DEFAULT_SPACES,
    updatedAt: new Date().toISOString(),
  };

  let configFileId: string;
  let loadedConfig: SystemConfig;
  try {
    const ensured = await ensureJsonFile<SystemConfig>(
      accessToken,
      CONFIG_FILE_NAME,
      rootFolderId,
      defaultConfig
    );
    configFileId = ensured.fileId;
    loadedConfig = ensured.data;
  } catch (err) {
    if (
      err instanceof DriveRootAccessError ||
      (err instanceof Error &&
        (err.message.includes('(403)') || err.message.includes('(404)')))
    ) {
      throw new DriveRootAccessError();
    }
    throw err;
  }

  const normalizedUsers = Array.isArray(loadedConfig.users)
    ? loadedConfig.users.map((u) => {
        const rawPerms = (u.permissions || {}) as Partial<typeof DEFAULT_USER_PERMISSIONS>;
        return {
          ...u,
          nome_exibicao: u.nome_exibicao || u.name || u.email.split('@')[0],
          permissions: {
            ...DEFAULT_USER_PERMISSIONS,
            ...rawPerms,
            acessarHub:
              rawPerms.acessarHub !== undefined ? Boolean(rawPerms.acessarHub) : true,
            acessarEstudantes:
              rawPerms.acessarEstudantes !== undefined
                ? Boolean(rawPerms.acessarEstudantes)
                : Boolean(
                    rawPerms.visualizarAcompanhamentoSetorial ||
                      rawPerms.gerenciarAcompanhamentoSetorial
                  ),
            visualizarFichaIndividual:
              rawPerms.visualizarFichaIndividual !== undefined
                ? Boolean(rawPerms.visualizarFichaIndividual)
                : true,
            visualizarOcorrencias:
              rawPerms.visualizarOcorrencias !== undefined
                ? Boolean(rawPerms.visualizarOcorrencias)
                : DEFAULT_USER_PERMISSIONS.visualizarOcorrencias,
            registrarOcorrencias: Boolean(rawPerms.registrarOcorrencias),
            registrarAtrasos:
              rawPerms.registrarAtrasos !== undefined
                ? Boolean(rawPerms.registrarAtrasos)
                : DEFAULT_USER_PERMISSIONS.registrarAtrasos,
            gerenciarConvocacoes:
              rawPerms.gerenciarConvocacoes !== undefined
                ? Boolean(rawPerms.gerenciarConvocacoes)
                : DEFAULT_USER_PERMISSIONS.gerenciarConvocacoes,
            acessarCentralAlertas:
              rawPerms.acessarCentralAlertas !== undefined
                ? Boolean(rawPerms.acessarCentralAlertas)
                : Boolean(rawPerms.visualizarOcorrencias || rawPerms.resetarAlertas),
            resetarAlertas: Boolean(rawPerms.resetarAlertas),
            encaminharConselhoTutelar:
              rawPerms.encaminharConselhoTutelar !== undefined
                ? Boolean(rawPerms.encaminharConselhoTutelar)
                : Boolean(rawPerms.resetarAlertas),
            visualizarCalendario:
              rawPerms.visualizarCalendario !== undefined
                ? Boolean(rawPerms.visualizarCalendario)
                : true,
            gerenciarCalendario: Boolean(rawPerms.gerenciarCalendario),
            visualizarEstatisticas:
              rawPerms.visualizarEstatisticas !== undefined
                ? Boolean(rawPerms.visualizarEstatisticas)
                : Boolean(rawPerms.visualizarOcorrencias),
            exportarRelatorios:
              rawPerms.exportarRelatorios !== undefined
                ? Boolean(rawPerms.exportarRelatorios)
                : DEFAULT_USER_PERMISSIONS.exportarRelatorios,
            visualizarRegimento:
              rawPerms.visualizarRegimento !== undefined
                ? Boolean(rawPerms.visualizarRegimento)
                : true,
            visualizarCarometro:
              rawPerms.visualizarCarometro !== undefined
                ? Boolean(rawPerms.visualizarCarometro)
                : DEFAULT_USER_PERMISSIONS.visualizarCarometro,
            pode_reservar_espacos: Boolean(rawPerms.pode_reservar_espacos),
            visualizarArmarios:
              rawPerms.visualizarArmarios !== undefined
                ? Boolean(rawPerms.visualizarArmarios)
                : true,
            gerenciarArmarios: Boolean(rawPerms.gerenciarArmarios),
            acessarAdministracao: Boolean(rawPerms.acessarAdministracao),
            visualizarAcompanhamentoSetorial: Boolean(
              rawPerms.visualizarAcompanhamentoSetorial
            ),
            gerenciarAcompanhamentoSetorial: Boolean(
              rawPerms.gerenciarAcompanhamentoSetorial
            ),
          },
        };
      })
    : [];

  const syncedYears = Array.isArray(loadedConfig.seduSyncedYears)
    ? [...loadedConfig.seduSyncedYears]
    : [];
  let calendarEvents = Array.isArray(loadedConfig.calendarEvents)
    ? loadedConfig.calendarEvents
    : createDefaultCalendarEvents('2026', normalizedUserEmail);

  let needsAutoSaveSedu = false;
  if (!syncedYears.includes('2026')) {
    const merged = mergeStrategicSeduEvents(calendarEvents, '2026');
    calendarEvents = merged.events;
    syncedYears.push('2026');
    needsAutoSaveSedu = true;
  }

  const config: SystemConfig = {
    admins:
      Array.isArray(loadedConfig.admins) && loadedConfig.admins.length > 0
        ? loadedConfig.admins.map((e) => e.toLowerCase())
        : initialAdmins,
    adminProfiles: {
      ...initialAdminProfiles,
      ...(loadedConfig.adminProfiles || {}),
    },
    users: normalizedUsers,
    years:
      Array.isArray(loadedConfig.years) && loadedConfig.years.length > 0
        ? loadedConfig.years
        : ['2025', '2026', '2027'],
    alertThreshold:
      typeof loadedConfig.alertThreshold === 'number' ? loadedConfig.alertThreshold : 6,
    atrasoThreshold:
      typeof loadedConfig.atrasoThreshold === 'number' && loadedConfig.atrasoThreshold >= 1
        ? Math.floor(loadedConfig.atrasoThreshold)
        : 3,
    calendarEvents,
    seduSyncedYears: syncedYears,
    espacosAlternativos:
      Array.isArray(loadedConfig.espacosAlternativos) &&
      loadedConfig.espacosAlternativos.length > 0
        ? loadedConfig.espacosAlternativos
        : DEFAULT_SPACES,
    updatedAt: loadedConfig.updatedAt || new Date().toISOString(),
  };

  if (needsAutoSaveSedu) {
    saveSystemConfig(accessToken, configFileId, config).catch(() => {
      // Mantém sincronização disponível mesmo em acesso de leitura restrita
    });
  }

  const context: DriveWorkspaceContext = {
    rootFolderId,
    configFileId,
    yearFolderIds: {},
    shiftIds: {},
  };

  return { context, config };
}

export async function loadSpaceReservations(
  accessToken: string,
  ctx: DriveWorkspaceContext
): Promise<SpaceReservation[]> {
  if (ctx.reservationsFileId) {
    const data = await readJsonFile<SpaceReservation[]>(
      accessToken,
      ctx.reservationsFileId
    );
    return Array.isArray(data) ? data : [];
  }
  const res = await ensureJsonFile<SpaceReservation[]>(
    accessToken,
    RESERVATIONS_FILE_NAME,
    ctx.rootFolderId,
    []
  );
  ctx.reservationsFileId = res.fileId;
  return Array.isArray(res.data) ? res.data : [];
}

export async function saveSpaceReservations(
  accessToken: string,
  ctx: DriveWorkspaceContext,
  reservations: SpaceReservation[]
): Promise<void> {
  if (!ctx.reservationsFileId) {
    const fileId = await createJsonFile(
      accessToken,
      RESERVATIONS_FILE_NAME,
      ctx.rootFolderId,
      reservations
    );
    ctx.reservationsFileId = fileId;
    return;
  }
  await writeJsonFile(accessToken, ctx.reservationsFileId, reservations);
}

export async function loadConvocacoes(
  accessToken: string,
  ctx: DriveWorkspaceContext
): Promise<ConvocacaoRecord[]> {
  if (ctx.convocacoesFileId) {
    const data = await readJsonFile<ConvocacaoRecord[]>(
      accessToken,
      ctx.convocacoesFileId
    );
    return Array.isArray(data) ? data : [];
  }
  const res = await ensureJsonFile<ConvocacaoRecord[]>(
    accessToken,
    CONVOCACOES_FILE_NAME,
    ctx.rootFolderId,
    []
  );
  ctx.convocacoesFileId = res.fileId;
  return Array.isArray(res.data) ? res.data : [];
}

export async function saveConvocacoes(
  accessToken: string,
  ctx: DriveWorkspaceContext,
  convocacoes: ConvocacaoRecord[]
): Promise<void> {
  if (!ctx.convocacoesFileId) {
    const fileId = await createJsonFile(
      accessToken,
      CONVOCACOES_FILE_NAME,
      ctx.rootFolderId,
      convocacoes
    );
    ctx.convocacoesFileId = fileId;
    return;
  }
  await writeJsonFile(accessToken, ctx.convocacoesFileId, convocacoes);
}

function normalizeLockersData(raw: unknown): LockersData {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Partial<LockersData>;
    return {
      blocos: Array.isArray(obj.blocos) ? obj.blocos : [],
      armarios: Array.isArray(obj.armarios) ? obj.armarios : [],
      updatedAt:
        typeof obj.updatedAt === 'string' && obj.updatedAt
          ? obj.updatedAt
          : new Date().toISOString(),
    };
  }
  return {
    blocos: [],
    armarios: [],
    updatedAt: new Date().toISOString(),
  };
}

export async function loadLockersData(
  accessToken: string,
  ctx: DriveWorkspaceContext
): Promise<LockersData> {
  const fallback: LockersData = {
    blocos: [],
    armarios: [],
    updatedAt: new Date().toISOString(),
  };
  if (ctx.armariosFileId) {
    const data = await readJsonFile<LockersData>(accessToken, ctx.armariosFileId);
    return normalizeLockersData(data);
  }
  const res = await ensureJsonFile<LockersData>(
    accessToken,
    LOCKERS_FILE_NAME,
    ctx.rootFolderId,
    fallback
  );
  ctx.armariosFileId = res.fileId;
  return normalizeLockersData(res.data);
}

export async function saveLockersData(
  accessToken: string,
  ctx: DriveWorkspaceContext,
  lockersData: LockersData
): Promise<void> {
  const payload: LockersData = {
    ...lockersData,
    updatedAt: new Date().toISOString(),
  };
  if (!ctx.armariosFileId) {
    const fileId = await createJsonFile(
      accessToken,
      LOCKERS_FILE_NAME,
      ctx.rootFolderId,
      payload
    );
    ctx.armariosFileId = fileId;
    return;
  }
  await writeJsonFile(accessToken, ctx.armariosFileId, payload);
}

export async function loadSystemAuditLogs(
  accessToken: string,
  ctx: DriveWorkspaceContext
): Promise<SystemAuditEntry[]> {
  if (ctx.systemAuditFileId) {
    const data = await readJsonFile<SystemAuditEntry[]>(
      accessToken,
      ctx.systemAuditFileId
    );
    return Array.isArray(data) ? data : [];
  }
  const res = await ensureJsonFile<SystemAuditEntry[]>(
    accessToken,
    SYSTEM_AUDIT_LOG_FILE_NAME,
    ctx.rootFolderId,
    []
  );
  ctx.systemAuditFileId = res.fileId;
  return Array.isArray(res.data) ? res.data : [];
}

export async function saveSystemAuditLogs(
  accessToken: string,
  ctx: DriveWorkspaceContext,
  logs: SystemAuditEntry[]
): Promise<void> {
  if (!ctx.systemAuditFileId) {
    const fileId = await createJsonFile(
      accessToken,
      SYSTEM_AUDIT_LOG_FILE_NAME,
      ctx.rootFolderId,
      logs
    );
    ctx.systemAuditFileId = fileId;
    return;
  }
  await writeJsonFile(accessToken, ctx.systemAuditFileId, logs);
}

export async function loadYearShiftData(
  accessToken: string,
  ctx: DriveWorkspaceContext,
  anoLetivo: string,
  turno: Turno
): Promise<{
  shiftIds: DriveShiftIds;
  students: Student[];
  occurrences: Occurrence[];
  auditLogs: AlertResetLog[];
  atrasos: AtrasoRecord[];
}> {
  let yearFolderId = ctx.yearFolderIds[anoLetivo];
  if (!yearFolderId) {
    yearFolderId = await ensureFolder(accessToken, anoLetivo, ctx.rootFolderId);
    ctx.yearFolderIds[anoLetivo] = yearFolderId;
  }

  const key = `${anoLetivo}_${turno}`;
  let shiftIds = ctx.shiftIds[key];

  if (!shiftIds) {
    const turnoFolderId = await ensureFolder(accessToken, turno, yearFolderId);
    const [studentsRes, occurrencesRes, auditRes, atrasosRes, turmaFolders] =
      await Promise.all([
        ensureJsonFile<Student[]>(accessToken, STUDENTS_FILE_NAME, turnoFolderId, []),
        ensureJsonFile<Occurrence[]>(accessToken, OCCURRENCES_FILE_NAME, turnoFolderId, []),
        ensureJsonFile<AlertResetLog[]>(accessToken, AUDIT_LOG_FILE_NAME, turnoFolderId, []),
        ensureJsonFile<AtrasoRecord[]>(accessToken, ATRASOS_FILE_NAME, turnoFolderId, []),
        listSubfolders(accessToken, turnoFolderId),
      ]);

    const turmaFolderIds: Record<string, string> = {};
    for (const folder of turmaFolders) {
      turmaFolderIds[folder.name] = folder.id;
    }

    shiftIds = {
      turnoFolderId,
      studentsFileId: studentsRes.fileId,
      occurrencesFileId: occurrencesRes.fileId,
      auditLogFileId: auditRes.fileId,
      atrasosFileId: atrasosRes.fileId,
      turmaFolderIds,
    };
    ctx.shiftIds[key] = shiftIds;

    return {
      shiftIds,
      students: Array.isArray(studentsRes.data) ? studentsRes.data : [],
      occurrences: Array.isArray(occurrencesRes.data) ? occurrencesRes.data : [],
      auditLogs: Array.isArray(auditRes.data) ? auditRes.data : [],
      atrasos: Array.isArray(atrasosRes.data) ? atrasosRes.data : [],
    };
  }

  const [students, occurrences, auditLogs, atrasos] = await Promise.all([
    readJsonFile<Student[]>(accessToken, shiftIds.studentsFileId),
    readJsonFile<Occurrence[]>(accessToken, shiftIds.occurrencesFileId),
    readJsonFile<AlertResetLog[]>(accessToken, shiftIds.auditLogFileId),
    readJsonFile<AtrasoRecord[]>(accessToken, shiftIds.atrasosFileId),
  ]);

  return {
    shiftIds,
    students: Array.isArray(students) ? students : [],
    occurrences: Array.isArray(occurrences) ? occurrences : [],
    auditLogs: Array.isArray(auditLogs) ? auditLogs : [],
    atrasos: Array.isArray(atrasos) ? atrasos : [],
  };
}

export async function ensureTurmaFolder(
  accessToken: string,
  shiftIds: DriveShiftIds,
  turma: string
): Promise<string> {
  const folderName = turmaToFolderName(turma);
  if (shiftIds.turmaFolderIds[folderName]) {
    return shiftIds.turmaFolderIds[folderName];
  }
  const folderId = await ensureFolder(accessToken, folderName, shiftIds.turnoFolderId);
  shiftIds.turmaFolderIds[folderName] = folderId;
  return folderId;
}

export async function saveStudentsJson(
  accessToken: string,
  shiftIds: DriveShiftIds,
  students: Student[]
): Promise<void> {
  await writeJsonFile(accessToken, shiftIds.studentsFileId, students);
}

export async function saveOccurrencesJson(
  accessToken: string,
  shiftIds: DriveShiftIds,
  occurrences: Occurrence[]
): Promise<void> {
  await writeJsonFile(accessToken, shiftIds.occurrencesFileId, occurrences);
}

export async function saveAuditLogsJson(
  accessToken: string,
  shiftIds: DriveShiftIds,
  logs: AlertResetLog[]
): Promise<void> {
  await writeJsonFile(accessToken, shiftIds.auditLogFileId, logs);
}

export async function saveAtrasosJson(
  accessToken: string,
  shiftIds: DriveShiftIds,
  atrasos: AtrasoRecord[]
): Promise<void> {
  await writeJsonFile(accessToken, shiftIds.atrasosFileId, atrasos);
}

export async function saveSystemConfig(
  accessToken: string,
  configFileId: string,
  config: SystemConfig
): Promise<void> {
  await writeJsonFile(accessToken, configFileId, {
    ...config,
    updatedAt: new Date().toISOString(),
  });
}
