// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {
    AuronhoodLiquidityVaultV20,
    AuronhoodAirdropVaultV20,
    AuronhoodBurnVaultV20,
    AuronhoodVestingVaultV20
} from "./AuronhoodV20.sol";

/// @notice Deploys the same four V20 vault implementations for Fair Stock coins.
/// Funding remains atomic in AuronStockLaunchpad; this contract never holds supply.
contract AuronStockVaultFactory {
    uint32 public constant EPOCH_LENGTH = 10 days;
    uint16 public constant AIRDROP_EPOCH_COUNT = 10;
    uint64 public constant VESTING_CLIFF = 60 days;
    uint64 public constant VESTING_DURATION = 540 days;
    uint256 public constant VESTING_SUPPLY = 100_000_000e18;

    address public immutable airdropPublisher;
    mapping(address => bool) public created;

    event StockVaultSetCreated(
        address indexed token,
        address indexed creator,
        address liquidityVault,
        address airdropVault,
        address vestingVault,
        address burnVault
    );

    constructor(address airdropPublisher_) {
        require(airdropPublisher_ != address(0), "ZERO_PUBLISHER");
        airdropPublisher = airdropPublisher_;
    }

    function createVaults(address token, address creator, address liquidityManager)
        external
        returns (address liquidityVault, address airdropVault, address vestingVault, address burnVault)
    {
        require(token != address(0) && creator != address(0) && liquidityManager != address(0), "ZERO_ADDR");
        require(!created[token], "ALREADY_CREATED");
        created[token] = true;
        uint64 launchTime = uint64(block.timestamp);

        liquidityVault = address(new AuronhoodLiquidityVaultV20(token, liquidityManager));
        airdropVault = address(new AuronhoodAirdropVaultV20(
            token, airdropPublisher, launchTime + 24 hours, EPOCH_LENGTH, AIRDROP_EPOCH_COUNT
        ));
        vestingVault = address(new AuronhoodVestingVaultV20(
            token, creator, launchTime, VESTING_CLIFF, VESTING_DURATION, VESTING_SUPPLY
        ));
        burnVault = address(new AuronhoodBurnVaultV20(token, launchTime, EPOCH_LENGTH, 1_000, 1_000));

        emit StockVaultSetCreated(token, creator, liquidityVault, airdropVault, vestingVault, burnVault);
    }
}
