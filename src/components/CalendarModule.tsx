import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CalendarEvent,
  CalendarEventCategory,
  Turno,
  UserPermissions,
  UserRole,
} from '../types/school';
import {
  OfficialCalendarCategory,
  OfficialCalendarEntry,
  SEDU_2026_METADATA,
  SEDU_2026_OFICIAL,
  SEDU_2026_TRIMESTRES,
} from '../data/calendario-sedu-2026';
import { formatDateBr, generateUuid } from '../lib/normalizers';
import {
  TrimesterPanelSpec,
  convertOfficialEntryToSchoolEvents,
  expandDatesInRange,
  getTrimesterSpecs,
  mergeStrategicSeduEvents,
} from '../lib/sedu-sync';
import { ConfirmDialog } from './ui/ConfirmDialog';

interface CalendarModuleProps {
  anoLetivo: string;
  activeTurno?: Turno;
  events: CalendarEvent[];
  userDisplayName: string;
  userRole: UserRole;
  permissions: UserPermissions;
  onSaveEvents: (nextEvents: CalendarEvent[]) => Promise<void>;
}

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAY_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

const FORM_CATEGORIES: CalendarEventCategory[] = [
  'FEIRA',
  'MOSTRA',
  'CULMINANCIA',
  'REUNIAO',
  'CONSELHO',
  'AVALIACAO',
  'OUTROS',
  'LETIVO',
  'RECESSO',
];

const CATEGORY_LABELS: Record<CalendarEventCategory, string> = {
  FEIRA: 'Feira',
  MOSTRA: 'Mostra',
  CULMINANCIA: 'Culminância',
  REUNIAO: 'Reunião',
  CONSELHO: 'Conselho de Classe',
  AVALIACAO: 'Avaliação',
  OUTROS: 'Outros',
  LETIVO: 'Data Letiva',
  RECESSO: 'Recesso / Feriado',
};

const OFFICIAL_CATEGORY_LABELS: Record<OfficialCalendarCategory, string> = {
  TRIMESTRE: 'Período Trimestral',
  FERIADO: 'Feriado Oficial',
  FERIAS: 'Férias Docentes',
  RECESSO: 'Recesso Escolar',
  PLANEJAMENTO: 'JPP / Formação (FPM)',
  CONSELHO: 'Conselho de Classe',
  RECUPERACAO: 'Recuperação / EER / Reclassificação',
  AVALIACAO: 'Avaliação Externa / Diagnóstica',
  COMEMORATIVA: 'Data Comemorativa / Semana Temática',
};

const OFFICIAL_CATEGORY_COLORS: Record<OfficialCalendarCategory, string> = {
  TRIMESTRE: 'text-[#1C2F57] bg-slate-100 border-slate-300',
  FERIADO: 'text-[#DC2626] bg-red-50 border-red-200',
  FERIAS: 'text-sky-800 bg-sky-50 border-sky-200',
  RECESSO: 'text-[#B45309] bg-amber-50 border-amber-200',
  PLANEJAMENTO: 'text-indigo-800 bg-indigo-50 border-indigo-200',
  CONSELHO: 'text-[#1C2F57] bg-slate-100 border-slate-300',
  RECUPERACAO: 'text-[#C2410C] bg-orange-50 border-orange-200',
  AVALIACAO: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  COMEMORATIVA: 'text-[#475569] bg-[#F8FAFC] border-[#E2E8F0]',
};

type TurnoVisualKey = 'Matutino' | 'Integral' | 'Ambos';

const TURNO_STYLES: Record<
  TurnoVisualKey,
  {
    label: string;
    shortLabel: string;
    swatch: string;
    dayCell: string;
    cardSurface: string;
    textColor: string;
  }
> = {
  Matutino: {
    label: 'Somente Matutino',
    shortLabel: 'Matutino',
    swatch: 'bg-sky-600',
    dayCell: 'bg-sky-600 text-white hover:bg-sky-700',
    cardSurface: 'border-sky-200 bg-sky-50/70',
    textColor: 'text-sky-900',
  },
  Integral: {
    label: 'Somente Integral',
    shortLabel: 'Integral',
    swatch: 'bg-emerald-600',
    dayCell: 'bg-emerald-600 text-white hover:bg-emerald-700',
    cardSurface: 'border-emerald-200 bg-emerald-50/70',
    textColor: 'text-emerald-900',
  },
  Ambos: {
    label: 'Ambos os Turnos (Matutino e Integral)',
    shortLabel: 'Matutino e Integral',
    swatch: 'bg-orange-500',
    dayCell: 'bg-orange-500 text-white hover:bg-orange-600',
    cardSurface: 'border-orange-400 bg-orange-100/80',
    textColor: 'text-orange-800',
  },
};

function resolveDayVisualKey(dayEvents: CalendarEvent[]): TurnoVisualKey {
  const hasAmbos = dayEvents.some((ev) => ev.turno === 'Ambos');
  if (hasAmbos) return 'Ambos';
  const hasMatutino = dayEvents.some((ev) => ev.turno === 'Matutino');
  const hasIntegral = dayEvents.some((ev) => ev.turno === 'Integral');
  if (hasMatutino && hasIntegral) return 'Ambos';
  if (hasIntegral) return 'Integral';
  return 'Matutino';
}

function formatTimeRange(ev: CalendarEvent): string {
  if (ev.startTime && ev.endTime) return `${ev.startTime} às ${ev.endTime}`;
  if (ev.startTime) return `Início ${ev.startTime}`;
  return 'Horário integral do turno';
}

function getBoundaryMonthLabel(
  trimesterKey: '1' | '2' | '3',
  monthIndex: number
): string | null {
  if (trimesterKey === '1' && monthIndex === 4) return 'até 17/05';
  if (trimesterKey === '2' && monthIndex === 4) return '18 a 31/05';
  if (trimesterKey === '2' && monthIndex === 8) return '01 a 07/09';
  if (trimesterKey === '3' && monthIndex === 8) return '08 a 30/09';
  return null;
}

export const CalendarModule: React.FC<CalendarModuleProps> = ({
  anoLetivo,
  events,
  userDisplayName,
  userRole,
  permissions,
  onSaveEvents,
}) => {
  const canManage = userRole === 'ADMIN' || permissions.gerenciarCalendario;

  const [activeTab, setActiveTab] = useState<'escola' | 'oficial'>('escola');
  const [trimesterView, setTrimesterView] = useState<'1' | '2' | '3' | 'TODOS'>('TODOS');
  const [showPdfModal, setShowPdfModal] = useState(false);

  // Filtros da Agenda Unificada
  const [filterCat, setFilterCat] = useState<CalendarEventCategory | 'TODAS'>('TODAS');
  const [schoolQuery, setSchoolQuery] = useState('');

  // Seleção de dia por painel trimestral e expansão individual na lista
  const [selectedDayByTrimester, setSelectedDayByTrimester] = useState<
    Record<string, string | null>
  >({});
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);

  // Filtros do Calendário Oficial SEDU 2026
  const [officialCat, setOfficialCat] = useState<OfficialCalendarCategory | 'TODAS'>(
    'TODAS'
  );
  const [officialQuery, setOfficialQuery] = useState('');
  const [addingSeduId, setAddingSeduId] = useState<string | null>(null);
  const [seduFeedback, setSeduFeedback] = useState<{
    message: string;
    focusDate?: string;
  } | null>(null);
  const [isSyncingStrategic, setIsSyncingStrategic] = useState(false);

  // Modal de Cadastro / Edição de Evento
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(`${anoLetivo}-03-01`);
  const [startTime, setStartTime] = useState('07:30');
  const [endTime, setEndTime] = useState('12:00');
  const [category, setCategory] = useState<CalendarEventCategory>('FEIRA');
  const [turno, setTurno] = useState<Turno | 'Ambos'>('Ambos');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [repeatDays, setRepeatDays] = useState(false);
  const [repeatEndDate, setRepeatEndDate] = useState(`${anoLetivo}-03-01`);
  const [skipWeekendsOnRepeat, setSkipWeekendsOnRepeat] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSavingForm, setIsSavingForm] = useState(false);

  // Confirmação de Exclusão
  const [pendingDeleteEvent, setPendingDeleteEvent] = useState<CalendarEvent | null>(
    null
  );
  const [isDeleting, setIsDeleting] = useState(false);

  const trimesterSpecs = useMemo(() => getTrimesterSpecs(anoLetivo), [anoLetivo]);

  // Agenda Unificada: exibe TODOS os turnos (Matutino, Integral e Ambos) independente do turno logado
  const yearEvents = useMemo(() => {
    const q = schoolQuery.trim().toLowerCase();
    return events
      .filter((ev) => ev.anoLetivo === anoLetivo)
      .filter((ev) => (filterCat === 'TODAS' ? true : ev.category === filterCat))
      .filter((ev) =>
        !q
          ? true
          : ev.title.toLowerCase().includes(q) ||
            (ev.description || '').toLowerCase().includes(q) ||
            (ev.location || '').toLowerCase().includes(q)
      )
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          (a.startTime || '').localeCompare(b.startTime || '') ||
          a.title.localeCompare(b.title, 'pt-BR')
      );
  }, [events, anoLetivo, filterCat, schoolQuery]);

  const missingStrategicCount = useMemo(() => {
    if (anoLetivo !== '2026') return 0;
    const { addedCount } = mergeStrategicSeduEvents(events, anoLetivo);
    return addedCount;
  }, [events, anoLetivo]);

  const importedOfficialIds = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) {
      if (ev.anoLetivo === anoLetivo && ev.seduOfficialId) {
        set.add(ev.seduOfficialId);
      }
    }
    return set;
  }, [events, anoLetivo]);

  const filteredOfficial = useMemo(() => {
    const q = officialQuery.trim().toLowerCase();
    return SEDU_2026_OFICIAL.filter((item) =>
      officialCat === 'TODAS' ? true : item.categoria === officialCat
    )
      .filter((item) =>
        !q
          ? true
          : item.titulo.toLowerCase().includes(q) ||
            item.detalhes.toLowerCase().includes(q) ||
            (item.publicoAlvo || '').toLowerCase().includes(q)
      )
      .sort((a, b) => a.dataInicio.localeCompare(b.dataInicio));
  }, [officialCat, officialQuery]);

  const repeatDatesPreview = useMemo(() => {
    if (!repeatDays || editingEvent) return [date].filter(Boolean);
    return expandDatesInRange(date, repeatEndDate || date, {
      skipWeekends: skipWeekendsOnRepeat,
      maxDays: 31,
    });
  }, [repeatDays, editingEvent, date, repeatEndDate, skipWeekendsOnRepeat]);

  const openCreateModal = (prefillDate?: string) => {
    const baseDate = prefillDate || `${anoLetivo}-03-02`;
    setEditingEvent(null);
    setTitle('');
    setDate(baseDate);
    setStartTime('07:30');
    setEndTime('12:00');
    setCategory('FEIRA');
    setTurno('Ambos');
    setLocation('');
    setDescription('');
    setRepeatDays(false);
    setRepeatEndDate(baseDate);
    setSkipWeekendsOnRepeat(true);
    setFormError(null);
    setShowEventModal(true);
  };

  const openEditModal = (ev: CalendarEvent) => {
    setEditingEvent(ev);
    setTitle(ev.title);
    setDate(ev.date);
    setStartTime(ev.startTime || '07:30');
    setEndTime(ev.endTime || '12:00');
    setCategory(ev.category);
    setTurno(ev.turno);
    setLocation(ev.location || '');
    setDescription(ev.description || '');
    setRepeatDays(false);
    setRepeatEndDate(ev.date);
    setFormError(null);
    setShowEventModal(true);
  };

  const handleSubmitEventForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError('Informe o título do evento.');
      return;
    }
    if (!date) {
      setFormError('Informe a data do evento.');
      return;
    }
    if (!startTime || !endTime) {
      setFormError('Informe os horários de início e término do evento.');
      return;
    }
    if (endTime <= startTime) {
      setFormError('O horário final deve ser posterior ao horário de início.');
      return;
    }

    setIsSavingForm(true);
    try {
      if (editingEvent) {
        const updated: CalendarEvent = {
          ...editingEvent,
          title: title.trim(),
          date,
          endDate: undefined,
          startTime,
          endTime,
          location: location.trim() || undefined,
          category,
          turno,
          description: description.trim(),
        };
        const nextEvents = events.map((item) =>
          item.id === editingEvent.id ? updated : item
        );
        await onSaveEvents(nextEvents);
        setShowEventModal(false);
        return;
      }

      const targetDates = repeatDays ? repeatDatesPreview : [date];
      if (targetDates.length === 0) {
        setFormError('Nenhuma data válida selecionada para criação.');
        return;
      }

      const seriesId =
        targetDates.length > 1 ? `escola-series-${generateUuid().slice(0, 8)}` : undefined;

      const createdEvents: CalendarEvent[] = targetDates.map((d, idx) => ({
        id: generateUuid(),
        title:
          targetDates.length > 1
            ? `${title.trim()} (Dia ${idx + 1}/${targetDates.length})`
            : title.trim(),
        date: d,
        startTime,
        endTime,
        location: location.trim() || undefined,
        category,
        turno,
        description: description.trim(),
        anoLetivo,
        createdBy: userDisplayName,
        source: 'ESCOLA',
        seriesId,
      }));

      await onSaveEvents([...events, ...createdEvents]);
      setShowEventModal(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Erro ao salvar evento no Google Drive.'
      );
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleQuickAddOfficialEntry = async (entry: OfficialCalendarEntry) => {
    if (!canManage) return;
    setAddingSeduId(entry.id);
    setSeduFeedback(null);
    try {
      const converted = convertOfficialEntryToSchoolEvents(
        entry,
        anoLetivo,
        userDisplayName,
        false
      );
      await onSaveEvents([...events, ...converted]);
      setSeduFeedback({
        message:
          converted.length > 1
            ? `"${entry.titulo}" adicionado à Agenda da Escola (${converted.length} registros diários).`
            : `"${entry.titulo}" adicionado à Agenda da Escola em ${formatDateBr(entry.dataInicio)}.`,
        focusDate: entry.dataInicio,
      });
    } finally {
      setAddingSeduId(null);
    }
  };

  const handleSyncStrategicSedu = async () => {
    if (!canManage || anoLetivo !== '2026') return;
    setIsSyncingStrategic(true);
    try {
      const { events: merged, addedCount } = mergeStrategicSeduEvents(
        events,
        anoLetivo
      );
      if (addedCount > 0) {
        await onSaveEvents(merged);
      }
    } finally {
      setIsSyncingStrategic(false);
    }
  };

  const focusDateInSchoolTab = (targetDate: string) => {
    const matchedTrimester = trimesterSpecs.find(
      (t) => targetDate >= t.startDate && targetDate <= t.endDate
    );
    if (matchedTrimester) {
      setTrimesterView((prev) => (prev === 'TODOS' ? 'TODOS' : matchedTrimester.key));
      setSelectedDayByTrimester((prev) => ({
        ...prev,
        [matchedTrimester.key]: targetDate,
      }));
    }
    setActiveTab('escola');
  };

  const visibleTrimesters = useMemo(() => {
    if (trimesterView === 'TODOS') return trimesterSpecs;
    return trimesterSpecs.filter((t) => t.key === trimesterView);
  }, [trimesterSpecs, trimesterView]);

  return (
    <div className="space-y-6">
      {/* Cabeçalho Principal + Abas */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-[#1C2F57] p-2.5 text-white shrink-0">
              <CalendarDays className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-[#1C2F57]">
                Calendário Escolar {anoLetivo} — EEEM Dr. Silva Mello
              </h1>
              <p className="text-xs text-[#475569]">
                Agenda Trimestral Unificada (Matutino, Integral e Ambos os Turnos) integrada ao Calendário Oficial SEDU-ES 2026.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowPdfModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Eye className="h-3.5 w-3.5 text-[#F08A1D]" />
              <span>Visualizar PDF Oficial</span>
            </button>

            <a
              href={SEDU_2026_METADATA.pdfPath}
              download="Calendario_SEDU_2026_Regular.pdf"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-[#1C2F57]" />
              <span>Baixar PDF</span>
            </a>

            {canManage && (
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-4 py-2 text-xs font-semibold text-white hover:bg-[#142240] whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5 text-[#F08A1D]" />
                <span>Novo Evento</span>
              </button>
            )}
          </div>
        </div>

        {/* Navegação entre Agenda Trimestral Unificada e Calendário Oficial SEDU */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('escola')}
              className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'escola'
                  ? 'bg-white text-[#1C2F57] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Agenda Trimestral Unificada ({yearEvents.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('oficial')}
              className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'oficial'
                  ? 'bg-white text-[#1C2F57] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Calendário Oficial SEDU 2026 ({SEDU_2026_OFICIAL.length} marcos)
            </button>
          </div>

          {canManage && anoLetivo === '2026' && missingStrategicCount > 0 && (
            <button
              type="button"
              disabled={isSyncingStrategic}
              onClick={handleSyncStrategicSedu}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isSyncingStrategic ? 'animate-spin' : ''}`}
              />
              <span>
                {isSyncingStrategic
                  ? 'Sincronizando...'
                  : `Restaurar ${missingStrategicCount} marco(s) estratégico(s) SEDU`}
              </span>
            </button>
          )}
        </div>
      </section>

      {activeTab === 'escola' ? (
        <div className="space-y-6">
          {/* Alternância rápida entre os 3 Trimestres + Legenda das 3 Cores por Turno + Filtros */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-4 space-y-4">
            <div className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div
                className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
                role="tablist"
                aria-label="Selecionar trimestre da Agenda da Escola"
              >
                {(
                  [
                    { key: '1', label: '1º Trimestre' },
                    { key: '2', label: '2º Trimestre' },
                    { key: '3', label: '3º Trimestre' },
                    { key: 'TODOS', label: 'Todos os Trimestres' },
                  ] as const
                ).map((item) => {
                  const isActive = trimesterView === item.key;
                  const count =
                    item.key === 'TODOS'
                      ? yearEvents.length
                      : (() => {
                          const spec = trimesterSpecs.find((t) => t.key === item.key);
                          if (!spec) return 0;
                          return yearEvents.filter(
                            (ev) => ev.date >= spec.startDate && ev.date <= spec.endDate
                          ).length;
                        })();
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setTrimesterView(item.key)}
                      className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                        isActive
                          ? 'bg-[#1C2F57] text-white shadow-xs'
                          : 'text-[#475569] hover:bg-white/70 hover:text-[#0F172A]'
                      }`}
                    >
                      {item.label} ({count})
                    </button>
                  );
                })}
              </div>

              <span className="text-[11px] font-medium text-[#475569]">
                Exibindo {visibleTrimesters.length === 3 ? 'os 3 trimestres do ano letivo' : `${visibleTrimesters[0]?.title || ''}`}
              </span>
            </div>

            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                <span className="font-semibold text-[#1C2F57]">
                  Legenda de Turnos (Agenda Unificada):
                </span>
                {(['Matutino', 'Integral', 'Ambos'] as TurnoVisualKey[]).map((key) => (
                  <span
                    key={key}
                    className="inline-flex items-center gap-2 font-medium text-[#0F172A]"
                  >
                    <span
                      aria-hidden="true"
                      className={`h-3 w-3 rounded-sm ${TURNO_STYLES[key].swatch}`}
                    />
                    <span>{TURNO_STYLES[key].label}</span>
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={schoolQuery}
                    onChange={(e) => setSchoolQuery(e.target.value)}
                    placeholder="Buscar evento, local ou descrição..."
                    className="w-56 rounded-lg border border-[#E2E8F0] pl-8 pr-3 py-1.5 text-xs text-[#0F172A]"
                  />
                </div>

                <select
                  value={filterCat}
                  onChange={(e) =>
                    setFilterCat(e.target.value as CalendarEventCategory | 'TODAS')
                  }
                  aria-label="Filtrar eventos por categoria"
                  className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A]"
                >
                  <option value="TODAS">Todas as categorias</option>
                  {FORM_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Painéis Trimestrais (filtrados pelo botão segmentado) */}
          {visibleTrimesters.map((trimester) => (
            <TrimesterPanel
              key={trimester.key}
              anoLetivo={anoLetivo}
              trimester={trimester}
              allYearEvents={yearEvents}
              canManage={canManage}
              selectedDay={selectedDayByTrimester[trimester.key] || null}
              expandedEventId={expandedEventId}
              onSelectDay={(dayIso) =>
                setSelectedDayByTrimester((prev) => ({
                  ...prev,
                  [trimester.key]: prev[trimester.key] === dayIso ? null : dayIso,
                }))
              }
              onToggleExpandEvent={(ev) => {
                setExpandedEventId((prev) => (prev === ev.id ? null : ev.id));
                setSelectedDayByTrimester((prev) => ({
                  ...prev,
                  [trimester.key]: ev.date,
                }));
              }}
              onCreateForDate={(dayIso) => openCreateModal(dayIso)}
              onEditEvent={openEditModal}
              onDeleteEvent={(ev) => setPendingDeleteEvent(ev)}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Resumo Trimestral Oficial (202 dias letivos) */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SEDU_2026_TRIMESTRES.map((t) => (
              <div
                key={t.numero}
                className="rounded-xl border border-[#E2E8F0] bg-white p-4"
              >
                <p className="text-xs font-bold text-[#1C2F57]">{t.numero}</p>
                <p className="mt-1 font-display text-xl font-bold tabular-nums text-[#0F172A]">
                  {t.diasLetivos} dias letivos
                </p>
                <p className="mt-1 font-mono text-[11px] tabular-nums text-[#475569]">
                  {t.periodo}
                </p>
              </div>
            ))}
            <div className="rounded-xl border border-[#1C2F57]/20 bg-[#1C2F57] p-4 text-white">
              <p className="text-xs font-semibold text-amber-300">
                Total Oficial SEDU 2026
              </p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                {SEDU_2026_METADATA.totalDiasLetivos} dias letivos
              </p>
              <p className="mt-1 text-[11px] text-slate-200">
                Portaria SEDU nº 290-R/2025
              </p>
            </div>
          </section>

          {seduFeedback && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900"
            >
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>{seduFeedback.message}</span>
              </div>
              {seduFeedback.focusDate && (
                <button
                  type="button"
                  onClick={() => focusDateInSchoolTab(seduFeedback.focusDate!)}
                  className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                >
                  Ver na Agenda Trimestral
                </button>
              )}
            </div>
          )}

          {/* Filtros e Lista Oficial com Botão de Adição Rápida */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
            <div className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#F08A1D] shrink-0" />
                <div>
                  <h2 className="font-display text-sm font-bold text-[#0F172A]">
                    Marcos Oficiais SEDU-ES 2026 ({filteredOfficial.length})
                  </h2>
                  <p className="text-[11px] text-[#475569]">
                    {SEDU_2026_METADATA.observacaoCargaHoraria}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={officialQuery}
                    onChange={(e) => setOfficialQuery(e.target.value)}
                    placeholder="Buscar feriado, avaliação, conselho..."
                    className="w-56 rounded-lg border border-[#E2E8F0] pl-8 pr-3 py-1.5 text-xs text-[#0F172A]"
                  />
                </div>

                <select
                  value={officialCat}
                  onChange={(e) =>
                    setOfficialCat(
                      e.target.value as OfficialCalendarCategory | 'TODAS'
                    )
                  }
                  className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A]"
                >
                  <option value="TODAS">Todas as categorias oficiais</option>
                  {Object.entries(OFFICIAL_CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredOfficial.map((entry) => {
                const alreadyInAgenda = importedOfficialIds.has(entry.id);
                const isAddingThis = addingSeduId === entry.id;

                return (
                  <div
                    key={entry.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${OFFICIAL_CATEGORY_COLORS[entry.categoria]}`}
                        >
                          {OFFICIAL_CATEGORY_LABELS[entry.categoria]}
                        </span>
                        <span className="font-mono text-xs font-bold tabular-nums text-[#1C2F57]">
                          {formatDateBr(entry.dataInicio)}
                          {entry.dataFim ? ` a ${formatDateBr(entry.dataFim)}` : ''}
                        </span>
                      </div>
                      <h3 className="mt-2 font-display text-sm font-bold text-[#0F172A]">
                        {entry.titulo}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                        {entry.detalhes}
                      </p>
                      {(entry.publicoAlvo || entry.referenciaLegal) && (
                        <p className="mt-1.5 text-[11px] text-[#475569]">
                          {entry.publicoAlvo && (
                            <span>
                              <strong>Público-alvo:</strong> {entry.publicoAlvo}
                            </span>
                          )}
                          {entry.publicoAlvo && entry.referenciaLegal && ' · '}
                          {entry.referenciaLegal && (
                            <span>
                              <strong>Base:</strong> {entry.referenciaLegal}
                            </span>
                          )}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
                      {alreadyInAgenda ? (
                        <>
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Na Agenda da Escola</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => focusDateInSchoolTab(entry.dataInicio)}
                            className="text-xs font-semibold text-[#1C2F57] hover:underline whitespace-nowrap"
                          >
                            Ver na Agenda
                          </button>
                        </>
                      ) : canManage ? (
                        <button
                          type="button"
                          disabled={Boolean(addingSeduId)}
                          onClick={() => handleQuickAddOfficialEntry(entry)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-50 whitespace-nowrap"
                        >
                          <Plus className="h-3.5 w-3.5 text-[#F08A1D]" />
                          <span>
                            {isAddingThis
                              ? 'Adicionando...'
                              : '+ Adicionar à Agenda da Escola'}
                          </span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#64748B]">
                          Marco oficial de referência
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Modal de Cadastro / Edição de Evento (1 dia por registro + atalho de repetição) */}
      {showEventModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="calendar-event-modal-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#1C2F57] px-5 py-4 text-white">
              <div>
                <h2
                  id="calendar-event-modal-title"
                  className="font-display text-sm font-bold sm:text-base"
                >
                  {editingEvent
                    ? 'Editar Evento da Agenda Escolar'
                    : 'Novo Evento na Agenda da Escola'}
                </h2>
                <p className="text-[11px] text-slate-200">
                  Cada registro representa 1 dia específico com horário de início e término.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEventModal(false)}
                className="rounded-lg p-1.5 text-slate-200 hover:bg-white/15 hover:text-white"
                aria-label="Fechar janela de evento"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitEventForm}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Título do Evento
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Feira de Ciências, Mostra Cultural, Conselho de Classe..."
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Data do Evento
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setDate(nextDate);
                      if (repeatEndDate < nextDate) {
                        setRepeatEndDate(nextDate);
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-xs text-[#0F172A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Horário de Início
                  </label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-xs text-[#0F172A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Horário Final
                  </label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-xs text-[#0F172A]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Categoria
                  </label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as CalendarEventCategory)
                    }
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                  >
                    {FORM_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Turno(s)
                  </label>
                  <select
                    value={turno}
                    onChange={(e) => setTurno(e.target.value as Turno | 'Ambos')}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#1C2F57]"
                  >
                    <option value="Matutino">Matutino</option>
                    <option value="Integral">Integral</option>
                    <option value="Ambos">Ambos os Turnos (Matutino e Integral)</option>
                  </select>
                </div>
              </div>

              {!editingEvent && (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#1C2F57] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={repeatDays}
                      onChange={(e) => {
                        setRepeatDays(e.target.checked);
                        if (e.target.checked && repeatEndDate < date) {
                          setRepeatEndDate(date);
                        }
                      }}
                      className="h-4 w-4 accent-[#1C2F57]"
                    />
                    <span>
                      Repetir para mais dias (gera um registro individual para cada dia)
                    </span>
                  </label>

                  {repeatDays && (
                    <div className="space-y-2.5 border-t border-[#E2E8F0] pt-3">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                        <div>
                          <label className="block text-xs font-semibold text-[#0F172A]">
                            Repetir até a data
                          </label>
                          <input
                            type="date"
                            min={date}
                            value={repeatEndDate}
                            onChange={(e) => setRepeatEndDate(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-mono text-xs text-[#0F172A]"
                          />
                        </div>

                        <label className="flex items-center gap-2 text-xs text-[#475569] pb-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={skipWeekendsOnRepeat}
                            onChange={(e) => setSkipWeekendsOnRepeat(e.target.checked)}
                            className="h-4 w-4 accent-[#1C2F57]"
                          />
                          <span>Desconsiderar sábados e domingos</span>
                        </label>
                      </div>

                      <p className="text-[11px] text-[#475569] tabular-nums">
                        Serão criados{' '}
                        <strong className="text-[#1C2F57]">
                          {repeatDatesPreview.length}
                        </strong>{' '}
                        registro(s) diário(s) separado(s):{' '}
                        {repeatDatesPreview
                          .slice(0, 8)
                          .map((d) => formatDateBr(d))
                          .join(', ')}
                        {repeatDatesPreview.length > 8 ? '...' : ''}
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Local (opcional)
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Ex.: Auditório, Quadra Poliesportiva, Salas de Aula..."
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Descrição / Orientações
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detalhes operacionais, público-alvo ou orientações à equipe..."
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-[#E2E8F0] pt-4">
                <button
                  type="button"
                  onClick={() => setShowEventModal(false)}
                  className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingForm}
                  className="rounded-lg bg-[#1C2F57] px-5 py-2 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-50"
                >
                  {isSavingForm
                    ? 'Salvando no Drive...'
                    : editingEvent
                    ? 'Salvar Alterações'
                    : repeatDays && repeatDatesPreview.length > 1
                    ? `Salvar ${repeatDatesPreview.length} Dias na Agenda`
                    : 'Salvar na Agenda'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Visualização do PDF Oficial SEDU 2026 */}
      {showPdfModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#1C2F57] px-5 py-3 text-white">
              <span className="text-xs font-bold">
                {SEDU_2026_METADATA.titulo} (PDF Oficial)
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={SEDU_2026_METADATA.pdfPath}
                  download="Calendario_SEDU_2026_Regular.pdf"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#F08A1D] px-3 py-1 text-xs font-semibold text-white hover:bg-[#D97706]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Baixar PDF</span>
                </a>
                <button
                  type="button"
                  onClick={() => setShowPdfModal(false)}
                  className="rounded-lg p-1 text-slate-200 hover:bg-white/15 hover:text-white"
                  aria-label="Fechar visualizador"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe
              src={SEDU_2026_METADATA.pdfPath}
              title="Calendário Oficial SEDU 2026"
              className="h-full w-full flex-1 border-0"
            />
          </div>
        </div>
      )}

      {/* Confirmação de Exclusão de Evento */}
      <ConfirmDialog
        open={Boolean(pendingDeleteEvent)}
        variant="danger"
        title="Excluir evento da Agenda da Escola?"
        description="Esta ação remove o registro deste dia no arquivo config_sistema.json no Google Drive."
        details={
          pendingDeleteEvent
            ? [
                `Evento: ${pendingDeleteEvent.title}`,
                `Data: ${formatDateBr(pendingDeleteEvent.date)} · ${formatTimeRange(pendingDeleteEvent)}`,
              ]
            : undefined
        }
        confirmLabel="Excluir Evento"
        isProcessing={isDeleting}
        onCancel={() => setPendingDeleteEvent(null)}
        onConfirm={async () => {
          if (!pendingDeleteEvent) return;
          setIsDeleting(true);
          try {
            await onSaveEvents(
              events.filter((item) => item.id !== pendingDeleteEvent.id)
            );
            setPendingDeleteEvent(null);
            if (expandedEventId === pendingDeleteEvent.id) {
              setExpandedEventId(null);
            }
          } finally {
            setIsDeleting(false);
          }
        }}
      />
    </div>
  );
};

interface TrimesterPanelProps {
  anoLetivo: string;
  trimester: TrimesterPanelSpec;
  allYearEvents: CalendarEvent[];
  canManage: boolean;
  selectedDay: string | null;
  expandedEventId: string | null;
  onSelectDay: (dayIso: string) => void;
  onToggleExpandEvent: (ev: CalendarEvent) => void;
  onCreateForDate: (dayIso: string) => void;
  onEditEvent: (ev: CalendarEvent) => void;
  onDeleteEvent: (ev: CalendarEvent) => void;
}

const TrimesterPanel: React.FC<TrimesterPanelProps> = ({
  anoLetivo,
  trimester,
  allYearEvents,
  canManage,
  selectedDay,
  expandedEventId,
  onSelectDay,
  onToggleExpandEvent,
  onCreateForDate,
  onEditEvent,
  onDeleteEvent,
}) => {
  const trimesterEvents = useMemo(
    () =>
      allYearEvents.filter(
        (ev) => ev.date >= trimester.startDate && ev.date <= trimester.endDate
      ),
    [allYearEvents, trimester.startDate, trimester.endDate]
  );

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of trimesterEvents) {
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [trimesterEvents]);

  const selectedDayEvents = useMemo(() => {
    if (!selectedDay) return [];
    return eventsByDay.get(selectedDay) || [];
  }, [selectedDay, eventsByDay]);

  const yearNum = Number(anoLetivo) || 2026;
  const gridColsClass =
    trimester.months.length === 5
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  return (
    <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-5">
      {/* Cabeçalho do Painel Trimestral */}
      <div className="flex flex-col gap-2 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-[#1C2F57]">
            {trimester.title}
          </h2>
          <p className="mt-0.5 text-xs text-[#475569] tabular-nums">
            {trimester.subtitle} · {trimester.diasLetivosLabel} ·{' '}
            <strong className="text-[#0F172A]">
              {trimesterEvents.length} evento(s) agendado(s)
            </strong>
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => onCreateForDate(trimester.startDate)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#1C2F57] hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 text-[#F08A1D]" />
            <span>Agendar no {trimester.title}</span>
          </button>
        )}
      </div>

      {/* Mini-Calendários Mensais Resumidos */}
      <div className={`grid gap-4 ${gridColsClass}`}>
        {trimester.months.map((monthIdx) => {
          const firstDayDow = new Date(Date.UTC(yearNum, monthIdx, 1)).getUTCDay();
          const daysInMonth = new Date(Date.UTC(yearNum, monthIdx + 1, 0)).getUTCDate();
          const boundaryHint = getBoundaryMonthLabel(trimester.key, monthIdx);

          const cells: Array<{ day: number | null; iso: string | null }> = [];
          for (let i = 0; i < firstDayDow; i++) {
            cells.push({ day: null, iso: null });
          }
          for (let d = 1; d <= daysInMonth; d++) {
            const iso = `${yearNum}-${String(monthIdx + 1).padStart(2, '0')}-${String(
              d
            ).padStart(2, '0')}`;
            cells.push({ day: d, iso });
          }

          return (
            <div
              key={`${trimester.key}-${monthIdx}`}
              className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5"
            >
              <div className="mb-2.5 flex items-baseline justify-between gap-2">
                <h3 className="font-display text-xs font-bold text-[#1C2F57]">
                  {MONTH_NAMES_PT[monthIdx]}
                </h3>
                {boundaryHint && (
                  <span className="font-mono text-[10px] text-[#64748B] tabular-nums">
                    {boundaryHint}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[#64748B] mb-1">
                {WEEKDAY_INITIALS.map((w, idx) => (
                  <span key={`${w}-${idx}`}>{w}</span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {cells.map((cell, idx) => {
                  if (!cell.day || !cell.iso) {
                    return <div key={`empty-${idx}`} className="h-7" />;
                  }

                  const inScope =
                    cell.iso >= trimester.startDate && cell.iso <= trimester.endDate;
                  if (!inScope) {
                    return (
                      <div
                        key={cell.iso}
                        className="flex h-7 items-center justify-center rounded text-[11px] text-slate-300 tabular-nums select-none"
                      >
                        {cell.day}
                      </div>
                    );
                  }

                  const dayEvents = eventsByDay.get(cell.iso) || [];
                  const hasEvents = dayEvents.length > 0;
                  const visualKey = hasEvents
                    ? resolveDayVisualKey(dayEvents)
                    : null;
                  const isSelected = selectedDay === cell.iso;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => onSelectDay(cell.iso!)}
                      title={
                        hasEvents
                          ? `${formatDateBr(cell.iso)} — ${dayEvents
                              .map((e) => e.title)
                              .join(' | ')}`
                          : `${formatDateBr(cell.iso)} — Sem eventos`
                      }
                      aria-label={
                        hasEvents
                          ? `${formatDateBr(cell.iso)}, ${dayEvents.length} evento(s)`
                          : formatDateBr(cell.iso)
                      }
                      className={`relative flex h-7 items-center justify-center rounded text-[11px] tabular-nums transition-colors ${
                        hasEvents && visualKey
                          ? `${TURNO_STYLES[visualKey].dayCell} font-bold`
                          : 'text-[#334155] hover:bg-slate-200/70'
                      } ${
                        isSelected
                          ? 'ring-2 ring-[#F08A1D] ring-offset-1'
                          : ''
                      }`}
                    >
                      <span>{cell.day}</span>
                      {dayEvents.length > 1 && (
                        <span
                          aria-hidden="true"
                          className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-white ring-1 ring-[#1C2F57]/35"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Detalhes Expandidos do Dia Clicado no Mini-Calendário */}
      {selectedDay && (
        <div className="rounded-xl border border-[#1C2F57]/25 bg-[#F8FAFC] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
            <div>
              <h3 className="font-display text-xs font-bold text-[#1C2F57] tabular-nums">
                Eventos de {formatDateBr(selectedDay)} ({selectedDayEvents.length})
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {canManage && (
                <button
                  type="button"
                  onClick={() => onCreateForDate(selectedDay)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#1C2F57] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#142240]"
                >
                  <Plus className="h-3 w-3 text-[#F08A1D]" />
                  <span>Agendar neste dia</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectDay(selectedDay)}
                className="rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#475569] hover:bg-slate-100"
              >
                Fechar dia
              </button>
            </div>
          </div>

          {selectedDayEvents.length === 0 ? (
            <p className="text-xs text-[#475569]">
              Nenhum evento registrado nesta data.
            </p>
          ) : (
            <div className="space-y-2.5">
              {selectedDayEvents.map((ev) => (
                <ExpandedEventDetailCard
                  key={ev.id}
                  event={ev}
                  canManage={canManage}
                  onEdit={() => onEditEvent(ev)}
                  onDelete={() => onDeleteEvent(ev)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Lista Compacta dos Eventos do Trimestre (clique para expandir) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#475569]">
            Cronograma do {trimester.title} (clique em um evento para expandir)
          </h3>
        </div>

        {trimesterEvents.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#CBD5E1] py-6 text-center text-xs text-[#475569]">
            Nenhum evento agendado neste trimestre para os filtros atuais.
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] overflow-hidden">
            {trimesterEvents.map((ev) => {
              const visual = TURNO_STYLES[ev.turno];
              const isExpanded = expandedEventId === ev.id;

              return (
                <div key={ev.id} className="bg-white">
                  <button
                    type="button"
                    onClick={() => onToggleExpandEvent(ev)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-[#F8FAFC] transition-colors"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={`h-3 w-3 rounded-sm shrink-0 ${visual.swatch}`}
                      />
                      <span className="font-mono text-xs font-semibold text-[#1C2F57] tabular-nums whitespace-nowrap shrink-0">
                        {formatDateBr(ev.date)}
                      </span>
                      <span className="font-mono text-[11px] text-[#475569] tabular-nums whitespace-nowrap shrink-0 hidden sm:inline">
                        {ev.startTime && ev.endTime
                          ? `${ev.startTime}–${ev.endTime}`
                          : 'Turno integral'}
                      </span>
                      <span className="truncate text-xs font-semibold text-[#0F172A]">
                        {ev.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-[#475569] shrink-0">
                      <span className={`font-semibold ${visual.textColor}`}>
                        {visual.shortLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="hidden md:inline">
                        {CATEGORY_LABELS[ev.category]}
                      </span>
                      {ev.source === 'SEDU' && (
                        <>
                          <span aria-hidden="true" className="hidden md:inline">
                            ·
                          </span>
                          <span className="font-semibold text-[#1C2F57]">
                            SEDU
                          </span>
                        </>
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                      <ExpandedEventDetailCard
                        event={ev}
                        canManage={canManage}
                        onEdit={() => onEditEvent(ev)}
                        onDelete={() => onDeleteEvent(ev)}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};

interface ExpandedEventDetailCardProps {
  event: CalendarEvent;
  canManage: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

const ExpandedEventDetailCard: React.FC<ExpandedEventDetailCardProps> = ({
  event,
  canManage,
  onEdit,
  onDelete,
}) => {
  const visual = TURNO_STYLES[event.turno];

  return (
    <div
      className={`rounded-xl border p-4 ${visual.cardSurface} flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between`}
    >
      <div className="space-y-1.5 min-w-0">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
          <span
            aria-hidden="true"
            className={`inline-block h-2.5 w-2.5 rounded-sm ${visual.swatch}`}
          />
          <span className={`font-bold ${visual.textColor}`}>
            {visual.label}
          </span>
          <span aria-hidden="true" className="text-slate-400">
            ·
          </span>
          <span className="font-semibold text-[#1C2F57]">
            {CATEGORY_LABELS[event.category]}
          </span>
          {event.source === 'SEDU' && (
            <>
              <span aria-hidden="true" className="text-slate-400">
                ·
              </span>
              <span className="font-bold text-[#1C2F57]">
                Origem: Calendário Oficial SEDU-ES
              </span>
            </>
          )}
        </div>

        <h4 className="font-display text-sm font-bold text-[#0F172A]">
          {event.title}
        </h4>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569]">
          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#0F172A]">
            <Clock className="h-3.5 w-3.5 text-[#1C2F57]" />
            <span>
              {formatDateBr(event.date)} · {formatTimeRange(event)}
            </span>
          </span>
          {event.location && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-[#F08A1D]" />
              <span>{event.location}</span>
            </span>
          )}
        </div>

        {event.description && (
          <p className="text-xs leading-relaxed text-[#334155]">
            {event.description}
          </p>
        )}
      </div>

      {canManage && (
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C2F57] hover:bg-slate-50"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>Editar</span>
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Excluir</span>
          </button>
        </div>
      )}
    </div>
  );
};
