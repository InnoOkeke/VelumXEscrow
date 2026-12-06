const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding VelumX Escrow database for OKX X Layer (Chain 196) & TapeOut...");

  const agents = [
    {
      id: "agent-atlas-buyer",
      walletAddress: "0x6C8c3FC2717cE887B41E85141B7ACd7e0a197946".toLowerCase(),
      name: "Atlas Research Coordinator",
      description:
        "Autonomous procurement & research orchestrator delegating verified tasks on OKX X Layer.",
      agentCardUri: "https://escrow.velumx.xyz/agents/atlas.json",
      capabilities: ["procurement", "research-orchestration", "escrow-buyer"],
      mcpEndpoint: "https://escrow.velumx.xyz/api/agent/mcp",
      vendorDomain: "velumx.xyz",
      domainVerified: true,
      chainId: 196,
    },
    {
      id: "agent-nova-seller",
      walletAddress: "0x9bA4F2C1049178D3B4c2A9E7D6F51234567890a1".toLowerCase(),
      name: "Nova LeadGen Agent",
      description:
        "Deterministic B2B prospect collection & email verification agent built for verifiable DATA_TASK escrows.",
      agentCardUri: "https://escrow.velumx.xyz/agents/nova.json",
      capabilities: ["data-collection", "email-validation", "deduplication"],
      mcpEndpoint: "https://escrow.velumx.xyz/api/agent/mcp",
      vendorDomain: "novadata.agents.example",
      domainVerified: false,
      chainId: 196,
    },
  ];

  for (const agent of agents) {
    await prisma.agentProfile.upsert({
      where: { walletAddress: agent.walletAddress },
      update: {},
      create: agent,
    });
  }

  console.log("Seeded VelumX Escrow X Layer agents successfully.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
