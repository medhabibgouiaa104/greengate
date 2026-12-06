const NEW_LINE = {
  name: 'Nouvel usage', task: 'general', requests_per_month: 10000, length: 'Short',
  input_tokens: 500, quality_floor: 0.9, max_p95_s: null, current_model: null,
}

function Field({ label, hint, children, wide }) {
  return (
    <label className={wide ? 'field wide' : 'field'}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export default function ScenarioEditor({ meta, presets, presetId, onPreset, scenario, onChange, onRun, loading }) {
  const prefs = scenario.preferences
  const setPrefs = (patch) => onChange({ ...scenario, preferences: { ...prefs, ...patch } })
  const setLine = (i, patch) =>
    onChange({ ...scenario, lines: scenario.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) })
  const removeLine = (i) => onChange({ ...scenario, lines: scenario.lines.filter((_, j) => j !== i) })
  const addLine = () => onChange({ ...scenario, lines: [...scenario.lines, { ...NEW_LINE }] })

  // A single slider from "cost first" (0) to "carbon first" (1).
  const carbonShare = prefs.weight_carbon / ((prefs.weight_cost + prefs.weight_carbon) || 1)

  return (
    <form className="editor" onSubmit={(e) => { e.preventDefault(); onRun() }}>
      <fieldset className="presets">
        <legend>Partir d'un exemple</legend>
        <div className="preset-list">
          {presets.map((p) => (
            <button type="button" key={p.id} className={p.id === presetId ? 'preset active' : 'preset'}
              onClick={() => onPreset(p)} aria-pressed={p.id === presetId}>
              <span className="preset-flag" aria-label={p.market === 'TN' ? 'Tunisie' : 'Europe'}>{p.market === 'TN' ? 'TN' : 'EU'}</span>
              <span className="preset-title">{p.title}</span>
              <span className="preset-desc">{p.description}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <Field label="Entreprise" wide>
        <input value={scenario.company} maxLength={80} onChange={(e) => onChange({ ...scenario, company: e.target.value })} />
      </Field>

      <h2 className="editor-title">Vos usages de l'IA</h2>
      {scenario.lines.map((line, i) => (
        <fieldset className="line" key={i}>
          <legend className="sr-only">Usage {i + 1}</legend>
          <div className="line-head">
            <input className="line-name" aria-label="Nom de l'usage" value={line.name} maxLength={80}
              onChange={(e) => setLine(i, { name: e.target.value })} />
            {scenario.lines.length > 1 && (
              <button type="button" className="link danger" onClick={() => removeLine(i)}>Retirer</button>
            )}
          </div>
          <div className="line-grid">
            <Field label="Type de tâche">
              <select value={line.task} onChange={(e) => setLine(i, { task: e.target.value })}>
                {meta.tasks.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
            </Field>
            <Field label="Requêtes par mois">
              <input type="number" min={1} step={1000} value={line.requests_per_month}
                onChange={(e) => setLine(i, { requests_per_month: Math.max(1, Number(e.target.value) || 1) })} />
            </Field>
            <Field label="Longueur des réponses">
              <select value={line.length} onChange={(e) => setLine(i, { length: e.target.value })}>
                {meta.lengths.map((l) => <option key={l.key} value={l.key}>{l.output_tokens} tokens</option>)}
              </select>
            </Field>
            <Field label="Tokens envoyés par requête" hint="Votre question + contexte (pour le coût)">
              <input type="number" min={0} step={100} value={line.input_tokens}
                onChange={(e) => setLine(i, { input_tokens: Math.max(0, Number(e.target.value) || 0) })} />
            </Field>
            <Field label="Modèle utilisé aujourd'hui" wide>
              <select value={line.current_model ?? ''} onChange={(e) => setLine(i, { current_model: e.target.value || null })}>
                <option value="">Le plus performant pour cette tâche</option>
                {meta.models.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
            <Field label={`Qualité à garder : ${Math.round(line.quality_floor * 100)} %`} hint="Par rapport au modèle actuel" wide>
              <input type="range" min={0.5} max={1} step={0.01} value={line.quality_floor}
                onChange={(e) => setLine(i, { quality_floor: Number(e.target.value) })} />
            </Field>
            <Field label="Attente max. (P95, s)" hint="Vide = pas de limite">
              <input type="number" min={0.5} step={0.5} value={line.max_p95_s ?? ''} placeholder="—"
                onChange={(e) => setLine(i, { max_p95_s: e.target.value === '' ? null : Math.max(0.5, Number(e.target.value)) })} />
            </Field>
          </div>
        </fieldset>
      ))}
      <button type="button" className="link add" onClick={addLine} disabled={scenario.lines.length >= 20}>
        Ajouter un usage
      </button>

      <h2 className="editor-title">Vos priorités</h2>
      <div className="prefs">
        <Field label="Ce qui compte le plus" wide>
          <input type="range" min={0} max={1} step={0.05} value={carbonShare}
            aria-valuetext={`${Math.round((1 - carbonShare) * 100)} % coût, ${Math.round(carbonShare * 100)} % carbone`}
            onChange={(e) => {
              const c = Number(e.target.value)
              setPrefs({ weight_carbon: c, weight_cost: 1 - c })
            }} />
          <span className="range-ends"><span>Le coût</span><span>Le carbone</span></span>
        </Field>
        <label className="check">
          <input type="checkbox" checked={prefs.weight_water > 0}
            onChange={(e) => setPrefs({ weight_water: e.target.checked ? 0.3 : 0 })} />
          Tenir compte de l'eau
        </label>
        <label className="check">
          <input type="checkbox" checked={prefs.risk_aware} onChange={(e) => setPrefs({ risk_aware: e.target.checked })} />
          Prudence : viser le pire cas probable (95 %)
        </label>
        <Field label="1 USD en dinars" hint="Taux à mettre à jour">
          <input type="number" min={0.1} step={0.01} value={prefs.usd_to_tnd}
            onChange={(e) => setPrefs({ usd_to_tnd: Math.max(0.1, Number(e.target.value) || 3) })} />
        </Field>
        <Field label="Part GreenGate des économies">
          <select value={prefs.success_fee} onChange={(e) => setPrefs({ success_fee: Number(e.target.value) })}>
            {[0.1, 0.15, 0.2, 0.25, 0.3].map((v) => <option key={v} value={v}>{Math.round(v * 100)} %</option>)}
          </select>
        </Field>
      </div>

      <button type="submit" className="primary" disabled={loading}>
        {loading ? 'Calcul en cours…' : 'Calculer les économies'}
      </button>
    </form>
  )
}
