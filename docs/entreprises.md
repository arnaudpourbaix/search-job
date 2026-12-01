# Entreprises

Page **Entreprises** : clients (là où l'on travaillerait) et intermédiaires (ESN, cabinets,
sociétés de portage, apporteurs d'affaires). Une même entreprise peut jouer les deux rôles.

Une entreprise a un **nom** (unique, casse ignorée), une **adresse**, un **type d'intermédiaire**
et des **notes**, facultatifs. La recherche de la page porte sur ces quatre champs. Sur la page,
l'adresse est un lien Google Maps, avec un lien d'itinéraire comme pour le lieu d'une piste (voir
[Pistes](pistes.md#lieu-et-itinéraire)).

## Choisir ou ajouter une entreprise

Sur une piste ou un contact, l'entreprise se **choisit dans la liste** (pas de saisie libre). Le
bouton **« + »** ouvre la fiche de création par-dessus le formulaire en cours, avec le nom tapé ;
le crayon modifie l'entreprise choisie. L'entreprise ajoutée est sélectionnée d'office.

Échap ferme la fiche entreprise, mais pas le formulaire de piste ou de contact en dessous.

## Type d'intermédiaire

Le type (apporteur d'affaires, société de portage, cabinet de recrutement…) appartient à
l'**entreprise** : il vaut pour toutes ses pistes. Vide pour un client final. Les valeurs se
règlent dans **Paramètres → Types d'intermédiaire**.

Dans le champ « Intermédiaire » d'une piste, les entreprises ayant un type, ou déjà intermédiaires
d'une piste, sont proposées en premier.

Jusqu'au 01/12/2026, le type était saisi sur chaque piste. Chaque intermédiaire a repris le type
le plus utilisé sur ses pistes (à égalité, le plus récent).

## Adresse et lieu d'une piste

L'adresse sert à **préremplir le lieu** d'une piste. Dans le formulaire d'une piste, choisir
dans le champ « Entreprise » une entreprise qui a une adresse copie cette adresse dans
« Lieu » :

- si le lieu est vide ;
- ou s'il contenait l'adresse de l'entreprise choisie juste avant (on a changé d'entreprise).

Un lieu saisi à la main n'est jamais écrasé. Le lieu reste ensuite propre à la piste : modifier
l'adresse de l'entreprise ne change pas le lieu des pistes existantes.

Seule l'entreprise « client » préremplit le lieu, pas l'intermédiaire, puisque le lieu est
celui où l'on travaillerait.
