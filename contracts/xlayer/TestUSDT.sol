// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title TestUSDT
 * @notice 6-decimal testnet ERC-20 stablecoin for VelumX Escrow demos on X Layer Testnet (Chain 1952).
 */
contract TestUSDT is ERC20 {
    uint256 public constant MAX_FAUCET_AMOUNT = 10_000 * 10 ** 6;

    event FaucetMinted(address indexed recipient, uint256 amount);

    constructor() ERC20("VelumX Test USDT", "USDT") {
        _mint(msg.sender, 1_000_000 * 10 ** 6);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function faucet(uint256 amount) external {
        require(amount > 0 && amount <= MAX_FAUCET_AMOUNT, "Amount exceeds faucet cap");
        _mint(msg.sender, amount);
        emit FaucetMinted(msg.sender, amount);
    }
}
