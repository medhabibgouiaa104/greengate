# GreenGate: the right AI for the right job

> *FR : GreenGate aide les entreprises (Tunisie et Europe) à choisir, pour chaque usage de l'IA, le modèle qui garde la qualité nécessaire au coût, au CO₂ et à l'eau les plus bas.*

Built for **MindShift 3.0** (GDSC ENET'Com, Data Science & AI Hackathon, December 5–6, 2026) on `master_environmental_dataset.csv`.

## The problem
Most companies send every request to their most powerful model, just in case. That gets expensive. In the dataset, the same 1,000-token answer uses **0.1 Wh** on one model and **35 Wh** on another. Reasoning models also "think" before they answer, and those **hidden tokens** (often thousands per request) are billed even though nobody reads them. In Tunisia the API bill is paid in foreign currency, which is scarce. In Europe, large companies must publish their carbon footprint (CSRD), and their AI use counts toward it.

## What GreenGate does
1. **Measure**: the company describes its AI use cases (task, monthly volume, answer length, current model). GreenGate computes billed tokens (including hidden reasoning tokens), cost in USD and TND, energy, carbon and water, with an uncertainty band.
2. **Choose**: for each use case, it keeps only models that reach the company's quality floor on the task's benchmark (e.g. 90% of today's quality) and its latency limit (P95 time to first chunk), then picks the one minimizing a weighted cost / carbon / water objective. A "prudent" mode optimizes the 95% worst case using the dataset's `Std` columns.
3. **Prove**: before/after "bills", a quality-vs-carbon chart per use case, and a printable report for management, the CSR team or a European client.

GreenGate is paid on results: it charges 20% of the money it saves the client.

**Baseline**: the model the company uses today (by default, the best-scoring model for the task).
**Success metric**: % reduction in cost, CO₂ and water **at ≥ the chosen share of today's quality, within the latency limit**.

Example result (preset in the app, dataset window 19 Oct – 18 Nov 2026):

| Scenario | Cost | CO₂ | Water | Quality kept |
|---|---|---|---|---|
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
  React (Vite) frontend: Simulator · Model comparison · Printable report
```

- **Backend**: Python, FastAPI, pandas. The CSV is loaded once at startup (~2 s).
- **Frontend**: React 18 + Vite, Recharts for charts. In production FastAPI serves the built app, so the demo is one process.
- **Why no ML model in the decision loop?** We wanted every recommendation to be explainable to a jury and to a client. The footprint of each model is already in the data, so the work is in the decision: filter, optimize, compare with today's model. We still trained a model (see `ml/energy_model.py` below): it predicts the energy of a model it has never seen, so GreenGate could rate a new model before it shows up in the data.

## Project structure

```
backend/            FastAPI app: data loading and cleaning, optimizer, API, external prices
frontend/           React + Vite app (simulator, model comparison, printable report)
ml/                 energy_model.py (scripted ML pipeline), results.json, exploration.ipynb
tests/              API and optimizer tests (pytest)
master_environmental_dataset.csv  the hackathon dataset (72 MB)
Hackathon_ML_Template.ipynb       hackathon ML template we started from to clean and explore the data
DATA_DISCLOSURE.md  external data used besides the hackathon dataset
```

## Run it

Requirements: Python 3.10+, Node.js 18+.

**Dataset**: `master_environmental_dataset.csv` (72 MB) is the MindShift 3.0 dataset given by the organisers. It is included in the project root, where the app expects it; to use another copy, point to it with the `DATA_PATH` environment variable.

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

**ML (energy of an unseen model)**: `python ml/energy_model.py`. Ten commented steps: cleaning, leakage removal (56 columns), a physics feature (busy time × power × PUE), a split by model so the 17 test models are never seen, grouped cross-validation, and a comparison with two baselines. On unseen models: MAE 0.43 Wh, R² 0.984 (predicting the mean: MAE 5.77 Wh; physics only: 0.58 Wh). Scores are written to `ml/results.json`. The notebook `ml/exploration.ipynb` is the first exploration of the dataset (run it from the `ml/` folder).

## API

| Method and path | Purpose |
|---|---|
| `GET /api/health` | Dataset loaded, number of models |
| `GET /api/meta` | Tasks and benchmarks, answer lengths, available models, dataset coverage |
| `GET /api/presets` | Example company (Lyon e-commerce) |
| `GET /api/models?task=&length=` | Quality, footprint, hidden tokens, latency and price for every model |
| `GET /api/models/trend?model=&length=` | Monthly energy / carbon / water history of one model |
| `POST /api/optimize` | Scenario in, per-use-case recommendation and before/after totals out |

## Data and assumptions
- Footprint: median of the last 30 days of snapshots per model and answer length (`Mean/Std Combined Energy, Carbon, Water (Site & Source)`).
- Quality: latest known score of the task's benchmark. HumanEval, Math 500 and MMLU-Pro are not used (80–90% empty).
- Hidden tokens: for reasoning models only, `First AnswerToken (s) × MedianTokens/s`. This is an estimate.
- Monthly uncertainty = requests × per-request standard deviation (modelling uncertainty is shared by all requests).
- External data (prices, exchange rate): see [DATA_DISCLOSURE.md](DATA_DISCLOSURE.md).

## Perspectives
- **Real measurements**: connect GreenGate to the company's actual API bills and usage, replacing dataset estimates with its own figures.
- **Automatic pilot**: replay a sample of real requests on the recommended model and compare answers before switching.
- **Real-time router**: an API gateway that sends each request to the right model by difficulty (simple questions to a small model, hard cases to a strong one).
- **New models**: use the energy model (`ml/energy_model.py`) to rate a model as soon as it is released, before it appears in the data.
- **Prompt footprint**: add the impact of input tokens, not only their cost.
- **Live prices**: fetch each provider's published prices and the daily exchange rate automatically.
- **CSR reporting**: export results in the format of non-financial reports (CSRD in Europe, CSR reports in Tunisia), so they can go straight into a company's carbon assessment.

## Demo and slides
- Demo video: [demo.mp4](demo.mp4) (92 MB, open it and click "View raw" to download)
- Pitch slides: [GreenGate pitch deck.pptx](GreenGate%20pitch%20deck.pptx) (PowerPoint, 42 MB, the demo video is embedded on slide 8)

## Licence
MIT, see [LICENSE](LICENSE).
