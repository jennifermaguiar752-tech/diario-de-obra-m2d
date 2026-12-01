import Dexie, { type Table } from 'dexie'
import type { AppSettings, Diario, PhotoRecord } from './types'
import { DEFAULT_SETTINGS } from './types'

class DiarioDatabase extends Dexie {
  diarios!: Table<Diario, string>
  fotos!: Table<PhotoRecord, string>
  settings!: Table<{ id: string; value: AppSettings }, string>
  constructor() {
    super('DiarioObraM2D')
    this.version(1).stores({ diarios: 'id, data, obraId, status', fotos: 'id, diarioId, ordem', settings: 'id' })
  }
}
export const db = new DiarioDatabase()
export const novoId = () => crypto.randomUUID()

function newDiary(data: string, settings: AppSettings, demo = false): Diario {
  const id = demo ? 'diario-exemplo-2026-11-30' : novoId()
  return {
    id, obraId: settings.obras[0]?.id ?? '', data, status: 'rascunho', climaManha: demo ? 'Sol com nuvens' : '', climaTarde: demo ? 'Sol' : '',
    supervisor: settings.supervisor, supervisorCargo: settings.supervisorCargo, chefia: settings.chefia,
    almoxarife: settings.almoxarife, fichaPresenca: demo ? 'Pendente' : 'Pendente',
    efetivo: settings.equipePadrao.map((r) => ({ ...r, presente: r.previsto, observacoes: '' })),
    servicos: demo ? [
      { id: novoId(), etapa: 'Laje treliçada', casa: '', servico: 'Montagem e escoramento de laje treliçada com vigotas pré-moldadas intercaladas com lajotas cerâmicas vazadas, pontos para iluminação embutida, escoras telescópicas metálicas e eletrodutos posicionados na alvenaria.', regime: 'Diária', equipe: 'Pedreiros e serventes', estimado: '1 dia', tempoReal: '', concluidoEm: '', status: 'Em andamento' },
      { id: novoId(), etapa: 'Reboco', casa: '', servico: 'Execução de reboco externo em parede de alvenaria.', regime: 'Empreita', equipe: 'Equipe de reboco', estimado: '1 dia', tempoReal: '', concluidoEm: '', status: 'Em andamento' },
    ] : [],
    materiais: [], recebimentos: [], pedidos: [], ocorrencias: '',
    pendencias: [{ id: novoId(), descricao: 'Recebimento da ficha de presença da equipe pelo almoxarifado (Manuel Peixoto Diogenes Neto) para fechamento do efetivo do dia', responsavel: settings.almoxarife, status: 'PENDENTE', automatica: true }],
    assinaturas: [
      { nome: 'Matheus', cargo: 'Supervisor de Obras', desenho: '' },
      { nome: settings.almoxarife, cargo: 'Almoxarifado', desenho: '' },
      { nome: 'Lorane', cargo: 'Engenharia de Planejamento', desenho: '' },
    ], criadoEm: new Date().toISOString(), atualizadoEm: new Date().toISOString(),
  }
}

let initialization: Promise<void> | null = null
export function ensureDatabase(): Promise<void> {
  initialization ??= (async () => {
    await db.open()
    if (!(await db.settings.get('principal'))) await db.settings.put({ id: 'principal', value: DEFAULT_SETTINGS })
    if ((await db.diarios.count()) === 0) {
      const settings = (await db.settings.get('principal'))!.value
      await db.diarios.put(newDiary('2026-11-30', settings, true))
    }
  })()
  return initialization
}
export async function getSettings(): Promise<AppSettings> { return (await db.settings.get('principal'))?.value ?? DEFAULT_SETTINGS }
export async function saveSettings(settings: AppSettings): Promise<void> { await db.settings.put({ id: 'principal', value: settings }) }
export async function createDiary(data: string): Promise<Diario> {
  const settings = await getSettings()
  const diary = newDiary(data, settings)
  await db.diarios.put(diary)
  return diary
}
export async function duplicateDiary(source: Diario, data: string): Promise<Diario> {
  const copy: Diario = { ...source, id: novoId(), data, status: 'rascunho', efetivo: source.efetivo.map((e) => ({ ...e, presente: e.previsto, observacoes: '' })),
    servicos: source.servicos.map((s) => ({ ...s, id: novoId(), tempoReal: '', concluidoEm: '', status: 'Em andamento' as const })),
    materiais: [], recebimentos: [], pedidos: [], pendencias: [], ocorrencias: '', fichaPresenca: 'Pendente' as const,
    assinaturas: source.assinaturas.map((a) => ({ ...a, desenho: '' })), criadoEm: new Date().toISOString(), atualizadoEm: new Date().toISOString() }
  const settings = await getSettings()
  copy.pendencias.push({ id: novoId(), descricao: 'Recebimento da ficha de presença da equipe pelo almoxarifado (Manuel Peixoto Diogenes Neto) para fechamento do efetivo do dia', responsavel: settings.almoxarife, status: 'PENDENTE', automatica: true })
  await db.diarios.put(copy)
  return copy
}
export async function getBackup(): Promise<string> {
  const photos = await db.fotos.toArray()
  const asBase64 = await Promise.all(photos.map(async (p) => ({ ...p, blob: await blobToDataUrl(p.blob) })))
  return JSON.stringify({ format: 'diario-obra-m2d', version: 1, exportedAt: new Date().toISOString(), settings: await getSettings(), diarios: await db.diarios.toArray(), fotos: asBase64 }, null, 2)
}
export async function restoreBackup(file: File): Promise<void> {
  const data = JSON.parse(await file.text())
  if (data.format !== 'diario-obra-m2d' || !Array.isArray(data.diarios) || !data.settings || !Array.isArray(data.fotos)) throw new Error('Arquivo de backup inválido ou incompatível.')
  const photos = await Promise.all(data.fotos.map(async (p: Omit<PhotoRecord, 'blob'> & { blob: string }) => ({ ...p, blob: await dataUrlToBlob(p.blob) })))
  await db.transaction('rw', db.settings, db.diarios, db.fotos, async () => {
    await db.settings.put({ id: 'principal', value: data.settings })
    await db.diarios.clear(); await db.diarios.bulkPut(data.diarios)
    await db.fotos.clear(); if (photos.length) await db.fotos.bulkPut(photos)
  })
}
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(blob) })
}
export async function dataUrlToBlob(url: string): Promise<Blob> { const res = await fetch(url); return res.blob() }
