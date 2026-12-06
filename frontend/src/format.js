const nf = (digits) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: 0 })

/** Readable number with an adaptive number of decimals. */
export function num(value, digits) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const abs = Math.abs(value)
  const d = digits ?? (abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 1 ? 2 : 3)
  return nf(d).format(value)
}

/** 1 234 567 -> "1,2 M" */
export function compact(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

export function money(value, currency = 'USD') {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const digits = Math.abs(value) >= 100 ? 0 : 2
  if (currency === 'TND') return `${nf(digits).format(value)} DT`
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: digits,
  }).format(value)
}

/** Saving as a signed percentage: positive = reduction. */
export function savedPct(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const rounded = Math.round(value)
  if (rounded === 0) return '±0 %'
  return rounded > 0 ? `−${rounded} %` : `+${Math.abs(rounded)} %`
}

export function mass(kg) {
  if (kg === null || kg === undefined) return '—'
  return Math.abs(kg) >= 1000 ? `${num(kg / 1000)} t` : `${num(kg)} kg`
}

export function volume(liters) {
  if (liters === null || liters === undefined) return '—'
  return Math.abs(liters) >= 1000 ? `${num(liters / 1000)} m³` : `${num(liters)} L`
}
