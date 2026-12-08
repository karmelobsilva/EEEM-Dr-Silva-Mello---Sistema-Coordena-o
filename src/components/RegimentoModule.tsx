import React, { useMemo, useState } from 'react';
import { BookOpen, Search, ShieldCheck } from 'lucide-react';
import {
  ARTIGO_DESCRICOES,
  REGIMENTO_MEDIDAS_DISCIPLINARES,
  REGIMENTO_SEDU_ES,
  RegimentoArtigo,
  searchRegimento,
} from '../data/regimento-sedu';
import { SeverityTag } from './ui/SeverityTag';

export const RegimentoModule: React.FC = () => {
  const [selectedArtigo, setSelectedArtigo] = useState<'TODOS' | RegimentoArtigo>(
    'TODOS'
  );
  const [showMedidas, setShowMedidas] = useState(false);
  const [query, setQuery] = useState('');

  const items = useMemo(() => {
    const byQuery = searchRegimento(query);
    if (selectedArtigo === 'TODOS') return byQuery;
    return byQuery.filter((i) => i.artigo === selectedArtigo);
  }, [selectedArtigo, query]);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-[#1C2F57] p-2.5 text-white shrink-0">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-[#1C2F57]">
                Regimento Escolar — EEEM Dr. Silva Mello (Versão Oficial 2026)
              </h1>
              <p className="text-xs text-[#475569]">
                Transcrição literal e integral dos Artigos 214 (Deveres I–XXXIII), 219
                (Leves I–XVII), 226 (Graves I–XI), 231 (Infracionais I–XXIII) e Medidas
                Educativas Disciplinares (Arts. 220–221, 227 e 232).
              </p>
            </div>
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar palavra-chave, artigo ou inciso..."
              className="w-full rounded-lg border border-[#E2E8F0] pl-9 pr-3 py-2 text-xs text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              ['TODOS', 'Art. 214', 'Art. 219', 'Art. 226', 'Art. 231'] as const
            ).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setShowMedidas(false);
                  setSelectedArtigo(tab);
                }}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  !showMedidas && selectedArtigo === tab
                    ? 'bg-[#1C2F57] text-white'
                    : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {tab === 'TODOS'
                  ? `Todos (${REGIMENTO_SEDU_ES.length})`
                  : `${tab} (${REGIMENTO_SEDU_ES.filter((r) => r.artigo === tab).length})`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowMedidas((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              showMedidas
                ? 'bg-[#F08A1D] text-white'
                : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#1C2F57] hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Medidas Disciplinares (Arts. 220, 221, 227 e 232)</span>
          </button>
        </div>
      </section>

      {showMedidas ? (
        <div className="space-y-4">
          {REGIMENTO_MEDIDAS_DISCIPLINARES.map((med) => (
            <section
              key={med.artigo}
              className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#F08A1D]">
                    {med.secao}
                  </p>
                  <h2 className="font-display text-base font-bold text-[#1C2F57]">
                    {med.artigo}
                  </h2>
                </div>
                <SeverityTag classificacao={med.categoria} />
              </div>

              <p className="text-sm leading-relaxed text-[#0F172A]">{med.caput}</p>

              <ul className="space-y-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs leading-relaxed text-[#0F172A]">
                {med.incisos.map((inc, i) => (
                  <li key={i}>{inc}</li>
                ))}
              </ul>

              <div className="space-y-2 pt-1 text-xs leading-relaxed text-[#475569]">
                {med.paragrafos.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <>
          {selectedArtigo !== 'TODOS' && (
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-2">
              <h2 className="font-display text-sm font-bold text-[#1C2F57]">
                {ARTIGO_DESCRICOES[selectedArtigo].titulo}
              </h2>
              <p className="text-xs text-[#475569]">
                {ARTIGO_DESCRICOES[selectedArtigo].subtitulo}
              </p>
              <p className="text-xs font-medium text-[#0F172A]">
                {ARTIGO_DESCRICOES[selectedArtigo].caput}
              </p>
              {ARTIGO_DESCRICOES[selectedArtigo].paragrafoUnico && (
                <p className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs leading-relaxed text-[#475569]">
                  {ARTIGO_DESCRICOES[selectedArtigo].paragrafoUnico}
                </p>
              )}
            </section>
          )}

          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-12 text-center text-sm text-[#475569]">
              Nenhum inciso encontrado para "{query}".
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-[#E2E8F0] bg-white p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#1C2F57]">
                          {item.artigo} · Inciso {item.inciso}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <h3 className="font-display text-sm font-bold text-[#0F172A]">
                          {item.titulo}
                        </h3>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-[#0F172A]">
                        “{item.texto}”
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.classificacoesSugeridas.map((cls) => (
                        <SeverityTag key={cls} classificacao={cls} />
                      ))}
                    </div>
                  </div>

                  <div className="mt-3 border-t border-[#E2E8F0] pt-2.5 text-xs text-[#475569]">
                    <strong className="text-[#1C2F57]">Medida prevista:</strong>{' '}
                    {item.medidaSugerida}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
