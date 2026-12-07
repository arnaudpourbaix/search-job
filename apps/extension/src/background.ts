/*
 * Service worker : reçoit les posts du script de contenu, les regroupe et les envoie
 * à l'API avec le jeton d'accès. Il garde aussi le compteur affiché sur l'icône.
 */
// Fourni par le service worker (la lib « WebWorker » entrerait en conflit avec « DOM »).
declare function importScripts(...urls: string[]): void
importScripts('shared.js')

{
  /** Délai de regroupement des posts repérés au défilement. */
  const FLUSH_DELAY = 4000
  /** Taille maximale d'un envoi (limite de l'API). */
  const BATCH_SIZE = 20
  const QUEUE_KEY = 'queue'

  let flushTimer: ReturnType<typeof setTimeout> | undefined

  /** File d'attente gardée en session : le service worker peut s'arrêter à tout moment. */
  const readQueue = async () =>
    ((await chrome.storage.session.get(QUEUE_KEY))[QUEUE_KEY] as CapturedPost[] | undefined) ?? []
  const writeQueue = (queue: CapturedPost[]) => chrome.storage.session.set({ [QUEUE_KEY]: queue })

  async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
    const settings = await loadSettings()
    if (!settings.token) throw new Error("Jeton manquant : renseigne-le dans les options de l'extension")
    return fetch(`${siteUrl(settings)}/api${path}`, {
      ...init,
      headers: {
        ...init.headers,
        Authorization: `Bearer ${settings.token}`,
        'Content-Type': 'application/json',
      },
    })
  }

  async function errorOf(res: Response): Promise<string> {
    if (res.status === 401) return 'Jeton refusé (révoqué ou mal copié)'
    try {
      const body = (await res.json()) as { message?: string | string[] }
      if (body.message) return Array.isArray(body.message) ? body.message.join('\n') : body.message
    } catch {
      // corps non JSON
    }
    return `Erreur ${res.status}`
  }

  async function send(posts: CapturedPost[]): Promise<ExtensionResponse> {
    let created = 0
    let updated = 0
    const promoted: PromoteResult[] = []
    for (let i = 0; i < posts.length; i += BATCH_SIZE) {
      const res = await apiFetch('/captures', {
        method: 'POST',
        body: JSON.stringify({ posts: posts.slice(i, i + BATCH_SIZE) }),
      })
      if (!res.ok) return { ok: false, error: await errorOf(res) }
      const result = (await res.json()) as {
        created: number
        updated: number
        promoted?: PromoteResult[]
      }
      created += result.created
      updated += result.updated
      promoted.push(...(result.promoted ?? []))
    }
    if (created) await addToBadge(created)
    return { ok: true, created, updated, promoted }
  }

  /** Nombre de nouveaux repérages depuis le lancement du navigateur. */
  async function addToBadge(n: number) {
    const { badge = 0 } = (await chrome.storage.session.get('badge')) as { badge?: number }
    const total = badge + n
    await chrome.storage.session.set({ badge: total })
    await chrome.action.setBadgeBackgroundColor({ color: '#228be6' })
    await chrome.action.setBadgeText({ text: total > 99 ? '99+' : String(total) })
  }

  async function flush() {
    flushTimer = undefined
    const queue = await readQueue()
    if (!queue.length) return
    await writeQueue([])
    try {
      const result = await send(queue)
      // Échec (réseau, jeton) : on garde les posts pour le prochain envoi.
      if (!result.ok) await writeQueue([...(await readQueue()), ...queue])
    } catch {
      await writeQueue([...(await readQueue()), ...queue])
    }
  }

  async function enqueue(posts: CapturedPost[]) {
    const queue = await readQueue()
    // Un même post n'est envoyé qu'une fois par lot (le fil le réaffiche souvent).
    const known = new Set(queue.map((p) => p.externalId))
    const next = [...queue, ...posts.filter((p) => !known.has(p.externalId))]
    await writeQueue(next)
    if (next.length >= BATCH_SIZE) {
      clearTimeout(flushTimer)
      await flush()
    } else {
      flushTimer ??= setTimeout(() => void flush(), FLUSH_DELAY)
    }
  }

  async function handle(message: ExtensionMessage): Promise<ExtensionResponse> {
    try {
      switch (message.type) {
        case 'capture':
          if (message.immediate) return await send(message.posts)
          await enqueue(message.posts)
          return { ok: true }
        case 'test': {
          const res = await apiFetch('/auth/me')
          if (!res.ok) return { ok: false, error: await errorOf(res) }
          const me = (await res.json()) as { email: string }
          return { ok: true, email: me.email }
        }
      }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }

  chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
    void handle(message).then(sendResponse)
    return true // réponse asynchrone
  })

  // Clic sur l'icône : ouvre les repérages dans Job Search et remet le compteur à zéro.
  chrome.action.onClicked.addListener(() => {
    void (async () => {
      const settings = await loadSettings()
      await chrome.storage.session.set({ badge: 0 })
      await chrome.action.setBadgeText({ text: '' })
      await chrome.tabs.create({ url: `${siteUrl(settings)}/reperages` })
    })()
  })

  // Posts restés en attente à l'arrêt précédent du service worker.
  chrome.runtime.onStartup.addListener(() => void flush())
}
