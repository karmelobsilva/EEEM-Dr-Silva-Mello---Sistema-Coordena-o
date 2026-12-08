import React, { useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';

interface DeleteYearModalProps {
  open: boolean;
  year: string;
  adminEmail: string;
  isProcessing: boolean;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}

export const DeleteYearModal: React.FC<DeleteYearModalProps> = ({
  open,
  year,
  adminEmail,
  isProcessing,
  onConfirm,
  onCancel,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [typedYear, setTypedYear] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');

  if (!open) return null;

  const resetAndClose = () => {
    setStep(1);
    setTypedYear('');
    setAcknowledged(false);
    setConfirmEmail('');
    onCancel();
  };

  const canStep1 = typedYear.trim() === year;
  const canStep2 = acknowledged;
  const canStep3 =
    confirmEmail.trim().toLowerCase() === adminEmail.trim().toLowerCase();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-year-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-red-50 p-2.5 text-[#DC2626]">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="delete-year-title"
                className="text-base font-semibold text-[#0F172A]"
              >
                Exclusão Segura do Ano Letivo {year}
              </h3>
              <p className="mt-1 text-xs text-[#475569]">
                Validação obrigatória em 3 etapas · Etapa {step} de 3
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            disabled={isProcessing}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Cancelar exclusão"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex gap-1.5">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={`h-1.5 flex-1 rounded-sm transition-colors ${
                s <= step ? 'bg-[#DC2626]' : 'bg-slate-200'
              }`}
            />
          ))}
        </div>

        <div className="mt-5">
          {step === 1 && (
            <div className="space-y-3">
              <p className="text-sm text-[#475569]">
                Esta ação enviará para a lixeira do Google Drive toda a pasta{' '}
                <span className="font-mono font-medium text-[#0F172A]">
                  /{year}/
                </span>{' '}
                (incluindo turnos Matutino e Integral, cadastros de estudantes,
                ocorrências e fichas individuais).
              </p>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Etapa 1: Digite exatamente o ano letivo ({year}) para continuar
                </label>
                <input
                  type="text"
                  value={typedYear}
                  onChange={(e) => setTypedYear(e.target.value)}
                  placeholder={`Digite ${year}`}
                  className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-sm text-[#0F172A] focus:border-[#DC2626] focus:outline-none"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs leading-relaxed text-red-900">
                Todos os dados operacionais do ano letivo {year} deixarão de ficar
                disponíveis no sistema de gestão escolar e o histórico deixará de
                aparecer nos painéis estatísticos.
              </div>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#E2E8F0] p-3 text-sm text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#DC2626]"
                />
                <span>
                  Etapa 2: Declaro ciência de que a remoção do ano letivo{' '}
                  <strong>{year}</strong> desativa permanentemente seus registros
                  neste sistema.
                </span>
              </label>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <p className="text-sm text-[#475569]">
                Etapa 3: Confirme sua sessão administrativa digitando seu e-mail
                institucional autenticado:
              </p>
              <p className="rounded-md bg-slate-100 px-3 py-1.5 font-mono text-xs text-[#0F172A]">
                {adminEmail}
              </p>
              <input
                type="email"
                value={confirmEmail}
                onChange={(e) => setConfirmEmail(e.target.value)}
                placeholder="Digite seu e-mail administrativo"
                className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#DC2626] focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={step === 1 ? resetAndClose : () => setStep((s) => (s === 3 ? 2 : 1))}
            disabled={isProcessing}
            className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#475569] hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            {step === 1 ? 'Cancelar' : 'Voltar'}
          </button>

          {step < 3 ? (
            <button
              type="button"
              disabled={(step === 1 && !canStep1) || (step === 2 && !canStep2)}
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="rounded-lg bg-[#1C2F57] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#142240] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Avançar Etapa
            </button>
          ) : (
            <button
              type="button"
              disabled={!canStep3 || isProcessing}
              onClick={async () => {
                await onConfirm();
                setStep(1);
                setTypedYear('');
                setAcknowledged(false);
                setConfirmEmail('');
              }}
              className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {isProcessing ? 'Removendo...' : `Excluir Ano ${year}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
