/**
 * Na demonstração com `?app=1`, a página finge estar dentro do app de computador: a seção "Este
 * computador" aparece com um Mac de exemplo (permissões, quem usa, cópias, atividade).
 */
import type { EstadoComputador, PonteApp } from '@broto/tipos'

if (new URLSearchParams(location.search).has('app')) {
  const agora = Date.now()
  const ouvintes = new Set<() => void>()
  const avisa = () => {
    for (const f of ouvintes) f()
  }
  const e: EstadoComputador = {
    plataforma: 'darwin',
    versao: '0.2.0',
    nome: 'MacBook Pro do Enrick',
    modo: 'local',
    endereco: 'http://localhost:47821',
    servidor: {
      rodando: true,
      porta: 47821,
      publico: 'http://localhost:47821',
      registro: '~/Library/Logs/broto.chat/servidor.log',
    },
    permissoes: [
      {
        id: 'tela',
        nome: 'Gravação de tela',
        para: 'Os agentes veem a tela para usar os apps deste Mac',
        estado: 'nao',
      },
      {
        id: 'acessibilidade',
        nome: 'Acessibilidade',
        para: 'Os agentes mexem no mouse e no teclado',
        estado: 'sim',
      },
      {
        id: 'disco',
        nome: 'Acesso total ao disco',
        para: 'Os agentes leem arquivos fora das pastas que você deu',
        estado: 'nao',
      },
      {
        id: 'notificacoes',
        nome: 'Notificações',
        para: 'Avisos de quem pede você, com a janela fechada',
        estado: 'talvez',
      },
      { id: 'microfone', nome: 'Microfone', para: 'Ditar mensagens aos agentes', estado: 'sim' },
    ],
    pendencias: 1,
    alcance: { tipo: 'local' },
    tailscale: { instalado: false, ligado: false, nome: null, download: 'https://tailscale.com/download' },
    abreAoLigar: true,
    copias: {
      ligadas: true,
      hora: 3,
      ultima: agora - 9 * 3600_000,
      outraPasta: null,
      lista: [1, 2, 3].map((d) => ({
        nome: `broto-${d}.db`,
        caminho: `/copias/broto-${d}.db`,
        em: agora - d * 86400_000 - 9 * 3600_000,
        bytes: 18_400_000 - d * 120_000,
      })),
    },
    atualizacao: { automatica: true, ultimaVerificacao: agora - 5 * 3600_000, disponivel: null },
    naoDormir: true,
    acordado: true,
    notch: { disponivel: true, temNotch: true, ligado: true },
    maquinas: [
      {
        servidor: 'http://localhost:47821',
        workspaceId: 'broto',
        workspaceNome: 'Time Broto',
        maquinaId: 'mq-mac',
        ligada: true,
        conectada: true,
      },
    ],
    emUso: [],
    ferramentas: [
      { nome: 'claude', caminho: '/opt/homebrew/bin/claude' },
      { nome: 'git', caminho: '/usr/bin/git' },
      { nome: 'gh', caminho: '/opt/homebrew/bin/gh' },
      { nome: 'node', caminho: '/opt/homebrew/bin/node' },
      { nome: 'bun', caminho: '/Users/enrick/.bun/bin/bun' },
      { nome: 'python3', caminho: '/usr/bin/python3' },
      { nome: 'ollama', caminho: null },
      { nome: 'docker', caminho: null },
      { nome: 'tailscale', caminho: null },
    ],
    pastas: {
      dados: '/Users/enrick/Library/Application Support/broto.chat/dados',
      registros: '/Users/enrick/Library/Logs/broto.chat',
      copias: '/Users/enrick/Library/Application Support/broto.chat/copias',
      agentes: '/Users/enrick/Library/Application Support/broto.chat/computador/agentes',
    },
    atividade: [
      {
        em: agora - 2 * 60_000,
        tipo: 'uso',
        texto: 'abriu https://github.com/enrick-dev/broto-chat/pulls',
        agente: '',
      },
      { em: agora - 3 * 60_000, tipo: 'uso', texto: 'viu a tela', agente: '' },
      { em: agora - 9 * 3600_000, tipo: 'copia', texto: 'Cópia da noite feita' },
      { em: agora - 26 * 3600_000, tipo: 'servidor', texto: 'Servidor ligado em http://localhost:47821' },
      {
        em: agora - 26 * 3600_000,
        tipo: 'app',
        texto: 'Os agentes de Time Broto podem usar este computador',
      },
    ],
  }
  const muda = (f: () => void) => async () => {
    f()
    avisa()
  }
  const ponte: PonteApp = {
    plataforma: 'darwin',
    marca: () => {},
    computador: {
      estado: async () => structuredClone(e),
      ouve: (f) => {
        ouvintes.add(f)
        return () => ouvintes.delete(f)
      },
      pedePermissao: async (id) => {
        const p = e.permissoes.find((x) => x.id === id)
        if (p) p.estado = 'sim'
        e.pendencias = e.permissoes.filter(
          (x) => x.estado === 'nao' && ['tela', 'acessibilidade'].includes(x.id),
        ).length
        avisa()
      },
      abreAjustesDoSistema: async () => {},
      muda: async (a) => {
        if (a.abreAoLigar !== undefined) e.abreAoLigar = a.abreAoLigar
        if (a.naoDormir !== undefined) e.naoDormir = a.naoDormir
        if (a.notch !== undefined && e.notch) e.notch.ligado = a.notch
        if (a.copias) Object.assign(e.copias, a.copias)
        if (a.atualizacao) Object.assign(e.atualizacao, a.atualizacao)
        avisa()
      },
      alcance: async (a) => {
        e.alcance = a
        avisa()
        return { ok: true }
      },
      copiaAgora: async () => {
        e.copias.ultima = Date.now()
        avisa()
        return { ok: true }
      },
      restaura: async () => ({ ok: true }),
      escolheOutraPasta: muda(() => {
        e.copias.outraPasta = '/Users/enrick/Library/Mobile Documents/iCloud Drive/broto'
      }),
      procuraAtualizacao: async () => ({ versao: null }),
      atualizaAgora: async () => ({ ok: false, erro: 'já está na versão mais nova' }),
      reinicia: async () => {},
      ligaMaquina: async (m) => {
        const x = e.maquinas.find((y) => y.workspaceId === m.workspaceId)
        if (x) x.ligada = m.ligada
        else e.maquinas.push({ servidor: e.endereco, ...m, conectada: true })
        avisa()
        return { ok: true }
      },
      esqueceMaquina: muda(() => {}),
      paraTodas: muda(() => {
        for (const m of e.maquinas) m.ligada = false
      }),
      trocaModo: async () => {},
      abre: async () => {},
    },
  }
  ;(window as unknown as { brotoApp: PonteApp }).brotoApp = ponte
}
