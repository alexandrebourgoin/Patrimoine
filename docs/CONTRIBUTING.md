# Contribuer

## Décrire le changement

Partir d’un exemple qu’un collègue peut rejouer. Indiquer l’écran, les données fictives de départ, l’action et le résultat attendu. Pour un écart de calcul, donner les montants et la date. Pour un problème de sauvegarde, préciser ce qui doit être retrouvé après rechargement.

Avec un assistant en **mode chat**, joindre les fichiers du parcours et le test correspondant. Demander un diff ciblé, puis l’appliquer sur la révision qui a servi de point de départ. En **mode code**, lui faire retrouver lui-même les appels et les tests dans le dépôt. Dans les deux cas, la transmission au collègue peut tenir en trois lignes :

```text
Changement attendu et exemple :
Fichiers modifiés et raison :
Vérification effectuée et résultat :
```

Pour illustrer une demande, utiliser les comptes de démonstration ou un petit jeu fictif. Un export réel peut contenir les avoirs et les opérations de son propriétaire.

## Vérifier selon le type de changement

| Changement | Vérification |
| --- | --- |
| Calcul partagé | Ajouter le cas chiffré au test de la fonctionnalité. Examiner les écrans qui consomment le résultat. |
| Persistance ou import | Tester avec un stockage vide, un enregistrement de l’ancien format et une entrée illisible. Vérifier le contenu effectivement conservé après l’opération. |
| Écran ou modale | Rejouer le parcours en mode démo, y compris la fermeture et le retour à l’écran précédent. |
| Suppression d’une donnée saisie | Toujours passer par `openConfirm` : le message dit ce qui est supprimé et la conséquence, le bouton nomme l’action (« Supprimer l’ordre »). Seule une ligne ajoutée dans un formulaire pas encore enregistré se retire sans question. Vider un champ n’est pas une suppression. |
| Bouton qui ferme une fenêtre de saisie | Sans enregistrer, il passe par la confirmation « Abandonner la saisie ? » : son identifiant finit par `-close` ou figure dans `DG_CLOSE` ([dirty-guard.ts](../src/js/core/dirty-guard.ts)). |
| Nouveau script livré au navigateur | L’ajouter dans l’ordre requis au [HTML](../src/mon-patrimoine.html). Vite regroupe ces scripts et génère la liste des fichiers à précacher. Le [test de build](../tests/build/pwa.test.js) vérifie le site produit. |

Exécuter le test ciblé pendant le travail, puis `npm test` avant de livrer. Pour publier une nouvelle version, modifier [version.ts](../src/version.ts). Chaque build reçoit un cache identifié par son contenu. Pour annoncer un changement aux utilisateurs, renseigner la même version dans [le journal des nouveautés](../src/js/data/changelog.ts).
