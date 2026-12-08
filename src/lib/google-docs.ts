import { AlertResetLog, Occurrence, Student } from '../types/school';
import { moveFileToFolder } from './google-drive';
import { formatDateBr, formatDateTimeBr } from './normalizers';

const DOCS_API = 'https://docs.googleapis.com/v1/documents';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';

const LEGACY_START_MARKER =
  '3. HISTÓRICO DISCIPLINAR / ACOMPANHAMENTO DO ANO ANTERIOR (2025)';
const LEGACY_END_MARKER = '4. REGISTRO CRONOLÓGICO DE OCORRÊNCIAS';
const DEFAULT_LEGACY_TEXT =
  '[Espaço reservado para anotações do acompanhamento escolar do ano letivo de 2025.]';

interface DocsParagraphElement {
  textRun?: { content?: string };
}

interface DocsStructuralElement {
  startIndex?: number;
  endIndex?: number;
  paragraph?: {
    elements?: DocsParagraphElement[];
  };
  table?: {
    tableRows?: Array<{
      tableCells?: Array<{
        startIndex?: number;
        endIndex?: number;
        content?: DocsStructuralElement[];
      }>;
    }>;
  };
}

interface DocsDocument {
  documentId: string;
  title: string;
  body?: {
    content?: DocsStructuralElement[];
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function docsFetch(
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
    await sleep(800 * Math.pow(2, attempt));
    return docsFetch(url, accessToken, init, attempt + 1);
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Erro Google Docs (${res.status}): ${errText || res.statusText}`);
  }
  return res;
}

function extractPlainTextFromElements(elements: DocsStructuralElement[] = []): string {
  const chunks: string[] = [];
  for (const el of elements) {
    if (el.paragraph?.elements) {
      for (const pe of el.paragraph.elements) {
        if (pe.textRun?.content) chunks.push(pe.textRun.content);
      }
    }
  }
  return chunks.join('');
}

function extractPreservedLegacySection(doc: DocsDocument): string {
  const fullText = extractPlainTextFromElements(doc.body?.content || []);
  const legacyMarkers = [
    LEGACY_START_MARKER,
    '3. HISTÓRICO LEGADO 2025 (SEÇÃO EDITÁVEL PELA EQUIPE)',
  ];
  let startIdx = -1;
  let matchedLen = 0;
  for (const m of legacyMarkers) {
    const idx = fullText.indexOf(m);
    if (idx !== -1) {
      startIdx = idx;
      matchedLen = m.length;
      break;
    }
  }
  const endIdx = fullText.indexOf(LEGACY_END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return '';
  }
  const between = fullText.slice(startIdx + matchedLen, endIdx).trim();
  if (!between || between === DEFAULT_LEGACY_TEXT) return '';
  return between;
}

async function verifyOrCreateStudentDoc(
  accessToken: string,
  student: Student,
  turmaFolderId: string
): Promise<{ docId: string; docUrl: string }> {
  if (!turmaFolderId) {
    throw new Error('Pasta da turma no Google Drive não localizada.');
  }

  const expectedDocName = `Ficha Disciplinar - ${student.nome_completo} (${student.turma})`;

  if (student.google_doc_id) {
    try {
      const checkRes = await docsFetch(
        `${DRIVE_API}/${encodeURIComponent(student.google_doc_id)}?fields=id,trashed,webViewLink,name&supportsAllDrives=true`,
        accessToken
      );
      const existing = (await checkRes.json()) as {
        id: string;
        trashed?: boolean;
        webViewLink?: string;
        name?: string;
      };
      if (existing.id && !existing.trashed) {
        await moveFileToFolder(accessToken, existing.id, turmaFolderId);
        return {
          docId: existing.id,
          docUrl:
            existing.webViewLink ||
            `https://docs.google.com/document/d/${existing.id}/edit`,
        };
      }
    } catch {
      // Se não encontrado ou removido, verifica por nome na pasta da turma abaixo
    }
  }

  // Verifica se já existe um Google Doc com o mesmo nome na pasta compartilhada da turma
  try {
    const escapedParent = turmaFolderId.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const escapedName = expectedDocName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const searchParams = new URLSearchParams({
      q: `'${escapedParent}' in parents and trashed = false and name = '${escapedName}' and mimeType = 'application/vnd.google-apps.document'`,
      fields: 'files(id,webViewLink)',
      pageSize: '1',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    const searchRes = await docsFetch(`${DRIVE_API}?${searchParams.toString()}`, accessToken);
    const searchData = (await searchRes.json()) as {
      files?: Array<{ id: string; webViewLink?: string }>;
    };
    const foundDoc = searchData.files?.[0];
    if (foundDoc?.id) {
      return {
        docId: foundDoc.id,
        docUrl:
          foundDoc.webViewLink ||
          `https://docs.google.com/document/d/${foundDoc.id}/edit`,
      };
    }
  } catch {
    // Segue para criação caso a listagem falhe por erro transitório
  }

  const createRes = await docsFetch(
    `${DRIVE_API}?supportsAllDrives=true&fields=id,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: expectedDocName,
        mimeType: 'application/vnd.google-apps.document',
        parents: [turmaFolderId],
      }),
    }
  );

  const created = (await createRes.json()) as { id: string; webViewLink?: string };
  return {
    docId: created.id,
    docUrl:
      created.webViewLink ||
      `https://docs.google.com/document/d/${created.id}/edit`,
  };
}

function findMarkerIndex(doc: DocsDocument, marker: string): number | null {
  for (const el of doc.body?.content || []) {
    if (el.paragraph?.elements) {
      const text = el.paragraph.elements.map((e) => e.textRun?.content || '').join('');
      const offset = text.indexOf(marker);
      if (offset !== -1 && typeof el.startIndex === 'number') {
        return el.startIndex + offset;
      }
    }
  }
  return null;
}

/**
 * Insere o cabeçalho institucional duplo (Brasão Silva Mello à esquerda,
 * texto oficial ao centro e Selo Escola do Futuro à direita).
 */
async function insertDualInstitutionalHeader(
  accessToken: string,
  docId: string,
  anoLetivo: string
): Promise<void> {
  const docRes = await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}`, accessToken);
  const doc = (await docRes.json()) as DocsDocument;
  const marker = '[[CABECALHO_DUPLO]]';
  const markerStart = findMarkerIndex(doc, marker);
  if (markerStart === null) return;

  await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}:batchUpdate`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: [
        {
          deleteContentRange: {
            range: {
              startIndex: markerStart,
              endIndex: markerStart + marker.length,
            },
          },
        },
        {
          insertTable: {
            rows: 1,
            columns: 3,
            location: { index: markerStart },
          },
        },
      ],
    }),
  });

  const updatedRes = await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}`, accessToken);
  const updatedDoc = (await updatedRes.json()) as DocsDocument;
  const headerTableEl = (updatedDoc.body?.content || []).find(
    (el) => el.table && typeof el.startIndex === 'number' && el.startIndex >= markerStart - 1
  );
  const row = headerTableEl?.table?.tableRows?.[0];
  const cells = row?.tableCells || [];
  if (!headerTableEl?.startIndex || cells.length < 3) return;

  const leftStart = cells[0].content?.[0]?.startIndex;
  const centerStart = cells[1].content?.[0]?.startIndex;
  const rightStart = cells[2].content?.[0]?.startIndex;

  const centerText =
    `GOVERNO DO ESTADO DO ESPÍRITO SANTO\n` +
    `SECRETARIA DE ESTADO DA EDUCAÇÃO — SEDU\n` +
    `EEEM DR. SILVA MELLO — PROGRAMA ESCOLA DO FUTURO\n` +
    `FICHA INDIVIDUAL DE ACOMPANHAMENTO DISCIPLINAR (${anoLetivo})`;

  const requests: Array<Record<string, unknown>> = [];

  // Larguras das colunas do cabeçalho (esquerda 82pt, centro 300pt, direita 82pt)
  requests.push(
    {
      updateTableColumnProperties: {
        tableStartLocation: { index: headerTableEl.startIndex },
        columnIndices: [0],
        tableColumnProperties: { width: { magnitude: 82, unit: 'PT' }, widthType: 'FIXED_WIDTH' },
        fields: 'width,widthType',
      },
    },
    {
      updateTableColumnProperties: {
        tableStartLocation: { index: headerTableEl.startIndex },
        columnIndices: [1],
        tableColumnProperties: { width: { magnitude: 300, unit: 'PT' }, widthType: 'FIXED_WIDTH' },
        fields: 'width,widthType',
      },
    },
    {
      updateTableColumnProperties: {
        tableStartLocation: { index: headerTableEl.startIndex },
        columnIndices: [2],
        tableColumnProperties: { width: { magnitude: 82, unit: 'PT' }, widthType: 'FIXED_WIDTH' },
        fields: 'width,widthType',
      },
    }
  );

  // Bordas limpas e discretas no cabeçalho (linha inferior azul marinho, demais invisíveis)
  const invisibleBorder = {
    color: { color: { rgbColor: { red: 1, green: 1, blue: 1 } } },
    width: { magnitude: 0, unit: 'PT' },
    dashStyle: 'SOLID',
  };
  const bottomBorder = {
    color: { color: { rgbColor: { red: 0.11, green: 0.184, blue: 0.341 } } },
    width: { magnitude: 1.5, unit: 'PT' },
    dashStyle: 'SOLID',
  };
  requests.push({
    updateTableCellStyle: {
      tableRange: {
        tableCellLocation: {
          tableStartLocation: { index: headerTableEl.startIndex },
          rowIndex: 0,
          columnIndex: 0,
        },
        rowSpan: 1,
        columnSpan: 3,
      },
      tableCellStyle: {
        borderTop: invisibleBorder,
        borderLeft: invisibleBorder,
        borderRight: invisibleBorder,
        borderBottom: bottomBorder,
        contentAlignment: 'MIDDLE',
      },
      fields: 'borderTop,borderLeft,borderRight,borderBottom,contentAlignment',
    },
  });

  // Insere textos em ordem decrescente de índice (direita -> centro -> esquerda)
  if (typeof centerStart === 'number') {
    requests.push(
      {
        insertText: {
          location: { index: centerStart },
          text: centerText,
        },
      },
      {
        updateParagraphStyle: {
          range: { startIndex: centerStart, endIndex: centerStart + centerText.length },
          paragraphStyle: { alignment: 'CENTER', spaceBelow: { magnitude: 2, unit: 'PT' } },
          fields: 'alignment,spaceBelow',
        },
      },
      {
        updateTextStyle: {
          range: { startIndex: centerStart, endIndex: centerStart + centerText.length },
          textStyle: {
            bold: true,
            fontSize: { magnitude: 9.5, unit: 'PT' },
            foregroundColor: { color: { rgbColor: { red: 0.11, green: 0.184, blue: 0.341 } } },
          },
          fields: 'bold,fontSize,foregroundColor',
        },
      }
    );
  }

  await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}:batchUpdate`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests }),
  });

  // Insere os logotipos oficiais via HTTPS público (não bloqueante se o ambiente estiver offline/localhost)
  if (typeof window !== 'undefined' && window.location.origin.startsWith('https://')) {
    const rightImgUrl = `${window.location.origin}/images/logo-escola-do-futuro.png`;
    const leftImgUrl = `${window.location.origin}/images/logo-silva-mello.png`;

    try {
      const imgRequests: Array<Record<string, unknown>> = [];
      // Ordem decrescente (direita antes da esquerda) para preservar índices
      if (typeof rightStart === 'number') {
        imgRequests.push(
          {
            updateParagraphStyle: {
              range: { startIndex: rightStart, endIndex: rightStart + 1 },
              paragraphStyle: { alignment: 'CENTER' },
              fields: 'alignment',
            },
          },
          {
            insertInlineImage: {
              location: { index: rightStart },
              uri: rightImgUrl,
              objectSize: {
                height: { magnitude: 54, unit: 'PT' },
                width: { magnitude: 54, unit: 'PT' },
              },
            },
          }
        );
      }
      if (typeof leftStart === 'number') {
        imgRequests.push(
          {
            updateParagraphStyle: {
              range: { startIndex: leftStart, endIndex: leftStart + 1 },
              paragraphStyle: { alignment: 'CENTER' },
              fields: 'alignment',
            },
          },
          {
            insertInlineImage: {
              location: { index: leftStart },
              uri: leftImgUrl,
              objectSize: {
                height: { magnitude: 58, unit: 'PT' },
                width: { magnitude: 52, unit: 'PT' },
              },
            },
          }
        );
      }
      if (imgRequests.length > 0) {
        await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}:batchUpdate`, accessToken, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requests: imgRequests }),
        });
      }
    } catch {
      // Fallback não bloqueante caso a URL de imagem esteja inacessível ao servidor do Google Docs
    }
  }
}

export async function syncStudentGoogleDoc(params: {
  accessToken: string;
  student: Student;
  occurrences: Occurrence[];
  alertLogs?: AlertResetLog[];
  turmaFolderId: string;
  anoLetivo: string;
}): Promise<{ docId: string; docUrl: string }> {
  const {
    accessToken,
    student,
    occurrences,
    alertLogs = [],
    turmaFolderId,
    anoLetivo,
  } = params;

  const { docId, docUrl } = await verifyOrCreateStudentDoc(
    accessToken,
    student,
    turmaFolderId
  );

  // Lê documento atual para preservar texto legado se o JSON ainda estiver vazio
  const currentRes = await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}`, accessToken);
  const currentDoc = (await currentRes.json()) as DocsDocument;
  const docPreservedLegacy = extractPreservedLegacySection(currentDoc);
  const legacy2025Text =
    (student.historico_2025 && student.historico_2025.trim()) ||
    docPreservedLegacy ||
    DEFAULT_LEGACY_TEXT;

  const bodyElements = currentDoc.body?.content || [];
  const lastElement = bodyElements[bodyElements.length - 1];
  const bodyEndIndex = lastElement?.endIndex || 1;

  // Deduplica ocorrências pelo occurrence_id e ordena cronologicamente
  const dedupMap = new Map<string, Occurrence>();
  for (const occ of occurrences) {
    if (occ.student_id === student.student_id) {
      dedupMap.set(occ.occurrence_id, occ);
    }
  }
  const studentOccurrences = Array.from(dedupMap.values()).sort((a, b) =>
    a.data.localeCompare(b.data)
  );

  const studentReferrals = alertLogs
    .filter((l) => l.student_id === student.student_id)
    .sort((a, b) => a.reset_at.localeCompare(b.reset_at));

  // Monta conteúdo estruturado em blocos de texto corrido (SEM TABELAS para ocorrências)
  interface TextSegment {
    text: string;
    bold?: boolean;
    fontSize?: number;
    color?: { red: number; green: number; blue: number };
    spaceBelow?: number;
  }

  const segments: TextSegment[] = [];
  const navy = { red: 0.11, green: 0.184, blue: 0.341 };
  const amber = { red: 0.85, green: 0.46, blue: 0.02 };
  const darkText = { red: 0.06, green: 0.09, blue: 0.16 };
  const mutedText = { red: 0.3, green: 0.36, blue: 0.44 };

  const pushSectionTitle = (title: string) => {
    segments.push({
      text: `${title}\n`,
      bold: true,
      fontSize: 11,
      color: navy,
      spaceBelow: 4,
    });
  };

  const pushKeyVal = (label: string, value: string) => {
    segments.push({ text: `${label}: `, bold: true, fontSize: 10, color: darkText });
    segments.push({ text: `${value}\n`, bold: false, fontSize: 10, color: darkText });
  };

  // Cabeçalho duplo (será substituído pela tabela 1x3 de logotipos + texto institucional)
  segments.push({ text: '[[CABECALHO_DUPLO]]\n\n', fontSize: 10, color: navy });

  // SEÇÃO 1: IDENTIFICAÇÃO
  pushSectionTitle('1. IDENTIFICAÇÃO DO ESTUDANTE');
  pushKeyVal('Nome Completo', student.nome_completo);
  pushKeyVal('ID Único (UUID)', student.student_id);
  if (student.id_seges) {
    pushKeyVal('ID SEGES', student.id_seges);
  }
  pushKeyVal(
    'Ano / Escolaridade / Turma / Turno',
    `${student.ano_escolaridade ? `${student.ano_escolaridade} · ` : ''}${student.turma} · Turno ${student.turno}`
  );
  pushKeyVal('Data de Nascimento', formatDateBr(student.data_nascimento));
  pushKeyVal('Filiação 1 (Mãe)', student.filiacao.mae || 'Não informada');
  pushKeyVal('Filiação 2 (Pai)', student.filiacao.pai || 'Não informada');
  if (student.endereco_unificado) {
    pushKeyVal('Endereço', student.endereco_unificado);
  }
  segments.push({ text: '\n', fontSize: 10, color: darkText });

  // SEÇÃO 2: CONTATOS E RESPONSÁVEIS
  pushSectionTitle('2. CONTATOS E RESPONSÁVEIS LEGAIS');
  if (student.contatos.length === 0) {
    segments.push({
      text: 'Nenhum telefone de responsável cadastrado.\n\n',
      fontSize: 10,
      color: mutedText,
    });
  } else {
    for (const c of student.contatos) {
      segments.push({
        text: `• ${c.nome || 'Responsável'} (${c.parentesco || 'Parentesco não informado'}) — Telefone: ${c.telefone || 'Não informado'}\n`,
        fontSize: 10,
        color: darkText,
      });
    }
    segments.push({ text: '\n', fontSize: 10, color: darkText });
  }

  // SEÇÃO 3: HISTÓRICO DISCIPLINAR 2025
  pushSectionTitle(LEGACY_START_MARKER);
  segments.push({
    text: `${legacy2025Text}\n\n`,
    fontSize: 10,
    color: darkText,
  });

  // SEÇÃO 4: REGISTRO CRONOLÓGICO DE OCORRÊNCIAS (ESTRITAMENTE EM BLOCOS DE PARÁGRAFO — SEM TABELAS)
  pushSectionTitle(`${LEGACY_END_MARKER} (${anoLetivo})`);
  if (studentOccurrences.length === 0) {
    segments.push({
      text: 'Nenhuma ocorrência disciplinar registrada neste ano letivo.\n\n',
      fontSize: 10,
      color: mutedText,
    });
  } else {
    studentOccurrences.forEach((occ, index) => {
      const num = index + 1;
      segments.push({
        text: `REGISTRO DE OCORRÊNCIA #${num} — ${formatDateBr(occ.data)} | CLASSIFICAÇÃO: ${occ.classificacao}\n`,
        bold: true,
        fontSize: 10.5,
        color: occ.classificacao === 'INFRACIONAL' ? { red: 0.86, green: 0.15, blue: 0.15 } : navy,
      });
      segments.push({
        text: 'Enquadramento Regimental (Por Extenso): ',
        bold: true,
        fontSize: 10,
        color: darkText,
      });
      segments.push({
        text: `${occ.artigo} · Inciso ${occ.inciso} — "${occ.texto_regimento}"\n`,
        fontSize: 10,
        color: darkText,
      });
      segments.push({
        text: 'Relato / Descrição do Fato: ',
        bold: true,
        fontSize: 10,
        color: darkText,
      });
      segments.push({
        text: `${occ.relato || 'Sem descrição complementar.'}\n`,
        fontSize: 10,
        color: darkText,
      });
      segments.push({
        text: 'Medida Educativa / Encaminhamento Aplicado: ',
        bold: true,
        fontSize: 10,
        color: darkText,
      });
      segments.push({
        text: `${occ.medida_aplicada || '—'}\n`,
        fontSize: 10,
        color: darkText,
      });
      segments.push({
        text: 'Responsável pelo Registro: ',
        bold: true,
        fontSize: 10,
        color: darkText,
      });
      // Exibe exclusivamente o nome de exibição do servidor (sem e-mail ou função técnica)
      const cleanAuthor = occ.responsavel_registro.replace(/\s*\([^)]*@[^)]*\)\s*/g, '').trim();
      segments.push({
        text: `${cleanAuthor || 'Equipe Escolar'}\n`,
        fontSize: 10,
        color: darkText,
      });
      segments.push({
        text: '────────────────────────────────────────────────────────────────────────\n\n',
        fontSize: 9,
        color: amber,
      });
    });
  }

  // SEÇÃO 5: ENCAMINHAMENTOS E RESOLUÇÕES DE ALERTAS (se houver)
  if (studentReferrals.length > 0) {
    pushSectionTitle('5. ENCAMINHAMENTOS E RESOLUÇÕES DE ALERTAS DISCIPLINARES');
    for (const ref of studentReferrals) {
      const cleanResp = ref.administrador_responsavel
        .replace(/\s*\([^)]*@[^)]*\)\s*/g, '')
        .trim();
      segments.push({
        text: `• Atendimento em ${formatDateBr(ref.data_atendimento || ref.reset_at.slice(0, 10))}${ref.tipo_encaminhamento ? ` | ${ref.tipo_encaminhamento}` : ''}\n`,
        bold: true,
        fontSize: 10,
        color: navy,
      });
      segments.push({
        text: `  Descrição: ${ref.justificativa}\n  Responsável: ${cleanResp} · Registrado em ${formatDateTimeBr(ref.reset_at)}\n\n`,
        fontSize: 10,
        color: darkText,
      });
    }
  }

  segments.push({
    text: 'Documento sincronizado automaticamente pelo Sistema de Gestão Escolar EEEM Dr. Silva Mello — Programa Escola do Futuro.',
    fontSize: 8.5,
    color: mutedText,
  });

  const fullText = segments.map((s) => s.text).join('');
  const requests: Array<Record<string, unknown>> = [];

  if (bodyEndIndex > 2) {
    requests.push({
      deleteContentRange: {
        range: {
          startIndex: 1,
          endIndex: bodyEndIndex - 1,
        },
      },
    });
  }

  requests.push({
    insertText: {
      location: { index: 1 },
      text: fullText,
    },
  });

  let cursor = 1;
  for (const seg of segments) {
    const start = cursor;
    const end = cursor + seg.text.length;
    cursor = end;
    if (end <= start) continue;

    requests.push({
      updateTextStyle: {
        range: { startIndex: start, endIndex: end },
        textStyle: {
          bold: Boolean(seg.bold),
          fontSize: { magnitude: seg.fontSize ?? 10, unit: 'PT' },
          foregroundColor: {
            color: { rgbColor: seg.color ?? darkText },
          },
        },
        fields: 'bold,fontSize,foregroundColor',
      },
    });
  }

  await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}:batchUpdate`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests }),
  });

  // Substitui [[CABECALHO_DUPLO]] pelo cabeçalho com os dois logotipos oficiais
  await insertDualInstitutionalHeader(accessToken, docId, anoLetivo);

  return { docId, docUrl };
}
