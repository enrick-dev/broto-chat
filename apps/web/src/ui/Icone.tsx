/** Ícones de traço (estilo Lucide), desenhados aqui para não depender de pacote. */
const P: Record<string, string> = {
  inicio: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  conversa: 'M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.6A8 8 0 1 1 21 12z',
  trabalho: 'M4 4h16v16H4zM8 12l3 3 5-6',
  agente: 'M4 7h16v12H4zM12 3v4M9 12v2M15 12v2',
  busca: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5',
  ajustes: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  mais: 'M12 5v14M5 12h14',
  mic: 'M9 3h6v12H9zM5 11a7 7 0 0 0 14 0M12 18v3',
  enviar: 'M12 19V5M5 12l7-7 7 7',
  pontos: 'M5 12h.01M12 12h.01M19 12h.01',
  painel: 'M3 4h18v16H3zM15 4v16',
  baixo: 'm6 9 6 6 6-6',
  cima: 'm6 15 6-6 6 6',
  direita: 'm9 6 6 6-6 6',
  esquerda: 'm15 6-6 6 6 6',
  cadeado: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  relogio: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  ia: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
  x: 'M6 6l12 12M18 6 6 18',
  loja: 'M5 8h14l-1 12H6zM9 8V7a3 3 0 0 1 6 0v1',
  estrela: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  memoria:
    'M12 5a3 3 0 0 0-5.8 1A3 3 0 0 0 4 11a3 3 0 0 0 2 5 3 3 0 0 0 6 1zM12 5a3 3 0 0 1 5.8 1A3 3 0 0 1 20 11a3 3 0 0 1-2 5 3 3 0 0 1-6 1zM12 5v12',
  raio: 'M13 3 5 13h6l-1 8 8-10h-6z',
  teclado: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10',
  copiar: 'M9 9h11v11H9zM5 15H4V4h11v1',
  biblioteca: 'M5 4h4v16H5zM11 4h4v16h-4zM16.5 5.5l3.5-1 3 15-3.5 1z',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  grade: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  desfazer: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  arquivo: 'M14 3H6v18h12V9zM14 3v6h6',
  parar: 'M6 6h12v12H6z',
  ok: 'm5 12 5 5 9-10',
  caixa: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v7H3v-7z',
  computador: 'M3 4h18v12H3zM8 20h8M12 16v4',
  hash: 'M5 9h14M5 15h14M10 4 8 20M16 4l-2 16',
  calendario: 'M4 5h16v16H4zM4 10h16M9 3v4M15 3v4',
  tomada: 'M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4',
  sair: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  play: 'M7 4l12 8-12 8z',
  lixo: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  pasta: 'M3 6h6l2 2h10v11H3z',
  chave: 'M14 7a4 4 0 1 1-3.9 5H3v3h3v3h3v-3h1.1A4 4 0 0 1 14 7z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  aviso: 'M12 3 2 20h20zM12 10v4M12 17h.01',
  fixar: 'M12 17v5M8 3h8l-1 6 3 4H6l3-4z',
  mudo: 'M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6',
  menos: 'M5 12h14',
  sino: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0',
  pausa: 'M8 5v14M16 5v14',
  duplicar: 'M8 8h12v12H8zM4 16V4h12',
  globo: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  envelope: 'M3 5h18v14H3zM3 6l9 7 9-7',
  usuario: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  bandeira: 'M5 21V4h11l-2 4 2 4H5',
  reiniciar: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  terminal: 'M4 4h16v16H4zM8 9l3 3-3 3M13 15h3',
  lapis: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  bot: 'M12 4V2M5 8h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM9 13v1M15 13v1',
  lateral: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM9 4v16',
  filtro: 'M4 5h16l-6 7v6l-4 2v-8z',
  tarefas: 'M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M11 6h9M11 12h9M11 18h9',
  grafico: 'M4 4v16h16M8 15l3-4 3 2 4-6',
  pilha: 'M4 9h16v11H4zM6 6h12M8 3h8',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  externo: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  ajuda: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01',
  escudo: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  olho: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  paleta:
    'M12 3a9 9 0 0 0 0 18c1 0 1.5-.7 1.5-1.5 0-1.2-1-1.5-1-2.5 0-.8.7-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.4-4-7.5-9-7.5zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01',
  chip: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  recolher: 'm6 6 6 6-6 6M12 6l6 6-6 6',
  feito: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6',
  falhou: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9l6 6M15 9l-6 6',
  regras: 'M4 6h16M4 12h10M4 18h6M17 15l2 2 3-4',
  wiki: 'M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h6M8 11h6',
  alca: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  pessoas:
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M16 3.5a4 4 0 0 1 0 7.5M22 21v-1a6 6 0 0 0-4-5.6',
  historico: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  semana: 'M4 5h16v16H4zM4 10h16M9 3v4M15 3v4M8 14h2M12 14h2M16 14h0M8 17h2M12 17h2',
}

export function Icone({
  nome,
  tamanho = 18,
  className,
}: {
  nome: keyof typeof P | string
  tamanho?: number
  className?: string
}) {
  return (
    <svg
      aria-hidden="true"
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`icone ${className ?? ''}`}
    >
      <path d={P[nome] ?? P.pontos} />
    </svg>
  )
}
