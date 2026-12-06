function Term({ w, num, den }) {
  return (
    <span className="f-term">
      <span className="f-w">w<sub>{w}</sub></span>
      <span className="f-times">×</span>
      <span className="f-frac">
        <span className="f-num">{num}</span>
        <span className="f-den">{den}</span>
      </span>
    </span>
  )
}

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
        <li><strong>Choisir.</strong> Parmi eux, le modèle qui obtient le score le plus bas :
          <div className="formula" role="math"
            aria-label="Score égale w coût fois coût sur coût actuel, plus w CO2 fois CO2 sur CO2 actuel, plus w eau fois eau sur eau actuelle">
            <span className="f-lhs">Score</span>
            <span className="f-op">=</span>
            <Term w="coût" num="Coût" den="Coût actuel" />
            <span className="f-op">+</span>
            <Term w="CO₂" num="CO₂" den="CO₂ actuel" />
            <span className="f-op">+</span>
            <Term w="eau" num="Eau" den="Eau actuelle" />
          </div>
          <p className="formula-legend">
            Chaque fraction compare le modèle candidat au modèle utilisé aujourd'hui : 0,5 veut dire « deux fois moins ».
            Les poids <em>w</em> viennent du curseur « Ce qui compte le plus » et de la case « Tenir compte de l'eau ».
            Score actuel = somme des poids ; tout score plus bas est une amélioration.
            Les usages étant indépendants, ce choix est l'optimum exact de l'objectif global.
          </p></li>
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
          (approximatifs, 2025, à vérifier) et taux de change USD → TND (3 DT pour 1 USD, arrondi).</li>
        <li>Équivalents (voitures, eau potable) : facteurs tirés des colonnes « Equiv. » du jeu de données.</li>
      </ul>

      <h2>Perspectives</h2>
      <ul>
        <li><strong>Mesures réelles.</strong> Brancher GreenGate sur les factures et la consommation réelle des API de
          l'entreprise, pour remplacer les estimations du jeu de données par ses propres chiffres.</li>
        <li><strong>Test pilote automatique.</strong> Rejouer un échantillon des vraies requêtes de l'entreprise sur le modèle
          recommandé et comparer les réponses, pour confirmer la qualité avant de basculer.</li>
        <li><strong>Routeur en temps réel.</strong> Une passerelle API qui envoie chaque requête au bon modèle selon sa
          difficulté : questions simples vers un petit modèle, cas complexes vers un modèle puissant.</li>
        <li><strong>Nouveaux modèles.</strong> Utiliser le modèle de prédiction d'énergie (ml/energy_model.py) pour noter un
          modèle dès sa sortie, avant qu'il n'apparaisse dans les données.</li>
        <li><strong>Empreinte des prompts.</strong> Ajouter l'impact des tokens envoyés, en plus de leur coût.</li>
        <li><strong>Prix à jour.</strong> Récupérer automatiquement les prix publiés par chaque fournisseur et le taux de change du jour.</li>
        <li><strong>Reporting RSE.</strong> Exporter les résultats au format des rapports extra-financiers (CSRD en Europe,
          rapports RSE en Tunisie), comme brique d'un bilan carbone complet.</li>
      </ul>
    </div>
  )
}
