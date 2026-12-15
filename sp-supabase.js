/* SafePick — module Supabase léger (zéro dépendance).
   - Session (access + refresh token) dans localStorage
   - Comptes email/mot de passe (Supabase Auth)
   - Sauvegarde cloud : table sp_backups (RLS par utilisateur)
   - Lecture des fixtures : table sp_matches (alimentée par le cron sp-refresh)
   Aucune clé secrète ici : uniquement l'URL et la clé publishable (publiques). */
(function () {
  const CFG = window.SP_SUPABASE || {};
  const BASE = String(CFG.url || '');
  const KEY = String(CFG.publishableKey || '');
  const SESSION_KEY = 'sp_session_v1';
  const REST = BASE + '/rest/v1';
  const AUTH = BASE + '/auth/v1';

  let session = null; // {access_token, refresh_token, expires_at, user}
  let refreshInFlight = null;

  function load() {
    try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
    catch { session = null; }
    // Session rattachée à un autre projet Supabase (dissociation) : on l'ignore.
    if (session && BASE && session.project !== BASE) {
      session = null;
      try { localStorage.removeItem(SESSION_KEY); } catch {}
    }
  }
  function persist() {
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch {}
  }
  load();

  function ready() { return !!(BASE && KEY); }
  function user() { return (session && session.user) || null; }

  async function ensureFresh() {
    if (!session) return false;
    const exp = Number(session.expires_at || 0);
    if (exp && Date.now() < exp - 60000) return true;
    if (!refreshInFlight) {
      refreshInFlight = (async () => {
        try {
          const r = await fetch(AUTH + '/token?grant_type=refresh_token', {
            method: 'POST',
            headers: { 'apikey': KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ refresh_token: session && session.refresh_token })
          });
          if (!r.ok) throw new Error('refresh HTTP ' + r.status);
          const j = await r.json();
          session = {
            access_token: j.access_token,
            refresh_token: j.refresh_token,
            expires_at: Date.now() + (Number(j.expires_in) || 3600) * 1000,
            user: j.user || (session && session.user) || null,
            project: BASE
          };
          persist();
          return true;
        } catch {
          session = null; persist(); return false;
        } finally { refreshInFlight = null; }
      })();
    }
    return await refreshInFlight;
  }

  function errMsg(j, status) {
    return (j && (j.msg || j.message || j.error_description || j.error || j.hint)) ||
      ('HTTP ' + status);
  }

  async function signUp(email, password) {
    if (!ready()) throw new Error('Configuration Supabase absente (sp-config.js).');
    const r = await fetch(AUTH + '/signup', {
      method: 'POST',
      headers: { 'apikey': KEY, 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + KEY },
      body: JSON.stringify({ email, password })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(errMsg(j, r.status));
    if (j.access_token) {
      session = {
        access_token: j.access_token,
        refresh_token: j.refresh_token,
        expires_at: Date.now() + (Number(j.expires_in) || 3600) * 1000,
        user: j.user || null,
        project: BASE
      };
      persist();
    } else {
      // Confirmation d'email requise (autoconfirm désactivé côté projet).
      session = null; persist();
      throw new Error("Vérifiez votre boîte mail pour confirmer l'inscription.");
    }
    return user();
  }

  async function signIn(email, password) {
    if (!ready()) throw new Error('Configuration Supabase absente (sp-config.js).');
    const r = await fetch(AUTH + '/token?grant_type=password', {
      method: 'POST',
      headers: { 'apikey': KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(errMsg(j, r.status));
    session = {
      access_token: j.access_token,
      refresh_token: j.refresh_token,
      expires_at: Date.now() + (Number(j.expires_in) || 3600) * 1000,
      user: j.user || null,
      project: BASE
    };
    persist();
    return user();
  }

  function signOut() { session = null; persist(); }

  async function rest(method, path, body, extraHeaders) {
    if (!ready()) throw new Error('Configuration Supabase absente.');
    if (!(await ensureFresh())) throw new Error('Session expirée — reconnectez-vous.');
    const h = Object.assign(
      { 'apikey': KEY, 'Authorization': 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
      extraHeaders || {}
    );
    const r = await fetch(REST + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) {
      let detail = '';
      try { detail = (await r.text()).slice(0, 220); } catch {}
      throw new Error('Supabase HTTP ' + r.status + (detail ? ' · ' + detail.replace(/<[^>]+>/g, '') : ''));
    }
    return r;
  }

  /* --- Sauvegarde cloud (sp_backups, une ligne par compte) --- */
  async function backupSave(payload) {
    if (!user()) throw new Error('Connectez-vous pour sauvegarder.');
    await rest('POST', '/sp_backups', {
      user_id: user().id,
      payload: payload,
      updated_at: new Date().toISOString()
    }, { 'Prefer': 'resolution=merge-duplicates' });
    return true;
  }

  async function backupLoad() {
    if (!user()) throw new Error('Connectez-vous pour récupérer.');
    const r = await rest('GET', '/sp_backups?user_id=eq.' + encodeURIComponent(user().id) +
      '&select=payload,updated_at&limit=1');
    const rows = await r.json();
    if (Array.isArray(rows) && rows[0] && rows[0].payload) return rows[0];
    return null;
  }

  /* --- Fixtures du jour depuis sp_matches (cron sp-refresh, 15 min) ---
     Retourne le payload brut ESPN de chaque match, ou null si indisponible
     (le appelant bascule alors sur le flux direct). */
  async function dayMatches(iso) {
    if (!ready()) return null;
    try {
      const r = await fetch(REST + '/sp_matches?match_date=eq.' + encodeURIComponent(iso) +
        '&select=payload,updated_at&order=kickoff.asc', {
        headers: { 'apikey': KEY, 'Authorization': 'Bearer ' + KEY },
        cache: 'no-store'
      });
      if (!r.ok) return null;
      const rows = await r.json();
      if (!Array.isArray(rows) || !rows.length) return null;
      // Fraîcheur des données (affichée dans le diagnostic) : dernier updated_at servi.
      let maxAt = '';
      for (const x of rows) {
        const t = String((x && x.updated_at) || '');
        if (t > maxAt) maxAt = t;
      }
      if (maxAt && window.SPAuth) {
        try { window.SPAuth.fixturesAt = new Date(maxAt).toISOString().slice(11, 19) + ' UTC'; }
        catch { window.SPAuth.fixturesAt = maxAt; }
      }
      return rows.map(x => x && x.payload).filter(Boolean);
    } catch { return null; }
  }

  window.SPAuth = {
    ready, user, ensureFresh,
    signUp, signIn, signOut,
    backupSave, backupLoad, dayMatches
  };
})();
