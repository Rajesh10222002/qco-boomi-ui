import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { useData } from '../lib/data'
import { timeAgo } from '../lib/state'
import { Icon } from './Icon'
import { Spinner } from './ui'

/** Searchable dropdown of the Boomi processes in the catalog. */
export function ProcessSelect({ value, onChange, label = 'Process', filter }: {
  value: string
  onChange: (name: string) => void
  label?: string
  /** Limit the list, e.g. to processes already in Dev. */
  filter?: (name: string) => boolean
}) {
  const { rows, catalog, loading } = useData()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const [refreshing, setRefreshing] = useState<'idle' | 'busy' | 'started'>('idle')
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  const options = useMemo(() => {
    const s = q.trim().toLowerCase()
    return rows.filter((r) => (!filter || filter(r.name)) && (!s || r.name.toLowerCase().includes(s)))
  }, [rows, q, filter])

  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  useEffect(() => setHi(0), [q, open])

  const pick = (name: string) => {
    onChange(name)
    setOpen(false)
    setQ('')
  }
  const refresh = async () => {
    setRefreshing('busy')
    try {
      await api.refreshProcesses()
      setRefreshing('started')
    } catch {
      setRefreshing('idle')
    }
  }

  const empty = !loading && rows.length === 0

  return (
    <div ref={box} className="relative">
      <div className="mb-1.5 flex items-center justify-between">
        <label className="label mb-0">{label}</label>
        <span className="text-xs text-carbon-3">
          {refreshing === 'started' ? 'Refreshing the list from Boomi, check back in a minute' : (
            <>
              {catalog?.generated_at && <>List updated {timeAgo(catalog.generated_at)} · </>}
              <button type="button" className="font-bold text-infrared hover:underline" onClick={refresh} disabled={refreshing === 'busy'}>
                {refreshing === 'busy' ? 'Requesting…' : 'Refresh list'}
              </button>
            </>
          )}
        </span>
      </div>

      {empty ? (
        <>
          <input className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Type the exact Boomi process name" />
          <p className="hint">No process list yet. Click <b>Refresh list</b> to load it from Boomi, or type the name.</p>
        </>
      ) : (
        <button type="button" onClick={() => { setOpen(!open); setTimeout(() => input.current?.focus(), 0) }}
          className={`input flex items-center justify-between text-left ${open ? 'border-infrared ring-1 ring-infrared' : ''}`}>
          <span className={value ? 'text-carbon' : 'text-carbon-4'}>{value || (loading ? 'Loading processes…' : 'Choose a process')}</span>
          {loading ? <Spinner /> : <Icon name="chevron" className="h-4 w-4 text-carbon-3" />}
        </button>
      )}

      {open && !empty && (
        <div className="absolute z-30 mt-1 w-full overflow-hidden rounded border border-carbon-6 bg-white shadow-lg">
          <div className="flex items-center gap-2 border-b border-carbon-7 px-3">
            <Icon name="search" className="h-4 w-4 text-carbon-4" />
            <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search processes"
              className="w-full py-2.5 text-sm outline-none"
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, options.length - 1)) }
                if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)) }
                if (e.key === 'Enter' && options[hi]) { e.preventDefault(); pick(options[hi].name) }
                if (e.key === 'Escape') setOpen(false)
              }} />
          </div>
          <ul className="max-h-72 overflow-auto py-1" role="listbox">
            {options.length === 0 && <li className="px-4 py-3 text-sm text-carbon-3">No process matches “{q}”.</li>}
            {options.map((r, i) => (
              <li key={r.name} role="option" aria-selected={r.name === value}
                onMouseEnter={() => setHi(i)} onMouseDown={(e) => { e.preventDefault(); pick(r.name) }}
                className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm ${i === hi ? 'bg-carbon-8' : ''}`}>
                <span className={`truncate ${r.name === value ? 'font-bold text-infrared' : ''}`}>{r.name}</span>
                <span className="flex shrink-0 gap-1.5 text-xs">
                  <Badge env="Dev" v={r.dev?.version} />
                  <Badge env="PD" v={r.prod?.version} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Badge({ env, v }: { env: string; v?: string }) {
  return (
    <span className={`rounded px-1.5 py-0.5 font-bold ${v ? 'bg-carbon text-white' : 'bg-carbon-8 text-carbon-5'}`}>
      {env} {v || '—'}
    </span>
  )
}
