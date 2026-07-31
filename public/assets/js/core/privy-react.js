/* ============================================================
   Auron - Official Privy login (React via CDN, no build step)
   Single source of truth for connect. Bridges auth state into:
     - wallet.js UI            (window.__auronOnPrivyAuth / __auronOnPrivyLogout)
     - the viem swap engine    (window.AuronWeb3.setProvider)
   ============================================================ */
import React, { useEffect } from "react"
import { createRoot } from "react-dom/client"
import { PrivyProvider, usePrivy, useWallets } from "@privy-io/react-auth"
import { defineChain } from "/assets/js/vendor/viem-2.js?v=2260716"

const CFG = window.AURON_WALLET_CFG || {}
const CHAIN_ID = (CFG.chain && CFG.chain.id) || 4663
const auronChain = defineChain({
	id: CHAIN_ID,
	name: (CFG.chain && CFG.chain.name) || "Robinhood Chain",
	nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
	rpcUrls: { default: { http: [((CFG.chain && CFG.chain.rpcUrl) || "https://rpc.mainnet.chain.robinhood.com")] } },
	blockExplorers: CFG.chain && CFG.chain.explorer
		? { default: { name: "Explorer", url: CFG.chain.explorer } }
		: undefined,
})

function Bridge() {
	const { ready, authenticated, user, login, logout } = usePrivy()
	const { wallets } = useWallets()

	useEffect(() => {
		window.AuronPrivy = window.AuronPrivy || {}
		window.AuronPrivy.ready = ready
		window.AuronPrivy.login = async () => {
			try {
				const provider = window.ethereum
				if (provider && provider.request) {
					try {
						await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: `0x${CHAIN_ID.toString(16)}` }] })
					} catch (error) {
						if (error && (error.code === 4902 || error.code === -32603)) {
							await provider.request({ method: "wallet_addEthereumChain", params: [{
								chainId: `0x${CHAIN_ID.toString(16)}`,
								chainName: auronChain.name,
								nativeCurrency: auronChain.nativeCurrency,
								rpcUrls: auronChain.rpcUrls.default.http,
							}] })
							await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: `0x${CHAIN_ID.toString(16)}` }] })
						} else {
							throw error
						}
					}
				}
				login()
			} catch (e) {
				console.error("[Auron Privy] login error", e)
				window.alert(`Could not switch to ${auronChain.name}: ${e && e.message ? e.message : e}`)
			}
		}
		window.AuronPrivy.logout = () => {
			try { logout() } catch (e) { console.error("[Auron Privy] logout error", e) }
		}
	}, [ready, login, logout])

	useEffect(() => {
		if (!ready) return
		if (authenticated && user) {
			const addr =
				(user.wallet && user.wallet.address) ||
				(wallets && wallets[0] && wallets[0].address) ||
				""
			const email =
				(user.email && user.email.address) ||
				(user.google && user.google.email) ||
				""
			const label = user.google
				? "Privy \u00b7 Google"
				: user.email
					? "Privy \u00b7 Email"
					: "Privy"
			if (typeof window.__auronOnPrivyAuth === "function") {
				window.__auronOnPrivyAuth(addr, label, email)
			}
			// Bridge the connected wallet's EIP-1193 provider into the swap engine
			;(async () => {
				try {
					const w = wallets && wallets[0]
					if (w && w.getEthereumProvider) {
						try { if (w.switchChain) await w.switchChain(CHAIN_ID) } catch (e) {}
						const prov = await w.getEthereumProvider()
						window.__auronEthProvider = prov
						if (window.AuronWeb3 && window.AuronWeb3.setProvider) {
							try { await window.AuronWeb3.setProvider(prov, addr) }
							catch (e) { console.error("[Auron Privy] setProvider", e) }
						}
					}
				} catch (e) { console.error("[Auron Privy] provider bridge", e) }
			})()
		} else if (typeof window.__auronOnPrivyLogout === "function") {
			window.__auronOnPrivyLogout()
		}
	}, [ready, authenticated, user, wallets])

	return null
}

function App() {
	if (!CFG.privyAppId) {
		console.error("[Auron Privy] Missing privyAppId in wallet-config.js")
		return null
	}
	return React.createElement(
		PrivyProvider,
		{
			appId: CFG.privyAppId,
			clientId: CFG.privyClientId,
			config: {
				loginMethods: ["wallet", "google", "email"],
				appearance: { theme: "dark", accentColor: "#CCFF00" },
				embeddedWallets: { createOnLogin: "users-without-wallets" },
				defaultChain: auronChain,
				supportedChains: [auronChain],
			},
		},
		React.createElement(Bridge, null),
	)
}

const mount = document.createElement("div")
mount.id = "auron-privy-root"
document.body.appendChild(mount)
createRoot(mount).render(React.createElement(App, null))

window.AuronPrivy = window.AuronPrivy || {}
if (!window.AuronPrivy.login) {
	window.AuronPrivy.login = function () { console.warn("[Auron Privy] still loading...") }
}
