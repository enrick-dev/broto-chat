/**
 * Contas de versão do atualizador, sem Electron, para dar para testar. Uma versão que precisou
 * ser desfeita (não abriu direito duas vezes) fica recusada: a madrugada seguinte não a baixa de
 * novo. Uma versão mais nova que ela segue normal (#686).
 */

const numeros = (v: string) =>
  v
    .replace(/^v/, '')
    .split('-')[0]
    ?.split('.')
    .map((n) => Number(n) || 0) ?? []

/** a é mais nova que b (só major.minor.patch; o sufixo depois do hífen não conta). */
export function maisNova(a: string, b: string) {
  const x = numeros(a)
  const y = numeros(b)
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}

const limpa = (v: string) => v.replace(/^v/, '')
const MAXIMO = 10

/** Vale baixar `versao` estando na `atual`? Só se for mais nova e não estiver recusada. */
export function valeInstalar(versao: string, atual: string, recusadas: readonly string[]) {
  return maisNova(versao, atual) && !recusadas.map(limpa).includes(limpa(versao))
}

/** A lista com `versao` recusada (sem repetir, guarda as últimas). */
export function recusa(recusadas: readonly string[], versao: string) {
  const v = limpa(versao)
  return [...recusadas.map(limpa).filter((x) => x !== v), v].slice(-MAXIMO)
}

/** A lista sem `versao`: a pessoa pediu para tentar de novo. */
export function aceitaDeNovo(recusadas: readonly string[], versao: string) {
  const v = limpa(versao)
  return recusadas.map(limpa).filter((x) => x !== v)
}

/** Recusas que ainda importam: as mais novas que a versão aberta (as outras nunca seriam baixadas). */
export function recusasValendo(recusadas: readonly string[], atual: string) {
  return recusadas.map(limpa).filter((x) => maisNova(x, atual))
}

/** O aviso de volta depois de tentar `versao` de novo: some se ela era a versão que falhou (`de`). */
export function desfeitaDepoisDeTentar<T extends { de: string }>(desfeita: T | null, versao: string) {
  return desfeita && limpa(desfeita.de) === limpa(versao) ? null : desfeita
}
