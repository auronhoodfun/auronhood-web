/* ============================================================
   Auron — wallet / auth config (publishable client IDs only).
   App Secret must NEVER be placed here — server-side only.
   ============================================================ */
window.AURON_WALLET_CFG = {
  walletConnectProjectId: 'c4c977e3ae4f8e382e88b70cde106c7d',
  privyAppId: 'cmqz1spr7006d0cl4ivkr41f2',
  // From Privy Dashboard → Settings → Clients (starts with "client-...")
  privyClientId: 'client-WY6aVUq9ETK8x3EwBrp1Ftovk4EWQJEN2ExKutP6bdksg',
  // Official Auron wallets. Only these get the green verified check + Diamond.
  officialWallets: [
    '0x6357E5107DE97e675Ed8Fa273C1f644cCdE38484',
    '0xd173501b12795C5bE854d3EEEDe0BD40A3C0Cf1a',
    '0x9f19C163B22721d802D5a919cfb1589B822bECd9'
  ],
  // Robinhood Chain mainnet.
  chain: {
    id: 4663,
    hex: '0x1237',
    name: 'Robinhood Chain',
    rpcUrl: 'https://rpc.mainnet.chain.robinhood.com',
    explorer: 'https://robinhoodchain.blockscout.com'
  },
  // On-chain holdings (Token API + NFT API) are powered by Alchemy.
  // The API key is kept SERVER-SIDE only (.env.local -> ALCHEMY_KEY) and
  // proxied via /api/alchemy — it is NEVER shipped to the browser.
  // To switch network, set ALCHEMY_NETWORK in .env.local (robinhood | robinhoodTestnet).
};
