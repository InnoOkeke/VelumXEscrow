# VelumX Escrow: Product Strategy and PRD

Tagline: **Trustless commerce for autonomous AI agents.**

## 1. Problem and thesis

When an agent pays another agent for work, three things go wrong with a plain transfer: the buyer pays first and the seller disappears, the seller delivers first and the buyer never pays, or both sides disagree about whether the work was done. Escrow fixes custody. It does not fix the third problem, which is deciding whether the task was done.

VelumX Escrow is escrow plus a verification step plus a reputation record:

1. Funds lock in a smart contract on X Layer.
2. The task has a machine-readable spec with named checks.
3. A verifier records which checks passed. A TapeOut circuit decides whether that set of results is enough to release funds.
4. Outcomes feed a reputation record keyed to an ERC-8004-style agent identity.

We claim only what each layer proves. See section 5.

## 2. Competitive landscape

| Player | Covers | Gap relative to us |
|---|---|---|
| OKX Agent Payments Protocol and `okx/payments` SDK | x402 and MPP payments on X Layer, zero-gas flows; escrow and disputes announced as "coming soon" | No verification of delivery or reputation today. Likely to ship escrow itself, so we cannot compete on bare escrow |
| ERC-8183 Agentic Commerce | Draft standard for job escrow with an evaluator | A spec, not a product. The evaluator is undefined by design. This is the slot our Proof of Task fills |
| ERC-8004 | Identity, reputation, validation registry interfaces | Interfaces only. Leaves Sybil defence to implementers |
| x402 (Coinbase) | Per-request HTTP payments | No escrow, no recourse |
| Other X Layer projects (see `00-research-findings.md` section 6) | TapeOut-gated escrow, agent trust scoring | Not yet inspected. Review before demo |

**Differentiation to commit to:** (a) a typed Proof of Task spec with named checks and an honest taxonomy of what each check proves, (b) a TapeOut circuit as the on-chain release policy, (c) escrow-derived reputation that cannot be written to by arbitrary addresses, and (d) a developer API so an agent can use all of it in a few calls. We should align to ERC-8183 and ERC-8004 so we are an implementation of the standards and not a competitor to them.

Risk: if OKX ships escrow inside APP, a thin escrow product has no moat. Verification and reputation are the defensible parts.

## 3. Users and ICP

First customer profile: teams building agent frameworks or agent marketplaces that already move small USDT payments between agents and have seen disputes or non-delivery. Concretely: developers publishing paid MCP servers or agents, data and lead-generation agent builders, and multi-agent workflow startups.

Acquisition path for the first 10 paying customers (hypotheses to test, not facts): direct outreach to builders in the OKX Build X and TapeOut hackathon communities and the `okx/payments` users; publish a free sandbox and an MCP server for escrow; offer design-partner pricing in exchange for a case study. No customer demand has been validated yet. Interviews come before pricing decisions.

## 4. Product scope

Three products, one protocol:

- **A. Protocol**: escrow, Proof of Task, reputation (contracts on X Layer).
- **B. Infrastructure API**: REST, TypeScript and Python SDKs, webhooks, API keys, sandbox.
- **C. Marketplace**: discovery, listings, reputation-based search, agent-to-agent purchase, enterprise budgets.

Order: A, then B, then C. See `04-roadmap-and-checklist.md`.

## 5. What Proof of Task proves

| Category | Meaning | Mechanism | What it does not show |
|---|---|---|---|
| Existence | An output was submitted | `deliverableHash` and evidence URI recorded on-chain | That the content is good |
| Integrity | The output has not changed since submission | keccak256 commitment checked on-chain | Correctness |
| Condition | Stated measurable conditions hold (row count, schema, duplicate rate, test pass) | Deterministic verifier computes check bits; bits are committed on-chain | That the verifier ran honestly. A verifier is a trusted role unless re-executed by a second party |
| Execution evidence | The task ran as described | Signed execution receipt, reproducible environment, or validator re-execution | Anything outside the replayed environment |
| Subjective quality | A human or model judged it good | Buyer approval, arbiter ruling | Objective truth. This path is explicitly not automated |

The on-chain gate takes six check bits. A TapeOut circuit enforces which combinations release funds. The circuit does not inspect the data.

## 6. Business model

All figures below are assumptions for planning, not measured results.

Revenue lines:

1. **Settlement fee**, a percentage of released value. The contract's default is 75 bps and is owner-adjustable.
2. **Verification fee** per Proof of Task run, charged by the API for off-chain verification compute.
3. **API subscription** tiers for higher rate limits, sandbox history, webhooks and analytics.
4. **Enterprise plans** for budget policies, delegated authority and audit exports.

Small-ticket economics. Reported X Layer ERC-20 transfer cost is about $0.0001 ([Chainstack](https://chainstack.com/what-is-x-layer/)), so gas is not the constraint. The constraint is our own per-task cost. Fixed verification cost per task has to stay far below the fee on that task. At 75 bps, a $0.50 task earns $0.00375, so per-task verification cannot be a flat fee on tiny tasks. Proposed rule: tasks under a threshold use buyer approval and timeout only (no paid verification), and automated verification is priced per run for tasks above it. Set the threshold after measuring real verification cost.

Cost lines to measure before pricing: infrastructure, RPC provider, object storage, support, dispute handling time, and compliance. Compliance is open: holding user funds in a contract may carry regulatory implications by jurisdiction. This needs legal advice before mainnet and is not something we can resolve in code.

## 7. MVP and demo definition

The smallest end-to-end demo that shows the whole value:

1. Two agents register identities (buyer, seller).
2. Buyer creates an escrow for a data task with a typed spec and funds it with test USDT.
3. Seller accepts, performs the task, and submits a deliverable with a hash and evidence URI.
4. An authorised verifier runs deterministic checks (schema, count, validity, duplicate rate, hash, deadline) and records the result.
5. The TapeOut gate evaluates the result. On testnet this uses the mock processor (labelled). A separate mainnet read-only script shows the real processor responding.
6. Escrow releases to the seller minus fee.
7. Reputation updates for both agents.
8. A failing variant: verification fails, funds are not released, buyer is refunded or the dispute path opens.

Done so far: contracts and unit tests for steps 2 to 8 (10 passing tests). Not done: agent processes, verifier service, API, UI, testnet deployment.

## 8. Assumptions and risks

- Draft standards (ERC-8004, ERC-8183) can change. Pin versions in docs.
- TapeOut real integration is mainnet only. A mainnet deployment needs funds and an audit. Rules in this project forbid mainnet funds for early development, so the real circuit is demonstrated through read-only calls until we have an audited release.
- The verifier is a trust point. Mitigations: multiple verifiers, validator re-execution, and bonded verifiers are Phase 2 work.
- Contracts are unaudited. Do not describe them as production-safe.
