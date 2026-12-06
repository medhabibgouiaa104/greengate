import { useEffect, useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../api.js'
import { money, num } from '../format.js'

const COLUMNS = [
  { key: 'model', label: 'Modèle', text: true },
  { key: 'quality', label: 'Qualité' },
  { key: 'carbon_g', label: 'g CO₂ / req.' },
  { key: 'energy_wh', label: 'Wh / req.' },
  { key: 'water_ml', label: 'mL eau / req.' },
  { key: 'hidden_tokens', label: 'Tokens cachés' },
  { key: 'p95_first_chunk_s', label: 'Attente P95 (s)' },
  { key: 'output_cost_usd_per_1k_requests', label: 'Coût sortie / 1 000 req.' },
  { key: 'quality_per_gco2', label: 'Qualité par g CO₂' },
]

function Trend({ model, length }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    setData(null)
    setError(null)
    api.trend(model, length).then((d) => setData(d.points)).catch((e) => setError(e.message))
  }, [model, length])

  if (error) return <p className="alert">Historique indisponible : {error}</p>
  if (!data) return <p className="muted">Chargement de l'historique…</p>
  const first = data[0]?.energy_wh
  const last = data[data.length - 1]?.energy_wh
  return (
    <figure className="chart">
      <figcaption>
        <h3>{model} : énergie par requête, mois par mois</h3>
        <p>
          Médiane mensuelle. Entre {data[0]?.month} et {data[data.length - 1]?.month}, l'énergie est passée de {num(first)} à {num(last)} Wh
          ({last > first ? '+' : '−'}{num(Math.abs(100 * (last / first - 1)), 0)} %). C'est pour ça que GreenGate se base sur les 30 derniers jours plutôt que sur une note fixe.
        </p>
      </figcaption>
      <div className="chart-box">
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={data} margin={{ top: 12, right: 24, bottom: 8, left: 4 }}>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis dataKey="month" stroke="var(--line)" tick={{ fill: 'var(--muted)', fontSize: 12 }} tickLine={false} />
            <YAxis stroke="var(--line)" tick={{ fill: 'var(--muted)', fontSize: 12 }} tickLine={false} width={44}
              tickFormatter={(v) => num(v)} />
            <Tooltip formatter={(v) => [`${num(v)} Wh`, 'Énergie']} labelFormatter={(m) => `Mois ${m}`}
              contentStyle={{ background: 'var(--panel)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
            <Line type="monotone" dataKey="energy_wh" stroke="var(--after)" strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }}
              isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  )
}

export default function ModelsView({ meta }) {
  const [task, setTask] = useState('support')
  const [length, setLength] = useState('Short')
  const [rows, setRows] = useState([])
  const [sort, setSort] = useState({ key: 'quality_per_gco2', dir: -1 })
  const [selected, setSelected] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    setError(null)
    api.models(task, length).then(setRows).catch((e) => setError(e.message))
  }, [task, length])

  const sorted = useMemo(() => {
    const val = (r) => r[sort.key]
    return [...rows].sort((a, b) => {
      const va = val(a), vb = val(b)
      if (va == null) return 1
      if (vb == null) return -1
      return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * sort.dir
    })
  }, [rows, sort])

  const taskInfo = meta.tasks.find((t) => t.key === task)

  return (
    <div className="page">
      <section className="intro">
        <h1>Comparer les modèles</h1>
        <p>
          {rows.length} modèles disponibles sur les 30 derniers jours du jeu de données. La qualité vient du benchmark
          « {taskInfo?.metric} ». Triez par « Qualité par g CO₂ » pour voir les modèles les plus efficaces.
        </p>
      </section>

      <div className="filters">
        <label className="field">
          <span className="field-label">Tâche</span>
          <select value={task} onChange={(e) => setTask(e.target.value)}>
            {meta.tasks.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Longueur des réponses</span>
          <select value={length} onChange={(e) => setLength(e.target.value)}>
            {meta.lengths.map((l) => <option key={l.key} value={l.key}>{l.output_tokens} tokens</option>)}
          </select>
        </label>
      </div>

      {error && <p className="alert">Liste indisponible : {error}</p>}
      {selected && <Trend model={selected} length={length} />}

      <div className="table-wrap">
        <table className="models-table">
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} scope="col" className={c.text ? undefined : 'num'}
                  aria-sort={sort.key === c.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className="sort" onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? -s.dir : (c.text ? 1 : -1) }))}>
                    {c.label}{sort.key === c.key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.model} className={r.model === selected ? 'selected' : undefined}>
                <th scope="row">
                  <button type="button" className="row-button" onClick={() => setSelected(r.model === selected ? null : r.model)}>
                    {r.model}
                  </button>
                  <span className="cell-sub">{r.company}{r.host !== r.company ? `, hébergé sur ${r.host}` : ''}{r.reasoning ? ', raisonne avant de répondre' : ''}</span>
                </th>
                <td className="num">{num(r.quality, 0)}</td>
                <td className="num">{num(r.carbon_g)}</td>
                <td className="num">{num(r.energy_wh)}</td>
                <td className="num">{num(r.water_ml)}</td>
                <td className="num">{r.hidden_tokens ? num(r.hidden_tokens, 0) : '—'}</td>
                <td className="num">{num(r.p95_first_chunk_s, 1)}</td>
                <td className="num">{money(r.output_cost_usd_per_1k_requests)}</td>
                <td className="num">{num(r.quality_per_gco2, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
