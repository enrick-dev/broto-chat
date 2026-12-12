/**
 * Notas curtas por versão, mostradas uma vez a cada pessoa depois de atualizar (#480). Texto como o
 * broto escreve: curto, direto, sem travessão. Versão nova = linha nova aqui.
 */
const NOTAS: Record<string, string[]> = {
  '0.2.0': [
    'Tela Servidor mostra a saúde do servidor, com cópia, HTTPS e disco.',
    'A caixa de entrada avisa quando o servidor precisa de você.',
  ],
}

/** As notas da versão; lista vazia quando não há nada a contar (a tela não aparece). */
export const notasDaVersao = (versao: string): string[] => NOTAS[versao] ?? []
