/**
 * A ponte entre a página do broto e o app de Mac. A página não ganha acesso ao Node: só marca
 * que está no app (para a barra de título se ajustar) e manda o número do Dock.
 */
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('brotoApp', {
  plataforma: process.platform,
  marca: (n: number) => ipcRenderer.send('broto:marca', n),
})

window.addEventListener('DOMContentLoaded', () => {
  document.documentElement.dataset.app = process.platform === 'darwin' ? 'mac' : 'desktop'
})
