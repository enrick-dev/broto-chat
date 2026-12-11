import { accessSync, constants, existsSync, statSync } from 'node:fs'

export type Checagem = { ok: boolean; texto: string }

type Opcoes = {
  versao: string
  dados: string
  servidor: string
  busca?: typeof fetch
}

/** Confere a instalação: versão, pasta de dados, servidor no ar, /api/health e a ponte MCP. */
export async function diagnostico({ versao, dados, servidor, busca = fetch }: Opcoes): Promise<Checagem[]> {
  const r: Checagem[] = [{ ok: true, texto: `broto ${versao}` }]

  if (!existsSync(dados)) {
    r.push({ ok: false, texto: `pasta de dados ${dados} não existe (ela nasce no primeiro "broto iniciar")` })
  } else if (!statSync(dados).isDirectory()) {
    r.push({ ok: false, texto: `${dados} não é uma pasta` })
  } else {
    try {
      accessSync(dados, constants.R_OK | constants.W_OK)
      r.push({ ok: true, texto: `pasta de dados ${dados} (leitura e escrita)` })
    } catch {
      r.push({ ok: false, texto: `pasta de dados ${dados} sem permissão de leitura e escrita` })
    }
  }

  const base = servidor.replace(/\/+$/, '')
  const pede = (caminho: string) => busca(`${base}${caminho}`, { signal: AbortSignal.timeout(5000) })

  let saude: { ok?: boolean; app?: string; versao?: string; publico?: string } | undefined
  try {
    const res = await pede('/api/health')
    if (!res.ok) r.push({ ok: false, texto: `/api/health respondeu ${res.status}` })
    else {
      saude = (await res.json()) as typeof saude
      if (saude?.ok && saude.app === 'broto.chat') {
        r.push({ ok: true, texto: `servidor no ar em ${base} (versão ${saude.versao ?? '?'})` })
        if (saude.publico) r.push({ ok: true, texto: `endereço público: ${saude.publico}` })
        else r.push({ ok: false, texto: '/api/health sem o campo publico' })
        if (saude.versao && saude.versao !== versao) {
          r.push({
            ok: false,
            texto: `versão do servidor (${saude.versao}) difere da do comando (${versao})`,
          })
        }
      } else r.push({ ok: false, texto: `${base} respondeu, mas não parece um broto.chat` })
    }
  } catch {
    r.push({ ok: false, texto: `servidor fora do ar em ${base}: rode "broto iniciar"` })
  }

  if (saude) {
    try {
      const res = await pede('/api/mcp/ponte')
      if (res.status === 404)
        r.push({ ok: false, texto: 'ponte MCP não encontrada (/api/mcp/ponte deu 404)' })
      else r.push({ ok: true, texto: `ponte MCP presente (respondeu ${res.status})` })
    } catch {
      r.push({ ok: false, texto: 'ponte MCP não respondeu' })
    }
  }
  return r
}
