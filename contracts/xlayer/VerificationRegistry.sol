// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {TapeOutPoTGate} from "./TapeOutPoTGate.sol";

/**
 * @title VerificationRegistry
 * @notice ERC-8004 Validation Registry backed by the deterministic TapeOutPoTGate circuit.
 */
contract VerificationRegistry is Ownable {
    struct VerificationAttestation {
        uint256 escrowId;
        bytes32 specHash;
        bytes32 deliverableHash;
        uint8 requiredMask;
        uint8 observedMask;
        uint8 failedMask;
        bool passed;
        string method;
        string evidenceUri;
        address verifier;
        uint64 verifiedAt;
    }

    TapeOutPoTGate public tapeOutGate;
    mapping(address => bool) public authorizedVerifiers;
    mapping(uint256 => VerificationAttestation) private _attestations;

    event VerifierUpdated(address indexed verifier, bool authorized);
    event TapeOutGateUpdated(address indexed newGate);
    event VerificationRecorded(
        uint256 indexed escrowId,
        bytes32 deliverableHash,
        bool passed,
        uint8 failedMask,
        string method,
        address indexed verifier
    );

    constructor(address tapeOutGateAddress) Ownable(msg.sender) {
        require(tapeOutGateAddress != address(0), "Invalid gate address");
        tapeOutGate = TapeOutPoTGate(tapeOutGateAddress);
        authorizedVerifiers[msg.sender] = true;
        emit VerifierUpdated(msg.sender, true);
    }

    function setAuthorizedVerifier(address verifier, bool authorized) external onlyOwner {
        require(verifier != address(0), "Invalid verifier");
        authorizedVerifiers[verifier] = authorized;
        emit VerifierUpdated(verifier, authorized);
    }

    function setTapeOutGate(address newGate) external onlyOwner {
        require(newGate != address(0), "Invalid gate address");
        tapeOutGate = TapeOutPoTGate(newGate);
        emit TapeOutGateUpdated(newGate);
    }

    function recordVerification(
        uint256 escrowId,
        bytes32 specHash,
        bytes32 deliverableHash,
        uint8 requiredMask,
        uint8 observedMask,
        string calldata method,
        string calldata evidenceUri
    ) external returns (bool passed) {
        require(authorizedVerifiers[msg.sender], "Not authorized verifier");
        require(deliverableHash != bytes32(0), "Deliverable hash required");

        uint8 failedMask;
        (passed, failedMask) = tapeOutGate.evaluateAndLog(escrowId, requiredMask, observedMask);

        _attestations[escrowId] = VerificationAttestation({
            escrowId: escrowId,
            specHash: specHash,
            deliverableHash: deliverableHash,
            requiredMask: requiredMask,
            observedMask: observedMask,
            failedMask: failedMask,
            passed: passed,
            method: method,
            evidenceUri: evidenceUri,
            verifier: msg.sender,
            verifiedAt: uint64(block.timestamp)
        });

        emit VerificationRecorded(escrowId, deliverableHash, passed, failedMask, method, msg.sender);
    }

    function isVerified(uint256 escrowId, bytes32 expectedDeliverableHash) external view returns (bool) {
        VerificationAttestation storage att = _attestations[escrowId];
        return att.passed && att.deliverableHash == expectedDeliverableHash && expectedDeliverableHash != bytes32(0);
    }

    function getAttestation(uint256 escrowId) external view returns (VerificationAttestation memory) {
        return _attestations[escrowId];
    }
}
