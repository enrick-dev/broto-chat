/**
 * Variáveis de ambiente que o comando de um agente pode herdar. Lista permitida: o que não
 * está aqui (BROTO_SECRET, APP_TOKEN, SMTP_URL, chaves de IA, tokens) nunca chega ao comando.
 */
const PERMITIDAS = new Set([
  'PATH',
  'HOME',
  'USER',
  'LOGNAME',
  'SHELL',
  'LANG',
  'LANGUAGE',
  'TERM',
  'TZ',
  'TMPDIR',
  'PWD',
  'DISPLAY',
  'XAUTHORITY',
  'XDG_RUNTIME_DIR',
  'XDG_SESSION_TYPE',
  // Windows
  'SYSTEMROOT',
  'WINDIR',
  'COMSPEC',
  'PATHEXT',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'PROGRAMDATA',
  'HOMEDRIVE',
  'HOMEPATH',
])

/** Só as variáveis seguras de `origem`; `LC_*` (idioma e formatos) também passam. */
export function ambienteSeguro(origem: Record<string, string | undefined>): Record<string, string> {
  const saida: Record<string, string> = {}
  for (const [k, v] of Object.entries(origem)) {
    if (v === undefined) continue
    if (PERMITIDAS.has(k.toUpperCase()) || k.startsWith('LC_')) saida[k] = v
  }
  return saida
}
