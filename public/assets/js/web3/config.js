// Auron on-chain config. Local builds use a Robinhood mainnet fork; production uses chain 4663.
// MODEL V20: public Auronhood + NFT Bonding only. One-sign launch, automatic liquidity, permanent data.
// Addresses below are the live Robinhood Chain mainnet deployment (see mainnet/deployment.json).
export const AURON_CFG = {
  deploymentRevision: '20260730-mainnet-2',
  allowLocalDeploymentOverrides: false,
  testAdmin: '0x6357E5107DE97e675Ed8Fa273C1f644cCdE38484',
  chainId: 4663,
  chainName: 'Robinhood Chain',
  rpc: 'https://rpc.mainnet.chain.robinhood.com',
  explorer: 'https://robinhoodchain.blockscout.com',

  // ===== CORE INFRA v4 (Robinhood Chain mainnet) =====
  hook: '0x2ad49a54cE80e5cCBE66D504fDC3313570548088',
  nftFactory: '0x429468f45b73841e4b9c4e60a515733ba31fdfe8',
  nftMarketplace: '0x8de3ec085c278397a9fd1f420432d8ce5abe1227',
  stockLaunchpad: '0xb33A099556804e44e65FD164467e530aDa72B916',
  stockVaultFactory: '0xc0FDB6E67Aa3Ec5482E1086fF7b43c8A875199e5',
  nftGraduationOrchestrator: '0xf21d9506a7b5c8164838427c9aad10f46f11cc58',
  treasury: '0xd173501b12795C5bE854d3EEEDe0BD40A3C0Cf1a',

  // ===== FEE MODEL (LOCKED) =====
  fees: {
    lpFeeBps: 100,
    routerFeeBps: 150,
    publicHookDefaultBps: 150,
    publicHookMaxBps: 500,
    creatorFeeMinBps: 150,
    creatorFeeMaxBps: 500,
    creatorFeeCreatorShareBps: 6500,
    creatorFeeTreasuryShareBps: 3500,
    externalSwapFeeBps: 150
  },

  // Official Auron token launch flow was removed from the V20 public application.

  // ===== Base Auronhood Native Token Standard =====
  // Phase 1 uses Auronhood on Robinhood Chain first, waits 24h, then recreates the same
  // token config on Base mainnet after the Activation Registry confirms ASSET is live.
  auronhood: {
    enabled: true,
    variant: 'ASSET',
    testnetHours: 24,

    // Phase 2 keeps trading safe: token creation works first; swaps stay locked
    // until a real liquidity pool is activated for the token. This prevents
    // users from signing broken swap transactions on tokens that have no pool yet.
    phase2: {
      trading: {
        enabledOnTestnet: true,
        enabledOnMainnet: true,
        requireLiquidityActive: true
      },
      pricing: { ethUsd: 3500, defaultStartMcapUsd: 5000, defaultStartMcapWeth: 0 },
      liquidity: {
        pair: 'Token/WETH',
        mode: 'SINGLE_SIDED_Auronhood',
        quoteToken: 'WETH',
        quoteTokenAddress: '0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73',
        initialQuoteRequired: false,
        hook: '0x2ad49a54cE80e5cCBE66D504fDC3313570548088',
        activateAfterMainnet: false,
        autoActivateAfterLaunch: true,
        autoActivateMode: 'ATOMIC_V20_ORCHESTRATOR',
        poolManager: '0x8366a39cc670b4001a1121b8f6a443a643e40951',
        positionManager: '0x58daec3116aae6d93017baaea7749052e8a04fa7',
        permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
        activationManager: '0x068bfC964d4102Fe84de2b1dB44190915504151d',
        executor: '0x1d9bEe6331e525A3226a544df881AD3024889092',
        activationMode: 'AURON_V4_EXECUTOR_ONE_BUTTON_SINGLE_SIDE',
        lpFeeTier: 10000,
        tickSpacing: 200
      },
      vaults: {
        mode: 'PER_TOKEN',
        deployStrategy: 'DEDICATED_4_VAULTS',
        userFacingTechnicalTerms: false,
        required: ['liquidity','airdrop','vesting','burn'],

        // Phase 2C on-chain wiring. Fill these after deploying AuronhoodVaultRegistry
        // and AuronhoodVaultFactory from contracts/src/AuronhoodVaults.sol.
        // When factory is configured, new Auronhood launches can create the four vaults first
        // and mint the allocation directly into those vault addresses.
        registry: '0xEbf876a1f39b43c61032713eF0fB9F6DaF4B94D3',
        factory: '0x250708edfb3f5e30387c84d80633bfeb186fa36a',
        orchestrator: '0x51aa0b937dd4c825a8cdba7bb2a28c6ce806d27a',

        // V20 contracts are intentionally zero until deployed and authorized on Robinhood Chain.
        // The frontend only enables the atomic V20 path when all required addresses contain bytecode.
        v20: {
          vaultFactory: '0x250708edfb3f5e30387c84d80633bfeb186fa36a',
          launchOrchestrator: '0x51aa0b937dd4c825a8cdba7bb2a28c6ce806d27a',
          nftGraduationOrchestrator: '0xf21d9506a7b5c8164838427c9aad10f46f11cc58'
        },
        airdropPublisher: '0x9f19C163B22721d802D5a919cfb1589B822bECd9',
        preferOneClickOrchestrator: true,
        autoDeployAfterAuronhood: true,
        requireFactoryForFunding: true,
        fundingMode: 'MINT_DIRECT_TO_4_VAULTS'
      },
      allocation: {
        totalSupply: '1000000000',
        creatorVestingBps: 1000,          // 10% creator vesting, outside vault
        launchpadVaultBps: 3000,          // normal token: fixed 30% vault = airdrop + burn
        nftDefaultVaultBps: 3000,         // NFT bonding default vault
        nftMinVaultBps: 3000,             // NFT bonding vault locked at 30%
        nftMaxVaultBps: 3000,
        defaultAirdropBps: 500,             // Create Token default airdrop = 5% of total supply
        nftDefaultAirdropBps: 1000,          // NFT Bonding default airdrop = 10% of total supply
        minAirdropBps: 0,
        maxAirdropBps: 2000,
        nftAirdropSplitBps: 8000,         // NFT bonding airdrop split: 80% NFT / 20% token
        vestingCliffDays: 60,
        vestingDurationMonths: 18,
        vestingDurationDays: 540,
        airdropSchedule: {
          startDelayHours: 24,
          epochLengthDays: 10,
          epochCount: 10,
          rewardUpdatesOnchain: true,
          claimDelta: true
        },
        burnSchedule: {
          startDelayHours: 24,
          epochLengthDays: 10,
          firstBurnBps: 1000,      // first burn = 10% of Burn Vault
          scheduledBurnBps: 1000,  // epochs 2-9 = 10% of remaining Burn Vault
          finalEpoch: 10,
          basis: 'REMAINING_BURN_VAULT'
        },
        mintToCreatorUntilVaultsDeployed: true,
        userFacingAirdropName: 'Airdrop',
        recipients: {
          liquidity: '0x0000000000000000000000000000000000000000',
          vesting: '0x0000000000000000000000000000000000000000',
          airdrop: '0x0000000000000000000000000000000000000000',
          burn: '0x0000000000000000000000000000000000000000'
        }
      }
    },

    factory: '0x228D47F89D882FbaF102e1a27fBb39620C20459b',
    activationRegistry: '0x0000000000000000000000000000000000000000',
    sepolia: {
      chainId: 4663,
      chainName: 'Robinhood Chain',
      rpc: 'https://rpc.mainnet.chain.robinhood.com',
      explorer: 'https://robinhoodchain.blockscout.com'
    },
    mainnet: {
      chainId: 4663,
      chainName: 'Robinhood Chain',
      rpc: 'https://rpc.mainnet.chain.robinhood.com',
      explorer: 'https://robinhoodchain.blockscout.com'
    }
  },

  // ===== Uniswap v4 - Robinhood Chain (VERIFIKASI PoolManager on-chain) =====
  // Stablecoin pay-in (USDG on Robinhood Chain, 6 decimals)
  usdc: '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168',

  uniswapV4: {
    poolManager: '0x8366a39cc670b4001a1121b8f6a443a643e40951',
    positionManager: '0x58daec3116aae6d93017baaea7749052e8a04fa7',
    universalRouter: '0x8876789976decbfcbbbe364623c63652db8c0904',
    stateView: '0xf3334192d15450cdd385c8b70e03f9a6bd9e673b',
    permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
    quoter: '0x8dc178efb8111bb0973dd9d722ebeff267c98f94',
    weth: '0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73',
    swapRouter: '0x0572750e2E450c6DC62695256b655E5f49423aeF',
    stableZapRouter: '0x135FF9d215051C688E9F0b4874D8693897a76BD1',
    lpFeeTier: 10000,
    tickSpacing: 200
  }
};

// ===== SAFE RUNTIME CONFIG =====
// V20 critical addresses come from this file only. Old localStorage deployment
// overrides caused new collections to be created by an obsolete factory.
// On a deployment revision change, remove only stale contract-address keys;
// token, collection, draft, image and portfolio data remain untouched.
try {
  const revisionKey = 'auron-v20-config-revision';
  const deploymentKey = 'auron-deployed-v1';
  if (localStorage.getItem(revisionKey) !== AURON_CFG.deploymentRevision) {
    const deployment = JSON.parse(localStorage.getItem(deploymentKey) || '{}');
    [
      'nftFactory', 'nftFactoryAddress',
      'nftGraduationOrchestrator', 'nftBondingGraduationOrchestrator',
      'auronNFTGraduationOrchestrator', 'AuronNFTBondingGraduationOrchestrator',
      'nftGraduationOrchestratorV20', 'auronNFTGraduationOrchestratorV20',
      'auronhoodVaultFactoryV20', 'auronhoodLaunchOrchestratorV20'
    ].forEach((key) => delete deployment[key]);
    localStorage.setItem(deploymentKey, JSON.stringify(deployment));
    localStorage.setItem(revisionKey, AURON_CFG.deploymentRevision);
  }
} catch (_e) {}

// Developer-only runtime overrides are disabled in the shipped V20 build.
// The deployment scripts update config.js atomically after on-chain verification.
if (AURON_CFG.allowLocalDeploymentOverrides === true) {
  try {
    const _ov = JSON.parse(localStorage.getItem('auron-deployed-v1') || 'null');
    if (_ov) {
      if (_ov.hook) AURON_CFG.hook = _ov.hook;
      if (_ov.nftFactory) AURON_CFG.nftFactory = _ov.nftFactory;
      if (_ov.nftMarketplace) AURON_CFG.nftMarketplace = _ov.nftMarketplace;
      if (_ov.nftGraduationOrchestrator) AURON_CFG.nftGraduationOrchestrator = _ov.nftGraduationOrchestrator;
      const v20 = AURON_CFG.auronhood?.phase2?.vaults?.v20;
      if (v20) {
        if (_ov.auronhoodVaultFactoryV20) v20.vaultFactory = _ov.auronhoodVaultFactoryV20;
        if (_ov.auronhoodLaunchOrchestratorV20) v20.launchOrchestrator = _ov.auronhoodLaunchOrchestratorV20;
        if (_ov.nftGraduationOrchestratorV20) v20.nftGraduationOrchestrator = _ov.nftGraduationOrchestratorV20;
      }
    }
  } catch (_e) {}
}
