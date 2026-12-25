# Project VOICE Documentation Catalog & AI Router

> **Agent Instruction:** Read this catalog to locate relevant documentation before designing changes or executing operational tasks. Load only the specific document needed into your context.
>
> *When creating a new document under `docs/`, add its catalog entry to the catalog table.*

## Documentation Catalog

| Document | Type | Status | Description | Related Code |
|---|---|---|---|---|
| [architecture/async-suggestion-pipeline.md](architecture/async-suggestion-pipeline.md) | architecture | active | Architecture of the real-time suggestion pipeline, covering trigger sources, dynamic cadence debouncing, dual-layer cancellation defense, concurrency invariants, and loading lifecycle guarantees. | src/pv-app.ts, src/macro-api-client.ts |
