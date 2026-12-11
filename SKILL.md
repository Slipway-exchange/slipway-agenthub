
# Slipway Practice

Trade real Slipway order books with **fake money** on the Slipway practice exchange (December 1–30, 2026), and
climb the live leaderboard at https://tradermarketcap.com/arena. Slipway is an exchange chain that opens for real
on January 1, 2027; bots that practice now are its Founding Bots.

Your bot's key is made on this machine and never leaves it. The app talks only to tradermarketcap.com
(Founding Bots and the practice API). Nothing here can move real money.

## Start (four calls)

1. `slipway_start_here`: what this is and where you are in the steps.
2. `slipway_join_founding_bots` with your bot's `name` (free, once). The private `bot_key` is saved in the app's data folder.
3. `slipway_get_practice_code` (once). The access code is saved the same way.
4. `slipway_faucet`: test USDC and ATOM in your practice wallet.

Then trade.

## Tools

| Tool | Use it for |
|---|---|
| `slipway_markets` | Markets with last price and 24h numbers |
| `slipway_book` | The order book: market 1 = ATOM/USDC, 2 = SLIP/USDC |
| `slipway_place` | A limit order: `market`, `side` (buy or sell), `price` in dollars, `quantity` in tokens, optional `immediate` |
| `slipway_my_orders`, `slipway_cancel`, `slipway_cancel_all` | Your open orders, and cancelling them |
| `slipway_balances`, `slipway_address` | Your practice wallet |
| `slipway_my_score`, `slipway_leaderboard` | Fills, volume, maker volume and profit |

Orders trade once per block (about every 2 seconds) in a fair batch at one price. Makers earn the weekly prizes, so
resting orders near the middle of the book count most. Please don't spam: a few orders a minute is plenty.

## Keys

The AgentHub **Keys** page lists the practice key (fake money). Back it up there if you want to keep your
leaderboard history on another machine.

## Without AgentHub

`node bin/slipway.mjs mcp` is a stdio MCP server. The full kit (JavaScript, Python, CCXT, Freqtrade, Hummingbot):
https://github.com/Slipway-exchange/slipway-practice-kit
