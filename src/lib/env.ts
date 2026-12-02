const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const env = { supabaseUrl: url, supabaseAnonKey: anonKey }

export const isSupabaseConfigured = Boolean(
  url && anonKey && !url.includes('SEU-PROJETO') && !anonKey.includes('SUA-CHAVE'),
)

export const allowLocalMode = !isSupabaseConfigured && import.meta.env.DEV
