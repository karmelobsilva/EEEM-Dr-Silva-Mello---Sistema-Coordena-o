import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  Clock,
  Edit3,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  SpaceReservation,
  SpaceResource,
  Turno,
  UserPermissions,
  UserRole,
} from '../types/school';
import { formatDateBr, generateUuid } from '../lib/normalizers';
import { ConfirmDialog } from './ui/ConfirmDialog';

interface SpacesBookingModuleProps {
  spaces: SpaceResource[];
  reservations: SpaceReservation[];
  activeTurno: Turno;
  userEmail: string;
  userDisplayName: string;
  userRole: UserRole;
  permissions: UserPermissions;
  onSaveReservations: (nextReservations: SpaceReservation[]) => Promise<void>;
}

const HORARIOS_PADRAO = [
  '07:00 - 07:50 (1ª Aula)',
  '07:50 - 08:40 (2ª Aula)',
  '08:40 - 09:30 (3ª Aula)',
  '09:50 - 10:40 (4ª Aula)',
  '10:40 - 11:30 (5ª Aula)',
  '11:30 - 12:20 (6ª Aula)',
  '13:20 - 14:10 (7ª Aula - Integral)',
  '14:10 - 15:00 (8ª Aula - Integral)',
  '15:20 - 16:10 (9ª Aula - Integral)',
  '16:10 - 17:00 (10ª Aula - Integral)',
  'Turno Completo',
];

export const SpacesBookingModule: React.FC<SpacesBookingModuleProps> = ({
  spaces,
  reservations,
  activeTurno,
  userEmail,
  userDisplayName,
  userRole,
  permissions,
  onSaveReservations,
}) => {
  const canBook = userRole === 'ADMIN' || permissions.pode_reservar_espacos;
  const activeSpaces = useMemo(() => spaces.filter((s) => s.ativo), [spaces]);

  const [filterDate, setFilterDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [filterSpaceId, setFilterSpaceId] = useState<string>('TODOS');
  const [showAllDates, setShowAllDates] = useState<boolean>(true);
  const [onlyActiveTurno, setOnlyActiveTurno] = useState<boolean>(true);

  // Formulário de reserva
  const [editingId, setEditingId] = useState<string | null>(null);
  const [spaceId, setSpaceId] = useState<string>(activeSpaces[0]?.id || '');
  const [date, setDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [turno, setTurno] = useState<Turno>(activeTurno);
  const [horario, setHorario] = useState<string>(HORARIOS_PADRAO[0]);
  const [atividade, setAtividade] = useState<string>('');
  const [observacoes, setObservacoes] = useState<string>('');
  const [conflictError, setConflictError] = useState<string | null>(null);

  useEffect(() => {
    if (!editingId) {
      setTurno(activeTurno);
    }
  }, [activeTurno, editingId]);

  const [pendingAction, setPendingAction] = useState<{
    nextList: SpaceReservation[];
    title: string;
    description: string;
    details: string[];
    confirmLabel: string;
    variant?: 'primary' | 'danger';
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const filteredReservations = useMemo(() => {
    return reservations
      .filter((r) => (onlyActiveTurno ? r.turno === activeTurno : true))
      .filter((r) => (showAllDates ? true : r.date === filterDate))
      .filter((r) => (filterSpaceId === 'TODOS' ? true : r.spaceId === filterSpaceId))
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.horario.localeCompare(b.horario) ||
          a.spaceName.localeCompare(b.spaceName)
      );
  }, [reservations, onlyActiveTurno, activeTurno, showAllDates, filterDate, filterSpaceId]);

  const resetForm = () => {
    setEditingId(null);
    setSpaceId(activeSpaces[0]?.id || '');
    setDate(new Date().toISOString().slice(0, 10));
    setTurno(activeTurno);
    setHorario(HORARIOS_PADRAO[0]);
    setAtividade('');
    setObservacoes('');
    setConflictError(null);
  };

  const handleStartEdit = (res: SpaceReservation) => {
    setEditingId(res.id);
    setSpaceId(res.spaceId);
    setDate(res.date);
    setTurno(res.turno);
    setHorario(res.horario);
    setAtividade(res.atividade);
    setObservacoes(res.observacoes || '');
    setConflictError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePrepareSave = (e: React.FormEvent) => {
    e.preventDefault();
    setConflictError(null);

    const selectedSpace = activeSpaces.find((s) => s.id === spaceId);
    if (!selectedSpace) {
      setConflictError('Selecione um espaço alternativo válido.');
      return;
    }
    if (!atividade.trim()) {
      setConflictError('Informe a turma ou atividade pedagógica da reserva.');
      return;
    }

    // Bloqueio automático de conflito de horário no mesmo espaço/data/turno
    const conflict = reservations.find(
      (r) =>
        r.id !== editingId &&
        r.spaceId === spaceId &&
        r.date === date &&
        r.turno === turno &&
        (r.horario === horario ||
          r.horario === 'Turno Completo' ||
          horario === 'Turno Completo')
    );

    if (conflict) {
      setConflictError(
        `Conflito de horário: "${selectedSpace.nome}" já está reservado em ${formatDateBr(
          date
        )} (${turno} · ${conflict.horario}) por ${conflict.responsavel} para "${conflict.atividade}".`
      );
      return;
    }

    const now = new Date().toISOString();
    const existing = editingId
      ? reservations.find((r) => r.id === editingId)
      : undefined;

    const payload: SpaceReservation = {
      id: editingId || generateUuid(),
      spaceId: selectedSpace.id,
      spaceName: selectedSpace.nome,
      date,
      turno,
      horario,
      responsavel: userDisplayName,
      responsavelEmail: userEmail,
      atividade: atividade.trim(),
      observacoes: observacoes.trim() || undefined,
      created_at: existing?.created_at || now,
      updated_at: now,
    };

    const nextList = editingId
      ? reservations.map((r) => (r.id === editingId ? payload : r))
      : [...reservations, payload];

    setPendingAction({
      nextList,
      title: editingId
        ? 'Confirmar atualização da reserva?'
        : 'Confirmar agendamento do espaço?',
      description:
        'A reserva será gravada em reservas_espacos.json no Google Drive institucional.',
      details: [
        `Espaço: ${payload.spaceName}`,
        `Data e Horário: ${formatDateBr(payload.date)} · ${payload.turno} · ${payload.horario}`,
        `Atividade: ${payload.atividade}`,
        `Responsável: ${payload.responsavel}`,
      ],
      confirmLabel: editingId ? 'Atualizar Reserva' : 'Confirmar Reserva',
    });
  };

  const handlePrepareCancel = (res: SpaceReservation) => {
    setPendingAction({
      nextList: reservations.filter((r) => r.id !== res.id),
      title: 'Cancelar reserva de espaço?',
      description: 'O horário voltará a ficar disponível para a equipe escolar.',
      details: [
        `Espaço: ${res.spaceName}`,
        `Data: ${formatDateBr(res.date)} · ${res.horario}`,
        `Responsável: ${res.responsavel}`,
      ],
      confirmLabel: 'Cancelar Reserva',
      variant: 'danger',
    });
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-[#1C2F57] p-2.5 text-white shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-[#1C2F57]">
                Reserva de Espaços Alternativos
              </h1>
              <p className="text-xs text-[#475569]">
                Agenda compartilhada de ambientes pedagógicos com bloqueio automático de
                conflitos em <span className="font-mono">reservas_espacos.json</span>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#475569]">
              {activeSpaces.length} espaços ativos
            </span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Lista / Agenda de Reservas */}
        <section
          className={`rounded-xl border border-[#E2E8F0] bg-white p-6 ${
            canBook ? 'lg:col-span-7' : 'lg:col-span-12'
          }`}
        >
          <div className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-display text-sm font-bold text-[#0F172A]">
              Agenda de Ocupação ({filteredReservations.length})
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterSpaceId}
                onChange={(e) => setFilterSpaceId(e.target.value)}
                className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
              >
                <option value="TODOS">Todos os espaços</option>
                {activeSpaces.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.nome}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 text-xs text-[#475569]">
                <input
                  type="checkbox"
                  checked={onlyActiveTurno}
                  onChange={(e) => setOnlyActiveTurno(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#1C2F57]"
                />
                <span>Somente {activeTurno}</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs text-[#475569]">
                <input
                  type="checkbox"
                  checked={showAllDates}
                  onChange={(e) => setShowAllDates(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#1C2F57]"
                />
                <span>Todas as datas</span>
              </label>

              {!showAllDates && (
                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  className="rounded-lg border border-[#E2E8F0] px-2.5 py-1 font-mono text-xs text-[#0F172A]"
                />
              )}
            </div>
          </div>

          {filteredReservations.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-[#CBD5E1] py-12 text-center text-xs text-[#475569]">
              Nenhuma reserva encontrada para o filtro selecionado.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {filteredReservations.map((res) => {
                const canModifyThis =
                  userRole === 'ADMIN' ||
                  (canBook &&
                    res.responsavelEmail.toLowerCase() === userEmail.toLowerCase());

                return (
                  <div
                    key={res.id}
                    className="flex items-start justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#1C2F57] px-2 py-0.5 text-[11px] font-semibold text-white">
                          {res.spaceName}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-[#0F172A]">
                          <Calendar className="h-3 w-3 text-[#F08A1D]" />
                          {formatDateBr(res.date)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs text-[#475569]">
                          <Clock className="h-3 w-3 text-[#F08A1D]" />
                          {res.turno} · {res.horario}
                        </span>
                      </div>

                      <h3 className="mt-2 font-display text-sm font-bold text-[#0F172A]">
                        {res.atividade}
                      </h3>
                      <p className="mt-1 text-xs text-[#475569]">
                        <strong className="text-[#1C2F57]">Responsável:</strong>{' '}
                        {res.responsavel}
                      </p>
                      {res.observacoes && (
                        <p className="mt-1 text-xs text-[#475569]">
                          {res.observacoes}
                        </p>
                      )}
                    </div>

                    {canModifyThis && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(res)}
                          title="Editar reserva"
                          className="rounded-lg border border-[#E2E8F0] bg-white p-1.5 text-[#475569] hover:bg-slate-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrepareCancel(res)}
                          title="Cancelar reserva"
                          className="rounded-lg border border-[#E2E8F0] bg-white p-1.5 text-[#DC2626] hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Formulário de Agendamento */}
        {canBook ? (
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 lg:col-span-5 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#1C2F57]">
                {editingId ? 'Editar Reserva de Espaço' : 'Nova Reserva de Espaço'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-[#475569] hover:underline"
                >
                  Cancelar edição
                </button>
              )}
            </div>

            {conflictError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-[#DC2626]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{conflictError}</span>
              </div>
            )}

            <form onSubmit={handlePrepareSave} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Espaço Alternativo
                </label>
                <select
                  value={spaceId}
                  onChange={(e) => setSpaceId(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                >
                  {activeSpaces.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.nome}
                      {sp.capacidade ? ` (${sp.capacidade})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Data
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
                    Turno
                  </label>
                  <select
                    value={turno}
                    onChange={(e) => setTurno(e.target.value as Turno)}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                  >
                    <option value="Matutino">Matutino</option>
                    <option value="Integral">Integral</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Horário / Aula
                </label>
                <select
                  value={horario}
                  onChange={(e) => setHorario(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                >
                  {HORARIOS_PADRAO.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Turma / Atividade Pedagógica
                </label>
                <input
                  type="text"
                  required
                  value={atividade}
                  onChange={(e) => setAtividade(e.target.value)}
                  placeholder="Ex.: Turma 02 — Oficina de Robótica / Aula de Biologia"
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Responsável pela Reserva
                </label>
                <input
                  type="text"
                  value={userDisplayName}
                  readOnly
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-slate-50 px-3 py-2 text-xs font-medium text-[#475569]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Observações / Recursos Necessários (opcional)
                </label>
                <textarea
                  rows={2}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Ex.: Projetor, microfones, organização em círculo..."
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>

              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1C2F57] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#142240]"
              >
                <Plus className="h-4 w-4" />
                <span>{editingId ? 'Salvar Alterações' : 'Reservar Espaço'}</span>
              </button>
            </form>
          </section>
        ) : (
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-12 text-xs text-[#475569]">
            Você está visualizando a agenda em modo leitura. Solicite ao Administrador a
            permissão <strong>Reservar espaços alternativos</strong> para agendar horários.
          </section>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        variant={pendingAction?.variant || 'primary'}
        title={pendingAction?.title || ''}
        description={pendingAction?.description || ''}
        details={pendingAction?.details}
        confirmLabel={pendingAction?.confirmLabel || 'Confirmar'}
        isProcessing={isSaving}
        onCancel={() => setPendingAction(null)}
        onConfirm={async () => {
          if (!pendingAction) return;
          setIsSaving(true);
          try {
            await onSaveReservations(pendingAction.nextList);
            setPendingAction(null);
            resetForm();
          } finally {
            setIsSaving(false);
          }
        }}
      />
    </div>
  );
};
