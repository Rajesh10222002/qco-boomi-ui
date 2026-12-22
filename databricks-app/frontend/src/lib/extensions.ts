// Latest PD extension-values plan for a process, and starting a fresh one.
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api'
import type { ExtensionPlanState, Run } from '../types'

export function useExtensionPlan(process: string, componentId?: string) {
  const [state, setState] = useState<ExtensionPlanState | null>(null)
  const [loading, setLoading] = useState(false)
  const [running, setRunning] = useState<Run | null>(null)
  const [startedAt, setStartedAt] = useState(0)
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
    api.latestExtensionPlan(process)
      .then((s) => {
        if (stop) return
        setState(s)
        if (s.run && s.run.status !== 'completed') { setRunning(s.run); poll(s.run.id) }
      })
      .catch((e: Error) => !stop && setError(e.message))
      .finally(() => !stop && setLoading(false))
    return () => { stop = true; stopPolling() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [process])

  const poll = useCallback((runId: number) => {
    api.extensionPlan(runId)
      .then((s) => {
        if (s.plan) {
          setState(s)
          setRunning(null)
        } else if (s.run && s.run.status === 'completed') {
          setRunning(null)
          setState(s)
          setError('The check could not finish. Open the details link for the reason.')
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
      const r = await api.startExtensionPlan({ process_name: process, ...(componentId ? { component_id: componentId } : {}) })
      setRunning({ id: r.run_id ?? 0, html_url: r.run_url ?? r.actions_url, status: 'queued', conclusion: null } as Run)
      setStartedAt(Date.now())
      if (r.run_id) poll(r.run_id)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [process, componentId, poll])

  return { state, plan: state?.plan ?? null, loading, running, startedAt, error, start }
}
