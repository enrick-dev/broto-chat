import { Fragment, type ReactNode } from 'react'

/**
 * Markdown curto das mensagens: parágrafos, listas, **negrito**, `código`, blocos de código,
 * links e @menções. Sem HTML cru: tudo vira elemento React.
 */
export function Texto({ texto, nomes = [] }: { texto: string; nomes?: string[] }) {
  const blocos: ReactNode[] = []
  const linhas = texto.replace(/\r/g, '').split('\n')
  let i = 0
  let k = 0
  while (i < linhas.length) {
    const l = linhas[i] as string
    if (l.startsWith('```')) {
      const corpo: string[] = []
      i++
      while (i < linhas.length && !(linhas[i] as string).startsWith('```')) corpo.push(linhas[i++] as string)
      i++
      blocos.push(
        <pre key={k++} className="codigo">
          <code>{corpo.join('\n')}</code>
        </pre>,
      )
      continue
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const ordenada = /^\s*\d+\./.test(l)
      const itens: string[] = []
      while (i < linhas.length && /^\s*([-*]|\d+\.)\s+/.test(linhas[i] as string)) {
        itens.push((linhas[i++] as string).replace(/^\s*([-*]|\d+\.)\s+/, ''))
      }
      const Tag = ordenada ? 'ol' : 'ul'
      blocos.push(
        <Tag key={k++}>
          {itens.map((t, j) => (
            <li key={j}>{inline(t, nomes)}</li>
          ))}
        </Tag>,
      )
      continue
    }
    if (/^#{1,3}\s/.test(l)) {
      const nivel = (l.match(/^#+/)?.[0].length ?? 1) as 1 | 2 | 3
      blocos.push(
        <p key={k++} className={`titulo-md titulo-md-${nivel}`}>
          {inline(l.replace(/^#+\s/, ''), nomes)}
        </p>,
      )
      i++
      continue
    }
    if (/^>\s?/.test(l)) {
      const cit: string[] = []
      while (i < linhas.length && /^>\s?/.test(linhas[i] as string))
        cit.push((linhas[i++] as string).replace(/^>\s?/, ''))
      blocos.push(
        <blockquote key={k++}>
          {cit.map((t, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {inline(t, nomes)}
            </Fragment>
          ))}
        </blockquote>,
      )
      continue
    }
    if (!l.trim()) {
      i++
      continue
    }
    const par: string[] = []
    while (
      i < linhas.length &&
      (linhas[i] as string).trim() &&
      !/^(```|\s*([-*]|\d+\.)\s|#{1,3}\s|>)/.test(linhas[i] as string)
    ) {
      par.push(linhas[i++] as string)
    }
    blocos.push(
      <p key={k++}>
        {par.map((t, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {inline(t, nomes)}
          </Fragment>
        ))}
      </p>,
    )
  }
  return <div className="texto">{blocos}</div>
}

function inline(t: string, nomes: string[]): ReactNode[] {
  const partes: ReactNode[] = []
  const re =
    /(\[\[[^\]]+\]\]|\*\*[^*]+\*\*|(?<![\p{L}\d])_[^_\s][^_]*_(?![\p{L}\d])|`[^`]+`|https?:\/\/[^\s)]+|@[\p{L}\d_-]+)/gu
  let ultimo = 0
  let k = 0
  for (const m of t.matchAll(re)) {
    const s = m[0]
    if ((m.index ?? 0) > ultimo) partes.push(t.slice(ultimo, m.index))
    if (s.startsWith('[[')) {
      // [[endereco]] ou [[endereco|texto]]: link para outra página da wiki
      const [alvo = '', rotulo] = s.slice(2, -2).split('|')
      partes.push(
        <a key={k++} href={`#wiki-${alvo.trim()}`} data-wiki={alvo.trim()} className="link-wiki">
          {(rotulo ?? alvo).trim()}
        </a>,
      )
    } else if (s.startsWith('**')) partes.push(<strong key={k++}>{s.slice(2, -2)}</strong>)
    else if (s.startsWith('_')) partes.push(<em key={k++}>{s.slice(1, -1)}</em>)
    else if (s.startsWith('`')) partes.push(<code key={k++}>{s.slice(1, -1)}</code>)
    else if (s.startsWith('http'))
      partes.push(
        <a key={k++} href={s} target="_blank" rel="noreferrer">
          {s.replace(/^https?:\/\//, '').slice(0, 60)}
        </a>,
      )
    else
      partes.push(
        <span
          key={k++}
          className={nomes.includes(s.slice(1).toLowerCase()) ? 'mencao mencao-voce' : 'mencao'}
        >
          {s}
        </span>,
      )
    ultimo = (m.index ?? 0) + s.length
  }
  if (ultimo < t.length) partes.push(t.slice(ultimo))
  return partes
}
