/*
 * Script de contenu LinkedIn. Il lit les posts au moment où ils s'affichent (fil,
 * recherche de posts, page d'un profil) : aucune requête vers LinkedIn, rien qui
 * ne se distingue d'un défilement normal. Les posts qui correspondent aux mots-clés
 * sont surlignés et envoyés au service worker ; chaque post reçoit un bouton
 * « Ajouter aux repérages ».
 *
 * Les sélecteurs dépendent du HTML de LinkedIn, qui change sans prévenir : ils sont
 * regroupés ci-dessous, avec des solutions de repli.
 */
{
  const SOURCE = 'LinkedIn'

  /*
   * HTML de LinkedIn (déc. 2026) : classes obfusquées, plus de data-urn. Points d'appui :
   * - le texte : [data-testid="expandable-text-box"] ;
   * - le post : le div[componentkey] qui contient le titre accessible <h2> « Post du fil
   *   d'actualité » ;
   * - l'auteur : les liens /in/… ou /company/… de l'en-tête.
   * Les anciens sélecteurs (data-urn) restent en repli.
   */
  const TEXT_SELECTOR = '[data-testid="expandable-text-box"]'
  const LEGACY_POST_SELECTOR = [
    'div[data-urn^="urn:li:activity:"]',
    'div[data-id^="urn:li:activity:"]',
    'div[data-urn^="urn:li:ugcPost:"]',
  ].join(',')
  const LEGACY_TEXT_SELECTOR = '.update-components-text, .feed-shared-update-v2__description'
  const PROFILE_LINK = 'a[href*="linkedin.com/in/"], a[href*="linkedin.com/company/"]'
  /** Ancienneté du post (« 1 j », « 3 h », « 2 sem. ») : pas le titre de l'auteur. */
  const AGE = /^\d+\s*(s|min|h|j|sem|mois|an|d|w|mo|y)\b/i

  /** Attribut posé sur un post déjà traité. */
  const DONE = 'data-sjx'
  /** Texte gardé d'un post (limite de l'API). */
  const MAX_TEXT = 6000

  let settings: ExtensionSettings = DEFAULT_SETTINGS

  /** Messages visibles dans la console de la page (filtre « Job Search »). */
  const log = (...args: unknown[]) => console.log('[Job Search]', ...args)

  const clean = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim() || null

  /** Posts affichés, chacun avec son bloc de texte. */
  function findPosts(): { post: Element; textBox: Element }[] {
    const found = new Map<Element, Element>()
    for (const textBox of document.querySelectorAll(TEXT_SELECTOR)) {
      const post =
        textBox.closest('div[componentkey]:has(> h2)') ?? textBox.closest(LEGACY_POST_SELECTOR)
      // Repartage : le texte imbriqué appartient au même post, on garde le premier.
      if (post && !found.has(post)) found.set(post, textBox)
    }
    for (const post of document.querySelectorAll(LEGACY_POST_SELECTOR)) {
      const textBox = post.querySelector(LEGACY_TEXT_SELECTOR)
      if (textBox && !found.has(post) && !post.parentElement?.closest(LEGACY_POST_SELECTOR)) {
        found.set(post, textBox)
      }
    }
    return [...found].map(([post, textBox]) => ({ post, textBox }))
  }

  /** Texte du post, sans le bouton « … plus ». */
  function postText(textBox: Element): string | null {
    const copy = textBox.cloneNode(true) as HTMLElement
    copy.querySelectorAll('button').forEach((b) => b.remove())
    // <br> → retour à la ligne (innerText n'est pas fiable sur un nœud détaché).
    copy.querySelectorAll('br').forEach((br) => br.replaceWith('\n'))
    const text = copy.textContent
      ?.split('\n')
      .map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    return text || null
  }

  /** Adresse sans paramètres de suivi ; les liens « safety/go » sont décodés. */
  function cleanUrl(href: string | null | undefined): string | null {
    if (!href) return null
    try {
      let url = new URL(href, location.origin)
      const target = url.pathname.startsWith('/safety/go') && url.searchParams.get('url')
      if (target) return url.protocol === 'https:' ? new URL(target).toString() : null
      url = new URL(url.origin + url.pathname)
      return url.protocol === 'https:' ? url.toString() : null
    } catch {
      return null
    }
  }

  /** Auteur : lien de profil, nom (1er paragraphe du lien) et titre (hors liens). */
  function authorOf(post: Element, textBox: Element) {
    const links = [...post.querySelectorAll(PROFILE_LINK)].filter(
      (a) => !textBox.contains(a),
    )
    const named = links.find((a) => clean(a.querySelector('p')?.textContent))
    const name = clean(named?.querySelector('p')?.textContent)
    let title: string | null = null
    for (const p of post.querySelectorAll('p')) {
      // Uniquement l'en-tête, avant le texte du post.
      if (p === textBox || p.contains(textBox) || textBox.contains(p)) break
      if (!(p.compareDocumentPosition(textBox) & Node.DOCUMENT_POSITION_FOLLOWING)) break
      if (p.closest('a') || p.querySelector('a')) continue
      const text = clean(p.textContent)
      if (text && !AGE.test(text) && text !== name) {
        title = text
        break
      }
    }
    return { name, title, url: cleanUrl(links[0]?.getAttribute('href')) }
  }

  /** Empreinte stable d'un post sans identifiant LinkedIn : auteur + début du texte. */
  function fingerprint(author: string | null, text: string): string {
    const input = `${author ?? ''}|${normalizeText(text).slice(0, 300)}`
    let h1 = 0x811c9dc5
    let h2 = 0x01000193
    for (let i = 0; i < input.length; i++) {
      const c = input.charCodeAt(i)
      h1 = Math.imul(h1 ^ c, 0x01000193)
      h2 = Math.imul(h2 ^ c, 0x5bd1e995)
    }
    return `sjx:${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`
  }

  /**
   * Lien du post. LinkedIn n'en affiche plus : URN si présent, sinon le lien externe
   * du post (annonce Free-Work…), sinon l'activité récente de l'auteur.
   */
  function linkOf(
    post: Element,
    textBox: Element,
    authorUrl: string | null,
  ): { urn: string | null; url: string | null } {
    const urn =
      post.getAttribute('data-urn') ??
      post.getAttribute('data-id') ??
      post.innerHTML.match(/urn:li:(?:activity|ugcPost|share):\d+/)?.[0] ??
      null
    if (urn) return { urn, url: `https://www.linkedin.com/feed/update/${urn}/` }
    // Liens du corps (texte et aperçu qui suit), pas ceux de l'en-tête (site de l'auteur).
    const body = (a: Element) =>
      textBox.contains(a) || !!(textBox.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)
    const external = [...post.querySelectorAll('a[href*="/safety/go"]')]
      .filter(body)
      .map((a) => cleanUrl(a.getAttribute('href')))
      .filter((u): u is string => !!u)
    const url =
      external.find((u) => !u.startsWith('https://lnkd.in/')) ??
      external[0] ??
      (authorUrl?.includes('/in/') ? `${authorUrl.replace(/\/$/, '')}/recent-activity/all/` : authorUrl)
    return { urn: null, url }
  }

  /** Données du post, ou null s'il manque le texte ou un lien. */
  function extract(
    post: Element,
    textBox: Element,
    keywords: string[],
    starred: boolean,
  ): CapturedPost | null {
    const text = postText(textBox)
    if (!text) return null
    const author = authorOf(post, textBox)
    const { urn, url } = linkOf(post, textBox, author.url)
    if (!url) return null
    return {
      source: SOURCE,
      externalId: urn ?? fingerprint(author.url ?? author.name, text),
      url,
      author: author.name,
      authorTitle: author.title,
      authorUrl: author.url,
      text: text.slice(0, MAX_TEXT),
      keywords,
      starred,
    }
  }

  function send(posts: CapturedPost[], immediate = false): Promise<ExtensionResponse> {
    const message: ExtensionMessage = { type: 'capture', posts, immediate }
    return chrome.runtime.sendMessage(message)
  }

  /** Barre ajoutée en haut du post : mots-clés trouvés et bouton d'ajout. */
  function decorate(post: Element, textBox: Element, keywords: string[] | null) {
    const bar = document.createElement('div')
    bar.className = 'sjx-bar'

    if (keywords) {
      post.classList.add('sjx-match')
      const tag = document.createElement('span')
      tag.className = 'sjx-tag'
      tag.textContent = `🎯 ${keywords.join(' · ')}`
      bar.append(tag)
    }

    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'sjx-add'
    button.textContent = '＋ Ajouter aux repérages'
    button.addEventListener('click', (event) => {
      event.stopPropagation()
      void add(post, textBox, button, keywords ?? [])
    })
    bar.append(button)
    post.prepend(bar)
  }

  async function add(
    post: Element,
    textBox: Element,
    button: HTMLButtonElement,
    keywords: string[],
  ) {
    const data = extract(post, textBox, keywords, true)
    if (!data) {
      button.textContent = '⚠ Texte du post introuvable'
      return
    }
    button.disabled = true
    button.textContent = 'Envoi et création de la piste…'
    const result = await send([data], true).catch(
      (e: unknown): ExtensionResponse => ({ ok: false, error: String(e) }),
    )
    if (result.ok) {
      const promoted = result.promoted?.find((p) => p.externalId === data.externalId)
      button.classList.add('sjx-done')
      if (promoted?.opportunityId) {
        button.textContent = '✓ Piste créée'
      } else if (promoted?.error) {
        button.textContent = '✓ Dans les repérages — piste à compléter'
        button.title = promoted.error
      } else {
        button.textContent = '✓ Dans les repérages'
      }
    } else {
      button.disabled = false
      button.textContent = `⚠ ${result.error} — réessayer`
    }
  }

  function scan() {
    try {
      scanPosts()
    } catch (e) {
      console.error('[Job Search] erreur pendant la lecture des posts', e)
    }
  }

  function scanPosts() {
    const found: CapturedPost[] = []
    const posts = findPosts()
    let fresh = 0
    for (const { post, textBox } of posts) {
      if (post.hasAttribute(DONE)) continue
      const text = postText(textBox)
      if (!text || text.length < 40) continue // pas encore rendu : repris au prochain passage
      post.setAttribute(DONE, '')
      fresh++
      const keywords = matchKeywords(text, settings)
      const data = keywords && settings.autoSend ? extract(post, textBox, keywords, false) : null
      if (data) found.push(data)
      decorate(post, textBox, keywords)
    }
    if (fresh) log(`${fresh} nouveau(x) post(s), ${found.length} repéré(s) sur ${posts.length} affichés`)
    if (found.length) {
      void send(found).then(
        (r) => !r.ok && console.warn('[Job Search] envoi refusé :', r.error),
        (e: unknown) => console.warn('[Job Search] envoi impossible :', e),
      )
    }
  }

  let scheduled: ReturnType<typeof setTimeout> | undefined
  /** Le fil se charge par morceaux : un passage au plus toutes les 500 ms. */
  function schedule() {
    scheduled ??= setTimeout(() => {
      scheduled = undefined
      scan()
    }, 500)
  }

  log(`v${chrome.runtime.getManifest().version} chargée, lecture des réglages…`)
  /** Réglages, ou ceux par défaut s'ils ne répondent pas en 3 s. */
  const settingsOrTimeout = Promise.race([
    loadSettings(),
    new Promise<ExtensionSettings>((_, reject) =>
      setTimeout(() => reject(new Error('pas de réponse du stockage en 3 s')), 3000),
    ),
  ])

  void settingsOrTimeout
    .catch((e: unknown) => {
      // Réglages illisibles : on continue avec les valeurs par défaut.
      console.error('[Job Search] réglages illisibles, valeurs par défaut utilisées :', e)
      return DEFAULT_SETTINGS
    })
    .then((loaded) => {
      settings = loaded
      log('active sur', location.href)
      new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true })
      schedule()
    })

  // Réglages modifiés dans les options : appliqués aux posts suivants.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.settings) {
      settings = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue as Partial<ExtensionSettings>) }
    }
  })
}
