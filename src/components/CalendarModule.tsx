import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Download,
  Eye,
  Plus,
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
  SEDU_2026_METADATA,
  SEDU_2026_OFICIAL,
  SEDU_2026_TRIMESTRES,
} from '../data/calendario-sedu-2026';
import { formatDateBr, generateUuid } from '../lib/normalizers';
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

const CATEGORY_LABELS: Record<CalendarEventCategory, string> = {
  CONSELHO: 'Conselho de Classe',
  RECESSO: 'Recesso / Feriado',
  LETIVO: 'Data Letiva',
  AVALIACAO: 'Avaliação / Simulado',
  REUNIAO: 'Reunião / Família',
  FEIRA: 'Feira',
  MOSTRA: 'Mostra',
  CULMINANCIA: 'Culminância',
  OUTROS: 'Outros',
};

const CATEGORY_COLORS: Record<CalendarEventCategory, string> = {
  CONSELHO: 'text-[#1C2F57] bg-slate-100 border-slate-300',
  RECESSO: 'text-[#B45309] bg-amber-50 border-amber-200',
  LETIVO: 'text-[#15803D] bg-emerald-50 border-emerald-200',
  AVALIACAO: 'text-[#C2410C] bg-orange-50 border-orange-200',
  REUNIAO: 'text-[#1D4ED8] bg-blue-50 border-blue-200',
  FEIRA: 'text-teal-900 bg-teal-50 border-teal-300',
  MOSTRA: 'text-purple-900 bg-purple-50 border-purple-300',
  CULMINANCIA: 'text-rose-900 bg-rose-50 border-rose-300',
  OUTROS: 'text-slate-800 bg-slate-100 border-slate-300',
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

export const CalendarModule: React.FC<CalendarModuleProps> = ({
  anoLetivo,
  activeTurno,
  events,
  userDisplayName,
  userRole,
  permissions,
  onSaveEvents,
}) => {
  const canManage = userRole === 'ADMIN' || permissions.gerenciarCalendario;

  const [activeTab, setActiveTab] = useState<'oficial' | 'escola'>('oficial');
  const [showPdfModal, setShowPdfModal] = useState(false);

  // Filtros do Calendário Oficial SEDU 2026
  const [officialCat, setOfficialCat] = useState<OfficialCalendarCategory | 'TODAS'>(
    'TODAS'
  );
  const [officialQuery, setOfficialQuery] = useState('');

  // Filtros e formulário de Eventos Internos da Escola
  const [filterCat, setFilterCat] = useState<CalendarEventCategory | 'TODAS'>('TODAS');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(`${anoLetivo}-03-01`);
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState<CalendarEventCategory>('CONSELHO');
  const [turno, setTurno] = useState<Turno | 'Ambos'>(activeTurno || 'Ambos');
  const [description, setDescription] = useState('');

  const [pendingNextEvents, setPendingNextEvents] = useState<{
    list: CalendarEvent[];
    label: string;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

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

  const yearEvents = useMemo(() => {
    return events
      .filter((ev) => ev.anoLetivo === anoLetivo)
      .filter((ev) =>
        !activeTurno ? true : ev.turno === 'Ambos' || ev.turno === activeTurno
      )
      .filter((ev) => (filterCat === 'TODAS' ? true : ev.category === filterCat))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [events, anoLetivo, activeTurno, filterCat]);

  const handleAddEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date) return;

    const newEv: CalendarEvent = {
      id: generateUuid(),
      title: title.trim(),
      date,
      endDate: endDate || undefined,
      category,
      turno,
      description: description.trim(),
      anoLetivo,
      createdBy: userDisplayName,
    };

    setPendingNextEvents({
      list: [...events, newEv],
      label: `Adicionar evento "${newEv.title}" em ${formatDateBr(newEv.date)}`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Ações do PDF Oficial */}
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
                Calendário Oficial SEDU-ES 2026 (Portaria nº 290-R · 202 dias letivos) e
                agenda interna de eventos da escola.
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#142240] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Baixar Calendário Oficial (PDF)</span>
            </a>
          </div>
        </div>

        {/* Abas de Separação */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-4">
          <button
            type="button"
            onClick={() => setActiveTab('oficial')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'oficial'
                ? 'bg-[#1C2F57] text-white'
                : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Calendário Oficial SEDU 2026 (Imutável · {SEDU_2026_OFICIAL.length} marcos)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('escola')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'escola'
                ? 'bg-[#1C2F57] text-white'
                : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Eventos e Atividades da Escola ({yearEvents.length})
          </button>
        </div>
      </section>

      {activeTab === 'oficial' ? (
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

          {/* Filtros e Lista Oficial */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
            <div className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#F08A1D]" />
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
              {filteredOfficial.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                >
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
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Lista de Eventos Internos da Escola */}
          <section
            className={`rounded-xl border border-[#E2E8F0] bg-white p-6 ${
              canManage ? 'lg:col-span-7' : 'lg:col-span-12'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="font-display text-sm font-bold text-[#0F172A]">
                Eventos e Atividades da Escola ({yearEvents.length})
              </h2>

              <select
                value={filterCat}
                onChange={(e) =>
                  setFilterCat(e.target.value as CalendarEventCategory | 'TODAS')
                }
                className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A]"
              >
                <option value="TODAS">Todas as categorias</option>
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            {yearEvents.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#CBD5E1] py-10 text-center text-xs text-[#475569]">
                Nenhum evento interno cadastrado para o ano letivo {anoLetivo}.
              </div>
            ) : (
              <div className="space-y-3">
                {yearEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-start justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${CATEGORY_COLORS[ev.category]}`}
                        >
                          {CATEGORY_LABELS[ev.category]}
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#1C2F57] tabular-nums">
                          {formatDateBr(ev.date)}
                          {ev.endDate ? ` a ${formatDateBr(ev.endDate)}` : ''}
                        </span>
                        <span className="text-xs text-[#475569]">
                          · Turno: {ev.turno}
                        </span>
                      </div>
                      <h3 className="mt-2 font-display text-sm font-bold text-[#0F172A]">
                        {ev.title}
                      </h3>
                      {ev.description && (
                        <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                          {ev.description}
                        </p>
                      )}
                    </div>

                    {canManage && (
                      <button
                        type="button"
                        onClick={() =>
                          setPendingNextEvents({
                            list: events.filter((item) => item.id !== ev.id),
                            label: `Remover evento "${ev.title}"`,
                          })
                        }
                        title="Remover evento"
                        className="rounded-lg border border-[#E2E8F0] bg-white p-1.5 text-[#DC2626] hover:bg-red-50 shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Formulário de Novo Evento */}
          {canManage && (
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 lg:col-span-5 h-fit">
              <h2 className="font-display text-sm font-bold text-[#1C2F57]">
                Novo Evento Interno da Escola
              </h2>
              <p className="mt-0.5 text-xs text-[#475569]">
                Gravado no Google Drive sem alterar o Calendário Oficial SEDU.
              </p>

              <form onSubmit={handleAddEvent} className="mt-4 space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Título do Evento
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: Feira de Ciências / Plantão Pedagógico"
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A]">
                      Data Inicial
                    </label>
                    <input
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A]">
                      Data Final (opcional)
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-xs text-[#0F172A]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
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
                      {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A]">
                      Turno
                    </label>
                    <select
                      value={turno}
                      onChange={(e) => setTurno(e.target.value as Turno | 'Ambos')}
                      className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                    >
                      <option value="Ambos">Ambos</option>
                      <option value="Matutino">Matutino</option>
                      <option value="Integral">Integral</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Descrição / Observações
                  </label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Detalhes operacionais ou orientações à equipe..."
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                  />
                </div>

                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1C2F57] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#142240]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Salvar Evento no Calendário</span>
                </button>
              </form>
            </section>
          )}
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

      <ConfirmDialog
        open={Boolean(pendingNextEvents)}
        title="Confirmar atualização dos Eventos da Escola?"
        description="Esta alteração atualizará o arquivo config_sistema.json no Google Drive institucional."
        details={pendingNextEvents ? [pendingNextEvents.label] : undefined}
        confirmLabel="Salvar no Drive"
        isProcessing={isSaving}
        onCancel={() => setPendingNextEvents(null)}
        onConfirm={async () => {
          if (!pendingNextEvents) return;
          setIsSaving(true);
          try {
            await onSaveEvents(pendingNextEvents.list);
            setPendingNextEvents(null);
            setTitle('');
            setEndDate('');
            setDescription('');
          } finally {
            setIsSaving(false);
          }
        }}
      />
    </div>
  );
};
