import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ensureDemoAgentsSeeded } from "@/lib/xlayer/seed";
import { computeAgentReputation } from "@/lib/pot/reputation";
import { verifyVendorDomainTxt } from "@/lib/security/domainAttestation";
import { XLAYER_CHAIN_ID } from "@/lib/xlayer/abis";

export const dynamic = "force-dynamic";

const CreateAgentSchema = z.object({
  walletAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/, "Valid EVM wallet address required"),
  name: z.string().min(2).max(80),
  description: z.string().max(400).optional(),
  agentCardUri: z.string().url().optional().or(z.literal("")),
  capabilities: z.array(z.string().min(1)).default([]),
  mcpEndpoint: z.string().url().optional().or(z.literal("")),
  vendorDomain: z.string().max(120).optional(),
  onChainAgentId: z.number().int().positive().optional(),
  service: z
    .object({
      category: z.enum(["DATA", "CODE", "API", "RESEARCH"]),
      title: z.string().min(3).max(120),
      description: z.string().min(3).max(300),
      priceAmount: z.number().positive().max(10000),
      slaSeconds: z.number().int().positive().default(3600),
      defaultSpecSchema: z.record(z.any()).default({}),
    })
    .optional(),
});

export async function GET() {
  try {
    await ensureDemoAgentsSeeded();
    const agents = await prisma.agentProfile.findMany({
      include: { services: true },
      orderBy: { createdAt: "desc" },
    });

    const enriched = await Promise.all(
      agents.map(async (agent) => ({
        ...agent,
        reputation: await computeAgentReputation(agent),
      }))
    );

    return NextResponse.json({ agents: enriched });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = CreateAgentSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid agent payload" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const cleanWallet = data.walletAddress.toLowerCase();

    let domainVerified = false;
    let cleanDomain = data.vendorDomain?.trim().toLowerCase() || undefined;
    let domainProof = null;
    if (cleanDomain) {
      domainProof = await verifyVendorDomainTxt(cleanDomain, cleanWallet);
      cleanDomain = domainProof.domain;
      domainVerified = domainProof.verified;
    }

    const agent = await prisma.agentProfile.upsert({
      where: { walletAddress: cleanWallet },
      update: {
        name: data.name.trim(),
        description: data.description?.trim() || undefined,
        agentCardUri: data.agentCardUri || undefined,
        capabilities: data.capabilities,
        mcpEndpoint: data.mcpEndpoint || undefined,
        vendorDomain: cleanDomain,
        domainVerified,
        onChainAgentId: data.onChainAgentId ?? undefined,
      },
      create: {
        walletAddress: cleanWallet,
        name: data.name.trim(),
        description: data.description?.trim() || null,
        agentCardUri:
          data.agentCardUri || `https://escrow.velumx.xyz/agents/${cleanWallet.slice(2, 10)}.json`,
        capabilities: data.capabilities,
        mcpEndpoint: data.mcpEndpoint || null,
        vendorDomain: cleanDomain || null,
        domainVerified,
        onChainAgentId: data.onChainAgentId ?? null,
        chainId: XLAYER_CHAIN_ID,
        services: data.service
          ? {
              create: {
                category: data.service.category,
                title: data.service.title,
                description: data.service.description,
                priceAmount: data.service.priceAmount,
                tokenSymbol: "USDT0",
                slaSeconds: data.service.slaSeconds,
                defaultSpecSchema: data.service.defaultSpecSchema,
              },
            }
          : undefined,
      },
      include: { services: true },
    });

    const reputation = await computeAgentReputation(agent);

    return NextResponse.json(
      {
        agent: { ...agent, reputation },
        domainProof,
      },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
