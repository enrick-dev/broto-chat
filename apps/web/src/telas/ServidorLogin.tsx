import { useEffect, useState } from 'react'
import { api } from '../api'

type Estado = 'verificando' | 'online' | 'offline'

const ehLocal = (host: string) => /^(localhost|127\.|\[?::1\]?$)/.test(host.split(':')[0] ?? host)

/**
 * Faixa da tela de login: qual servidor é este (local ou remoto), o endereço, a versão e se
 * está respondendo. Só mostra o que o servidor devolve; sem dado, não inventa número.
 */
export function ServidorLogin() {
  const [estado, setEstado] = useState<Estado>('verificando')
  const [versao, setVersao] = useState('')
  const host = location.host
  const local = ehLocal(location.hostname)

  useEffect(() => {
    let vivo = true
    const checa = () =>
      api
        .infoServidor()
        .then((i) => {
          if (!vivo) return
          setEstado('online')
          setVersao(i.versao ?? '')
        })
        .catch(() => vivo && setEstado('offline'))
    checa()
    const t = setInterval(checa, 15000)
    return () => {
      vivo = false
      clearInterval(t)
    }
  }, [])

  const texto =
    estado === 'online'
      ? 'Servidor respondendo'
      : estado === 'offline'
        ? 'Servidor fora do ar'
        : 'Verificando o servidor…'

  return (
    <section className="entrar-servidor" aria-label="Servidor">
      <span className={`entrar-servidor-ponto ${estado}`} aria-hidden="true" />
      <div>
        <p className="entrar-servidor-estado" role="status">
          {texto}
        </p>
        <p className="entrar-servidor-detalhe">
          {local ? 'Servidor neste computador' : 'Servidor remoto'} · {host}
          {versao ? ` · versão ${versao}` : ''}
        </p>
        {estado === 'offline' && (
          <p className="entrar-servidor-detalhe">Confira se o broto.chat está rodando e tente de novo.</p>
        )}
      </div>
    </section>
  )
}
