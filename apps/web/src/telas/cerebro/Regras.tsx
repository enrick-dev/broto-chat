import { MODELOS_CEREBRO, type PaginaWiki, type RegrasCerebro, type TipoNota } from '@broto/tipos'
import { useRef, useState } from 'react'
import { api } from '../../api'
import { pode, recarrega, useEstado } from '../../store'
import { baixa } from '../../ui/baixar'
import { Botao, Etiqueta, Interruptor, Segmentado } from '../../ui/base'
import { Escolha } from '../../ui/Escolha'
import { Icone } from '../../ui/Icone'
import { zipa } from '../../ui/zip'
import { Ponto, type Vista, Voltar } from './comum'

export const PRAZOS = [
  { valor: 'nunca', rotulo: 'Não vence' },
  { valor: '30', rotulo: 'A cada 30 dias' },
  { valor: '90', rotulo: 'A cada 90 dias' },
  { valor: '120', rotulo: 'A cada 120 dias' },
  { valor: '180', rotulo: 'A cada 180 dias' },
  { valor: '365', rotulo: 'Uma vez por ano' },
]

export function Regras({
  regras,
  notas,
  abre,
}: {
  regras: RegrasCerebro
  notas: PaginaWiki[]
  abre: (p: PaginaWiki | Vista | null) => void
}) {
  const ws = useEstado((e) => e.ws) as string
  const podeMudar = pode('workspace.ajustes')
  const podeImportar = pode('wiki.editar')
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [proibidas, setProibidas] = useState(regras.nuncaGuardar.join('\n'))
  const [novo, setNovo] = useState('')
  const arquivos = useRef<HTMLInputElement>(null)
  const pasta = useRef<HTMLInputElement>(null)

  const salva = async (d: Partial<RegrasCerebro>) => {
    setErro('')
    try {
      await api.ajusta(ws, { ajustes: { cerebro: { ...regras, ...d } } })
      await recarrega()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const mudaTipo = (id: string, d: Partial<TipoNota>) =>
    salva({ tipos: regras.tipos.map((t) => (t.id === id ? { ...t, ...d } : t)) })
  const aplica = (modelo: string) => {
    const m = MODELOS_CEREBRO[modelo]
    if (!m) return
    const novos = m.tipos.filter((t) => !regras.tipos.some((x) => x.id === t.id))
    salva({ tipos: [...regras.tipos, ...novos], modelos: [...new Set([...regras.modelos, modelo])] })
  }
  const criaTipo = () => {
    const nome = novo.trim()
    const id = nome
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    if (!id || regras.tipos.some((t) => t.id === id)) return setErro('Já existe um tipo com esse nome.')
    setNovo('')
    salva({
      tipos: [
        ...regras.tipos,
        {
          id,
          nome,
          descricao: 'Tipo do time',
          icone: 'wiki',
          cor: 'rose',
          secoes: [],
          escrita: 'revisao',
          revisarDias: null,
          modelo: 'proprio',
        },
      ],
    })
  }
  const exporta = async () => {
    setErro('')
    try {
      const { regras: r, arquivos: fs } = await api.exportaCerebro(ws)
      const blob = zipa([...fs, { caminho: 'regras-do-cerebro.json', conteudo: JSON.stringify(r, null, 2) }])
      await baixa(`cerebro-${ws}.zip`, blob)
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const importa = async (lista: FileList | null) => {
    if (!lista?.length) return
    setErro('')
    setAviso('')
    try {
      const fs = await Promise.all(
        [...lista]
          .filter((f) => /\.md$/i.test(f.name) && f.size < 512_000)
          .slice(0, 500)
          .map(async (f) => ({ caminho: f.webkitRelativePath || f.name, conteudo: await f.text() })),
      )
      const r = await api.importaCerebro(ws, fs)
      setAviso(
        `${r.criadas} notas novas, ${r.atualizadas} atualizadas${
          r.recusadas.length
            ? `. Ficaram de fora (dado sensível): ${r.recusadas.map((x) => x.caminho).join(', ')}`
            : ''
        }.`,
      )
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const usados = (id: string) => notas.filter((n) => n.tipo === id).length

  return (
    <div className="cerebro-vista cerebro-regras">
      <Voltar abre={abre} />
      <h2>Regras e modelos</h2>
      <p className="discreto">
        Cada empresa guarda coisas diferentes. Escolha os tipos de nota do time, quem escreve cada um e o que
        nunca entra.
      </p>
      {!podeMudar && (
        <p className="discreto pequeno">Só quem cuida dos ajustes do workspace muda as regras.</p>
      )}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}

      <h3>Modelos</h3>
      <div className="cerebro-modelos">
        {Object.entries(MODELOS_CEREBRO).map(([k, m]) => {
          const ja = regras.modelos.includes(k)
          return (
            <div key={k} className={`cerebro-modelo-cartao ${ja ? 'ja' : ''}`}>
              <div className="linha">
                <b>{m.nome}</b>
                <span className="espaco" />
                {ja ? (
                  <Etiqueta papel="pronto" icone="ok">
                    aplicado
                  </Etiqueta>
                ) : (
                  <Botao pequeno tipo="secundario" disabled={!podeMudar} onClick={() => aplica(k)}>
                    Aplicar
                  </Botao>
                )}
              </div>
              <p className="discreto pequeno">{m.descricao}</p>
              <div className="filtros">
                {m.tipos.map((t) => (
                  <span key={t.id} className="pilula pequena">
                    <Ponto cor={t.cor} /> {t.nome}
                  </span>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      <h3>Tipos de nota</h3>
      <ul className="cerebro-tipos">
        {regras.tipos.map((t) => (
          <li key={t.id}>
            <div className="cerebro-tipo-nome">
              <Ponto cor={t.cor} />
              <span>
                <b>{t.nome}</b>
                <span className="discreto pequeno">
                  {' '}
                  · {usados(t.id)} {usados(t.id) === 1 ? 'nota' : 'notas'}
                  {t.secoes.length > 0 && ` · ${t.secoes.length} seções`}
                </span>
                <br />
                <span className="discreto pequeno">{t.descricao}</span>
              </span>
            </div>
            <div className="cerebro-tipo-controles">
              <Segmentado
                rotulo={`Quem escreve ${t.nome}`}
                valor={t.escrita}
                muda={(v) => podeMudar && mudaTipo(t.id, { escrita: v })}
                opcoes={[
                  { valor: 'livre', texto: 'Agente escreve' },
                  { valor: 'revisao', texto: 'Agente propõe' },
                  { valor: 'pessoas', texto: 'Só pessoas' },
                ]}
              />
              <Escolha
                valor={t.revisarDias === null ? 'nunca' : String(t.revisarDias)}
                opcoes={PRAZOS}
                muda={(v) => mudaTipo(t.id, { revisarDias: v === 'nunca' ? null : Number(v) })}
                rotulo={`Revisão de ${t.nome}`}
                tamanho="p"
                desativado={!podeMudar}
              />
              <button
                type="button"
                className="botao-icone"
                aria-label={`Tirar o tipo ${t.nome}`}
                title={usados(t.id) ? 'As notas deste tipo viram “Nota”' : 'Tirar o tipo'}
                disabled={!podeMudar}
                onClick={() => salva({ tipos: regras.tipos.filter((x) => x.id !== t.id) })}
              >
                <Icone nome="x" tamanho={14} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {podeMudar && (
        <form
          className="linha cerebro-novo-tipo"
          onSubmit={(e) => {
            e.preventDefault()
            criaTipo()
          }}
        >
          <input
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            placeholder="Novo tipo, ex.: Fornecedor"
            maxLength={40}
          />
          <Botao pequeno tipo="secundario" type="submit" disabled={!novo.trim()}>
            Criar tipo
          </Botao>
        </form>
      )}

      <h3>Os agentes</h3>
      <div className="cerebro-interruptores">
        <div className="linha">
          <span>
            <b>Buscar antes de agir</b>
            <br />
            <span className="discreto pequeno">
              Num assunto do time, o agente procura no cérebro antes de perguntar.
            </span>
          </span>
          <span className="espaco" />
          <Interruptor
            rotulo="Buscar antes de agir"
            ligado={regras.lerAntes}
            muda={(v) => podeMudar && salva({ lerAntes: v })}
          />
        </div>
        <div className="linha">
          <span>
            <b>Registrar depois de concluir</b>
            <br />
            <span className="discreto pequeno">
              Decisões, lições e regras que valem para o time viram nota (ou sugestão, conforme o tipo).
            </span>
          </span>
          <span className="espaco" />
          <Interruptor
            rotulo="Registrar depois de concluir"
            ligado={regras.escreverDepois}
            muda={(v) => podeMudar && salva({ escreverDepois: v })}
          />
        </div>
        <div className="linha">
          <span>
            <b>Quanto cada leitura traz</b>
            <br />
            <span className="discreto pequeno">
              Busca e leitura param aqui; o agente pede uma seção específica se precisar de mais.
            </span>
          </span>
          <span className="espaco" />
          <Segmentado
            rotulo="Tamanho de cada leitura"
            valor={String(regras.orcamento)}
            muda={(v) => podeMudar && salva({ orcamento: Number(v) })}
            opcoes={[
              { valor: '2000', texto: '≈ 500 tokens' },
              { valor: '6000', texto: '≈ 1.500' },
              { valor: '12000', texto: '≈ 3.000' },
            ]}
          />
        </div>
      </div>

      <h3>O que nunca entra</h3>
      <p className="discreto pequeno">
        Senhas, chaves de API, tokens, chaves privadas, CPF e cartões já são barrados para todo mundo,
        inclusive para os agentes. Acrescente palavras e assuntos do seu time, uma por linha.
      </p>
      <textarea
        className="cerebro-proibidas"
        rows={4}
        value={proibidas}
        disabled={!podeMudar}
        onChange={(e) => setProibidas(e.target.value)}
        onBlur={() => {
          const lista = [
            ...new Set(
              proibidas
                .split('\n')
                .map((x) => x.trim())
                .filter(Boolean),
            ),
          ].slice(0, 100)
          if (lista.join('\n') !== regras.nuncaGuardar.join('\n')) salva({ nuncaGuardar: lista })
        }}
        placeholder={'salário\nprocesso trabalhista'}
        aria-label="Palavras que nunca entram no cérebro"
      />

      <h3>Levar e trazer</h3>
      <p className="discreto pequeno">
        Uma pasta de Markdown com uma subpasta por tipo e o resumo no cabeçalho: abre no Obsidian, num
        repositório git ou em qualquer editor.
      </p>
      <div className="linha">
        <Botao pequeno tipo="secundario" icone="download" onClick={exporta}>
          Exportar (.zip)
        </Botao>
        <Botao pequeno tipo="secundario" disabled={!podeImportar} onClick={() => arquivos.current?.click()}>
          Importar arquivos .md
        </Botao>
        <Botao
          pequeno
          tipo="fantasma"
          icone="pasta"
          disabled={!podeImportar}
          onClick={() => pasta.current?.click()}
        >
          Importar uma pasta
        </Botao>
        <input
          ref={arquivos}
          type="file"
          accept=".md,text/markdown"
          multiple
          hidden
          onChange={(e) => importa(e.target.files)}
        />
        <input
          ref={pasta}
          type="file"
          multiple
          hidden
          // @ts-expect-error: atributo do navegador para escolher uma pasta inteira
          webkitdirectory=""
          onChange={(e) => importa(e.target.files)}
        />
      </div>
      {aviso && <p className="discreto pequeno">{aviso}</p>}
    </div>
  )
}
