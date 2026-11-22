// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract DemoUSDCTest is ERC20 {
    uint8 private immutable tokenDecimals;
    bool public underpay;

    constructor(uint8 decimals_) ERC20("Test USDC", "USDC") {
        tokenDecimals = decimals_;
    }

    function decimals() public view override returns (uint8) {
        return tokenDecimals;
    }

    function mint(address account, uint256 amount) external {
        _mint(account, amount);
    }

    function setUnderpay(bool enabled) external {
        underpay = enabled;
    }

    function _update(address from, address to, uint256 value) internal override {
        if (underpay && from != address(0) && to != address(0) && value != 0) {
            super._update(from, address(0), 1);
            super._update(from, to, value - 1);
        } else {
            super._update(from, to, value);
        }
    }
}
