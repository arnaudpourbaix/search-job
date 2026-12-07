# Extension Chrome « Job Search – Repérages LinkedIn »

Repère les missions dans le fil LinkedIn pendant qu'on le parcourt et les envoie dans la page
**Repérages** de Job Search. Fonctionnement côté utilisateur : [docs/reperages.md](../../docs/reperages.md).

## Installation (mode développeur)

```bash
npm install                  # à la racine du dépôt
npm run build -w extension   # compile src/*.ts dans dist/ (ou `watch`)
```

1. Chrome → `chrome://extensions` → activer le **mode développeur**.
2. **Charger l'extension non empaquetée** → choisir le dossier `apps/extension`.
3. Dans Job Search : **Paramètres → Extension navigateur** → créer un jeton.
4. Options de l'extension (clic droit sur l'icône → Options) : adresse du site, jeton, puis
   **Tester la connexion**.

Après une modification : `npm run build -w extension`, puis le bouton ⟳ de l'extension dans
`chrome://extensions` et un rechargement de l'onglet LinkedIn.

## Fonctionnement

| Fichier | Rôle |
| --- | --- |
| `src/shared.ts` | Types, réglages par défaut, repérage par mots-clés. Chargé avant les autres scripts. |
| `src/content.ts` | Script de contenu LinkedIn : `MutationObserver`, lecture des posts affichés, surlignage, bouton « Ajouter aux repérages ». |
| `src/background.ts` | Service worker : regroupe les posts, les envoie à `POST /api/captures` avec le jeton, compteur sur l'icône. Clic sur l'icône : ouvre les repérages. |
| `src/options.ts` | Page d'options (`options.html`). |

Pas de bundler : `tsc` compile chaque fichier en script classique (les scripts de contenu MV3
ne peuvent pas être des modules ES). `shared.ts` expose des globales ; chaque autre fichier
enferme son code dans un bloc `{ … }`.

Le jeton est envoyé dans l'en-tête `Authorization: Bearer …` depuis le service worker, qui
n'est pas soumis à CORS pour les sites de `host_permissions` : l'API n'a pas besoin d'activer
CORS. Le site déployé et `http://localhost:5173` y figurent ; une autre adresse est demandée
à l'enregistrement des options.

**Sélecteurs LinkedIn** : en tête de `src/content.ts`. Depuis fin 2026, LinkedIn obfusque ses
classes et n'expose plus l'URN des posts ; l'extension s'appuie sur
`[data-testid="expandable-text-box"]` (texte), le `div[componentkey]` qui contient le titre
`<h2>` du post, et les liens `/in/…` (auteur). Sans URN, un post est identifié par une
empreinte de l'auteur et du début du texte, et son lien est le premier lien externe du post
(annonce Free-Work…) ou, à défaut, l'activité récente de l'auteur. Si plus rien n'est repéré,
inspecter un post et revoir ces points d'appui.
