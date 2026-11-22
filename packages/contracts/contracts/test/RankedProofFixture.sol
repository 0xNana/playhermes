// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint8, euint256} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @dev Hardhat integration fixture for synthetic public outputs. It stores no ranked scores.
contract RankedProofFixture is ZamaEthereumConfig {
    bytes32[] private orderedHandles;

    function prepare(uint8 outcome, uint256 context) external {
        euint8 encryptedOutcome = FHE.asEuint8(outcome);
        euint256 encryptedContext = FHE.asEuint256(context);
        FHE.makePubliclyDecryptable(encryptedOutcome);
        FHE.makePubliclyDecryptable(encryptedContext);
        orderedHandles = new bytes32[](2);
        orderedHandles[0] = euint8.unwrap(encryptedOutcome);
        orderedHandles[1] = euint256.unwrap(encryptedContext);
    }

    function handles() external view returns (bytes32[] memory) {
        return orderedHandles;
    }

    function check(uint8 outcome, uint256 context, bytes calldata proof) external {
        FHE.checkSignatures(orderedHandles, abi.encode(outcome, context), proof);
    }
}
