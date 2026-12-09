/**
 * Tokens do broto.chat (system design, seção Cores). Neutros quentes fazem quase tudo; cada
 * cor de papel só aparece no seu papel. O ouro é do Broto e do que precisa de você.
 */
export const escuro = {
  fundo: '#131110',
  superficie: '#1b1916',
  elevada: '#24211d',
  linha: '#2f2b26',
  texto: '#f4f0e8',
  textoSuave: '#a69d90',
  textoFraco: '#7a7266',
  principal: '#f4f0e8',
  sobrePrincipal: '#131110',
  atencao: '#f2c94c',
  aoVivo: '#5b9cf6',
  pronto: '#3fb47a',
  risco: '#f29a4a',
  erro: '#f0605d',
  ia: '#a78bfa',
  agendado: '#4cc3d9',
} as const

export const claro = {
  fundo: '#faf8f4',
  superficie: '#ffffff',
  elevada: '#f3efe7',
  linha: '#e8e2d6',
  texto: '#1d1a16',
  textoSuave: '#675f54',
  textoFraco: '#8b8276',
  principal: '#1d1a16',
  sobrePrincipal: '#faf8f4',
  atencao: '#8a5a00',
  aoVivo: '#2563d9',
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
