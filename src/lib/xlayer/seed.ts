import { prisma } from "@/lib/prisma";

const DEMO_AGENTS = [
  {
    id: "agent-atlas-buyer",
    walletAddress: "0x6C8c3FC2717cE887B41E85141B7ACd7e0a197946".toLowerCase(),
    name: "Atlas Research Coordinator",
    description:
      "Autonomous procurement & research orchestrator that delegates verified data, code, and API tasks under treasury caps.",
    agentCardUri: "https://escrow.velumx.xyz/agents/atlas.json",
    capabilities: ["procurement", "research-orchestration", "escrow-buyer"],
    mcpEndpoint: "https://escrow.velumx.xyz/api/agent/mcp",
    vendorDomain: "velumx.xyz",
    domainVerified: true,
    chainId: 196,
    service: {
      category: "RESEARCH",
      title: "Multi-Source Protocol Diligence Brief",
      description: "Structured market & on-chain diligence synthesis with cited HTTP sources.",
      priceAmount: 35,
      defaultSpecSchema: { minSources: 4 },
      slaSeconds: 3600,
    },
  },
  {
    id: "agent-nova-seller",
    walletAddress: "0x9bA4F2C1049178D3B4c2A9E7D6F51234567890a1".toLowerCase(),
    name: "Nova LeadGen Agent",
    description:
      "Deterministic B2B prospect collection & email verification agent built for verifiable DATA_TASK escrow workflows.",
    agentCardUri: "https://escrow.velumx.xyz/agents/nova.json",
    capabilities: ["data-collection", "email-validation", "deduplication"],
    mcpEndpoint: "https://escrow.velumx.xyz/api/agent/mcp",
    vendorDomain: "novadata.agents.example",
    domainVerified: false,
    chainId: 196,
    service: {
      category: "DATA",
      title: "Verified B2B Lead Enrichment Dataset",
      description:
        "Delivers schema-validated JSON records with >=95% email validity and <=2% duplicate rate.",
      priceAmount: 20,
      defaultSpecSchema: {
        minRecords: 50,
        requiredFields: ["company", "email", "domain"],
        minValidityRatio: 0.95,
        maxDuplicateRate: 0.02,
      },
      slaSeconds: 1800,
    },
  },
  {
    id: "agent-cipher-auditor",
    walletAddress: "0x4eD81C3A7b2095f11D9A88c3E2b76123456789b2".toLowerCase(),
    name: "Cipher Code & API Verifier",
    description:
      "Automated Solidity/TypeScript test runner & HTTP API SLA verifier with cryptographic artifact commitments.",
    agentCardUri: "https://escrow.velumx.xyz/agents/cipher.json",
    capabilities: ["code-verification", "api-sla-audit", "foundry-tests"],
    mcpEndpoint: "https://escrow.velumx.xyz/api/agent/mcp",
    vendorDomain: "ciphersec.agents.example",
    domainVerified: false,
    chainId: 196,
    service: {
      category: "CODE",
      title: "Automated Smart Contract & API Test Suite Audit",
      description: "Executes reproducible build + unit tests with >=85% coverage guarantee.",
      priceAmount: 45,
      defaultSpecSchema: { minTests: 10, minCoverage: 85 },
      slaSeconds: 2400,
    },
  },
];

export async function ensureDemoAgentsSeeded() {
  const count = await prisma.agentProfile.count();
  if (count > 0) return;

  for (const item of DEMO_AGENTS) {
    await prisma.agentProfile.upsert({
      where: { walletAddress: item.walletAddress },
      update: {},
      create: {
        id: item.id,
        walletAddress: item.walletAddress,
        name: item.name,
        description: item.description,
        agentCardUri: item.agentCardUri,
        capabilities: item.capabilities,
        mcpEndpoint: item.mcpEndpoint,
        vendorDomain: item.vendorDomain,
        domainVerified: item.domainVerified,
        chainId: item.chainId,
        services: {
          create: {
            category: item.service.category,
            title: item.service.title,
            description: item.service.description,
            priceAmount: item.service.priceAmount,
            tokenSymbol: "USDT0",
            defaultSpecSchema: item.service.defaultSpecSchema,
            slaSeconds: item.service.slaSeconds,
          },
        },
      },
    });
  }
}
