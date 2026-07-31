# Auronhood

Token & NFT launchpad + DEX built for **Robinhood Chain** (chainId 4663).

🌐 Live: **[auron.lol](https://auron.lol)** · App: **[app.auron.lol](https://app.auron.lol)**

## Features
- **Create Token** — fair, on-chain token launches (Uniswap V4, single-sided liquidity)
- **Fair Stocks** — launch tokens paired with tokenized Robinhood Stock Tokens (GME, AAPL, TSLA, …)
- **NFT Launchpad** — bonding-curve NFT collections that graduate into live tokens
- **DEX** — buy/sell with ETH, non-custodial, wallet login via Privy

## Repository layout
| Path | What |
|------|------|
| `public/` | Frontend (HTML/CSS/JS) — the web app served at app.auron.lol |
| `contracts/src/` | Smart contracts (Solidity), verified on [Robinhood Chain Blockscout](https://robinhoodchain.blockscout.com) |

> Backend services, deployment tooling, and environment configuration are intentionally not part of this public repository.

## Smart contracts
Core contracts (verified on-chain):
- `AuronhoodLaunchOrchestratorV20` / `AuronhoodFactoryV20` — token launches
- `AuronhoodV4LiquidityExecutor` — Uniswap V4 single-sided liquidity
- `AuronhoodCreatorFeeHook` — creator fee split
- `AuronStockLaunchpad` / `AuronStockVaultFactory` — stock-paired launches
- `AuronNFTFactory` / `AuronNFTBondingGraduationOrchestrator` — NFT launchpad
- `AuronV4SwapRouter` — swaps

## License
MIT — see [LICENSE](LICENSE).
