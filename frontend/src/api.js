async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`
    try {
      const body = await res.json()
      if (body.detail) {
        detail = Array.isArray(body.detail)
          ? body.detail.map((d) => `${d.loc?.slice(1).join(' › ')} : ${d.msg}`).join(' ; ')
          : body.detail
      }
    } catch { /* body was not JSON */ }
    throw new Error(detail)
  }
  return res.json()
}

export const api = {
  meta: () => request('/meta'),
  presets: () => request('/presets'),
  models: (task, length) => request(`/models?task=${encodeURIComponent(task)}&length=${encodeURIComponent(length)}`),
  trend: (model, length) => request(`/models/trend?model=${encodeURIComponent(model)}&length=${encodeURIComponent(length)}`),
  optimize: (scenario) => request('/optimize', { method: 'POST', body: JSON.stringify(scenario) }),
}
