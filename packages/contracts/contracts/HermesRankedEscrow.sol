// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint16} from "@fhevm/solidity/lib/FHE.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {HermesRanked} from "./HermesRanked.sol";

/// @notice Ranked snapshot reveals paid with Circle's Ethereum Sepolia demo USDC.
contract HermesRankedEscrow is HermesRanked, ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public constant SEPOLIA_DEMO_USDC = 0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238;
    uint8 public constant DEMO_TOKEN_DECIMALS = 6;
    uint256 public constant REVEAL_PRICE = 10 ** uint256(DEMO_TOKEN_DECIMALS);
    IERC20 public immutable demoToken;

    enum RevealStatus { Unknown, Pending, Accepted, Declined, Refunded }

    struct RevealRequest {
        uint256 snapshotId;
        bytes32 scoreHandle;
        address buyer;
        address owner;
        uint256 price;
        uint64 expiresAt;
        RevealStatus status;
    }

    uint256 public revealCount;
    mapping(uint256 => RevealRequest) private reveals;

    error InvalidDemoToken();
    error SnapshotUnavailable();
    error CompetitionNotSettled();
    error InvalidRevealExpiry();
    error OwnerCannotBuy();
    error RevealNotPending();
    error NotRevealOwner();
    error RevealExpired();
    error NotRevealBuyer();
    error RevealNotRefundable();
    error IncorrectTokenAmount();

    event RevealOpened(
        uint256 indexed requestId,
        uint256 indexed snapshotId,
        address indexed buyer,
        address owner,
        uint256 price,
        uint64 expiresAt
    );
    event RevealAccepted(uint256 indexed requestId);
    event RevealDeclined(uint256 indexed requestId);
    event RevealRefunded(uint256 indexed requestId);

    constructor(address startRelayer, address submitter, address token) HermesRanked(startRelayer, submitter) {
        if (
            (block.chainid != 31337 && (block.chainid != 11155111 || token != SEPOLIA_DEMO_USDC)) ||
            token.code.length == 0 || IERC20Metadata(token).decimals() != DEMO_TOKEN_DECIMALS
        ) revert InvalidDemoToken();
        demoToken = IERC20(token);
    }

    function getRevealRequest(uint256 requestId) external view returns (RevealRequest memory) {
        return reveals[requestId];
    }

    function openReveal(uint256 snapshotId, uint64 expiresAt) external nonReentrant returns (uint256 requestId) {
        if (expiresAt <= block.timestamp) revert InvalidRevealExpiry();
        Run memory run = this.getRun(snapshotId);
        if (run.scoreHandle == bytes32(0)) revert SnapshotUnavailable();
        if (run.pilot == msg.sender) revert OwnerCannotBuy();
        _requireSettledCompetition(run);

        requestId = ++revealCount;
        reveals[requestId] = RevealRequest(
            snapshotId, run.scoreHandle, msg.sender, run.pilot, REVEAL_PRICE, expiresAt, RevealStatus.Pending
        );

        uint256 balance = demoToken.balanceOf(address(this));
        demoToken.safeTransferFrom(msg.sender, address(this), REVEAL_PRICE);
        if (demoToken.balanceOf(address(this)) != balance + REVEAL_PRICE) revert IncorrectTokenAmount();
        emit RevealOpened(requestId, snapshotId, msg.sender, run.pilot, REVEAL_PRICE, expiresAt);
    }

    function acceptReveal(uint256 requestId) external nonReentrant {
        RevealRequest storage request = _ownerPendingReveal(requestId);
        request.status = RevealStatus.Accepted;
        FHE.allow(euint16.wrap(request.scoreHandle), request.buyer);
        _payExact(request.owner, request.price);
        emit RevealAccepted(requestId);
    }

    function declineReveal(uint256 requestId) external nonReentrant {
        RevealRequest storage request = _ownerPendingReveal(requestId);
        request.status = RevealStatus.Declined;
        emit RevealDeclined(requestId);
    }

    function refundReveal(uint256 requestId) external nonReentrant {
        RevealRequest storage request = reveals[requestId];
        if (
            request.status != RevealStatus.Declined &&
            !(request.status == RevealStatus.Pending && block.timestamp >= request.expiresAt)
        ) revert RevealNotRefundable();
        if (request.buyer != msg.sender) revert NotRevealBuyer();
        request.status = RevealStatus.Refunded;
        _payExact(request.buyer, request.price);
        emit RevealRefunded(requestId);
    }

    function _requireSettledCompetition(Run memory run) private view {
        if (run.weekId != 0) {
            WeeklyView memory week = this.getWeek(run.weekId);
            if (block.timestamp < week.submissionDeadline || week.status != WeeklyStatus.Finalized) {
                revert CompetitionNotSettled();
            }
        } else {
            if (block.timestamp < this.getChallenge(run.challengeId).submissionDeadline) revert CompetitionNotSettled();
            (ChallengeResult memory result,,) = this.getChallengeResult(run.challengeId);
            if (result.status != ChallengeStatus.Finalized) revert CompetitionNotSettled();
        }
    }

    function _ownerPendingReveal(uint256 requestId) private view returns (RevealRequest storage request) {
        request = reveals[requestId];
        if (request.status != RevealStatus.Pending) revert RevealNotPending();
        if (request.owner != msg.sender) revert NotRevealOwner();
        if (block.timestamp >= request.expiresAt) revert RevealExpired();
    }

    function _payExact(address recipient, uint256 amount) private {
        uint256 balance = demoToken.balanceOf(address(this));
        uint256 recipientBalance = demoToken.balanceOf(recipient);
        demoToken.safeTransfer(recipient, amount);
        if (demoToken.balanceOf(address(this)) != balance - amount || demoToken.balanceOf(recipient) != recipientBalance + amount) {
            revert IncorrectTokenAmount();
        }
    }
}
