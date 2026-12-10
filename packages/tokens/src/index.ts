/**
 * Tokens do broto.chat (system design, seção Cores). Papel quente (marrom escuro e creme) faz quase tudo: a moldura
 * mais escura em volta, o cartão do conteúdo e as bolhas por cima. O azul (acento) é só foco, seleção e link; a mensagem da pessoa usa principal; o ouro é do Broto e do que precisa de você.
 */
export const escuro = {
  moldura: '#12100d',
  fundo: '#1b1915',
  superficie: '#23201b',
  elevada: '#2c2823',
  bolha: '#28251f',
  linha: '#35312a',
  texto: '#f4efe6',
  textoSuave: '#a39b8c',
  textoFraco: '#9a9285',
  principal: '#f4efe6',
  sobrePrincipal: '#12100d',
  acento: '#5b9bff',
  sobreAcento: '#0f1115',
  atencao: '#f2c94c',
  aoVivo: '#4a95ff',
  pronto: '#34c77b',
  risco: '#ff9f43',
  erro: '#ff5f5f',
  ia: '#a78bfa',
  agendado: '#4cc3d9',
} as const

export const claro = {
  moldura: '#ece6d9',
  fundo: '#faf6ee',
  superficie: '#f3eee3',
  elevada: '#ebe5d7',
  bolha: '#efe9dc',
  linha: '#ddd5c4',
  texto: '#1d1a15',
  textoSuave: '#675f50',
  textoFraco: '#6b6357',
  principal: '#1d1a15',
  sobrePrincipal: '#faf6ee',
  acento: '#1a5fcf',
  sobreAcento: '#ffffff',
  atencao: '#9a6700',
  aoVivo: '#1f6fe5',
  pronto: '#1d7a50',
  risco: '#b5560f',
  erro: '#c93b37',
  ia: '#6d4fd6',
  agendado: '#0e7490',
} as const

/** cor do mascote e do logo, igual nos dois temas */
export const broto = '#f2c94c'

/** cores do Broto que um agente pode ter (nomes do motor do mascote) */
export const coresDoBroto = [
  'ouro',
  'orange',
  'rose',
  'violet',
  'bleu',
  'turquoise',
  'vert',
  'ambre',
] as const

export const fontes = {
  texto: "'Inter', system-ui, sans-serif",
  codigo: "'JetBrains Mono', ui-monospace, monospace",
} as const

export const raios = {
  chip: '6px',
  controle: '8px',
  cartao: '12px',
  painel: '16px',
  pilula: '999px',
} as const

export const espacos = [0, 4, 8, 12, 16, 24, 32, 48] as const

export type Papel = keyof typeof escuro
export type CorDoBroto = (typeof coresDoBroto)[number]

/** nome da variável CSS de um token: textoSuave → --texto-suave */
export const variavel = (nome: string) => `--${nome.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`
