// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice MOCK. Test double that mimics the `eval(uint256,bytes)` view of a TapeOut processor and implements a
///         6-input AND. It is NOT TapeOut. Use only on local/test networks. On X Layer mainnet the gate must point at a
///         real TapeOut processor and a circuit taped out with the same truth table.
contract MockTapeOutProcessor {
    bool public forceReject;

    function setForceReject(bool v) external {
        forceReject = v;
    }

    function eval(uint256, bytes calldata input) external view returns (bytes memory) {
        require(input.length == 1, "bad input length");
        bool allOnes = (uint8(input[0]) & 0x3F) == 0x3F;
        return abi.encodePacked(uint8(allOnes && !forceReject ? 1 : 0));
    }
}
