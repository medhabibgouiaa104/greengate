export default function MethodView({ meta }) {
  return (
    <div className="page prose">
      <section className="intro">
        <h1>Méthode et données</h1>
        <p>Tout ce que GreenGate calcule, et d'où viennent les chiffres.</p>
      </section>

      <h2>Le problème</h2>
      <p>
        Les modèles d'IA diffèrent énormément : dans le jeu de données, l'énergie d'une requête de 1 000 tokens va de
        0,1 Wh à plus de 30 Wh. Par habitude, beaucoup d'entreprises envoient tout au modèle le plus puissant, y compris
        les questions simples. Les modèles qui raisonnent ajoutent en plus des milliers de tokens de réflexion invisibles,
        mais facturés.
      </p>

      <h2>Comment GreenGate choisit</h2>
      <ol>
        <li><strong>Mesurer.</strong> Pour chaque usage : tokens envoyés, tokens de réponse, tokens de réflexion cachés,
          coût, énergie, carbone et eau, à partir des médianes des 30 derniers jours du jeu de données.</li>
        <li><strong>Filtrer.</strong> On garde les modèles dont le score au benchmark de la tâche atteint le seuil choisi
          (par exemple 90 % de la qualité du modèle actuel) et dont l'attente avant la première réponse (P95) respecte la limite.</li>
        <li><strong>Choisir.</strong> Parmi eux, le modèle qui minimise
          <code> w_coût × coût/coût_actuel + w_CO₂ × CO₂/CO₂_actuel + w_eau × eau/eau_actuelle</code>.
          Les usages étant indépendants, ce choix est l'optimum exact de l'objectif global.</li>
        <li><strong>Prouver.</strong> Comparaison avec le point de départ (le modèle utilisé aujourd'hui), en coût, tokens, énergie, CO₂ et eau, avec une fourchette d'incertitude.</li>
      </ol>

      <h2>Formules</h2>
      <ul>
        <li>Tokens facturés par requête = tokens envoyés + tokens de réponse + tokens de réflexion cachés.</li>
        <li>Coût = (tokens envoyés × prix d'entrée + (réponse + réflexion) × prix de sortie) ÷ 1 000 000.</li>
        <li>Tokens de réflexion cachés (modèles qui raisonnent) ≈ attente avant le premier token × tokens par seconde.</li>
        <li>Mode prudent : carbone et eau évalués à moyenne + 1,645 × écart-type (pire cas probable à 95 %), à partir des colonnes <code>Std</code>.</li>
        <li>Incertitude mensuelle = nombre de requêtes × écart-type par requête (incertitude de modélisation commune à toutes les requêtes).</li>
      </ul>

      <h2>Benchmarks utilisés par tâche</h2>
      <table className="report-table">
        <thead><tr><th scope="col">Tâche</th><th scope="col">Benchmark</th><th scope="col">Exemple d'usage</th></tr></thead>
        <tbody>
          {meta?.tasks.map((t) => (
            <tr key={t.key}><th scope="row">{t.label}</th><td>{t.metric}</td><td>{t.example}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="muted">HumanEval, Math 500 et MMLU-Pro ne sont pas utilisés : ils sont vides dans 80 à 90 % des lignes.</p>

      <h2>Données</h2>
      <ul>
        <li><strong>Jeu de données du hackathon</strong> : master_environmental_dataset.csv
          {meta && ` (${meta.dataset.rows.toLocaleString('fr-FR')} lignes, ${meta.dataset.models_total} modèles, ${meta.dataset.first_snapshot} au ${meta.dataset.last_snapshot})`}.</li>
        <li><strong>Données externes</strong> (déclarées dans DATA_DISCLOSURE.md) : prix publics des API par million de tokens
          (approximatifs, 2025, à vérifier) et taux de change USD → TND (modifiable dans le simulateur).</li>
        <li>Équivalents (voitures, eau potable) : facteurs tirés des colonnes « Equiv. » du jeu de données.</li>
      </ul>

      <h2>Limites</h2>
      <ul>
        <li>Les empreintes sont des estimations modélisées, pas des mesures chez les fournisseurs.</li>
        <li>Un benchmark n'est qu'une approximation de la qualité sur vos vraies données : à valider par un test pilote.</li>
        <li>Les tokens envoyés (prompt) comptent dans le coût, mais le jeu de données ne donne pas leur empreinte.</li>
        <li>L'IA n'est qu'une partie de l'empreinte d'une entreprise : GreenGate ne remplace pas un bilan carbone complet.</li>
      </ul>
    </div>
  )
}
