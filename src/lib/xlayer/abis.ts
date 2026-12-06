import { createPublicClient, http, parseAbi } from "viem";
import { xLayerMainnet } from "./config";
import deployments from "./deployments.json";

export const XLAYER_CHAIN_ID = deployments.chainId;

export const XLAYER_CONTRACTS = {
  StableToken: deployments.contracts.StableToken as `0x${string}`,
  AgentIdentityRegistry: deployments.contracts.AgentIdentityRegistry as `0x${string}`,
  TapeOutPoTGate: deployments.contracts.TapeOutPoTGate as `0x${string}`,
  VerificationRegistry: deployments.contracts.VerificationRegistry as `0x${string}`,
  ReputationRegistry: deployments.contracts.ReputationRegistry as `0x${string}`,
  VelumXEscrow: deployments.contracts.VelumXEscrow as `0x${string}`,
} as const;

export const ERC20_ABI = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
]);

export const AGENT_IDENTITY_ABI = parseAbi([
  "function nextAgentId() view returns (uint256)",
  "function walletToAgentId(address wallet) view returns (uint256)",
  "function registerAgent(string agentCardUri, bytes32 capabilitiesHash, string domain) returns (uint256)",
  "function updateAgentCard(uint256 agentId, string newUri, bytes32 newCapabilitiesHash)",
  "function isActiveAgent(uint256 agentId) view returns (bool)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function getAgent(uint256 agentId) view returns ((uint256 agentId, address owner, address operator, bytes32 capabilitiesHash, string domain, bool domainVerified, bool active, uint64 registeredAt))",
  "function getAgentByWallet(address wallet) view returns ((uint256 agentId, address owner, address operator, bytes32 capabilitiesHash, string domain, bool domainVerified, bool active, uint64 registeredAt))",
]);

export const TAPEOUT_GATE_ABI = parseAbi([
  "function evaluateConditionBitmask(uint8 requiredMask, uint8 observedMask) view returns (bool passed, uint8 failedMask)",
  "function processor() view returns (address)",
  "function circuitId() view returns (uint256)",
  "function circuitEnabled() view returns (bool)",
  "function setTapeOutCircuit(address processor_, uint256 circuitId_, bool enabled)",
]);

export const TAPEOUT_PROCESSOR_ABI = parseAbi([
  "function eval(uint256 circuitId, bytes input) view returns (bytes)",
  "function circuitInfo(uint256 id) view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount)",
  "function ownerOf(uint256 id) view returns (address)",
]);

export const VERIFICATION_REGISTRY_ABI = parseAbi([
  "function recordVerification(uint256 escrowId, bytes32 specHash, bytes32 deliverableHash, uint8 requiredMask, uint8 observedMask, string method, string evidenceUri) returns (bool)",
  "function isVerified(uint256 escrowId, bytes32 expectedDeliverableHash) view returns (bool)",
  "function authorizedVerifiers(address verifier) view returns (bool)",
  "function getAttestation(uint256 escrowId) view returns ((uint256 escrowId, bytes32 specHash, bytes32 deliverableHash, uint8 requiredMask, uint8 observedMask, uint8 failedMask, bool passed, string method, string evidenceUri, address verifier, uint64 verifiedAt))",
]);

export const REPUTATION_REGISTRY_ABI = parseAbi([
  "function escrowContract() view returns (address)",
  "function getReputation(uint256 agentId) view returns ((uint64 completedTasks, uint64 failedTasks, uint64 disputesWon, uint64 disputesLost, uint64 uniqueCounterparties, uint256 totalVolumeSettled, uint64 lastActivityAt))",
]);

export const VELUMX_ESCROW_ABI = parseAbi([
  "function nextEscrowId() view returns (uint256)",
  "function protocolFeeBps() view returns (uint256)",
  "function paused() view returns (bool)",
  "function arbiter() view returns (address)",
  "function feeRecipient() view returns (address)",
  "function tokenMaxAmount(address token) view returns (uint256)",
  "function createEscrow(address seller, address token, uint256 amount, uint64 deadline, bytes32 specHash, uint8 requiredCheckMask, uint8 mode, uint256 parentEscrowId, uint256[] milestoneAmounts) returns (uint256)",
  "function fundEscrow(uint256 escrowId)",
  "function cancelEscrow(uint256 escrowId)",
  "function acceptEscrow(uint256 escrowId)",
  "function submitDeliverable(uint256 escrowId, bytes32 deliverableHash, string evidenceUri)",
  "function releaseAfterVerification(uint256 escrowId)",
  "function approveAndRelease(uint256 escrowId)",
  "function releaseMilestone(uint256 escrowId, uint256 milestoneIndex, bytes32 deliverableHash)",
  "function claimTimeoutRefund(uint256 escrowId)",
  "function claimAfterReviewWindow(uint256 escrowId)",
  "function refundUnverified(uint256 escrowId)",
  "function openDispute(uint256 escrowId, string reasonUri)",
  "function resolveDispute(uint256 escrowId, uint256 sellerPayout, string resolutionUri)",
  "function getEscrow(uint256 escrowId) view returns ((uint256 id, uint256 parentEscrowId, address buyer, address seller, uint256 buyerAgentId, uint256 sellerAgentId, address token, uint256 totalAmount, uint256 releasedAmount, uint64 deadline, bytes32 specHash, uint8 requiredCheckMask, bytes32 deliverableHash, string evidenceUri, uint8 mode, uint8 status, uint64 createdAt, uint64 submittedAt))",
  "function getMilestones(uint256 escrowId) view returns ((uint256 amount, bytes32 deliverableHash, bool released)[])",
]);

export const ESCROW_STATUS_NAMES = [
  "CREATED",
  "FUNDED",
  "ACCEPTED",
  "SUBMITTED",
  "RELEASED",
  "REFUNDED",
  "DISPUTED",
  "RESOLVED",
] as const;

export const VERIFICATION_MODE_NAMES = [
  "DETERMINISTIC_POT",
  "BUYER_APPROVAL",
  "HYBRID",
] as const;

export const xLayerPublicClient = createPublicClient({
  chain: xLayerMainnet,
  transport: http("https://rpc.xlayer.tech", { timeout: 8000 }),
});
