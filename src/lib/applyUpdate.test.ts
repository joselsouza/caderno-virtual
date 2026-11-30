import { describe, expect, it, vi } from 'vitest'
import { applyUpdate } from './applyUpdate'

/** Service worker "esperando" falso: guarda as mensagens e deixa disparar a troca de estado. */
function fakeWaiting() {
  const listeners: (() => void)[] = []
  const sw = {
    state: 'installed',
    messages: [] as unknown[],
    postMessage(m: unknown) { this.messages.push(m) },
    addEventListener: (_t: string, fn: () => void) => listeners.push(fn),
    activate() { sw.state = 'activated'; listeners.forEach((fn) => fn()) },
  }
  return sw
}

function fakeContainer(waiting: ReturnType<typeof fakeWaiting> | null) {
  const listeners: (() => void)[] = []
  return {
    container: {
      addEventListener: (_t: string, fn: () => void) => listeners.push(fn),
      getRegistration: async () => ({ waiting }),
    } as unknown as ServiceWorkerContainer,
    fireControllerChange: () => listeners.forEach((fn) => fn()),
  }
}

describe('botão Atualizar', () => {
  it('manda a versão nova assumir e recarrega quando ela fica ativa (aba sem controle do SW)', async () => {
    const waiting = fakeWaiting()
    const { container } = fakeContainer(waiting)
    const reload = vi.fn()
    await applyUpdate(container, reload)
    expect(waiting.messages).toEqual([{ type: 'SKIP_WAITING' }])
    expect(reload).not.toHaveBeenCalled()
    waiting.activate() // nesta aba não há "controllerchange": a ativação basta
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('recarrega uma vez só, mesmo com os dois sinais (troca de controle e ativação)', async () => {
    const waiting = fakeWaiting()
    const { container, fireControllerChange } = fakeContainer(waiting)
    const reload = vi.fn()
    await applyUpdate(container, reload)
    fireControllerChange()
    waiting.activate()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('sem versão esperando (outra aba já atualizou), só recarrega', async () => {
    const reload = vi.fn()
    await applyUpdate(fakeContainer(null).container, reload)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('se nada confirmar em 4 s, recarrega mesmo assim', async () => {
    vi.useFakeTimers()
    const reload = vi.fn()
    await applyUpdate(fakeContainer(fakeWaiting()).container, reload)
    vi.advanceTimersByTime(4000)
    expect(reload).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
