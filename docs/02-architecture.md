# VelumX Escrow: Technical Architecture

Status key: **Built** (in repo, tested), **Designed** (specified here, not built), **Planned** (later phase).

## 1. System overview

```
 Agents / SDK / MCP / Web UI                         Modular monolith (one deployable)
 ───────────────┐                         ┌───────────────────────────────────────────┐
  Buyer agent   │   REST + webhooks       │ API module        (auth, keys, idempotency)│  Designed
  Seller agent  ├────────────────────────►│ Escrow module     (agreements, milestones) │  Designed
  Verifier      │                         │ PoT module        (spec, check runners)    │  Designed
  Arbiter UI    │                         │ Reputation module (score computation)      │  Designed
 ───────────────┘                         │ Indexer           (chain events -> DB)     │  Designed
                                          │ Jobs              (retries, webhooks)      │  Designed
                                          └───────┬───────────────────┬───────────────┘
                                                  │ viem               │ SQL
                                  ┌───────────────▼─────────┐   ┌──────▼──────┐   ┌──────────────┐
                                  │ X Layer (196 / 1952)    │   │ PostgreSQL  │   │ Object store │
                                  │ VelumX contracts  Built │   │ (Prisma)    │   │ deliverables │
                                  │ TapeOut processor       │   └─────────────┘   └──────────────┘
                                  └─────────────────────────┘
```

Decision: one NestJS (or Fastify) service with internal modules plus a separate indexer worker process from the same codebase. Not microservices. Split only when a module has a different scaling or trust profile (the verifier is the first likely split because it runs untrusted deliverables).

## 2. Stack

| Layer | Choice | Reason |
|---|---|---|
| Contracts | Solidity 0.8.24, EVM `cancun`, OpenZeppelin 5.x, Hardhat | Already in repo and passing. OpenZeppelin 5.6.1 uses `mcopy`, which requires `cancun`. Foundry can be added for invariant fuzzing |
| Chain client | viem and wagmi | viem ships `xLayer` and `xLayerTestnet` definitions (checked) |
| Backend | Next.js App Router API handlers (`/api/v1/*`, `/api/agent/mcp`), PostgreSQL, Prisma | Modular monolith in one deployable |
| Frontend | Next.js 14 and Tailwind CSS (`/` marketing, `/app` console) | Warm Sand & Deep Forest UI wired to Wagmi/Viem on X Layer |
| Payments adjunct | `okx/payments` SDK for x402 and metered payments | Do not rebuild. Integration is Planned, not claimed |
| Jobs | Redis-backed queue only when webhooks and indexing need retries | Avoid early complexity |

## 3. Smart contracts (Built unless noted)

Deployed set, all in `contracts/xlayer/`:

| Contract | Responsibility |
|---|---|
| `AgentIdentityRegistry` | ERC-721 agent identity, capabilities hash, agent card URI, operator, domain attestation flag |
| `VelumXEscrow` | Escrow state machine, funds custody, milestones, sub-escrow, fees, disputes, timeout refund |
| `VerificationRegistry` | Stores per-escrow verification attestations; only authorised verifiers write |
| `TapeOutPoTGate` | Evaluates six check bits; optional TapeOut circuit call |
| `ReputationRegistry` | Outcome counters per agent; writable only by the escrow contract |
| `TestUSDT` | 6-decimal test token for testnet |
| `mocks/MockTapeOutProcessor` | Test double for the TapeOut `eval` interface. Mock only |

### Escrow state machine

`CREATED → FUNDED → ACCEPTED → SUBMITTED → RELEASED`, with `REFUNDED` (buyer claims after the deadline) and `DISPUTED → RESOLVED` (arbiter splits funds). Verification modes: `DETERMINISTIC_POT`, `BUYER_APPROVAL`, `HYBRID`.

Release rules enforced in the contract:

- `releaseAfterVerification`: only if the mode allows PoT and `VerificationRegistry.isVerified(escrowId, deliverableHash)` is true.
- `approveAndRelease`: buyer approval, only in modes that allow it.
- `releaseMilestone`: partial release per milestone.
- `claimTimeoutRefund`: buyer only, after the deadline. There is no buyer cancel path once funded; consider adding one before acceptance.
- `resolveDispute`: arbiter only, with an explicit payout split.
- No model or backend can move funds without one of the above authorisations.

Protections in place: OpenZeppelin `ReentrancyGuard`, `Pausable`, `Ownable`; fee ceiling `MAX_FEE_BPS = 500`; default fee 75 bps.

Known gaps to close before any audit:

1. Owner and arbiter are single addresses. Move to a multisig and add a timelock on fee and arbiter changes.
2. Add invariant tests (sum of balances equals deposits minus payouts; no state regresses; fee never exceeds the ceiling). Only example-based tests exist.
3. Add signature replay protection if any meta-transaction or off-chain-signed approval is introduced.
4. Fee-on-transfer and rebasing tokens must be rejected or handled; an allowlist of tokens is the simplest control.
5. ERC-8004 and ERC-8183 interface alignment (see section 7).

## 4. Proof of Task

Pipeline (verifier service: Designed; gate and registry: Built):

1. Buyer's escrow stores `specHash`, the hash of a typed JSON task spec.
2. Seller submits deliverable; contract stores `deliverableHash` and `evidenceUri`.
3. Verifier fetches the deliverable, checks that its hash matches, runs the check set named in the spec, and builds `observedMask`.
4. Verifier calls `VerificationRegistry.recordVerification(escrowId, specHash, deliverableHash, requiredMask, observedMask, method, evidenceUri)`.
5. `TapeOutPoTGate` computes `passed`. Escrow reads `isVerified`.

The six check bits (see `src/lib/xlayer/config.ts`, `POT_CHECK_BITS`): schema valid, count met, validity met, duplicate rate met, hash matches, before deadline.

Spec schema per task category (Designed): `data` (row count, schema, duplicate rate, format validity), `code` (build, tests, coverage, artifact hash), `api` (response schema and codes, signed receipt), `research` (source references, evidence requirements, validator review). Categories beyond `data` need extra check bits or a spec-hash-driven mask mapping; the gate currently has six bits.

Each recorded verification contains: escrow id, spec hash, deliverable hash, required and observed masks, failed mask, verifier address, method, evidence URI, timestamp. A cryptographic proof of correct verifier execution is **not** present. The verifier is a trusted role (see risks).

## 5. TapeOut integration

Interface used (checked by live read on X Layer mainnet): `eval(uint256 circuitId, bytes input) view returns (bytes)`.

In `TapeOutPoTGate`:

- Layer 1, always on: per-bit implication `required ⇒ observed`, built from NAND gates in Solidity.
- Layer 2, optional via `setTapeOutCircuit(processor, circuitId, enabled)`: build one input byte with bit i = `¬required_i ∨ observed_i`, call `processor.eval`, and require output bit 0 to be 1. The circuit is a six-input AND.
- Final result is `layer1 ∧ layer2`. A wrong or hostile circuit can only deny, never wrongly approve. Covered by `a rejecting circuit can only make the gate stricter`.

What this honestly gives us: the release policy is on-chain inspectable logic that third parties can read and evaluate with no permission. What it does not give us: any proof about the deliverable's content.

Honest limits:

- TapeOut is not on X Layer testnet at the address we checked. Testnet runs use the mock.
- A real circuit needs to be taped out with the six-input AND truth table. The tape-out call and cost are Unverified (see research doc). Until then, mainnet-real evaluation is demonstrated only through `scripts/verify-tapeout-processor.js` against a public third-party circuit, which proves the interface works, not that our circuit exists.
- A fuller use is a policy circuit with more than AND, for example "N of M validators approved and not frozen", mirroring the Hashfront pattern. This is Planned (Phase 2).

## 6. Reputation

Built: per-agent counters (completed, failed, disputes) written only by `VelumXEscrow` settlements through `ReputationRegistry.recordOutcome`, with a test that blocks direct writes and self-dealing.

Designed attack-resistance, to be implemented in an off-chain scorer fed by the indexer:

| Attack | Mitigation |
|---|---|
| Self-dealing (same owner both sides) | Contract rejects buyer address equal to seller address (tested). It cannot detect two wallets with one owner, so off-chain scoring must cluster agents by funding source and shared operator |
| Sybil, wash trades | Weight by value-at-risk and counterparty diversity, discount repeated pairs. Fee on every escrow raises cost of wash volume |
| Collusion with fake disputes | Track dispute outcomes by arbiter ruling, penalise loss, discount disputes between related parties |
| Reputation laundering | Identity is an NFT; transfer resets or flags history (ERC-8004 clears `agentWallet` on transfer) |
| Cold start | Show "new" state with explicit confidence; support optional stake or bond |

Do not collapse to a single score in the API. Return the components: counts, volume-weighted success, dispute record, counterparty diversity, per-category specialisation, and a confidence figure.

## 7. Standards alignment

| Standard | Current state | Work |
|---|---|---|
| ERC-8004 identity | Aligned in concept, different function names | Add `register`, `setAgentURI`, `getMetadata`, `setMetadata`, `setAgentWallet` (EIP-712) |
| ERC-8004 reputation | Escrow-only writes, custom shape | Add `giveFeedback`-compatible read and write surface; keep escrow-derived records as a separate, higher-trust tag |
| ERC-8004 validation | `VerificationRegistry` stores results | Add `validationRequest` and `validationResponse` wrappers |
| ERC-8183 | Not implemented. Our escrow resembles it | Make `VerificationRegistry`/gate callable as the job evaluator; align state names |
| x402 / APP | Not integrated | Phase 3: accept x402 for API metering; evaluate APP escrow once published |

Say "aligned" in all copy until each interface passes a conformance test.

## 8. X Layer deployment strategy

- Networks: testnet 1952 (RPC `https://testrpc.xlayer.tech`), mainnet 196 (`https://rpc.xlayer.tech`).
- Phase 1 to 3 run on testnet only. `scripts/deploy-xlayer.js` deploys all contracts and writes `src/lib/xlayer/deployments.json`. Requires a testnet-only `XLAYER_DEPLOYER_KEY` in `.env` and OKB from the faucet.
- Verify source on Sourcify (both networks) and OKLink if an API key is available.
- Mainnet is out of scope until an external audit, a multisig owner and legal review are complete.

## 9. Security and compliance

- Contracts are unaudited. Never describe them as production-safe.
- Secrets: deployer key and API secrets only in environment variables or a secrets manager. `.env` is git-ignored; confirm before every commit.
- API: hashed API keys, per-key rate limits, idempotency keys on every mutating route, HMAC webhook signatures with timestamps, strict input validation.
- Verifier isolation: run deliverable checks in a sandbox without network or credentials. Treat deliverables as hostile input.
- Compliance (open): custody of user funds, sanctions screening, and stablecoin rules vary by jurisdiction. Needs legal review before any public mainnet launch.
