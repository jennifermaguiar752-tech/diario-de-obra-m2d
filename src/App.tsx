import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent } from 'react'
import { db, blobToDataUrl, createDiary, duplicateDiary, ensureDatabase, getBackup, getSettings, novoId, restoreBackup, saveSettings } from './db'
import type { AppSettings, Assinatura, Diario, MaterialReceived, MaterialUse, Pendencia, PhotoRecord, ServiceTask, Unidade, Weather, WeeklyOrder } from './types'
import { ETAPAS_SUGERIDAS, UNIDADES } from './types'
import { buildDiaryPdf } from './pdf'
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Calendar, Camera, Check, CheckCircle2, ChevronDown, ChevronRight, ClipboardList, Cloud, CloudDrizzle, CloudOff, CloudRainWind, CloudSun, Download, Eye, HardDrive, HardHat, Images, Info, Lock, LockOpen, Mic, Minus, PenLine, Plus, Settings, Share2, Sun, Trash2, TrendingDown, TrendingUp, Upload, Users, Warehouse, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

type Screen = 'home' | 'editor' | 'productivity' | 'settings'
type EntryKey = 'servicos' | 'materiais' | 'recebimentos' | 'pedidos' | 'pendencias'
type EntryByKey = { servicos: ServiceTask; materiais: MaterialUse; recebimentos: MaterialReceived; pedidos: WeeklyOrder; pendencias: Pendencia }
type Entry = EntryByKey[EntryKey]
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const brDate = (value: string) => value ? value.split('-').reverse().join('/') : 'A preencher'
const weekDay = (value: string) => value ? new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`)) : ''
const cx = (...s: Array<string | false | null | undefined>) => s.filter(Boolean).join(' ')

function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [diaries, setDiaries] = useState<Diario[]>([])
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [current, setCurrent] = useState<Diario | null>(null)
  const currentRef = useRef<Diario | null>(null)
  const [photos, setPhotos] = useState<PhotoRecord[]>([])
  const [loaded, setLoaded] = useState(false)
  const [toast, setToast] = useState('')
  const [pdfUrl, setPdfUrl] = useState('')
  const [storageInfo, setStorageInfo] = useState<{ usage: number; quota: number } | null>(null)
  const [isBuildingPdf, setIsBuildingPdf] = useState(false)
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const backupRef = useRef<HTMLInputElement>(null)

  const refresh = useCallback(async (selectedId?: string) => {
    await ensureDatabase()
    const [all, prefs] = await Promise.all([db.diarios.orderBy('data').reverse().toArray(), getSettings()])
    setDiaries(all); setSettings(prefs)
    const next = selectedId ? all.find((d) => d.id === selectedId) : currentRef.current ? all.find((d) => d.id === currentRef.current!.id) : null
    currentRef.current = next ?? null
    setCurrent(next ?? null)
    if (next) setPhotos(await db.fotos.where('diarioId').equals(next.id).sortBy('ordem'))
    else setPhotos([])
    setLoaded(true)
  }, [])
  useEffect(() => { void refresh() }, [])
  useEffect(() => { if (!toast) return; const id = window.setTimeout(() => setToast(''), 2800); return () => window.clearTimeout(id) }, [toast])
  useEffect(() => { if (screen !== 'settings') return; void navigator.storage?.estimate().then((r) => setStorageInfo({ usage: r.usage ?? 0, quota: r.quota ?? 0 })) }, [screen])
  useEffect(() => () => { if (pdfUrl) URL.revokeObjectURL(pdfUrl) }, [pdfUrl])

  const saveDiary = useCallback((value: Diario) => {
    if (value.status === 'finalizado') return
    const updated = { ...value, atualizadoEm: new Date().toISOString() }
    const automatica = { id: novoId(), descricao: 'Recebimento da ficha de presença da equipe pelo almoxarifado (Manuel Peixoto Diogenes Neto) para fechamento do efetivo do dia', responsavel: updated.almoxarife, status: 'PENDENTE' as const, automatica: true }
    if (updated.fichaPresenca === 'Pendente') {
      updated.pendencias = updated.pendencias.some((p) => p.automatica) ? updated.pendencias.map((p) => p.automatica ? { ...p, status: 'PENDENTE' as const, responsavel: updated.almoxarife } : p) : [...updated.pendencias, automatica]
    } else updated.pendencias = updated.pendencias.filter((p) => !p.automatica)
    currentRef.current = updated
    setCurrent(updated)
    setDiaries((list) => [updated, ...list.filter((d) => d.id !== updated.id)].sort((a, b) => b.data.localeCompare(a.data)))
    void db.diarios.put(updated)
  }, [])
  const change = <K extends keyof Diario>(key: K, value: Diario[K]) => { const valueToSave = currentRef.current; if (valueToSave?.status === 'rascunho') saveDiary({ ...valueToSave, [key]: value }) }
  const openDiary = async (diary: Diario) => { currentRef.current = diary; setCurrent(diary); setPhotos(await db.fotos.where('diarioId').equals(diary.id).sortBy('ordem')); setScreen('editor') }
  const createToday = async () => { const found = diaries.find((d) => d.data === today() && d.obraId === settings?.obras[0]?.id); const diary = found ?? await createDiary(today()); await refresh(diary.id); setScreen('editor') }
  const duplicateLatest = async () => { if (!diaries[0]) return; const diary = await duplicateDiary(diaries[0], today()); await refresh(diary.id); setScreen('editor'); setToast('Diário anterior duplicado.') }
  const addEntry = <K extends EntryKey>(key: K, entry: EntryByKey[K]) => { if (current) void saveDiary({ ...current, [key]: [...current[key] as EntryByKey[K][], entry] }) }
  const updateEntry = <K extends EntryKey>(key: K, id: string, patch: Partial<EntryByKey[K]>) => {
    const value = currentRef.current
    if (!value) return
    const list = (value[key] as EntryByKey[K][]).map((item) => item.id === id ? { ...item, ...patch } : item)
    saveDiary({ ...value, [key]: list } as Diario)
  }
  const removeEntry = (key: EntryKey, id: string) => { if (current) void saveDiary({ ...current, [key]: (current[key] as Entry[]).filter((entry) => entry.id !== id) } as Diario) }

  const compressPhoto = async (file: File): Promise<Blob> => {
    let bitmap: ImageBitmap | undefined
    try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { bitmap = undefined }
    const fallback = bitmap ? null : await new Promise<HTMLImageElement>((resolve, reject) => { const img = new Image(); const url = URL.createObjectURL(file); img.onload = () => { URL.revokeObjectURL(url); resolve(img) }; img.onerror = reject; img.src = url })
    const width = bitmap ? bitmap.width : fallback?.naturalWidth ?? 1
    const height = bitmap ? bitmap.height : fallback?.naturalHeight ?? 1
    const image = bitmap ?? fallback!
    const scale = Math.min(1, 1600 / width)
    const canvas = document.createElement('canvas'); canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale)
    const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0, canvas.width, canvas.height); bitmap?.close()
    return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Não foi possível comprimir a foto.')), 'image/jpeg', 0.7))
  }
  const importPhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    if (!current || !event.target.files) return
    try {
      let order = photos.length
      for (const file of Array.from(event.target.files)) {
        const blob = await compressPhoto(file)
        const record: PhotoRecord = { id: novoId(), diarioId: current.id, blob, titulo: '', legenda: '', ordem: order++, criadaEm: new Date().toISOString() }
        await db.fotos.add(record)
      }
      setPhotos(await db.fotos.where('diarioId').equals(current.id).sortBy('ordem')); setToast('Foto(s) adicionada(s).')
    } catch { setToast('Não foi possível adicionar a foto.') }
    event.target.value = ''
  }
  const editPhoto = async (photo: PhotoRecord, patch: Partial<PhotoRecord>) => { const updated = { ...photo, ...patch }; setPhotos((all) => all.map((p) => p.id === photo.id ? updated : p)); await db.fotos.put(updated) }
  const movePhoto = async (index: number, direction: -1 | 1) => {
    const reordered = [...photos].sort((a, b) => a.ordem - b.ordem); const other = index + direction
    if (other < 0 || other >= reordered.length) return
    ;[reordered[index], reordered[other]] = [reordered[other], reordered[index]]
    await db.fotos.bulkPut(reordered.map((p, i) => ({ ...p, ordem: i }))); setPhotos(reordered.map((p, i) => ({ ...p, ordem: i })))
  }
  const deletePhoto = async (id: string) => { if (!current) return; await db.fotos.delete(id); const remaining = await db.fotos.where('diarioId').equals(current.id).sortBy('ordem'); await db.fotos.bulkPut(remaining.map((p, i) => ({ ...p, ordem: i }))); setPhotos(remaining.map((p, i) => ({ ...p, ordem: i }))) }

  const exportPdf = async (preview: boolean, share = false) => {
    if (!current || !settings) return
    setIsBuildingPdf(true)
    try {
      const work = settings.obras.find((o) => o.id === current.obraId) ?? settings.obras[0]
      const blob = await buildDiaryPdf(current, work?.nome ?? 'Obra', work?.descricao ?? '', settings, photos)
      const fileName = `Diário de Obra - ${work?.nome ?? 'Obra'} - ${current.data.split('-').reverse().join('-')}.pdf`
      const file = new File([blob], fileName, { type: 'application/pdf' })
      if (share && navigator.canShare?.({ files: [file] }) && navigator.share) await navigator.share({ files: [file], title: 'Diário de Obra M2D' })
      else if (share) downloadBlob(blob, fileName)
      else if (preview) { if (pdfUrl) URL.revokeObjectURL(pdfUrl); setPdfUrl(URL.createObjectURL(blob)) }
      else downloadBlob(blob, fileName)
    } catch (e) { if (e instanceof Error && e.name !== 'AbortError') setToast('Não foi possível gerar ou compartilhar o PDF.') }
    finally { setIsBuildingPdf(false) }
  }
  const finalize = async () => { const value = currentRef.current; if (!value) return; if (value.status === 'rascunho') { if (window.confirm('Finalizar este diário? A edição ficará bloqueada até reabri-lo.')) { const final = { ...value, status: 'finalizado' as const }; currentRef.current = final; setCurrent(final); await db.diarios.put(final); setDiaries((all) => all.map((d) => d.id === final.id ? final : d)); setToast('Diário finalizado.') } } else if (window.confirm('Reabrir este diário para edição?')) { const reopened = { ...value, status: 'rascunho' as const }; currentRef.current = reopened; setCurrent(reopened); await db.diarios.put(reopened); setDiaries((all) => all.map((d) => d.id === reopened.id ? reopened : d)); setToast('Diário reaberto.') } }
  const saveBackup = async () => { const data = await getBackup(); const url = URL.createObjectURL(new Blob([data], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = `Backup-Diario-M2D-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000) }
  const restore = async (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; if (!file) return; if (!window.confirm('Importar o backup substituirá os dados e fotos atuais. Deseja continuar?')) { event.target.value = ''; return } try { await restoreBackup(file); await refresh(); setToast('Backup restaurado com sucesso.') } catch (e) { setToast(e instanceof Error ? e.message : 'Falha ao restaurar o backup.') } event.target.value = '' }

  if (!loaded || !settings) return <div className="splash"><div className="brand-mark">M2D</div><strong>Diário de Obra</strong><span>Preparando seus diários offline…</span><div className="splash-line" /></div>
  const selectedWork = settings.obras.find((o) => o.id === current?.obraId) ?? settings.obras[0]
  const readOnly = current?.status === 'finalizado'
  return <div className="app-shell">
    <header className="topbar"><button className="brand-lockup" onClick={() => setScreen('home')} aria-label="Ir ao início"><span className="brand-mark small">M2D</span><span><strong>Diário de Obra</strong><small>Construtora M2D</small></span></button><span className="offline-pill"><CheckCircle2 size={16} strokeWidth={1.75} aria-hidden="true" /> Offline pronto</span></header>
    <main className="main-content">
      {screen === 'home' && <HomeScreen diaries={diaries} settings={settings} onCreate={() => void createToday()} onDuplicate={() => void duplicateLatest()} onOpen={(d) => void openDiary(d)} onProductivity={() => setScreen('productivity')} />}
      {screen === 'editor' && current && <EditorScreen diary={current} settings={settings} work={selectedWork} photos={photos} historicoEtapas={Array.from(new Set([...ETAPAS_SUGERIDAS, ...diaries.flatMap((d) => d.servicos.map((s) => s.etapa).filter(Boolean))]))} readOnly={readOnly} cameraRef={cameraRef} galleryRef={galleryRef} onChange={change} onBack={() => setScreen('home')} onOpenSettings={() => setScreen('settings')} onAdd={addEntry} onUpdate={updateEntry} onRemove={removeEntry} onImportPhotos={importPhotos} onEditPhoto={editPhoto} onMovePhoto={movePhoto} onDeletePhoto={(id) => void deletePhoto(id)} onFinalize={() => void finalize()} onPdf={(p, s) => void exportPdf(p, s)} pdfBusy={isBuildingPdf} onVoice={(update) => startDictation(update, setToast)} />}
      {screen === 'productivity' && <ProductivityScreen diaries={diaries} onBack={() => setScreen('home')} />}
      {screen === 'settings' && <SettingsScreen settings={settings} onBack={() => setScreen(current ? 'editor' : 'home')} onSettingsChange={(next) => { setSettings(next); void saveSettings(next) }} onBackup={() => void saveBackup()} backupRef={backupRef} storage={storageInfo} onStorageRefresh={() => void navigator.storage?.estimate().then((r) => setStorageInfo({ usage: r.usage ?? 0, quota: r.quota ?? 0 }))} />}
    </main>
    <nav className="bottom-nav" aria-label="Navegação principal">
      <NavButton active={screen === 'home' || screen === 'editor'} icon={<ClipboardList size={24} strokeWidth={1.75} />} label="Diários" onClick={() => setScreen('home')} />
      <NavButton active={screen === 'productivity'} icon={<TrendingUp size={24} strokeWidth={1.75} />} label="Produtividade" onClick={() => setScreen('productivity')} />
      <NavButton active={screen === 'settings'} icon={<Settings size={24} strokeWidth={1.75} />} label="Configurações" onClick={() => setScreen('settings')} />
    </nav>
    {pdfUrl && <div className="modal-backdrop" role="presentation" onClick={() => setPdfUrl('')}><div className="pdf-modal" role="dialog" aria-modal="true" aria-label="Pré-visualização do PDF" onClick={(e) => e.stopPropagation()}><div className="modal-head"><strong>Pré-visualização do diário</strong><button className="icon-button" onClick={() => setPdfUrl('')} aria-label="Fechar pré-visualização"><X size={20} strokeWidth={1.75} aria-hidden="true" /></button></div><iframe title="Pré-visualização do diário em PDF" src={pdfUrl} /><button className="button button-primary modal-download" onClick={() => void exportPdf(false)}>Baixar PDF</button></div></div>}
    {toast && <div className="toast" role="status">{toast}</div>}
    <input ref={cameraRef} className="visually-hidden" type="file" accept="image/*" capture="environment" onChange={(e) => void importPhotos(e)} />
    <input ref={galleryRef} className="visually-hidden" type="file" accept="image/*" multiple onChange={(e) => void importPhotos(e)} />
    <input ref={backupRef} className="visually-hidden" type="file" accept="application/json,.json" onChange={(e) => void restore(e)} />
  </div>
}

function NavButton({ active, icon, label, onClick }: { active: boolean; icon: React.ReactNode; label: string; onClick: () => void }) { return <button className={cx('nav-button', active && 'active')} onClick={onClick}><span>{icon}</span>{label}</button> }
function PageHeading({ title, detail, back }: { title: string; detail?: string; back?: () => void }) { return <div className="page-heading">{back && <button className="back-button" onClick={back} aria-label="Voltar"><ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" /></button>}<div><h1>{title}</h1>{detail && <p>{detail}</p>}</div></div> }

function HomeScreen({ diaries, settings, onCreate, onDuplicate, onOpen, onProductivity }: { diaries: Diario[]; settings: AppSettings; onCreate: () => void; onDuplicate: () => void; onOpen: (d: Diario) => void; onProductivity: () => void }) {
  const totalCrew = (d: Diario) => d.efetivo.reduce((sum, item) => sum + item.presente, 0)
  const work = settings.obras[0]
  const todayDiary = diaries.find((d) => d.data === today())
  const todayPresent = todayDiary ? totalCrew(todayDiary) : 0
  const todayPrev = todayDiary ? todayDiary.efetivo.reduce((sum, item) => sum + Number(item.previsto || 0), 0) : 0
  const dateStamp = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())
  const monthOf = (value: string) => new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`)).replace('.', '')
  return <>
    <header className="sheet-head">
      <span className="sheet-stamp">{dateStamp}</span>
      <h1 className="sheet-title">{work?.nome ?? 'Cadastre uma obra'}</h1>
      <p className="sheet-sub">{[work?.construtora, work?.descricao].filter(Boolean).join(' · ') || 'Construtora M2D'}</p>
      {todayDiary && <div className="sheet-efetivo"><b>{todayPresent}</b><span>de {todayPrev} previstos hoje</span>{todayPresent < todayPrev && <em className="alert-text">{todayPrev - todayPresent} em falta</em>}</div>}
    </header>
    <div className="actions">
      <button className="action-primary" onClick={onCreate}>{todayDiary ? 'Continuar diário de hoje' : 'Novo diário de hoje'}</button>
      <button className="action-quiet" onClick={onDuplicate}>Duplicar diário anterior</button>
    </div>
    <div className="section-heading"><h2>Diários</h2><span className="count-pill">{diaries.length} {diaries.length === 1 ? 'registro' : 'registros'}</span></div>
    <div className="ledger">{diaries.length ? diaries.map((diary) => <button key={diary.id} className="ledger-row" onClick={() => onOpen(diary)}><span className="ledger-date"><b>{diary.data.slice(-2)}</b><small>{monthOf(diary.data)}</small></span><span className="ledger-main"><strong>{settings.obras.find((w) => w.id === diary.obraId)?.nome ?? 'Diário de obra'}</strong><small>{weekDay(diary.data)} · {[diary.climaManha, diary.climaTarde].filter(Boolean).join(' / ') || 'clima a preencher'}</small><span className={cx('status-stamp', diary.status)}>{diary.status === 'rascunho' ? 'Rascunho' : 'Finalizado'}</span></span><span className="ledger-fig">{totalCrew(diary)}<small>pessoas</small></span></button>) : <div className="empty-state"><strong>Nenhum diário por aqui</strong><p>Comece criando o diário de hoje. Ele fica salvo neste aparelho.</p><button className="button button-primary" onClick={onCreate}>Criar primeiro diário</button></div>}</div>
    <button className="productivity-link" onClick={onProductivity}><span className="productivity-icon"><TrendingUp size={20} strokeWidth={1.75} aria-hidden="true" /></span><span><b>Acompanhe a produtividade</b><small>Estimado versus tempo real por etapa</small></span><span className="card-chevron"><ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" /></span></button>
  </>
}

function EditorScreen(props: {
  diary: Diario; settings: AppSettings; work?: AppSettings['obras'][number]; photos: PhotoRecord[]; historicoEtapas: string[]; readOnly: boolean; cameraRef: React.RefObject<HTMLInputElement | null>; galleryRef: React.RefObject<HTMLInputElement | null>;
  onChange: <K extends keyof Diario>(key: K, value: Diario[K]) => void; onBack: () => void; onOpenSettings: () => void;
  onAdd: <K extends EntryKey>(key: K, entry: EntryByKey[K]) => void;
  onUpdate: <K extends EntryKey>(key: K, id: string, patch: Partial<EntryByKey[K]>) => void;
  onRemove: (key: EntryKey, id: string) => void; onImportPhotos: (e: ChangeEvent<HTMLInputElement>) => void; onEditPhoto: (p: PhotoRecord, patch: Partial<PhotoRecord>) => void; onMovePhoto: (index: number, direction: -1 | 1) => void; onDeletePhoto: (id: string) => void;
  onFinalize: () => void; onPdf: (preview: boolean, share?: boolean) => void; pdfBusy: boolean; onVoice: (update: (text: string) => void) => void;
}) {
  const { diary: d, settings, work, readOnly, onChange, onAdd, onUpdate, onRemove } = props
  const [open, setOpen] = useState<string[]>(['header'])
  const toggle = (id: string) => setOpen((all) => all.includes(id) ? all.filter((x) => x !== id) : [...all, id])
  const setField = <K extends keyof Diario>(key: K, value: Diario[K]) => onChange(key, value)
  const togglePendencia = (p: Diario['pendencias'][number]) => onUpdate('pendencias', p.id, { status: p.status === 'PENDENTE' ? 'RESOLVIDO' : 'PENDENTE' })
  const totalPrev = d.efetivo.reduce((sum, p) => sum + Number(p.previsto || 0), 0)
  const totalPresent = d.efetivo.reduce((sum, p) => sum + Number(p.presente || 0), 0)
  const addService = () => onAdd('servicos', { id: novoId(), etapa: '', casa: '', servico: '', regime: 'Diária', equipe: '', estimado: '', tempoReal: '', concluidoEm: '', status: 'Em andamento' } satisfies ServiceTask)
  const addMaterial = () => onAdd('materiais', { id: novoId(), etapa: '', material: '', quantidade: '', unidade: 'un', observacoes: '' } satisfies MaterialUse)
  const addReceived = () => onAdd('recebimentos', { id: novoId(), fornecedor: '', item: '', quantidade: '', unidade: 'un', notaFiscal: '' } satisfies MaterialReceived)
  const addOrder = () => onAdd('pedidos', { id: novoId(), insumo: '', quantidade: '', unidade: 'un', prazo: '', valor: 0 } satisfies WeeklyOrder)
  return <>
    <PageHeading title={work?.nome ?? 'Diário'} detail={work?.descricao} back={props.onBack} />
    <div className="doc-meta"><span className="doc-date">{brDate(d.data)} · {weekDay(d.data)}</span><span className={cx('status-stamp large', d.status)}>{d.status === 'rascunho' ? 'Rascunho' : 'Finalizado'}</span></div>
    {readOnly && <div className="locked-banner"><Lock size={20} strokeWidth={1.75} aria-hidden="true" /><div><b>Diário finalizado</b><small>O conteúdo está bloqueado para edição.</small></div><button onClick={props.onFinalize}>Reabrir</button></div>}
    <div className="save-indicator"><span className="save-dot" /> Salvamento automático neste aparelho</div>
    <div className="accordion-list">
      <Accordion id="header" number="" title="Cabeçalho" subtitle="Data, clima e responsáveis" value={d.climaManha || undefined} open={open.includes('header')} onToggle={toggle}>
        <div className="form-grid two"><Field label="Obra"><select disabled={readOnly} className="input" value={d.obraId} onChange={(e) => setField('obraId', e.target.value)}>{settings.obras.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></Field><Field label="Data"><input disabled={readOnly} className="input" type="date" value={d.data} onChange={(e) => setField('data', e.target.value)} /></Field></div>
        <div className="weekday-display"><Calendar size={20} strokeWidth={1.75} aria-hidden="true" /><span>{weekDay(d.data) || 'Selecione a data'}</span></div>
        <div className="weather-grid"><WeatherPicker label="Clima pela manhã" value={d.climaManha} disabled={readOnly} onChange={(v) => setField('climaManha', v)} /><WeatherPicker label="Clima à tarde" value={d.climaTarde} disabled={readOnly} onChange={(v) => setField('climaTarde', v)} /></div>
                  <div className="responsible-card"><div className="avatar"><HardHat size={20} strokeWidth={1.75} aria-hidden="true" /></div><div><small>Supervisor de obras</small><strong>{d.supervisor}</strong><span>{d.supervisorCargo}</span></div><button className="mini-edit" onClick={props.onOpenSettings} disabled={readOnly} aria-label="Editar responsáveis"><PenLine size={20} strokeWidth={1.75} aria-hidden="true" /></button></div>
        <div className="responsible-card"><div className="avatar pale"><Users size={20} strokeWidth={1.75} aria-hidden="true" /></div><div><small>Chefia de campo</small><strong className="small-strong">{d.chefia}</strong></div></div>
        <div className="responsible-card"><div className="avatar orange"><Warehouse size={20} strokeWidth={1.75} aria-hidden="true" /></div><div><small>Almoxarifado</small><strong>{d.almoxarife}</strong><span>Ficha de presença</span></div><select aria-label="Status da ficha de presença" disabled={readOnly} className="status-select" value={d.fichaPresenca} onChange={(e) => setField('fichaPresenca', e.target.value as Diario['fichaPresenca'])}><option>Pendente</option><option>Recebida</option></select></div>
      </Accordion>
      <Accordion id="crew" number="1" title="Efetivo presente" subtitle={`${totalPresent} de ${totalPrev} pessoas previstas`} value={`${totalPresent}/${totalPrev}`} open={open.includes('crew')} onToggle={toggle}>
        {d.fichaPresenca === 'Pendente' && <div className="notice notice-orange"><Info size={20} strokeWidth={1.75} aria-hidden="true" /><span>Preencher após recebimento da ficha do almoxarifado</span></div>}
        <div className="mini-head"><span>Função</span><span>Presente</span></div>
        {d.efetivo.map((person, index) => <div key={person.id} className="crew-row"><div className="crew-name"><strong>{person.funcao}</strong><div className="crew-input-pair"><label><small>Prev.</small><input className="input mini-number" type="number" min="0" disabled={readOnly} value={person.previsto} onChange={(e) => { const entries = [...d.efetivo]; entries[index] = { ...person, previsto: Number(e.target.value) }; setField('efetivo', entries) }} /></label><span className={cx('attendance-diff', person.presente < person.previsto && 'shortage')}>{person.presente === person.previsto ? '±0' : person.presente > person.previsto ? `+${person.presente - person.previsto}` : `−${person.previsto - person.presente}`}</span></div></div><div className="crew-stepper"><button disabled={readOnly} onClick={() => { const entries = [...d.efetivo]; entries[index] = { ...person, presente: Math.max(0, person.presente - 1) }; setField('efetivo', entries) }} aria-label={`Diminuir ${person.funcao}`}><Minus size={20} strokeWidth={1.75} aria-hidden="true" /></button><b className={person.presente < person.previsto ? 'text-red' : ''}>{person.presente}</b><button disabled={readOnly} onClick={() => { const entries = [...d.efetivo]; entries[index] = { ...person, presente: person.presente + 1 }; setField('efetivo', entries) }} aria-label={`Aumentar ${person.funcao}`}><Plus size={20} strokeWidth={1.75} aria-hidden="true" /></button></div><TextInput value={person.observacoes} placeholder="Faltas / remanejamentos" disabled={readOnly} onChange={(v) => { const entries = [...d.efetivo]; entries[index] = { ...person, observacoes: v }; setField('efetivo', entries) }} />
        </div>)}
        <div className="crew-total"><b>Total geral</b><strong>{totalPrev}</strong><strong className={totalPresent < totalPrev ? 'text-red' : ''}>{totalPresent}</strong><span>{totalPresent < totalPrev ? `${totalPrev - totalPresent} falta(s)` : 'Completo'}</span></div>
        <button className="text-action" disabled={readOnly} onClick={props.onOpenSettings}><Settings size={20} strokeWidth={1.75} aria-hidden="true" />Editar funções padrão</button>
      </Accordion>
      <Accordion id="services" number="2" title="Serviços executados" subtitle="Planejado e tempo real por etapa" value={`${d.servicos.length}`} open={open.includes('services')} onToggle={toggle}>
        {d.servicos.length === 0 && <EmptyInline text="Nenhum serviço cadastrado neste diário." />}
        {d.servicos.map((task) => <ServiceCard key={task.id} task={task} etapas={props.historicoEtapas} readOnly={readOnly} onChange={(patch) => onUpdate('servicos', task.id, patch)} onRemove={() => onRemove('servicos', task.id)} onVoice={props.onVoice} />)}
        <button disabled={readOnly} className="add-button" onClick={addService}><Plus size={20} strokeWidth={1.75} aria-hidden="true" />Adicionar serviço</button>
      </Accordion>
      <Accordion id="materials" number="3" title="Materiais e compras" subtitle="Consumo, recebimentos e pedidos" value={`${d.materiais.length + d.recebimentos.length + d.pedidos.length}`} open={open.includes('materials')} onToggle={toggle}>
        <Subsection title="Saída / consumo por etapa" description="Materiais utilizados na obra hoje" />
        {d.materiais.map((item) => <MaterialCard key={item.id} item={item} readOnly={readOnly} onChange={(p) => onUpdate('materiais', item.id, p)} onRemove={() => onRemove('materiais', item.id)} />)}
        <button disabled={readOnly} className="add-button compact" onClick={addMaterial}><Plus size={20} strokeWidth={1.75} aria-hidden="true" />Adicionar consumo</button>
        <Subsection title="Materiais recebidos hoje" description="Almoxarifado" />
        {d.recebimentos.map((item) => <ReceivedCard key={item.id} item={item} readOnly={readOnly} onChange={(p) => onUpdate('recebimentos', item.id, p)} onRemove={() => onRemove('recebimentos', item.id)} />)}
        <button disabled={readOnly} className="add-button compact" onClick={addReceived}><Plus size={20} strokeWidth={1.75} aria-hidden="true" />Registrar recebimento</button>
        <Subsection title="Pedidos para a semana" description="Lorane → Joyce" />
        {d.pedidos.map((item) => <OrderCard key={item.id} item={item} readOnly={readOnly} onChange={(p) => onUpdate('pedidos', item.id, p)} onRemove={() => onRemove('pedidos', item.id)} />)}
        <button disabled={readOnly} className="add-button compact" onClick={addOrder}><Plus size={20} strokeWidth={1.75} aria-hidden="true" />Adicionar pedido</button>
        <div className="approval-rule"><b>Regra de alçada de compras</b><span>Até R$ 1.000,00 · Compras – Joyce</span><span>Acima de R$ 1.000,00 · Aprovação da Diretoria (Diego)</span></div>
      </Accordion>
      <Accordion id="occurrences" number="4" title="Ocorrências e pendências" subtitle={`${d.pendencias.filter((p) => p.status === 'PENDENTE').length} pendência(s) em aberto`} value={`${d.pendencias.filter((p) => p.status === 'PENDENTE').length}`} open={open.includes('occurrences')} onToggle={toggle}>
        <Subsection title="Pendências do dia" description="Acompanhe responsáveis e resoluções" />
        {d.pendencias.map((item) => <div className="pending-card" key={item.id}><button disabled={readOnly} className={cx('pending-check', item.status === 'RESOLVIDO' && 'checked')} onClick={() => togglePendencia(item)}>{item.status === 'RESOLVIDO' && <Check size={16} strokeWidth={2.5} aria-hidden="true" />}</button><div className="pending-copy"><strong>{item.descricao}</strong><small>Responsável: {item.responsavel}</small></div><span className={cx('pending-badge', item.status.toLowerCase())}>{item.status === 'PENDENTE' ? 'Pendente' : 'Resolvido'}</span>{!item.automatica && <button disabled={readOnly} className="delete-button" onClick={() => onRemove('pendencias', item.id)}><Trash2 size={20} strokeWidth={1.75} aria-hidden="true" /></button>}</div>)}
        <button disabled={readOnly} className="add-button compact" onClick={() => onAdd('pendencias', { id: novoId(), descricao: '', responsavel: '', status: 'PENDENTE' })}><Plus size={20} strokeWidth={1.75} aria-hidden="true" />Adicionar pendência</button>
        {d.pendencias.filter((p) => !p.automatica).map((p) => <div className="inline-card" key={`edit-${p.id}`}><TextInput value={p.descricao} placeholder="Descrição da pendência" disabled={readOnly} onChange={(v) => onUpdate('pendencias', p.id, { descricao: v })} /><TextInput value={p.responsavel} placeholder="Responsável" disabled={readOnly} onChange={(v) => onUpdate('pendencias', p.id, { responsavel: v })} /></div>)}
        <Subsection title="Ocorrências do dia" description="Registre fatos importantes deste turno" />
        <VoiceTextarea label="Registro de ocorrências" value={d.ocorrencias} placeholder="Descreva ocorrências, impedimentos ou observações do dia..." disabled={readOnly} onChange={(v) => setField('ocorrencias', v)} onVoice={props.onVoice} />
      </Accordion>
      <Accordion id="photos" number="5" title="Registro fotográfico" subtitle={`${props.photos.length} foto(s) anexada(s)`} value={`${props.photos.length}`} open={open.includes('photos')} onToggle={toggle}>
        <div className="photo-actions"><button disabled={readOnly} className="button button-primary" onClick={() => props.cameraRef.current?.click()}><Camera size={20} strokeWidth={1.75} aria-hidden="true" />Tirar foto</button><button disabled={readOnly} className="button button-outline" onClick={() => props.galleryRef.current?.click()}><Images size={20} strokeWidth={1.75} aria-hidden="true" />Galeria</button></div>
        <p className="helper-text">Fotos comprimidas neste aparelho · JPEG otimizado para o PDF</p>
        {props.photos.length === 0 ? <div className="photo-empty"><span><Images size={20} strokeWidth={1.75} aria-hidden="true" /></span><b>Sem fotos neste diário</b><small>Registre o andamento da obra no campo.</small></div> : <div className="photo-list">{[...props.photos].sort((a, b) => a.ordem - b.ordem).map((photo, index) => <PhotoCard key={photo.id} photo={photo} index={index} total={props.photos.length} readOnly={readOnly} onChange={(patch) => props.onEditPhoto(photo, patch)} onMove={props.onMovePhoto} onDelete={() => props.onDeletePhoto(photo.id)} />)}</div>}
      </Accordion>
      <Accordion id="signatures" number="6" title="Assinaturas" subtitle="Assine na tela ou deixe para assinar no papel" value={`${d.assinaturas.filter((a) => a.desenho).length}/${d.assinaturas.length}`} open={open.includes('signatures')} onToggle={toggle}>
        <p className="signature-intro">Toque na área branca para assinar com o dedo. A assinatura é salva neste aparelho.</p>
        <div className="signature-grid">{d.assinaturas.map((person, index) => <SignatureCard key={`${person.nome}-${index}`} signature={person} disabled={readOnly} onChange={(value) => { const all = [...d.assinaturas]; all[index] = value; setField('assinaturas', all) }} />)}</div>
      </Accordion>
    </div>
    <div className="pdf-actions"><div className="pdf-actions-heading"><span className="pdf-icon">PDF</span><div><b>Relatório pronto para emissão</b><small>Formato A4 · Padrão Oficial M2D</small></div></div><button disabled={props.pdfBusy} className="button button-primary" onClick={() => props.onPdf(true)}>{props.pdfBusy ? 'Preparando PDF…' : <><Eye size={20} strokeWidth={1.75} aria-hidden="true" />Pré-visualizar</>}</button><div className="pdf-action-row"><button disabled={props.pdfBusy} className="button button-outline" onClick={() => props.onPdf(false)}><Download size={20} strokeWidth={1.75} aria-hidden="true" />Baixar PDF</button><button disabled={props.pdfBusy} className="button button-outline" onClick={() => props.onPdf(false, true)}><Share2 size={20} strokeWidth={1.75} aria-hidden="true" />Compartilhar</button></div></div>
    <button className={cx('button', readOnly ? 'button-outline' : 'button-dark', 'finish-button')} onClick={props.onFinalize}>{readOnly ? <><LockOpen size={20} strokeWidth={1.75} aria-hidden="true" />Reabrir diário para edição</> : <><Lock size={20} strokeWidth={1.75} aria-hidden="true" />Finalizar diário</>}</button>
    <div className="editor-bottom-space" />
  </>
}

function Accordion({ id, number, title, subtitle, value, open, onToggle, children }: { id: string; number: string; title: string; subtitle: string; value?: string; open: boolean; onToggle: (id: string) => void; children: React.ReactNode }) {
  return <section className={cx('accordion', open && 'is-open')}><button className="accordion-trigger" onClick={() => onToggle(id)} aria-expanded={open}><span className="accordion-number">{number}</span><span className="accordion-heading"><strong>{title}</strong><small>{subtitle}</small></span>{value && <span className="accordion-value">{value}</span>}<span className={cx('accordion-chevron', open && 'rotated')}><ChevronDown size={20} strokeWidth={1.75} aria-hidden="true" /></span></button>{open && <div className="accordion-content">{children}</div>}</section>
}
function Field({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) { return <label className={cx('field', className)}><span className="field-label">{label}</span>{children}</label> }
function TextInput({ value, placeholder, disabled, onChange }: { value: string; placeholder: string; disabled?: boolean; onChange: (value: string) => void }) { return <input className="input" value={value} placeholder={placeholder} disabled={disabled} onChange={(e) => onChange(e.target.value)} /> }
function SelectUnit({ value, disabled, onChange }: { value: Unidade; disabled: boolean; onChange: (v: Unidade) => void }) { return <select className="input" disabled={disabled} value={value} onChange={(e) => onChange(e.target.value as Unidade)}>{UNIDADES.map((u) => <option key={u}>{u}</option>)}</select> }
function WeatherPicker({ label, value, disabled, onChange }: { label: string; value: Weather; disabled: boolean; onChange: (v: Weather) => void }) { const options: Array<{ v: Weather; Icon: LucideIcon }> = [{ v: 'Sol', Icon: Sun }, { v: 'Sol com nuvens', Icon: CloudSun }, { v: 'Nublado', Icon: Cloud }, { v: 'Chuva fraca', Icon: CloudDrizzle }, { v: 'Chuva forte', Icon: CloudRainWind }, { v: 'Impraticável', Icon: CloudOff }]; return <div className="weather-picker"><span className="field-label">{label}</span><div className="weather-options">{options.map(({ v, Icon }) => <button key={v} type="button" disabled={disabled} className={cx('weather-option', value === v && 'selected', v === 'Impraticável' && 'impracticable')} onClick={() => onChange(value === v ? '' : v)}><span><Icon size={24} strokeWidth={1.75} aria-hidden="true" /></span><small>{v}</small></button>)}</div></div> }
function Subsection({ title, description }: { title: string; description: string }) { return <div className="subsection-heading"><div><b>{title}</b><small>{description}</small></div></div> }
function EmptyInline({ text }: { text: string }) { return <div className="empty-inline">{text}</div> }

function ServiceCard({ task, etapas, readOnly, onChange, onRemove, onVoice }: { task: ServiceTask; etapas: string[]; readOnly: boolean; onChange: (p: Partial<ServiceTask>) => void; onRemove: () => void; onVoice: (update: (text: string) => void) => void }) {
  const [expanded, setExpanded] = useState(true)
  return <div className="entry-card"><div className="entry-card-head"><button className="entry-card-title" onClick={() => setExpanded(!expanded)}><span className="entry-symbol"><ClipboardList size={20} strokeWidth={1.75} aria-hidden="true" /></span><span><strong>{task.etapa || 'Novo serviço'}</strong><small>{task.status} · {task.regime}</small></span><span className={cx('accordion-chevron', expanded && 'rotated')}><ChevronDown size={20} strokeWidth={1.75} aria-hidden="true" /></span></button><button disabled={readOnly} className="delete-button" onClick={onRemove}><Trash2 size={20} strokeWidth={1.75} aria-hidden="true" /></button></div>{expanded && <div className="entry-card-body"><div className="form-grid two"><Field label="Etapa / Local"><input list={`etapas-${task.id}`} className="input" disabled={readOnly} value={task.etapa} placeholder="Ex.: Laje treliçada" onChange={(e) => onChange({ etapa: e.target.value })} /><datalist id={`etapas-${task.id}`}>{etapas.map((e) => <option key={e} value={e} />)}</datalist></Field><Field label="Casa (opcional)"><select className="input" disabled={readOnly} value={task.casa} onChange={(e) => onChange({ casa: e.target.value ? Number(e.target.value) : '' })}><option value="">Todas / não se aplica</option>{Array.from({ length: 7 }, (_, i) => <option key={i + 1} value={i + 1}>Casa {i + 1}</option>)}</select></Field></div><VoiceTextarea label="Serviço executado" value={task.servico} placeholder="Descreva o serviço realizado..." disabled={readOnly} onChange={(v) => onChange({ servico: v })} onVoice={onVoice} /><div className="form-grid two"><Field label="Regime"><select className="input" disabled={readOnly} value={task.regime} onChange={(e) => onChange({ regime: e.target.value as ServiceTask['regime'] })}><option>Diária</option><option>Empreita</option></select></Field><Field label="Status"><select className="input" disabled={readOnly} value={task.status} onChange={(e) => onChange({ status: e.target.value as ServiceTask['status'] })}><option>Em andamento</option><option>Concluído</option><option>Paralisado</option></select></Field></div><Field label="Equipe"><TextInput value={task.equipe} placeholder="Função e quantidade / equipe" disabled={readOnly} onChange={(v) => onChange({ equipe: v })} /></Field><div className="form-grid two"><Field label="Tempo estimado"><input className="input" disabled={readOnly} value={task.estimado} placeholder="Ex.: 1 dia ou 6 horas" onChange={(e) => onChange({ estimado: e.target.value })} /></Field><Field label="Tempo real"><input className="input" disabled={readOnly} value={task.tempoReal} placeholder="Ex.: 1,5 dia" onChange={(e) => onChange({ tempoReal: e.target.value })} /></Field><Field label="Concluído em"><input className="input" type="date" disabled={readOnly} value={task.concluidoEm} onChange={(e) => onChange({ concluidoEm: e.target.value })} /></Field></div></div>}</div>
}
function VoiceTextarea({ label, value, placeholder, disabled, onChange, onVoice }: { label: string; value: string; placeholder: string; disabled: boolean; onChange: (v: string) => void; onVoice: (update: (text: string) => void) => void }) { return <Field label={label}><div className="textarea-wrap"><textarea className="input textarea" disabled={disabled} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /><button className="voice-button" disabled={disabled} onClick={() => onVoice((text) => onChange(value ? `${value} ${text}` : text))} aria-label="Ditado por voz"><Mic size={20} strokeWidth={1.75} aria-hidden="true" /></button></div></Field> }

function MaterialCard({ item, readOnly, onChange, onRemove }: { item: MaterialUse; readOnly: boolean; onChange: (p: Partial<MaterialUse>) => void; onRemove: () => void }) { return <div className="inline-card"><button disabled={readOnly} className="delete-button card-delete" onClick={onRemove}><Trash2 size={20} strokeWidth={1.75} aria-hidden="true" /></button><div className="form-grid two"><Field label="Etapa / Local"><TextInput value={item.etapa} placeholder="Ex.: Casa 2 — Laje" disabled={readOnly} onChange={(v) => onChange({ etapa: v })} /></Field><Field label="Material / insumo"><TextInput value={item.material} placeholder="Nome do material" disabled={readOnly} onChange={(v) => onChange({ material: v })} /></Field><Field label="Quantidade"><input className="input" inputMode="decimal" disabled={readOnly} value={item.quantidade} onChange={(e) => onChange({ quantidade: e.target.value })} placeholder="0" /></Field><Field label="Unidade"><SelectUnit value={item.unidade} disabled={readOnly} onChange={(unidade) => onChange({ unidade })} /></Field></div><Field label="Observações"><TextInput value={item.observacoes} placeholder="Observações opcionais" disabled={readOnly} onChange={(v) => onChange({ observacoes: v })} /></Field></div> }
function ReceivedCard({ item, readOnly, onChange, onRemove }: { item: MaterialReceived; readOnly: boolean; onChange: (p: Partial<MaterialReceived>) => void; onRemove: () => void }) { return <div className="inline-card"><button disabled={readOnly} className="delete-button card-delete" onClick={onRemove}><Trash2 size={20} strokeWidth={1.75} aria-hidden="true" /></button><div className="form-grid two"><Field label="Fornecedor"><TextInput value={item.fornecedor} placeholder="Nome do fornecedor" disabled={readOnly} onChange={(v) => onChange({ fornecedor: v })} /></Field><Field label="Item"><TextInput value={item.item} placeholder="Material recebido" disabled={readOnly} onChange={(v) => onChange({ item: v })} /></Field><Field label="Quantidade"><input className="input" disabled={readOnly} inputMode="decimal" value={item.quantidade} placeholder="0" onChange={(e) => onChange({ quantidade: e.target.value })} /></Field><Field label="Unidade"><SelectUnit value={item.unidade} disabled={readOnly} onChange={(unidade) => onChange({ unidade })} /></Field><Field label="Nº da nota fiscal"><TextInput value={item.notaFiscal} placeholder="Número da NF" disabled={readOnly} onChange={(v) => onChange({ notaFiscal: v })} /></Field></div></div> }
function OrderCard({ item, readOnly, onChange, onRemove }: { item: WeeklyOrder; readOnly: boolean; onChange: (p: Partial<WeeklyOrder>) => void; onRemove: () => void }) { return <div className="inline-card"><button disabled={readOnly} className="delete-button card-delete" onClick={onRemove}><Trash2 size={20} strokeWidth={1.75} aria-hidden="true" /></button><div className="form-grid two"><Field label="Insumo"><TextInput value={item.insumo} placeholder="Material a solicitar" disabled={readOnly} onChange={(v) => onChange({ insumo: v })} /></Field><Field label="Quantidade"><input className="input" disabled={readOnly} inputMode="decimal" value={item.quantidade} placeholder="0" onChange={(e) => onChange({ quantidade: e.target.value })} /></Field><Field label="Unidade"><SelectUnit value={item.unidade} disabled={readOnly} onChange={(unidade) => onChange({ unidade })} /></Field><Field label="Prazo"><input className="input" type="date" disabled={readOnly} value={item.prazo} onChange={(e) => onChange({ prazo: e.target.value })} /></Field><Field label="Valor estimado (R$)"><input className="input" type="number" min="0" step="0.01" disabled={readOnly} value={item.valor || ''} placeholder="0,00" onChange={(e) => onChange({ valor: Number(e.target.value) })} /></Field></div><span className={cx('approval-badge', item.valor > 1000 && 'needs-approval')}>{item.valor > 1000 ? <><AlertTriangle size={14} strokeWidth={2} aria-hidden="true" />Aprovação da Diretoria (Diego)</> : <><Check size={14} strokeWidth={2} aria-hidden="true" />Compras – Joyce</>}</span></div> }
function PhotoCard({ photo, index, total, readOnly, onChange, onMove, onDelete }: { photo: PhotoRecord; index: number; total: number; readOnly: boolean; onChange: (p: Partial<PhotoRecord>) => void; onMove: (index: number, direction: -1 | 1) => void; onDelete: () => void }) {
  const [src, setSrc] = useState('')
  useEffect(() => { const url = URL.createObjectURL(photo.blob); setSrc(url); return () => URL.revokeObjectURL(url) }, [photo.blob])
  return <div className="photo-card"><div className="photo-image-wrap">{src && <img src={src} alt={photo.titulo || `Foto ${String(index + 1).padStart(2, '0')}`} />}<span className="photo-number">Foto {String(index + 1).padStart(2, '0')}</span><div className="photo-reorder"><button disabled={readOnly || index === 0} onClick={() => onMove(index, -1)} aria-label="Mover foto para cima"><ArrowUp size={20} strokeWidth={1.75} aria-hidden="true" /></button><button disabled={readOnly || index === total - 1} onClick={() => onMove(index, 1)} aria-label="Mover foto para baixo"><ArrowDown size={20} strokeWidth={1.75} aria-hidden="true" /></button></div><button disabled={readOnly} className="photo-delete" onClick={onDelete} aria-label="Excluir foto"><Trash2 size={20} strokeWidth={1.75} aria-hidden="true" /></button></div><div className="photo-fields"><TextInput value={photo.titulo} placeholder="Título / etapa" disabled={readOnly} onChange={(titulo) => onChange({ titulo })} /><TextInput value={photo.legenda} placeholder="Legenda descritiva" disabled={readOnly} onChange={(legenda) => onChange({ legenda })} /></div></div>
}
function SignatureCard({ signature, disabled, onChange }: { signature: Assinatura; disabled: boolean; onChange: (v: Assinatura) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null); const drawing = useRef(false)
  useEffect(() => { const canvas = canvasRef.current; if (!canvas || !signature.desenho) return; const image = new Image(); image.onload = () => { const ctx = canvas.getContext('2d'); if (ctx) ctx.drawImage(image, 0, 0, canvas.width, canvas.height) }; image.src = signature.desenho }, [signature.desenho])
  const coordinates = (e: PointerEvent<HTMLCanvasElement>) => { const rect = e.currentTarget.getBoundingClientRect(); return { x: (e.clientX - rect.left) * (e.currentTarget.width / rect.width), y: (e.clientY - rect.top) * (e.currentTarget.height / rect.height) } }
  const down = (e: PointerEvent<HTMLCanvasElement>) => { if (disabled) return; drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); const ctx = e.currentTarget.getContext('2d')!; const p = coordinates(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#163a5b' }
  const move = (e: PointerEvent<HTMLCanvasElement>) => { if (!drawing.current) return; const ctx = e.currentTarget.getContext('2d')!; const p = coordinates(e); ctx.lineTo(p.x, p.y); ctx.stroke() }
  const up = (e: PointerEvent<HTMLCanvasElement>) => { if (!drawing.current) return; drawing.current = false; onChange({ ...signature, desenho: e.currentTarget.toDataURL('image/png') }) }
  const clear = () => { const canvas = canvasRef.current; if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height); onChange({ ...signature, desenho: '' }) }
  return <div className="signature-card"><div className="signature-pad"><canvas ref={canvasRef} width={600} height={150} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} /></div><div className="signature-person"><div><b>{signature.nome}</b><span>{signature.cargo}</span></div><button disabled={disabled || !signature.desenho} className="text-action" onClick={clear}>Limpar</button></div><small>Assinar com o dedo ou no papel</small></div>
}
function ProductivityScreen({ diaries, onBack }: { diaries: Diario[]; onBack: () => void }) {
  const rows = useMemo(() => {
    const grouped = new Map<string, { etapa: string; planejado: number; real: number; comReal: number; concluidos: number; total: number }>()
    for (const diary of diaries) for (const task of diary.servicos) {
      const key = task.etapa.trim() || 'Etapa sem nome'; const entry = grouped.get(key) ?? { etapa: key, planejado: 0, real: 0, comReal: 0, concluidos: 0, total: 0 }
      entry.total++
      const est = parseDuration(task.estimado), actual = parseDuration(task.tempoReal)
      if (est !== null) entry.planejado += est
      if (actual !== null) { entry.real += actual; entry.comReal++ }
      if (task.status === 'Concluído') entry.concluidos++
      grouped.set(key, entry)
    }
    return [...grouped.values()]
  }, [diaries])
  return <><PageHeading title="Produtividade" detail="Compare o planejado com o tempo real por etapa." back={onBack} /><div className="productivity-banner"><div className="productivity-banner-icon"><TrendingUp size={20} strokeWidth={1.75} aria-hidden="true" /></div><div><b>Dados dos seus diários</b><span>Comparação baseada nos serviços e tempos registrados localmente.</span></div></div>{rows.length === 0 ? <div className="empty-state"><div className="empty-icon"><Calendar size={20} strokeWidth={1.75} aria-hidden="true" /></div><strong>Ainda sem histórico de serviços</strong><p>Registre serviços e seus tempos estimados e reais para montar a base histórica.</p><button className="button button-outline" onClick={onBack}>Voltar aos diários</button></div> : <><div className="section-heading"><h2>{rows.length} {rows.length === 1 ? 'etapa' : 'etapas'}</h2><span className="count-pill">planejado × real</span></div><div className="productivity-list">{rows.map((row) => <div className="productivity-card" key={row.etapa}><div className="productivity-card-head"><span className="entry-symbol"><TrendingUp size={20} strokeWidth={1.75} aria-hidden="true" /></span><div><b>{row.etapa}</b><small>{row.total} registro(s) · {row.concluidos} concluído(s)</small></div></div><div className="productivity-metrics"><div><small>Planejado</small><Metric value={row.planejado} valid={row.planejado > 0} /></div><div><small>Tempo real</small><Metric value={row.real} valid={row.comReal > 0} /></div></div>{row.comReal > 0 && row.planejado > 0 && <div className={cx('productivity-delta', row.real <= row.planejado ? 'positive' : 'negative')}>{row.real <= row.planejado ? <TrendingDown size={16} strokeWidth={1.75} aria-hidden="true" /> : <TrendingUp size={16} strokeWidth={1.75} aria-hidden="true" />} {Math.round(Math.abs((row.real - row.planejado) / row.planejado) * 100)}% {row.real <= row.planejado ? 'abaixo' : 'acima'} do planejado</div>}</div>)}</div></>}</>
}
function Metric({ value, valid }: { value: number; valid: boolean }) { return valid ? <b className="metric-figure">{Number(value.toFixed(1))} h</b> : <b className="metric-empty">Aguardando apontamento</b> }
function parseDuration(value: string): number | null { const s = value.toLowerCase().trim().replace(',', '.'); const n = Number.parseFloat(s); if (!Number.isFinite(n)) return null; if (s.includes('dia')) return n * 8; if (s.includes('min')) return n / 60; if (s.includes('h')) return n; return n }

function SettingsScreen({ settings, onBack, onSettingsChange, onBackup, backupRef, storage, onStorageRefresh }: { settings: AppSettings; onBack: () => void; onSettingsChange: (s: AppSettings) => void; onBackup: () => void; backupRef: React.RefObject<HTMLInputElement | null>; storage: { usage: number; quota: number } | null; onStorageRefresh: () => void }) {
  const [logoUrl, setLogoUrl] = useState(settings.logo)
  const addWork = () => onSettingsChange({ ...settings, obras: [...settings.obras, { id: novoId(), construtora: 'CONSTRUTORA M2D', nome: '', descricao: '' }] })
  const updateWork = (id: string, patch: Partial<AppSettings['obras'][number]>) => onSettingsChange({ ...settings, obras: settings.obras.map((w) => w.id === id ? { ...w, ...patch } : w) })
  const addRole = () => onSettingsChange({ ...settings, equipePadrao: [...settings.equipePadrao, { id: novoId(), funcao: '', previsto: 0 }] })
  const updateRole = (id: string, patch: Partial<AppSettings['equipePadrao'][number]>) => onSettingsChange({ ...settings, equipePadrao: settings.equipePadrao.map((r) => r.id === id ? { ...r, ...patch } : r) })
  const logoChange = async (e: ChangeEvent<HTMLInputElement>) => { const file = e.target.files?.[0]; if (!file) return; const source = await blobToDataUrl(file); const image = await new Promise<HTMLImageElement>((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = source }); const scale = Math.min(1, 600 / Math.max(image.naturalWidth, image.naturalHeight)); const canvas = document.createElement('canvas'); canvas.width = Math.round(image.naturalWidth * scale); canvas.height = Math.round(image.naturalHeight * scale); canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height); const url = canvas.toDataURL('image/png'); setLogoUrl(url); onSettingsChange({ ...settings, logo: url }); e.target.value = '' }
  const persist = async () => { const result = await navigator.storage?.persist?.(); window.alert(result ? 'Armazenamento persistente ativado neste aparelho.' : 'O navegador não concedeu armazenamento persistente. Faça backups periódicos.'); onStorageRefresh() }
  const usageText = storage?.usage ? `${(storage.usage / 1024 / 1024).toFixed(1)} MB` : 'Calculando…'
  const usagePct = storage?.quota ? Math.min(100, (storage.usage / storage.quota) * 100) : 0
  return <><PageHeading title="Configurações" detail="Obras, equipe e segurança dos dados." back={onBack} />
    <div className="settings-section"><Subsection title="Obras cadastradas" description="Os diários ficam vinculados a uma obra" />{settings.obras.map((work) => <div className="settings-card" key={work.id}><div className="form-grid two"><Field label="Construtora"><TextInput value={work.construtora} placeholder="Construtora" onChange={(v) => updateWork(work.id, { construtora: v })} /></Field><Field label="Nome da obra"><TextInput value={work.nome} placeholder="Nome da obra" onChange={(v) => updateWork(work.id, { nome: v })} /></Field><Field label="Descrição"><TextInput value={work.descricao} placeholder="Ex.: 7 casas duplex" onChange={(v) => updateWork(work.id, { descricao: v })} /></Field></div>{settings.obras.length > 1 && <button className="text-action danger-action" onClick={() => { if (window.confirm(`Remover a obra ${work.nome}? Os diários existentes serão preservados.`)) onSettingsChange({ ...settings, obras: settings.obras.filter((o) => o.id !== work.id) }) }}>Remover obra</button>}</div>)}<button className="add-button" onClick={addWork}><Plus size={20} strokeWidth={1.75} aria-hidden="true" />Adicionar obra</button></div>
    <div className="settings-section"><Subsection title="Responsáveis padrão" description="Preenchidos automaticamente nos novos diários" /><div className="settings-card"><Field label="Supervisor de obras"><TextInput value={settings.supervisor} placeholder="Nome do supervisor" onChange={(supervisor) => onSettingsChange({ ...settings, supervisor })} /></Field><Field label="Função / identificação"><TextInput value={settings.supervisorCargo} placeholder="Cargo ou vínculo" onChange={(supervisorCargo) => onSettingsChange({ ...settings, supervisorCargo })} /></Field><Field label="Chefia de campo"><TextInput value={settings.chefia} placeholder="Chefia de campo" onChange={(chefia) => onSettingsChange({ ...settings, chefia })} /></Field><Field label="Almoxarifado"><TextInput value={settings.almoxarife} placeholder="Nome do responsável" onChange={(almoxarife) => onSettingsChange({ ...settings, almoxarife })} /></Field></div></div>
    <div className="settings-section"><Subsection title="Equipe padrão" description="Funções e efetivo previsto por dia" />{settings.equipePadrao.map((role) => <div className="role-setting" key={role.id}><input className="input" value={role.funcao} placeholder="Nome da função" onChange={(e) => updateRole(role.id, { funcao: e.target.value })} /><input className="input role-number" type="number" min="0" value={role.previsto} aria-label={`Previsto de ${role.funcao}`} onChange={(e) => updateRole(role.id, { previsto: Number(e.target.value) })} /><button className="delete-button" aria-label={`Remover ${role.funcao}`} onClick={() => onSettingsChange({ ...settings, equipePadrao: settings.equipePadrao.filter((r) => r.id !== role.id) })}><Trash2 size={20} strokeWidth={1.75} aria-hidden="true" /></button></div>)}<button className="add-button" onClick={addRole}><Plus size={20} strokeWidth={1.75} aria-hidden="true" />Adicionar função</button></div>
    <div className="settings-section"><Subsection title="Logo da construtora" description="Opcional · inserida no cabeçalho do PDF" /><div className="logo-setting">{logoUrl ? <img src={logoUrl} alt="Logo da construtora" /> : <span className="logo-placeholder">M2D</span>}<div><b>{logoUrl ? 'Logo cadastrada' : 'Nenhuma logo cadastrada'}</b><small>Imagem selecionada neste aparelho</small><label className="button button-outline logo-upload">{logoUrl ? 'Trocar imagem' : 'Adicionar logo'}<input type="file" accept="image/*" onChange={(e) => void logoChange(e)} /></label>{logoUrl && <button className="text-action danger-action" onClick={() => { setLogoUrl(''); onSettingsChange({ ...settings, logo: '' }) }}>Remover logo</button>}</div></div></div>
    <div className="settings-section"><Subsection title="Backup e restauração" description="Transfira os dados para outro aparelho" /><div className="backup-card"><div className="backup-icon"><Upload size={20} strokeWidth={1.75} aria-hidden="true" /></div><div><b>Backup completo</b><small>Inclui diários, configurações e fotos em um arquivo JSON.</small></div><button className="button button-primary" onClick={onBackup}>Exportar backup</button></div><button className="button button-outline restore-button" onClick={() => backupRef.current?.click()}><Upload size={20} strokeWidth={1.75} aria-hidden="true" />Restaurar backup de arquivo</button><div className="warning-note">A restauração substitui os diários e fotos atuais deste aparelho.</div></div>
    <div className="settings-section"><Subsection title="Armazenamento deste aparelho" description="Todos os dados permanecem no dispositivo" /><div className="storage-card"><div className="storage-heading"><div><b>Uso local</b><small>{usageText}{storage?.quota ? ` de ${(storage.quota / 1024 / 1024 / 1024).toFixed(1)} GB disponíveis` : ''}</small></div><button className="text-action" onClick={onStorageRefresh}>Atualizar</button></div><div className="storage-bar"><span style={{ width: `${usagePct}%` }} /></div><button className="button button-outline persist-button" onClick={() => void persist()}><HardDrive size={20} strokeWidth={1.75} aria-hidden="true" />Solicitar armazenamento persistente</button><small className="helper-text">O navegador pode remover dados locais se o armazenamento não for persistente. Faça backups regularmente.</small></div></div>
    <p className="settings-version">Diário de Obra M2D · Funciona offline · Seus dados ficam neste aparelho</p>
  </>
}

export default App

function downloadBlob(blob: Blob, fileName: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 2000)
}

function startDictation(update: (text: string) => void, setToast: (msg: string) => void) {
  const speechWindow = window as unknown as { SpeechRecognition?: new () => { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; start: () => void }; webkitSpeechRecognition?: new () => { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: () => void; start: () => void } }
  const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
  if (!Recognition) { setToast('Ditado por voz indisponível neste navegador. Use o microfone do teclado.'); return }
  const recognition = new Recognition(); recognition.lang = 'pt-BR'; recognition.interimResults = false
  recognition.onresult = (event) => update(event.results[0][0].transcript); recognition.onerror = () => setToast('Não foi possível reconhecer a fala.'); recognition.start()
}
