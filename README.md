# SafePick

SafePick est une application web monopage (HTML/CSS/JavaScript) en français. Elle est désormais rangée dans ce dépôt et préparée pour une publication statique avec GitHub Pages.

## Lancer en local

Les service workers et l’installation PWA nécessitent une origine HTTP(S). À la racine du dépôt :

```bash
python3 -m http.server 8000
```

Puis ouvrir <http://localhost:8000>.

## Publier avec GitHub Pages

Le workflow `.github/workflows/pages.yml` déploie automatiquement le site à chaque mise à jour de `main` et peut aussi être lancé depuis l’onglet **Actions** avec `workflow_dispatch`.

Dans les paramètres du dépôt, vérifier que **Pages → Build and deployment → Source** est réglé sur **GitHub Actions**. Une fois le workflow terminé, l’application est disponible à l’adresse GitHub Pages du dépôt (pour ce dépôt : `https://fofana666.github.io/Football/`).

## Limites de cette première mise en ligne

GitHub Pages héberge des fichiers statiques : il ne fournit pas de serveur/API privé. Les réglages et historiques de cette version sont conservés localement dans le navigateur. Les clés d’API ne doivent pas être mises dans le code ni dans Git ; l’application actuelle les garde côté navigateur, ce qui n’est pas équivalent à un coffre-fort serveur. Les appels aux fournisseurs de données peuvent aussi être limités par leurs politiques CORS ou leurs quotas. Pour les fonctionnalités multi-utilisateur et la protection réelle des secrets, il faudra ajouter une API (par exemple Supabase Edge Functions) avant de traiter des clés sensibles.

## Fichiers principaux

- `index.html` : application SafePick.
- `manifest.webmanifest`, `sw.js`, `icon-*.png` : installation et cache hors ligne de base.
- `.github/workflows/pages.yml` : publication GitHub Pages.
