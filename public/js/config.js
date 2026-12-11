/* Публичная конфигурация Supabase.
   Эти два значения можно держать в открытом коде: доступ к данным ограничивают
   RLS-политики в базе. Ключ service_role сюда вставлять НЕЛЬЗЯ.

   Где взять: Supabase → Project Settings → Data API (или API Keys):
     Project URL      → supabaseUrl
     anon public key  → supabaseAnonKey
   Пока поля пустые, сайт работает в локальном режиме (данные в браузере). */
window.DREVO_CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: ''
};
