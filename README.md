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

## Hébergement et précautions de sécurité

GitHub Pages héberge uniquement les fichiers statiques. Le projet Supabase dédié `safepick-fofana` fournit notamment l'authentification, la synchronisation et des fonctions relais. La clé Supabase *publishable* dans `sp-config.js` est publique par conception : la protection des données dépend des règles d'accès côté serveur.

Ne placez jamais de clé secrète dans Git. Le relais `sp-proxy` peut injecter des clés fournisseurs configurées dans les secrets Supabase. Un mode direct et certaines anciennes options restent disponibles ; une clé saisie dans le navigateur ou un jeton Gist conservé localement ne bénéficie pas de la protection d'un coffre-fort serveur. Vérifiez le mode utilisé et les réglages avant de fournir des identifiants. Les données fournisseurs peuvent être incomplètes ou limitées par les quotas et CORS.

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

## Suivi des coupons tirs

Seuls les nouveaux coupons enregistrés explicitement avant leurs matchs et dont toutes les sélections ont été confirmées avec des statistiques finales ESPN entrent dans le bilan. Les anciens coupons restent visibles mais exclus de ce bilan. Un pourcentage observé ne s'affiche qu'à partir de 30 coupons entièrement vérifiés ; même alors, les coupons sont choisis par l'utilisateur et ne constituent pas un échantillon indépendant ou une estimation de profit ou de réussite future. Les données locales et synchronisées ne sont pas un audit indépendant.

Dans la liste des résultats des combinés tirs, chaque sélection validée ou non validée est masquée 48 heures après sa vérification. Les sélections en attente et celles dont la date de vérification est inconnue restent visibles. Le masquage ne supprime pas les données enregistrées : elles restent nécessaires au bilan de suivi.

## Coupon tirs en direct

Dans **Direct → Coupons**, le coupon tirs est séparé des coupons avant-match. Une recherche manuelle utilise uniquement les matchs ESPN en cours avec un relevé de tirs et de minute confirmé, dix matchs historiques datés et cinq estimations de rythme Poisson. Les cinq méthodes partagent les données ; leur accord, calculé sur le même historique que la sélection de la ligne, ne démontre pas une probabilité réelle de réussite. Le modèle suppose un rythme constant jusqu'à 90 minutes et exclut la mi-temps, les interruptions et les prolongations. Les lignes peuvent ne pas être proposées par un bookmaker.

La requête de données courantes doit dater de moins de 60 secondes ; la source peut cependant être en retard. Avant l'enregistrement explicite, la minute et le nombre de tirs sont demandés une nouvelle fois : si ces données changent, le coupon doit être analysé à nouveau. Les résultats enregistrés sont vérifiés séparément avec les statistiques finales ESPN et masqués de la liste 48 heures après vérification ; l'historique reste conservé. Ce suivi n'est pas un audit de la qualité des modèles ni une garantie de gain.
