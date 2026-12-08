import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger' | 'warning';
  isProcessing?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  details,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  variant = 'primary',
  isProcessing = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  const confirmBtnStyle =
    variant === 'danger'
      ? 'bg-[#DC2626] hover:bg-red-700 text-white'
      : variant === 'warning'
        ? 'bg-[#F08A1D] hover:bg-[#D97706] text-white'
        : 'bg-[#1C2F57] hover:bg-[#142240] text-white';

  const Icon =
    variant === 'danger'
      ? AlertTriangle
      : variant === 'warning'
        ? Info
        : CheckCircle2;

  const iconColor =
    variant === 'danger'
      ? 'text-[#DC2626]'
      : variant === 'warning'
        ? 'text-[#F08A1D]'
        : 'text-[#1C2F57]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg bg-slate-100 p-2">
              <Icon className={`h-5 w-5 ${iconColor}`} />
            </div>
            <div>
              <h3
                id="confirm-dialog-title"
                className="text-base font-semibold text-[#0F172A]"
              >
                {title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isProcessing}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            aria-label="Fechar caixa de confirmação"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {details && details.length > 0 && (
          <div className="mt-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <ul className="space-y-1.5 text-xs text-[#475569]">
              {details.map((item, idx) => (
                <li key={idx} className="leading-relaxed">
                  • {item}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isProcessing}
            className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#475569] transition-colors hover:bg-slate-50 hover:text-[#0F172A] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isProcessing}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 ${confirmBtnStyle}`}
          >
            {isProcessing ? 'Sincronizando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
