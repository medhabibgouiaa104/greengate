import {
  CartesianGrid, LabelList, Legend, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis,
} from 'recharts'
import { money, num } from '../format.js'

const OUTPUT_TOKENS = { Short: '300', Medium: '1 000', Long: '1 500', 'Extra Long': '2 000' }

const AXIS = { stroke: 'var(--line)', tick: { fill: 'var(--muted)', fontSize: 12 }, tickLine: false }

function Tip({ active, payload }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div className="chart-tip">
      <strong>{p.model}</strong>
      <span>{p.company}, hébergé sur {p.host}</span>
      <span>Qualité : {num(p.quality, 0)}</span>
      <span>Carbone : {num(p.carbon_g)} g CO₂ par requête</span>
      <span>Coût : {money((p.cost_usd ?? NaN) * 1000)} pour 1 000 requêtes</span>
      {p.hidden_tokens > 0 && <span>Réflexion cachée : ~{num(p.hidden_tokens, 0)} tokens</span>}
      {p.reasons.length > 0 && <span className="tip-warn">Exclu : {p.reasons.join(', ')}</span>}
    </div>
  )
}

const diamond = ({ cx, cy }) => (
  <path d={`M${cx} ${cy - 9}L${cx + 9} ${cy}L${cx} ${cy + 9}L${cx - 9} ${cy}Z`} fill="var(--before)" stroke="var(--surface)" strokeWidth={2} />
)
const bigDot = ({ cx, cy }) => <circle cx={cx} cy={cy} r={8} fill="var(--after)" stroke="var(--surface)" strokeWidth={2} />

// Single-line direct label (recharts' default label wraps long model names).
const nameLabel = (dy) => function NameLabel({ x, y, width, height, value }) {
  return (
    <text x={x + (width ?? 0) / 2} y={y + (height ?? 0) / 2 + dy} textAnchor="middle" fill="var(--ink)" fontSize={12} fontWeight={600}
      stroke="var(--panel)" strokeWidth={4} paintOrder="stroke">
      {value}
    </text>
  )
}

const LOG_TICKS = [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30]

export default function TradeoffChart({ line }) {
  const pts = line.options.filter((o) => o.carbon_g > 0 && o.quality != null)
  const excluded = pts.filter((o) => !o.feasible && !o.is_baseline)
  const possible = pts.filter((o) => o.feasible && !o.is_choice && !o.is_baseline)
  const baseline = pts.filter((o) => o.is_baseline && !o.is_choice)
  const choice = pts.filter((o) => o.is_choice)
  const xs = pts.map((o) => o.carbon_g)
  const lo = Math.min(...xs), hi = Math.max(...xs)
  const ticks = LOG_TICKS.filter((t) => t >= lo / 1.5 && t <= hi * 1.5)
  const domain = [Math.min(lo, ticks[0] ?? lo) * 0.9, Math.max(hi, ticks[ticks.length - 1] ?? hi) * 1.1]

  return (
    <figure className="chart">
      <figcaption>
        <h3>{line.line.name} : qualité contre carbone</h3>
        <p>
          Chaque point est un modèle (benchmark {line.benchmark}, réponses de {OUTPUT_TOKENS[line.line.length]} tokens).
          En haut à gauche : meilleure qualité pour moins de CO₂. La ligne pointillée est le seuil de qualité.
        </p>
      </figcaption>
      <div className="chart-box">
        <ResponsiveContainer width="100%" height={340}>
          <ScatterChart margin={{ top: 16, right: 24, bottom: 28, left: 4 }}>
            <CartesianGrid stroke="var(--grid)" strokeDasharray="0" />
            <XAxis type="number" dataKey="carbon_g" name="Carbone" scale="log" domain={domain} ticks={ticks} allowDataOverflow {...AXIS}
              tickFormatter={(v) => num(v)} label={{ value: 'g CO₂ par requête (échelle log)', position: 'insideBottom', offset: -16, fill: 'var(--muted)', fontSize: 12 }} />
            <YAxis type="number" dataKey="quality" name="Qualité" width={44} {...AXIS} />
            <Tooltip content={<Tip />} cursor={{ stroke: 'var(--line)' }} />
            <Legend verticalAlign="top" height={32} iconSize={10} wrapperStyle={{ fontSize: 13, color: 'var(--ink)' }} />
            {line.quality_floor_value != null && (
              <ReferenceLine y={line.quality_floor_value} stroke="var(--muted)" strokeDasharray="4 4"
                label={{ value: 'Seuil qualité', position: 'insideTopRight', fill: 'var(--muted)', fontSize: 12 }} />
            )}
            <Scatter name="Exclus" data={excluded} fill="var(--excluded)" shape="circle" isAnimationActive={false} />
            <Scatter name="Autres modèles possibles" data={possible} fill="var(--after-soft)" stroke="var(--after)" isAnimationActive={false} />
            <Scatter name="Aujourd'hui" data={baseline} shape={diamond} fill="var(--before)" legendType="diamond" isAnimationActive={false}>
              <LabelList dataKey="model" content={nameLabel(-14)} />
            </Scatter>
            <Scatter name="Recommandé" data={choice} shape={bigDot} fill="var(--after)" legendType="circle" isAnimationActive={false}>
              <LabelList dataKey="model" content={nameLabel(24)} />
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    </figure>
  )
}
