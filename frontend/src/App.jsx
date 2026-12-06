import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import ScenarioEditor from './components/ScenarioEditor.jsx'
import Results from './components/Results.jsx'
import ModelsView from './components/ModelsView.jsx'
import ReportView from './components/ReportView.jsx'
import MethodView from './components/MethodView.jsx'

const TABS = [
  { key: 'simulator', label: 'Simulateur' },
  { key: 'models', label: 'Comparer les modèles' },
  { key: 'report', label: 'Rapport' },
  { key: 'method', label: 'Méthode et données' },
]

export const DEFAULT_PREFS = {
  weight_cost: 0.5, weight_carbon: 0.5, weight_water: 0, risk_aware: true, usd_to_tnd: 3.0, success_fee: 0.2,
}

export default function App() {
  const [tab, setTab] = useState('simulator')
  const [meta, setMeta] = useState(null)
  const [presets, setPresets] = useState([])
  const [presetId, setPresetId] = useState(null)
  const [scenario, setScenario] = useState(null)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const run = useCallback(async (sc) => {
    setLoading(true)
    setError(null)
    try {
      setResult(await api.optimize(sc))
    } catch (e) {
      setError(`Calcul impossible : ${e.message}`)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    Promise.all([api.meta(), api.presets()])
      .then(([m, p]) => {
        setMeta(m)
        setPresets(p)
        const first = { ...p[0].scenario, preferences: DEFAULT_PREFS }
        setPresetId(p[0].id)
        setScenario(first)
        run(first)
      })
      .catch((e) => setError(`L'API ne répond pas (${e.message}). Lancez le backend : python -m uvicorn backend.main:app`))
  }, [run])

  const choosePreset = (preset) => {
    const sc = { ...preset.scenario, preferences: scenario?.preferences ?? DEFAULT_PREFS }
    setPresetId(preset.id)
    setScenario(sc)
    run(sc)
  }

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#" onClick={(e) => { e.preventDefault(); setTab('simulator') }}>
          <svg viewBox="0 0 32 32" aria-hidden="true" className="brand-mark">
            <path d="M6 22a10 10 0 1 1 20 0" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <path d="M16 22l6-8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <span>GreenGate</span>
        </a>
        <nav className="tabs" aria-label="Sections">
          {TABS.map((t) => (
            <button key={t.key} className={tab === t.key ? 'tab active' : 'tab'} aria-current={tab === t.key ? 'page' : undefined}
              onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      {error && <div className="alert" role="alert">{error}</div>}

      <main>
        {tab === 'simulator' && (
          <div className="simulator">
            <section className="intro">
              <h1>La bonne IA pour le bon travail.</h1>
              <p>
                Décrivez comment votre entreprise utilise l'IA. GreenGate compare {meta?.dataset.models_available ?? '…'} modèles
                et choisit, pour chaque usage, celui qui garde la qualité dont vous avez besoin au coût, au CO₂ et à l'eau les plus bas.
              </p>
            </section>
            <div className="sim-grid">
              {meta && scenario && (
                <ScenarioEditor meta={meta} presets={presets} presetId={presetId} onPreset={choosePreset}
                  scenario={scenario} onChange={(sc) => { setScenario(sc); setPresetId(null) }}
                  onRun={() => run(scenario)} loading={loading} />
              )}
              <Results result={result} loading={loading} onOpenReport={() => setTab('report')} />
            </div>
          </div>
        )}
        {tab === 'models' && meta && <ModelsView meta={meta} />}
        {tab === 'report' && <ReportView result={result} meta={meta} onGoSimulator={() => setTab('simulator')} />}
        {tab === 'method' && <MethodView meta={meta} />}
      </main>

      <footer className="footer">
        GreenGate, prototype MindShift 3.0 (GDSC ENET'Com). Données : master_environmental_dataset.csv
        {meta && ` (instantanés du ${meta.dataset.first_snapshot} au ${meta.dataset.last_snapshot})`}.
        Les empreintes sont des estimations, pas des mesures.
      </footer>
    </div>
  )
}
