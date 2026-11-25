// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {HermesWeekly} from "./HermesWeekly.sol";

/// @notice Wallet-owned aircraft cosmetics and a Top 3 prize pool backed by the ranked weekly proof.
contract HermesCosmeticShop is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint8 public constant COSMETIC_COUNT = 10;
    uint8 public constant DEMO_TOKEN_DECIMALS = 6;
    address public constant SEPOLIA_DEMO_USDC = 0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238;
    HermesWeekly public immutable ranked;
    IERC20 public immutable demoToken;
    address public immutable treasury;
    uint256[10] private cosmeticPrices;
    uint256 public immutable firstShopWeek;

    struct WeekPool {
        uint256 funded;
        uint256 reserved;
        uint256 claimed;
        uint256 rolledForward;
        uint256 rolloverWeek;
        bool allocated;
    }

    struct Prize {
        uint256 amount;
        bool claimed;
    }

    mapping(address => uint16) public ownedCosmetics;
    mapping(address => uint8) public equippedCosmetic;
    mapping(address => uint8[4]) private aircraftBuilds;
    mapping(uint256 => WeekPool) private pools;
    mapping(uint256 => mapping(address => Prize)) private prizes;
    uint256 public unallocatedPoolFunds;
    uint256 public outstandingPrizeFunds;

    error InvalidShopConfig();
    error InvalidDemoToken();
    error InvalidCosmetic();
    error CosmeticAlreadyOwned();
    error CosmeticNotOwned();
    error InvalidCart();
    error IncorrectCartTotal();
    error UnknownShopWeek();
    error WeekStillOpen();
    error WeekNotFinalized();
    error WeekAlreadyAllocated();
    error PrizeUnavailable();
    error IncorrectTokenAmount();

    event CosmeticPurchased(
        address indexed buyer, uint8 indexed cosmeticId, uint256 indexed week, uint256 price, uint256 contribution
    );
    event CosmeticEquipped(address indexed pilot, uint8 indexed cosmeticId);
    event AircraftSlotChanged(address indexed pilot, uint8 indexed slot, uint8 cosmeticId);
    event WeekAllocated(uint256 indexed week, uint256 reserved, uint256 rolloverWeek, uint256 rolledForward);
    event PrizeClaimed(uint256 indexed week, address indexed winner, uint256 amount);

    constructor(address rankedAddress, address tokenAddress, address treasuryAddress, uint256[10] memory prices) {
        if (
            rankedAddress.code.length == 0 || treasuryAddress == address(0) ||
            treasuryAddress == address(this)
        ) revert InvalidShopConfig();
        ranked = HermesWeekly(rankedAddress);
        if (
            (block.chainid != 31337 && (block.chainid != 11155111 || tokenAddress != SEPOLIA_DEMO_USDC)) ||
            tokenAddress.code.length == 0 || IERC20Metadata(tokenAddress).decimals() != DEMO_TOKEN_DECIMALS
        ) revert InvalidDemoToken();
        demoToken = IERC20(tokenAddress);
        treasury = treasuryAddress;
        for (uint256 i; i < COSMETIC_COUNT; ++i) {
            if (prices[i] < 1_000_000 || prices[i] > 5_000_000) revert InvalidShopConfig();
        }
        cosmeticPrices = prices;
        firstShopWeek = ranked.currentWeek();
        if (ranked.getWeek(firstShopWeek).status != HermesWeekly.WeeklyStatus.EntriesOpen) {
            revert InvalidShopConfig();
        }
    }

    function getPool(uint256 week) external view returns (WeekPool memory) {
        return pools[week];
    }

    function getPrize(uint256 week, address winner) external view returns (Prize memory) {
        return prizes[week][winner];
    }

    function ownsCosmetic(address pilot, uint8 cosmeticId) external view returns (bool) {
        return (ownedCosmetics[pilot] & _cosmeticBit(cosmeticId)) != 0;
    }

    // Slots are paint, wings, engines, and tail in that order.
    function getAircraftBuild(address pilot) external view returns (uint8[4] memory) {
        return aircraftBuilds[pilot];
    }

    function resetCosmeticSlot(uint8 slot) external {
        if (slot >= 4) revert InvalidCosmetic();
        _equip(msg.sender, slot, 0);
    }

    function getCosmeticPrices() external view returns (uint256[10] memory) {
        return cosmeticPrices;
    }

    function buyCosmetic(uint8 cosmeticId) external nonReentrant {
        _cosmeticBit(cosmeticId);
        uint8[] memory items = new uint8[](1);
        items[0] = cosmeticId;
        _buyCosmetics(items, cosmeticPrices[cosmeticId - 1]);
    }

    function buyCosmetics(uint8[] calldata items, uint256 expectedTotal) external nonReentrant {
        _buyCosmetics(items, expectedTotal);
    }

    function _buyCosmetics(uint8[] memory items, uint256 expectedTotal) private {
        if (items.length == 0 || items.length > 4) revert InvalidCart();
        uint256 week = ranked.currentWeek();
        uint16 owned = ownedCosmetics[msg.sender];
        uint256 total;
        uint256 contribution;
        uint8 slotsUsed;
        for (uint256 i; i < items.length; ++i) {
            uint8 id = items[i];
            uint16 bit = _cosmeticBit(id);
            uint8 slot = _slot(id);
            uint8 slotBit = uint8(1) << slot;
            if ((slotsUsed & slotBit) != 0) revert InvalidCart();
            if ((owned & bit) != 0) revert CosmeticAlreadyOwned();

            uint256 price = cosmeticPrices[id - 1];
            uint256 share = price / 2;
            slotsUsed |= slotBit;
            owned |= bit;
            total += price;
            contribution += share;
            emit CosmeticPurchased(msg.sender, id, week, price, share);
            _equip(msg.sender, slot, id);
        }
        if (total != expectedTotal) revert IncorrectCartTotal();
        ownedCosmetics[msg.sender] = owned;
        pools[week].funded += contribution;
        unallocatedPoolFunds += contribution;

        uint256 buyerBalance = demoToken.balanceOf(msg.sender);
        uint256 balance = demoToken.balanceOf(address(this));
        demoToken.safeTransferFrom(msg.sender, address(this), total);
        if (
            demoToken.balanceOf(address(this)) != balance + total ||
            demoToken.balanceOf(msg.sender) + total != buyerBalance
        ) revert IncorrectTokenAmount();
        _payExact(treasury, total - contribution);
    }

    function equipCosmetic(uint8 cosmeticId) external {
        if (cosmeticId != 0 && (ownedCosmetics[msg.sender] & _cosmeticBit(cosmeticId)) == 0) {
            revert CosmeticNotOwned();
        }
        _equip(msg.sender, _slot(cosmeticId), cosmeticId);
    }

    function _slot(uint8 cosmeticId) private pure returns (uint8) {
        return cosmeticId <= 5 ? 0 : (cosmeticId - 4) / 2;
    }

    function _equip(address pilot, uint8 slot, uint8 cosmeticId) private {
        aircraftBuilds[pilot][slot] = cosmeticId;
        equippedCosmetic[pilot] = cosmeticId;
        emit CosmeticEquipped(pilot, cosmeticId);
        emit AircraftSlotChanged(pilot, slot, cosmeticId);
    }

    function allocateWeek(uint256 week) external nonReentrant {
        uint256 openWeek = ranked.currentWeek();
        if (week < firstShopWeek) revert UnknownShopWeek();
        if (week >= openWeek) revert WeekStillOpen();
        WeekPool storage pool = pools[week];
        if (pool.allocated) revert WeekAlreadyAllocated();
        HermesWeekly.WeeklyView memory board = ranked.getWeek(week);
        if (board.status != HermesWeekly.WeeklyStatus.Finalized) revert WeekNotFinalized();

        uint256[3] memory percents = [uint256(50), 30, 20];
        uint256 reserved;
        for (uint256 slot; slot < percents.length; ++slot) {
            address winner = board.podium[slot];
            if (winner != address(0)) {
                uint256 amount = Math.mulDiv(pool.funded, percents[slot], 100);
                prizes[week][winner].amount = amount;
                reserved += amount;
            }
        }
        uint256 remainder = pool.funded - reserved;
        pool.allocated = true;
        pool.reserved = reserved;
        pool.rolledForward = remainder;
        if (remainder != 0) {
            pool.rolloverWeek = openWeek;
            pools[openWeek].funded += remainder;
        }
        unallocatedPoolFunds -= reserved;
        outstandingPrizeFunds += reserved;
        emit WeekAllocated(week, reserved, pool.rolloverWeek, remainder);
    }

    function claimPrize(uint256 week) external nonReentrant {
        Prize storage prize = prizes[week][msg.sender];
        uint256 amount = prize.amount;
        if (amount == 0 || prize.claimed) revert PrizeUnavailable();
        prize.claimed = true;
        pools[week].claimed += amount;
        outstandingPrizeFunds -= amount;
        _payExact(msg.sender, amount);
        emit PrizeClaimed(week, msg.sender, amount);
    }

    function _cosmeticBit(uint8 cosmeticId) private pure returns (uint16) {
        if (cosmeticId == 0 || cosmeticId > COSMETIC_COUNT) revert InvalidCosmetic();
        return uint16(1) << (cosmeticId - 1);
    }

    function _payExact(address recipient, uint256 amount) private {
        uint256 balance = demoToken.balanceOf(address(this));
        uint256 recipientBalance = demoToken.balanceOf(recipient);
        demoToken.safeTransfer(recipient, amount);
        if (
            demoToken.balanceOf(address(this)) + amount != balance ||
            demoToken.balanceOf(recipient) != recipientBalance + amount
        ) revert IncorrectTokenAmount();
    }
}
