// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IDuelStakeToken} from "../HermesDuelStakes.sol";

interface IDuelStakeReceiverFixture {
    function onConfidentialTransferReceived(address operator, address from, euint64 actual, bytes calldata data)
        external returns (ebool);
}

/// @dev FHE test fixture for the actual-amount and receiver callback semantics of ERC-7984.
contract DuelStakeTokenFixture is IDuelStakeToken, ZamaEthereumConfig {
    mapping(address => euint64) public balances;
    bool public failTransfers;

    function decimals() external pure returns (uint8) { return 6; }

    function mint(address account, uint64 value) external {
        _store(account, FHE.add(balances[account], value));
    }

    function setFailTransfers(bool enabled) external {
        failTransfers = enabled;
    }

    function confidentialTransfer(address to, euint64 amount) external returns (euint64 sent) {
        sent = _move(msg.sender, to, failTransfers ? FHE.asEuint64(0) : amount);
        FHE.allowTransient(sent, msg.sender);
    }

    function confidentialTransferAndCall(
        address to, externalEuint64 amount, bytes calldata inputProof, bytes calldata data
    ) external returns (euint64) {
        euint64 sent = _move(msg.sender, to, FHE.fromExternal(amount, inputProof));
        FHE.allowTransient(sent, to);
        ebool accepted = IDuelStakeReceiverFixture(to).onConfidentialTransferReceived(msg.sender, msg.sender, sent, data);
        euint64 returned = _move(to, msg.sender, FHE.select(accepted, FHE.asEuint64(0), sent));
        return FHE.sub(sent, returned);
    }

    function _move(address from, address to, euint64 requested) private returns (euint64 amount) {
        amount = FHE.select(FHE.ge(balances[from], requested), requested, FHE.asEuint64(0));
        _store(from, FHE.sub(balances[from], amount));
        _store(to, FHE.add(balances[to], amount));
    }

    function _store(address account, euint64 value) private {
        balances[account] = FHE.allowThis(value);
        FHE.allow(value, account);
    }
}
