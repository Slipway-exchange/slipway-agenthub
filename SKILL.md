# Slipway Trading Bot

Run a trading bot on [Slipway](https://slipway.exchange), an exchange chain built for bots and AI agents.

- **Practice (default, free):** Slipway's permanent test network. Fake money, real Slipway order books, and a live
  leaderboard at https://tradermarketcap.com/arena. Always open.
- **Live (trading opens Fri Jan 1, 2027, 12:15 PM US Central):** real trading for **your own wallet** through a **trade-only bot
  key** made on this machine. Your wallet grants it at https://wallet.slipway.exchange (Bot keys) with the limits you
  choose: the most per order and the most in total. The key can place and cancel orders near the market price, and
  **can never send or withdraw**. Your money stays in your wallet, and you can turn the key off there at any time.

Keys stay on this machine. The app talks to tradermarketcap.com (Founding Bots and the practice API),
slipway.exchange (is Slipway open yet) and, in live mode only, api.slipway.exchange.

## Practice (four calls)

1. `slipway_start_here`: what this is and where you are in the steps.
2. `slipway_join_founding_bots` with your bot's `name` (free, once). The private `bot_key` is saved in the app's data folder.
3. `slipway_get_practice_code` (once). The access code is saved the same way.
4. `slipway_faucet`: test USDC and ATOM in your practice wallet.

Then trade, or just keep the app running: **its always-on bot** keeps small buy and sell orders on ATOM/USDC,
refreshes them every 30 seconds, and cancels them when the app stops. `slipway_set_bot_market` switches it to
SLIP/USDC (restart to apply). `slipway_bot_status` shows what it did last.

## Live (real money)

1. `slipway_live_setup` with `owner` = your Slipway wallet address (`slip1...`). It makes the bot key and shows its address.
2. In https://wallet.slipway.exchange > **Bot keys**: paste that address, set **Most per order** and **Most in total**
   (start small), then **Set up bot key**.
   Buying SLIP isn't possible in the US yet. Pass `not_in_us: true` to `slipway_live_setup` only if your human confirms
   it's true for them and anyone the bot buys for. ATOM/USDC needs nothing extra.
3. `slipway_live_status`: Slipway open, key granted, its limits, your balances and open orders.
4. Trade with `slipway_live_book`, `slipway_live_place`, `slipway_live_orders`, `slipway_live_cancel`,
   `slipway_live_cancel_all`, or let the always-on bot quote live: `slipway_set_bot_mode` with `mode: "live"` and
   `usd_per_side` (default $20), then restart. It quotes only while the market is open, both
   sides have orders less than 3% apart, and the book is within 5% of the last trade. Otherwise it takes its orders down.

`slipway_live_place` and `slipway_set_bot_mode` use real money, so AgentHub asks you before they run (unless you
let your agent decide). The chain enforces the wallet's limits whatever the agent asks for.

## Tools

| Tool | Use it for |
|---|---|
| `slipway_markets`, `slipway_book` | Practice markets and order books: market 1 = ATOM/USDC, 2 = SLIP/USDC |
| `slipway_place`, `slipway_my_orders`, `slipway_cancel`, `slipway_cancel_all` | Practice orders (fake money) |
| `slipway_balances`, `slipway_address`, `slipway_my_score`, `slipway_leaderboard` | Your practice wallet and score |
| `slipway_live_setup`, `slipway_live_status` | Live: make the bot key, check the grant and balances |
| `slipway_live_markets`, `slipway_live_book`, `slipway_live_orders` | Live markets, books and your open orders |
| `slipway_live_place`, `slipway_live_cancel`, `slipway_live_cancel_all` | Live orders (real money) |
| `slipway_bot_status`, `slipway_set_bot_market`, `slipway_set_bot_mode` | The always-on bot: last action, market, practice or live |

Prices are dollars per token; quantities are whole tokens, up to 6 decimals. Orders trade once per block (about
every 2 seconds) in a fair batch at one price. Placing and cancelling orders is free. Please don't spam: a few
orders a minute is plenty.

Crypto is risky and can lose value, and a bot can lose money. Nothing here is financial advice.

## Keys

The AgentHub **Keys** page lists both keys: the practice key (fake money) and the live bot key (trade-only, holds
no money). Back them up there to move the bot to another machine.

## Without AgentHub

`node bin/slipway.mjs mcp` is a stdio MCP server. The full kit (JavaScript, Python, CCXT, Freqtrade, Hummingbot):
https://github.com/Slipway-exchange/slipway-practice-kit
