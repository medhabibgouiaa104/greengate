import { useState } from 'react'
import { compact, mass, money, num, savedPct, volume } from '../format.js'
import TradeoffChart from './TradeoffChart.jsx'

function BillRow({ label, value, sub }) {
  return (
    <div className="bill-row">
      <dt>{label}</dt>
      <dd>
        <span className="bill-value">{value}</span>
        {sub && <span className="bill-sub">{sub}</span>}
      </dd>
    </div>
  )
}

function Bill({ kind, title, totals, rate }) {
  const hiddenShare = totals.billed_tokens ? totals.hidden_tokens / totals.billed_tokens : 0
  return (
    <article className={`bill bill-${kind}`} aria-label={title}>
      <header className="bill-head">
        <h3>{title}</h3>
        <span>par mois</span>
      </header>
      <dl>
        <BillRow label="Coût des API" value={money(totals.cost_usd)} sub={money(totals.cost_usd * rate, 'TND')} />
        <BillRow label="Tokens facturés" value={compact(totals.billed_tokens)}
          sub={`dont ${Math.round(hiddenShare * 100)} % de réflexion cachée`} />
        <BillRow label="Énergie" value={`${num(totals.energy_kwh)} kWh`} />
        <BillRow label="Carbone" value={mass(totals.carbon_kg)} sub={`± ${mass(totals.carbon_kg_std)}`} />
        <BillRow label="Eau" value={volume(totals.water_l)} sub={`± ${volume(totals.water_l_std)}`} />
      </dl>
    </article>
  )
}

export default function Results({ result, loading, onOpenReport }) {
  const [openLine, setOpenLine] = useState(0)

  if (!result) {
    return (
      <section className="results empty" aria-busy={loading}>
        <p>{loading ? 'Calcul en cours…' : 'Choisissez un exemple ou décrivez vos usages, puis lancez le calcul.'}</p>
      </section>
    )
  }

  const { totals, annual, preferences: prefs } = result
  const rate = prefs.usd_to_tnd
  const line = result.lines[Math.min(openLine, result.lines.length - 1)]

  return (
    <section className={loading ? 'results is-loading' : 'results'} aria-live="polite" aria-busy={loading}>
      <div className="headline">
        <p className="headline-label">Économie annuelle pour {result.company}</p>
        <p className="headline-number">{money(annual.cost_saved_usd)}</p>
        <p className="headline-sub">
          soit {money(annual.cost_saved_tnd, 'TND')} par an, {savedPct(totals.saved_pct.cost_usd)} sur la facture IA,
          avec la qualité que vous avez fixée.
        </p>
        <ul className="headline-stats">
          <li><strong>{savedPct(totals.saved_pct.carbon_kg)}</strong> de CO₂ ({num(annual.carbon_saved_t)} t évitées par an,
            les émissions de {num(annual.equivalents.car_years, 1)} voitures pendant un an)</li>
          <li><strong>{savedPct(totals.saved_pct.water_l)}</strong> d'eau ({num(annual.water_saved_kl)} m³ par an,
            l'eau potable de {num(annual.equivalents.people_drinking_water_years, 0)} personnes pendant un an)</li>
        </ul>
      </div>

      <div className="bills">
        <Bill kind="before" title="Aujourd'hui" totals={totals.before} rate={rate} />
        <div className="bills-arrow" aria-hidden="true">
          <svg viewBox="0 0 40 24"><path d="M2 12h34m-8-8 8 8-8 8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
        <Bill kind="after" title="Avec GreenGate" totals={totals.after} rate={rate} />
      </div>

      <p className="fee">
        Modèle « payé aux résultats » : GreenGate facture {Math.round(prefs.success_fee * 100)} % des économies,
        soit {money(annual.greengate_fee_usd)} par an. Vous gardez <strong>{money(annual.client_net_saving_usd)}</strong>.
      </p>

      <h2 className="section-title">Recommandation par usage</h2>
      <div className="table-wrap">
        <table className="lines-table">
          <thead>
            <tr>
              <th scope="col">Usage</th>
              <th scope="col">Aujourd'hui</th>
              <th scope="col">Recommandé</th>
              <th scope="col" className="num">Qualité gardée</th>
              <th scope="col" className="num">Coût / mois</th>
              <th scope="col" className="num">CO₂ / mois</th>
            </tr>
          </thead>
          <tbody>
            {result.lines.map((l, i) => {
              const same = l.baseline.model === l.recommended.model
              return (
                <tr key={i} className={i === openLine ? 'selected' : undefined}>
                  <th scope="row">
                    <button type="button" className="row-button" onClick={() => setOpenLine(i)} aria-expanded={i === openLine}>
                      {l.line.name}
                    </button>
                    <span className="cell-sub">{l.task_label}, {compact(l.line.requests_per_month)} req.</span>
                  </th>
                  <td><span className="chip chip-before">{l.baseline.model}</span></td>
                  <td>
                    <span className="chip chip-after">{same ? 'Garder ce modèle' : l.recommended.model}</span>
                    {l.warnings.map((w) => <span key={w} className="cell-warn">{w}</span>)}
                  </td>
                  <td className="num">{l.quality_kept != null ? `${Math.round(l.quality_kept * 100)} %` : '—'}</td>
                  <td className="num">
                    {money(l.baseline.monthly.cost_usd)}<span className="cell-sub">→ {money(l.recommended.monthly.cost_usd)}</span>
                  </td>
                  <td className="num">
                    {mass(l.baseline.monthly.carbon_kg)}<span className="cell-sub">→ {mass(l.recommended.monthly.carbon_kg)}</span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <TradeoffChart line={line} />

      <div className="results-actions">
        <button type="button" className="secondary" onClick={onOpenReport}>Voir le rapport à partager</button>
      </div>
    </section>
  )
}
