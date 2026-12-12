# Finances

Suivi de l'activité de freelance en **EURL à l'IS** (gérant majoritaire) : jours travaillés,
compte rendu d'activité, projection des revenus de l'année, impôt du foyer et surtout position
face au **plafond de ressources CAF**, pour toucher les allocations familiales au taux maximal.

Menu **Finances** : Synthèse, Calendrier, Missions, Paramètres. Les données sont propres à
chaque utilisateur.

L'**année** se choisit en haut du menu de gauche et vaut pour la synthèse, le calendrier, les missions et les paramètres. Elle
est gardée dans le navigateur d'une session à l'autre ; ouvrir le calendrier depuis un CRA passe
à l'année de ce CRA.

## Missions

Une mission relie un **client** (une entreprise du carnet) à un **TJM**, une date de début et,
si elle est connue, une date de fin. Le poste et le signataire chez le client sont repris sur le
CRA. Une entreprise cliente d'une mission ne peut pas être supprimée.

La page liste les missions qui couvrent au moins un jour de l'année choisie ; une nouvelle
mission commence par défaut aujourd'hui, ou le 1er janvier pour une autre année.

## Calendrier

Un jour ouvré (ni week-end ni férié) compris dans une mission compte **par défaut** comme une
journée travaillée. On ne saisit donc que les exceptions, d'un **clic par jour** : travaillé
(1) → **congé** (0) → **demi-journée** (½) → travaillé.

Les **week-ends et fériés** ne se travaillent pas : ils ne sont pas cliquables, et l'API refuse
d'y enregistrer une présence (une ancienne saisie sur ces jours est ignorée).

Chaque clic s'affiche tout de suite et s'enregistre dans l'ordre. Revenir à la valeur par
défaut efface la saisie ; un jour saisi à la main est en gras. Un jour hors mission n'est pas
cliquable : prolonger ou ajouter la mission.

En haut de la page, le total de l'année : jours travaillés et **jours de congé**, c'est-à-dire
les jours ouvrés de mission non travaillés (½ pour une demi-journée), fériés exclus.

Fériés, calculés pour chaque année : ceux de métropole (lundi de Pâques et Ascension compris),
hors Alsace-Moselle. Le **lundi de Pentecôte** est un jour ouvré : en freelance, la journée de
solidarité ne s'applique pas. Le client travaille, le jour est travaillé et facturé ; il ne
travaille pas, un clic le passe en congé.

Les jours passés (jusqu'à aujourd'hui) sont **faits**, les suivants **prévus** : la synthèse
compte les deux.

## Compte rendu d'activité (CRA)

Depuis une mission (icône document) : un mois, ses jours ouvrés de mission (et les jours
travaillés hors jours ouvrés), la présence, le total et les blocs de signature datés du dernier
jour du mois. Les jours se modifient dans le calendrier. **Imprimer / PDF** n'imprime que la
feuille (choisir « Enregistrer au format PDF » comme imprimante). Le montant HT est affiché à
l'écran, pas imprimé.

## Synthèse : calcul des revenus

Pour l'année choisie :

| Ligne | Calcul |
|---|---|
| Chiffre d'affaires HT | jours (faits + prévus) × TJM de la mission du jour |
| Marge | CA − charges de la société |
| Rémunération nette | marge ÷ (1 + taux de cotisations) : toute la marge est versée, ni IS ni dividendes ; en entreprise individuelle, le bénéfice déclaré |
| Cotisations sociales | marge − rémunération nette |
| Revenu du foyer | rémunération nette + revenus du conjoint |
| Revenu net imposable | revenu du foyer − abattement de 10 % sur les salaires − versements PER : la ligne « Revenu imposable » de l'avis d'impôt de l'année suivante |
| Impôt sur le revenu | voir ci-dessous |
| Allocations familiales | perçues dans l'année, d'après les ressources de N − 2 (voir [Plafond CAF](#plafond-caf)) |
| Revenu net | revenu du foyer − impôt + allocations familiales |

Les **charges** se saisissent hors TVA récupérable (l'EURL facture la TVA et récupère celle de
ses achats) : HT pour les factures avec TVA (Hiway, expert-comptable, matériel, logiciels),
montant payé pour l'assurance RC Pro, la mutuelle et la prévoyance, qui n'ont pas de TVA.

Le **taux de cotisations** est un paramètre annuel : cotisations du gérant divisées par sa
rémunération nette (46 % dans le simulateur Hiway 2026 : 28 765 € pour 62 532 €). Il se recale
chaque année ; le formulaire le calcule à partir des deux montants, pris :

- dans le [simulateur URSSAF pour dirigeant d'EURL](https://mon-entreprise.urssaf.fr/simulateurs/eurl)
  (gratuit, sans compte), option « Impôt sur les sociétés », avec une rémunération nette proche
  de celle prévue ;
- ou dans les comptes de l'exercice clôturé : rémunération du gérant (compte 644) et ses
  cotisations sociales personnelles (compte 646).

### Impôt

> **Année des revenus ≠ année de l'avis d'impôt.** Partout dans l'application, l'année est celle
> des **revenus**. L'impôt sur les revenus 2025 figure sur l'**avis d'impôt 2026** (reçu l'été
> 2026), calculé avec le barème « revenus 2025 ». Comparer la synthèse 2025 à l'avis 2025, c'est
> la comparer aux revenus 2024.

1. Abattement de 10 % sur chaque revenu (rémunération du gérant, revenus du conjoint), borné
   par le minimum et le maximum de l'année.
2. Déduction des versements PER, saisis par déclarant (toi en 6NS, le conjoint en 6NT). Sur
   l'avis d'impôt, c'est le **montant retenu** qui compte, pas le montant déclaré : la déduction
   est plafonnée pour chacun (« plafond épargne retraite » de l'avis), et l'application ne
   recalcule pas ce plafond. Pour l'année en cours, saisir les versements prévus dans cette
   limite.
3. Barème progressif par part, puis **plafonnement du quotient familial** : l'avantage des
   demi-parts au-delà du couple (ou de la personne seule) est limité.
4. **Décote** si l'impôt est faible.
5. **Réductions et crédits d'impôt** saisis dans le foyer (dons, frais de scolarité…), retirés
   sans rendre l'impôt négatif.

L'abattement est arrondi à l'euro, comme sur l'avis.

### Année en entreprise individuelle

Avant l'EURL, le revenu professionnel est un **bénéfice** (BNC ou BIC), sans abattement de 10 %.
Pour une telle année, le foyer passe en statut **Entreprise individuelle** et reçoit le
**bénéfice imposable** (montant retenu de l'avis). Il remplace la rémunération calculée d'après
le calendrier, pour l'impôt comme pour les ressources CAF (y compris les allocations perçues
deux ans plus tard) ; charges et taux de cotisations ne servent pas cette année-là : leurs
cartes sont marquées « Sans objet » dans les paramètres (sans saisie possible, une valeur déjà
saisie peut être supprimée) et aucune notification ne les réclame.

Exemple (revenus 2025, couple, 5 parts) : bénéfice 70 000 €, salaire du conjoint 20 000 €
(− 2 000 €), PER 10 000 €, soit 78 000 € imposables : 2 200 €, décote 487 €, 1 713 € ;
réductions 500 €, **1 213 €**.

Le simulateur Hiway 2026 n'applique pas la décote : pour 105 000 € de CA, il affiche 1 412 €
d'impôt, l'application 581 € (1 412 − décote de 831 €).

## Plafond CAF

Les allocations familiales d'une année dépendent des **ressources de deux ans avant** : les
revenus 2026 comptent pour les allocations 2028. La synthèse compare donc les ressources
projetées de l'année au plafond **de l'année des allocations**, ou à défaut au dernier plafond
connu (signalé ; il sera revalorisé, ce qui laisse une petite marge).

- **Ressources** : revenu net catégoriel du foyer, c'est-à-dire rémunération du gérant et
  revenus du conjoint **après l'abattement de 10 %**. Les versements PER ne sont **pas**
  déduits (ils ne réduisent que l'impôt). À vérifier une fois sur l'avis d'imposition ou
  l'attestation CAF.
- **Plafonds** : saisis pour 2 enfants, majorés par enfant au-delà ; le nombre d'enfants à
  charge est celui du foyer de l'année.
- **Marge** : chiffre d'affaires encore possible avant le premier plafond, et son équivalent en
  jours au TJM de la mission en cours (ou de la plus récente), par demi-journée. Négative :
  dépassement.
- **Montant** (facultatif, saisi avec les plafonds) : les allocations familiales mensuelles
  du foyer **au taux plein**, pour son nombre d'enfants (caf.fr ou attestation CAF). Entre les
  deux plafonds, elles sont divisées par 2, au-delà par 4. La synthèse affiche l'allocation
  selon la tranche des ressources projetées, et la perte annuelle si le premier plafond est
  franchi.
- **Complément dégressif** : juste au-dessus d'un plafond, la baisse est lissée. Le foyer touche
  le montant du palier précédent diminué d'un douzième du dépassement, sans descendre sous celui
  de son palier. Exemple pour 400 € à taux plein : 1 200 € au-dessus du premier plafond donnent
  400 − 100 = 300 € par mois au lieu de 200 €.

### Allocations perçues dans le revenu net

Les allocations de l'année N (non imposables) s'ajoutent au revenu net du foyer. Elles se
calculent avec les mêmes règles, sur les **ressources de N − 2** : rémunération du gérant
d'après le calendrier de N − 2, et revenus du conjoint du **foyer N − 2**, comparés aux plafonds
et au montant à taux plein de N, avec les enfants à charge du foyer de N.

Tant que le **foyer de N − 2** n'est pas saisi, la ligne affiche **N/A** et le revenu net est
calculé sans les allocations. Elle l'affiche aussi sans plafonds ni montant à taux plein. Si
l'activité de N − 2 n'est pas dans le calendrier (avant le passage en EURL par exemple), la
rémunération comptée pour cette année est nulle : le calcul suppose que le calendrier est complet.

## Paramètres annuels

Chaque valeur est enregistrée **par année**, et une année ne prend **que ses propres valeurs** :
rien n'est repris d'une autre année. Dans la synthèse, un bandeau liste les valeurs non saisies
et les montants qui en dépendent affichent **N/A** (sans charges ni taux de cotisations, la
rémunération et tout ce qui suit ne sont pas calculables).

Seule exception, les **barèmes officiels** (impôt, CAF) **pas encore publiés** : le barème des
revenus 2026 paraît début 2027, les plafonds CAF 2028 en janvier 2028. D'ici là, le plus récent
barème antérieur sert de provisoire (badge orange). Une fois l'année publiée (voir « Attendue à
partir du » ci-dessous), il faut la saisir : plus de reprise.

La page affiche les valeurs de **l'année choisie dans le menu** :

- valeur de l'année : **Modifier** ou supprimer ;
- barème repris faute de publication (badge « Reprise de 2025 ») : **Saisir 2026** ouvre le
  formulaire prérempli avec lui ;
- rien (badge « Non saisi ») : **Saisir** part de la valeur de l'année la plus proche, ou d'un
  formulaire vide.

Sous chaque carte, les autres années saisies permettent de passer de l'une à l'autre.

| Valeur | Année | Attendue à partir du | Source |
|---|---|---|---|
| Barème de l'impôt (tranches, quotient familial, décote, abattement) | des revenus | 15 février de l'année suivante | loi de finances |
| Allocations familiales (plafonds, montant au taux plein) | des allocations | 15 janvier | caf.fr, attestation |
| Taux de cotisations sociales | des revenus | 31 janvier | simulateur, comptes |
| Charges de la société | des revenus | 31 janvier | contrats, comptable |
| Foyer (conjoint, parts, enfants, PER) | des revenus | 31 janvier | fiches de paie, déclaration |

**Salaire du conjoint** : le **net imposable annuel**, c'est-à-dire le cumul « net imposable »
de la fiche de paie de décembre, ou le montant des salaires prérempli sur la déclaration de
revenus. Ni le brut (qui comprend les cotisations salariales), ni le net à payer (qui exclut la
CSG non déductible et la CRDS, imposables). L'abattement de 10 % est appliqué par l'application :
ne pas le retirer. En cours d'année, une estimation suffit (dernier cumul × 12 ÷ nombre de mois
écoulés), à corriger avec la fiche de décembre.

Au premier accès, l'application crée le barème des revenus 2024 et les charges et le taux de
cotisations du simulateur Hiway 2026 ; plafonds et montants CAF sont à saisir.

## Notifications

Une fois les finances utilisées, la cloche signale :

- **À mettre à jour** : une valeur annuelle ou le foyer de l'année attendue n'est pas saisi ;
- **Plafond CAF** : ressources projetées de l'année en cours à 90 % du premier plafond ou plus ;
- **Plafond CAF dépassé** : au-dessus du premier plafond, avec le nombre de jours de trop.

Elles disparaissent d'elles-mêmes quand la valeur est saisie ou que la projection repasse sous le
seuil ; le message du plafond suit la projection.
