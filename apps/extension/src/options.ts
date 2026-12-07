/* Page d'options : adresse du site, jeton d'accès et mots-clés du repérage. */
{
  const field = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const apiUrl = field<HTMLInputElement>('apiUrl')
  const token = field<HTMLInputElement>('token')
  const signals = field<HTMLTextAreaElement>('signals')
  const techs = field<HTMLTextAreaElement>('techs')
  const requireBoth = field<HTMLInputElement>('requireBoth')
  const autoSend = field<HTMLInputElement>('autoSend')
  const status = field<HTMLSpanElement>('status')

  const lines = (text: string) =>
    text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)

  function show(message: string, ok: boolean) {
    status.textContent = message
    status.className = ok ? 'ok' : 'error'
  }

  function read(): ExtensionSettings {
    return {
      apiUrl: apiUrl.value.trim(),
      token: token.value.trim(),
      signals: lines(signals.value),
      techs: lines(techs.value),
      requireBoth: requireBoth.checked,
      autoSend: autoSend.checked,
    }
  }

  /**
   * Le site doit figurer dans les permissions de l'extension : le site déployé et
   * localhost:5173 y sont d'office, une autre adresse est demandée à l'enregistrement.
   */
  async function ensurePermission(url: string): Promise<boolean> {
    const origins = [`${new URL(url).origin}/*`]
    if (await chrome.permissions.contains({ origins })) return true
    return chrome.permissions.request({ origins })
  }

  async function save(): Promise<boolean> {
    const next = read()
    try {
      const url = new URL(next.apiUrl)
      if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
        show("L'adresse du site doit être en https (sauf localhost)", false)
        return false
      }
    } catch {
      show('Adresse du site invalide', false)
      return false
    }
    if (!(await ensurePermission(next.apiUrl))) {
      show("Accès au site refusé : l'extension ne pourra pas envoyer les repérages", false)
      return false
    }
    await saveSettings(next)
    show('Réglages enregistrés', true)
    return true
  }

  async function test() {
    if (!(await save())) return
    show('Test en cours…', true)
    const message: ExtensionMessage = { type: 'test' }
    const result = (await chrome.runtime.sendMessage(message)) as ExtensionResponse
    if (result.ok) show(`Connecté en tant que ${result.email}`, true)
    else show(result.error, false)
  }

  void loadSettings().then((s) => {
    apiUrl.value = s.apiUrl
    token.value = s.token
    signals.value = s.signals.join('\n')
    techs.value = s.techs.join('\n')
    requireBoth.checked = s.requireBoth
    autoSend.checked = s.autoSend
  })

  field('save').addEventListener('click', () => void save())
  field('test').addEventListener('click', () => void test())
}
