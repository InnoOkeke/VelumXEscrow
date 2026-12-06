# VelumX Escrow: Phase 0 Research Findings

Research date: this session. Each item is marked **Verified** (checked against a primary source or a live call in this repo), **Reported** (from a secondary source, not independently checked), or **Unverified**.

## 1. X Layer

| Item | Value | Status |
|---|---|---|
| Mainnet chain ID | 196 | Verified: live `eth_chainId` on `https://rpc.xlayer.tech` returned `0xc4`; viem `xLayer` agrees |
| Testnet chain ID | 1952 | Verified: `https://testrpc.xlayer.tech` and `https://xlayertestrpc.okx.com` returned `0x7a0`; viem `xLayerTestnet` agrees |
| Stack | OP Stack since 2025-10-27 (was Polygon CDK), 1 s blocks, OKB gas | Reported ([Chainstack](https://chainstack.com/what-is-x-layer/)) |
| Explorer | OKLink: `oklink.com/xlayer`, `oklink.com/xlayer-test` | Verified via viem chain definitions |
| Contract verification | Sourcify works for both networks; OKLink needs an API key | Reported ([Chainstack docs](https://docs.chainstack.com/docs/xlayer-tooling)) |
| Faucet | `web3.okx.com/xlayer/faucet` | Reported |
| Mempool | Not public; `newPendingTransactions` delivers nothing | Reported. Do not build front-running defences that depend on mempool visibility, and do not rely on pending-tx subscriptions in the indexer |
| USD₮0 on mainnet | `0x779Ded0c9e1022225f8E0630b35a9b54bE713736` | Reported ([okx/payments README](https://github.com/okx/payments)); not yet called on-chain by us |

Correction made this session: the repo used OKX web explorer URLs. They now point to OKLink.

## 2. TapeOut

TapeOut is **not** a zero-knowledge proof system. It is an on-chain logic-circuit protocol: users mint NAND and LATCH "transistor" tokens, compose them into a netlist, and "tape out" the netlist as a Circuit NFT that a processor contract can evaluate. Sources: [techflowpost](https://www.techflowpost.com/en-US/article/33302), [TAP issue #22 on the netlist format](https://github.com/TapeOutProtocol/TAPs/issues/22), [XBOT processor](https://www.xbotprocessor.com/).

What we confirmed by live call (`scripts/verify-tapeout-processor.js`, read-only, no key):

- The processor at `0x39E44DbA62811E87fDe122CA4d6c082568a384D0` (processor #409, X Layer mainnet) exposes `eval(uint256 circuitId, bytes input) view returns (bytes)`.
- `eval(4, 0x0b)` returned `0x01`, `eval(4, 0x07)` returned `0x01`, `eval(4, 0x17)` returned `0x00`, and `eval(4, 0x01)` returned `0x00`. These match the truth table published by the Hashfront project ([circuits README](https://github.com/syther069/hashfront/blob/main/circuits/README.md)), which uses circuit #4 as a release policy.
- `eth_getCode` for that address on the **testnet** RPC returned `0x`. **TapeOut is not deployed at that address on X Layer testnet.** We have not found any testnet deployment.

Consequences:

1. Real TapeOut integration is mainnet-only. Evaluation is a free `view`, so reading is safe without funds. Taping out our own circuit costs OKB (Hashfront reports about 0.082 OKB for a 22-gate circuit; Reported).
2. On testnet and in unit tests we use `MockTapeOutProcessor`, which has the same `eval` signature. It is a mock and the docs and UI must say so.
3. The earlier `TapeOutPoTGate` only emulated NAND gates in Solidity and never called a processor. It now calls `processor.eval` when a circuit is configured (see `02-architecture.md`).

Unverified: how circuits are created programmatically (mint, tape-out call signatures), per-processor fees, and whether a processor's circuit set can be changed after deployment (TAP issue #22 raises this as an open question). We need the Circuits/processor ABI before scripting our own tape-out.

## 3. ERC-8004 (Trustless Agents), status Draft

Source: [EIP-8004](https://eips.ethereum.org/EIPS/eip-8004).

- **Identity Registry**: ERC-721 + URIStorage. `register(agentURI)`, `setAgentURI`, `getMetadata/setMetadata`, reserved `agentWallet` key set via `setAgentWallet` with an EIP-712 or ERC-1271 signature. Registration file schema is defined.
- **Reputation Registry**: `giveFeedback(agentId, int128 value, uint8 valueDecimals, tag1, tag2, endpoint, feedbackURI, feedbackHash)` callable by any address except the agent owner or operator. `getSummary` requires a non-empty `clientAddresses` list to resist Sybil spam. `revokeFeedback`, `appendResponse`.
- **Validation Registry**: `validationRequest(validator, agentId, requestURI, requestHash)` and `validationResponse(requestHash, response 0-100, ...)`. Slashing and incentives are out of scope of the ERC.
- The spec states Sybil attacks are possible and leaves defences to reviewers' reputation systems.

Gap in our code: our `ReputationRegistry` accepts writes only from the escrow contract, and our identity and verification contracts use custom function names. They follow the spirit of ERC-8004 but are **not interface-compatible**. Docs must say "ERC-8004-aligned", not "ERC-8004 compliant", until we add the standard function signatures (planned in Phase 2).

## 4. ERC-8183 (Agentic Commerce Protocol), status Draft

Source: [EIP-8183](https://eips.ethereum.org/EIPS/eip-8183). OKX announced co-authorship ([OKX](https://web3.okx.com/learn/erc-8183)).

- A job has client, provider, evaluator, budget, `expiredAt`. States: Open, Funded, Submitted, Completed, Rejected, Expired.
- Only the **evaluator** can call `complete` or `reject` on a Submitted job. The evaluator may be a contract that checks a proof before deciding.
- OKX states it is adding partial claims (milestones), gasless meta-transactions and dynamic fee routing to the standard.

This is the closest standard to our escrow and is a direct fit for our design: `VerificationRegistry` plus `TapeOutPoTGate` can be the evaluator. We should align function names with ERC-8183 where cheap, and treat it as a moving target (Draft).

## 5. OKX Agent Payments Protocol (APP), x402

- APP is an open standard published by OKX Onchain OS ([announcement](https://web3.okx.com/learn/agent-payments-protocol)). It covers one-time, batch, pay-as-you-go payments. **Escrow and dispute resolution are listed as "coming soon".** Spec: `web3.okx.com/onchainos/dev-docs/payments/overview` (we have not read it yet; fetch failed to load earlier pages and this one was not attempted).
- `okx/payments` ([GitHub](https://github.com/okx/payments)) ships SDKs in TypeScript, Python, Go, Rust, Java for x402 (`exact`, `aggr_deferred`) and MPP (`charge`, `session`) on X Layer (`eip155:196`) with USD₮0.
- x402 is Coinbase's HTTP 402 standard built on EIP-3009 transfers.

Implication: pay-per-call and metered payments are covered by OKX's SDK. VelumX Escrow should not rebuild that. We cover the part OKX lists as "coming soon": escrow with verified delivery and disputes. Because OKX could ship that itself, our durable value is Proof of Task verification, reputation and neutral arbitration, not a bare escrow. Do not claim APP or x402 compatibility until the integration is built and tested.

## 6. Prior art on X Layer found during research

| Project | What it does | Overlap |
|---|---|---|
| Hashfront | Gates frontend releases through a TapeOut policy circuit | Same TapeOut `eval` pattern; different domain |
| An "autonomous proof-of-delivery escrow gated by TapeOut NAND circuits" on X Layer mainnet (GitHub topic `okx`, Dec 2026; not inspected) | Escrow release behind a TapeOut circuit | Direct overlap with our TapeOut idea. Inspect before demo to differentiate |
| "Trust & reputation protocol for AI agents on X Layer" (GitHub topic `okx`; not inspected) | Staking, Sybil-resistant scoring, trust oracle | Overlaps our reputation system |
| Beacon | Paid agent signals via x402 on X Layer | Adjacent (payments, not escrow) |

These two uninspected projects must be reviewed in the next step before we finalise differentiation.

## 7. Open items

1. Read the APP payments spec and whitepaper.
2. Obtain the TapeOut processor and Circuits ABI and tape-out costs.
3. Inspect the two overlapping X Layer projects above.
4. Confirm whether OKX testnet has USD₮0 or a test stablecoin. Until then we deploy `TestUSDT`.
5. Review the full ERC-8183 text (this session read the state machine and roles only).
