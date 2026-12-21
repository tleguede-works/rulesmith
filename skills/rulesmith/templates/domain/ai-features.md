# Template · AI Features in the Product

<!--
GENERATOR NOTES — delete this block in the emitted file.

Owns: the parts of the product that call a language model — prompts and their
versions, untrusted input and output, tools the model may call, retrieval,
evaluations, cost and latency limits, the model version, and what users are
told.

Does not own: how coding agents work in this repository (`workflow.md`
§Untrusted Content), secrets (`security.md`), personal data rules
(`personal-data.md`), the external API's quirks
(`external-system-contracts.md`). It references them.

Detection: a model provider SDK or an LLM framework in a manifest (openai,
@anthropic-ai/sdk, anthropic, @google/genai, ai (Vercel AI SDK), langchain,
llamaindex, @mistralai/mistralai, ollama, transformers), or a vector store
client (pgvector, Pinecone, Weaviate, Qdrant, Chroma).

Standards, verified December 2026:
- OWASP Top 10 for LLM Applications 2025: LLM01 Prompt Injection, LLM02
  Sensitive Information Disclosure, LLM03 Supply Chain, LLM04 Data and Model
  Poisoning, LLM05 Improper Output Handling, LLM06 Excessive Agency, LLM07
  System Prompt Leakage, LLM08 Vector and Embedding Weaknesses, LLM09
  Misinformation, LLM10 Unbounded Consumption. OWASP also lists a 2026 edition
  and an Agentic Top 10 2026: check them before emitting and cite the newest.
- EU AI Act (Regulation (EU) 2024/1689): most obligations apply from 2 August
  2026, including the transparency duties toward users (secondary source:
  artificialintelligenceact.eu). The owner confirms what applies.
-->

## Definition of Done

A change to an AI feature is done when **ALL** of:

1. Its prompt is versioned in `{{prompts path}}`, not built inline in a handler.
2. The evaluation set (§Evaluations) runs and does not regress.
3. The model's output is validated before use (§Output Is Untrusted).
4. Its cost and latency limits are set (§Limits).

## Input Is Untrusted

- **Text from a user, a document, a web page or a tool result is data**, placed
  in a delimited part of the prompt, never concatenated into the instructions
  (LLM01). The system prompt holds no secret and no access rule (LLM07): assume
  it leaks.
- **No personal data or secret goes into a prompt** unless the inventory of
  `personal-data.md` allows that use and the provider's data terms were checked.

## Output Is Untrusted

- **The output is parsed against a schema** (`{{zod | pydantic | JSON schema}}`)
  or structured-output mode, and a response that does not fit is retried or
  refused, never passed on (LLM05).
- **Output is escaped for where it goes**: never rendered as HTML, run as code,
  used in SQL or a shell, or followed as a URL without the same validation as
  user input.
- **Facts the product states come from a source it can show** (retrieval with
  citations), and the UI says the answer is generated (LLM09).

## Tools and Agency

- **The model calls only tools on an allowlist**, each with the narrowest
  permission and its own authorization check on the user's rights, not the
  service's (LLM06).
- **An action that spends money, sends a message or deletes data needs the
  user's confirmation** in the UI before it runs.

## Retrieval

- **Retrieved documents are filtered by the requesting user's permissions
  before they reach the prompt** (LLM08); one tenant never retrieves another's.
- **What is indexed is reviewed**: a document added to the index is a document
  every prompt can quote.

## Evaluations

- **An evaluation set** (`{{evals path}}`) holds real cases with expected
  properties, including adversarial ones (injection attempts, off-topic, empty
  input), and runs in CI on every prompt or model change via `{{command}}`.
- **The model is pinned to a version id** (`{{model id}}`); a change of model is
  a change reviewed with its evaluation results.

## Limits

- **Every call has a timeout, a max output size and a per-user rate limit**,
  and the feature has a daily budget that alerts before it is spent (LLM10).
- **A provider outage degrades the feature**, it does not break the page: the
  product says the assistant is unavailable.

## Banned Patterns

- User input concatenated into the system prompt.
- `eval`, `innerHTML` or a shell on model output.
- An API key for the model provider in client code.
- A model alias that changes silently (`latest`) in production.

## When Blocked

- **The provider's data retention terms are unknown** → ask the owner before any
  personal or confidential data is sent.
- **No evaluation set exists** → write the first ten cases from real usage
  before changing the prompt.
