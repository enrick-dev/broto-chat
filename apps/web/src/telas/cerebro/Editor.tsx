import {
  completaSecoes,
  confereSensivel,
  corpoModelo,
  MODELOS_CEREBRO,
  type PaginaWiki,
  type RegrasCerebro,
  secoesDe,
  tipoDe,
  tokensDe,
} from '@broto/tipos'
import { useRef, useState } from 'react'
import { api } from '../../api'
import { useEstado } from '../../store'
import { Botao, Campo, quando } from '../../ui/base'
import { Escolha } from '../../ui/Escolha'
import { Icone } from '../../ui/Icone'
import { Texto } from '../../ui/Texto'
import { type Autor, Aviso, ESCRITA, Ponto, tokens } from './comum'

export function Proposta({
  nota,
  autor,
  age,
}: {
  nota: PaginaWiki
  autor: Autor
  age: (f: () => Promise<unknown>) => Promise<void>
}) {
  const ws = useEstado((e) => e.ws) as string
  const [ver, setVer] = useState(false)
  const p = nota.proposta
  if (!p) return null
  return (
    <div className="cerebro-proposta">
      <Aviso icone="lapis" papel="atencao">
        <span>
          <b>{autor('agente', p.agenteId)?.nome ?? 'Um agente'}</b> propôs mudar esta nota {quando(p.em)}.
          {p.motivo && <span className="discreto"> “{p.motivo}”</span>}
        </span>
        <Botao pequeno tipo="fantasma" onClick={() => setVer((v) => !v)}>
          {ver ? 'Esconder' : 'Ver mudança'}
        </Botao>
        <Botao pequeno tipo="principal" onClick={() => age(() => api.revisaNota(ws, nota.id, 'aceitar'))}>
          Aceitar
        </Botao>
        <Botao pequeno tipo="fantasma" onClick={() => age(() => api.revisaNota(ws, nota.id, 'descartar'))}>
          Descartar
        </Botao>
      </Aviso>
      {ver && <Diferenca antes={`${nota.resumo}\n\n${nota.corpo}`} depois={`${p.resumo}\n\n${p.corpo}`} />}
    </div>
  )
}

/** Diferença por linha (maior subsequência comum): notas são curtas, o custo é pequeno. */
export function Diferenca({ antes, depois }: { antes: string; depois: string }) {
  const a = antes.split('\n')
  const b = depois.split('\n')
  const m = a.length
  const n = b.length
  const t: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      (t[i] as number[])[j] =
        a[i] === b[j]
          ? ((t[i + 1] as number[])[j + 1] as number) + 1
          : Math.max((t[i + 1] as number[])[j] as number, (t[i] as number[])[j + 1] as number)
  const linhas: { tipo: ' ' | '-' | '+'; texto: string }[] = []
  let i = 0
  let j = 0
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      linhas.push({ tipo: ' ', texto: a[i] as string })
      i++
      j++
    } else if (
      j < n &&
      (i >= m || ((t[i] as number[])[j + 1] as number) >= ((t[i + 1] as number[])[j] as number))
    ) {
      linhas.push({ tipo: '+', texto: b[j] as string })
      j++
    } else {
      linhas.push({ tipo: '-', texto: a[i] as string })
      i++
    }
  }
  return (
    <pre className="cerebro-diff">
      {linhas.map((l, k) => (
        <span key={k} className={l.tipo === '+' ? 'mais' : l.tipo === '-' ? 'menos' : ''}>
          {l.tipo} {l.texto || ' '}
          {'\n'}
        </span>
      ))}
    </pre>
  )
}

// ---- editor

export function Editor({
  nota,
  regras,
  fecha,
}: {
  nota: PaginaWiki | null
  regras: RegrasCerebro
  fecha: (p?: PaginaWiki) => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const inicial = nota ? nota.tipo : (regras.tipos[0]?.id ?? 'nota')
  const [tipoId, setTipoId] = useState(inicial)
  const [titulo, setTitulo] = useState(nota?.titulo ?? '')
  const [resumo, setResumo] = useState(nota?.resumo ?? '')
  const [tags, setTags] = useState(nota?.tags.join(', ') ?? '')
  const [setorId, setSetorId] = useState(nota?.setorId ?? '')
  const [corpo, setCorpo] = useState(nota?.corpo ?? corpoModelo(tipoDe(regras, inicial)))
  const [previa, setPrevia] = useState(false)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const tipo = tipoDe(regras, tipoId)
  const presentes = new Set(secoesDe(corpo).map((s) => s.titulo.toLowerCase()))
  const sensivel = confereSensivel(`${titulo}\n${resumo}\n${corpo}`, regras.nuncaGuardar)

  const trocaTipo = (id: string) => {
    // nota nova ainda só com as seções do tipo anterior: troca o molde inteiro
    if (!nota && corpo.trim() === corpoModelo(tipo).trim()) setCorpo(corpoModelo(tipoDe(regras, id)))
    setTipoId(id)
  }
  const salva = async () => {
    if (sensivel.length) return
    setErro('')
    setSalvando(true)
    const d = {
      titulo,
      corpo,
      tipo: tipoId,
      resumo: resumo.trim(),
      tags: tags
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean),
      setorId: setorId || null,
    }
    try {
      fecha(nota ? await api.mudaPagina(ws, nota.id, d) : await api.criaPagina(ws, d))
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  const insere = (s: string) => {
    setCorpo((c) => `${c.replace(/\s*$/, '')}\n\n## ${s}\n\n`)
    requestAnimationFrame(() => {
      const t = area.current
      if (t) {
        t.focus()
        t.selectionStart = t.selectionEnd = t.value.length
      }
    })
  }

  const grupos = Object.entries(MODELOS_CEREBRO)
  const opcoesTipo = [
    ...regras.tipos.map((t) => ({
      valor: t.id,
      rotulo: t.nome,
      sub: t.descricao,
      grupo: grupos.find(([k]) => k === t.modelo)?.[1].nome ?? 'Do time',
      marca: <Ponto cor={t.cor} />,
    })),
    ...(regras.tipos.some((t) => t.id === 'nota')
      ? []
      : [
          {
            valor: 'nota',
            rotulo: 'Nota solta',
            sub: 'Sem tipo',
            grupo: 'Outros',
            marca: <Ponto cor="ouro" />,
          },
        ]),
  ]

  return (
    <form
      className="wiki-editor"
      onSubmit={(e) => {
        e.preventDefault()
        salva()
      }}
    >
      <input
        className="wiki-editor-titulo"
        value={titulo}
        onChange={(e) => setTitulo(e.target.value)}
        placeholder="Título da nota"
        aria-label="Título"
        required
        maxLength={120}
      />
      <div className="cerebro-campos">
        <Campo rotulo="Tipo" dica={ESCRITA[tipo.escrita]}>
          <Escolha valor={tipoId} opcoes={opcoesTipo} muda={trocaTipo} rotulo="Tipo da nota" cheia />
        </Campo>
        <Campo
          rotulo="Quem vê"
          dica={setorId ? 'Agentes de outros setores não leem' : 'Todos os agentes leem'}
        >
          <Escolha
            valor={setorId}
            opcoes={[
              { valor: '', rotulo: 'Todo o time' },
              ...(painel?.setores ?? []).map((s) => ({ valor: s.id, rotulo: s.nome })),
            ]}
            muda={setSetorId}
            rotulo="Setor"
            cheia
          />
        </Campo>
      </div>
      <Campo
        rotulo="Resumo de uma linha"
        dica={`O que o agente vê no índice antes de abrir a nota. ${resumo.length}/160`}
      >
        <input
          value={resumo}
          onChange={(e) => setResumo(e.target.value)}
          maxLength={160}
          placeholder="Ex.: sai às sextas, depois do teste no celular"
        />
      </Campo>
      <Campo rotulo="Etiquetas" dica="Separadas por vírgula. Ajudam a busca.">
        <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="deploy, celular" />
      </Campo>

      <div className="abas abas-p">
        <button type="button" className={previa ? '' : 'sel'} onClick={() => setPrevia(false)}>
          Escrever
        </button>
        <button type="button" className={previa ? 'sel' : ''} onClick={() => setPrevia(true)}>
          Ver como fica
        </button>
      </div>
      <div className="cerebro-escrita">
        {previa ? (
          <div className="wiki-corpo wiki-previa">
            <Texto texto={corpo || '_Nada escrito ainda._'} />
          </div>
        ) : (
          <textarea
            ref={area}
            value={corpo}
            onChange={(e) => setCorpo(e.target.value)}
            rows={18}
            aria-label="Texto da nota"
            placeholder={'Texto com **negrito**, listas com -, `código` e [[outra-nota]].'}
            onKeyDown={(e) => {
              if (e.key === 's' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                salva()
              }
            }}
          />
        )}
        {tipo.secoes.length > 0 && (
          <aside className="cerebro-modelo">
            <p className="secao-titulo">SEÇÕES DE {tipo.nome.toUpperCase()}</p>
            <ul>
              {tipo.secoes.map((s) => {
                const tem = presentes.has(s.titulo.toLowerCase())
                return (
                  <li key={s.titulo} className={tem ? 'feita' : ''}>
                    <button type="button" disabled={tem} onClick={() => insere(s.titulo)}>
                      <Icone nome={tem ? 'ok' : 'mais'} tamanho={12} />
                      {s.titulo}
                    </button>
                    <span>{s.dica}</span>
                  </li>
                )
              })}
            </ul>
            {tipo.secoes.some((s) => !presentes.has(s.titulo.toLowerCase())) && (
              <button
                type="button"
                className="link-botao pequeno"
                onClick={() => setCorpo(completaSecoes(corpo, tipo))}
              >
                Inserir as que faltam
              </button>
            )}
            <p className="discreto pequeno">
              Seções deixam o agente ler só a parte que precisa, em vez da nota inteira.
            </p>
          </aside>
        )}
      </div>
      {sensivel.length > 0 && (
        <p className="erro-texto" role="alert">
          Não dá para guardar: {sensivel.join('; ')}. Segredos vão no cofre, não no cérebro.
        </p>
      )}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}
      <div className="linha">
        <span className="discreto pequeno">
          {tokens(tokensDe(corpo))} por leitura inteira · Markdown · ⌘S salva
        </span>
        <span className="espaco" />
        <Botao tipo="fantasma" pequeno onClick={() => fecha()}>
          Cancelar
        </Botao>
        <Botao
          tipo="principal"
          pequeno
          type="submit"
          disabled={salvando || !titulo.trim() || sensivel.length > 0}
        >
          {nota ? 'Salvar' : 'Guardar no cérebro'}
        </Botao>
      </div>
    </form>
  )
}

// ---- para revisar
