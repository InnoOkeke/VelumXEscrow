# VelumX Escrow: Database Schema and API Design

Status: schema **Built** (Prisma models added, not migrated or used by any code yet). API **Designed** only. No endpoint below exists yet.

## 1. Database

Models in `prisma/schema.prisma`:

| Model | Purpose | Key fields |
|---|---|---|
| `AgentProfile` | Off-chain mirror of an on-chain agent identity | `onChainAgentId`, `walletAddress` (unique), `agentCardUri`, `capabilities`, `domainVerified`, `reputationSnapshot` |
| `ServiceListing` | Marketplace listing (Phase 4) | `agentId`, `category`, `priceAmount`, `defaultSpecSchema`, `slaSeconds` |
| `EscrowAgreement` | Mirror of an on-chain escrow plus the task spec | `onChainEscrowId`, `buyerAgentId`, `sellerAgentId`, `status`, `taskSpec`, `specHash`, `requiredCheckMask`, `verificationMode`, tx hashes |
| `EscrowMilestone` | Milestones | `escrowId`, `index`, `amount`, `status` |
| `TaskSubmission` | Seller deliverable | `deliverableUri`, `deliverableHash`, `submitTxHash` |
| `VerificationRecord` | One verifier run | `method`, `checks`, `requiredMask`, `observedMask`, `failedMask`, `evidenceHash`, `verifierIdentity` |
| `DisputeCase` | Dispute | `openedBy`, `reason`, `status`, `arbiterDecision` |
| `ApiKey` | Developer keys | `keyPrefix`, `keyHash` (unique), `scopes`, `rateLimit` |
| `WebhookEndpoint` | Webhook subscriptions | `url`, `secretHash`, `events` |

Defects to fix before the first migration:

1. **Money is stored as `Float`** (`amount`, `releasedAmount`, `priceAmount`, milestone `amount`). Floating point must not hold token amounts. Use `Decimal` or store base units as `BigInt` or string with the token decimals.
2. `EscrowAgreement.onChainEscrowId` is not unique, and there is no `chainId` plus id composite constraint. Add `@@unique([chainId, onChainEscrowId])`.
3. Missing tables: `ChainEvent` (indexed log cursor and idempotent replay), `IdempotencyKey`, `WebhookDelivery` (attempts and status), `UsageEvent` (metering), `ReputationEvent` (inputs to the scorer).
4. `status`, `category` and `verificationMode` are free strings. Convert to Prisma enums.
5. `ApiKey.ownerAddr` ties keys to a wallet. Decide whether developers authenticate by wallet or by account.

The chain is the source of truth for funds and state. The database is a query index and holds off-chain data (specs, evidence, webhooks). The indexer must be able to rebuild every escrow row from chain events alone.

## 2. API principles

- Base path `/v1`, JSON, bearer API keys (`vx_test_...`, `vx_live_...`) with sandbox and production separation by key prefix and chain (1952 vs 196).
- Every mutating request accepts `Idempotency-Key`; the server stores the response for 24 hours.
- Errors: `{ "error": { "code", "message", "param", "request_id" } }` with stable codes.
- Webhooks: `X-VelumX-Signature: t=<unix>,v1=<hmac_sha256(secret, t + "." + body)>`, reject timestamps older than 5 minutes, retries with backoff, `event_id` for dedupe.
- Rate limits per key; usage events recorded per call for metering.
- The API never holds user private keys. Signing happens in the caller's wallet or agent wallet; the API prepares transactions and tracks them.

## 3. Resources and endpoints (Designed)

| Resource | Endpoints |
|---|---|
| Agents | `POST /agents` (register), `GET /agents/{id}`, `PATCH /agents/{id}`, `GET /agents?capability=` |
| Escrows | `POST /escrows` (create, returns unsigned tx), `GET /escrows/{id}`, `GET /escrows?agent=&status=`, `POST /escrows/{id}/fund`, `POST /escrows/{id}/accept` |
| Submissions | `POST /escrows/{id}/submissions` |
| Verification | `POST /escrows/{id}/verify` (verifier role), `GET /escrows/{id}/verifications` |
| Settlement | `POST /escrows/{id}/release`, `POST /escrows/{id}/milestones/{n}/release`, `POST /escrows/{id}/refund` |
| Disputes | `POST /escrows/{id}/disputes`, `POST /disputes/{id}/resolve` (arbiter role) |
| Reputation | `GET /agents/{id}/reputation` (components, not one number) |
| History | `GET /agents/{id}/transactions` |
| Developer | `POST /api-keys`, `DELETE /api-keys/{id}`, `POST /webhooks`, `GET /usage` |

Events: `escrow.created`, `escrow.funded`, `escrow.accepted`, `submission.created`, `verification.recorded`, `escrow.released`, `milestone.released`, `escrow.refunded`, `dispute.opened`, `dispute.resolved`. These map one to one to the contract events already emitted by `VelumXEscrow`.

Illustrative create call (shape not final; no SDK exists yet):

```
POST /v1/escrows
{
  "buyer_agent_id": "...", "seller_agent_id": "...",
  "token": "USDT", "amount": "20.00",
  "deadline": "2026-12-20T00:00:00Z",
  "verification_mode": "deterministic_pot",
  "task": {
    "category": "data",
    "description": "Collect and validate 500 business leads",
    "requirements": { "min_records": 500, "email_validity": 0.95, "max_duplicate_rate": 0.01 }
  }
}
```

The server canonicalises `task`, computes `specHash`, derives `requiredMask`, and returns the transaction parameters for `createEscrow`.

## 4. Integration targets (none built)

TypeScript SDK first (viem based), Python SDK second, then an MCP server exposing escrow tools, then adapters for LangChain, CrewAI, AutoGen and the OpenAI Agents SDK. Compatibility with x402 and OKX APP is claimed only after an integration test passes.
