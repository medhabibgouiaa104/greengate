# GreenGate: the right AI for the right job

> *FR : GreenGate aide les entreprises (Tunisie et Europe) à choisir, pour chaque usage de l'IA, le modèle qui garde la qualité nécessaire au coût, au CO₂ et à l'eau les plus bas.*

Built for **MindShift 3.0** (GDSC ENET'Com, Data Science & AI Hackathon, December 5–6, 2026) on `master_environmental_dataset.csv`.

## The problem
Companies send every request to the most powerful model "to be safe". In the dataset, one 1,000-token answer costs anywhere from **0.1 Wh to 35 Wh** depending on the model and host. Reasoning models also add thousands of **hidden "thinking" tokens** per request, which are billed but never seen. For Tunisian companies these API bills are paid in scarce foreign currency; for European companies the AI footprint now has to be reported (CSR/ESG).

## What GreenGate does
1. **Measure**: the company describes its AI use cases (task, monthly volume, answer length, current model). GreenGate computes billed tokens (including hidden reasoning tokens), cost in USD and TND, energy, carbon and water, with an uncertainty band.
2. **Choose**: for each use case, it keeps only models that reach the company's quality floor on the task's benchmark (e.g. 90% of today's quality) and its latency limit (P95 time to first chunk), then picks the one minimizing a weighted cost / carbon / water objective. A "prudent" mode optimizes the 95% worst case using the dataset's `Std` columns.
3. **Prove**: before/after "bills", a quality-vs-carbon chart per use case, and a printable report for management, the CSR team or a European client. Business model shown in the app: GreenGate takes a share of the savings.

**Baseline**: the model the company uses today (by default, the best-scoring model for the task).
**Success metric**: % reduction in cost, CO₂ and water **at ≥ the chosen share of today's quality, within the latency limit**.

Example results (presets in the app, dataset window 19 Oct – 18 Nov 2026):

| Scenario | Cost | CO₂ | Water | Quality kept |
|---|---|---|---|---|
| Call centre in Sfax (200k req/month, GPT-5 high today) | −98% | −96% | −98% | ≥ 100% |
| Offshore IT services in Tunis (code + docs) | −84% | −58% | −65% | ≥ 93% |
| E-commerce in Lyon (1M support req/month + docs) | −76% | −87% | −93% | ≥ 93% |

## Architecture

```
master_environmental_dataset.csv
        │  backend/data.py      clean (%, "--", "1,079", "128k", unicode minus), 30-day medians,
        ▼                       latest benchmark per model, hidden-token estimate, prices
  model catalog (model × answer length)
        │  backend/optimizer.py quality + latency filter, weighted objective, baseline comparison
        ▼
  FastAPI  /api/meta  /api/presets  /api/models  /api/models/trend  /api/optimize
        │
        ▼
  React (Vite) frontend: Simulator · Model comparison · Printable report · Method
```

- **Backend**: Python, FastAPI, pandas. The CSV is loaded once at startup (~2 s).
- **Frontend**: React 18 + Vite, Recharts for charts. In production FastAPI serves the built app, so the demo is one process.
- **Why no ML model in the decision loop?** The brief rewards results you can explain and defend. The footprint values are already in the data; the value added is the decision (filter + optimize) and the baseline comparison. A separate notebook (`Hackathon_ML_Environmental.ipynb`) shows that energy per prompt is predictable for unseen models (R² 0.985 with a grouped split), which is how GreenGate could rate a new model before it appears in the data.

## Run it

Requirements: Python 3.10+, Node.js 18+. Put `master_environmental_dataset.csv` in the project root (or set `DATA_PATH`).

```bash
python -m venv .venv
.venv\Scripts\activate            # Windows (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt

cd frontend
npm install
npm run build                     # builds frontend/dist, served by FastAPI
cd ..

python -m uvicorn backend.main:app --port 8000
```

Open http://127.0.0.1:8000 (API docs: http://127.0.0.1:8000/docs).

**Development mode** (hot reload): run the API as above, then `cd frontend && npm run dev` and open http://localhost:5173 (requests to `/api` are proxied to port 8000).

**Tests**: `python -m pytest tests`

**ML (energy of an unseen model)**: `python ml/energy_model.py`. Ten commented steps: cleaning, leakage removal (56 columns), a physics feature (busy time × power × PUE), a split by model so the 17 test models are never seen, grouped cross-validation, and a comparison with two baselines. On unseen models: MAE 0.43 Wh, R² 0.984 (predicting the mean: MAE 5.77 Wh; physics only: 0.58 Wh). Scores are written to `ml/results.json`.

## API

| Method and path | Purpose |
|---|---|
| `GET /api/health` | Dataset loaded, number of models |
| `GET /api/meta` | Tasks and benchmarks, answer lengths, available models, dataset coverage |
| `GET /api/presets` | Example companies (Sfax call centre, Tunis IT services, Lyon e-commerce) |
| `GET /api/models?task=&length=` | Quality, footprint, hidden tokens, latency and price for every model |
| `GET /api/models/trend?model=&length=` | Monthly energy / carbon / water history of one model |
| `POST /api/optimize` | Scenario in, per-use-case recommendation and before/after totals out |

## Data and assumptions
- Footprint: median of the last 30 days of snapshots per model and answer length (`Mean/Std Combined Energy, Carbon, Water (Site & Source)`).
- Quality: latest known score of the task's benchmark. HumanEval, Math 500 and MMLU-Pro are not used (80–90% empty).
- Hidden tokens: for reasoning models only, `First AnswerToken (s) × MedianTokens/s`. This is an estimate.
- Monthly uncertainty = requests × per-request standard deviation (modelling uncertainty is shared by all requests).
- External data (prices, exchange rate): see [DATA_DISCLOSURE.md](DATA_DISCLOSURE.md).

## Limits
- Footprints are modelled estimates from the dataset, not provider measurements.
- Benchmarks approximate quality; a pilot on real traffic should confirm a switch.
- Prompt (input) tokens count in cost, but the dataset gives no footprint for them.
- AI is one part of a company's footprint; GreenGate does not replace a full carbon assessment.

## Licence
MIT, see [LICENSE](LICENSE).
