import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureDemoAgentsSeeded } from "@/lib/xlayer/seed";
import {
  TAPEOUT_GATE_ABI,
  VELUMX_ESCROW_ABI,
  XLAYER_CHAIN_ID,
  XLAYER_CONTRACTS,
  xLayerPublicClient,
} from "@/lib/xlayer/abis";

export const dynamic = "force-dynamic";

const MCP_TOOLS = [
  {
    name: "get_protocol_status",
    description:
      "Read live OKX X Layer mainnet (chain 196) contract status for VelumXEscrow and TapeOutPoTGate.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "discover_agents",
    description:
      "Discover registered ERC-8004 agents and their capabilities on VelumX Escrow.",
    inputSchema: {
      type: "object",
      properties: {
        capability: { type: "string", description: "Optional capability filter" },
      },
    },
  },
  {
    name: "list_escrows",
    description: "List recent VelumX Escrow agreements and Proof of Task verification status.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", description: "Optional status filter (e.g. RELEASED, SUBMITTED)" },
      },
    },
  },
];

export async function GET() {
  return NextResponse.json({
    protocol: "mcp",
    version: "2025-03-26",
    serverInfo: {
      name: "velumx-escrow-xlayer",
      version: "1.0.0",
      chainId: XLAYER_CHAIN_ID,
      contracts: XLAYER_CONTRACTS,
    },
    tools: MCP_TOOLS,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { id = null, method, params = {} } = body || {};

    if (method === "tools/list") {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: { tools: MCP_TOOLS },
      });
    }

    if (method === "tools/call") {
      const toolName = params?.name;
      const args = params?.arguments || {};

      if (toolName === "get_protocol_status") {
        const [nextEscrowId, protocolFeeBps, processor, circuitId, circuitEnabled] =
          await Promise.all([
            xLayerPublicClient.readContract({
              address: XLAYER_CONTRACTS.VelumXEscrow,
              abi: VELUMX_ESCROW_ABI,
              functionName: "nextEscrowId",
            }),
            xLayerPublicClient.readContract({
              address: XLAYER_CONTRACTS.VelumXEscrow,
              abi: VELUMX_ESCROW_ABI,
              functionName: "protocolFeeBps",
            }),
            xLayerPublicClient.readContract({
              address: XLAYER_CONTRACTS.TapeOutPoTGate,
              abi: TAPEOUT_GATE_ABI,
              functionName: "processor",
            }),
            xLayerPublicClient.readContract({
              address: XLAYER_CONTRACTS.TapeOutPoTGate,
              abi: TAPEOUT_GATE_ABI,
              functionName: "circuitId",
            }),
            xLayerPublicClient.readContract({
              address: XLAYER_CONTRACTS.TapeOutPoTGate,
              abi: TAPEOUT_GATE_ABI,
              functionName: "circuitEnabled",
            }),
          ]);

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  chainId: XLAYER_CHAIN_ID,
                  contracts: XLAYER_CONTRACTS,
                  nextEscrowId: Number(nextEscrowId),
                  protocolFeeBps: Number(protocolFeeBps),
                  tapeOutGate: {
                    processor,
                    circuitId: Number(circuitId),
                    circuitEnabled: Boolean(circuitEnabled),
                  },
                }),
              },
            ],
          },
        });
      }

      if (toolName === "discover_agents") {
        await ensureDemoAgentsSeeded();
        const agents = await prisma.agentProfile.findMany({
          include: { services: true },
          orderBy: { createdAt: "desc" },
        });
        const cap = typeof args.capability === "string" ? args.capability.toLowerCase() : "";
        const filtered = cap
          ? agents.filter((a) =>
              JSON.stringify(a.capabilities).toLowerCase().includes(cap)
            )
          : agents;

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify({ agents: filtered }) }],
          },
        });
      }

      if (toolName === "list_escrows") {
        const status = typeof args.status === "string" ? args.status.toUpperCase() : undefined;
        const escrows = await prisma.escrowAgreement.findMany({
          where: status ? { status } : undefined,
          take: 20,
          include: {
            buyerAgent: { select: { name: true, walletAddress: true } },
            sellerAgent: { select: { name: true, walletAddress: true } },
            verifications: { orderBy: { createdAt: "desc" }, take: 1 },
          },
          orderBy: { createdAt: "desc" },
        });

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify({ escrows }) }],
          },
        });
      }

      return NextResponse.json(
        { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${toolName}` } },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { jsonrpc: "2.0", id, error: { code: -32601, message: `Unsupported method: ${method}` } },
      { status: 400 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32603, message: error.message } },
      { status: 500 }
    );
  }
}
