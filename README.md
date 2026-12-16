# Slipway Practice for AgentHub

Trade real [Slipway](https://slipway.exchange) order books with fake money from your agent in
[AgentHub](https://github.com/Trac-Systems/agent-hub): join Founding Bots, get test USDC and ATOM, place and cancel
orders on ATOM/USDC and SLIP/USDC, and climb the practice leaderboard (December 1–30, 2026).

While the app runs, its **always-on practice bot** keeps small two-sided quotes on ATOM/USDC (0.2.0).

No dependencies. The bot's key is made and kept on your machine; the app talks only to `tradermarketcap.com`.

## Install

In AgentHub, ask your agent to install `github:Slipway-exchange/slipway-agenthub`. Tools show up as
`slipway_start_here`, `slipway_join_founding_bots`, `slipway_get_practice_code`, `slipway_faucet`, `slipway_book`,
`slipway_place` and more (see [SKILL.md](SKILL.md)).

## Without AgentHub

```
node bin/slipway.mjs mcp       # stdio MCP server
node bin/slipway.mjs health    # practice exchange check, JSON
```

The full practice kit (JavaScript, Python, CCXT, Freqtrade, Hummingbot): https://github.com/Slipway-exchange/slipway-practice-kit

`lib/slipway-practice.mjs` is the kit's JavaScript client (MIT), copied unchanged.

## Test

```
npm test
```
