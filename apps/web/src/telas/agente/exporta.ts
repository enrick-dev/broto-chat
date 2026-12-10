import type { Agente as Ag } from '@broto/tipos'
import { baixa } from '../../ui/baixar'

/** Baixa o agente como JSON (para importar em outro workspace, em Novo agente). */
export function exportaAgente(a: Ag) {
  const dados = {
    formato: 'broto.chat/agente/1',
    nome: a.nome,
    funcao: a.funcao,
    cor: a.cor,
    expressao: a.expressao,
    instrucoes: a.instrucoes,
    provedor: a.provedor,
    modelo: a.modelo,
    esforco: a.esforco,
    reserva: a.reserva,
    acessos: Object.fromEntries(Object.entries(a.acessos).filter(([k]) => !k.startsWith('app:'))),
    sitesLiberados: a.sitesLiberados,
    limiteMensal: a.limiteMensal,
  }
  baixa(`${a.nome.toLowerCase().replace(/[^\p{L}\d]+/gu, '-')}.broto.json`, JSON.stringify(dados, null, 2))
}
