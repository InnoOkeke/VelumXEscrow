// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {AgentIdentityRegistry} from "./AgentIdentityRegistry.sol";
import {VerificationRegistry} from "./VerificationRegistry.sol";
import {ReputationRegistry} from "./ReputationRegistry.sol";

/**
 * @title VelumXEscrow
 * @notice Programmable trust and settlement escrow for autonomous AI agents on OKX X Layer.
 *         Supports conditional PoT release, multi-stage milestones, subcontracting, timeout refunds, and disputes.
 * @dev UNAUDITED. Launch controls: tokens must be allowlisted with a per-escrow amount cap (`tokenMaxAmount`),
 *      ownership transfers are two-step, and funds can always be released, refunded or disputed while paused.
 *      Release by Proof of Task requires the registry attestation to match this escrow's spec hash, required mask
 *      and deliverable hash, so a verifier cannot weaken the rule it is judged against.
 */
contract VelumXEscrow is ReentrancyGuard, Pausable, Ownable2Step {
    using SafeERC20 for IERC20;

    enum EscrowStatus {
        CREATED,
        FUNDED,
        ACCEPTED,
        SUBMITTED,
        RELEASED,
        REFUNDED,
        DISPUTED,
        RESOLVED
    }

    enum VerificationMode {
        DETERMINISTIC_POT,
        BUYER_APPROVAL,
        HYBRID
    }

    struct Milestone {
        uint256 amount;
        bytes32 deliverableHash;
        bool released;
    }

    struct Escrow {
        uint256 id;
        uint256 parentEscrowId;
        address buyer;
        address seller;
        uint256 buyerAgentId;
        uint256 sellerAgentId;
        address token;
        uint256 totalAmount;
        uint256 releasedAmount;
        uint64 deadline;
        bytes32 specHash;
        uint8 requiredCheckMask;
        bytes32 deliverableHash;
        string evidenceUri;
        VerificationMode mode;
        EscrowStatus status;
        uint64 createdAt;
        uint64 submittedAt;
    }

    uint256 public constant MAX_FEE_BPS = 500; // 5% hard ceiling
    /// @notice After a deliverable is submitted the buyer has this long to approve, dispute or (in PoT mode) see it verified.
    uint256 public constant REVIEW_WINDOW = 7 days;
    uint256 public protocolFeeBps = 75; // 0.75%

    AgentIdentityRegistry public identityRegistry;
    VerificationRegistry public verificationRegistry;
    ReputationRegistry public reputationRegistry;
    address public feeRecipient;
    address public arbiter;

    uint256 public nextEscrowId = 1;
    mapping(uint256 => Escrow) private _escrows;
    mapping(uint256 => Milestone[]) private _milestones;

    /// @notice Per-escrow amount cap per token, in token base units. 0 means the token is not allowed.
    mapping(address => uint256) public tokenMaxAmount;

    /// @notice Deliverable hashes already consumed by a milestone release, per escrow. Stops one verification
    ///         from paying out several milestones.
    mapping(uint256 => mapping(bytes32 => bool)) public deliverableUsed;

    event EscrowCreated(
        uint256 indexed escrowId,
        uint256 indexed parentEscrowId,
        address indexed buyer,
        address seller,
        address token,
        uint256 totalAmount,
        uint64 deadline,
        bytes32 specHash,
        VerificationMode mode
    );
    event EscrowFunded(uint256 indexed escrowId, address indexed buyer, uint256 amount);
    event EscrowAccepted(uint256 indexed escrowId, address indexed seller);
    event DeliverableSubmitted(uint256 indexed escrowId, bytes32 deliverableHash, string evidenceUri);
    event EscrowReleased(uint256 indexed escrowId, address indexed seller, uint256 sellerNet, uint256 feeAmount);
    event MilestoneReleased(uint256 indexed escrowId, uint256 indexed milestoneIndex, uint256 netAmount, uint256 feeAmount);
    event EscrowRefunded(uint256 indexed escrowId, address indexed buyer, uint256 refundAmount);
    event DisputeOpened(uint256 indexed escrowId, address indexed openedBy, string reasonUri);
    event DisputeResolved(
        uint256 indexed escrowId,
        uint256 sellerNet,
        uint256 buyerRefund,
        uint256 feeAmount,
        string resolutionUri
    );
    event EscrowCancelled(uint256 indexed escrowId, address indexed buyer, uint256 refundAmount);
    event TokenLimitUpdated(address indexed token, uint256 maxAmount);
    event ReviewWindowRelease(uint256 indexed escrowId, address indexed seller, uint256 amount);
    event UnverifiedRefund(uint256 indexed escrowId, address indexed buyer, uint256 amount);
    event ProtocolFeeUpdated(uint256 newFeeBps);
    event ArbiterUpdated(address indexed newArbiter);
    event FeeRecipientUpdated(address indexed newFeeRecipient);

    constructor(
        address identityRegistry_,
        address verificationRegistry_,
        address reputationRegistry_,
        address feeRecipient_,
        address arbiter_
    ) Ownable(msg.sender) {
        require(identityRegistry_ != address(0), "Invalid identity registry");
        require(verificationRegistry_ != address(0), "Invalid verification registry");
        require(reputationRegistry_ != address(0), "Invalid reputation registry");
        require(feeRecipient_ != address(0), "Invalid fee recipient");
        require(arbiter_ != address(0), "Invalid arbiter");

        identityRegistry = AgentIdentityRegistry(identityRegistry_);
        verificationRegistry = VerificationRegistry(verificationRegistry_);
        reputationRegistry = ReputationRegistry(reputationRegistry_);
        feeRecipient = feeRecipient_;
        arbiter = arbiter_;
    }

    function createEscrow(
        address seller,
        address token,
        uint256 amount,
        uint64 deadline,
        bytes32 specHash,
        uint8 requiredCheckMask,
        VerificationMode mode,
        uint256 parentEscrowId,
        uint256[] calldata milestoneAmounts
    ) external whenNotPaused returns (uint256 escrowId) {
        require(seller != address(0), "Seller required");
        require(seller != msg.sender, "Self-dealing blocked");
        require(token != address(0), "ERC20 token required");
        require(amount > 0, "Amount must be positive");
        require(tokenMaxAmount[token] != 0, "Token not allowed");
        require(amount <= tokenMaxAmount[token], "Amount exceeds token limit");
        require(deadline > block.timestamp, "Deadline must be in future");

        if (parentEscrowId != 0) {
            Escrow storage parent = _escrows[parentEscrowId];
            require(parent.id != 0, "Parent escrow not found");
            require(parent.seller == msg.sender, "Only parent seller can subcontract");
        }

        if (milestoneAmounts.length > 0) {
            uint256 sum = 0;
            for (uint256 i = 0; i < milestoneAmounts.length; i++) {
                require(milestoneAmounts[i] > 0, "Milestone must be positive");
                sum += milestoneAmounts[i];
            }
            require(sum == amount, "Milestone sum mismatch");
        }

        uint256 buyerAgentId = identityRegistry.walletToAgentId(msg.sender);
        uint256 sellerAgentId = identityRegistry.walletToAgentId(seller);

        escrowId = nextEscrowId++;
        _escrows[escrowId] = Escrow({
            id: escrowId,
            parentEscrowId: parentEscrowId,
            buyer: msg.sender,
            seller: seller,
            buyerAgentId: buyerAgentId,
            sellerAgentId: sellerAgentId,
            token: token,
            totalAmount: amount,
            releasedAmount: 0,
            deadline: deadline,
            specHash: specHash,
            requiredCheckMask: requiredCheckMask,
            deliverableHash: bytes32(0),
            evidenceUri: "",
            mode: mode,
            status: EscrowStatus.CREATED,
            createdAt: uint64(block.timestamp),
            submittedAt: 0
        });

        for (uint256 i = 0; i < milestoneAmounts.length; i++) {
            _milestones[escrowId].push(
                Milestone({amount: milestoneAmounts[i], deliverableHash: bytes32(0), released: false})
            );
        }

        emit EscrowCreated(escrowId, parentEscrowId, msg.sender, seller, token, amount, deadline, specHash, mode);
    }

    function fundEscrow(uint256 escrowId) external nonReentrant whenNotPaused {
        Escrow storage e = _escrows[escrowId];
        require(e.id != 0, "Escrow not found");
        require(msg.sender == e.buyer, "Only buyer can fund");
        require(e.status == EscrowStatus.CREATED, "Already funded or closed");

        e.status = EscrowStatus.FUNDED;
        uint256 balanceBefore = IERC20(e.token).balanceOf(address(this));
        IERC20(e.token).safeTransferFrom(msg.sender, address(this), e.totalAmount);
        // Reject fee-on-transfer or otherwise lossy tokens: the escrow must hold exactly what it promises to pay out.
        require(IERC20(e.token).balanceOf(address(this)) - balanceBefore == e.totalAmount, "Lossy token");

        emit EscrowFunded(escrowId, msg.sender, e.totalAmount);
    }

    /// @notice Buyer cancels before the seller accepts. Returns funds if already funded.
    function cancelEscrow(uint256 escrowId) external nonReentrant {
        Escrow storage e = _escrows[escrowId];
        require(e.id != 0, "Escrow not found");
        require(msg.sender == e.buyer, "Only buyer can cancel");
        require(
            e.status == EscrowStatus.CREATED || e.status == EscrowStatus.FUNDED,
            "Cannot cancel after acceptance"
        );

        uint256 refund = e.status == EscrowStatus.FUNDED ? e.totalAmount : 0;
        e.status = EscrowStatus.REFUNDED;
        if (refund > 0) {
            IERC20(e.token).safeTransfer(e.buyer, refund);
        }
        emit EscrowCancelled(escrowId, e.buyer, refund);
    }

    function acceptEscrow(uint256 escrowId) external {
        Escrow storage e = _escrows[escrowId];
        require(e.id != 0, "Escrow not found");
        require(msg.sender == e.seller, "Only seller can accept");
        require(e.status == EscrowStatus.FUNDED, "Escrow must be funded");
        require(block.timestamp < e.deadline, "Deadline passed");

        e.status = EscrowStatus.ACCEPTED;
        emit EscrowAccepted(escrowId, msg.sender);
    }

    function submitDeliverable(
        uint256 escrowId,
        bytes32 deliverableHash,
        string calldata evidenceUri
    ) external {
        Escrow storage e = _escrows[escrowId];
        require(e.id != 0, "Escrow not found");
        require(msg.sender == e.seller, "Only seller can submit");
        require(e.status == EscrowStatus.ACCEPTED, "Escrow must be accepted");
        require(block.timestamp <= e.deadline, "Deadline passed");
        require(deliverableHash != bytes32(0), "Deliverable hash required");

        e.deliverableHash = deliverableHash;
        e.evidenceUri = evidenceUri;
        e.status = EscrowStatus.SUBMITTED;
        e.submittedAt = uint64(block.timestamp);

        emit DeliverableSubmitted(escrowId, deliverableHash, evidenceUri);
    }

    function releaseAfterVerification(uint256 escrowId) external nonReentrant {
        Escrow storage e = _escrows[escrowId];
        require(e.id != 0, "Escrow not found");
        require(e.status == EscrowStatus.SUBMITTED, "Deliverable not submitted");
        require(
            e.mode == VerificationMode.DETERMINISTIC_POT || e.mode == VerificationMode.HYBRID,
            "Requires buyer approval mode"
        );
        require(_potVerified(e), "Proof of Task verification failed or missing");
        require(!deliverableUsed[escrowId][e.deliverableHash], "Verification already used by a milestone");

        _finalizeRelease(e, "pot_verified");
    }

    function approveAndRelease(uint256 escrowId) external nonReentrant {
        Escrow storage e = _escrows[escrowId];
        require(e.id != 0, "Escrow not found");
        require(msg.sender == e.buyer, "Only buyer can approve");
        require(e.status == EscrowStatus.SUBMITTED, "Deliverable not submitted");
        require(
            e.mode == VerificationMode.BUYER_APPROVAL || e.mode == VerificationMode.HYBRID,
            "Deterministic PoT required"
        );

        _finalizeRelease(e, "buyer_approved");
    }

    function releaseMilestone(
        uint256 escrowId,
        uint256 milestoneIndex,
        bytes32 deliverableHash
    ) external nonReentrant {
        Escrow storage e = _escrows[escrowId];
        require(e.id != 0, "Escrow not found");
        require(
            e.status == EscrowStatus.ACCEPTED || e.status == EscrowStatus.SUBMITTED,
            "Invalid escrow status"
        );
        Milestone[] storage ms = _milestones[escrowId];
        require(milestoneIndex < ms.length, "Invalid milestone index");
        Milestone storage m = ms[milestoneIndex];
        require(!m.released, "Milestone already released");

        bool buyerAuthorized = msg.sender == e.buyer;
        bool potVerified = deliverableHash != bytes32(0) && _potVerifiedFor(e, deliverableHash);
        require(buyerAuthorized || potVerified, "Not authorized or PoT unverified");
        if (!buyerAuthorized) {
            // A verification pays out one milestone. The verifier must record a new attestation (new deliverable hash)
            // for every further milestone.
            require(!deliverableUsed[escrowId][deliverableHash], "Verification already used");
        }
        if (deliverableHash != bytes32(0)) {
            deliverableUsed[escrowId][deliverableHash] = true;
        }

        m.released = true;
        m.deliverableHash = deliverableHash;
        e.releasedAmount += m.amount;

        (uint256 netAmount, uint256 feeAmount) = _payoutWithFee(e.token, e.seller, m.amount);

        emit MilestoneReleased(escrowId, milestoneIndex, netAmount, feeAmount);

        if (e.releasedAmount == e.totalAmount) {
            e.status = EscrowStatus.RELEASED;
            emit EscrowReleased(escrowId, e.seller, e.totalAmount, 0);
            if (e.sellerAgentId != 0) {
                reputationRegistry.recordOutcome(
                    e.sellerAgentId,
                    e.id,
                    e.buyer,
                    ReputationRegistry.TaskOutcome.COMPLETED,
                    e.totalAmount,
                    "milestones_completed",
                    deliverableHash
                );
            }
        }
    }

    function claimTimeoutRefund(uint256 escrowId) external nonReentrant {
        Escrow storage e = _escrows[escrowId];
        require(e.id != 0, "Escrow not found");
        require(msg.sender == e.buyer, "Only buyer can claim refund");
        require(
            e.status == EscrowStatus.FUNDED || e.status == EscrowStatus.ACCEPTED,
            "Refund unavailable in current status"
        );
        require(block.timestamp > e.deadline, "Deadline has not passed");

        EscrowStatus prevStatus = e.status;
        uint256 remaining = e.totalAmount - e.releasedAmount;
        e.status = EscrowStatus.REFUNDED;

        if (remaining > 0) {
            IERC20(e.token).safeTransfer(e.buyer, remaining);
        }

        emit EscrowRefunded(escrowId, e.buyer, remaining);

        if (prevStatus == EscrowStatus.ACCEPTED && e.sellerAgentId != 0) {
            reputationRegistry.recordOutcome(
                e.sellerAgentId,
                e.id,
                e.buyer,
                ReputationRegistry.TaskOutcome.FAILED,
                0,
                "deadline_missed",
                bytes32(0)
            );
        }
    }

    /// @notice Seller collects after the review window if the buyer neither approved nor disputed.
    ///         Only for modes where buyer approval is part of the rule (BUYER_APPROVAL, HYBRID).
    function claimAfterReviewWindow(uint256 escrowId) external nonReentrant {
        Escrow storage e = _escrows[escrowId];
        require(e.id != 0, "Escrow not found");
        require(msg.sender == e.seller, "Only seller");
        require(e.status == EscrowStatus.SUBMITTED, "Deliverable not submitted");
        require(
            e.mode == VerificationMode.BUYER_APPROVAL || e.mode == VerificationMode.HYBRID,
            "Not available in PoT-only mode"
        );
        require(block.timestamp > uint256(e.submittedAt) + REVIEW_WINDOW, "Review window open");

        uint256 remaining = e.totalAmount - e.releasedAmount;
        emit ReviewWindowRelease(escrowId, e.seller, remaining);
        _finalizeRelease(e, "review_window_elapsed");
    }

    /// @notice Buyer reclaims funds in PoT-only mode when, after the review window, no matching passing verification exists.
    ///         The seller can open a dispute before this to put the case to the arbiter.
    function refundUnverified(uint256 escrowId) external nonReentrant {
        Escrow storage e = _escrows[escrowId];
        require(e.id != 0, "Escrow not found");
        require(msg.sender == e.buyer, "Only buyer");
        require(e.status == EscrowStatus.SUBMITTED, "Deliverable not submitted");
        require(e.mode == VerificationMode.DETERMINISTIC_POT, "Only in PoT-only mode");
        require(block.timestamp > uint256(e.submittedAt) + REVIEW_WINDOW, "Review window open");
        require(!_potVerified(e), "Verification passed");

        uint256 remaining = e.totalAmount - e.releasedAmount;
        e.status = EscrowStatus.REFUNDED;
        if (remaining > 0) {
            IERC20(e.token).safeTransfer(e.buyer, remaining);
        }
        emit UnverifiedRefund(escrowId, e.buyer, remaining);

        if (e.sellerAgentId != 0) {
            reputationRegistry.recordOutcome(
                e.sellerAgentId,
                e.id,
                e.buyer,
                ReputationRegistry.TaskOutcome.FAILED,
                0,
                "verification_failed",
                e.deliverableHash
            );
        }
    }

    function openDispute(uint256 escrowId, string calldata reasonUri) external {
        Escrow storage e = _escrows[escrowId];
        require(e.id != 0, "Escrow not found");
        require(msg.sender == e.buyer || msg.sender == e.seller, "Only party can dispute");
        require(
            e.status == EscrowStatus.ACCEPTED || e.status == EscrowStatus.SUBMITTED,
            "Dispute unavailable"
        );

        e.status = EscrowStatus.DISPUTED;
        emit DisputeOpened(escrowId, msg.sender, reasonUri);
    }

    function resolveDispute(
        uint256 escrowId,
        uint256 sellerPayout,
        string calldata resolutionUri
    ) external nonReentrant {
        require(msg.sender == arbiter, "Only arbiter");
        Escrow storage e = _escrows[escrowId];
        require(e.id != 0, "Escrow not found");
        require(e.status == EscrowStatus.DISPUTED, "Escrow not disputed");

        uint256 remaining = e.totalAmount - e.releasedAmount;
        require(sellerPayout <= remaining, "Payout exceeds remaining");

        uint256 buyerRefund = remaining - sellerPayout;
        e.releasedAmount = e.totalAmount;
        e.status = EscrowStatus.RESOLVED;

        uint256 sellerNet = 0;
        uint256 feeAmount = 0;
        if (sellerPayout > 0) {
            (sellerNet, feeAmount) = _payoutWithFee(e.token, e.seller, sellerPayout);
        }
        if (buyerRefund > 0) {
            IERC20(e.token).safeTransfer(e.buyer, buyerRefund);
        }

        emit DisputeResolved(escrowId, sellerNet, buyerRefund, feeAmount, resolutionUri);

        if (e.sellerAgentId != 0) {
            ReputationRegistry.TaskOutcome outcome = sellerPayout >= buyerRefund
                ? ReputationRegistry.TaskOutcome.DISPUTED_WON
                : ReputationRegistry.TaskOutcome.DISPUTED_LOST;
            reputationRegistry.recordOutcome(
                e.sellerAgentId,
                e.id,
                e.buyer,
                outcome,
                sellerPayout,
                "dispute_resolved",
                keccak256(bytes(resolutionUri))
            );
        }
    }

    function _potVerified(Escrow storage e) internal view returns (bool) {
        return _potVerifiedFor(e, e.deliverableHash);
    }

    /// @dev The attestation must be for this escrow's spec and required mask, not just any passing record.
    function _potVerifiedFor(Escrow storage e, bytes32 deliverableHash) internal view returns (bool) {
        VerificationRegistry.VerificationAttestation memory a = verificationRegistry.getAttestation(e.id);
        return
            a.passed &&
            a.escrowId == e.id &&
            a.specHash == e.specHash &&
            a.requiredMask == e.requiredCheckMask &&
            a.deliverableHash == deliverableHash &&
            deliverableHash != bytes32(0);
    }

    function _finalizeRelease(Escrow storage e, string memory tag) internal {
        uint256 remaining = e.totalAmount - e.releasedAmount;
        require(remaining > 0, "Nothing left to release");

        e.releasedAmount = e.totalAmount;
        e.status = EscrowStatus.RELEASED;

        (uint256 sellerNet, uint256 feeAmount) = _payoutWithFee(e.token, e.seller, remaining);

        emit EscrowReleased(e.id, e.seller, sellerNet, feeAmount);

        if (e.sellerAgentId != 0) {
            reputationRegistry.recordOutcome(
                e.sellerAgentId,
                e.id,
                e.buyer,
                ReputationRegistry.TaskOutcome.COMPLETED,
                remaining,
                tag,
                e.deliverableHash
            );
        }
    }

    function _payoutWithFee(
        address token,
        address recipient,
        uint256 grossAmount
    ) internal returns (uint256 netAmount, uint256 feeAmount) {
        feeAmount = (grossAmount * protocolFeeBps) / 10_000;
        netAmount = grossAmount - feeAmount;
        if (feeAmount > 0) {
            IERC20(token).safeTransfer(feeRecipient, feeAmount);
        }
        if (netAmount > 0) {
            IERC20(token).safeTransfer(recipient, netAmount);
        }
    }

    function setProtocolFeeBps(uint256 newFeeBps) external onlyOwner {
        require(newFeeBps <= MAX_FEE_BPS, "Exceeds max fee");
        protocolFeeBps = newFeeBps;
        emit ProtocolFeeUpdated(newFeeBps);
    }

    /// @notice Allow a token and set its per-escrow cap (base units). Set 0 to disallow.
    function setTokenLimit(address token, uint256 maxAmount) external onlyOwner {
        require(token != address(0), "Invalid token");
        tokenMaxAmount[token] = maxAmount;
        emit TokenLimitUpdated(token, maxAmount);
    }

    function setArbiter(address newArbiter) external onlyOwner {
        require(newArbiter != address(0), "Invalid arbiter");
        arbiter = newArbiter;
        emit ArbiterUpdated(newArbiter);
    }

    function setFeeRecipient(address newFeeRecipient) external onlyOwner {
        require(newFeeRecipient != address(0), "Invalid fee recipient");
        feeRecipient = newFeeRecipient;
        emit FeeRecipientUpdated(newFeeRecipient);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function getEscrow(uint256 escrowId) external view returns (Escrow memory) {
        require(_escrows[escrowId].id != 0, "Escrow not found");
        return _escrows[escrowId];
    }

    function getMilestones(uint256 escrowId) external view returns (Milestone[] memory) {
        return _milestones[escrowId];
    }
}
