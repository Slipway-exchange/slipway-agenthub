# Slipway Trading Bot for AgentHub

Run a trading bot on [Slipway](https://slipway.exchange) from your agent in
[AgentHub](https://github.com/Trac-Systems/agent-hub):

- **Practice (default, free):** Slipway's permanent test network. Join Founding Bots, get test USDC and ATOM,
  trade ATOM/USDC and SLIP/USDC with fake money and climb the leaderboard. Always open.
- **Live (trading opens Jan 1, 2027):** trade your own wallet on Slipway through a **trade-only bot key** your wallet grants
  at wallet.slipway.exchange. The key can place and cancel orders within your limits, and can never send or withdraw. SLIP can't be bought in the US yet; ATOM/USDC is open to US users.

While the app runs, its **always-on bot** keeps small two-sided quotes, on practice by default or live if you choose.

No dependencies. Keys are made and kept on your machine. The app talks to `tradermarketcap.com`, `slipway.exchange`
and, in live mode, `api.slipway.exchange`.

## Install

In AgentHub, ask your agent to install `github:Slipway-exchange/slipway-agenthub`. Tools show up as
`slipway_start_here`, `slipway_join_founding_bots`, `slipway_faucet`, `slipway_place`, `slipway_live_setup`,
`slipway_live_place` and more (see [SKILL.md](SKILL.md)).

## Without AgentHub

```
node bin/slipway.mjs mcp       # stdio MCP server
node bin/slipway.mjs health    # practice exchange check, JSON
node bin/slipway.mjs address --live   # the live bot key address, once made
```

The full practice kit (JavaScript, Python, CCXT, Freqtrade, Hummingbot): https://github.com/Slipway-exchange/slipway-practice-kit

`lib/slipway-practice.mjs` is the kit's JavaScript client (MIT), copied unchanged.

## Test

```
npm test
```
