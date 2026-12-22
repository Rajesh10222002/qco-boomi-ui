// Two-column code view of a comparison: both versions' XML, one element per
// line, aligned row by row, like a code review tool.
import { useMemo, useState, type ReactNode } from 'react'
import type { SideBySide, SideRow } from '../types'

const CONTEXT = 3 // unchanged lines kept next to each change when folding
const PAGE = 1500 // rows rendered before "Show more"

type Item =
  | { t: 'row'; row: SideRow }
  | { t: 'fold'; id: number; rows: SideRow[] }
  | { t: 'gap'; count: number } // left out by the backend for very large files

function buildItems(rows: SideRow[], fold: boolean, opened: Set<number>): Item[] {
  const out: Item[] = []
  let i = 0
  while (i < rows.length) {
    const r = rows[i]
    if (r[0] === '…') { out.push({ t: 'gap', count: r[1] as number }); i++; continue }
    if (r[0] !== '=') { out.push({ t: 'row', row: r }); i++; continue }
    let j = i
    while (j < rows.length && rows[j][0] === '=') j++
    const run = rows.slice(i, j)
    const head = i > 0 ? CONTEXT : 0
    const tail = j < rows.length ? CONTEXT : 0
    if (fold && run.length > head + tail + 2 && !opened.has(i)) {
      run.slice(0, head).forEach((row) => out.push({ t: 'row', row }))
      out.push({ t: 'fold', id: i, rows: run.slice(head, run.length - tail) })
      run.slice(run.length - tail).forEach((row) => out.push({ t: 'row', row }))
    } else {
      run.forEach((row) => out.push({ t: 'row', row }))
    }
    i = j
  }
  return out
}

/** Split two similar lines into [same start, different middle, same end] for highlighting. */
function split(a: string, b: string): [string, string, string, string, string] {
  let p = 0
  while (p < a.length && p < b.length && a[p] === b[p]) p++
  let s = 0
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++
  return [a.slice(0, p), a.slice(p, a.length - s), b.slice(p, b.length - s), a.slice(a.length - s), b.slice(b.length - s)]
}

const LEFT = { '-': 'bg-infrared/10', '~': 'bg-bolt/10', '+': 'bg-carbon-8', '=': '' } as Record<string, string>
const RIGHT = { '+': 'bg-emerald-50', '~': 'bg-bolt/10', '-': 'bg-carbon-8', '=': '' } as Record<string, string>
const MARK_L = 'rounded-sm bg-infrared/25'
const MARK_R = 'rounded-sm bg-emerald-200'

function Cell({ no, text, tone, children }: { no: number | null; text: string | null; tone: string; children?: ReactNode }) {
  return (
    <>
      <div className={`select-none border-r border-carbon-7 px-2 text-right text-carbon-4 ${tone}`}>{no ?? ''}</div>
      <div className={`whitespace-pre-wrap break-all px-3 ${tone}`}>{children ?? text ?? ''}</div>
    </>
  )
}

function Row({ row }: { row: SideRow }) {
  const [kind, ln, lt, rn, rt] = row as [string, number | null, string | null, number | null, string | null]
  if (kind === '~' && lt != null && rt != null) {
    const [pre, midL, midR, postL, postR] = split(lt, rt)
    return (
      <>
        <Cell no={ln} text={lt} tone={LEFT['~']}>{pre}<mark className={MARK_L}>{midL}</mark>{postL}</Cell>
        <Cell no={rn} text={rt} tone={RIGHT['~']}>{pre}<mark className={MARK_R}>{midR}</mark>{postR}</Cell>
      </>
    )
  }
  return (
    <>
      <Cell no={ln} text={lt} tone={LEFT[kind] ?? ''} />
      <Cell no={rn} text={rt} tone={RIGHT[kind] ?? ''} />
    </>
  )
}

export function CodeDiff({ sbs, fromName, toName }: { sbs: SideBySide; fromName: string; toName: string }) {
  const [fold, setFold] = useState(true)
  const [opened, setOpened] = useState<Set<number>>(new Set())
  const [limit, setLimit] = useState(PAGE)
  const items = useMemo(() => buildItems(sbs.rows, fold, opened), [sbs, fold, opened])
  const changed = useMemo(() => sbs.rows.filter((r) => r[0] !== '=' && r[0] !== '…').length, [sbs])

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="text-carbon-3"><b className="text-carbon">{changed}</b> changed line{changed === 1 ? '' : 's'}</span>
        <label className="flex items-center gap-2 text-carbon-2">
          <input type="checkbox" className="accent-infrared" checked={!fold} onChange={(e) => setFold(!e.target.checked)} />
          Show the whole file
        </label>
      </div>
      {changed === 0 && <p className="mb-3 text-sm text-carbon-3">Both versions are line-for-line the same.</p>}
      <div className="overflow-hidden rounded border border-carbon-7">
        <div className="grid grid-cols-[3.25rem_1fr_3.25rem_1fr] border-b border-carbon-7 bg-carbon-8 text-xs font-bold uppercase tracking-brand text-carbon-2">
          <div className="col-span-2 border-r border-carbon-7 px-3 py-2">{fromName}</div>
          <div className="col-span-2 px-3 py-2">{toName}</div>
        </div>
        <div className="mono grid max-h-[70vh] grid-cols-[3.25rem_1fr_3.25rem_1fr] overflow-auto text-xs leading-5">
          {items.slice(0, limit).map((it, i) =>
            it.t === 'row' ? <Row key={i} row={it.row} />
              : it.t === 'fold' ? (
                <button key={i} type="button" onClick={() => setOpened(new Set(opened).add(it.id))}
                  className="col-span-4 border-y border-carbon-7 bg-carbon-8 py-1 text-center font-sans text-xs font-bold text-carbon-3 hover:text-infrared">
                  Show {it.rows.length} unchanged line{it.rows.length === 1 ? '' : 's'}
                </button>
              ) : (
                <div key={i} className="col-span-4 border-y border-carbon-7 bg-carbon-8 py-1 text-center font-sans text-xs text-carbon-4">
                  {it.count} unchanged lines not shown (very large file)
                </div>
              ))}
        </div>
      </div>
      {items.length > limit && (
        <button type="button" className="btn-ghost mt-3" onClick={() => setLimit(limit + PAGE)}>
          Show more ({items.length - limit} rows left)
        </button>
      )}
    </div>
  )
}
