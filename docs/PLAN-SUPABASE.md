# Plan d'architecture Supabase — SafePick

> Révision du 14/12/2026 · Branche `arena/b3ac2a11-football`
> Projet Supabase cible : **`revision-infas-fofana`** (`avrjcjdmvwgakfzlfqhq`, eu-west-1, sain)

---

## 1. État des lieux (code actuel)

### 1.1 Architecture existante
- **SPA monofichier** `index.html` (~16 600 lignes), PWA (`manifest.webmanifest`, `sw.js`), publiée sur **GitHub Pages** (workflow statique, cron 2×/jour).
- **Aucun backend** : tout vit dans le navigateur.
- Points d'extension déjà prévus par le code :
  - `state.auth = {mode:'free', locked:false, user:null, available:false, config:{}}` + `renderAuthSlot()` → squelette d'auth non implémenté (affiche « 🔓 Accès libre »).
  - `proxyUrl()` + `/api/health` + `/api/proxy` → proxy **uniquement présent** via l'hébergement local (`demarrer-safepick.bat/.sh`, 127.0.0.1:8099). Sur GitHub Pages il est absent : les clés partent **directement depuis le navigateur** vers les fournisseurs.

### 1.2 Inventaire des données et secrets côté client

| Emplacement | Contenu | Sensibilité |
|---|---|---|
| `localStorage['safepick_ultra_v3']` | réglages + **clés API** (`keys.footballData/apiFootball/allSports`), **PAT GitHub** (`ghToken`), **token Telegram** (`altToken`) | 🔴 élevé |
| `localStorage['safepick_ultra_v3_data']` | `history`, `validation`, `savedMatches`, `liveCouponHistory`, `couponLedger`, `liveAlertFeed`, `analyzedMatches`, `customCombine` | 🟠 privé |
| `localStorage['safepick_ultra_v3_daily']` | picks du jour | 🟠 privé |
| `localStorage['safepick_ultra_v3_daycache']` | cache jours | 🟢 |
| **GitHub Gist** (sync auto 15 min + au focus) | sauvegarde complète `buildUserBackupPayload()` poussée avec le **PAT** | 🔴 PAT en clair |
| Fichiers statiques `data/*.json` | snapshot (vide), PulseScore shots (désactivé) | 🟢 |

### 1.3 Fournisseurs de données
ESPN (sans clé) · Football-Data.io · API-Football (`apisports`) · AllSportsAPI.
Appels via `getJSON(url, provider, key)` : cache, circuit-breaker, fallback JSONP ESPN.

### 1.4 Projet Supabase existant (attention : partagé !)
- **15 tables d'une autre application** (`ri_*`, `plans`, `events`, `reports`…) déjà en production → **tout ce qui est SafePick doit être préfixé `sp_`** (tables), `sp-*` (fonctions), `SP_*` (secrets).
- Aucune Edge Function, aucun secret, 5 migrations `ri_*` présentes.
- Clés disponibles : `anon` legacy, `service_role` legacy, **publishable** `sb_publishable__…` (celle-ci ira dans le client — conçue pour ça), clé secrète JWT (jamais dans le client).

---

## 2. Architecture cible — 3 piliers

```
Navigateur SafePick (index.html + sp-supabase.js)
   │
   ├─①  /functions/v1/sp-proxy ────────── Secrets Supabase (SP_*_KEY)
   │      (clés fournisseurs côté serveur)   Football-Data, API-Football, AllSports…
   │
   ├─②  Auth (email) + REST table sp_backups   ← synchronisation remplace le Gist
   │      session + RLS par utilisateur
   │
   └─③  REST tables sp_matches / sp_odds       ← données fraîches sans clé
          alimentées par cron (pg_cron + pg_net → sp-refresh)
```

**Règles non négociables**
1. La clé `service_role` ne quitte **jamais** Supabase ni le navigateur (elle reste côté Edge Function via les Secrets).
2. Toutes les tables ont la RLS **activée dès la création**.
3. Namespace `sp_*` / `sp-*` / `SP_*` pour ne jamais croiser l'app `revision-infas`.
4. Zéro build : le dépôt reste un site statique ; `sp-supabase.js` est un module léger maison (pas de SDK complet, appels REST fetch standard).

---

## 3. Phases d'implémentation

### Phase 1 — Protection des clés API (prioritaire)
**Objectif** : le navigateur n'envoie plus aucune clé fournisseur ; une Edge Function relais les injecte.

| Livrable | Détail |
|---|---|
| Migration `sp_proxy_usage` | journal de quota : `(id, ip, provider, window_start, count)` + RLS |
| Secrets `SP_FOOTBALL_DATA_KEY`, `SP_API_FOOTBALL_KEY`, `SP_ALLSPORTS_KEY` | via le connecteur (`create_secrets`) — **à me fournir, ou je laisse le placeholder et tu les ajoutes dans le dashboard** |
| Edge Function **`sp-proxy`** | `GET /functions/v1/sp-proxy?url=…&provider=…` → **allow-list de hosts** (anti-SSRF : `api.football-data.org`, `v3.football.api-sports.io`, `apiv2.allsportsapi.com`, `site.api.espn.com`…), injection de la clé selon le provider, CORS `fofana666.github.io`, rate-limit par IP (60 req/min), `verify_jwt: false` (accès libre conservé) |
| Client `sp-config.js` | `SUPABASE_URL` + clé publishable (publique par conception) |
| Modification `index.html` | `proxyUrl()` cible Supabase ; détection d'ordre : proxy local `/api/health` (hébergement local conservé) → `sp-proxy` → direct (dernier recours) ; `state.useProxy` piloté par la disponibilité |
| Recette | `test-key` existant + fixtures ESPN football-data/apisports |

**Critère de succès** : plus aucune clé fournisseur dans le `localStorage` ni dans les en-têtes navigateur → fournisseur.

### Phase 2 — Comptes utilisateurs + synchronisation
**Objectif** : login, et le cloud remplace le Gist (le PAT GitHub devient optionnel).

| Livrable | Détail |
|---|---|
| Config Auth | `update_auth_config` : `site_url` = URL Pages, inscriptions email activées |
| Migration `sp_backups` | `(user_id uuid PK → auth.users, payload jsonb, updated_at timestamptz)` + RLS `auth.uid() = user_id` |
| `sp-supabase.js` | module maison : session (access + refresh token en localStorage), signup/login/magic-link, `GET/POST /rest/v1/sp_backups` avec Bearer, refresh silencieux |
| UI | branche `state.auth` + `renderAuthSlot()` : bouton connexion dans le header, modal email, section « Compte & Cloud » dans Réglages |
| Sync | réutilise `buildUserBackupPayload()` / `smartMergeBackupPayload()` ; boucle 15 min + au focus existante → bascule Gist → Supabase (Gist conservé en fallback si token encore présent) |
| Migration des données | au premier login : push du payload local, fusion intelligente (jamais d'écrasement unilatéral) |

**Critère de succès** : changer de téléphone avec le même compte retrouve réglages, combinés et historique.

### Phase 3 — Base de données matchs & cotes
**Objectif** : des données fraîches servies par Supabase, sans clé ni quota navigateur.

| Livrable | Détail |
|---|---|
| Migrations `sp_matches`, `sp_match_odds` | fixtures (id, sport, ligue, kickoff, équipes, score, statut, source) ; cotes (match_id, marché, sélection, prix, source, fetched_at) + index kickoff/league + RLS lecture publique |
| Edge Function **`sp-refresh`** | alimente les tables via les clés fournisseurs (secrets), upsert idempotent, ~15 min |
| Scheduler | `pg_cron` + `pg_net` : `cron.schedule('sp-refresh', '*/15 * * * *', …)` appelle la fonction |
| Client | lecture `sp_matches` via REST anonyme en priorité, fallback `data/snapshot.json` statique (conservé) |
| (Option) `sp_shots` | remplace `data/pulsescore-shots.json` si le flux PulseScore revient |

**Critère de succès** : le site affiche fixtures/cotes fraîches même quand les fournisseurs limitent le navigateur (CORS/quotas).

### Phase 4 — Durcissement & finitions
- Audit RLS (revue de chaque policy), quotas `sp_proxy_usage` visibles dans Réglages.
- Rotation des secrets, retrait du PAT Gist du flux auto (option « backup GitHub » secondaire).
- (Option) Telegram : déplacer l'envoi d'alertes dans une Edge Function `sp-notify` pour sortir le `altToken` du navigateur.
- (Option) Realtime Supabase pour les buts live à la place du polling.

---

## 3bis. Avancement

| Phase | Statut |
|---|---|
| **1. Proxy clés** | ✅ **Livrée** (14/12/2026) — migration `sp_proxy_usage` (RLS active), Edge Function `sp-proxy` v3 (allow-list anti-SSRF, rate-limit 60 req/min, CORS, `?ping=1` santé, `?diag=1` diagnostic, secrets en fallback sur clé cliente), `sp-config.js`, détection `detectProxy()` local→Supabase→direct, `willProxy()` limite le relais aux 3 fournisseurs à clé (ESPN garde son repli JSONP direct). Tests : ping ✓, 403 hôte interdit ✓, 503 clé absente ✓, relais amont ✓. **Secrets (14/12)** : `SP_FOOTBALL_DATA_KEY` installée et validée ✓ ; `SP_ALLSPORTS_KEY` posée (plan à activer côté fournisseur) ; API-Football : canal **RapidAPI** câblé dans `sp-proxy` (`SP_API_FOOTBALL_RAPID_KEY`), en attente d'une clé valide. |
| **2. Comptes + sync** | ✅ **Livrée** (14/12/2026) — config Auth (email+mdp, autoconfirm, site_url Pages, allow-list aperçu/local), contrainte **@gmail.com** héritée des hooks du projet (acceptée, indiquée dans l'UI), table `sp_backups` (PK user_id, RLS `auth.uid()`), module maison `sp-supabase.js` (session + refresh token, signup/signin/signout, backup save/load), UI « ☁️ Compte & cloud » dans Réglages + badge header, sync auto 15 min (à côté du Gist, le Gist reste en secours), fusion intelligente réutilisant `smartMergeBackupPayload`. |
| **3. Données matchs** | ✅ **Livrée** (14/12/2026) — tables `sp_matches` + `sp_match_odds` (RLS lecture publique, écriture service_role, GRANTs vérifiés), Edge Function **`sp-refresh`** (ESPN sans clé, User-Agent navigateur — le blocage Akamai est levé, format dates `AAAAMMDD`, fenêtre J-1→J+7, purge 30 j, jeton `SP_REFRESH_TOKEN`), **pg_cron `*/15 * * * *`** via pg_net, premier run : **566 matchs / 9 jours** ✓. Côté client : `loadDayMatches` lit `sp_matches` en priorité (payload brut ESPN normalisé par `espnEventToMatch`), repli direct automatique. |
| **4. Durcissement** | ✅ **Livrée** (14/12/2026) — audit RLS : 3 policies exactement comme prévu (`sp_backups_own` auth.uid, SELECT public sur `sp_matches`/`sp_match_odds`, `sp_proxy_usage` deny-all) ; grants minimisés (TRUNCATE/REFERENCES/TRIGGER révoqués sur `sp_*` pour anon+authenticated) ; cron vérifié `succeeded` ; scan de secrets dans Git : **aucun** ; `?key=` retiré des URLs normales de `sp-refresh` (diag uniquement) ; visibilité « Fixtures cloud » + « Session cloud » dans le diagnostic. Options reportées : Telegram `sp-notify` (nécessite un bot à créer côté utilisateur), Realtime. |
| **5. Mur d'authentification** | ✅ **Livré** (14/12/2026) — écran d'inscription/connexion **obligatoire** au démarrage (exigé « comme Révisions INFAS ») : overlay plein écran (`#authGate`), email `@gmail.com` + mdp ≥ 8 car., boutons « ✨ S'inscrire » / « 🔑 Se connecter », messages guidants (confirmation par email, compte existant, identifiants inconnus), réouverture automatique à la déconnexion, navigation clavier neutralisée tant que le mur est ouvert, `sw.js` → `safepick-shell-v4`. |
| **6. Dissociation des projets** | ✅ **Livré** (15/12/2026) — SafePick dispose de son propre projet Supabase : **`kzausqlcizwdpfnvwaxa`** (`safepick-fofana`, eu-west-1, free). Recréé à l'identique : tables `sp_*` + index + RLS + policies + grants, triggers `@gmail` sur `auth.users` (INSERT + UPDATE OF email), Auth (autoconfirm, site_url Pages, allow-list), secrets `SP_*` (nouveau `SP_REFRESH_TOKEN` `3748ab…`), `sp-proxy` + `sp-refresh`, cron `*/15` (pg_cron + pg_net), clé publishable. `sp-config.js` rebasculé + `sw.js` → `v5`. **Effet** : un compte Révisions INFAS n'ouvre plus SafePick — inscription séparée exigée. L'ancien projet `avrjcjdmvwgakfzlfqhq` reste réservé à Révisions INFAS (tables `ri_*` intactes) ; objets SafePick nettoyés côté ancien. |

### Rotation des secrets (procédure)

| Secret | Où le tourner | Effet |
|---|---|---|
| `SP_FOOTBALL_DATA_KEY` / `SP_API_FOOTBALL_KEY` / `SP_ALLSPORTS_KEY` | Supabase → Secrets | Pris en compte au prochain appel de `sp-proxy` |
| `SP_REFRESH_TOKEN` | Supabase → Secrets **+** resynchroniser le cron : `cron.unschedule('sp-refresh-fn')` puis `cron.schedule(...)` avec le nouveau jeton dans l'en-tête `x-sp-refresh` | Ancien jeton refusé immédiatement |
| Clé publishable (`sp-config.js`) | Supabase → API Keys → créer une nouvelle publishable, supprimer l'ancienne, mettre à jour `sp-config.js` + PR | Ancienne clé refusée par REST/Auth |
| Clé JWT du projet (signing key) | Supabase → Settings → API | Invalide toutes les sessions (re-login) |

## 4. Estimations & ordre

| Phase | Complexité | Dépend de |
|---|---|---|
| **1. Proxy clés** | 🟡 moyenne (1 migration, 1 fonction, ~50 lignes modifiées dans `index.html`) | secrets fournisseurs (ou placeholders) |
| **2. Comptes + sync** | 🔴 grosse (module auth + UI + bascule sync) | Phase 1 pour l'URL/config en place |
| **3. Données matchs** | 🟡 moyenne (2 tables, 1 fonction, scheduler) | clés fournisseurs |
| **4. Durcissement** | 🟢 faible | Phases 1–3 |

Chaque phase fait l'objet d'une **PR séparée** sur `arena/b3ac2a11-football`, testée avant merge.

## 5. Points de vigilance
- **Base partagée** : ne jamais éditer/supprimer les objets `ri_*` ; revue systématique `information_schema` avant migration.
- **Free plan Supabase** : quotas Edge Functions et bases à surveiller (pause après inactivité — prévoir une requête de keep-alive dans le cron).
- Les **clés fournisseurs restent à fournir** (elles vivront en Secrets, jamais dans Git) : Football-Data, API-Football, AllSportsAPI.
- L'hébergement local 127.0.0.1:8099 continue de fonctionner (proxy local prioritaire).
