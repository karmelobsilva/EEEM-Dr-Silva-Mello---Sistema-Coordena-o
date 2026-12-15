import {
  OfficialCalendarCategory,
  OfficialCalendarEntry,
  SEDU_2026_OFICIAL,
  SEDU_2026_TRIMESTRES,
} from '../data/calendario-sedu-2026';
import { CalendarEvent, CalendarEventCategory } from '../types/school';
import { formatDateBr, generateUuid } from './normalizers';

const STRATEGIC_SEDU_2026_IDS = new Set<string>([
  // Conselhos de Classe
  'sedu-2026-cca-1',
  'sedu-2026-cc-1',
  'sedu-2026-cca-2',
  'sedu-2026-cc-2',
  'sedu-2026-cca-3',
  'sedu-2026-cc-3',
  'sedu-2026-ccf',
  // Recuperação Trimestral, Final e EER
  'sedu-2026-rec-1',
  'sedu-2026-rec-2',
  'sedu-2026-rec-final',
  'sedu-2026-eer',
  // Avaliação Diagnóstica
  'sedu-2026-av-diagnostica',
  // Avaliações Externas (PAEBES / AMA)
  'sedu-2026-ama-1',
  'sedu-2026-ama-2',
  'sedu-2026-ama-3',
  'sedu-2026-paebes',
  // Reuniões Pedagógicas / Planejamento (JPP / FPM)
  'sedu-2026-jpp-1',
  'sedu-2026-fpm-diurno-1',
  'sedu-2026-fpm-diurno-2',
  'sedu-2026-jpp-2',
  'sedu-2026-fpm-diurno-3',
]);

function parseIsoDateUtc(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(Date.UTC(year, month, day));
}

function formatUtcToIso(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildOfficialHolidaySet(): Set<string> {
  const set = new Set<string>();
  for (const item of SEDU_2026_OFICIAL) {
    if (item.categoria !== 'FERIADO' && item.categoria !== 'RECESSO') continue;
    const dates = expandDatesInRange(item.dataInicio, item.dataFim || item.dataInicio, {
      skipWeekends: false,
      skipHolidays: false,
      maxDays: 40,
    });
    for (const d of dates) set.add(d);
  }
  return set;
}

const SEDU_2026_HOLIDAY_DATES = buildOfficialHolidaySet();

export function expandDatesInRange(
  startIso: string,
  endIso: string,
  options?: {
    skipWeekends?: boolean;
    skipHolidays?: boolean;
    maxDays?: number;
  }
): string[] {
  const start = parseIsoDateUtc(startIso);
  const end = parseIsoDateUtc(endIso || startIso);
  if (!start || !end || end.getTime() < start.getTime()) {
    return startIso ? [startIso] : [];
  }

  const maxDays = options?.maxDays ?? 60;
  const skipWeekends = Boolean(options?.skipWeekends);
  const skipHolidays = Boolean(options?.skipHolidays);

  const result: string[] = [];
  const cursor = new Date(start.getTime());
  let guard = 0;

  while (cursor.getTime() <= end.getTime() && guard < 400 && result.length < maxDays) {
    guard += 1;
    const dow = cursor.getUTCDay();
    const iso = formatUtcToIso(cursor);
    const isWeekend = dow === 0 || dow === 6;
    const isHoliday = skipHolidays && SEDU_2026_HOLIDAY_DATES.has(iso);

    if ((!skipWeekends || !isWeekend) && !isHoliday) {
      result.push(iso);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  if (result.length === 0 && startIso) {
    return [startIso];
  }
  return result;
}

export function mapOfficialCategoryToSchoolCategory(
  cat: OfficialCalendarCategory
): CalendarEventCategory {
  switch (cat) {
    case 'CONSELHO':
      return 'CONSELHO';
    case 'AVALIACAO':
    case 'RECUPERACAO':
      return 'AVALIACAO';
    case 'PLANEJAMENTO':
      return 'REUNIAO';
    case 'FERIADO':
    case 'RECESSO':
    case 'FERIAS':
      return 'RECESSO';
    case 'TRIMESTRE':
    case 'COMEMORATIVA':
    default:
      return 'LETIVO';
  }
}

function buildOfficialDescription(entry: OfficialCalendarEntry, isLongRangeSummary = false): string {
  const parts: string[] = [entry.detalhes];
  if (isLongRangeSummary && entry.dataFim) {
    parts.push(
      `Período oficial completo: ${formatDateBr(entry.dataInicio)} a ${formatDateBr(entry.dataFim)}.`
    );
  }
  if (entry.publicoAlvo) {
    parts.push(`Público-alvo: ${entry.publicoAlvo}.`);
  }
  if (entry.referenciaLegal) {
    parts.push(`Referência: ${entry.referenciaLegal}.`);
  }
  return parts.join(' ');
}

export function convertOfficialEntryToSchoolEvents(
  entry: OfficialCalendarEntry,
  anoLetivo: string,
  createdBy: string,
  deterministicIds = false
): CalendarEvent[] {
  const start = parseIsoDateUtc(entry.dataInicio);
  const end = parseIsoDateUtc(entry.dataFim || entry.dataInicio);
  const spanDays =
    start && end
      ? Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1
      : 1;

  // Períodos longos (> 25 dias, como trimestres, férias ou recuperação paralela) geram marco único na data de início
  const isLongRange = spanDays > 25;
  const isRecessoOrFeriado =
    entry.categoria === 'FERIADO' ||
    entry.categoria === 'RECESSO' ||
    entry.categoria === 'FERIAS';

  const dates = isLongRange
    ? [entry.dataInicio]
    : expandDatesInRange(entry.dataInicio, entry.dataFim || entry.dataInicio, {
        skipWeekends: !isRecessoOrFeriado,
        skipHolidays: !isRecessoOrFeriado,
        maxDays: 25,
      });

  const mappedCategory = mapOfficialCategoryToSchoolCategory(entry.categoria);
  const description = buildOfficialDescription(entry, isLongRange);
  const seriesId = dates.length > 1 ? `sedu-series-${entry.id}` : undefined;

  return dates.map((dateIso, idx) => ({
    id: deterministicIds
      ? `sedu-auto-${entry.id}-${dateIso}`
      : `sedu-${entry.id}-${dateIso}-${generateUuid().slice(0, 8)}`,
    title:
      isLongRange && entry.dataFim
        ? `${entry.titulo} (Início)`
        : dates.length > 1
        ? `${entry.titulo} (Dia ${idx + 1}/${dates.length})`
        : entry.titulo,
    date: dateIso,
    startTime: '07:30',
    endTime: '17:00',
    location: 'EEEM Dr. Silva Mello · Marco Oficial SEDU-ES',
    category: mappedCategory,
    turno: 'Ambos',
    description,
    anoLetivo,
    createdBy,
    source: 'SEDU',
    seduOfficialId: entry.id,
    seriesId,
  }));
}

export function buildStrategicSeduEvents(
  anoLetivo: string,
  createdBy = 'SEDU-ES (Sincronização Automática)'
): CalendarEvent[] {
  if (anoLetivo !== '2026') {
    return [];
  }

  const strategicEntries = SEDU_2026_OFICIAL.filter((entry) =>
    STRATEGIC_SEDU_2026_IDS.has(entry.id)
  );

  const generated: CalendarEvent[] = [];
  for (const entry of strategicEntries) {
    const events = convertOfficialEntryToSchoolEvents(entry, anoLetivo, createdBy, true);
    generated.push(...events);
  }
  return generated;
}

export function mergeStrategicSeduEvents(
  existingEvents: CalendarEvent[],
  anoLetivo: string,
  createdBy = 'SEDU-ES (Sincronização Automática)'
): { events: CalendarEvent[]; addedCount: number } {
  const strategic = buildStrategicSeduEvents(anoLetivo, createdBy);
  if (strategic.length === 0) {
    return { events: existingEvents, addedCount: 0 };
  }

  const existingIds = new Set(existingEvents.map((ev) => ev.id));
  const existingOfficialDayKeys = new Set(
    existingEvents
      .filter((ev) => ev.seduOfficialId)
      .map((ev) => `${ev.anoLetivo}::${ev.seduOfficialId}::${ev.date}`)
  );

  const toAdd = strategic.filter((ev) => {
    const key = `${ev.anoLetivo}::${ev.seduOfficialId}::${ev.date}`;
    return !existingIds.has(ev.id) && !existingOfficialDayKeys.has(key);
  });

  if (toAdd.length === 0) {
    return { events: existingEvents, addedCount: 0 };
  }

  return {
    events: [...existingEvents, ...toAdd],
    addedCount: toAdd.length,
  };
}

export interface TrimesterPanelSpec {
  key: '1' | '2' | '3';
  title: string;
  subtitle: string;
  diasLetivosLabel: string;
  startDate: string;
  endDate: string;
  months: number[]; // 0-indexed JS months (0 = Jan ... 11 = Dec)
}

export function getTrimesterSpecs(anoLetivo: string): TrimesterPanelSpec[] {
  if (anoLetivo === '2026') {
    return [
      {
        key: '1',
        title: '1º Trimestre',
        subtitle: SEDU_2026_TRIMESTRES[0].periodo,
        diasLetivosLabel: `${SEDU_2026_TRIMESTRES[0].diasLetivos} dias letivos`,
        startDate: '2026-01-01',
        endDate: '2026-05-17',
        months: [1, 2, 3, 4], // Fev, Mar, Abr, Mai (até 17/05)
      },
      {
        key: '2',
        title: '2º Trimestre',
        subtitle: SEDU_2026_TRIMESTRES[1].periodo,
        diasLetivosLabel: `${SEDU_2026_TRIMESTRES[1].diasLetivos} dias letivos`,
        startDate: '2026-05-18',
        endDate: '2026-09-07',
        months: [4, 5, 6, 7, 8], // Mai (18–31), Jun, Jul, Ago, Set (01–07)
      },
      {
        key: '3',
        title: '3º Trimestre',
        subtitle: SEDU_2026_TRIMESTRES[2].periodo,
        diasLetivosLabel: `${SEDU_2026_TRIMESTRES[2].diasLetivos} dias letivos`,
        startDate: '2026-09-08',
        endDate: '2026-12-31',
        months: [8, 9, 10, 11], // Set (08–30), Out, Nov, Dez
      },
    ];
  }

  return [
    {
      key: '1',
      title: '1º Trimestre',
      subtitle: `01/02 a 17/05/${anoLetivo}`,
      diasLetivosLabel: '1º Período Letivo',
      startDate: `${anoLetivo}-01-01`,
      endDate: `${anoLetivo}-05-17`,
      months: [1, 2, 3, 4],
    },
    {
      key: '2',
      title: '2º Trimestre',
      subtitle: `18/05 a 07/09/${anoLetivo}`,
      diasLetivosLabel: '2º Período Letivo',
      startDate: `${anoLetivo}-05-18`,
      endDate: `${anoLetivo}-09-07`,
      months: [4, 5, 6, 7, 8],
    },
    {
      key: '3',
      title: '3º Trimestre',
      subtitle: `08/09 a 31/12/${anoLetivo}`,
      diasLetivosLabel: '3º Período Letivo',
      startDate: `${anoLetivo}-09-08`,
      endDate: `${anoLetivo}-12-31`,
      months: [8, 9, 10, 11],
    },
  ];
}
