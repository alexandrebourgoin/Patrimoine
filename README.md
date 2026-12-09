# Mon patrimoine

Application web de suivi patrimonial. Elle regroupe comptes, titres, épargne, biens immobiliers et crédits. Elle démarre avec des données de démonstration. Les données saisies sont conservées dans le navigateur. Une sauvegarde exportée depuis le menu permet de les transférer.

## Lancer l’application

Installer Node.js 22.12 ou une version plus récente de la branche 22, puis lancer depuis la racine du dépôt :

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run dev
```

Ouvrir l’adresse locale affichée par Vite. Le serveur de développement désactive le cache hors ligne pour que les modifications soient visibles au rechargement. Les sources TypeScript de la PWA sont dans `src/`, le proxy Cloudflare dans `worker/` et les tests dans `tests/`.

## Construire et vérifier la PWA

```sh
npm run build
npm run preview
```

La prévisualisation sert `dist/` sur un port distinct avec le service worker de production. Ouvrir l’application une première fois en ligne, attendre l’activation du service worker, puis recharger hors ligne. Vite regroupe les scripts dans leur ordre de chargement et minifie le JavaScript. Le service worker précache les fichiers de ce build. L’URL historique `mon-patrimoine.js` sert un petit fichier de version pour les PWA déjà installées.

Pour déployer ce changement, sélectionner **Settings → Pages → Source → GitHub Actions** avant sa fusion sur `main`. Le workflow teste et construit chaque proposition, puis publie le contenu de `dist/` après fusion. Le proxy Cloudflare se construit avec `npm run build:proxy`. Son fichier `dist-proxy/proxy-worker.js` se déploie séparément sur Cloudflare.

## Exécuter les tests

Avec Node.js 22 et npm, utiliser les mêmes commandes que l’intégration continue.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm test
```

Pour lancer la page de tests dans un navigateur, utiliser `npm run test:browser`. Vite y charge les sources TypeScript comme dans l’application.

Pour travailler sur un calcul précis, on peut cibler un fichier, par exemple `npm test -- tests/features/loan-calc.test.js`.

## Travailler sur le projet

- [Architecture](docs/architecture.md) — suivre une fonctionnalité de l’écran au calcul et aux données.
- [Guide de contribution](docs/CONTRIBUTING.md) — préparer une modification, la tester et la transmettre, y compris avec un assistant.
- [État des lieux du 9 décembre 2026](docs/etat-des-lieux.md) — constats sur le stockage, l’archive publique et les priorités de maintenance.
