import { NOMES_DE_AGENTE } from '@broto/tipos'
import type { Chamada, Pedido, Provedor, Resposta, Turno } from '../historico'

/**
 * Provedor de demonstração, sem IA nem rede: decide por palavras-chave. Serve para testar o
 * produto inteiro (ferramentas, aprovações, entregas) e para os testes automáticos.
 */
export function demo(): Provedor {
  let n = 0
  const chamada = (nome: string, argumentos: Record<string, unknown>): Chamada => ({
    id: `demo-${++n}-${Date.now()}`,
    nome,
    argumentos,
  })
  return {
    async responde(p: Pedido): Promise<Resposta> {
      const ultimo = p.turnos[p.turnos.length - 1] as Turno
      const tem = (nome: string) => p.ferramentas.some((f) => f.nome === nome)
      const r = (texto: string, chamadas: Chamada[] = []): Resposta => ({
        texto,
        chamadas,
        uso: { entrada: 0, saida: 0 },
      })

      if (ultimo.papel === 'ferramenta') {
        const res = ultimo.resultados
        if (res.some((x) => x.erro)) return r(`Não consegui: ${res.find((x) => x.erro)?.conteudo}`)
        const nomes = res.map((x) => x.nome)
        if (nomes.includes('escrever_arquivo') && tem('entregar')) {
          const caminho = String(
            (p.turnos.at(-2) as Extract<Turno, { papel: 'assistente' }>).chamadas[0]?.argumentos.caminho ??
              'nota.md',
          )
          return r('', [chamada('entregar', { caminho, titulo: tituloDe(caminho) })])
        }
        if (nomes.includes('entregar')) return r('Pronto. Deixei o arquivo como entrega aqui embaixo.')
        if (nomes.includes('rodar_comando'))
          return r(`Rodei o comando. Saída:\n\n${res[0]?.conteudo.slice(0, 400)}`)
        if (nomes.includes('criar_tarefa')) return r(`Criei a tarefa. ${res[0]?.conteudo}`)
        if (nomes.includes('agendar_retorno')) return r(`Combinado. ${res[0]?.conteudo}`)
        if (nomes.includes('memorizar')) return r('Anotado. Vou lembrar disso nas próximas conversas.')
        if (nomes.includes('navegador_abrir'))
          return r(`Abri no meu navegador. Dá para assistir (ou assumir) a minha tela no meu painel.`)
        if (nomes.includes('cofre_pedir'))
          return r(
            res[0]?.erro
              ? 'Tudo bem, sigo sem. Se mudar de ideia, é só guardar no cofre.'
              : `Obrigada! ${res[0]?.conteudo} Eu não vejo o valor.`,
          )
        if (nomes.includes('navegador_ler'))
          return r(`Li a página aberta no meu navegador:\n\n${res[0]?.conteudo.slice(0, 1200)}`)
        if (nomes.includes('tela_ver'))
          return r('Olhei a minha tela. Ela está no meu painel, se quiser ver ao vivo.')
        if (nomes.includes('escrever_nota')) return r(`Pronto, está no cérebro do time. ${res[0]?.conteudo}`)
        if (nomes.includes('buscar_cerebro') || nomes.includes('ler_nota'))
          return r(`Isto é o que o cérebro do time diz:\n\n${res[0]?.conteudo.slice(0, 1200)}`)
        if (nomes.includes('chamar_agente')) return r(`Pronto. ${res[0]?.conteudo.slice(0, 1200)}`)
        if (nomes.includes('salvar_habilidade')) return r(`Pronto. ${res[0]?.conteudo}`)
        if (nomes.includes('listar_arquivos'))
          return r(`Isto é o que tenho na minha pasta:\n\n${res[0]?.conteudo}`)
        return r(`Feito. ${res[0]?.conteudo.slice(0, 300) ?? ''}`)
      }

      // o primeiro turno traz a conversa recente antes do pedido; só o pedido importa aqui
      const pedido =
        ultimo.papel === 'usuario'
          ? (ultimo.texto.split(/(?:^|\n)(?:Pedido|Tarefa|Rotina agendada): /).pop() ?? '').trim()
          : ''
      const baixo = pedido.toLowerCase()
      const crase = pedido.match(/`([^`]+)`/)?.[1]

      if (
        /\b(lembre que|lembra que|guarde que|memorize|anote que|prefiro)\b/.test(baixo) &&
        tem('memorizar')
      ) {
        const fato = pedido.replace(
          /^.*?\b(lembre que|lembra que|guarde que|memorize( que)?|anote que)\s*/i,
          '',
        )
        return r('', [chamada('memorizar', { texto: fato.charAt(0).toUpperCase() + fato.slice(1) })])
      }
      // "peça ao Teo para ...", "pergunte à Seiva se ...": delega e espera a resposta
      const delegar = (pedido.split('\n')[0] ?? '').match(
        /^(?:.*?\bpediu: )?(?:peça|pede|pedir|pergunte|pergunta)\s+(?:ao|à|a|para o|para a)\s+([A-ZÀ-Ú][\wÀ-ú]+)\s+(?:para |que |se )?(.+)$/is,
      )
      if (delegar?.[1] && delegar[2] && tem('chamar_agente') && !/\b(chave|senha|login|token)\b/.test(baixo))
        return r('', [
          chamada('chamar_agente', {
            agente: delegar[1],
            pedido: delegar[2].trim(),
            contexto: `A pessoa pediu: ${pedido.slice(0, 300)}`,
          }),
        ])
      const endereco = pedido.match(/https?:\/\/[^\s)]+/)?.[0]
      if (endereco && /\b(abra|abre|abrir|entre|acesse|navegue)\b/.test(baixo) && tem('navegador_abrir'))
        return r('', [chamada('navegador_abrir', { url: endereco })])
      if (
        /\b(peça|pede|pedir|precisa d[ae])\b.*\b(chave|senha|login|token)\b/.test(baixo) &&
        tem('cofre_pedir')
      ) {
        const login = /\b(senha|login)\b/.test(baixo)
        const host = endereco ? new URL(endereco).host : ''
        const nome = login ? host || 'Login' : (pedido.match(/\b[A-Z][A-Z0-9_]{2,}\b/)?.[0] ?? 'CHAVE_API')
        return r('', [
          chamada('cofre_pedir', {
            tipo: login ? 'login' : 'chave',
            nome,
            ...(endereco ? { site: endereco } : {}),
            motivo: 'para fazer o que você pediu',
          }),
        ])
      }
      if (/\b(leia|ler|resuma) (a|essa|esta) p[aá]gina\b/.test(baixo) && tem('navegador_ler'))
        return r('', [chamada('navegador_ler', {})])
      if (/\b(sua tela|olhe a tela|veja a tela)\b/.test(baixo) && tem('tela_ver'))
        return r('', [chamada('tela_ver', {})])
      if (
        /\b(documente|registre|coloque|escreva|anote)\b.*\b(wiki|c[ée]rebro)\b/.test(baixo) &&
        tem('escrever_nota')
      ) {
        const assunto =
          pedido
            .replace(
              /^.*?\b(documente|registre|coloque|escreva|anote)( n[oa] (wiki|c[ée]rebro))?( que| sobre| o| a)?\s*/i,
              '',
            )
            .replace(/\s*n[oa] (wiki|c[ée]rebro).*$/i, '') || 'Notas do time'
        const titulo = assunto.charAt(0).toUpperCase() + assunto.slice(1, 60)
        return r('', [
          chamada('escrever_nota', {
            tipo: 'licao',
            titulo,
            resumo: titulo,
            corpo: `## O que aconteceu\n\n${pedido}\n`,
          }),
        ])
      }
      if (/\b(wiki|c[ée]rebro)\b/.test(baixo) && tem('buscar_cerebro')) {
        const busca = pedido.match(/sobre ([^?.!]+)/i)?.[1]?.trim() ?? pedido
        return r('', [chamada('buscar_cerebro', { consulta: busca })])
      }
      if (/\bsalve (isso )?como habilidade\b/.test(baixo) && tem('salvar_habilidade')) {
        const nome = pedido.match(/\/([a-z0-9-]+)/i)?.[1] ?? 'minha-habilidade'
        return r('', [
          chamada('salvar_habilidade', { nome, titulo: nome.replace(/-/g, ' '), instrucao: pedido }),
        ])
      }
      if (/\b(rode|roda|rodar|execute|comando)\b/.test(baixo) && tem('rodar_comando')) {
        return r('Vou rodar isso no meu computador.', [
          chamada('rodar_comando', { comando: crase ?? 'ls -la' }),
        ])
      }
      if (
        /\b(escreva|escrever|crie um arquivo|arquivo|relatório|documento)\b/.test(baixo) &&
        tem('escrever_arquivo')
      ) {
        const caminho = baixo.includes('relatório') ? 'relatorio.md' : 'nota.md'
        return r('', [
          chamada('escrever_arquivo', {
            caminho,
            conteudo: `# ${tituloDe(caminho)}\n\nPedido: ${pedido}\n\nEscrito pelo agente de demonstração em ${new Date().toLocaleString('pt-BR')}.\n`,
          }),
        ])
      }
      if (/\b(crie|cria|criar|monte)\b.*\bagentes?\b/.test(baixo) && tem('criar_agente')) {
        // um nome de gente que o time ainda não usa (os colegas vêm no texto do sistema)
        const nome = NOMES_DE_AGENTE.find((n) => n !== 'Seiva' && !p.sistema.includes(`${n} (`)) ?? 'Tutu'
        const funcao = /\b(dev|c[oó]digo|programa)/.test(baixo)
          ? 'Desenvolvimento'
          : (pedido.match(/agentes? (?:de|para|que cuide de) ([^.,!?]{3,40})/i)?.[1]?.trim() ?? 'Ajuda geral')
        return r('', [
          chamada('criar_agente', {
            dados: { nome, funcao, instrucoes: `Você é ${nome} e cuida de ${funcao.toLowerCase()}.` },
            motivo: pedido,
          }),
        ])
      }
      if (/\btarefa\b/.test(baixo) && tem('criar_tarefa')) {
        return r('', [
          chamada('criar_tarefa', {
            titulo: pedido.replace(/^.*tarefa( para)?:?\s*/i, '').slice(0, 80) || pedido,
          }),
        ])
      }
      if (/\b(lembre|retorno|volte|depois)\b/.test(baixo) && tem('agendar_retorno')) {
        return r('', [chamada('agendar_retorno', { em_minutos: 60, motivo: pedido })])
      }
      if (/\b(pasta|arquivos)\b/.test(baixo) && tem('listar_arquivos')) {
        return r('', [chamada('listar_arquivos', {})])
      }
      return r(
        'Sou um agente de demonstração: não tenho IA ligada, mas sei escrever arquivos, rodar comandos (com o seu ok), criar tarefas e marcar retornos. Troque o provedor no meu perfil para conversar de verdade.',
      )
    },
  }
}

function tituloDe(caminho: string) {
  const base = caminho.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ')
  return base.charAt(0).toUpperCase() + base.slice(1)
}
