/* Публичная конфигурация Supabase.
   Эти два значения можно держать в открытом коде: доступ к данным ограничивают
   RLS-политики в базе. Ключ service_role сюда вставлять НЕЛЬЗЯ.

   Где взять: Supabase → Project Settings → Data API (или API Keys):
     Project URL      → supabaseUrl
     anon public key  → supabaseAnonKey
   Пока поля пустые, сайт работает в локальном режиме (данные в браузере). */
// Публикуемый ключ Supabase (безопасно держать в коде: доступ ограничивает RLS).
// Подходит и новый ключ sb_publishable_..., и старый anon (JWT).
window.DREVO_CONFIG = {
  supabaseUrl: 'https://tuhktrsptoegjjxkvmrt.supabase.co',
  supabaseAnonKey: 'sb_publishable_eiE606HR4D_zixf-h5eZPA_085QPqPt'
};
