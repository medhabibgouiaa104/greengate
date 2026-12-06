import { compact, mass, money, num, savedPct, volume } from '../format.js'

// "réduire de 98 %" (a negative saving would read as an increase: "réduire de −12 %").
const reduction = (pct) => (pct == null ? '—' : `${num(pct, 0)} %`)

export default function ReportView({ result, meta, onGoSimulator }) {
  if (!result) {
    return (
      <div className="page">
        <section className="intro">
          <h1>Rapport</h1>
          <p>Le rapport se remplit à partir de votre dernière simulation.</p>
          <button type="button" className="primary" onClick={onGoSimulator}>Lancer une simulation</button>
        </section>
      </div>
    )
  }
  const { totals, annual, preferences: prefs } = result
  const today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <div className="page report">
      <div className="report-actions no-print">
        <p>Ce rapport est prêt à être envoyé à votre direction, à votre responsable RSE ou à un client.</p>
        <button type="button" className="primary" onClick={() => window.print()}>Imprimer ou enregistrer en PDF</button>
      </div>

      <article className="report-sheet">
        <header className="report-head">
          <div>
            <p className="report-brand">GreenGate</p>
            <h1>Empreinte et coût de l'IA : {result.company}</h1>
          </div>
          <p className="report-date">Établi le {today}</p>
        </header>

        <section>
          <h2>Résumé</h2>
          <p>
            En choisissant pour chaque usage le modèle qui garde la qualité requise au moindre impact, {result.company} peut
            réduire sa facture IA de <strong>{reduction(totals.saved_pct.cost_usd)}</strong>, ses émissions de
            <strong> {reduction(totals.saved_pct.carbon_kg)}</strong> et sa consommation d'eau de
            <strong> {reduction(totals.saved_pct.water_l)}</strong>.
          </p>
          <table className="report-table">
            <thead>
              <tr><th scope="col">Par an</th><th scope="col" className="num">Aujourd'hui</th><th scope="col" className="num">Avec GreenGate</th><th scope="col" className="num">Économie</th></tr>
            </thead>
            <tbody>
              <tr><th scope="row">Coût des API</th><td className="num">{money(12 * totals.before.cost_usd)}</td><td className="num">{money(12 * totals.after.cost_usd)}</td><td className="num">{money(annual.cost_saved_usd)}</td></tr>
              <tr><th scope="row">Coût en dinars</th><td className="num">{money(12 * totals.before.cost_tnd, 'TND')}</td><td className="num">{money(12 * totals.after.cost_tnd, 'TND')}</td><td className="num">{money(annual.cost_saved_tnd, 'TND')}</td></tr>
              <tr><th scope="row">Carbone</th><td className="num">{mass(12 * totals.before.carbon_kg)}</td><td className="num">{mass(12 * totals.after.carbon_kg)}</td><td className="num">{num(annual.carbon_saved_t)} t</td></tr>
              <tr><th scope="row">Eau</th><td className="num">{volume(12 * totals.before.water_l)}</td><td className="num">{volume(12 * totals.after.water_l)}</td><td className="num">{num(annual.water_saved_kl)} m³</td></tr>
              <tr><th scope="row">Énergie</th><td className="num">{num(12 * totals.before.energy_kwh)} kWh</td><td className="num">{num(12 * totals.after.energy_kwh)} kWh</td><td className="num">{num(12 * totals.saved_monthly.energy_kwh)} kWh</td></tr>
              <tr><th scope="row">Tokens facturés</th><td className="num">{compact(12 * totals.before.billed_tokens)}</td><td className="num">{compact(12 * totals.after.billed_tokens)}</td><td className="num">{savedPct(totals.saved_pct.billed_tokens)}</td></tr>
            </tbody>
          </table>
          <p className="report-note">
            En équivalents : {num(annual.equivalents.car_years, 1)} voitures à essence pendant un an et l'eau potable de
            {' '}{num(annual.equivalents.people_drinking_water_years, 0)} personnes pendant un an.
          </p>
        </section>

        <section>
          <h2>Recommandations</h2>
          <table className="report-table">
            <thead>
              <tr><th scope="col">Usage</th><th scope="col">Modèle actuel</th><th scope="col">Modèle recommandé</th><th scope="col" className="num">Qualité gardée</th></tr>
            </thead>
            <tbody>
              {result.lines.map((l, i) => (
                <tr key={i}>
                  <th scope="row">{l.line.name}<span className="cell-sub">{l.task_label}, {compact(l.line.requests_per_month)} requêtes/mois</span></th>
                  <td>{l.baseline.model}<span className="cell-sub">{l.baseline.host}</span></td>
                  <td>{l.recommended.model}<span className="cell-sub">{l.recommended.host}</span></td>
                  <td className="num">{l.quality_kept != null ? `${Math.round(l.quality_kept * 100)} %` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h2>Méthode et limites</h2>
          <ul className="report-list">
            <li>Données : master_environmental_dataset.csv{meta ? `, médiane des 30 derniers jours (${meta.dataset.window_start} au ${meta.dataset.last_snapshot})` : ''}.</li>
            <li>Point de comparaison : le modèle utilisé aujourd'hui pour chaque usage.</li>
            <li>Qualité : score du benchmark de la tâche ; seuil fixé par l'entreprise pour chaque usage.</li>
            <li>{prefs.risk_aware ? 'Choix prudent : carbone et eau évalués au pire cas probable (moyenne + 1,645 écart-type).' : 'Choix sur les valeurs moyennes.'}</li>
            <li>Prix des API et taux de change ({num(prefs.usd_to_tnd)} DT pour 1 USD) : données externes, approximatives, à vérifier.</li>
            <li>Les empreintes sont des estimations modélisées du jeu de données, pas des mesures chez les fournisseurs. Les tokens de réflexion cachés sont estimés (attente avant réponse × vitesse).</li>
          </ul>
        </section>
      </article>
    </div>
  )
}
