/**
 * O app de computador (Mac, Windows, Linux) e a página do broto.chat conversam por uma ponte
 * pequena (`window.brotoApp.computador`). Estes são os tipos dela: o que a seção "Este
 * computador" mostra e o que ela pode pedir.
 */

export type ModoApp = 'local' | 'servidor' | 'nuvem'
export type AlcanceApp =
  | { tipo: 'local' }
  | { tipo: 'tailscale' }
  | { tipo: 'funnel' }
  | { tipo: 'endereco'; endereco: string }

export interface EstadoComputador {
  plataforma: 'darwin' | 'win32' | 'linux'
  versao: string
  nome: string
  modo: ModoApp
  /** modo servidor ou nuvem: o endereço; modo local: o do servidor daqui */
  endereco: string
  servidor: { rodando: boolean; porta: number | null; publico: string; registro: string } | null
  permissoes: { id: string; nome: string; para: string; estado: 'sim' | 'nao' | 'talvez'; dica?: string }[]
  /** precisa de você: permissões que faltam e o que mais estiver pela metade */
  pendencias: number
  alcance: AlcanceApp
  tailscale: { instalado: boolean; ligado: boolean; nome: string | null; download: string }
  abreAoLigar: boolean
  copias: {
    ligadas: boolean
    hora: number
    ultima: number | null
    outraPasta: string | null
    lista: { nome: string; caminho: string; em: number; bytes: number }[]
  }
  atualizacao: { automatica: boolean; ultimaVerificacao: number | null; disponivel: string | null }
  naoDormir: boolean
  acordado: boolean
  /**
   * "Broto no notch" (só Mac, ADR 0039): `disponivel` quando o app traz o ajudante; `temNotch` se
   * alguma tela tem notch (o padrão vem ligado só aí); `ligado` é o que vale agora.
   */
  notch?: { disponivel: boolean; temNotch: boolean; ligado: boolean }
  maquinas: {
    servidor: string
    workspaceId: string
    workspaceNome: string
    maquinaId: string
    ligada: boolean
    conectada: boolean
  }[]
  emUso: { workspaceId: string; agente: string; acao: string; em: number }[]
  ferramentas: { nome: string; caminho: string | null }[]
  pastas: { dados: string | null; registros: string; copias: string; agentes: string }
  atividade: {
    em: number
    tipo: 'app' | 'uso' | 'servidor' | 'copia' | 'atualizacao' | 'erro'
    texto: string
    agente?: string
    workspaceId?: string
  }[]
}

/** O que a página pode mudar nos ajustes do app. */
export interface AjustesApp {
  abreAoLigar?: boolean
  naoDormir?: boolean
  notch?: boolean
  copias?: { ligadas?: boolean; hora?: number }
  atualizacao?: { automatica?: boolean }
}

/** A ponte que o app de computador põe na página (`window.brotoApp`). */
export interface PonteApp {
  plataforma: string
  marca(n: number): void
  computador?: {
    estado(): Promise<EstadoComputador>
    ouve(f: () => void): () => void
    pedePermissao(id: string): Promise<void>
    abreAjustesDoSistema(id: string): Promise<void>
    muda(a: AjustesApp): Promise<void>
    alcance(a: AlcanceApp): Promise<{ ok: boolean; erro?: string; endereco?: string }>
    copiaAgora(): Promise<{ ok: boolean; erro?: string }>
    restaura(caminho: string): Promise<{ ok: boolean; erro?: string }>
    escolheOutraPasta(): Promise<void>
    procuraAtualizacao(): Promise<{ versao: string | null; erro?: string }>
    atualizaAgora(): Promise<{ ok: boolean; erro?: string }>
    reinicia(): Promise<void>
    ligaMaquina(m: {
      workspaceId: string
      workspaceNome: string
      maquinaId: string
      token?: string
      ligada: boolean
    }): Promise<{ ok: boolean; erro?: string }>
    esqueceMaquina(workspaceId: string): Promise<void>
    paraTodas(): Promise<void>
    trocaModo(): Promise<void>
    abre(caminho: string): Promise<void>
  }
}
