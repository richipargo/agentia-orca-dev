export function isFresh(
  fetchedAt: number | null | undefined,
  ttlSeconds: number,
  now = Date.now()
): boolean {
  if (typeof fetchedAt !== 'number' || !Number.isFinite(fetchedAt)) {
    return false
  }
  const ttlMs = Math.max(0, ttlSeconds) * 1000
  return now - fetchedAt < ttlMs
}

export class InFlightDeduper {
  private readonly pending = new Map<string, Promise<unknown>>()

  run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.pending.get(key)
    if (existing) {
      return existing as Promise<T>
    }
    const promise = fn().finally(() => {
      if (this.pending.get(key) === promise) {
        this.pending.delete(key)
      }
    })
    this.pending.set(key, promise)
    return promise
  }

  clear(): void {
    this.pending.clear()
  }

  get size(): number {
    return this.pending.size
  }
}

export async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) {
    return []
  }
  const safeLimit = Math.max(1, Math.floor(limit))
  const results = new Array<R>(items.length)
  let nextIndex = 0

  const runner = async (): Promise<void> => {
    while (true) {
      const current = nextIndex
      if (current >= items.length) {
        return
      }
      nextIndex += 1
      results[current] = await worker(items[current], current)
    }
  }

  const workers: Promise<void>[] = []
  for (let i = 0; i < Math.min(safeLimit, items.length); i += 1) {
    workers.push(runner())
  }
  await Promise.all(workers)
  return results
}
