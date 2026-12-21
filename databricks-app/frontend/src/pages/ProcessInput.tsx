import { api } from '../api'
import { useAsync } from '../components/ui'

/** Free-text process name with suggestions from processes already in the ledger. */
export default function ProcessInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const current = useAsync(() => api.current())
  const names = [...new Set((current.data ?? []).map((d) => d.process_name))].sort()
  const bad = /["`$\\]/.test(value)

  return (
    <div>
      <label className="label" htmlFor="process">Process name</label>
      <input id="process" className="input" list="process-names" required maxLength={200}
        placeholder="exactly as shown in Boomi" value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id="process-names">
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      {bad ? (
        <p className="mt-1 text-xs text-red-700">Process names can't contain " ` $ or \.</p>
      ) : (
        <p className="mt-1 text-xs text-slate-500">
          Not sure of the exact name? Run <b>List Boomi Processes</b> on the Diagnostics page.
        </p>
      )}
    </div>
  )
}
