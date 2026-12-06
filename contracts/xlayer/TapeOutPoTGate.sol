// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @notice Minimal read interface of a TapeOut processor on X Layer, as used by third-party contracts
///         (e.g. Hashfront ReleaseGate calls `processor.eval(policyId, abi.encodePacked(bits))`).
///         Source: https://github.com/syther069/hashfront/blob/main/circuits/README.md
interface ITapeOutProcessor {
    function eval(uint256 circuitId, bytes calldata input) external view returns (bytes memory);
}

/**
 * @title TapeOutPoTGate
 * @notice Proof-of-Task condition gate.
 *
 *  Layer 1 (always on): deterministic NAND-derived implication check in Solidity.
 *      for each of 6 check bits: required => observed.
 *  Layer 2 (optional): a taped-out TapeOut circuit on X Layer, evaluated through `processor.eval`.
 *      The circuit receives one byte where bit i = (!required_i) OR observed_i, and must return 1 in output bit 0
 *      (a 6-input AND). The final verdict is `layer1 AND layer2`, so a misconfigured or malicious circuit can only
 *      make the gate stricter, never looser.
 *
 *  A TapeOut circuit is deterministic boolean logic. It does not prove that task output is correct; it enforces
 *  which check results are required before funds may move.
 */
contract TapeOutPoTGate is Ownable {
    ITapeOutProcessor public processor;
    uint256 public circuitId;
    bool public circuitEnabled;

    event CircuitEvaluated(
        uint256 indexed escrowId,
        uint8 requiredMask,
        uint8 observedMask,
        uint8 failedMask,
        bool passed
    );
    event TapeOutCircuitUpdated(address indexed processor, uint256 circuitId, bool enabled);

    constructor() Ownable(msg.sender) {}

    function nandGate(bool a, bool b) public pure returns (bool) {
        return !(a && b);
    }

    function notGate(bool a) public pure returns (bool) {
        return nandGate(a, a);
    }

    function andGate(bool a, bool b) public pure returns (bool) {
        bool n = nandGate(a, b);
        return nandGate(n, n);
    }

    function impliesGate(bool req, bool obs) public pure returns (bool) {
        // req => obs == !(req && !obs) == nandGate(req, notGate(obs))
        return nandGate(req, notGate(obs));
    }

    /**
     * @notice Evaluates 6 deterministic PoT check bits (0..5) using NAND-derived implication gates.
     */
    function evaluateConditionBitmask(
        uint8 requiredMask,
        uint8 observedMask
    ) public view returns (bool passed, uint8 failedMask) {
        passed = true;
        failedMask = 0;

        for (uint8 i = 0; i < 6; i++) {
            uint8 bit = uint8(1 << i);
            bool reqBit = (requiredMask & bit) != 0;
            bool obsBit = (observedMask & bit) != 0;
            bool ok = impliesGate(reqBit, obsBit);
            if (!ok) {
                failedMask |= bit;
            }
            passed = andGate(passed, ok);
        }
        if (passed && circuitEnabled) {
            uint8 effective = (~requiredMask | observedMask) & 0x3F;
            bytes memory out = processor.eval(circuitId, abi.encodePacked(effective));
            if (out.length == 0 || (uint8(out[0]) & 1) != 1) {
                passed = false;
            }
        }
    }

    function evaluateAndLog(
        uint256 escrowId,
        uint8 requiredMask,
        uint8 observedMask
    ) external returns (bool passed, uint8 failedMask) {
        (passed, failedMask) = evaluateConditionBitmask(requiredMask, observedMask);
        emit CircuitEvaluated(escrowId, requiredMask, observedMask, failedMask, passed);
    }

    function setTapeOutCircuit(address processor_, uint256 circuitId_, bool enabled) external onlyOwner {
        require(!enabled || processor_ != address(0), "Processor required");
        processor = ITapeOutProcessor(processor_);
        circuitId = circuitId_;
        circuitEnabled = enabled;
        emit TapeOutCircuitUpdated(processor_, circuitId_, enabled);
    }
}
