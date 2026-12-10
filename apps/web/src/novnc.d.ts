declare module '@novnc/novnc' {
  /** O cliente VNC do noVNC (MPL-2.0); só o que usamos. */
  export default class RFB extends EventTarget {
    constructor(alvo: HTMLElement, url: string, opcoes?: { shared?: boolean; wsProtocols?: string[] })
    viewOnly: boolean
    scaleViewport: boolean
    resizeSession: boolean
    clipViewport: boolean
    focusOnClick: boolean
    background: string
    disconnect(): void
    focus(): void
  }
}
