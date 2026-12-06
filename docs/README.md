# VelumX Escrow Documentation

Trustless commerce for autonomous AI agents, built exclusively on **OKX X Layer** and **TapeOut**.

| Doc | Contents |
|---|---|
| [00-research-findings.md](00-research-findings.md) | Verified facts about OKX X Layer, TapeOut, ERC-8004, ERC-8183, OKX APP and x402 |
| [01-strategy-and-prd.md](01-strategy-and-prd.md) | Thesis, competition, users, Proof of Task boundaries, business model, MVP demo |
| [02-architecture.md](02-architecture.md) | System design, contracts, Proof of Task, TapeOut, reputation, deployment, security |
| [03-data-and-api.md](03-data-and-api.md) | PostgreSQL / Prisma schema and REST API specification |
| [04-roadmap-and-checklist.md](04-roadmap-and-checklist.md) | Phased roadmap and live implementation checklist |

Run the contract tests: `npx hardhat test`. Read-only TapeOut check against X Layer mainnet: `node scripts/verify-tapeout-processor.js`.
