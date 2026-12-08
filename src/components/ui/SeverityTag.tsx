import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  FileText,
  ShieldAlert,
} from 'lucide-react';
import { ClassificacaoOcorrencia } from '../../types/school';

interface SeverityTagProps {
  classificacao: ClassificacaoOcorrencia;
}

const SEVERITY_CONFIG: Record<
  ClassificacaoOcorrencia,
  { label: string; textClass: string; bgClass: string; Icon: React.FC<{ className?: string }> }
> = {
  LEVE: {
    label: 'Leve',
    textClass: 'text-[#A16207]',
    bgClass: 'bg-[#FEF9C3]/70 border-[#EAB308]/40',
    Icon: AlertCircle,
  },
  GRAVE: {
    label: 'Grave',
    textClass: 'text-[#C2410C]',
    bgClass: 'bg-[#FFEDD5]/80 border-[#F97316]/40',
    Icon: AlertTriangle,
  },
  INFRACIONAL: {
    label: 'Ato Infracional',
    textClass: 'text-[#B91C1C]',
    bgClass: 'bg-[#FEE2E2]/80 border-[#DC2626]/40',
    Icon: ShieldAlert,
  },
  RELATO: {
    label: 'Relato',
    textClass: 'text-[#1D4ED8]',
    bgClass: 'bg-[#DBEAFE]/70 border-[#3B82F6]/40',
    Icon: FileText,
  },
};

export const SeverityTag: React.FC<SeverityTagProps> = ({ classificacao }) => {
  const cfg = SEVERITY_CONFIG[classificacao] || SEVERITY_CONFIG.RELATO;
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold whitespace-nowrap shrink-0 ${cfg.bgClass} ${cfg.textClass}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{cfg.label}</span>
    </span>
  );
};
