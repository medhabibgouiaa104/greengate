"""External data: public API list prices (USD per 1 million tokens: input, output).

NOT part of master_environmental_dataset.csv. Declared in DATA_DISCLOSURE.md.
Values are approximate public list prices as known in 2025 (standard tier, no batch or
cache discounts) and must be checked against each provider's pricing page before use.
Reasoning ("thinking") tokens are billed at the output rate by these providers.
Keyed by the dataset's `API ID` column.
"""

PRICES_USD_PER_MTOK: dict[str, tuple[float, float]] = {
    # Anthropic
    "claude-3-haiku-20240307": (0.25, 1.25),
    "claude-haiku-4-5-20251001": (1.00, 5.00),
    "claude-sonnet-4-20250514": (3.00, 15.00),
    "claude-sonnet-4-5-20250929": (3.00, 15.00),
    "claude-opus-4-20250514": (15.00, 75.00),
    "claude-opus-4-1-20250805": (15.00, 75.00),
    # OpenAI (served on Azure in the dataset)
    "gpt-3.5-turbo": (0.50, 1.50),
    "gpt-4": (30.00, 60.00),
    "gpt-4-turbo": (10.00, 30.00),
    "gpt-4o": (5.00, 15.00),
    "gpt-4o-2024-08-06": (2.50, 10.00),
    "gpt-4o-2024-11-20": (2.50, 10.00),
    "gpt-4o-mini-2024-07-18": (0.15, 0.60),
    "gpt-4.1-2025-04-14": (2.00, 8.00),
    "gpt-4.1-mini-2025-04-14": (0.40, 1.60),
    "gpt-4.1-nano-2025-04-14": (0.10, 0.40),
    "gpt-5-2025-08-07": (1.25, 10.00),
    "gpt-5-mini-2025-08-07": (0.25, 2.00),
    "gpt-5-nano-2025-08-07": (0.05, 0.40),
    "o1-2024-12-17": (15.00, 60.00),
    "o3-2025-04-16": (2.00, 8.00),
    "o3-mini": (1.10, 4.40),
    "o3-pro-2025-06-10": (20.00, 80.00),
    "o4-mini-2025-04-16": (1.10, 4.40),
    # Google
    "gemini-2.5-pro": (1.25, 10.00),
    "google/gemini-2.5-flash": (0.30, 2.50),
    # xAI
    "grok-3-fast-beta": (5.00, 25.00),
    "grok-3-mini-beta": (0.30, 0.50),
    "grok-3-mini-fast-beta": (0.60, 4.00),
    "grok-4-0709": (3.00, 15.00),
    # DeepSeek (own API, V3.2 pricing) and Azure-hosted
    "deepseek-chat": (0.28, 0.42),
    "deepseek-reasoner": (0.28, 0.42),
    "DeepSeek-R1-0528": (1.35, 5.40),
    "DeepSeek-V3-0324": (1.14, 4.56),
    # Mistral
    "mistral.mistral-large-2407-v1:0": (2.00, 6.00),
    "mistral-medium-2505": (0.40, 2.00),
    # Moonshot (AWS Bedrock)
    "moonshot.kimi-k2-thinking": (0.60, 2.50),
    # Meta Llama (AWS Bedrock)
    "meta.llama3-8b-instruct-v1:0": (0.30, 0.60),
    "meta.llama3-70b-instruct-v1:0": (2.65, 3.50),
    "meta.llama3-1-8b-instruct-v1:0": (0.22, 0.22),
    "meta.llama3-1-70b-instruct-v1:0": (0.72, 0.72),
    "us.meta.llama3-1-70b-instruct-v1:0": (0.99, 0.99),
    "meta.llama3-1-405b-instruct-v1:0": (2.40, 2.40),
    "us.meta.llama3-1-405b-instruct-v1:0": (3.00, 3.00),
    "us.meta.llama3-2-1b-instruct-v1:0": (0.10, 0.10),
    "us.meta.llama3-2-3b-instruct-v1:0": (0.15, 0.15),
    "us.meta.llama3-2-11b-instruct-v1:0": (0.16, 0.16),
    "us.meta.llama3-2-90b-instruct-v1:0": (0.72, 0.72),
    "us.meta.llama3-3-70b-instruct-v1:0": (0.72, 0.72),
    "us.meta.llama4-maverick-17b-instruct-v1:0": (0.24, 0.97),
    "us.meta.llama4-scout-17b-instruct-v1:0": (0.17, 0.66),
}
