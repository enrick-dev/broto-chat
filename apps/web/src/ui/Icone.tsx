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
  lapis: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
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
