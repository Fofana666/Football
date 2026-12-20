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

## Relais Supabase (clés API protégées)

Le dépôt est relié au projet Supabase `revision-infas-fofana` via l'Edge Function **`sp-proxy`** :

- `sp-config.js` : URL du projet + clé **publishable** (publiques par conception — ne jamais y mettre de clé secrète).
- Au démarrage, l'application détecte l'ordre : proxy local (hébergement 127.0.0.1:8099) → relais `sp-proxy` → direct.
- Diagnostic (pastille d'état) : mode proxy, **fixtures cloud** (`sp_matches`, cron 15 min) et **session cloud** en un coup d'œil.
- Les fournisseurs **Football-Data.io, API-Football et AllSportsAPI** passent par `sp-proxy` : leurs clés vivent en **Secrets Supabase** (`SP_FOOTBALL_DATA_KEY`, `SP_API_FOOTBALL_KEY`, `SP_ALLSPORTS_KEY`) et ne transitent plus par le navigateur. ESPN reste en direct (sans clé).
- Pour configurer les clés : Supabase → Projet → **Secrets** → ajouter les trois noms ci-dessus. Aucune clé dans Git ni dans le `localStorage`.

## Compte & cloud (Supabase)

Dans **Réglages → ☁️ Compte & cloud** : créez un compte (email **@gmail.com** requis par les règles du projet) et synchronisez réglages, combinés et historiques entre appareils (table `sp_backups`, RLS par utilisateur, fusion intelligente toutes les 15 min). Le Gist GitHub reste disponible en secours.

## Fixtures servies par le cloud

L'Edge Function `sp-refresh` (cron `pg_cron` toutes les 15 min) alimente la table `sp_matches` depuis ESPN ; le calendrier lit cette table en priorité et replie sur le flux direct si besoin.

## Fichiers principaux

- `index.html` : application SafePick.
- `sp-config.js` : configuration Supabase (clés publiques).
- `sp-supabase.js` : module léger (session, comptes, backup cloud, fixtures).
- `manifest.webmanifest`, `sw.js`, `icon-*.png` : installation et cache hors ligne de base.
- `.github/workflows/pages.yml` : publication GitHub Pages.
- `docs/PLAN-SUPABASE.md` : plan d'architecture Supabase (proxy, comptes, données).

## Analyse d’un match : cinq méthodes

La fiche avant-match présente séparément le résultat 1N2, plus de 2,5 buts et les tirs totaux par équipe. Pour les buts, quatre variantes de Poisson (attaques, défenses, mélange, pondération récente) sont comparées à une fréquence empirique de scores croisés. Pour les tirs, quatre variantes de Poisson (moyenne, cinq derniers, pondération récente, médiane) sont comparées à une fréquence empirique. Ces méthodes réutilisent les mêmes historiques : elles ne sont pas indépendantes ni calibrées et leur accord ne prouve pas une fiabilité accrue. Les tirs sont fondés sur les tirs de l’équipe, sans modèle de la défense adverse.

Les analyses de buts demandent au moins cinq matchs terminés. Le filtre tirs exige dix matchs distincts sur 180 jours et cinq estimations d’au moins 80 % sur une ligne plus/moins, choisie dans ces mêmes données ; il ne démontre pas un taux de réussite réel et peut ne rien proposer. Seul le marché « plus de » est évalué. Les analyses sont masquées en cas de données signalées périmées. La ligne de tirs n’est pas nécessairement disponible chez un bookmaker. La fiche ne revendique pas de taux de réussite réel pour ces méthodes : il faudra un suivi séparé des prévisions enregistrées avant les matchs et vérifiées après leur fin pour le mesurer.

Tests ciblés : `node tests/five-models.test.cjs`, `node tests/concise-predictions.test.cjs` et `node tests/shot-combo-results.test.cjs`.
