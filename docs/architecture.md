# Architecture

## Du premier chargement à l’écran

[index.html](../index.html) redirige vers [mon-patrimoine.html](../mon-patrimoine.html). Cette page définit la structure de l’interface et charge les scripts classiques dans l’ordre de leurs dépendances. Par exemple, le registre `SCREEN_BIND` doit exister lorsqu’un écran y inscrit ses gestionnaires d’événements.

Le dernier script, [mon-patrimoine.js](../mon-patrimoine.js), initialise l’état partagé `S`, charge les données du navigateur et applique les préférences. `S` réunit les comptes, la devise, l’écran actif et des caches temporaires. Seule une partie de cet état est persistée. Pour connaître le format des comptes et des préférences, lire [le code de stockage](../js/core/storage.js). Pour savoir ce qui est transféré lors d’un export, lire [le code de sauvegarde](../js/features/backup.js).

## Où chercher

| Question | Point d’entrée |
| --- | --- |
| Où se trouve le texte d’un écran ou le comportement d’un bouton ? | [Écrans](../js/screens), [modales](../js/modals) et [structure HTML](../mon-patrimoine.html) |
| Où changer une règle ou une formule ? | [Fonctionnalités](../js/features) et [calculs communs](../utils.js) |
| Où sont lus les cours et les fichiers CSV ? | [Services](../js/services). Le [proxy Cloudflare](../proxy-worker.js) traite certaines requêtes externes. |
| Où se trouvent les exemples du premier lancement ? | [Données de démonstration](../js/data/demo.js) |
| Comment une version reste-t-elle utilisable hors ligne ? | Le [service worker du navigateur](../sw.js) précache les fichiers de l’application. La [gestion des mises à jour](../js/core/app-update.js) vérifie la version disponible. |

## Un exemple à suivre : modifier un crédit

Pour changer l’arrondi d’une échéance, commencer par `loanSchedule`. La fonction reçoit le prêt et les dates, puis retourne l’échéancier. Elle est partagée par les crédits immobiliers et les autres emprunts. Un changement à cet endroit atteint les deux parcours. [Calcul de l’échéancier](../js/features/loan-calc.js) · [Tests de calcul](../tests/features/loan-calc.test.js)

Pour changer les champs acceptés à la saisie, suivre `creditFormError` et `creditValid`. Pour déplacer le bouton ou changer son libellé, partir de l’écran. Cette répartition permet de modifier la présentation tout en conservant le même calcul. [Validation et stockage des crédits](../js/features/credits.js) · [Écran des crédits](../js/screens/credits.js)
