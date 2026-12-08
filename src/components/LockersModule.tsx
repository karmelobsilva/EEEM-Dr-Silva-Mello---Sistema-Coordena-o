import React from 'react';
import { Archive, KeyRound, Link2, ShieldCheck } from 'lucide-react';
import { Student, Turno } from '../types/school';

interface LockersModuleProps {
  anoLetivo: string;
  turno: Turno;
  students: Student[];
}

export const LockersModule: React.FC<LockersModuleProps> = ({
  anoLetivo,
  turno,
  students,
}) => {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="rounded-xl bg-[#1C2F57] p-3 text-white shrink-0">
              <Archive className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#F08A1D]">
                Em Desenvolvimento — Fase 2
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-[#1C2F57]">
                Gestão de Armários Escolares
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#475569]">
                Módulo estruturado para controle de concessão, devolução, chaves e
                termo de responsabilidade de armários estudantis da EEEM Dr. Silva
                Mello, operando integralmente sobre o Google Drive institucional.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-right shrink-0">
            <p className="text-[11px] font-medium text-[#475569]">
              Base vinculável pronta ({turno} · {anoLetivo})
            </p>
            <p className="mt-0.5 font-display text-xl font-bold text-[#1C2F57] tabular-nums">
              {students.length} estudantes
            </p>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5 border-t border-[#E2E8F0] pt-6 md:grid-cols-3">
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1C2F57]">
              <Link2 className="h-4 w-4 text-[#F08A1D]" />
              <span>Vínculo por Chave Única</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
              Cada armário será associado diretamente ao identificador único{' '}
              <span className="font-mono text-[#0F172A]">student_id</span> e ao{' '}
              <span className="font-mono text-[#0F172A]">turno</span>, evitando
              conflitos entre os turnos Matutino e Integral.
            </p>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1C2F57]">
              <KeyRound className="h-4 w-4 text-[#F08A1D]" />
              <span>Controle de Chaves &amp; Vistoria</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
              Registro de número do armário, bloco/corredor, entrega de chave
              reserva e estado de conservação na entrega e devolução anual.
            </p>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1C2F57]">
              <ShieldCheck className="h-4 w-4 text-[#F08A1D]" />
              <span>Persistência no Drive</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
              Armazenamento previsto em{' '}
              <span className="font-mono text-[#0F172A]">
                /{anoLetivo}/{turno}/base_armarios.json
              </span>
              , mantendo a arquitetura 100% livre de bancos externos.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
