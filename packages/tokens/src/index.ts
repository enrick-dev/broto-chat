/**
 * Tokens da marca broto.chat. A cor do Broto é o ouro; o texto é sempre a tinta escura.
 * Regra: ouro nunca é cor de texto sobre fundo claro (contraste baixo demais).
 */
export const cores = {
  ouro: '#f2c94c',
  ambar: '#d99a1e',
  tinta: '#2b2116',
  tintaSuave: '#6b5a42',
  papel: '#fffaf0',
  areia: '#f5ead0',
  linha: '#eadcb8',
  aviso: '#2f8fe8',
  sucesso: '#3f9a6b',
  erro: '#d9573b',
} as const

/** Tema escuro: o ouro continua, o fundo vira tinta. */
export const coresEscuras = {
  ...cores,
  tinta: '#fbf3df',
  tintaSuave: '#c9b896',
  papel: '#17120b',
  areia: '#221b11',
  linha: '#3a2f1f',
} as const

export const fontes = {
  marca: "'Bricolage Grotesque', 'Inter', system-ui, sans-serif",
  texto: "'Inter', system-ui, sans-serif",
  codigo: "'JetBrains Mono', ui-monospace, monospace",
} as const

export const raios = { pequeno: '8px', medio: '12px', grande: '20px', pilula: '999px' } as const

export const espacos = [0, 4, 8, 12, 16, 24, 32, 48, 64] as const

export type Cor = keyof typeof cores
