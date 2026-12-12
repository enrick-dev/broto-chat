/**
 * Tokens do broto.chat (system design, seção Cores). Grafite neutro faz quase tudo: a moldura
 * mais escura em volta, o cartão do conteúdo e as bolhas por cima. O azul (acento) é o que você
 * escreve e escolhe; o ouro é do Broto e do que precisa de você. A linha é dos divisores; a
 * linhaCampo é a borda de campo, seleção e caixa de marcar, e passa 3:1 em todos os fundos.
 */
export const escuro = {
  moldura: '#0e0e0e',
  fundo: '#1a1a1a',
  superficie: '#222222',
  elevada: '#2a2a2a',
  bolha: '#262626',
  linha: '#2d2d2d',
  linhaCampo: '#737373',
  texto: '#f5f5f5',
  textoSuave: '#a8a8a8',
  textoFraco: '#919191',
  principal: '#f2f2f2',
  sobrePrincipal: '#141414',
  acento: '#2b6de7',
  sobreAcento: '#ffffff',
  atencao: '#f2c94c',
  aoVivo: '#4a95ff',
  pronto: '#34c77b',
  risco: '#ff9f43',
  erro: '#ff5f5f',
  ia: '#a78bfa',
  agendado: '#4cc3d9',
} as const

export const claro = {
  moldura: '#ececec',
  fundo: '#ffffff',
  superficie: '#f5f5f5',
  elevada: '#ececec',
  bolha: '#f1f1f1',
  linha: '#e3e3e3',
  linhaCampo: '#858585',
  texto: '#141414',
  textoSuave: '#575757',
  textoFraco: '#6b6b6b',
  principal: '#141414',
  sobrePrincipal: '#ffffff',
  acento: '#1f6fe5',
  sobreAcento: '#ffffff',
  atencao: '#906000',
  aoVivo: '#1f6fe5',
  pronto: '#1d7a50',
  risco: '#b5560f',
  erro: '#c93b37',
  ia: '#6d4fd6',
  agendado: '#0e7490',
} as const

/** cor do mascote e do logo, igual nos dois temas */
export const broto = '#f2c94c'

/**
 * Cor do nome de cada agente na conversa, por cor do Broto. No escuro é a própria cor do Broto;
 * no claro é um tom mais escuro da mesma cor, que passa 4,5:1 em todos os fundos.
 */
export const coresDeNome = {
  escuro: {
    ouro: '#f2c94c',
    orange: '#ff8a3d',
    rose: '#ff6fa8',
    violet: '#9b7bff',
    bleu: '#4a95ff',
    turquoise: '#2ec4b6',
    vert: '#34c77b',
    ambre: '#ffb547',
  },
  claro: {
    ouro: '#826409',
    orange: '#b24700',
    rose: '#d00052',
    violet: '#6f40ff',
    bleu: '#0060e8',
    turquoise: '#1c766d',
    vert: '#1f784a',
    ambre: '#995b00',
  },
} as const

/** Cor saturada do Broto: só o pet (mascote). Mesmas chaves de `coresDoBroto`. */
export const corBroto = {
  ouro: '#f2c94c',
  orange: '#ff8a3d',
  rose: '#ff6fa8',
  violet: '#9b7bff',
  bleu: '#4a95ff',
  turquoise: '#2ec4b6',
  vert: '#34c77b',
  ambre: '#ffb547',
} as const

/** Cor suave do agente: avatar, cartão, ponto e chip de setor/cargo. Mesmas chaves de `coresDoBroto`. */
export const corAgente: Readonly<Record<string, string>> = {
  ouro: '#f2c94c',
  orange: '#f0894b',
  rose: '#ee7fa6',
  violet: '#9d80f0',
  bleu: '#68a6ef',
  turquoise: '#4cc9bd',
  vert: '#68c48b',
  ambre: '#e2a64a',
}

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
