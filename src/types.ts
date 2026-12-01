export type StatusDiario = 'rascunho' | 'finalizado'
export type Weather = 'Sol' | 'Sol com nuvens' | 'Nublado' | 'Chuva fraca' | 'Chuva forte' | 'Impraticável' | ''
export type Unidade = 'un' | 'm²' | 'm³' | 'kg' | 'sc' | 'm' | 'L' | 'peça'

export interface Obra { id: string; construtora: string; nome: string; descricao: string }
export interface CrewRole { id: string; funcao: string; previsto: number }
export interface CrewEntry extends CrewRole { presente: number; observacoes: string }
export interface ServiceTask { id: string; etapa: string; casa: number | ''; servico: string; regime: 'Diária' | 'Empreita'; equipe: string; estimado: string; tempoReal: string; concluidoEm: string; status: 'Em andamento' | 'Concluído' | 'Paralisado' }
export interface MaterialUse { id: string; etapa: string; material: string; quantidade: string; unidade: Unidade; observacoes: string }
export interface MaterialReceived { id: string; fornecedor: string; item: string; quantidade: string; unidade: Unidade; notaFiscal: string }
export interface WeeklyOrder { id: string; insumo: string; quantidade: string; unidade: Unidade; prazo: string; valor: number }
export interface Pendencia { id: string; descricao: string; responsavel: string; status: 'PENDENTE' | 'RESOLVIDO'; automatica?: boolean }
export interface PhotoRecord { id: string; diarioId: string; blob: Blob; titulo: string; legenda: string; ordem: number; criadaEm: string }
export interface Assinatura { nome: string; cargo: string; desenho: string }
export interface Diario {
  id: string; obraId: string; data: string; status: StatusDiario; climaManha: Weather; climaTarde: Weather;
  supervisor: string; supervisorCargo: string; chefia: string; almoxarife: string; fichaPresenca: 'Pendente' | 'Recebida';
  efetivo: CrewEntry[]; servicos: ServiceTask[]; materiais: MaterialUse[]; recebimentos: MaterialReceived[]; pedidos: WeeklyOrder[];
  pendencias: Pendencia[]; ocorrencias: string; assinaturas: Assinatura[]; criadoEm: string; atualizadoEm: string;
}
export interface AppSettings { obras: Obra[]; equipePadrao: CrewRole[]; supervisor: string; supervisorCargo: string; chefia: string; almoxarife: string; logo: string }
export const UNIDADES: Unidade[] = ['un', 'm²', 'm³', 'kg', 'sc', 'm', 'L', 'peça']
export const ETAPAS_SUGERIDAS = ['Laje treliçada', 'Reboco', 'Alvenaria', 'Elétrica', 'Hidráulica', 'Pintura', 'Fundação', 'Contrapiso']
export const DEFAULT_CREW: CrewRole[] = [
  { id: 'pedreiro', funcao: 'Pedreiros', previsto: 9 }, { id: 'servente', funcao: 'Serventes', previsto: 5 },
  { id: 'betoneiro', funcao: 'Betoneiro', previsto: 1 }, { id: 'eletrica', funcao: 'Elétrica', previsto: 2 },
  { id: 'pintura', funcao: 'Pintura', previsto: 1 }, { id: 'apoio', funcao: 'Apoio / Meio Profissional', previsto: 1 },
  { id: 'almoxarifado', funcao: 'Almoxarifado / Auxiliar', previsto: 1 },
]
export const DEFAULT_SETTINGS: AppSettings = {
  obras: [{ id: 'quandu-03', construtora: 'CONSTRUTORA M2D', nome: 'Casas Quandu 03', descricao: '7 casas duplex' }],
  equipePadrao: DEFAULT_CREW, supervisor: 'Matheus', supervisorCargo: 'Coordenação geral de campo',
  chefia: 'Vínculo direto — Supervisão / Acompanhamento direto (Matheus)', almoxarife: 'Manuel Peixoto Diogenes Neto', logo: '',
}
