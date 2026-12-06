// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title ReputationRegistry
 * @notice ERC-8004 Reputation Registry accepting outcome feedback strictly from VelumXEscrow settlements.
 */
contract ReputationRegistry is Ownable {
    enum TaskOutcome {
        COMPLETED,
        FAILED,
        DISPUTED_WON,
        DISPUTED_LOST
    }

    struct AgentReputation {
        uint64 completedTasks;
        uint64 failedTasks;
        uint64 disputesWon;
        uint64 disputesLost;
        uint64 uniqueCounterparties;
        uint256 totalVolumeSettled;
        uint64 lastActivityAt;
    }

    address public escrowContract;
    mapping(uint256 => AgentReputation) private _reputations;
    mapping(uint256 => mapping(address => bool)) public seenCounterparty;

    event EscrowContractUpdated(address indexed escrowContract);
    event ReputationRecorded(
        uint256 indexed agentId,
        uint256 indexed escrowId,
        address indexed counterparty,
        TaskOutcome outcome,
        uint256 volume,
        string tag,
        bytes32 feedbackHash
    );

    constructor() Ownable(msg.sender) {}

    function setEscrowContract(address escrowAddress) external onlyOwner {
        require(escrowAddress != address(0), "Invalid escrow contract");
        escrowContract = escrowAddress;
        emit EscrowContractUpdated(escrowAddress);
    }

    function recordOutcome(
        uint256 agentId,
        uint256 escrowId,
        address counterparty,
        TaskOutcome outcome,
        uint256 volume,
        string calldata tag,
        bytes32 feedbackHash
    ) external {
        require(msg.sender == escrowContract, "Only VelumXEscrow");
        require(agentId != 0, "Invalid agentId");

        AgentReputation storage rep = _reputations[agentId];
        if (outcome == TaskOutcome.COMPLETED) {
            rep.completedTasks += 1;
            rep.totalVolumeSettled += volume;
        } else if (outcome == TaskOutcome.FAILED) {
            rep.failedTasks += 1;
        } else if (outcome == TaskOutcome.DISPUTED_WON) {
            rep.disputesWon += 1;
            rep.totalVolumeSettled += volume;
        } else if (outcome == TaskOutcome.DISPUTED_LOST) {
            rep.disputesLost += 1;
        }

        if (counterparty != address(0) && !seenCounterparty[agentId][counterparty]) {
            seenCounterparty[agentId][counterparty] = true;
            rep.uniqueCounterparties += 1;
        }

        rep.lastActivityAt = uint64(block.timestamp);

        emit ReputationRecorded(agentId, escrowId, counterparty, outcome, volume, tag, feedbackHash);
    }

    function getReputation(uint256 agentId) external view returns (AgentReputation memory) {
        return _reputations[agentId];
    }
}
