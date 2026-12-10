# État des lieux du 9 décembre 2026

Observation de [la révision 100aa0b](https://github.com/alexandrebourgoin/Patrimoine/commit/100aa0b) de `main`. Le dépôt contient 102 fichiers de tests Vitest et le [job de tests de cette révision](https://github.com/alexandrebourgoin/Patrimoine/actions/runs/48359027693/job/148500118033) a réussi.

## 1. Protéger les comptes au démarrage

**Cas reproduit en mémoire avec des données fictives.** Le stockage contient des comptes valides en mode réel, mais le JSON des réglages est incomplet. La lecture des comptes réussit. L’analyse des réglages échoue et `loadData()` retourne `false`, valeur également utilisée lors d’un premier lancement. Le démarrage génère alors les comptes de démonstration et les enregistre à la place des comptes actifs. [Lecture des données](../src/js/core/storage.ts) · [Initialisation](../src/mon-patrimoine.ts)

**Correction proposée.** Distinguer trois résultats de lecture : stockage vide, données chargées et données illisibles. Réserver l’écriture initiale au stockage vide. Ajouter un test du démarrage avec des comptes valides et des réglages illisibles, et vérifier que la valeur enregistrée sous `patrimoine-accounts` reste identique.

## 2. Retirer l’archive de travail de la distribution courante

`Patrimoine.zip`, ajouté le 27 novembre 2026, contient 110 fichiers. Sept chemins de l’archive sont absents de l’arborescence de la révision examinée, dont cinq fichiers sous `.claude/` et des notes de revue. La configuration de déploiement expose un chemin local. Une recherche ciblée de formats courants de clés et de jetons dans l’archive n’a donné aucune correspondance. Ce contrôle ne couvre pas tous les formats de secrets.

**Action proposée.** Retirer le ZIP de la branche courante. Si l’équipe distribue une archive, la produire à partir d’une version identifiée, avec la liste des fichiers destinés aux utilisateurs. Le ZIP d’origine restera consultable dans les anciens commits. Si l’équipe y identifie un identifiant secret, le révoquer auprès du fournisseur concerné.

## 3. Réduire les dépendances implicites par étapes

L’interface charge 80 scripts externes via des balises `script`. Les dépendances entre fichiers sont exprimées par leur ordre de chargement et des noms globaux. Les tests doivent parfois reconstruire cet environnement. Par exemple, l’utilitaire de tests lit le texte du catalogue de navigation avec une expression régulière et injecte les globales nécessaires à chaque script. [Chargement des scripts](../src/mon-patrimoine.html) · [Utilitaire de tests](../tests/helpers/load-classic.js)

**Évolution proposée.** Conserver le découpage actuel entre écrans, calculs et accès aux données. Lors d’une prochaine modification de calcul, prendre le moteur de crédit comme premier candidat à des imports explicites. Le critère de réussite serait de pouvoir importer le calcul directement dans le test, tout en vérifiant ses deux parcours utilisateurs et le chargement hors ligne. Cela donnera une mesure du coût avant d’étendre le changement au reste du projet.
