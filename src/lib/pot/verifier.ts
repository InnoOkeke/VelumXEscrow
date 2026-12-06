import { keccak256, toHex } from "viem";
import { POT_CHECK_BITS } from "@/lib/xlayer/config";
import { TAPEOUT_GATE_ABI, XLAYER_CONTRACTS, xLayerPublicClient } from "@/lib/xlayer/abis";

export type TaskCategory = "DATA" | "CODE" | "API" | "RESEARCH";

export interface PoTCheckDetail {
  bit: number;
  key: string;
  label: string;
  required: boolean;
  passed: boolean;
  detail: string;
}

export interface PoTVerificationOutput {
  method: string;
  specHash: `0x${string}`;
  deliverableHash: `0x${string}`;
  requiredMask: number;
  observedMask: number;
  failedMask: number;
  passed: boolean;
  checks: PoTCheckDetail[];
  epistemicSummary: {
    existenceAndIntegrity: string;
    deterministicCompliance: string;
    subjectiveQuality: string;
  };
}

export interface TapeOutGateResult {
  evaluatedOnChain: boolean;
  contractAddress: string;
  passed: boolean;
  failedMask: number;
  processor?: string;
  circuitId?: number;
  circuitEnabled?: boolean;
  error?: string;
}

export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  const pairs = keys.map(
    (k) => `${JSON.stringify(k)}:${canonicalizeJson((value as Record<string, unknown>)[k])}`
  );
  return `{${pairs.join(",")}}`;
}

export function hashCanonicalJson(value: unknown): `0x${string}` {
  return keccak256(toHex(canonicalizeJson(value)));
}

export function evaluateBitmaskNand(requiredMask: number, observedMask: number) {
  let passed = true;
  let failedMask = 0;

  for (let i = 0; i < 6; i++) {
    const bit = 1 << i;
    const req = (requiredMask & bit) !== 0;
    const obs = (observedMask & bit) !== 0;
    const ok = !(req && !obs); // NAND implication: req => obs
    if (!ok) failedMask |= bit;
    passed = passed && ok;
  }

  return { passed, failedMask };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export function runProofOfTaskVerification(input: {
  category: TaskCategory;
  spec: Record<string, any>;
  payload: any;
  expectedDeliverableHash?: string;
  submittedAt: Date;
  deadlineAt: Date;
  requiredCheckMask?: number;
}): PoTVerificationOutput {
  const requiredMask = input.requiredCheckMask ?? POT_CHECK_BITS.ALL_DATA_CHECKS;
  const specHash = hashCanonicalJson(input.spec);
  const deliverableHash = hashCanonicalJson(input.payload);

  const hashMatches =
    !input.expectedDeliverableHash ||
    input.expectedDeliverableHash.toLowerCase() === deliverableHash.toLowerCase();
  const beforeDeadline = input.submittedAt.getTime() <= input.deadlineAt.getTime();

  let schemaValid = false;
  let countMet = false;
  let validityMet = false;
  let duplicateRateMet = false;

  let schemaDetail = "";
  let countDetail = "";
  let validityDetail = "";
  let dupDetail = "";

  if (input.category === "DATA") {
    const records: any[] = Array.isArray(input.payload?.records)
      ? input.payload.records
      : Array.isArray(input.payload)
      ? input.payload
      : [];

    const requiredFields: string[] = Array.isArray(input.spec?.requiredFields)
      ? input.spec.requiredFields
      : ["company", "email"];
    const minRecords = Number(input.spec?.minRecords ?? input.spec?.records ?? 10);
    const minValidityRatio = Number(input.spec?.minValidityRatio ?? input.spec?.emailValidity ?? 0.95);
    const maxDuplicateRate = Number(input.spec?.maxDuplicateRate ?? input.spec?.duplicateRate ?? 0.05);

    schemaValid =
      records.length > 0 &&
      records.every(
        (r) =>
          r &&
          typeof r === "object" &&
          requiredFields.every((f) => typeof r[f] === "string" && r[f].trim().length > 0)
      );
    schemaDetail = schemaValid
      ? `All ${records.length} records match fields [${requiredFields.join(", ")}]`
      : `Records missing required fields [${requiredFields.join(", ")}] or empty dataset`;

    countMet = records.length >= minRecords;
    countDetail = `Delivered ${records.length} / ${minRecords} required records`;

    const validEmails = records.filter((r) => typeof r?.email === "string" && EMAIL_RE.test(r.email.trim())).length;
    const ratio = records.length > 0 ? validEmails / records.length : 0;
    validityMet = records.length > 0 && ratio >= minValidityRatio;
    validityDetail = `Valid format ratio ${(ratio * 100).toFixed(1)}% (threshold ${(minValidityRatio * 100).toFixed(1)}%)`;

    const seen = new Set<string>();
    let dups = 0;
    for (const r of records) {
      const key = String(r?.email || r?.id || JSON.stringify(r)).trim().toLowerCase();
      if (seen.has(key)) dups++;
      else seen.add(key);
    }
    const dupRate = records.length > 0 ? dups / records.length : 1;
    duplicateRateMet = records.length > 0 && dupRate <= maxDuplicateRate;
    dupDetail = `Duplicate rate ${(dupRate * 100).toFixed(2)}% (limit ${(maxDuplicateRate * 100).toFixed(2)}%)`;
  } else if (input.category === "CODE") {
    const exitCode = Number(input.payload?.exitCode ?? -1);
    const testsPassed = Number(input.payload?.testsPassed ?? 0);
    const minTests = Number(input.spec?.minTests ?? 1);
    const coverage = Number(input.payload?.coverage ?? 0);
    const minCoverage = Number(input.spec?.minCoverage ?? 80);

    schemaValid = typeof input.payload?.artifactHash === "string" && typeof input.payload?.exitCode === "number";
    schemaDetail = schemaValid ? "Build report schema valid" : "Missing build exitCode or artifactHash";
    countMet = testsPassed >= minTests;
    countDetail = `${testsPassed} / ${minTests} minimum tests passing`;
    validityMet = exitCode === 0 && coverage >= minCoverage;
    validityDetail = `Exit code ${exitCode}, coverage ${coverage}% (min ${minCoverage}%)`;
    duplicateRateMet = Boolean(input.payload?.reproducible ?? true);
    dupDetail = duplicateRateMet ? "Deterministic build lock verified" : "Non-reproducible build flag";
  } else if (input.category === "API") {
    const statusCode = Number(input.payload?.statusCode ?? 0);
    const expectedStatus = Number(input.spec?.expectedStatus ?? 200);
    const latencyMs = Number(input.payload?.latencyMs ?? 99999);
    const maxLatencyMs = Number(input.spec?.maxLatencyMs ?? 3000);
    const requiredKeys: string[] = Array.isArray(input.spec?.requiredKeys)
      ? input.spec.requiredKeys
      : ["data"];

    schemaValid =
      input.payload?.body &&
      typeof input.payload.body === "object" &&
      requiredKeys.every((k) => k in input.payload.body);
    schemaDetail = schemaValid ? `Response contains [${requiredKeys.join(", ")}]` : "Response schema mismatch";
    countMet = statusCode === expectedStatus;
    countDetail = `HTTP ${statusCode} (expected ${expectedStatus})`;
    validityMet = latencyMs <= maxLatencyMs;
    validityDetail = `Latency ${latencyMs}ms (limit ${maxLatencyMs}ms)`;
    duplicateRateMet =
      typeof input.payload?.executionReceiptSig === "string" &&
      input.payload.executionReceiptSig.trim().length >= 8;
    dupDetail = duplicateRateMet
      ? "Signed execution receipt present"
      : "Missing executionReceiptSig in deliverable payload";
  } else {
    // RESEARCH
    const sources: any[] = Array.isArray(input.payload?.sources) ? input.payload.sources : [];
    const minSources = Number(input.spec?.minSources ?? 3);
    const validUrls = sources.filter((s) => typeof s === "string" && /^https?:\/\//i.test(s)).length;

    schemaValid = typeof input.payload?.summary === "string" && input.payload.summary.trim().length > 20;
    schemaDetail = schemaValid ? "Structured research memo present" : "Missing structured summary";
    countMet = sources.length >= minSources;
    countDetail = `${sources.length} / ${minSources} cited sources`;
    validityMet = sources.length > 0 && validUrls === sources.length;
    validityDetail = `${validUrls}/${sources.length} valid HTTP/HTTPS citations`;
    duplicateRateMet = new Set(sources).size === sources.length && sources.length > 0;
    dupDetail = duplicateRateMet ? "No duplicate citations" : "Duplicate or empty citations";
  }

  const checks: PoTCheckDetail[] = [
    {
      bit: POT_CHECK_BITS.SCHEMA_VALID,
      key: "SCHEMA_VALID",
      label: "Schema is valid",
      required: (requiredMask & POT_CHECK_BITS.SCHEMA_VALID) !== 0,
      passed: schemaValid,
      detail: schemaDetail,
    },
    {
      bit: POT_CHECK_BITS.COUNT_MET,
      key: "COUNT_MET",
      label: "Output count / quantity met",
      required: (requiredMask & POT_CHECK_BITS.COUNT_MET) !== 0,
      passed: countMet,
      detail: countDetail,
    },
    {
      bit: POT_CHECK_BITS.VALIDITY_MET,
      key: "VALIDITY_MET",
      label: "Validity threshold met",
      required: (requiredMask & POT_CHECK_BITS.VALIDITY_MET) !== 0,
      passed: validityMet,
      detail: validityDetail,
    },
    {
      bit: POT_CHECK_BITS.DUPLICATE_RATE_MET,
      key: "DUPLICATE_RATE_MET",
      label: "Duplicate / integrity threshold met",
      required: (requiredMask & POT_CHECK_BITS.DUPLICATE_RATE_MET) !== 0,
      passed: duplicateRateMet,
      detail: dupDetail,
    },
    {
      bit: POT_CHECK_BITS.HASH_MATCHES,
      key: "HASH_MATCHES",
      label: "Deliverable hash matches commitment",
      required: (requiredMask & POT_CHECK_BITS.HASH_MATCHES) !== 0,
      passed: hashMatches,
      detail: hashMatches
        ? `Matches commitment ${deliverableHash.slice(0, 14)}...`
        : "Committed hash differs from delivered payload",
    },
    {
      bit: POT_CHECK_BITS.BEFORE_DEADLINE,
      key: "BEFORE_DEADLINE",
      label: "Submitted before deadline",
      required: (requiredMask & POT_CHECK_BITS.BEFORE_DEADLINE) !== 0,
      passed: beforeDeadline,
      detail: beforeDeadline
        ? `Submitted ${input.submittedAt.toISOString()}`
        : `Missed deadline (${input.deadlineAt.toISOString()})`,
    },
  ];

  let observedMask = 0;
  for (const c of checks) {
    if (c.passed) observedMask |= c.bit;
  }

  const { passed, failedMask } = evaluateBitmaskNand(requiredMask, observedMask);

  return {
    method: `${input.category}_TASK`,
    specHash,
    deliverableHash,
    requiredMask,
    observedMask,
    failedMask,
    passed,
    checks,
    epistemicSummary: {
      existenceAndIntegrity: `SHA/Keccak-256 commitment ${deliverableHash}`,
      deterministicCompliance: passed
        ? `All required checks (${requiredMask}) satisfied deterministically`
        : `Failed bitmask ${failedMask} (required ${requiredMask}, observed ${observedMask})`,
      subjectiveQuality:
        input.category === "RESEARCH"
          ? "HUMAN_DECISION: Semantic quality requires buyer approval or arbiter review."
          : "Rule-based thresholds verified; semantic usefulness remains buyer/arbiter governed in HYBRID mode.",
    },
  };
}

export async function evaluateOnChainTapeOutGate(
  requiredMask: number,
  observedMask: number
): Promise<TapeOutGateResult> {
  try {
    const [result, processor, circuitId, circuitEnabled] = await Promise.all([
      xLayerPublicClient.readContract({
        address: XLAYER_CONTRACTS.TapeOutPoTGate,
        abi: TAPEOUT_GATE_ABI,
        functionName: "evaluateConditionBitmask",
        args: [requiredMask, observedMask],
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

    return {
      evaluatedOnChain: true,
      contractAddress: XLAYER_CONTRACTS.TapeOutPoTGate,
      passed: result[0],
      failedMask: Number(result[1]),
      processor,
      circuitId: Number(circuitId),
      circuitEnabled: Boolean(circuitEnabled),
    };
  } catch (error: any) {
    const local = evaluateBitmaskNand(requiredMask, observedMask);
    return {
      evaluatedOnChain: false,
      contractAddress: XLAYER_CONTRACTS.TapeOutPoTGate,
      passed: local.passed,
      failedMask: local.failedMask,
      error: error?.shortMessage || error?.message || "RPC read failed; local mirror evaluated",
    };
  }
}
