/* SafePick — configuration Supabase.
   Clés PUBLIQUES par conception (publishable) : elles peuvent vivre dans le code.
   La clé secrète (service_role) ne quitte JAMAIS ce navigateur — elle reste
   en Secrets Supabase, utilisée uniquement par les Edge Functions (sp-proxy…). */
window.SP_SUPABASE = {
  url: 'https://avrjcjdmvwgakfzlfqhq.supabase.co',
  publishableKey: 'sb_publishable__azIacn_wwClOjyp2oprBw_l1V3dEXl'
};
