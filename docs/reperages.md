# Repérages

Les **repérages** sont des posts LinkedIn (missions publiées par des recruteurs, des ESN…)
envoyés par l'extension Chrome de `apps/extension`, et les offres des mails d'alerte
Free-Work. Ils attendent dans la page **Repérages**
qu'on en fasse une piste ou qu'on les écarte.

## D'où viennent-ils

L'extension lit les posts **au moment où ils s'affichent** dans LinkedIn : fil d'actualité,
recherche de posts, page d'un profil. Elle n'envoie aucune requête à LinkedIn et ne fait
défiler aucune page : rien ne la distingue d'une lecture normale.

Un post est **repéré** quand son texte contient un signal de mission (« mission », « freelance »,
« TJM »…) **et** une techno ou un poste recherché (« Angular », « tech lead »…). Les deux listes
et la règle (les deux, ou un seul mot suffit) se règlent dans les options de l'extension. La
comparaison ignore la casse et les accents, et porte sur des mots entiers : « TJM » ne trouve
pas « TJMs », « Angular » ne trouve pas « AngularJS ».

Un post repéré est encadré en bleu dans LinkedIn, avec les mots trouvés, et envoyé d'office
(option « Envoyer d'office ») : c'est le mode « je fais défiler, je trie après ». Chaque post,
repéré ou non, reçoit un bouton **« Ajouter aux repérages »** : le post est envoyé tout de suite,
marqué d'une étoile, et sa piste est créée (voir plus bas).

Un même post n'est enregistré qu'une fois. Revu plus tard, il est mis à jour (texte, date
« vu le ») ; un post écarté reste écarté, sauf s'il est ajouté avec le bouton.

## Alertes mail (Free-Work, LinkedIn)

Les mails d'alerte de Free-Work sont lus dans Gmail, toutes les heures, par un script Google
Apps Script (installation : [tools/gmail-alerts](../tools/gmail-alerts/README.md)). Chaque offre
du mail devient un repérage : intitulé, contrat, durée, TJM et lieu viennent tels quels du mail,
et les alertes qui l'ont trouvée (« Angular », « NestJS ») servent de mots-clés. Une offre
signalée par deux alertes, ou reçue deux fois, n'est enregistrée qu'une fois.

Le mail ne donne ni la société ni la description : pour chaque **nouvelle** offre, l'API ouvre
sa page publique sur Free-Work. La société vient du titre de la page (« YGL consulting — Offre
d'emploi … | Free-work ») ; télétravail, démarrage, compétences et description viennent du
texte de l'offre. Les infos du mail (contrat, TJM, durée, lieu) restent prioritaires. Une offre
expirée, ou une page illisible, garde les seules infos du mail ; la page est relue à la demande
(**Analyser**, **Créer la piste**) tant que la société manque.

### Offres d'emploi LinkedIn

Les mails d'offres d'emploi de LinkedIn (alertes emploi, « offres similaires ») sont lus de la
même façon : intitulé (sans « H/F »), société qui recrute, lieu et mode de travail (« Hybride »,
« Sur site » → 0 jour de télétravail, « À distance » → 5). Ni salaire ni description : LinkedIn
ne les met pas dans ses mails, et l'API n'ouvre pas les pages LinkedIn.

Pour une offre d'emploi, la société est l'**employeur** (entreprise de la piste), pas un
intermédiaire : **Créer la piste** fonctionne donc directement.

## Synthèse

À sa réception, chaque post est analysé pour en tirer : **intitulé**, **type de contrat**,
**lieu**, **TJM** ou **salaire** (CDI, CDD), **télétravail** (en jours par semaine quand le post le chiffre), **durée**,
**démarrage**, **technos**, **société** qui publie l'offre (l'intermédiaire), **client** s'il est
nommé, et **contact** (l'auteur, ses email et téléphone s'ils sont cités).

L'analyse se fait d'abord par des **règles** : lignes étiquetées (« 📍 Lieu : Lille »,
« TJM : 600-700 € »), formulations courantes (« 2 jours de télétravail par semaine »), technos
connues et tags déjà utilisés dans tes pistes. Elle est gratuite et instantanée.

Quand l'intitulé, le lieu, le TJM ou la société manquent, **Claude** complète l'analyse (si
`ANTHROPIC_API_KEY` est renseignée dans `apps/api/.env`) : d'office pour un post ajouté avec
le bouton, à la demande (bouton **Analyser**) pour les autres. Ses valeurs sont contrôlées
(TJM entre 150 et 3 000 €, télétravail de 0 à 5 jours…) et ne remplacent celles des règles
que s'il a trouvé quelque chose.

## Création de la piste

- **Post ajouté avec le bouton de l'extension** : la piste est créée aussitôt. Le bouton
  affiche « ✓ Piste créée ».
- **Post repéré au défilement** : il attend dans Repérages ; **Créer la piste** fait la même
  chose et ouvre la fiche.

La piste reprend l'intitulé, la plateforme, le contrat, le lieu, le télétravail, la durée, le
TJM, les technos (en tags) et le lien ; ses notes gardent le démarrage, le télétravail tel
qu'écrit et le texte du post. L'**intermédiaire** est la société de l'auteur, retrouvée par son
nom ou créée ; le **client**, s'il est nommé, devient l'entreprise. Le **contact** est retrouvé
dans le carnet par son profil LinkedIn ou son email, sinon créé. La piste va dans la campagne
en cours, à la première étape du pipeline.

Sans société identifiable, la piste n'est pas créée (une piste exige une entreprise ou un
intermédiaire) : le post reste dans Repérages, marqué « Piste non créée », et **Créer la
piste** ouvre le formulaire prérempli.

## Page Repérages

| Onglet | Contenu |
| --- | --- |
| **À trier** | Ni écartés ni transformés en piste. Les posts marqués d'une étoile d'abord. Le nombre s'affiche aussi dans le menu. |
| **Ajoutés** | Les posts à trier ajoutés avec le bouton de l'extension (piste non créée). |
| **En piste** | Posts dont une piste a été créée, avec le lien vers la piste. |
| **Écartés** | Posts écartés : on peut les remettre à trier ou les supprimer. |

## Jetons d'accès

L'extension s'identifie avec un **jeton d'accès** créé dans **Paramètres → Extension
navigateur**, un par navigateur. Le jeton n'est affiché qu'à sa création (seule son empreinte
est stockée) et peut être révoqué à tout moment.

Un jeton ne permet que d'envoyer des repérages (et de vérifier la connexion) : il ne donne
accès ni aux pistes, ni aux contacts, ni aux paramètres, et ne permet pas de créer d'autres
jetons. Côté API, seules les routes marquées `@TokenAccess()` l'acceptent.
