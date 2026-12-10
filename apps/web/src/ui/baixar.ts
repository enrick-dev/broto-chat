/**
 * Baixa um arquivo gerado na página. Dentro do visualizador de artifacts do Claude, um link de
 * download não funciona (a página roda isolada): lá o arquivo sai pela capacidade `downloads`,
 * que mostra uma confirmação à pessoa. Fora dele, o link de sempre.
 */
interface Downloads {
  save(r: { filename: string; data: Blob | string }): Promise<unknown>
}
interface ClaudeNaPagina {
  use?: (nome: string) => Promise<unknown>
}

let downloads: Promise<Downloads | null> | null = null

function doVisualizador(): Promise<Downloads | null> {
  const claude = (window as unknown as { claude?: ClaudeNaPagina }).claude
  if (!claude?.use) return Promise.resolve(null)
  downloads ??= claude
    .use('downloads')
    .then((d) => (d && typeof (d as Downloads).save === 'function' ? (d as Downloads) : null))
    .catch(() => null)
  return downloads
}

export async function baixa(nome: string, dados: Blob | string) {
  const d = await doVisualizador()
  if (d) {
    try {
      await d.save({ filename: nome, data: dados })
      return
    } catch (x) {
      // a pessoa recusou: não insiste nem tenta outro caminho
      if ((x as { code?: string }).code === 'declined') return
    }
  }
  const blob = typeof dados === 'string' ? new Blob([dados], { type: 'text/plain;charset=utf-8' }) : dados
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
