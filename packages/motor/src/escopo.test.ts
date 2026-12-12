import { describe, expect, test } from 'bun:test'
import { type Acesso, GRUPOS_FERRAMENTAS } from '@broto/tipos'
import { acessoNoMotor, aplicaReducoes, escopoDoMotor } from './escopo'
import { disponiveis } from './ferramentas'

const ORDEM: Record<Acesso, number> = { nenhum: 0, ler: 1, escrever: 2 }
const ACESSOS: Acesso[] = ['nenhum', 'ler', 'escrever']

const agente = (acessos: Record<string, Acesso> = {}, maquinaId: string | null = 'm1') => ({
  id: 'ag1',
  acessos,
  maquinaId,
})

describe('escopo da conversa no motor', () => {
  test('grupo sem valor marcado não pode, mesmo com padrão no tipo', () => {
    // web tem padrão "ler" em GRUPOS_FERRAMENTAS, mas o motor só dá o que está marcado
    const e = escopoDoMotor(agente({ arquivos: 'escrever' }), null, {})
    expect(e.pode.map((i) => i.grupo)).toEqual(['arquivos'])
    expect(e.naoPode.find((i) => i.grupo === 'web')?.motivo).toBe('desligado-no-agente')
  })

  test('sem máquina não há tela nem navegador', () => {
    const e = escopoDoMotor(agente({ computador: 'escrever' }, null), null, {})
    expect(e.pode.map((i) => i.grupo)).not.toContain('computador')
    expect(aplicaReducoes(agente({ computador: 'escrever' }, null), null, {}).acessos.computador).toBe(
      'nenhum',
    )
  })

  test('gestão: só o principal tem sem marcar', () => {
    expect(acessoNoMotor(agente(), 'gestao', 'ag1')).toBe('escrever')
    expect(acessoNoMotor(agente(), 'gestao', 'outro')).toBe('nenhum')
  })

  test('redução baixa o acesso e diz o motivo', () => {
    const a = agente({ arquivos: 'escrever', web: 'ler' })
    const e = escopoDoMotor(a, null, { arquivos: 'ler', web: 'nenhum' })
    expect(e.pode).toEqual([
      expect.objectContaining({ grupo: 'arquivos', acesso: 'ler', doAgente: 'escrever' }),
    ])
    expect(e.naoPode.find((i) => i.grupo === 'web')?.motivo).toBe('tirado-na-conversa')
    const usado = aplicaReducoes(a, null, { arquivos: 'ler', web: 'nenhum' })
    expect(usado.acessos.arquivos).toBe('ler')
    expect(usado.acessos.web).toBe('nenhum')
  })

  test('tentar ampliar pela redução não muda nada', () => {
    const a = agente({ web: 'ler' })
    expect(aplicaReducoes(a, null, { web: 'escrever', comandos: 'escrever' }).acessos).toMatchObject({
      web: 'ler',
      comandos: 'nenhum',
    })
  })

  test('redução inválida vale nenhum; grupo desconhecido é ignorado', () => {
    const a = agente({ web: 'escrever' })
    const usado = aplicaReducoes(a, null, { web: 'tudo', inventado: 'escrever', __proto__: 'escrever' })
    expect(usado.acessos.web).toBe('nenhum')
    expect(usado.acessos.inventado).toBeUndefined()
    expect(aplicaReducoes(a, null, 'lixo').acessos.web).toBe('escrever')
  })

  test('falha de leitura: nada passa, nem conta conectada nem máquina', () => {
    const a = agente({ arquivos: 'escrever', 'app:c1': 'escrever' })
    const usado = aplicaReducoes(a, 'ag1', null)
    expect(Object.values(usado.acessos).every((x) => x === 'nenhum')).toBe(true)
    expect(usado.maquinaId).toBeNull()
    expect(disponiveis(usado.acessos)).toEqual([])
    const e = escopoDoMotor(a, 'ag1', null)
    expect(e.restrito).toBe(true)
    expect(e.pode).toEqual([])
  })

  test('propriedade: com qualquer redução, a execução nunca ganha acesso', () => {
    let semente = 7
    const sorteia = <T>(xs: T[]): T => {
      semente = (semente * 1103515245 + 12345) % 2 ** 31
      return xs[semente % xs.length] as T
    }
    const grupos = [...GRUPOS_FERRAMENTAS.map((g) => g.id), 'app:c1', 'inventado']
    for (let i = 0; i < 300; i++) {
      const acessos: Record<string, Acesso> = {}
      for (const g of grupos) if (sorteia([true, false])) acessos[g] = sorteia(ACESSOS)
      const a = agente(acessos, sorteia(['m1', null]))
      const principal = sorteia(['ag1', null])
      const reducoes: Record<string, unknown> = {}
      for (const g of grupos) if (sorteia([true, false])) reducoes[g] = sorteia([...ACESSOS, 'x'])
      const usado = aplicaReducoes(a, principal, reducoes)
      for (const g of grupos) {
        const antes =
          g.startsWith('app:') || g === 'inventado'
            ? (acessos[g] ?? 'nenhum')
            : acessoNoMotor(a, g, principal)
        expect(ORDEM[usado.acessos[g] ?? 'nenhum']).toBeLessThanOrEqual(ORDEM[antes])
      }
      expect(usado.maquinaId).toBe(a.maquinaId)
      // a tela e a execução dizem a mesma coisa sobre cada grupo
      const e = escopoDoMotor(a, principal, reducoes)
      for (const item of [...e.pode, ...e.naoPode])
        expect(item.acesso).toBe(usado.acessos[item.grupo] ?? 'nenhum')
    }
  })
})
