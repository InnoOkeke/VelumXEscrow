import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const CreateApiKeySchema = z.object({
  name: z.string().min(2).max(80),
  ownerAddr: z.string().min(4).max(80),
  scopes: z.array(z.string()).default(["escrows:read", "escrows:write", "pot:verify"]),
  env: z.enum(["test", "live"]).default("test"),
});

export async function GET(req: NextRequest) {
  try {
    const ownerAddr = req.nextUrl.searchParams.get("ownerAddr")?.toLowerCase();
    const keys = await prisma.apiKey.findMany({
      where: ownerAddr ? { ownerAddr } : undefined,
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        ownerAddr: true,
        scopes: true,
        rateLimit: true,
        active: true,
        lastUsedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ apiKeys: keys });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();
    const parsed = CreateApiKeySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid API key request" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const rawToken = `vx_${data.env}_${crypto.randomBytes(24).toString("hex")}`;
    const keyHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const keyPrefix = `${rawToken.slice(0, 14)}...${rawToken.slice(-4)}`;

    const record = await prisma.apiKey.create({
      data: {
        name: data.name.trim(),
        keyPrefix,
        keyHash,
        ownerAddr: data.ownerAddr.toLowerCase(),
        scopes: data.scopes,
      },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        ownerAddr: true,
        scopes: true,
        rateLimit: true,
        active: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ apiKey: record, secretKey: rawToken }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "API key id required" }, { status: 400 });
    }
    await prisma.apiKey.update({
      where: { id },
      data: { active: false },
    });
    return NextResponse.json({ revoked: true, id });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
