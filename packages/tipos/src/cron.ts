/**
 * Cron de 5 campos (minuto hora dia mês dia-da-semana), com *, listas, faixas e passos.
 * `proxima` devolve o próximo instante, em ms, no fuso dado.
 */
type Campo = Set<number>

const LIMITES: [number, number][] = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 6],
]

function campo(txt: string, [min, max]: [number, number]): Campo {
  const r = new Set<number>()
  for (const parte of txt.split(',')) {
    const [faixa, passoTxt] = parte.split('/')
    const passo = passoTxt ? Number(passoTxt) : 1
    if (!Number.isInteger(passo) || passo < 1) throw new Error(`passo inválido: ${parte}`)
    let ini = min
    let fim = max
    if (faixa && faixa !== '*') {
      const [a, b] = faixa.split('-')
      ini = Number(a)
      fim = b === undefined ? (passoTxt ? max : ini) : Number(b)
    }
    if (!Number.isInteger(ini) || !Number.isInteger(fim) || ini < min || fim > max || ini > fim) {
      throw new Error(`valor fora do intervalo: ${parte}`)
    }
    for (let v = ini; v <= fim; v += passo) r.add(v === 7 ? 0 : v)
  }
  return r
}

export function interpreta(expr: string): Campo[] {
  const partes = expr.trim().split(/\s+/)
  if (partes.length !== 5) throw new Error('use 5 campos: minuto hora dia mês dia-da-semana')
  return partes.map((p, i) => campo(p, LIMITES[i] as [number, number]))
}

export function valida(expr: string): string | null {
  try {
    interpreta(expr)
    return null
  } catch (e) {
    return (e as Error).message
  }
}

function partesNoFuso(t: number, fuso: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    weekday: 'short',
  })
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]))
  const dias = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  return {
    minuto: Number(p.minute),
    hora: Number(p.hour),
    dia: Number(p.day),
    mes: Number(p.month),
    semana: dias.indexOf(p.weekday ?? 'Sun'),
  }
}

export function proxima(expr: string, depois: number, fuso = 'UTC'): number {
  const [min, hora, dia, mes, semana] = interpreta(expr) as [Campo, Campo, Campo, Campo, Campo]
  const diaLivre = dia.size === 31
  const semanaLivre = semana.size === 7
  let t = Math.floor(depois / 60_000) * 60_000 + 60_000
  const limite = depois + 366 * 24 * 3600_000
  while (t < limite) {
    const p = partesNoFuso(t, fuso)
    const diaOk =
      diaLivre && semanaLivre
        ? true
        : diaLivre
          ? semana.has(p.semana)
          : semanaLivre
            ? dia.has(p.dia)
            : dia.has(p.dia) || semana.has(p.semana)
    if (!mes.has(p.mes) || !diaOk) {
      t += (60 - p.minuto) * 60_000 + (23 - p.hora) * 3600_000
      continue
    }
    if (!hora.has(p.hora)) {
      t += (60 - p.minuto) * 60_000
      continue
    }
    if (min.has(p.minuto)) return t
    t += 60_000
  }
  throw new Error('a expressão não dispara no próximo ano')
}

/** Frase curta para a interface: "todo dia às 08:00", "de seg a sex às 09:30"… */
export function descreve(expr: string): string {
  const p = expr.trim().split(/\s+/)
  if (p.length !== 5) return expr
  const [m, h, d, mes, s] = p
  const hora =
    /^\d+$/.test(h ?? '') && /^\d+$/.test(m ?? '') ? `${h?.padStart(2, '0')}:${m?.padStart(2, '0')}` : null
  if (m?.startsWith('*/') && h === '*') return `a cada ${m.slice(2)} min`
  if (m === '0' && h === '*') return 'a cada hora'
  if (!hora) return 'num horário personalizado'
  if (d === '*' && mes === '*' && s === '*') return `todo dia às ${hora}`
  if (d === '*' && mes === '*' && s === '1-5') return `de segunda a sexta às ${hora}`
  const nomes = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
  if (d === '*' && mes === '*' && /^\d$/.test(s ?? '')) return `toda ${nomes[Number(s) % 7]} às ${hora}`
  if (/^\d+$/.test(d ?? '') && mes === '*' && s === '*') return `todo dia ${d} às ${hora}`
  if (d === '*' && mes === '*' && s === '0,6') return `nos fins de semana às ${hora}`
  // listas e faixas de dias da semana: "1,3,5", "2-4"
  if (d === '*' && mes === '*' && /^[0-7](?:[,-][0-7])+$/.test(s ?? '')) {
    const dias = new Set<number>()
    for (const parte of (s ?? '').split(',')) {
      const [a, b] = parte.split('-').map(Number)
      for (let i = a ?? 0; i <= (b ?? a ?? 0); i++) dias.add(i % 7)
    }
    const lista = [...dias].sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)).map((i) => `${nomes[i]}s`)
    const juntos = lista.length > 1 ? `${lista.slice(0, -1).join(', ')} e ${lista.at(-1)}` : (lista[0] ?? '')
    return `${juntos}, às ${hora}`
  }
  return 'num horário personalizado'
}
