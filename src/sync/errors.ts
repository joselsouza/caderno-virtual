/** Falha de rede (sem internet, app em segundo plano no iPad, servidor fora do ar): é passageira. */
export function isNetworkError(message: string): boolean {
  return /failed to fetch|load failed|networkerror|network request failed|the network connection was lost|fetch failed|aborted/i.test(message)
}

/** Traduz o erro técnico da sincronização para o que fazer. */
export function describeSyncError(message: string): { title: string; hint: string } {
  if (isNetworkError(message)) {
    return {
      title: 'Sem conexão com o servidor',
      hint: 'Suas anotações estão salvas no aparelho e serão enviadas assim que a conexão voltar.',
    }
  }
  if (/jwt|token|not authenticated|401|refresh/i.test(message) && !/permission denied/i.test(message)) {
    return { title: 'Sua sessão expirou', hint: 'Toque em Sair e entre de novo com o Google. Nada se perde: está tudo salvo no aparelho.' }
  }
  if (/permission denied|42501|row-level security|violates row-level/i.test(message)) {
    return {
      title: 'O servidor recusou o acesso',
      hint: 'Falta liberar as tabelas no Supabase: rode o script supabase/migrations/0002_grants.sql (e o 0004).',
    }
  }
  if (/column|does not exist|could not find|schema cache|PGRST20/i.test(message)) {
    return {
      title: 'O banco do Supabase está desatualizado',
      hint: 'Rode no SQL Editor os scripts de supabase/migrations que ainda não foram executados.',
    }
  }
  if (/bucket|storage|payload too large|413/i.test(message)) {
    return { title: 'Falha ao enviar um PDF', hint: 'Verifique o bucket "pdfs" no Supabase e o tamanho do arquivo.' }
  }
  return { title: 'Erro ao sincronizar', hint: 'Suas anotações continuam salvas no aparelho. Tente de novo; se persistir, envie a mensagem abaixo.' }
}
