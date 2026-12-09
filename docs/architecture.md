# Architecture

## Du premier chargement à l’écran

[index.html](../src/index.html) redirige vers [mon-patrimoine.html](../src/mon-patrimoine.html). Cette page définit la structure de l’interface et charge les scripts classiques dans l’ordre de leurs dépendances. Vite les regroupe dans ce même ordre pour la publication. Par exemple, le registre `SCREEN_BIND` doit exister lorsqu’un écran y inscrit ses gestionnaires d’événements.

Le dernier script, [mon-patrimoine.ts](../src/mon-patrimoine.ts), initialise l’état partagé `S`, charge les données du navigateur et applique les préférences. `S` réunit les comptes, la devise, l’écran actif et des caches temporaires. Seule une partie de cet état est persistée. Pour connaître le format des comptes et des préférences, lire [le code de stockage](../src/js/core/storage.ts). Pour savoir ce qui est transféré lors d’un export, lire [le code de sauvegarde](../src/js/features/backup.ts).

## Où chercher

| Question | Point d’entrée |
| --- | --- |
| Où se trouve le texte d’un écran ou le comportement d’un bouton ? | [Écrans](../src/js/screens), [modales](../src/js/modals) et [structure HTML](../src/mon-patrimoine.html) |
| Où changer une règle ou une formule ? | [Fonctionnalités](../src/js/features) et [calculs communs](../src/utils.ts) |
| Où sont lus les cours et les fichiers CSV ? | [Services](../src/js/services). Le [proxy Cloudflare](../worker/proxy-worker.ts) traite certaines requêtes externes. |
| Où se trouvent les exemples du premier lancement ? | [Données de démonstration](../src/js/data/demo.ts) |
| Comment une version reste-t-elle utilisable hors ligne ? | Le [service worker du navigateur](../src/sw.ts) précache les fichiers de l’application. La [gestion des mises à jour](../src/js/core/app-update.ts) vérifie la version disponible. |

## Un exemple à suivre : modifier un crédit

Pour changer l’arrondi d’une échéance, commencer par `loanSchedule`. La fonction reçoit le prêt et les dates, puis retourne l’échéancier. Elle est partagée par les crédits immobiliers et les autres emprunts. Un changement à cet endroit atteint les deux parcours. [Calcul de l’échéancier](../src/js/features/loan-calc.ts) · [Tests de calcul](../tests/features/loan-calc.test.js)

Pour changer les champs acceptés à la saisie, suivre `creditFormError` et `creditValid`. Pour déplacer le bouton ou changer son libellé, partir de l’écran. Cette répartition permet de modifier la présentation tout en conservant le même calcul. [Validation et stockage des crédits](../src/js/features/credits.ts) · [Écran des crédits](../src/js/screens/credits.ts)
