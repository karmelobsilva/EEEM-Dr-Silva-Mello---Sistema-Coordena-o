import { Turno, Student, StudentContact } from '../types/school';

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function normalizeTextKey(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function normalizeComparableName(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTurma(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!cleaned) return 'Turma 01';

  // Se vier "1", "01", "turma 1", "Turma 01" -> "Turma 01"
  const pureNum = cleaned.match(/^(?:turma\s*)?0*(\d{1,2})$/i);
  if (pureNum) {
    return `Turma ${pureNum[1].padStart(2, '0')}`;
  }

  // Se já começa com "Turma ", normaliza espaçamento
  if (/^turma\s+/i.test(cleaned)) {
    const rest = cleaned.replace(/^turma\s+/i, '').trim();
    const numRest = rest.match(/^0*(\d{1,2})$/);
    if (numRest) {
      return `Turma ${numRest[1].padStart(2, '0')}`;
    }
    return `Turma ${rest}`;
  }

  return cleaned;
}

export function turmaToFolderName(turma: string): string {
  return normalizeTurma(turma)
    .replace(/\s+/g, '_')
    .replace(/[^\p{L}\p{N}_-]/gu, '');
}

export function normalizeTurno(raw: string): Turno {
  const val = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  if (val.includes('integral') || val.includes('tempo integral')) {
    return 'Integral';
  }
  return 'Matutino';
}

export function normalizeDateIso(raw: string | number | Date): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const utcDays = Math.floor(raw - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const str = String(raw || '').trim();
  if (!str) return '';

  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  const brMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2].padStart(2, '0')}-${brMatch[1].padStart(2, '0')}`;
  }

  return str;
}

export function formatDateBr(isoOrStr: string): string {
  if (!isoOrStr) return '—';
  const iso = isoOrStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return `${iso[3]}/${iso[2]}/${iso[1]}`;
  }
  return isoOrStr;
}

export function formatDateTimeBr(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

/**
 * Verifica se o estudante possui 18 anos completos ou mais na data local atual.
 * Aceita formatos YYYY-MM-DD (ISO) ou DD/MM/YYYY. Retorna false se ausente/inválido.
 */
export function isStudentAdult(dataNascimento: string | undefined): boolean {
  if (!dataNascimento) return false;
  const raw = dataNascimento.trim();
  if (!raw) return false;

  let year: number;
  let month: number;
  let day: number;

  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const brMatch = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (brMatch) {
    day = Number(brMatch[1]);
    month = Number(brMatch[2]);
    year = Number(brMatch[3]);
  } else {
    return false;
  }

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1900 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false;
  }

  const birthDate = new Date(year, month - 1, day);
  if (
    birthDate.getFullYear() !== year ||
    birthDate.getMonth() !== month - 1 ||
    birthDate.getDate() !== day
  ) {
    return false;
  }

  const today = new Date();
  let age = today.getFullYear() - year;
  const monthDiff = today.getMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) {
    age -= 1;
  }

  return age >= 18;
}

export function sanitizeExternalUrl(url: string | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

export function getStudentInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'ES';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function splitPhoneList(rawPhones: string): string[] {
  if (!rawPhones) return [];
  const parts = rawPhones
    .split(/[\/;|,\n]+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 6);
  return Array.from(new Set(parts));
}

/**
 * Parser compatível com a planilha oficial SEGES de 12 colunas:
 * ID_SEGES, Nome_Completo, Data_Nascimento, Turno, Ano_Escolaridade, Turma,
 * Filiacao_1, Filiacao_2, Nome_Responsavel, Parentesco_Responsavel, Telefones, Endereco_Unificado
 * e retrocompatível com colunas legadas (nome_completo, mae, pai, telefone, parentesco, foto_url).
 */
export function parseSpreadsheetRowToStudent(
  row: Record<string, unknown>,
  defaultTurno: Turno
): Omit<Student, 'student_id' | 'created_at' | 'updated_at'> | null {
  const normalizedMap: Record<string, unknown> = {};
  const strMap: Record<string, string> = {};

  for (const [k, v] of Object.entries(row)) {
    const cleanKey = normalizeTextKey(k);
    if (!cleanKey) continue;
    normalizedMap[cleanKey] = v;
    strMap[cleanKey] = String(v ?? '').trim();
  }

  const nome =
    strMap['nomecompleto'] ||
    strMap['nome'] ||
    strMap['estudante'] ||
    strMap['aluno'] ||
    '';

  if (!nome) return null;

  const idSeges =
    strMap['idseges'] ||
    strMap['seges'] ||
    strMap['codigoaluno'] ||
    strMap['ra'] ||
    '';

  const anoEscolaridade =
    strMap['anoescolaridade'] ||
    strMap['serie'] ||
    strMap['etapa'] ||
    '';

  const rawTurma =
    strMap['turma'] ||
    strMap['classe'] ||
    anoEscolaridade ||
    'Turma 01';

  const rawTurno = strMap['turno'] || defaultTurno;
  const rawNasc = normalizedMap['datanascimento'] ??
    normalizedMap['nascimento'] ??
    normalizedMap['datadenascimento'] ??
    normalizedMap['dtnasc'] ??
    '';

  // Filiação: suporta Filiacao_1 / Filiacao_2 (padrão SEGES) e mae / pai (retrocompatível)
  let maeFinal =
    strMap['filiacao1'] ||
    strMap['mae'] ||
    strMap['nomemae'] ||
    strMap['nomedamae'] ||
    strMap['filiacaomae'] ||
    '';

  let paiFinal =
    strMap['filiacao2'] ||
    strMap['pai'] ||
    strMap['nomepai'] ||
    strMap['nomedopai'] ||
    strMap['filiacaopai'] ||
    '';

  const filiacaoConcat = strMap['filiacao'] || '';
  if (!maeFinal && !paiFinal && filiacaoConcat) {
    const split = filiacaoConcat.split(/[\/;|]/).map((s) => s.trim());
    maeFinal = split[0] || '';
    paiFinal = split[1] || '';
  }

  const nomeResponsavel =
    strMap['nomeresponsavel'] ||
    strMap['responsavel'] ||
    strMap['nomecontato'] ||
    strMap['contato1nome'] ||
    maeFinal ||
    paiFinal ||
    'Responsável Legal';

  const parentescoResponsavel =
    strMap['parentescoresponsavel'] ||
    strMap['parentesco'] ||
    strMap['parentesco1'] ||
    (maeFinal ? 'Mãe / Responsável' : 'Responsável Legal');

  const enderecoUnificado =
    strMap['enderecounificado'] ||
    strMap['endereco'] ||
    strMap['logradouro'] ||
    '';

  const contatos: StudentContact[] = [];

  // Novo padrão SEGES: coluna "Telefones" podendo conter 1 ou vários números separados
  const telefonesRaw = strMap['telefones'] || '';
  const telefonesSplit = splitPhoneList(telefonesRaw);

  if (telefonesSplit.length > 0) {
    telefonesSplit.forEach((tel, idx) => {
      contatos.push({
        nome: idx === 0 ? nomeResponsavel : `${nomeResponsavel} (Contato ${idx + 1})`,
        telefone: tel,
        parentesco: parentescoResponsavel,
      });
    });
  } else {
    const tel1 =
      strMap['telefone'] ||
      strMap['telefone1'] ||
      strMap['celular'] ||
      strMap['contato'] ||
      '';
    if (tel1) {
      contatos.push({
        nome: nomeResponsavel,
        telefone: tel1,
        parentesco: parentescoResponsavel,
      });
    }

    const tel2 = strMap['telefone2'] || strMap['celular2'] || '';
    if (tel2) {
      contatos.push({
        nome: strMap['contato2nome'] || paiFinal || 'Contato Secundário',
        telefone: tel2,
        parentesco: strMap['parentesco2'] || (paiFinal ? 'Pai' : 'Familiar'),
      });
    }
  }

  const fotoUrl = sanitizeExternalUrl(strMap['fotourl'] || strMap['foto'] || '');
  const historico2025 = strMap['historico2025'] || strMap['historicoanterior'] || '';

  return {
    id_seges: idSeges || undefined,
    nome_completo: nome.replace(/\s+/g, ' ').trim(),
    data_nascimento: normalizeDateIso(rawNasc as string | number | Date),
    ano_escolaridade: anoEscolaridade || undefined,
    endereco_unificado: enderecoUnificado || undefined,
    filiacao: {
      mae: maeFinal,
      pai: paiFinal,
    },
    contatos,
    turma: normalizeTurma(rawTurma),
    turno: normalizeTurno(rawTurno),
    foto_url: fotoUrl,
    historico_2025: historico2025 || undefined,
  };
}

/**
 * Calcula similaridade entre um nome detectado em PDF (Carômetro) e o nome do estudante.
 */
export function scoreStudentNameMatch(detectedName: string, candidateName: string): number {
  const a = normalizeComparableName(detectedName);
  const b = normalizeComparableName(candidateName);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (b.includes(a) || a.includes(b)) return 0.9;

  const tokensA = a.split(' ').filter((t) => t.length > 1);
  const tokensB = b.split(' ').filter((t) => t.length > 1);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  let matches = 0;
  for (const ta of tokensA) {
    if (tokensB.some((tb) => tb === ta || (ta.length >= 4 && tb.startsWith(ta)))) {
      matches++;
    }
  }
  return matches / Math.max(tokensA.length, tokensB.length);
}
