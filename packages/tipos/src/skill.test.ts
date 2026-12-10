import { describe, expect, test } from 'bun:test'
import { deSkillMd, paraSkillMd } from './skill'

describe('SKILL.md', () => {
  test('ida e volta', () => {
    const md = paraSkillMd({
      nome: 'resumo-semanal',
      titulo: 'Resumo da semana',
      descricao: 'Use às sextas: junta o que o time fez, com "aspas"',
      instrucao: '1. Leia as tarefas\n2. Escreva o resumo',
    })
    expect(md.startsWith('---\nname: resumo-semanal\n')).toBe(true)
    const volta = deSkillMd(md)
    expect(volta).toEqual({
      nome: 'resumo-semanal',
      titulo: 'Resumo da semana',
      descricao: 'Use às sextas: junta o que o time fez, com "aspas"',
      instrucao: '1. Leia as tarefas\n2. Escreva o resumo',
    })
  })

  test('skill de fora, com campos a mais e sem título', () => {
    const s = deSkillMd(
      "---\nname: PDF Tools\ndescription: 'Extract text from PDFs'\nlicense: MIT\n---\n\nRun the script on each file.\n",
    )
    expect(s.nome).toBe('pdf-tools')
    expect(s.titulo).toBe('PDF Tools')
    expect(s.descricao).toBe('Extract text from PDFs')
    expect(s.instrucao).toBe('Run the script on each file.')
  })

  test('sem instruções não entra', () => {
    expect(() => deSkillMd('---\nname: x\n---\n')).toThrow()
  })
})
