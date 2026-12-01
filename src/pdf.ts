import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { AppSettings, Diario, PhotoRecord } from './types'
import { blobToDataUrl } from './db'

const NAVY = [16, 44, 70] as const
const ORANGE = [232, 126, 45] as const
const GRAY = [91, 104, 116] as const
const PAGE_W = 210
const MARGIN = 13
const CONTENT_W = PAGE_W - MARGIN * 2
const TOP_Y = 21
const BOTTOM_Y = 278
const FOOTER_Y = 284
const TABLE_GAP = 8
const FONT = 'DejaVuSans'
// DejaVu Sans tem cobertura para →, ✓, •, — e acentos; Roboto não traz esses símbolos.
const FONT_FILES = { normal: 'DejaVuSans.ttf', bold: 'DejaVuSans-Bold.ttf', italic: 'DejaVuSans-Oblique.ttf' } as const
type FontStyle = keyof typeof FONT_FILES

const ptDate = (value: string) => value ? value.split('-').reverse().join('/') : 'A preencher'
const today = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` }
const weekday = (value: string) => value ? new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`)) : 'A preencher'
const blank = (value?: string | number | null) => value === '' || value === undefined || value === null ? 'A preencher' : String(value)
const titleCase = (s: string) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s
type LastTable = { lastAutoTable?: { finalY: number } }
type TextOptions = { align?: 'left' | 'center' | 'right' | 'justify'; maxWidth?: number; baseline?: 'alphabetic' | 'ideographic' | 'bottom' | 'top' | 'middle' | 'hanging' }
type TableOptions = Record<string, unknown>

const fontCache: Partial<Record<FontStyle, string>> = {}
function base64FromBytes(bytes: Uint8Array) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(binary)
}
async function registerFont(doc: jsPDF, style: FontStyle) {
  if (!fontCache[style]) {
    const response = await fetch(`${import.meta.env.BASE_URL}fonts/${FONT_FILES[style]}`)
    if (!response.ok) throw new Error(`Fonte ${FONT_FILES[style]} indisponível (${response.status})`)
    fontCache[style] = base64FromBytes(new Uint8Array(await response.arrayBuffer()))
  }
  doc.addFileToVFS(FONT_FILES[style], fontCache[style]!)
  doc.addFont(FONT_FILES[style], FONT, style)
}

export async function buildDiaryPdf(diary: Diario, obraName: string, obraDescricao: string, settings: AppSettings, photos: PhotoRecord[]): Promise<Blob> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  doc.setProperties({ title: `Diário de Obra - ${obraName} - ${ptDate(diary.data)}`, subject: 'Diário de Obra — Padrão Oficial Construtora M2D', author: 'Construtora M2D' })

  // Fonte Unicode embutida (Helvetica não cobre "→", "•", acentos fora do WinAnsi).
  let unicode = true
  try { await Promise.all((Object.keys(FONT_FILES) as FontStyle[]).map((style) => registerFont(doc, style))) } catch { unicode = false }

  const fontName = () => unicode ? FONT : 'helvetica'
  // Sem a fonte embutida, degrada caracteres que o Helvetica não desenha.
  const safe = (value: string) => unicode
    ? value.replace(/[\u{1F000}-\u{1FAFF}\u{FE0F}\u{200D}]/gu, '').replace(/\s{2,}/g, ' ')
    : value.replace(/[\u2190-\u21FF]/g, 'para').replace(/[\u2713\u2714]/g, 'OK').replace(/[^\u0000-\u00FF]/g, '')
  const useFont = (style: FontStyle, size: number) => { doc.setFont(fontName(), style); doc.setFontSize(size) }
  const write = (text: string, x: number, baseline: number, options?: TextOptions) => doc.text(safe(text), x, baseline, options)
  const wrap = (text: string, width: number) => doc.splitTextToSize(safe(text), width) as string[]

  let y = TOP_Y

  // Páginas que já receberam o cabeçalho: a página 1 tem a capa. Sem esse controle,
  // cada tabela da mesma página redesenharia a faixa do cabeçalho sobre si mesma.
  const headeredPages = new Set<number>([1])
  const drawRunningHeader = () => {
    headeredPages.add(doc.getCurrentPageInfo().pageNumber)
    doc.setFillColor(...NAVY); doc.rect(0, 0, PAGE_W, 13, 'F')
    doc.setTextColor(255, 255, 255); useFont('bold', 8)
    write(`CONSTRUTORA M2D — Diário de Obra | ${obraName} (${obraDescricao}) • ${ptDate(diary.data)}`, MARGIN, 8.5, { maxWidth: CONTENT_W })
  }
  /** Abre nova página (com cabeçalho) quando o bloco não cabe inteiro na atual. */
  const ensureSpace = (height: number) => {
    if (y + height > BOTTOM_Y) { doc.addPage(); drawRunningHeader(); y = TOP_Y }
  }
  /** Título de seção: número + texto, sempre junto do conteúdo seguinte (reserve = altura mínima do bloco que vem depois). */
  const heading = (n: string, text: string, subtitle = '', reserve = 28) => {
    const blockH = (subtitle ? 17 : 14) + 6
    ensureSpace(blockH + reserve)
    const top = y
    doc.setFillColor(...ORANGE); doc.roundedRect(MARGIN, top, 9, 8, 1.5, 1.5, 'F')
    doc.setTextColor(...NAVY); useFont('bold', 10)
    if (n) write(n, MARGIN + 4.5, top + 5.6, { align: 'center' })
    write(text, MARGIN + 12, top + 5.7)
    if (subtitle) { useFont('normal', 7); doc.setTextColor(...GRAY); write(subtitle, MARGIN + 12, top + 10.1) }
    y = top + (subtitle ? 14 : 11)
  }
  const subheading = (text: string, subtitle = '', reserve = 28) => {
    ensureSpace((subtitle ? 12 : 10) + reserve)
    const top = y
    useFont('bold', 8.5); doc.setTextColor(...NAVY); write(text, MARGIN, top)
    if (subtitle) { useFont('normal', 6.5); doc.setTextColor(...GRAY); write(subtitle, MARGIN, top + 3.8) }
    y = top + (subtitle ? 7 : 5.5)
  }
  const note = (text: string, color: readonly number[] = GRAY, style: FontStyle = 'italic', size = 7) => {
    useFont(style, size); doc.setTextColor(color[0], color[1], color[2])
    const lines = wrap(text, CONTENT_W)
    const blockH = lines.length * size * 0.45 + 3
    ensureSpace(blockH)
    doc.text(lines, MARGIN, y)
    y += blockH
  }
  const table = (head: string[], body: string[][], options: TableOptions = {}) => {
    ensureSpace(26)
    autoTable(doc, {
      startY: y, margin: { left: MARGIN, right: MARGIN, top: 19, bottom: 18 }, head: [head.map(safe)], body: body.map((row) => row.map(safe)),
      theme: 'grid', styles: { font: fontName(), fontStyle: 'normal', fontSize: 7, cellPadding: 2.1, overflow: 'linebreak', textColor: [40, 50, 60], lineColor: [220, 225, 230], lineWidth: 0.15 },
      headStyles: { fillColor: [...NAVY], textColor: 255, fontStyle: 'bold', fontSize: 7 }, alternateRowStyles: { fillColor: [247, 249, 251] },
      didDrawPage: () => { if (!headeredPages.has(doc.getCurrentPageInfo().pageNumber)) drawRunningHeader() },
      ...options,
    })
    // Cursor sempre abaixo da tabela: base para o próximo título nunca subir.
    y = ((doc as unknown as LastTable).lastAutoTable?.finalY ?? y) + TABLE_GAP
  }

  // ---------- Cabeçalho e identificação ----------
  doc.setFillColor(...NAVY); doc.rect(0, 0, PAGE_W, 37, 'F')
  if (settings.logo) { try { doc.addImage(settings.logo, MARGIN, 7, 22, 22, undefined, 'FAST') } catch { /* logo opcional */ } }
  doc.setTextColor(255, 255, 255); useFont('bold', 16)
  write('CONSTRUTORA M2D', settings.logo ? MARGIN + 28 : MARGIN, 14)
  useFont('bold', 10); write('DIÁRIO DE OBRA', settings.logo ? MARGIN + 28 : MARGIN, 22)
  useFont('normal', 7.5); write('PADRÃO OFICIAL DE DIÁRIO DE OBRA', settings.logo ? MARGIN + 28 : MARGIN, 29)

  doc.setFillColor(245, 247, 249); doc.roundedRect(MARGIN, 42, CONTENT_W, 38, 2, 2, 'F')
  doc.setTextColor(...GRAY); useFont('bold', 7); write('OBRA', MARGIN + 4, 49); write('DATA', MARGIN + 105, 49)
  doc.setTextColor(...NAVY); useFont('bold', 10); write(obraName, MARGIN + 4, 55, { maxWidth: 95 })
  useFont('normal', 7.5); write(`${ptDate(diary.data)} — ${titleCase(weekday(diary.data))}`, MARGIN + 105, 55, { maxWidth: 73 })
  doc.setTextColor(...GRAY); useFont('bold', 7); write('DESCRIÇÃO', MARGIN + 4, 63)
  useFont('normal', 8); doc.setTextColor(...NAVY); write(blank(obraDescricao), MARGIN + 4, 68, { maxWidth: CONTENT_W - 8 })
  useFont('bold', 7); doc.setTextColor(...GRAY); write('CLIMA — MANHÃ', MARGIN + 4, 75); write('TARDE', MARGIN + 76, 75)
  useFont('normal', 8); doc.setTextColor(...NAVY); write(blank(diary.climaManha), MARGIN + 31, 75); write(blank(diary.climaTarde), MARGIN + 89, 75)

  y = 84
  table(['RESPONSABILIDADE', 'NOME / VÍNCULO', 'STATUS'], [
    ['Supervisor de obras', `${blank(diary.supervisor)} — ${blank(diary.supervisorCargo)}`, ''],
    ['Chefia de campo', blank(diary.chefia), ''],
    ['Almoxarifado', blank(diary.almoxarife), `Ficha: ${diary.fichaPresenca}`],
  ], { columnStyles: { 0: { cellWidth: 37 }, 1: { cellWidth: 105 }, 2: { cellWidth: 42 } } })

  // ---------- 1. Efetivo ----------
  heading('1', 'Efetivo presente')
  const totalPrev = diary.efetivo.reduce((n, e) => n + (Number(e.previsto) || 0), 0)
  const totalPresent = diary.efetivo.reduce((n, e) => n + (Number(e.presente) || 0), 0)
  const crewRows = diary.efetivo.map((e) => [e.funcao, String(e.previsto), String(e.presente), e.observacoes || (e.presente < e.previsto ? `Falta: ${e.previsto - e.presente}` : '—')])
  crewRows.push(['TOTAL GERAL', String(totalPrev), String(totalPresent), totalPresent < totalPrev ? `Faltas: ${totalPrev - totalPresent}` : ''])
  table(['FUNÇÃO', 'PREVISTO', 'PRESENTE', 'OBSERVAÇÕES (FALTAS / REMANEJAMENTOS)'], crewRows, { columnStyles: { 0: { cellWidth: 50 }, 1: { cellWidth: 21 }, 2: { cellWidth: 21 }, 3: { cellWidth: 92 } }, didParseCell: (data: { row: { index: number }; section: string; cell: { styles: { fontStyle: string; textColor: number[] } } }) => { if (data.section === 'body' && data.row.index === crewRows.length - 1) { data.cell.styles.fontStyle = 'bold'; data.cell.styles.textColor = [...NAVY] } } })
  if (diary.fichaPresenca === 'Pendente') note('Preencher após recebimento da ficha do almoxarifado.', [190, 72, 53])

  // ---------- 2. Serviços ----------
  heading('2', 'Serviços executados e tempos', 'Planejamento vs. execução real • Base histórica de produtividade')
  const serviceRows = diary.servicos.length ? diary.servicos.map((s) => [
    `${blank(s.etapa)}${s.casa ? ` — Casa ${s.casa}` : ''}\n${s.servico || 'A preencher'}`, s.regime,
    `${blank(s.equipe)}\nEstimado: ${blank(s.estimado)}`, `${s.status}\nReal: ${blank(s.tempoReal)}\nConclusão: ${ptDate(s.concluidoEm)}`,
  ]) : [['A preencher', 'A preencher', 'A preencher', 'A preencher']]
  table(['ETAPA / LOCAL — SERVIÇO EXECUTADO', 'REGIME', 'EQUIPE / TEMPO ESTIMADO', 'STATUS / TEMPO REAL'], serviceRows, { columnStyles: { 0: { cellWidth: 82 }, 1: { cellWidth: 19 }, 2: { cellWidth: 42 }, 3: { cellWidth: 41 } } })

  // ---------- 3. Materiais ----------
  heading('3', 'Materiais, insumos e compras')
  subheading('3.1  Saída / consumo por etapa', 'Materiais utilizados na obra')
  table(['ETAPA / LOCAL', 'MATERIAL / INSUMO', 'QUANTIDADE', 'UNID.', 'OBSERVAÇÕES'], diary.materiais.length ? diary.materiais.map((m) => [m.etapa || 'A preencher', m.material || 'A preencher', m.quantidade || 'A preencher', m.unidade, m.observacoes || '—']) : [['A preencher', 'A preencher', 'A preencher', 'un', '—']])
  subheading('3.2  Materiais recebidos hoje (Almoxarifado)')
  table(['FORNECEDOR', 'ITEM', 'QUANTIDADE', 'UNID.', 'Nº DA NOTA FISCAL'], diary.recebimentos.length ? diary.recebimentos.map((m) => [m.fornecedor || 'A preencher', m.item || 'A preencher', m.quantidade || 'A preencher', m.unidade, m.notaFiscal || 'A preencher']) : [['A preencher', 'A preencher', 'A preencher', 'un', 'A preencher']])
  subheading('3.3  Pedidos para a semana (Lorane → Joyce)')
  table(['INSUMO', 'QUANTIDADE', 'UNID.', 'PRAZO', 'VALOR ESTIMADO', 'ALÇADA'], diary.pedidos.length ? diary.pedidos.map((p) => [p.insumo || 'A preencher', p.quantidade || 'A preencher', p.unidade, p.prazo ? ptDate(p.prazo) : 'A preencher', p.valor ? p.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'A preencher', p.valor > 1000 ? 'Aprovação da Diretoria (Diego)' : 'Compras — Joyce']) : [['A preencher', 'A preencher', 'un', 'A preencher', 'A preencher', 'Compras — Joyce']], {
    didParseCell: (data: { section: string; column: { index: number }; row: { index: number }; cell: { styles: { fontStyle: string; textColor: number[]; fillColor: number[] } } }) => {
      if (data.section === 'body' && data.column.index === 5) {
        const needsApproval = (diary.pedidos[data.row.index]?.valor ?? 0) > 1000
        data.cell.styles.fontStyle = 'bold'
        data.cell.styles.textColor = needsApproval ? [179, 77, 67] : [62, 125, 94]
        data.cell.styles.fillColor = needsApproval ? [251, 232, 230] : [232, 243, 236]
      }
    },
  })
  note('Regra de alçada: pedidos de até R$ 1.000,00 recebem o selo Compras — Joyce; pedidos acima de R$ 1.000,00 exigem Aprovação da Diretoria (Diego).')

  // ---------- 4. Ocorrências ----------
  heading('4', 'Ocorrências e pendências')
  const pending = diary.pendencias.length ? diary.pendencias.map((p) => [p.descricao, p.responsavel || 'A preencher', p.status]) : [['Nenhuma pendência registrada.', '—', '—']]
  table(['DESCRIÇÃO', 'RESPONSÁVEL', 'STATUS'], pending)
  subheading('Ocorrências do dia')
  table(['REGISTRO'], [[diary.ocorrencias.trim() || 'Nenhuma ocorrência registrada.']])

  // ---------- 5. Registro fotográfico ----------
  const sortedPhotos = [...photos].sort((a, b) => a.ordem - b.ordem)
  type PhotoCell = { data: string; w: number; h: number; titleLines: string[]; legendLines: string[]; boxH: number }
  const photoRows: { cells: PhotoCell[]; rowH: number }[] = []
  if (sortedPhotos.length) {
    const cellW = (CONTENT_W - 8) / 2
    const imgW = cellW - 8
    for (let i = 0; i < sortedPhotos.length; i += 2) {
      const cells: PhotoCell[] = []
      for (const p of sortedPhotos.slice(i, i + 2)) {
        const data = await blobToDataUrl(p.blob)
        const dims = await imageDimensions(data)
        const scale = Math.min(imgW / Math.max(dims.width, 1), 70 / Math.max(dims.height, 1))
        useFont('bold', 7)
        const titleLines = wrap(`Foto ${String(p.ordem + 1).padStart(2, '0')} • ${p.titulo || 'A preencher'}`, cellW - 8)
        useFont('normal', 6.5)
        const legendLines = p.legenda?.trim() ? wrap(p.legenda, cellW - 8) : []
        const h = dims.height * scale
        // altura da célula = imagem + título + legenda (linhas reais, já quebradas)
        const boxH = 3 + h + 4.2 + titleLines.length * 3.2 + (legendLines.length ? 1.4 + legendLines.length * 3 : 0) + 3
        cells.push({ data, w: dims.width * scale, h, titleLines, legendLines, boxH })
      }
      photoRows.push({ cells, rowH: Math.max(...cells.map((item) => item.boxH)) })
    }
  }
  // O título reserva a primeira linha de fotos para não ficar sozinho no fim da página.
  heading('5', 'Registro fotográfico', '', photoRows.length ? Math.min(photoRows[0].rowH + 6, BOTTOM_Y - TOP_Y - 30) : 10)
  if (!photoRows.length) {
    useFont('italic', 7.5); doc.setTextColor(...GRAY)
    ensureSpace(8)
    write('Nenhuma foto registrada.', MARGIN, y)
    y += 8
  } else {
    const cellW = (CONTENT_W - 8) / 2
    for (const { cells, rowH } of photoRows) {
      const prepared = cells
      ensureSpace(rowH + 6)
      prepared.forEach((item, j) => {
        const x = MARGIN + j * (cellW + 8)
        doc.setFillColor(247, 249, 251); doc.roundedRect(x, y, cellW, rowH, 1.5, 1.5, 'F')
        doc.addImage(item.data, 'JPEG', x + 4, y + 3, item.w, item.h, undefined, 'FAST')
        let textY = y + 3 + item.h + 4.2
        useFont('bold', 7); doc.setTextColor(...NAVY)
        doc.text(item.titleLines, x + 4, textY)
        if (item.legendLines.length) {
          textY += item.titleLines.length * 3.2 + 1.4
          useFont('normal', 6.5); doc.setTextColor(...GRAY)
          doc.text(item.legendLines, x + 4, textY)
        }
      })
      // cursor abaixo da última linha de fotos (imagem + título + legenda)
      y += rowH + 6
    }
  }

  // ---------- 6. Assinaturas ----------
  const SIG_BLOCK = 56
  ensureSpace(SIG_BLOCK)
  const sigTop = y
  heading('6', 'Assinaturas')
  const lineY = sigTop + 31 // 25 mm livres abaixo do título para assinar
  const signatureWidth = CONTENT_W / Math.max(diary.assinaturas.length, 1)
  for (let index = 0; index < diary.assinaturas.length; index++) {
    const assinatura = diary.assinaturas[index]
    const x = MARGIN + index * signatureWidth, w = signatureWidth - 6
    if (assinatura.desenho) { try { doc.addImage(assinatura.desenho, 'PNG', x + 3, lineY - 15, w, 14, undefined, 'FAST') } catch { /* assinatura opcional */ } }
    doc.setDrawColor(115, 125, 135); doc.line(x + 2, lineY, x + w, lineY)
    useFont('bold', 7); doc.setTextColor(...NAVY)
    const nameLines = wrap(assinatura.nome || 'A preencher', w - 2)
    doc.text(nameLines, x + 2, lineY + 5)
    useFont('normal', 6); doc.setTextColor(...GRAY)
    doc.text(wrap(assinatura.cargo || 'A preencher', w - 2), x + 2, lineY + 5 + nameLines.length * 3)
  }
  // ---------- Rodapé em todas as páginas ----------
  const emission = today(), pageCount = doc.getNumberOfPages()
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page)
    if (!headeredPages.has(page)) drawRunningHeader()
    doc.setDrawColor(225, 229, 233); doc.line(MARGIN, FOOTER_Y, PAGE_W - MARGIN, FOOTER_Y)
    useFont('normal', 6.2); doc.setTextColor(...GRAY)
    write(`Construtora M2D — Padrão Oficial de Diário de Obra • ${obraName} • Emissão: ${emission} • Página ${page} de ${pageCount}`, MARGIN, 289, { maxWidth: CONTENT_W - 5 })
  }
  return doc.output('blob')
}

function imageDimensions(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => { const image = new Image(); image.onload = () => resolve({ width: image.naturalWidth || 1, height: image.naturalHeight || 1 }); image.onerror = () => resolve({ width: 1, height: 1 }); image.src = src })
}
