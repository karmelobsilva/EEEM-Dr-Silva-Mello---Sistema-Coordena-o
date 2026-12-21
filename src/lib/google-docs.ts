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

function extractPreservedTermosCiencia(doc: DocsDocument): string {
  const fullText = extractPlainTextFromElements(doc.body?.content || []);
  const marker = 'TERMO DE CIÊNCIA DE ATENDIMENTO PRESENCIAL';
  const idx = fullText.indexOf(marker);
  if (idx === -1) return '';
  return fullText.slice(idx).trim();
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
        await moveFileToFolder(
          accessToken,
          existing.id,
          turmaFolderId,
          undefined,
          expectedDocName
        );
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
 * texto oficial ao centro e Selo Escola do Futuro à direita) em tabela sem bordas de 3 colunas.
 */
async function insertDualInstitutionalHeader(
  accessToken: string,
  docId: string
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

  const centerStart = cells[1].content?.[0]?.startIndex;

  const centerText =
    `GOVERNO DO ESTADO DO ESPÍRITO SANTO\n` +
    `SECRETARIA DE ESTADO DA EDUCAÇÃO — SEDU\n` +
    `EEEM DR. SILVA MELLO\n` +
    `FICHA INDIVIDUAL DE ACOMPANHAMENTO DISCIPLINAR`;

  const requests: Array<Record<string, unknown>> = [];

  // Larguras das colunas do cabeçalho (esquerda 78pt, centro 312pt, direita 78pt)
  requests.push(
    {
      updateTableColumnProperties: {
        tableStartLocation: { index: headerTableEl.startIndex },
        columnIndices: [0],
        tableColumnProperties: { width: { magnitude: 78, unit: 'PT' }, widthType: 'FIXED_WIDTH' },
        fields: 'width,widthType',
      },
    },
    {
      updateTableColumnProperties: {
        tableStartLocation: { index: headerTableEl.startIndex },
        columnIndices: [1],
        tableColumnProperties: { width: { magnitude: 312, unit: 'PT' }, widthType: 'FIXED_WIDTH' },
        fields: 'width,widthType',
      },
    },
    {
      updateTableColumnProperties: {
        tableStartLocation: { index: headerTableEl.startIndex },
        columnIndices: [2],
        tableColumnProperties: { width: { magnitude: 78, unit: 'PT' }, widthType: 'FIXED_WIDTH' },
        fields: 'width,widthType',
      },
    }
  );

  // Tabela estritamente sem bordas
  const invisibleBorder = {
    color: { color: { rgbColor: { red: 1, green: 1, blue: 1 } } },
    width: { magnitude: 0, unit: 'PT' },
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
        borderBottom: invisibleBorder,
        contentAlignment: 'MIDDLE',
        paddingTop: { magnitude: 2, unit: 'PT' },
        paddingBottom: { magnitude: 2, unit: 'PT' },
        paddingLeft: { magnitude: 4, unit: 'PT' },
        paddingRight: { magnitude: 4, unit: 'PT' },
      },
      fields:
        'borderTop,borderLeft,borderRight,borderBottom,contentAlignment,paddingTop,paddingBottom,paddingLeft,paddingRight',
    },
  });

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
          paragraphStyle: {
            alignment: 'CENTER',
            lineSpacing: 115,
            spaceAbove: { magnitude: 0, unit: 'PT' },
            spaceBelow: { magnitude: 1, unit: 'PT' },
          },
          fields: 'alignment,lineSpacing,spaceAbove,spaceBelow',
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

  // Re-lê o documento após inserir o texto central para obter índices exatos e evitar sobreposição do logo direito
  if (typeof window !== 'undefined' && window.location.origin.startsWith('https://')) {
    const rightImgUrl = `${window.location.origin}/images/logo-escola-do-futuro.png`;
    const leftImgUrl = `${window.location.origin}/images/logo-silva-mello.png`;

    try {
      const refreshedRes = await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}`, accessToken);
      const refreshedDoc = (await refreshedRes.json()) as DocsDocument;
      const refreshedTableEl = (refreshedDoc.body?.content || []).find(
        (el) => el.table && typeof el.startIndex === 'number' && el.startIndex >= markerStart - 1
      );
      const refreshedCells = refreshedTableEl?.table?.tableRows?.[0]?.tableCells || [];
      if (refreshedCells.length < 3) return;

      const freshLeftStart = refreshedCells[0].content?.[0]?.startIndex;
      const freshRightStart = refreshedCells[2].content?.[0]?.startIndex;

      const imgRequests: Array<Record<string, unknown>> = [];
      // Ordem decrescente (célula direita antes da célula esquerda) com índices atualizados
      if (typeof freshRightStart === 'number') {
        imgRequests.push(
          {
            updateParagraphStyle: {
              range: { startIndex: freshRightStart, endIndex: freshRightStart + 1 },
              paragraphStyle: { alignment: 'CENTER' },
              fields: 'alignment',
            },
          },
          {
            insertInlineImage: {
              location: { index: freshRightStart },
              uri: rightImgUrl,
              objectSize: {
                height: { magnitude: 52, unit: 'PT' },
                width: { magnitude: 52, unit: 'PT' },
              },
            },
          }
        );
      }
      if (typeof freshLeftStart === 'number') {
        imgRequests.push(
          {
            updateParagraphStyle: {
              range: { startIndex: freshLeftStart, endIndex: freshLeftStart + 1 },
              paragraphStyle: { alignment: 'CENTER' },
              fields: 'alignment',
            },
          },
          {
            insertInlineImage: {
              location: { index: freshLeftStart },
              uri: leftImgUrl,
              objectSize: {
                height: { magnitude: 56, unit: 'PT' },
                width: { magnitude: 50, unit: 'PT' },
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

/**
 * Insere tabela estruturada com o Histórico Disciplinar do Ano Anterior
 * imediatamente abaixo da identificação do estudante.
 */
async function insertPreviousYearTable(
  accessToken: string,
  docId: string,
  student: Student
): Promise<void> {
  const docRes = await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}`, accessToken);
  const doc = (await docRes.json()) as DocsDocument;
  const marker = '[[TABELA_HISTORICO_ANTERIOR]]';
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
            rows: 5,
            columns: 2,
            location: { index: markerStart },
          },
        },
      ],
    }),
  });

  const updatedRes = await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}`, accessToken);
  const updatedDoc = (await updatedRes.json()) as DocsDocument;
  const tableEl = (updatedDoc.body?.content || []).find(
    (el) => el.table && typeof el.startIndex === 'number' && el.startIndex >= markerStart - 1
  );
  const tableRows = tableEl?.table?.tableRows || [];
  if (!tableEl?.startIndex || tableRows.length < 5) return;

  const hist = student.historico_ano_anterior;
  const atosLeves = hist ? String(Math.max(0, Math.floor(hist.atosLeves || 0))) : '0';
  const atosGraves = hist ? String(Math.max(0, Math.floor(hist.atosGraves || 0))) : '0';
  const atosInfracionais = hist
    ? String(Math.max(0, Math.floor(hist.atosInfracionais || 0)))
    : '0';
  const suspensoes =
    hist?.suspensoes && hist.suspensoes.trim()
      ? hist.suspensoes.trim()
      : 'Nenhuma suspensão registrada';

  const matrix: Array<[string, string]> = [
    ['Indicador Disciplinar (Ano Anterior)', 'Registro'],
    ['Número de atos disciplinares leves', atosLeves],
    ['Número de atos disciplinares graves', atosGraves],
    ['Número de atos infracionais', atosInfracionais],
    ['Identificação das suspensões', suspensoes],
  ];

  const requests: Array<Record<string, unknown>> = [];

  // Larguras das colunas (esquerda 260pt, direita 208pt)
  requests.push(
    {
      updateTableColumnProperties: {
        tableStartLocation: { index: tableEl.startIndex },
        columnIndices: [0],
        tableColumnProperties: { width: { magnitude: 260, unit: 'PT' }, widthType: 'FIXED_WIDTH' },
        fields: 'width,widthType',
      },
    },
    {
      updateTableColumnProperties: {
        tableStartLocation: { index: tableEl.startIndex },
        columnIndices: [1],
        tableColumnProperties: { width: { magnitude: 208, unit: 'PT' }, widthType: 'FIXED_WIDTH' },
        fields: 'width,widthType',
      },
    }
  );

  const borderStyle = {
    color: { color: { rgbColor: { red: 0.8, green: 0.84, blue: 0.88 } } },
    width: { magnitude: 0.75, unit: 'PT' },
    dashStyle: 'SOLID',
  };

  // Estilo geral das células
  requests.push({
    updateTableCellStyle: {
      tableRange: {
        tableCellLocation: {
          tableStartLocation: { index: tableEl.startIndex },
          rowIndex: 0,
          columnIndex: 0,
        },
        rowSpan: 5,
        columnSpan: 2,
      },
      tableCellStyle: {
        borderTop: borderStyle,
        borderBottom: borderStyle,
        borderLeft: borderStyle,
        borderRight: borderStyle,
        contentAlignment: 'MIDDLE',
        paddingTop: { magnitude: 5, unit: 'PT' },
        paddingBottom: { magnitude: 5, unit: 'PT' },
        paddingLeft: { magnitude: 8, unit: 'PT' },
        paddingRight: { magnitude: 8, unit: 'PT' },
      },
      fields:
        'borderTop,borderBottom,borderLeft,borderRight,contentAlignment,paddingTop,paddingBottom,paddingLeft,paddingRight',
    },
  });

  // Fundo azul marinho institucional no cabeçalho da tabela
  requests.push({
    updateTableCellStyle: {
      tableRange: {
        tableCellLocation: {
          tableStartLocation: { index: tableEl.startIndex },
          rowIndex: 0,
          columnIndex: 0,
        },
        rowSpan: 1,
        columnSpan: 2,
      },
      tableCellStyle: {
        backgroundColor: { color: { rgbColor: { red: 0.11, green: 0.184, blue: 0.341 } } },
      },
      fields: 'backgroundColor',
    },
  });

  // Fundo suave na coluna de rótulos (linhas 1 a 4)
  requests.push({
    updateTableCellStyle: {
      tableRange: {
        tableCellLocation: {
          tableStartLocation: { index: tableEl.startIndex },
          rowIndex: 1,
          columnIndex: 0,
        },
        rowSpan: 4,
        columnSpan: 1,
      },
      tableCellStyle: {
        backgroundColor: { color: { rgbColor: { red: 0.97, green: 0.98, blue: 0.99 } } },
      },
      fields: 'backgroundColor',
    },
  });

  // Inserção dos textos em ordem estritamente decrescente de startIndex (de baixo para cima)
  for (let r = matrix.length - 1; r >= 0; r--) {
    const cells = tableRows[r]?.tableCells || [];
    for (let c = 1; c >= 0; c--) {
      const cellStart = cells[c]?.content?.[0]?.startIndex;
      const cellText = matrix[r][c];
      if (typeof cellStart !== 'number' || !cellText) continue;

      const isHeader = r === 0;
      const isLabelCol = c === 0 && !isHeader;
      const isNumericCell = c === 1 && r >= 1 && r <= 3;

      requests.push(
        {
          insertText: {
            location: { index: cellStart },
            text: cellText,
          },
        },
        {
          updateParagraphStyle: {
            range: { startIndex: cellStart, endIndex: cellStart + cellText.length },
            paragraphStyle: {
              alignment: isNumericCell || (isHeader && c === 1) ? 'CENTER' : 'START',
              spaceAbove: { magnitude: 0, unit: 'PT' },
              spaceBelow: { magnitude: 0, unit: 'PT' },
            },
            fields: 'alignment,spaceAbove,spaceBelow',
          },
        },
        {
          updateTextStyle: {
            range: { startIndex: cellStart, endIndex: cellStart + cellText.length },
            textStyle: {
              bold: isHeader || isLabelCol || isNumericCell,
              fontSize: { magnitude: isHeader ? 9.5 : 9.5, unit: 'PT' },
              foregroundColor: {
                color: {
                  rgbColor: isHeader
                    ? { red: 1, green: 1, blue: 1 }
                    : { red: 0.06, green: 0.09, blue: 0.16 },
                },
              },
            },
            fields: 'bold,fontSize,foregroundColor',
          },
        }
      );
    }
  }

  await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}:batchUpdate`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests }),
  });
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
  const preservedTermos = extractPreservedTermosCiencia(currentDoc);
  const complementaryNotes =
    (student.historico_ano_anterior?.observacoes &&
      student.historico_ano_anterior.observacoes.trim()) ||
    (student.historico_2025 && student.historico_2025.trim()) ||
    docPreservedLegacy ||
    '';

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
    spaceAbove?: number;
    spaceBelow?: number;
    alignment?: 'CENTER' | 'START';
    shadingRgb?: { red: number; green: number; blue: number };
    borderRgb?: { red: number; green: number; blue: number };
  }

  const segments: TextSegment[] = [];
  const navy = { red: 0.11, green: 0.184, blue: 0.341 };
  const amber = { red: 0.85, green: 0.46, blue: 0.02 };
  const dangerRed = { red: 0.863, green: 0.149, blue: 0.149 };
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

  // Cabeçalho duplo (será substituído pela tabela 1x3 sem bordas com logotipos e texto oficial)
  segments.push({ text: '[[CABECALHO_DUPLO]]\n\n', fontSize: 10, color: navy });

  if (student.status === 'Transferido') {
    const formattedTransferDate = student.data_transferencia
      ? formatDateBr(student.data_transferencia)
      : '';
    const transferBannerText = formattedTransferDate
      ? `SITUAÇÃO: ESTUDANTE TRANSFERIDO DE ESCOLA EM ${formattedTransferDate}\n`
      : 'SITUAÇÃO: ESTUDANTE TRANSFERIDO DE ESCOLA\n';
    segments.push({
      text: transferBannerText,
      bold: true,
      fontSize: 11,
      color: dangerRed,
      alignment: 'CENTER',
      spaceAbove: 6,
      spaceBelow: 10,
      shadingRgb: { red: 0.996, green: 0.949, blue: 0.949 },
      borderRgb: { red: 0.94, green: 0.45, blue: 0.45 },
    });
    segments.push({ text: '\n', fontSize: 6, color: darkText });
  }

  // SEÇÃO 1: IDENTIFICAÇÃO DO ESTUDANTE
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

  // SEÇÃO 2: HISTÓRICO DISCIPLINAR DO ANO ANTERIOR (TABELA LOGO ABAIXO DA IDENTIFICAÇÃO)
  pushSectionTitle('2. HISTÓRICO DISCIPLINAR DO ANO ANTERIOR');
  segments.push({ text: '[[TABELA_HISTORICO_ANTERIOR]]\n', fontSize: 10, color: darkText });
  if (complementaryNotes) {
    pushKeyVal('Observações complementares (ano anterior)', complementaryNotes);
  }
  segments.push({ text: '\n', fontSize: 10, color: darkText });

  // SEÇÃO 3: CONTATOS E RESPONSÁVEIS LEGAIS
  pushSectionTitle('3. CONTATOS E RESPONSÁVEIS LEGAIS');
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

  // SEÇÃO 4: REGISTRO CRONOLÓGICO DE OCORRÊNCIAS (ESTRITAMENTE EM BLOCOS DE PARÁGRAFO — SEM TABELAS)
  const disciplinaryOccurrences = studentOccurrences.filter(
    (occ) => occ.classificacao !== 'RELATO'
  );
  const relatoOccurrences = studentOccurrences.filter(
    (occ) => occ.classificacao === 'RELATO'
  );

  pushSectionTitle(`${LEGACY_END_MARKER} (${anoLetivo})`);
  if (disciplinaryOccurrences.length === 0) {
    segments.push({
      text: 'Nenhuma ocorrência disciplinar registrada neste ano letivo.\n\n',
      fontSize: 10,
      color: mutedText,
    });
  } else {
    disciplinaryOccurrences.forEach((occ, index) => {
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
      if (typeof occ.suspensao_dias === 'number' && occ.suspensao_dias > 0) {
        segments.push({
          text: 'Suspensão Aplicada: ',
          bold: true,
          fontSize: 10,
          color: { red: 0.86, green: 0.15, blue: 0.15 },
        });
        segments.push({
          text: `${occ.suspensao_dias} dia(s)\n`,
          bold: true,
          fontSize: 10,
          color: { red: 0.86, green: 0.15, blue: 0.15 },
        });
      }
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

  // Seção fisicamente separada para registros de RELATO (sem numeração de ocorrência)
  if (relatoOccurrences.length > 0) {
    pushSectionTitle(`REGISTROS DE RELATOS E OBSERVAÇÕES (${anoLetivo})`);
    relatoOccurrences.forEach((rel) => {
      segments.push({
        text: `RELATO / OBSERVAÇÃO — ${formatDateBr(rel.data)}\n`,
        bold: true,
        fontSize: 10.5,
        color: { red: 0.11, green: 0.31, blue: 0.85 },
      });
      if (rel.artigo) {
        segments.push({
          text: 'Referência Regimental: ',
          bold: true,
          fontSize: 10,
          color: darkText,
        });
        segments.push({
          text: `${rel.artigo}${rel.inciso ? ` · Inciso ${rel.inciso}` : ''}\n`,
          fontSize: 10,
          color: darkText,
        });
      }
      segments.push({
        text: 'Descrição: ',
        bold: true,
        fontSize: 10,
        color: darkText,
      });
      segments.push({
        text: `${rel.relato || 'Sem descrição complementar.'}\n`,
        fontSize: 10,
        color: darkText,
      });
      segments.push({
        text: 'Encaminhamento / Observação: ',
        bold: true,
        fontSize: 10,
        color: darkText,
      });
      segments.push({
        text: `${rel.medida_aplicada || '—'}\n`,
        fontSize: 10,
        color: darkText,
      });
      segments.push({
        text: 'Responsável pelo Registro: ',
        bold: true,
        fontSize: 10,
        color: darkText,
      });
      const cleanAuthor = rel.responsavel_registro.replace(/\s*\([^)]*@[^)]*\)\s*/g, '').trim();
      segments.push({
        text: `${cleanAuthor || 'Equipe Escolar'}\n`,
        fontSize: 10,
        color: darkText,
      });
      segments.push({
        text: '────────────────────────────────────────────────────────────────────────\n\n',
        fontSize: 9,
        color: mutedText,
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

  if (preservedTermos) {
    segments.push({
      text: `\n\n${preservedTermos}`,
      fontSize: 10,
      color: darkText,
    });
  }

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

    if (
      seg.alignment ||
      seg.spaceAbove !== undefined ||
      seg.spaceBelow !== undefined ||
      seg.shadingRgb ||
      seg.borderRgb
    ) {
      const paragraphStyle: Record<string, unknown> = {};
      const fieldNames: string[] = [];

      if (seg.alignment) {
        paragraphStyle.alignment = seg.alignment;
        fieldNames.push('alignment');
      }
      if (seg.spaceAbove !== undefined) {
        paragraphStyle.spaceAbove = { magnitude: seg.spaceAbove, unit: 'PT' };
        fieldNames.push('spaceAbove');
      }
      if (seg.spaceBelow !== undefined) {
        paragraphStyle.spaceBelow = { magnitude: seg.spaceBelow, unit: 'PT' };
        fieldNames.push('spaceBelow');
      }
      if (seg.shadingRgb) {
        paragraphStyle.shading = {
          backgroundColor: { color: { rgbColor: seg.shadingRgb } },
        };
        fieldNames.push('shading');
      }
      if (seg.borderRgb) {
        const borderSpec = {
          color: { color: { rgbColor: seg.borderRgb } },
          width: { magnitude: 1, unit: 'PT' },
          padding: { magnitude: 6, unit: 'PT' },
          dashStyle: 'SOLID',
        };
        paragraphStyle.borderTop = borderSpec;
        paragraphStyle.borderBottom = borderSpec;
        paragraphStyle.borderLeft = borderSpec;
        paragraphStyle.borderRight = borderSpec;
        fieldNames.push('borderTop', 'borderBottom', 'borderLeft', 'borderRight');
      }

      if (fieldNames.length > 0) {
        requests.push({
          updateParagraphStyle: {
            range: { startIndex: start, endIndex: end },
            paragraphStyle,
            fields: fieldNames.join(','),
          },
        });
      }
    }
  }

  await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}:batchUpdate`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests }),
  });

  // Substitui primeiro a tabela abaixo da identificação e depois o cabeçalho superior
  await insertPreviousYearTable(accessToken, docId, student);
  await insertDualInstitutionalHeader(accessToken, docId);

  return { docId, docUrl };
}

/**
 * Insere ao final do Google Doc do estudante o bloco formal de Termo de Ciência
 * após a conclusão de atendimento presencial do responsável.
 */
export async function appendTermoCienciaGoogleDoc(params: {
  accessToken: string;
  student: Student;
  responsavelNome: string;
  dataAtendimento: string;
  setor?: string;
  turmaFolderId: string;
  anoLetivo: string;
  occurrences: Occurrence[];
  alertLogs?: AlertResetLog[];
}): Promise<{ docId: string; docUrl: string }> {
  const {
    accessToken,
    student,
    responsavelNome,
    dataAtendimento,
    setor,
    turmaFolderId,
    anoLetivo,
    occurrences,
    alertLogs = [],
  } = params;

  let docId = student.google_doc_id || '';
  let docUrl =
    student.google_doc_url ||
    (docId ? `https://docs.google.com/document/d/${docId}/edit` : '');

  if (!docId) {
    const synced = await syncStudentGoogleDoc({
      accessToken,
      student,
      occurrences,
      alertLogs,
      turmaFolderId,
      anoLetivo,
    });
    docId = synced.docId;
    docUrl = synced.docUrl;
  }

  const docRes = await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}`, accessToken);
  const currentDoc = (await docRes.json()) as DocsDocument;
  const bodyElements = currentDoc.body?.content || [];
  const lastEl = bodyElements[bodyElements.length - 1];
  const insertAt = Math.max(1, (lastEl?.endIndex || 2) - 1);

  const cleanResp = responsavelNome.trim() || 'Responsável Legal';
  const formattedDate = formatDateBr(dataAtendimento || new Date().toISOString().slice(0, 10));
  const setorLabel = setor ? `Setor de Atendimento: ${setor}\n` : '';

  const titleText = 'TERMO DE CIÊNCIA DE ATENDIMENTO PRESENCIAL\n';
  const bodyText =
    `Declaro para os devidos fins que compareci à EEEM Dr. Silva Mello na data abaixo indicada, ` +
    `tendo tomado ciência formal dos registros disciplinares, orientações pedagógicas e encaminhamentos ` +
    `referentes ao(à) estudante ${student.nome_completo} (${student.turma} · Turno ${student.turno}).\n` +
    `Responsável que compareceu: ${cleanResp}\n` +
    `Data do Atendimento: ${formattedDate}\n` +
    setorLabel +
    `\n` +
    `____________________________________________________________\n` +
    `Assinatura do(a) Responsável Legal (${cleanResp})\n\n` +
    `____________________________________________________________\n` +
    `Assinatura do(a) Profissional / Equipe Escolar\n`;

  const fullBlock = `\n${titleText}${bodyText}`;
  const titleStart = insertAt + 1;
  const titleEnd = titleStart + titleText.length;
  const blockEnd = insertAt + fullBlock.length;

  const navy = { red: 0.11, green: 0.184, blue: 0.341 };
  const darkText = { red: 0.06, green: 0.09, blue: 0.16 };

  const requests: Array<Record<string, unknown>> = [
    {
      insertText: {
        location: { index: insertAt },
        text: fullBlock,
      },
    },
    {
      updateParagraphStyle: {
        range: { startIndex: titleStart, endIndex: titleEnd },
        paragraphStyle: {
          alignment: 'CENTER',
          spaceAbove: { magnitude: 14, unit: 'PT' },
          spaceBelow: { magnitude: 6, unit: 'PT' },
        },
        fields: 'alignment,spaceAbove,spaceBelow',
      },
    },
    {
      updateTextStyle: {
        range: { startIndex: titleStart, endIndex: titleEnd },
        textStyle: {
          bold: true,
          fontSize: { magnitude: 11, unit: 'PT' },
          foregroundColor: { color: { rgbColor: navy } },
        },
        fields: 'bold,fontSize,foregroundColor',
      },
    },
    {
      updateParagraphStyle: {
        range: { startIndex: titleEnd, endIndex: blockEnd },
        paragraphStyle: {
          alignment: 'START',
          lineSpacing: 120,
          spaceAbove: { magnitude: 4, unit: 'PT' },
          spaceBelow: { magnitude: 4, unit: 'PT' },
        },
        fields: 'alignment,lineSpacing,spaceAbove,spaceBelow',
      },
    },
    {
      updateTextStyle: {
        range: { startIndex: titleEnd, endIndex: blockEnd },
        textStyle: {
          bold: false,
          fontSize: { magnitude: 10, unit: 'PT' },
          foregroundColor: { color: { rgbColor: darkText } },
        },
        fields: 'bold,fontSize,foregroundColor',
      },
    },
  ];

  await docsFetch(`${DOCS_API}/${encodeURIComponent(docId)}:batchUpdate`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests }),
  });

  return { docId, docUrl };
}
