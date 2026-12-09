# Mon patrimoine

Application web de suivi patrimonial. Elle regroupe comptes, titres, épargne, biens immobiliers et crédits. Elle démarre avec des données de démonstration. Les données saisies sont conservées dans le navigateur. Une sauvegarde exportée depuis le menu permet de les transférer.

## Lancer l’application

Depuis la racine du dépôt, lancer un serveur statique avec Python 3.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Ouvrir [l’application locale](http://127.0.0.1:8000/). La page d’entrée charge directement le HTML, le CSS et le JavaScript du dépôt. Les écrans de démonstration permettent d’explorer l’application sans configurer de fournisseur de cours.

## Exécuter les tests

Avec Node.js 22 et npm, utiliser les mêmes commandes que l’intégration continue.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

Pour travailler sur un calcul précis, on peut cibler un fichier, par exemple `npm test -- tests/features/loan-calc.test.js`.

## Travailler sur le projet

- [Architecture](docs/architecture.md) — suivre une fonctionnalité de l’écran au calcul et aux données.
- [Guide de contribution](docs/CONTRIBUTING.md) — préparer une modification, la tester et la transmettre, y compris avec un assistant.
- [État des lieux du 9 décembre 2026](docs/etat-des-lieux.md) — constats sur le stockage, l’archive publique et les priorités de maintenance.
