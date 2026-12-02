const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const env = { supabaseUrl: url, supabaseAnonKey: anonKey }

/** Verdadeiro só quando as duas variáveis existem e não são os textos de exemplo (SEU-PROJETO / SUA-CHAVE). */
export const isSupabaseConfigured = Boolean(
  url && anonKey && !url.includes('SEU-PROJETO') && !anonKey.includes('SUA-CHAVE'),
)

/** Sem Supabase configurado, em desenvolvimento, dá para usar o app num "modo local" para testar o editor. */
export const allowLocalMode = !isSupabaseConfigured && import.meta.env.DEV
