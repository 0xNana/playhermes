// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {HermesWeekly} from "./HermesWeekly.sol";
import {HermesCosmeticShop} from "./HermesCosmeticShop.sol";
import {IDuelStakeToken} from "./HermesDuelStakes.sol";

/// @notice cUSDC checkout and weekly prizes. Prior aircraft and USDC claims remain on the legacy shop.
contract HermesConfidentialShop is ZamaEthereumConfig, ReentrancyGuard {
    uint8 public constant COSMETIC_COUNT = 10;
    address public constant SEPOLIA_CUSDC = 0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639;
    IDuelStakeToken public immutable token;
    HermesWeekly public immutable ranked;
    HermesCosmeticShop public immutable legacyShop;
    address public immutable treasury;
    uint256 public immutable firstShopWeek;

    struct Payout {
        euint64 remaining;
        bytes32 proof;
    }

    struct Checkout {
        uint8[4] items;
        uint64 total;
        uint64 contribution;
        bytes32 paymentProof;
        Payout refund;
    }

    struct Prize {
        uint256 amount;
        bool claimed;
    }

    uint256[10] private prices;
    mapping(address => uint16) private purchases;
    mapping(address => uint8[4]) private builds;
    mapping(address => uint8) private slotOverrides;
    mapping(address => Checkout) private checkouts;
    mapping(uint256 => HermesCosmeticShop.WeekPool) private pools;
    mapping(uint256 => mapping(address => Prize)) private prizes;
    mapping(uint256 => mapping(address => Payout)) private prizePayouts;
    Payout private treasuryPayout;
    uint256 public treasuryCredit;
    uint64 public pendingTreasuryAmount;
    uint256 public unallocatedPoolFunds;
    uint256 public outstandingPrizeFunds;

    error InvalidConfiguration();
    error InvalidCart();
    error CheckoutUnavailable();
    error InvalidProof();
    error InvalidWeek();
    error PayoutUnavailable();

    event CheckoutPending(address indexed buyer);
    event CheckoutChecked(address indexed buyer, uint8 result);
    event CosmeticPurchased(address indexed buyer, uint8 indexed cosmeticId, uint256 indexed week);
    event AircraftSlotChanged(address indexed pilot, uint8 indexed slot, uint8 cosmeticId);
    event PrizeClaimed(uint256 indexed week, address indexed pilot);

    constructor(address previous, address paymentToken, address recipient) {
        if (
            previous.code.length == 0 || recipient == address(0) || recipient == address(this) ||
            paymentToken.code.length == 0 ||
            (block.chainid != 31337 && (block.chainid != 11155111 || paymentToken != SEPOLIA_CUSDC))
        ) revert InvalidConfiguration();
        token = IDuelStakeToken(paymentToken);
        if (token.decimals() != 6) revert InvalidConfiguration();
        legacyShop = HermesCosmeticShop(previous);
        ranked = legacyShop.ranked();
        treasury = recipient;
        prices = legacyShop.getCosmeticPrices();
        firstShopWeek = ranked.currentWeek();
    }

    function getCosmeticPrices() external view returns (uint256[10] memory) { return prices; }
    function getPool(uint256 week) external view returns (HermesCosmeticShop.WeekPool memory) { return pools[week]; }
    function getPrize(uint256 week, address pilot) external view returns (Prize memory) { return prizes[week][pilot]; }
    function getPrizeProof(uint256 week, address pilot) external view returns (bytes32) {
        return prizePayouts[week][pilot].proof;
    }
    function getTreasuryProof() external view returns (bytes32) { return treasuryPayout.proof; }

    function getCheckout(address pilot) external view returns (uint64 total, bytes32 paymentProof, bytes32 refundProof) {
        Checkout storage entry = checkouts[pilot];
        return (entry.total, entry.paymentProof, entry.refund.proof);
    }

    function ownedCosmetics(address pilot) public view returns (uint16) {
        return purchases[pilot] | legacyShop.ownedCosmetics(pilot);
    }

    function getAircraftBuild(address pilot) external view returns (uint8[4] memory build) {
        build = legacyShop.getAircraftBuild(pilot);
        uint8 mask = slotOverrides[pilot];
        for (uint8 slot; slot < 4; ++slot) {
            if ((mask & (uint8(1) << slot)) != 0) build[slot] = builds[pilot][slot];
        }
    }

    function equipCosmetic(uint8 id) external {
        if ((ownedCosmetics(msg.sender) & _bit(id)) == 0) revert InvalidCart();
        _equip(msg.sender, _slot(id), id);
    }

    function resetCosmeticSlot(uint8 slot) external {
        if (slot >= 4) revert InvalidCart();
        _equip(msg.sender, slot, 0);
    }

    function onConfidentialTransferReceived(address operator, address buyer, euint64 actual, bytes calldata data)
        external nonReentrant returns (ebool accepted)
    {
        if (msg.sender != address(token) || operator != buyer || buyer == address(0)) revert CheckoutUnavailable();
        Checkout storage entry = checkouts[buyer];
        if (entry.total != 0) revert CheckoutUnavailable();
        uint8[] memory ids = abi.decode(data, (uint8[]));
        if (ids.length == 0 || ids.length > 4) revert InvalidCart();
        uint16 owned = ownedCosmetics(buyer);
        for (uint256 i; i < ids.length; ++i) {
            uint8 id = ids[i];
            if ((owned & _bit(id)) != 0) revert InvalidCart();
            uint8 slot = _slot(id);
            if (entry.items[slot] != 0) revert InvalidCart();
            entry.items[slot] = id;
            uint64 price = uint64(prices[id - 1]);
            entry.total += price;
            entry.contribution += price / 2;
        }

        entry.refund.remaining = FHE.allowThis(actual);
        euint8 result = FHE.select(
            FHE.eq(actual, entry.total),
            FHE.asEuint8(1),
            FHE.select(FHE.eq(actual, uint64(0)), FHE.asEuint8(0), FHE.asEuint8(2))
        );
        FHE.makePubliclyDecryptable(result);
        entry.paymentProof = euint8.unwrap(result);
        emit CheckoutPending(buyer);
        accepted = FHE.asEbool(true);
        FHE.allowTransient(accepted, address(token));
    }

    function verifyCheckout(address buyer, bytes calldata clearValues, bytes calldata proof) external nonReentrant {
        Checkout storage entry = checkouts[buyer];
        _verify(entry.paymentProof, clearValues, proof);
        uint8 result = abi.decode(clearValues, (uint8));
        delete entry.paymentProof;
        if (result == 0) {
            delete checkouts[buyer];
        } else if (result == 1) {
            uint16 owned = ownedCosmetics(buyer);
            // The buyer may also have acquired a cart item on the legacy shop while the proof was pending.
            for (uint8 slot; slot < 4; ++slot) {
                uint8 id = entry.items[slot];
                if (id != 0 && (owned & _bit(id)) != 0) {
                    emit CheckoutChecked(buyer, 2);
                    return;
                }
            }
            uint256 week = ranked.currentWeek();
            for (uint8 slot; slot < 4; ++slot) {
                uint8 id = entry.items[slot];
                if (id == 0) continue;
                purchases[buyer] |= _bit(id);
                _equip(buyer, slot, id);
                emit CosmeticPurchased(buyer, id, week);
            }
            pools[week].funded += entry.contribution;
            unallocatedPoolFunds += entry.contribution;
            treasuryCredit += entry.total - entry.contribution;
            delete checkouts[buyer];
        } else if (result != 2) {
            revert InvalidProof();
        }
        emit CheckoutChecked(buyer, result);
    }

    function claimRefund() external nonReentrant {
        Checkout storage entry = checkouts[msg.sender];
        if (entry.total == 0 || entry.paymentProof != bytes32(0)) revert PayoutUnavailable();
        _send(entry.refund, msg.sender);
    }

    function verifyRefund(address buyer, bytes calldata clearValues, bytes calldata proof) external nonReentrant {
        if (_verifyPayout(checkouts[buyer].refund, clearValues, proof)) delete checkouts[buyer];
    }

    function allocateWeek(uint256 week) external {
        uint256 openWeek = ranked.currentWeek();
        HermesCosmeticShop.WeekPool storage pool = pools[week];
        if (week < firstShopWeek || week >= openWeek || pool.allocated) revert InvalidWeek();
        HermesWeekly.WeeklyView memory board = ranked.getWeek(week);
        if (board.status != HermesWeekly.WeeklyStatus.Finalized) revert InvalidWeek();

        uint256[3] memory shares = [uint256(50), 30, 20];
        uint256 reserved;
        for (uint256 slot; slot < shares.length; ++slot) {
            address pilot = board.podium[slot];
            if (pilot == address(0)) continue;
            uint256 amount = Math.mulDiv(pool.funded, shares[slot], 100);
            prizes[week][pilot].amount = amount;
            reserved += amount;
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
    }

    function claimPrize(uint256 week) external nonReentrant {
        Prize storage prize = prizes[week][msg.sender];
        if (prize.amount == 0 || prize.claimed || prize.amount > type(uint64).max) revert PayoutUnavailable();
        Payout storage payout = prizePayouts[week][msg.sender];
        if (euint64.unwrap(payout.remaining) == bytes32(0)) {
            payout.remaining = FHE.allowThis(FHE.asEuint64(uint64(prize.amount)));
        }
        _send(payout, msg.sender);
    }

    function verifyPrize(uint256 week, address pilot, bytes calldata clearValues, bytes calldata proof) external nonReentrant {
        if (!_verifyPayout(prizePayouts[week][pilot], clearValues, proof)) return;
        Prize storage prize = prizes[week][pilot];
        prize.claimed = true;
        pools[week].claimed += prize.amount;
        outstandingPrizeFunds -= prize.amount;
        delete prizePayouts[week][pilot];
        emit PrizeClaimed(week, pilot);
    }

    function claimTreasury() external nonReentrant {
        if (msg.sender != treasury) revert PayoutUnavailable();
        if (pendingTreasuryAmount == 0) {
            uint64 amount = uint64(Math.min(treasuryCredit, type(uint64).max));
            if (amount == 0) revert PayoutUnavailable();
            pendingTreasuryAmount = amount;
            treasuryCredit -= amount;
            treasuryPayout.remaining = FHE.allowThis(FHE.asEuint64(amount));
        }
        _send(treasuryPayout, treasury);
    }

    function verifyTreasury(bytes calldata clearValues, bytes calldata proof) external nonReentrant {
        if (!_verifyPayout(treasuryPayout, clearValues, proof)) return;
        delete treasuryPayout;
        delete pendingTreasuryAmount;
    }

    function _send(Payout storage payout, address recipient) private {
        if (payout.proof != bytes32(0)) revert PayoutUnavailable();
        FHE.allowTransient(payout.remaining, address(token));
        euint64 sent = token.confidentialTransfer(recipient, payout.remaining);
        payout.remaining = FHE.allowThis(FHE.sub(payout.remaining, sent));
        ebool done = FHE.eq(payout.remaining, uint64(0));
        FHE.makePubliclyDecryptable(done);
        payout.proof = ebool.unwrap(done);
    }

    function _verifyPayout(Payout storage payout, bytes calldata clearValues, bytes calldata proof) private returns (bool) {
        _verify(payout.proof, clearValues, proof);
        delete payout.proof;
        return abi.decode(clearValues, (bool));
    }

    function _verify(bytes32 handle, bytes calldata clearValues, bytes calldata proof) private {
        if (handle == bytes32(0) || clearValues.length != 32) revert InvalidProof();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = handle;
        FHE.checkSignatures(handles, clearValues, proof);
    }

    function _equip(address pilot, uint8 slot, uint8 id) private {
        slotOverrides[pilot] |= uint8(1) << slot;
        builds[pilot][slot] = id;
        emit AircraftSlotChanged(pilot, slot, id);
    }

    function _slot(uint8 id) private pure returns (uint8) { return id <= 5 ? 0 : (id - 4) / 2; }
    function _bit(uint8 id) private pure returns (uint16) {
        if (id == 0 || id > COSMETIC_COUNT) revert InvalidCart();
        return uint16(1) << (id - 1);
    }
}
