import { describe, expect, it } from 'vitest'
import { describeSyncError, isNetworkError } from './errors'

describe('mensagens de erro da sincronização', () => {
  it('falha de rede do Safari/iPad e do Chrome contam como "sem conexão"', () => {
    for (const m of ['Load failed', 'TypeError: Failed to fetch', 'NetworkError when attempting to fetch resource.', 'The network connection was lost.']) {
      expect(isNetworkError(m)).toBe(true)
      expect(describeSyncError(m).title).toBe('Sem conexão com o servidor')
    }
  })
  it('explica erros do servidor com o que fazer', () => {
    expect(describeSyncError('Falha ao enviar notebooks: permission denied for table notebooks').title).toBe('O servidor recusou o acesso')
    expect(describeSyncError("Falha ao enviar notebooks: Could not find the 'folder_id' column of 'notebooks' in the schema cache").title)
      .toBe('O banco do Supabase está desatualizado')
    expect(describeSyncError('JWT expired').title).toBe('Sua sessão expirou')
    expect(describeSyncError('Falha ao enviar PDF "a.pdf": Bucket not found').title).toBe('Falha ao enviar um PDF')
  })
  it('erro desconhecido mantém a mensagem genérica', () => {
    expect(describeSyncError('algo estranho').title).toBe('Erro ao sincronizar')
    expect(isNetworkError('algo estranho')).toBe(false)
  })
})
