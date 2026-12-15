import React from 'react';
import {
  FileCheck2,
  FolderLock,
  Loader2,
  LogOut,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { Turno } from '../types/school';

interface LoginScreenProps {
  isLoggingIn: boolean;
  errorMessage: string | null;
  onLogin: () => void;
  authenticatedUser?: { displayName: string; email: string } | null;
  selectingShift?: Turno | null;
  onSelectShift?: (turno: Turno) => void;
  onSwitchAccount?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  isLoggingIn,
  errorMessage,
  onLogin,
  authenticatedUser,
  selectingShift,
  onSelectShift,
  onSwitchAccount,
}) => {
  const showShiftSelection = Boolean(authenticatedUser && onSelectShift);

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-between">
      <header className="border-b border-[#E2E8F0] bg-white px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/images/logo-silva-mello.png"
              alt="Brasão oficial da EEEM Dr. Silva Mello"
              className="h-10 w-10 object-contain"
            />
            <span className="font-display text-lg font-bold tracking-tight text-[#1C2F57] whitespace-nowrap">
              EEEM Dr. Silva Mello
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs font-medium text-[#475569] sm:inline whitespace-nowrap">
              SEDU-ES · Programa Escola do Futuro
            </span>
            <img
              src="/images/logo-escola-do-futuro.png"
              alt="Selo Programa Escola do Futuro"
              className="h-9 w-9 object-contain"
            />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-12">
        <div className="grid w-full grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-7 lg:pr-8">
            <p className="text-xs font-semibold tracking-wider text-[#F08A1D] uppercase">
              Gestão Escolar &amp; Acompanhamento Disciplinar
            </p>
            <h1
              className="mt-3 font-display text-3xl font-bold tracking-tight text-[#1C2F57] sm:text-4xl"
              style={{ textWrap: 'balance' }}
            >
              Sistema Integrado de Controle Disciplinar e Dossiês Escolares
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#475569]">
              Plataforma institucional da EEEM Dr. Silva Mello para registro de
              ocorrências, consulta ao Regimento Escolar 2026, monitoramento de
              reincidências, calendário SEDU, reserva de espaços e geração
              automática de fichas individuais no Google Docs.
            </p>

            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-3 border-t border-[#E2E8F0] pt-6">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#1C2F57]">
                  <FolderLock className="h-4 w-4 text-[#F08A1D]" />
                  <span>100% Google Drive</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  Dados organizados por Ano Letivo, Turno e Turma diretamente no
                  Drive institucional.
                </p>
              </div>

              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#1C2F57]">
                  <FileCheck2 className="h-4 w-4 text-[#F08A1D]" />
                  <span>Dossiê Google Docs</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  Sincronização idempotente com cabeçalho institucional e
                  histórico disciplinar completo.
                </p>
              </div>

              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#1C2F57]">
                  <ShieldCheck className="h-4 w-4 text-[#F08A1D]" />
                  <span>Conformidade LGPD</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  Sem bancos externos e com controle de acesso granular por
                  perfil escolar.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center lg:col-span-5">
            <div className="w-full rounded-xl border border-[#E2E8F0] bg-white p-8 shadow-sm">
              <div className="flex flex-col items-center text-center">
                <div className="flex items-center justify-center gap-4">
                  <img
                    src="/images/logo-silva-mello.png"
                    alt="Brasão EEEM Dr. Silva Mello"
                    className="h-20 w-20 object-contain"
                  />
                  <img
                    src="/images/logo-escola-do-futuro.png"
                    alt="Selo Programa Escola do Futuro"
                    className="h-20 w-20 object-contain"
                  />
                </div>

                {showShiftSelection && authenticatedUser ? (
                  <>
                    <h2 className="mt-4 font-display text-xl font-bold text-[#1C2F57]">
                      Selecione o Turno de Atuação
                    </h2>
                    <p className="mt-1.5 text-sm text-[#475569]">
                      Conectado como{' '}
                      <strong className="text-[#0F172A]">
                        {authenticatedUser.displayName}
                      </strong>
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      {authenticatedUser.email}
                    </p>
                  </>
                ) : (
                  <>
                    <h2 className="mt-4 font-display text-xl font-bold text-[#0F172A]">
                      Acesso Institucional
                    </h2>
                    <p className="mt-1.5 text-sm text-[#475569]">
                      Entre com sua conta Google institucional para conectar o
                      Drive e o Docs da escola.
                    </p>
                  </>
                )}
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs leading-relaxed text-[#DC2626]"
                >
                  {errorMessage}
                </div>
              )}

              {showShiftSelection && onSelectShift ? (
                <div className="mt-6 space-y-3">
                  <button
                    type="button"
                    disabled={Boolean(selectingShift)}
                    onClick={() => onSelectShift('Matutino')}
                    className="group flex w-full items-center justify-between gap-3 rounded-xl border-2 border-sky-200 bg-[#F0F7FF] px-5 py-4 text-left transition-all hover:border-[#1C2F57] hover:bg-sky-100/70 focus-visible:outline-2 focus-visible:outline-[#1C2F57] disabled:opacity-60"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1C2F57] text-white shadow-xs">
                        {selectingShift === 'Matutino' ? (
                          <Loader2 className="h-5 w-5 animate-spin" />
                        ) : (
                          <Sun className="h-5 w-5 text-[#F08A1D]" />
                        )}
                      </div>
                      <div>
                        <p className="font-display text-base font-bold tracking-wide text-[#1C2F57]">
                          MATUTINO
                        </p>
                        <p className="text-xs text-[#475569]">
                          Painel e registros do turno da manhã · Fundo azul suave
                        </p>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(selectingShift)}
                    onClick={() => onSelectShift('Integral')}
                    className="group flex w-full items-center justify-between gap-3 rounded-xl border-2 border-emerald-200 bg-[#F2FBF6] px-5 py-4 text-left transition-all hover:border-emerald-700 hover:bg-emerald-100/70 focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-60"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-xs">
                        {selectingShift === 'Integral' ? (
                          <Loader2 className="h-5 w-5 animate-spin" />
                        ) : (
                          <Sparkles className="h-5 w-5 text-amber-300" />
                        )}
                      </div>
                      <div>
                        <p className="font-display text-base font-bold tracking-wide text-emerald-950">
                          INTEGRAL
                        </p>
                        <p className="text-xs text-[#475569]">
                          Painel e registros do ensino integral · Fundo verde menta
                        </p>
                      </div>
                    </div>
                  </button>

                  {onSwitchAccount && (
                    <div className="pt-2 text-center">
                      <button
                        type="button"
                        disabled={Boolean(selectingShift)}
                        onClick={onSwitchAccount}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] hover:text-[#1C2F57] hover:underline disabled:opacity-50"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Trocar conta Google</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-7 flex justify-center">
                  <button
                    type="button"
                    onClick={onLogin}
                    disabled={isLoggingIn}
                    className="gsi-material-button group relative inline-flex w-full items-center justify-center gap-3 rounded-lg border border-[#CBD5E1] bg-white px-5 py-3 text-sm font-semibold text-[#0F172A] shadow-xs transition-all hover:border-[#1C2F57] hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C2F57] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="h-5 w-5 shrink-0">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        className="block h-5 w-5"
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                    </span>
                    <span className="whitespace-nowrap">
                      {isLoggingIn
                        ? 'Autenticando no Google Workspace...'
                        : 'Entrar com Google'}
                    </span>
                  </button>
                </div>
              )}

              <div className="mt-6 border-t border-[#E2E8F0] pt-4 text-center text-xs text-[#475569]">
                Escopos solicitados: Google Drive e Google Docs para gestão
                exclusiva da pasta institucional da escola.
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-[#E2E8F0] bg-white px-6 py-4 text-center text-xs text-[#475569]">
        EEEM Dr. Silva Mello · Programa Escola do Futuro · Secretaria de Estado da Educação do Espírito Santo (SEDU-ES)
      </footer>
    </div>
  );
};
