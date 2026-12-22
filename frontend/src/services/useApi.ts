import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { getVersion, subscribe } from './api'

/** 呼叫 API 並在資料變動（同意、模擬時間推進等）時自動重新載入。 */
export function useApi<T>(fetcher: () => Promise<T>, deps: unknown[] = [], pollWhen?: (data: T) => boolean) {
  const [tick, setTick] = useState(0)
  const version = useSyncExternalStore(subscribe, getVersion)
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fetcher, deps)

  useEffect(() => {
    let cancelled = false
    run()
      .then((d) => {
        if (cancelled) return
        setData(d)
        setError(null)
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [run, version, tick])

  const polling = data !== null && pollWhen?.(data)
  useEffect(() => {
    if (!polling || error) return
    const timer = window.setTimeout(() => {
      if (!document.hidden) setTick(n => n + 1)
    }, 5000)
    return () => clearTimeout(timer)
  }, [polling, data, error])

  return { data, error, loading }
}
