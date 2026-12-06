# Data disclosure

## Provided dataset
- `master_environmental_dataset.csv` (MindShift 3.0): all footprint (energy, carbon, water and their standard deviations), quality (benchmarks), performance (latency, throughput), infrastructure and "equivalent" factors used by GreenGate.

## External data
| Data | Where it is used | Source and status |
|---|---|---|
| API list prices, USD per 1M input/output tokens (`backend/prices.py`) | Cost of each request and the cost part of the objective | Approximate public list prices of each provider as known in 2025 (standard tier, no batch or cache discounts). **Not verified at submission time; check providers' pricing pages before any real use.** |
| USD → TND exchange rate (default 3.0) | Display of costs in Tunisian dinars | Rounded order of magnitude, fixed in the app (`frontend/src/App.jsx`). |

No other external data, and no personal data, is used.
