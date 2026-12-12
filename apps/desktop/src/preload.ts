/**
 * A ponte entre a página do broto e o app de computador. A página não ganha acesso ao Node: só
 * o número do ícone e a seção "Este computador" (permissões, alcance, cópias, máquinas), cada
 * pedido passando pelo processo principal, que confere o que chega.
 */
import { contextBridge, ipcRenderer } from 'electron'

const pede =
  (canal: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(`broto:pc:${canal}`, ...args)

contextBridge.exposeInMainWorld('brotoApp', {
  plataforma: process.platform,
  marca: (n: number) => ipcRenderer.send('broto:marca', n),
  entradaLocal: {
    bilhete: pede('entrada-local-bilhete') as () => Promise<string | null>,
  },
  computador: {
    estado: pede('estado'),
    ouve: (f: () => void) => {
      const h = () => f()
      ipcRenderer.on('broto:pc:mudou', h)
      return () => ipcRenderer.removeListener('broto:pc:mudou', h)
    },
    pedePermissao: pede('permissao'),
    abreAjustesDoSistema: pede('ajustes-sistema'),
    muda: pede('muda'),
    alcance: pede('alcance'),
    copiaAgora: pede('copia'),
    restaura: pede('restaura'),
    escolheOutraPasta: pede('outra-pasta'),
    procuraAtualizacao: pede('procura-atualizacao'),
    atualizaAgora: pede('atualiza'),
    tentaAtualizacaoDeNovo: pede('tenta-de-novo'),
    reinicia: pede('reinicia'),
    ligaMaquina: pede('liga-maquina'),
    esqueceMaquina: pede('esquece-maquina'),
    paraTodas: pede('para-todas'),
    trocaModo: pede('troca-modo'),
    abre: pede('abre'),
  },
})

window.addEventListener('DOMContentLoaded', () => {
  document.documentElement.dataset.app = process.platform === 'darwin' ? 'mac' : 'desktop'
})
