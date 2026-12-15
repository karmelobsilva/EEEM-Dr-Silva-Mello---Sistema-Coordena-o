import React, { useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileImage,
  FileText,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Student, Turno, UserPermissions, UserRole } from '../types/school';
import {
  formatDateBr,
  normalizeComparableName,
  sanitizeExternalUrl,
  scoreStudentNameMatch,
} from '../lib/normalizers';
import { DrivePhoto } from './ui/DrivePhoto';
import { ConfirmDialog } from './ui/ConfirmDialog';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

interface ExtractedPortrait {
  id: string;
  pageNumber: number;
  detectedText: string;
  previewUrl: string;
  blob: Blob;
  matchedStudentId: string;
  confidence: number;
}

interface CarometroModuleProps {
  anoLetivo: string;
  turno: Turno;
  onChangeTurno: (t: Turno) => void;
  accessToken: string | null;
  students: Student[];
  alertThreshold: number;
  userRole: UserRole;
  permissions: UserPermissions;
  getEffectiveAlertCount: (studentId: string) => number;
  onUploadCarometroPhotos: (
    assignments: Array<{ studentId: string; blob: Blob; fileName: string }>
  ) => Promise<void>;
  onOpenDossier: (student: Student) => void;
}

interface PdfTextSpan {
  text: string;
  x: number;
  y: number; // canvas-space Y (top-down)
  width: number;
  height: number;
}

function clusterSpansIntoLabels(spans: PdfTextSpan[], scale: number): PdfTextSpan[] {
  const clean = spans
    .map((s) => ({ ...s, text: s.text.trim() }))
    .filter((s) => s.text.length > 0);

  // Ordena por linha aproximada (Y) e depois X
  clean.sort((a, b) => a.y - b.y || a.x - b.x);

  const rowTolerance = 8 * scale;
  const colGapThreshold = 22 * scale;

  const grouped: PdfTextSpan[] = [];

  for (const span of clean) {
    const target = grouped.find(
      (g) =>
        Math.abs(g.y - span.y) <= rowTolerance &&
        span.x >= g.x - colGapThreshold &&
        span.x <= g.x + g.width + colGapThreshold
    );
    if (target) {
      const rightEdge = Math.max(target.x + target.width, span.x + span.width);
      target.x = Math.min(target.x, span.x);
      target.width = rightEdge - target.x;
      target.text = `${target.text} ${span.text}`.replace(/\s+/g, ' ').trim();
    } else {
      grouped.push({ ...span });
    }
  }

  return grouped;
}

function findNonWhiteCropBox(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  centerX: number,
  bottomY: number,
  scale: number
): { sx: number; sy: number; sw: number; sh: number } | null {
  const searchW = Math.round(135 * scale);
  const searchH = Math.round(155 * scale);

  const x0 = Math.max(0, Math.round(centerX - searchW / 2));
  const y0 = Math.max(0, Math.round(bottomY - searchH - 4 * scale));
  const w = Math.min(canvasWidth - x0, searchW);
  const h = Math.min(canvasHeight - y0, Math.round(bottomY - y0 - 2 * scale));

  if (w < 24 || h < 24) return null;

  const imgData = ctx.getImageData(x0, y0, w, h).data;
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let darkPixels = 0;

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const idx = (py * w + px) * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      const a = imgData[idx + 3];
      if (a > 20 && (r < 242 || g < 242 || b < 242)) {
        darkPixels++;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
    }
  }

  // Exige densidade mínima para evitar capturar linhas finas de borda
  if (darkPixels < 180 || maxX - minX < 25 || maxY - minY < 25) {
    return null;
  }

  return {
    sx: x0 + minX,
    sy: y0 + minY,
    sw: maxX - minX + 1,
    sh: maxY - minY + 1,
  };
}

export const CarometroModule: React.FC<CarometroModuleProps> = ({
  anoLetivo,
  turno,
  onChangeTurno,
  accessToken,
  students,
  alertThreshold,
  userRole,
  permissions,
  getEffectiveAlertCount,
  onUploadCarometroPhotos,
  onOpenDossier,
}) => {
  const canViewDossier =
    userRole === 'ADMIN' || permissions.visualizarFichaIndividual;
  const [selectedTurma, setSelectedTurma] = useState<string>('TODAS');
  const [search, setSearch] = useState<string>('');

  // Estado do Importador de Carômetro em PDF
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [showPdfImporter, setShowPdfImporter] = useState(false);
  const [importTurma, setImportTurma] = useState<string>('');
  const [isParsingPdf, setIsParsingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [extractedPortraits, setExtractedPortraits] = useState<ExtractedPortrait[]>(
    []
  );
  const [confirmUploadOpen, setConfirmUploadOpen] = useState(false);
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);

  const turmas = useMemo(() => {
    const set = new Set(students.map((s) => s.turma));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [students]);

  const effectiveImportTurma = importTurma || turmas[0] || '';

  const turmaStudentsForImport = useMemo(() => {
    if (!effectiveImportTurma) return students;
    return students
      .filter((s) => s.turma === effectiveImportTurma)
      .sort((a, b) => a.nome_completo.localeCompare(b.nome_completo, 'pt-BR'));
  }, [students, effectiveImportTurma]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => (selectedTurma === 'TODAS' ? true : s.turma === selectedTurma))
      .filter((s) =>
        !q
          ? true
          : s.nome_completo.toLowerCase().includes(q) ||
            s.turma.toLowerCase().includes(q)
      )
      .sort(
        (a, b) =>
          a.turma.localeCompare(b.turma, 'pt-BR') ||
          a.nome_completo.localeCompare(b.nome_completo, 'pt-BR')
      );
  }, [students, selectedTurma, search]);

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setPdfError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (turmaStudentsForImport.length === 0) {
      setPdfError('Não há estudantes cadastrados na turma selecionada.');
      if (pdfInputRef.current) pdfInputRef.current.value = '';
      return;
    }

    setIsParsingPdf(true);
    setExtractedPortraits([]);

    try {
      const buffer = await file.arrayBuffer();
      const pdfDoc = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) })
        .promise;

      const scale = 2.0;
      const results: ExtractedPortrait[] = [];
      const usedStudentIds = new Set<string>();

      for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) continue;

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        }).promise;

        const textContent = await page.getTextContent();
        const spans: PdfTextSpan[] = [];

        for (const item of textContent.items) {
          if (!('str' in item) || !item.str.trim()) continue;
          const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
          spans.push({
            text: item.str,
            x: tx[4],
            y: tx[5],
            width: (item.width || 40) * scale,
            height: (item.height || 10) * scale,
          });
        }

        const labels = clusterSpansIntoLabels(spans, scale);

        // Combina linhas adjacentes caso um nome longo quebre em 2 linhas na mesma coluna
        const mergedLabels: PdfTextSpan[] = [];
        for (const lbl of labels) {
          const prev = mergedLabels.find(
            (m) =>
              Math.abs(m.x + m.width / 2 - (lbl.x + lbl.width / 2)) < 45 * scale &&
              lbl.y - m.y > 0 &&
              lbl.y - m.y <= 18 * scale
          );
          if (prev) {
            prev.text = `${prev.text} ${lbl.text}`.replace(/\s+/g, ' ').trim();
            prev.x = Math.min(prev.x, lbl.x);
            prev.width = Math.max(prev.width, lbl.width);
          } else {
            mergedLabels.push({ ...lbl });
          }
        }

        for (let idx = 0; idx < mergedLabels.length; idx++) {
          const lbl = mergedLabels[idx];
          const comparable = normalizeComparableName(lbl.text);
          if (
            !comparable ||
            comparable.length < 5 ||
            comparable.includes('CAROMETRO') ||
            comparable.includes('SILVA MELLO') ||
            comparable.includes('TURMA') ||
            comparable.includes('SEGES') ||
            comparable.includes('PAGINA')
          ) {
            continue;
          }

          // Encontra melhor estudante correspondente na turma
          let bestStudent: Student | null = null;
          let bestScore = 0;
          for (const st of turmaStudentsForImport) {
            const score = scoreStudentNameMatch(lbl.text, st.nome_completo);
            if (score > bestScore) {
              bestScore = score;
              bestStudent = st;
            }
          }

          if (bestScore < 0.45 && comparable.split(' ').length < 2) {
            continue;
          }

          const crop = findNonWhiteCropBox(
            ctx,
            canvas.width,
            canvas.height,
            lbl.x + lbl.width / 2,
            lbl.y - lbl.height,
            scale
          );

          if (!crop) continue;

          const outCanvas = document.createElement('canvas');
          outCanvas.width = crop.sw;
          outCanvas.height = crop.sh;
          const outCtx = outCanvas.getContext('2d');
          if (!outCtx) continue;

          outCtx.drawImage(
            canvas,
            crop.sx,
            crop.sy,
            crop.sw,
            crop.sh,
            0,
            0,
            crop.sw,
            crop.sh
          );

          const blob = await new Promise<Blob | null>((resolve) =>
            outCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
          );
          if (!blob) continue;

          const previewUrl = URL.createObjectURL(blob);
          const assignedId =
            bestStudent &&
            bestScore >= 0.5 &&
            !usedStudentIds.has(bestStudent.student_id)
              ? bestStudent.student_id
              : '';

          if (assignedId) usedStudentIds.add(assignedId);

          results.push({
            id: `pdf-${pageNum}-${idx}`,
            pageNumber: pageNum,
            detectedText: lbl.text,
            previewUrl,
            blob,
            matchedStudentId: assignedId,
            confidence: Math.round(bestScore * 100),
          });
        }
      }

      if (results.length === 0) {
        setPdfError(
          'Nenhuma foto com nome correspondente foi detectada automaticamente no PDF. Verifique se o PDF contém texto selecionável abaixo das fotos e pertence à turma selecionada.'
        );
      } else {
        setExtractedPortraits(results);
      }
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? `Falha ao processar PDF: ${err.message}`
          : 'Erro ao processar arquivo PDF.'
      );
    } finally {
      setIsParsingPdf(false);
      if (pdfInputRef.current) pdfInputRef.current.value = '';
    }
  };

  const confirmedAssignments = useMemo(() => {
    return extractedPortraits.filter((p) => Boolean(p.matchedStudentId));
  }, [extractedPortraits]);

  return (
    <div className="space-y-6">
      {/* Barra de Filtros */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="font-display text-lg font-bold text-[#1C2F57]">
              Carômetro dos Estudantes ({filtered.length})
            </h1>
            <p className="text-xs text-[#475569]">
              Ano Letivo {anoLetivo} · Turno {turno} · Identificação visual e acesso
              imediato ao dossiê
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
              {(['Matutino', 'Integral'] as Turno[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setSelectedTurma('TODAS');
                    onChangeTurno(t);
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    turno === t
                      ? 'bg-[#1C2F57] text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <select
              value={selectedTurma}
              onChange={(e) => setSelectedTurma(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A]"
            >
              <option value="TODAS">Todas as turmas</option>
              {turmas.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar estudante..."
                className="w-48 rounded-lg border border-[#E2E8F0] pl-8 pr-3 py-1.5 text-xs text-[#0F172A] focus:border-[#1C2F57] focus:outline-none"
              />
            </div>

            {userRole === 'ADMIN' && (
              <button
                type="button"
                onClick={() => setShowPdfImporter((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#F08A1D] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#D97706] whitespace-nowrap shrink-0"
              >
                <FileImage className="h-3.5 w-3.5" />
                <span>Importar Carômetro em PDF</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Importador de Carômetro em PDF */}
      {showPdfImporter && userRole === 'ADMIN' && (
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#1C2F57]">
                Importação Automática de Carômetro em PDF
              </h2>
              <p className="text-xs text-[#475569]">
                Selecione a turma, envie o PDF do carômetro e revise o vínculo entre
                cada foto recortada e o estudante antes de enviar para{' '}
                <span className="font-mono">/Carometro_Fotos/</span> no Drive.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowPdfImporter(false);
                setExtractedPortraits([]);
                setPdfError(null);
              }}
              className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#475569] hover:bg-slate-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A]">
                1. Turno
              </label>
              <select
                value={turno}
                onChange={(e) => onChangeTurno(e.target.value as Turno)}
                className="mt-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
              >
                <option value="Matutino">Matutino</option>
                <option value="Integral">Integral</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F172A]">
                2. Turma de Destino
              </label>
              <select
                value={effectiveImportTurma}
                onChange={(e) => setImportTurma(e.target.value)}
                className="mt-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
              >
                {turmas.length === 0 && <option value="">Sem turmas neste turno</option>}
                {turmas.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={handlePdfUpload}
              className="hidden"
            />

            <button
              type="button"
              disabled={isParsingPdf || turmas.length === 0}
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-4 py-2 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {isParsingPdf
                  ? 'Extraindo fotos do PDF...'
                  : '3. Selecionar Arquivo PDF'}
              </span>
            </button>
          </div>

          {pdfError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
              {pdfError}
            </div>
          )}

          {extractedPortraits.length > 0 && (
            <div className="space-y-4 border-t border-[#E2E8F0] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A]">
                    Revisão Visual ({extractedPortraits.length} retratos extraídos ·{' '}
                    {confirmedAssignments.length} vinculados)
                  </h3>
                  <p className="text-xs text-[#475569]">
                    Confira cada correspondência e ajuste manualmente se necessário.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={confirmedAssignments.length === 0}
                  onClick={() => setConfirmUploadOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2F57] px-4 py-2 text-xs font-semibold text-white hover:bg-[#142240] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#F08A1D]" />
                  <span>
                    Confirmar e Salvar {confirmedAssignments.length} Foto(s) no Drive
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {extractedPortraits.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.detectedText}
                      className="h-20 w-16 rounded-lg border border-[#E2E8F0] object-cover shrink-0 bg-white"
                    />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-[11px] font-semibold text-[#475569]">
                          Texto PDF: {item.detectedText}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setExtractedPortraits((prev) =>
                              prev.filter((p) => p.id !== item.id)
                            )
                          }
                          title="Descartar recorte"
                          className="text-[#DC2626] hover:opacity-75 shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <select
                        value={item.matchedStudentId}
                        onChange={(e) => {
                          const val = e.target.value;
                          setExtractedPortraits((prev) =>
                            prev.map((p) =>
                              p.id === item.id ? { ...p, matchedStudentId: val } : p
                            )
                          );
                        }}
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                      >
                        <option value="">-- Ignorar / Sem vínculo --</option>
                        {turmaStudentsForImport.map((st) => (
                          <option key={st.student_id} value={st.student_id}>
                            {st.nome_completo}
                          </option>
                        ))}
                      </select>

                      <p className="text-[10px] text-[#475569]">
                        Pág. {item.pageNumber} · Similaridade automática:{' '}
                        <strong>{item.confidence}%</strong>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Galeria Fotográfica */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-12 text-center text-sm text-[#475569]">
          Nenhum estudante encontrado no turno {turno} para o filtro aplicado.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filtered.map((student) => {
            const safeDoc = sanitizeExternalUrl(student.google_doc_url);
            const activeCount = getEffectiveAlertCount(student.student_id);
            const isTransferred = student.status === 'Transferido';
            const transferDateBr = student.data_transferencia
              ? formatDateBr(student.data_transferencia)
              : '';
            const isAlert = !isTransferred && activeCount >= alertThreshold;

            return (
              <div
                key={student.student_id}
                className="flex flex-col justify-between overflow-hidden rounded-xl border border-[#E2E8F0] bg-white transition-shadow hover:shadow-md"
              >
                <div>
                  <div className="relative aspect-square w-full bg-[#1C2F57] flex items-center justify-center overflow-hidden">
                    <DrivePhoto
                      accessToken={accessToken}
                      driveFileId={student.foto_drive_id}
                      externalUrl={student.foto_url}
                      studentName={student.nome_completo}
                      className="h-full w-full rounded-none border-0"
                      textClassName="font-display text-3xl font-bold tracking-tight"
                    />
                    {isTransferred ? (
                      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-center gap-1 rounded-md bg-[#DC2626] px-2 py-1 text-[10px] font-bold text-white shadow-sm">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        <span>
                          {transferDateBr
                            ? `TRANSFERIDO EM ${transferDateBr}`
                            : 'TRANSFERIDO DE ESCOLA'}
                        </span>
                      </div>
                    ) : isAlert ? (
                      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-center gap-1 rounded-md bg-[#DC2626] px-2 py-1 text-[11px] font-bold text-white shadow-sm">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        <span>Alerta ({activeCount})</span>
                      </div>
                    ) : null}
                  </div>

                  <div className="p-3.5">
                    <h2 className="line-clamp-2 font-display text-sm font-bold text-[#0F172A]">
                      {student.nome_completo}
                    </h2>
                    <p className="mt-1 text-xs text-[#475569]">
                      {student.turma}
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      {student.turno}
                    </p>
                  </div>
                </div>

                {(canViewDossier || safeDoc) && (
                  <div className="flex items-center gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] p-3">
                    {canViewDossier && (
                      <button
                        type="button"
                        onClick={() => onOpenDossier(student)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1C2F57] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#142240] whitespace-nowrap"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span>Abrir Dossiê</span>
                      </button>
                    )}
                    {safeDoc && (
                      <a
                        href={safeDoc}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir no Google Docs"
                        className="rounded-lg border border-[#E2E8F0] bg-white p-1.5 text-[#F08A1D] hover:bg-slate-100 shrink-0"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirmUploadOpen}
        title={`Enviar ${confirmedAssignments.length} foto(s) para o Google Drive?`}
        description="As imagens recortadas serão salvas em /EEEM_Dr_Silva_Mello_Sistema/Carometro_Fotos/ e vinculadas aos respectivos estudantes."
        details={[
          `Turma: ${effectiveImportTurma} (${turno})`,
          `Fotos confirmadas: ${confirmedAssignments.length}`,
        ]}
        confirmLabel="Salvar Fotos no Drive"
        isProcessing={isUploadingPhotos}
        onCancel={() => setConfirmUploadOpen(false)}
        onConfirm={async () => {
          setIsUploadingPhotos(true);
          try {
            await onUploadCarometroPhotos(
              confirmedAssignments.map((p) => ({
                studentId: p.matchedStudentId,
                blob: p.blob,
                fileName: `${p.matchedStudentId}.jpg`,
              }))
            );
            setConfirmUploadOpen(false);
            setExtractedPortraits([]);
            setShowPdfImporter(false);
          } finally {
            setIsUploadingPhotos(false);
          }
        }}
      />
    </div>
  );
};
