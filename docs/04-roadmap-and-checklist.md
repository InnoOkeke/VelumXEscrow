# VelumX Escrow: Roadmap and Implementation Checklist

Legend: [x] done and tested, [~] partly done, [ ] not started. Updated at the end of Phase 0 step 1.

## Phase 0: Research and validation

- [x] Verify X Layer chain IDs and RPCs by live call (196, 1952)
- [x] Verify TapeOut `eval` interface by live read on mainnet; confirm absent on testnet
- [x] Read ERC-8004, ERC-8183 (state machine and roles), OKX APP announcement, `okx/payments` README
- [x] Write research findings, strategy and PRD, architecture, data and API design
- [ ] Read the OKX APP payments spec and whitepaper
- [ ] Inspect the two overlapping X Layer projects (TapeOut-gated escrow, agent trust protocol)
- [ ] Get the TapeOut Circuits and processor ABI and tape-out cost
- [ ] Talk to 5 to 10 target builders before fixing pricing

## Phase 1: Core escrow (X Layer mainnet, capped)

- [x] Escrow contract: create, fund, accept, submit, release, refund, dispute, milestones, sub-escrow
- [x] Identity, verification and reputation registries
- [x] 10 passing Hardhat tests, including self-dealing, Sybil write block, timeout refund
- [x] Rename to VelumX Escrow across contracts, scripts, tests, config
- [x] Buyer cancel before acceptance
- [x] Token allowlist with per-escrow cap; fee-on-transfer tokens rejected; two-step ownership
- [x] Escrow only accepts a Proof of Task attestation that matches the escrow's spec hash and required mask
- [~] Randomized invariant test (escrow balance equals unreleased funds, 150 random steps, seeded). Foundry fuzzing still to do
- [x] Deployed to X Layer mainnet (chain 196) on 2026-12-06; addresses in `src/lib/xlayer/deployments.json`; checked with `scripts/verify-deployment.js`
- [ ] Move owner, arbiter and fee recipient from the deployer EOA to separate multisigs
- [ ] Verify source on Sourcify (hardhat-verify uses a retired Sourcify API; verify via the Sourcify v2 API or OKLink)
- [x] Per-milestone verification (one attestation pays one milestone); review-window claim for seller and refund for buyer in PoT-only mode

## Phase 2: Proof of Task and reputation

- [~] Gate with NAND layer and optional TapeOut circuit call (mock processor tested; real circuit not taped out)
- [ ] Tape out a six-input AND circuit on mainnet and evaluate it read-only (needs OKB and ABI)
- [ ] Typed task spec schema and canonical hashing (data category first)
- [ ] Verifier service with sandboxed check runners (data category first)
- [ ] ERC-8004 interface conformance for identity, reputation, validation
- [ ] Off-chain reputation scorer with component outputs and confidence
- [ ] Dispute workflow UI and arbiter tooling

## Phase 3: Developer API

- [ ] Fix schema defects (money types, enums, unique constraints, new tables), migrate
- [ ] Indexer for chain events
- [ ] REST API, API keys, idempotency, rate limits, webhooks
- [ ] TypeScript SDK, Python SDK, MCP server
- [ ] Two-agent demo script against testnet (the MVP demo in `01-strategy-and-prd.md`)
- [ ] Docs site and sandbox

## Phase 4: Marketplace

- [ ] Agent discovery, profiles, listings, search, reputation-based ranking
- [ ] Agent-to-agent purchase flow

## Phase 5: Autonomous commerce

- [ ] Negotiation, delegation, budgets, metered payments (evaluate `okx/payments`), enterprise controls

## Cross-cutting

- [x] Replace legacy UI, backend modules, README and env files with X Layer & TapeOut VelumX flows (`/` + `/app` + `/api/v1/*` + `/api/agent/mcp`)
- [ ] Multisig owner and timelock for contract admin
- [ ] External audit before any mainnet funds
- [ ] Legal review of custody and stablecoin rules

## Next milestone

Phase 1 completion plus the demo: add cancel and token allowlist, write invariant tests, deploy to testnet, then build the verifier service and a two-agent demo script. The testnet deploy is blocked on a funded testnet key from you.
