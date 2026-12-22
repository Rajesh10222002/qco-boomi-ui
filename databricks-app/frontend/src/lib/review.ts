// Latest review for a process + comparison, and starting a fresh one.
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api'
import type { Compare, ReviewState, Run } from '../types'

export function useReview(process: string, compare: Compare, componentId?: string) {
  const [state, setState] = useState<ReviewState | null>(null)
  const [loading, setLoading] = useState(false)
  const [running, setRunning] = useState<Run | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>()

  const stopPolling = () => timer.current && clearTimeout(timer.current)

  useEffect(() => {
    stopPolling()
    setState(null)
    setRunning(null)
    setError(null)
    if (!process) return
    let stop = false
    setLoading(true)
    api.latestReview(process, compare)
      .then((s) => !stop && setState(s))
      .catch((e: Error) => !stop && setError(e.message))
      .finally(() => !stop && setLoading(false))
    return () => { stop = true; stopPolling() }
  }, [process, compare])

  const poll = useCallback((runId: number) => {
    api.review(runId)
      .then((s) => {
        if (s.review) {
          setState(s)
          setRunning(null)
        } else if (s.run && s.run.status === 'completed') {
          setRunning(null)
          setError(s.run.conclusion === 'success'
            ? 'The review finished but produced no result.'
            : 'The review could not finish. Open the details link for the reason.')
          setState(s)
        } else {
          if (s.run) setRunning(s.run)
          timer.current = setTimeout(() => poll(runId), 5000)
        }
      })
      .catch(() => { timer.current = setTimeout(() => poll(runId), 8000) })
  }, [])

  const start = useCallback(async () => {
    setError(null)
    try {
      const r = await api.startReview({ process_name: process, compare, ...(componentId ? { component_id: componentId } : {}) })
      setRunning({ id: r.run_id ?? 0, html_url: r.run_url ?? r.actions_url, status: 'queued', conclusion: null } as Run)
      if (r.run_id) poll(r.run_id)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [process, compare, componentId, poll])

  return { state, review: state?.review ?? null, loading, running, error, start }
}
