/* SafePick — configuration Supabase (projet dédié safepick-fofana).
   Clés PUBLIQUES par conception (publishable) : elles peuvent vivre dans le code.
   La clé secrète (service_role) ne transite JAMAIS par le navigateur — elle reste
   en Secrets Supabase, utilisée uniquement par les Edge Functions (sp-proxy…).
   Projet dissocié de Révisions INFAS (avrjcjdmvwgakfzlfqhq) depuis le 15/12/2026. */
window.SP_SUPABASE = {
  url: 'https://kzausqlcizwdpfnvwaxa.supabase.co',
  publishableKey: 'sb_publishable_yxAFNaS3gzWuvHOWsv_QJw_stVkTaTf'
};
