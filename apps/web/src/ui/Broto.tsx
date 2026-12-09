import { ESTADO_BROTO, type EstadoAgente } from '@broto/tipos'

/** O Broto animado (Web Component do broto-chat-mascot). */
export function Broto({
  cor = 'ouro',
  estado = 'parado',
  tamanho = 28,
  seguir = false,
}: {
  cor?: string
  estado?: EstadoAgente
  tamanho?: number
  seguir?: boolean
}) {
  return (
    <span className="broto" style={{ width: tamanho, height: tamanho }} aria-hidden="true">
      <broto-pet
        color={cor}
        state={ESTADO_BROTO[estado] ?? 'idle'}
        size={tamanho}
        follow={seguir || undefined}
      />
    </span>
  )
}
