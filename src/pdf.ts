import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { AppSettings, Diario, PhotoRecord } from './types'
import { blobToDataUrl } from './db'

const NAVY = [16, 44, 70] as const
const ORANGE = [232, 126, 45] as const
const GRAY = [91, 104, 116] as const
const ptDate = (value: string) => value ? value.split('-').reverse().join('/') : 'A preencher'
const today = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` }
const weekday = (value: string) => value ? new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`)) : 'A preencher'
const blank = (value?: string | number | null) => value === '' || value === undefined || value === null ? 'A preencher' : String(value)
const titleCase = (s: string) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s
type LastTable = { lastAutoTable?: { finalY: number } }

export async function buildDiaryPdf(diary: Diario, obraName: string, obraDescricao: string, settings: AppSettings, photos: PhotoRecord[]): Promise<Blob> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  const pageW = 210, margin = 13, contentW = pageW - margin * 2
  doc.setProperties({ title: `Diário de Obra - ${obraName} - ${ptDate(diary.data)}`, subject: 'Diário de Obra — Padrão Oficial Construtora M2D', author: 'Construtora M2D' })

  const drawRunningHeader = () => {
    doc.setFillColor(...NAVY); doc.rect(0, 0, pageW, 13, 'F')
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8)
    doc.text(`CONSTRUTORA M2D — Diário de Obra | ${obraName} (${obraDescricao}) • ${ptDate(diary.data)}`, margin, 8.5, { maxWidth: contentW })
  }
  const heading = (y: number, n: string, text: string, subtitle = '') => {
    if (y > 260) { doc.addPage(); drawRunningHeader(); y = 21 }
    doc.setFillColor(...ORANGE); doc.roundedRect(margin, y, 9, 8, 1.5, 1.5, 'F')
    doc.setTextColor(...NAVY); doc.setFont('helvetica', 'bold'); doc.setFontSize(10)
    doc.text(n, margin + 4.5, y + 5.6, { align: 'center' }); doc.text(text, margin + 12, y + 5.7)
    if (subtitle) { doc.setFont('helvetica', 'normal'); doc.setTextColor(...GRAY); doc.setFontSize(7); doc.text(subtitle, margin + 12, y + 10.1) }
    return y + (subtitle ? 14 : 12)
  }
  const subheading = (y: number, text: string, subtitle = '') => {
    if (y > 270) { doc.addPage(); drawRunningHeader(); y = 21 }
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...NAVY); doc.setFontSize(8.5); doc.text(text, margin, y)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...GRAY); doc.setFontSize(6.5)
    if (subtitle) doc.text(subtitle, margin, y + 3.8)
    return y + (subtitle ? 7 : 5.5)
  }
  const table = (head: string[], body: string[][], startY: number, options: Record<string, unknown> = {}) => {
    autoTable(doc, {
      startY, margin: { left: margin, right: margin, top: 19, bottom: 15 }, head: [head], body,
      theme: 'grid', styles: { font: 'helvetica', fontSize: 7, cellPadding: 2.1, overflow: 'linebreak', textColor: [40, 50, 60], lineColor: [220, 225, 230], lineWidth: 0.15 },
      headStyles: { fillColor: [...NAVY], textColor: 255, fontStyle: 'bold', fontSize: 7 }, alternateRowStyles: { fillColor: [247, 249, 251] },
      didDrawPage: () => { if (doc.getNumberOfPages() > 1) drawRunningHeader() },
      ...options,
    })
    return (doc as unknown as LastTable).lastAutoTable?.finalY ?? startY + 10
  }

  // Cabeçalho e identificação
  doc.setFillColor(...NAVY); doc.rect(0, 0, pageW, 37, 'F')
  if (settings.logo) { try { doc.addImage(settings.logo, margin, 7, 22, 22, undefined, 'FAST') } catch { /* logo opcional */ } }
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(16)
  doc.text('CONSTRUTORA M2D', settings.logo ? margin + 28 : margin, 14)
  doc.setFontSize(10); doc.text('DIÁRIO DE OBRA', settings.logo ? margin + 28 : margin, 22)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.text('PADRÃO OFICIAL DE DIÁRIO DE OBRA', settings.logo ? margin + 28 : margin, 29)

  doc.setFillColor(245, 247, 249); doc.roundedRect(margin, 42, contentW, 38, 2, 2, 'F')
  doc.setTextColor(...GRAY); doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.text('OBRA', margin + 4, 49); doc.text('DATA', margin + 105, 49)
  doc.setTextColor(...NAVY); doc.setFontSize(10); doc.text(obraName, margin + 4, 55); doc.setFontSize(7.5); doc.text(`${ptDate(diary.data)} — ${titleCase(weekday(diary.data))}`, margin + 105, 55, { maxWidth: 73 })
  doc.setTextColor(...GRAY); doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.text('DESCRIÇÃO', margin + 4, 63)
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...NAVY); doc.setFontSize(8); doc.text(blank(obraDescricao), margin + 4, 68)
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...GRAY); doc.setFontSize(7); doc.text('CLIMA — MANHÃ', margin + 4, 75); doc.text('TARDE', margin + 76, 75)
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...NAVY); doc.setFontSize(8); doc.text(blank(diary.climaManha), margin + 31, 75); doc.text(blank(diary.climaTarde), margin + 89, 75)

  let y = table(['RESPONSABILIDADE', 'NOME / VÍNCULO', 'STATUS'], [
    ['Supervisor de obras', `${blank(diary.supervisor)} — ${blank(diary.supervisorCargo)}`, ''],
    ['Chefia de campo', blank(diary.chefia), ''],
    ['Almoxarifado', blank(diary.almoxarife), `Ficha: ${diary.fichaPresenca}`],
  ], 84, { columnStyles: { 0: { cellWidth: 37 }, 1: { cellWidth: 105 }, 2: { cellWidth: 42 } } })

  y = heading(y + 2, '1', 'Efetivo presente')
  const totalPrev = diary.efetivo.reduce((n, e) => n + (Number(e.previsto) || 0), 0)
  const totalPresent = diary.efetivo.reduce((n, e) => n + (Number(e.presente) || 0), 0)
  const crewRows = diary.efetivo.map((e) => [e.funcao, String(e.previsto), String(e.presente), e.observacoes || (e.presente < e.previsto ? `Falta: ${e.previsto - e.presente}` : '—')])
  crewRows.push(['TOTAL GERAL', String(totalPrev), String(totalPresent), totalPresent < totalPrev ? `Faltas: ${totalPrev - totalPresent}` : ''])
  y = table(['FUNÇÃO', 'PREVISTO', 'PRESENTE', 'OBSERVAÇÕES (FALTAS / REMANEJAMENTOS)'], crewRows, y, { columnStyles: { 0: { cellWidth: 50 }, 1: { cellWidth: 21 }, 2: { cellWidth: 21 }, 3: { cellWidth: 92 } }, didParseCell: (data: { row: { index: number }; section: string; cell: { styles: { fontStyle: string; textColor: number[] } } }) => { if (data.section === 'body' && data.row.index === crewRows.length - 1) { data.cell.styles.fontStyle = 'bold'; data.cell.styles.textColor = [...NAVY] } } })
  if (diary.fichaPresenca === 'Pendente') { doc.setFont('helvetica', 'italic'); doc.setFontSize(7); doc.setTextColor(190, 72, 53); doc.text('Preencher após recebimento da ficha do almoxarifado.', margin, y + 4); y += 6 }

  y = heading(y + 2, '2', 'Serviços executados e tempos', 'Planejamento vs. execução real • Base histórica de produtividade')
  const serviceRows = diary.servicos.length ? diary.servicos.map((s) => [
    `${blank(s.etapa)}${s.casa ? ` — Casa ${s.casa}` : ''}\n${s.servico || 'A preencher'}`, s.regime,
    `${blank(s.equipe)}\nEstimado: ${blank(s.estimado)}`, `${s.status}\nReal: ${blank(s.tempoReal)}\nConclusão: ${ptDate(s.concluidoEm)}`,
  ]) : [['A preencher', 'A preencher', 'A preencher', 'A preencher']]
  table(['ETAPA / LOCAL — SERVIÇO EXECUTADO', 'REGIME', 'EQUIPE / TEMPO ESTIMADO', 'STATUS / TEMPO REAL'], serviceRows, y, { columnStyles: { 0: { cellWidth: 82 }, 1: { cellWidth: 19 }, 2: { cellWidth: 42 }, 3: { cellWidth: 41 } } })

  doc.addPage(); drawRunningHeader(); y = 21
  y = heading(y, '3', 'Materiais, insumos e compras')
  y = subheading(y, '3.1  Saída / consumo por etapa', 'Materiais utilizados na obra')
  y = table(['ETAPA / LOCAL', 'MATERIAL / INSUMO', 'QUANTIDADE', 'UNID.', 'OBSERVAÇÕES'], diary.materiais.length ? diary.materiais.map((m) => [m.etapa || 'A preencher', m.material || 'A preencher', m.quantidade || 'A preencher', m.unidade, m.observacoes || '—']) : [['A preencher', 'A preencher', 'A preencher', 'un', '—']], y)
  y = subheading(y + 5, '3.2  Materiais recebidos hoje (Almoxarifado)')
  y = table(['FORNECEDOR', 'ITEM', 'QUANTIDADE', 'UNID.', 'Nº DA NOTA FISCAL'], diary.recebimentos.length ? diary.recebimentos.map((m) => [m.fornecedor || 'A preencher', m.item || 'A preencher', m.quantidade || 'A preencher', m.unidade, m.notaFiscal || 'A preencher']) : [['A preencher', 'A preencher', 'A preencher', 'un', 'A preencher']], y)
  y = subheading(y + 5, '3.3  Pedidos para a semana (Lorane → Joyce)')
  y = table(['INSUMO', 'QUANTIDADE', 'UNID.', 'PRAZO', 'VALOR ESTIMADO', 'ALÇADA'], diary.pedidos.length ? diary.pedidos.map((p) => [p.insumo || 'A preencher', p.quantidade || 'A preencher', p.unidade, p.prazo ? ptDate(p.prazo) : 'A preencher', p.valor ? p.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'A preencher', p.valor > 1000 ? 'Aprovação da Diretoria (Diego)' : 'Compras — Joyce']) : [['A preencher', 'A preencher', 'un', 'A preencher', 'A preencher', 'Compras — Joyce']], y, {
    didParseCell: (data: { section: string; column: { index: number }; row: { index: number }; cell: { styles: { fontStyle: string; textColor: number[]; fillColor: number[] } } }) => {
      if (data.section === 'body' && data.column.index === 5) {
        const needsApproval = (diary.pedidos[data.row.index]?.valor ?? 0) > 1000
        data.cell.styles.fontStyle = 'bold'
        data.cell.styles.textColor = needsApproval ? [179, 77, 67] : [62, 125, 94]
        data.cell.styles.fillColor = needsApproval ? [251, 232, 230] : [232, 243, 236]
      }
    },
  })
  y += 5
  if (y > 265) { doc.addPage(); drawRunningHeader(); y = 21 }
  doc.setFont('helvetica', 'italic'); doc.setFontSize(7); doc.setTextColor(...GRAY)
  doc.text('Regra de alçada: pedidos de até R$ 1.000,00 recebem o selo Compras — Joyce; pedidos acima de R$ 1.000,00 exigem Aprovação da Diretoria (Diego).', margin, y, { maxWidth: contentW })

  y = heading(y + 5, '4', 'Ocorrências e pendências')
  const pending = diary.pendencias.length ? diary.pendencias.map((p) => [p.descricao, p.responsavel || 'A preencher', p.status]) : [['Nenhuma pendência registrada.', '—', '—']]
  y = table(['DESCRIÇÃO', 'RESPONSÁVEL', 'STATUS'], pending, y)
  y = subheading(y + 5, 'Ocorrências do dia')
  y = table(['REGISTRO'], [[diary.ocorrencias.trim() || 'Nenhuma ocorrência registrada.']], y)

  const sortedPhotos = [...photos].sort((a, b) => a.ordem - b.ordem)
  y = heading(y + 2, '5', 'Registro fotográfico')
  if (!sortedPhotos.length) {
    table(['FOTO', 'TÍTULO / ETAPA', 'LEGENDA'], [['A preencher', 'A preencher', 'A preencher']], y)
  } else {
    for (let i = 0; i < sortedPhotos.length; i += 2) {
      const pair = sortedPhotos.slice(i, i + 2)
      const cellW = (contentW - 8) / 2, imgW = cellW - 2
      const prepared: { data: string; w: number; h: number; p: PhotoRecord }[] = []
      let rowH = 0
      for (const p of pair) {
        const data = await blobToDataUrl(p.blob)
        const dims = await imageDimensions(data)
        const scale = Math.min(imgW / dims.width, 72 / dims.height)
        prepared.push({ data, w: dims.width * scale, h: dims.height * scale, p }); rowH = Math.max(rowH, dims.height * scale + 18)
      }
      if (y + rowH > 278) { doc.addPage(); drawRunningHeader(); y = 21 }
      for (let j = 0; j < prepared.length; j++) {
        const item = prepared[j], x = margin + j * (cellW + 8)
        doc.setFillColor(247, 249, 251); doc.roundedRect(x, y, cellW, rowH, 1.5, 1.5, 'F')
        doc.addImage(item.data, 'JPEG', x + 1, y + 1, item.w, item.h, undefined, 'FAST')
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...NAVY)
        doc.text(`Foto ${String(item.p.ordem + 1).padStart(2, '0')} • ${item.p.titulo || 'A preencher'}`, x + 2, y + item.h + 5, { maxWidth: cellW - 4 })
        doc.setFont('helvetica', 'normal'); doc.setTextColor(...GRAY); doc.setFontSize(6.5)
        doc.text(item.p.legenda || 'A preencher', x + 2, y + item.h + 9, { maxWidth: cellW - 4 })
      }
      y += rowH + 5
    }
  }

  if (y + 38 > 278) { doc.addPage(); drawRunningHeader(); y = 21 }
  y = heading(y + 2, '', 'Assinaturas')
  const signatureWidth = contentW / Math.max(diary.assinaturas.length, 1)
  for (let index = 0; index < diary.assinaturas.length; index++) {
    const assinatura = diary.assinaturas[index], x = margin + index * signatureWidth, w = signatureWidth - 6
    if (assinatura.desenho) { try { doc.addImage(assinatura.desenho, 'PNG', x + 3, y, w, 15, undefined, 'FAST') } catch { /* assinatura opcional */ } }
    doc.setDrawColor(115, 125, 135); doc.line(x + 2, y + 18, x + w, y + 18)
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...NAVY); doc.setFontSize(7); doc.text(assinatura.nome || 'A preencher', x + 2, y + 22, { maxWidth: w - 2 })
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...GRAY); doc.setFontSize(6); doc.text(assinatura.cargo || 'A preencher', x + 2, y + 26, { maxWidth: w - 2 })
  }

  const emission = today(), pageCount = doc.getNumberOfPages()
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page)
    if (page > 1) drawRunningHeader()
    doc.setDrawColor(225, 229, 233); doc.line(margin, 284, pageW - margin, 284)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.2); doc.setTextColor(...GRAY)
    doc.text(`Construtora M2D — Padrão Oficial de Diário de Obra • ${obraName} • Emissão: ${emission} • Página ${page} de ${pageCount}`, margin, 289, { maxWidth: contentW - 5 })
  }
  return doc.output('blob')
}

function imageDimensions(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => { const image = new Image(); image.onload = () => resolve({ width: image.naturalWidth || 1, height: image.naturalHeight || 1 }); image.onerror = () => resolve({ width: 1, height: 1 }); image.src = src })
}
