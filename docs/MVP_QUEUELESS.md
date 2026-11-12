# Queue-free MVP architecture

This project version runs ChatWave as a single API runtime plus the web frontend and PostgreSQL. Redis/Valkey, BullMQ, and the dedicated worker runtime have been removed from the local and pilot Compose stacks.

## Request and event flow

- Inbox and quick-send messages are persisted, then delivered directly from the API to Meta through the existing `DeliveryService` checks.
- Meta webhook payloads are signature-verified, persisted in PostgreSQL, and processed in the API request. The event row is marked processed or failed for visibility/replay.
- Template submission and manual template synchronization call Meta synchronously from the API. The Templates page keeps its manual Sync action.
- Contact CSV/XLSX imports are processed in the API after commit; this is intended for small MVP imports.
- An in-process API scheduler checks PostgreSQL for due campaign steps and queued/due messages every ten seconds. It is not a separate service and requires no Redis.
- Inbox has a Refresh action that invalidates/refetches conversation and thread query data. Existing short polling remains as a convenience.

## MVP tradeoffs

- Direct API sends have no BullMQ retry/backoff or durable queue. Failed sends are persisted with their failure state; operators can inspect the result and retry manually where the UI supports it.
- Large quick sends, campaign batches, imports, and slow webhook processing can occupy an API request. Keep pilot volumes modest.
- The in-process scheduler only runs while the API instance is alive. It is appropriate for one local/pilot instance, not multiple horizontally scaled API replicas (which could each schedule work).
- Database rows remain the source of truth. PostgreSQL is not replaced or reset by this architecture change.
- When reliability, throughput, retries, or multiple API instances become necessary, restore a queue/outbox and worker as a separate scaling step.
