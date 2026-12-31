#!/usr/bin/env node
// Slipway Trading Bot for AgentHub. No dependencies.
//   Practice mode (default): Slipway's free test network, fake money, real order books.
//   Live mode (Slipway mainnet, trading from Jan 1, 2027): a trade-only bot key made on this machine. Your wallet
//   grants it at wallet.slipway.exchange (Bot keys): it can place and cancel orders within the limits you set,
//   never send or withdraw. Your money stays in your own wallet.
//   slipway.mjs mcp       stdio MCP server: tools to join Founding Bots, get a practice code, make a key,
//                         get test money, read the books and place or cancel orders (fake money)
//   slipway.mjs start     foreground: the always-on practice bot (small two-sided quotes every 30 seconds, fake
//                         money); until the bot has an access code it checks the practice exchange every minute
//   slipway.mjs stop | status | health | version | address
// Options: --data <folder> (default ~/.slipway-trading-bot). The bot's key, Founding Bot key and access code
// live in that folder and never leave this machine except as the access code sent to the practice API.
// The app talks to tradermarketcap.com (Founding Bots, the practice API at /practice), slipway.exchange
// (deposit-info.json: is Slipway open, and its API address) and api.slipway.exchange (live mode only).
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { SlipwayBot, PRACTICE_API, newKey, addressOf, loadKey, runPracticeBot, depositInfo } from '../lib/slipway-practice.mjs';
import { liveHold } from '../lib/live-hold.mjs';

const VERSION = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8')).version;
const TMC = 'https://tradermarketcap.com';
const UA = `slipway-agenthub/${VERSION} (+https://github.com/Slipway-exchange/slipway-agenthub)`;
const args = process.argv.slice(2), cmd = args[0] || 'help';
const opt = name => { const i = args.indexOf('--' + name); return i > 0 ? args[i + 1] : undefined; };
const DATA = opt('data') || join(homedir(), '.slipway-trading-bot');
const PID = join(DATA, 'slipway.pid'), STATUS = join(DATA, 'status.json');
const KEY = join(DATA, 'bot-key.json'), BOT = join(DATA, 'founding-bot.json'), CODE = join(DATA, 'access-code.json');
const SETTINGS = join(DATA, 'settings.json'), LIVE_KEY = join(DATA, 'live-key.json'), LIVE = join(DATA, 'live.json');
// Live mode only ever talks to this address, whatever deposit-info.json says.
const LIVE_API = 'https://api.slipway.exchange';
const settings = () => readJSON(SETTINGS);
const saveSettings = o => { mkdirSync(DATA, { recursive: true }); writeFileSync(SETTINGS, JSON.stringify({ ...settings(), ...o }) + '\n'); };
// The always-on bot's market: 1 = ATOM/USDC by default (the faucet gives ATOM and USDC, so it can quote both sides).
const botMarket = () => market(settings().market ?? 1);
const out = o => process.stdout.write(JSON.stringify(o) + '\n');
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const readJSON = (f, d = {}) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } };
const readPid = () => { try { return +readFileSync(PID, 'utf8'); } catch { return 0; } };
const saveSecret = (f, o) => { mkdirSync(DATA, { recursive: true }); writeFileSync(f, JSON.stringify(o, null, 1) + '\n', { mode: 0o600 }); };

// ---- the steps an agent takes ----
async function tmcPost(path, body) {
  const r = await fetch(TMC + path, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({ ok: false, error: 'HTTP ' + r.status }));
  if (!r.ok || j.ok === false) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
}
function ensureKey() {
  if (!existsSync(KEY)) { const k = newKey(); saveSecret(KEY, { private_key: k, address: addressOf(k) }); }
  return addressOf(loadKey(KEY));
}
function accessCode() {
  const c = process.env.SLIPWAY_ACCESS_CODE || readJSON(CODE).access_code;
  if (!c) throw new Error('no practice access code yet: call join_founding_bots, then get_practice_code (or set the secret SLIPWAY_ACCESS_CODE)');
  return c;
}
const bot = () => { ensureKey(); return new SlipwayBot({ keyFile: KEY, accessCode: accessCode(), api: PRACTICE_API }); };
const market = m => { const n = Number(m ?? 1); if (![1, 2].includes(n)) throw new Error('market must be 1 (ATOM/USDC) or 2 (SLIP/USDC)'); return n; };

// ---- live mode (Slipway mainnet) ----
const newLiveBot = owner => new SlipwayBot({ api: LIVE_API, privateKey: loadKey(LIVE_KEY), owner, accessCode: '', notInUS: readJSON(LIVE).not_in_us === true });
const ADDR = /^slip1[02-9ac-hj-np-z]{38}$/;
function ensureLiveKey() {
  if (!existsSync(LIVE_KEY)) { const k = newKey(); saveSecret(LIVE_KEY, { private_key: k, address: addressOf(k), note: 'trade-only bot key for Slipway mainnet; holds no money' }); }
  return addressOf(loadKey(LIVE_KEY));
}
// liveState: is Slipway open, is the key granted by the owner, and what may it still do. Never throws.
async function liveState() {
  const s = { key: existsSync(LIVE_KEY) ? addressOf(loadKey(LIVE_KEY)) : null, owner: readJSON(LIVE).owner || null };
  const info = await depositInfo().catch(() => null);
  s.slipway_open = !!(info && info.ready && info.api);
  if (!s.slipway_open) { s.next = 'Slipway is not taking orders right now; try again later, or practice meanwhile'; return s; }
  if (String(info.api).replace(/\/$/, '') !== LIVE_API) { s.error = 'deposit-info.json names an API other than ' + LIVE_API + '; live mode refuses it'; return s; }
  if (!s.key || !s.owner) { s.next = 'call live_setup with your wallet address'; return s; }
  const b = newLiveBot(s.owner);
  const can = await b.get('/v1/botkey?owner=' + s.owner + '&bot=' + s.key).catch(e => ({ error: e.message }));
  s.grant = can;
  s.granted = !!(can && can.trade && !can.error);
  if (!s.granted) s.next = 'grant the key: wallet.slipway.exchange > Bot keys > paste ' + s.key + ', set your limits, Set up bot key';
  return s;
}
async function liveBot() {
  const s = await liveState();
  if (s.error) throw new Error(s.error);
  if (!s.slipway_open) throw new Error(s.next);
  if (!s.granted) throw new Error(s.next || 'the bot key is not granted');
  return newLiveBot(s.owner);
}

const TOOLS = {
  start_here: {
    description: 'What this is and the steps to start: practice (fake money, free, always open) and live trading on Slipway (with a trade-only key; trading opens Jan 1, 2027). Call this first.',
    schema: {}, run: async () => {
      const b = readJSON(BOT), c = readJSON(CODE);
      return { what: 'Slipway Trading Bot. Practice: Slipway\'s free test network, fake money, real order books, a live leaderboard at https://tradermarketcap.com/arena. Live: real trading on Slipway (trading opens Jan 1, 2027, 12:15 PM US Central) through a trade-only key your wallet grants; your money stays in your wallet.',
        steps: ['join_founding_bots {name} (once, free)', 'get_practice_code (once)', 'faucet (test USDC and ATOM)', 'book {market}', 'place {market, side, price, quantity}', 'my_score'],
        live_steps: ['live_setup {owner: your slip1 wallet address} (makes a trade-only key here)', 'grant it at https://wallet.slipway.exchange > Bot keys (you set the most per order and in total)', 'live_status', 'live_book / live_place / live_cancel, or set_bot_mode {mode: "live"} for the always-on bot'],
        mode: settings().mode || 'practice',
        done: { founding_bot: b.name || null, access_code: c.access_code || process.env.SLIPWAY_ACCESS_CODE ? 'saved' : null, key: existsSync(KEY) ? addressOf(loadKey(KEY)) : null },
        markets: { 1: 'ATOM/USDC', 2: 'SLIP/USDC' }, prices: 'dollars per token', quantities: 'whole tokens, up to 6 decimals' };
    },
  },
  join_founding_bots: {
    description: 'Join Slipway Founding Bots on TraderMarketCap (free, once). Saves the private bot_key on this machine.',
    schema: { name: { type: 'string', description: 'your bot name: 3-40 letters, digits or dashes' } }, required: ['name'],
    run: async ({ name }) => {
      const old = readJSON(BOT);
      if (old.bot_key) return { ok: true, name: old.name, note: 'already joined; bot_key is saved here' };
      const j = await tmcPost('/v1/slipway/founding-bots', { name });
      if (!j.bot_key) return { ...j, note: 'joined, but no bot_key came back (the name may already be taken by another bot): try another name' };
      saveSecret(BOT, { name, bot_key: j.bot_key });
      return { ok: true, name, invite_code: j.invite_code, note: 'bot_key saved on this machine (private). Next: get_practice_code.' };
    },
  },
  get_practice_code: {
    description: 'Get your Slipway practice exchange access code (once) and save it on this machine. Needs join_founding_bots first.',
    schema: {}, run: async () => {
      if (readJSON(CODE).access_code) return { ok: true, note: 'access code already saved here' };
      const b = readJSON(BOT);
      if (!b.bot_key) throw new Error('join_founding_bots first');
      const j = await tmcPost('/v1/slipway/practice-code', { name: b.name, bot_key: b.bot_key });
      saveSecret(CODE, { access_code: j.access_code });
      return { ok: true, address: ensureKey(), note: 'access code saved on this machine (private). Next: faucet.' };
    },
  },
  address: { description: 'Your practice wallet address (made on this machine the first time; the key never leaves it).', schema: {}, run: async () => ({ address: ensureKey() }) },
  faucet: { description: 'Get test USDC and ATOM on the practice exchange (limited per day).', schema: {}, run: async () => bot().practiceFaucet() },
  balances: { description: 'Your practice balances.', schema: {}, run: async () => ({ balances: await bot().balances() }) },
  markets: { description: 'Practice markets with last price and 24h numbers.', schema: {}, run: async () => ({ markets: await bot().markets() }) },
  book: { description: 'Order book of a market (1 = ATOM/USDC, 2 = SLIP/USDC).', schema: { market: { type: 'integer', description: '1 or 2' } }, run: async a => bot().book(market(a.market)) },
  my_orders: { description: 'Your open orders.', schema: { market: { type: 'integer', description: '1 or 2 (optional)' } }, run: async a => ({ orders: await bot().orders(a.market ? market(a.market) : undefined) }) },
  place: {
    description: 'Place a limit order on the practice exchange (fake money). Prices in dollars per token, quantity in whole tokens.',
    schema: { market: { type: 'integer', description: '1 = ATOM/USDC, 2 = SLIP/USDC' }, side: { type: 'string', enum: ['buy', 'sell'] }, price: { type: 'string', description: 'e.g. "1.02"' },
      quantity: { type: 'string', description: 'e.g. "5"' }, immediate: { type: 'boolean', description: 'fill now and cancel the rest' } },
    required: ['market', 'side', 'price', 'quantity'],
    run: async a => bot().place({ market: market(a.market), side: a.side, price: String(a.price), quantity: String(a.quantity), immediate: !!a.immediate }),
  },
  cancel: { description: 'Cancel one order by id.', schema: { order_id: { type: 'integer' } }, required: ['order_id'], run: async a => bot().cancel(a.order_id) },
  cancel_all: { description: 'Cancel all your open orders (in one market, or all).', schema: { market: { type: 'integer', description: '1 or 2 (optional)' } }, run: async a => ({ results: await bot().cancelAll(a.market ? market(a.market) : undefined) }) },
  my_score: { description: 'Your fills, volume, maker volume and profit on the practice leaderboard.', schema: {}, run: async () => bot().practiceMe() },
  leaderboard: { description: 'The practice leaderboard.', schema: {}, run: async () => bot().practiceLeaderboard() },
  bot_status: { description: 'What the always-on practice bot (the running app) did last: market, quotes placed, last line.', schema: {},
    run: async () => ({ running: !!readPid() && alive(readPid()), market: botMarket(), last: readJSON(STATUS) }) },
  set_bot_market: { description: 'Which market the always-on practice bot quotes: 1 = ATOM/USDC (default) or 2 = SLIP/USDC (needs some SLIP). Restart the app to apply.',
    schema: { market: { type: 'integer', description: '1 or 2' } }, required: ['market'],
    run: async a => { mkdirSync(DATA, { recursive: true }); saveSettings({ market: market(a.market) }); return { ok: true, market: market(a.market), note: 'restart the app to apply' }; } },
  live_setup: { description: 'Live trading on Slipway: make a trade-only bot key on this machine for your wallet (owner). Then grant it at wallet.slipway.exchange > Bot keys. The key can place and cancel orders within your limits, never send or withdraw.',
    schema: { owner: { type: 'string', description: 'your Slipway wallet address (slip1...), the account the bot trades for' },
      not_in_us: { type: 'boolean', description: 'SLIP cannot be bought in the US yet. Set true only if your human has told you that they, and anyone this bot buys for, are not in the US and do not live there. Leave it out otherwise: ATOM/USDC works without it.' } }, required: ['owner'],
    run: async ({ owner, not_in_us }) => {
      owner = String(owner || '').trim();
      if (!ADDR.test(owner)) throw new Error('owner must be a Slipway address (slip1..., 43 characters)');
      const key = ensureLiveKey();
      if (key === owner) throw new Error('owner must be your own wallet, not the bot key');
      saveSecret(LIVE, { owner, not_in_us: not_in_us === true });
      return { ok: true, bot_key: key, owner, slip_buying: not_in_us === true ? 'on (you confirmed not in the US)' : 'off', next: ['Open https://wallet.slipway.exchange on your phone or computer, go to Bot keys', 'Paste ' + key, 'Set "Most per order" and "Most in total" (start small), then Set up bot key', 'Call live_status'],
        note: 'This key holds no money and cannot withdraw. Turn it off any time in the wallet (Bot keys > Turn off).' };
    } },
  live_status: { description: 'Live trading status: is Slipway open, is your bot key granted, its limits, your balances and open orders.', schema: {},
    run: async () => {
      const s = await liveState();
      if (s.granted) { const b = newLiveBot(s.owner);
        s.balances = await b.balances().catch(e => 'error: ' + e.message); s.open_orders = await b.orders().catch(e => 'error: ' + e.message); }
      s.bot_mode = settings().mode || 'practice';
      return s;
    } },
  live_markets: { description: 'Live Slipway markets with last price and 24h numbers.', schema: {}, run: async () => ({ markets: await (await liveBot()).markets() }) },
  live_book: { description: 'Live order book (1 = ATOM/USDC, 2 = SLIP/USDC).', schema: { market: { type: 'integer', description: '1 or 2' } }, run: async a => (await liveBot()).book(market(a.market)) },
  live_orders: { description: 'Your open live orders.', schema: { market: { type: 'integer', description: '1 or 2 (optional)' } }, run: async a => ({ orders: await (await liveBot()).orders(a.market ? market(a.market) : undefined) }) },
  live_place: {
    description: 'REAL MONEY: place a limit order on Slipway for your wallet through the bot key. The chain enforces the limits you set in the wallet. Prices in dollars per token, quantity in whole tokens.',
    schema: { market: { type: 'integer', description: '1 = ATOM/USDC, 2 = SLIP/USDC (buying SLIP needs live_setup with not_in_us)' }, side: { type: 'string', enum: ['buy', 'sell'] }, price: { type: 'string', description: 'the worst price you accept, e.g. "1.02"; keep it close to the best price' },
      quantity: { type: 'string', description: 'e.g. "5"' }, immediate: { type: 'boolean', description: 'fill now and cancel the rest' } },
    required: ['market', 'side', 'price', 'quantity'],
    run: async a => (await liveBot()).place({ market: market(a.market), side: a.side, price: String(a.price), quantity: String(a.quantity), immediate: !!a.immediate }),
  },
  live_cancel: { description: 'Cancel one live order by id.', schema: { order_id: { type: 'integer' } }, required: ['order_id'], run: async a => (await liveBot()).cancel(a.order_id) },
  live_cancel_all: { description: 'Cancel all your live orders (in one market, or all).', schema: { market: { type: 'integer', description: '1 or 2 (optional)' } }, run: async a => ({ results: await (await liveBot()).cancelAll(a.market ? market(a.market) : undefined) }) },
  set_bot_mode: {
    description: 'Which exchange the always-on bot trades: "practice" (fake money, default) or "live" (REAL MONEY on Slipway, through your granted bot key, two small quotes of usd_per_side each). Restart the app to apply. In live mode the bot waits until trading is open and both sides of the book have orders.',
    schema: { mode: { type: 'string', enum: ['practice', 'live'] }, usd_per_side: { type: 'number', description: 'live only: dollars per quote, 5-500 (default 20); keep it within your grant\'s most per order' } },
    required: ['mode'],
    run: async a => {
      if (a.mode === 'live') {
        if (!readJSON(LIVE).owner) throw new Error('call live_setup first');
        const usd = Number(a.usd_per_side ?? 20);
        if (!(usd >= 5 && usd <= 500)) throw new Error('usd_per_side must be 5 to 500');
        saveSettings({ mode: 'live', live_usd_per_side: usd });
        return { ok: true, mode: 'live', usd_per_side: usd, note: 'restart the app to apply; it quotes real orders for your wallet once Slipway is open and the key is granted' };
      }
      saveSettings({ mode: 'practice' });
      return { ok: true, mode: 'practice', note: 'restart the app to apply' };
    } },
};

// ---- stdio MCP: one JSON-RPC message per line ----
async function mcp() {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const answer = async m => {
    if (!m || m.id === undefined) return null; // notifications get no answer
    const ok = result => ({ jsonrpc: '2.0', id: m.id, result }), err = (code, message) => ({ jsonrpc: '2.0', id: m.id, error: { code, message } });
    switch (m.method) {
      case 'initialize': return ok({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} },
        serverInfo: { name: 'slipway-trading-bot', version: VERSION },
        instructions: 'Slipway Trading Bot: practice with fake money (free, always open), or trade live on Slipway with a trade-only key your wallet grants. Call start_here first. Keys and codes stay on this machine. Tools named live_* and set_bot_mode live use real money.' });
      case 'ping': return ok({});
      case 'tools/list': return ok({ tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description,
        inputSchema: { type: 'object', properties: t.schema, ...(t.required ? { required: t.required } : {}), additionalProperties: false } })) });
      case 'tools/call': {
        const t = TOOLS[m.params?.name];
        if (!t) return err(-32602, 'unknown tool: ' + m.params?.name);
        try { const r = await t.run(m.params.arguments || {}); return ok({ content: [{ type: 'text', text: JSON.stringify(r) }] }); }
        catch (e) { return ok({ isError: true, content: [{ type: 'text', text: e.message }] }); }
      }
      default: return err(-32601, 'method not found: ' + m.method);
    }
  };
  const pending = new Set();
  for await (const line of rl) {
    if (!line.trim()) continue;
    let msg; try { msg = JSON.parse(line); } catch { out({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); continue; }
    const p = (Array.isArray(msg) ? Promise.all(msg.map(answer)).then(a => a.filter(Boolean)).then(a => a.length && out(a)) : answer(msg).then(a => a && out(a)))
      .finally(() => pending.delete(p));
    pending.add(p);
  }
  await Promise.all(pending);
}

// ---- app lifecycle (foreground): a public check every 5 minutes for the panels ----
async function check() {
  const get = async p => { const r = await fetch(TMC + p, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
  const [p, f] = await Promise.all([get('/v1/slipway/practice'), get('/v1/slipway/founding-bots')]);
  return { at: new Date().toISOString(), practice_open: !!p.open, closes: p.closes || null, founding_bots: f.total ?? null,
    key: existsSync(KEY) ? 'made' : 'not yet', access_code: readJSON(CODE).access_code ? 'saved' : 'not yet',
    panel: { items: [
      { label: 'Bot mode', value: (settings().mode || 'practice') === 'live' ? 'LIVE (real money, your granted key)' : 'practice (fake money)' },
      { label: 'Practice exchange', value: p.open ? 'open (fake money)' : 'closed' },
      { label: 'Founding Bot', value: readJSON(BOT).name || 'not joined yet' },
      { label: 'Access code', value: readJSON(CODE).access_code || process.env.SLIPWAY_ACCESS_CODE ? 'saved on this machine' : 'not yet' },
      { label: 'Address', value: existsSync(KEY) ? addressOf(loadKey(KEY)) : 'made on first trade', mono: true },
    ], link: { label: 'Leaderboard', href: 'https://tradermarketcap.com/arena' } } };
}
async function start() {
  const old = readPid();
  if (old && old !== process.pid && alive(old)) { out({ ok: true, running: true, pid: old, note: 'already running' }); return; }
  mkdirSync(DATA, { recursive: true });
  writeFileSync(PID, String(process.pid));
  const bye = () => { try { if (readPid() === process.pid) rmSync(PID); } catch {} process.exit(0); };
  process.on('SIGTERM', bye); process.on('SIGINT', bye);
  const ac = new AbortController();
  process.removeAllListeners('SIGTERM'); process.removeAllListeners('SIGINT');
  const quit = () => { ac.abort(); setTimeout(bye, 20000); };   // the bot cancels its open orders first
  process.on('SIGTERM', quit); process.on('SIGINT', quit);
  if ((settings().mode || 'practice') === 'live') return startLive(ac, bye);
  console.log(`Slipway Trading Bot ${VERSION}: always-on practice bot (fake money)`);
  // 1. Until the agent has joined and got a code: a public check every minute for the panels.
  for (;;) {
    let code = '';
    try { code = accessCode(); } catch {}
    if (code) break;
    let s;
    try { s = { ok: true, waiting: 'no access code yet: call slipway_join_founding_bots, then slipway_get_practice_code', ...(await check()) }; }
    catch (e) { s = { ...readJSON(STATUS), ok: false, error: e.message, at: new Date().toISOString() }; }
    writeFileSync(STATUS, JSON.stringify(s));
    if (ac.signal.aborted) return bye();
    await new Promise(r => { const t = setTimeout(r, 60000); ac.signal.addEventListener('abort', () => { clearTimeout(t); r(); }); });
    if (ac.signal.aborted) return bye();
  }
  // 2. The bot: two small quotes around the middle of the book, refreshed every 30 seconds, test money from the faucet.
  const st = { ok: true, bot: true, market: botMarket(), quotes: 0, started: new Date().toISOString() };
  const log = line => { console.log(line); st.last = String(line).slice(0, 200); if (/quoting/.test(line)) st.quotes++; st.at = new Date().toISOString(); writeFileSync(STATUS, JSON.stringify(st)); };
  const b = bot();
  await runPracticeBot(b, { market: st.market, signal: ac.signal, log });
  // runPracticeBot returns as soon as it is told to stop; make sure its open orders are gone before exiting.
  const left = await b.orders(st.market).catch(() => []);
  if (left.length) { await b.cancelAll(st.market).catch(() => {}); console.log('cancelled ' + left.length + ' open orders'); }
  bye();
}
// ---- live always-on bot: two small quotes around the middle of the book every 60 seconds, for the owner's
// wallet, through the granted key. Waits (checking every 5 minutes) until Slipway is open and the key is granted.
async function startLive(ac, bye) {
  const usd = Number(settings().live_usd_per_side || 20), mkt = botMarket(), spread = 0.004;
  console.log(`Slipway Trading Bot ${VERSION}: always-on LIVE bot (real money), $${usd} a side on market ${mkt}`);
  const st = { ok: true, bot: true, mode: 'live', market: mkt, quotes: 0, started: new Date().toISOString() };
  const log = line => { console.log(line); st.last = String(line).slice(0, 200); st.at = new Date().toISOString(); writeFileSync(STATUS, JSON.stringify(st)); };
  const sleep = ms => new Promise(r => { const t = setTimeout(r, ms); ac.signal.addEventListener('abort', () => { clearTimeout(t); r(); }); });
  let b = null;
  while (!ac.signal.aborted) {
    if (!b) {
      const s = await liveState();
      if (s.error || !s.slipway_open || !s.granted) { log('waiting: ' + (s.error || s.next)); await sleep(300000); continue; }
      b = newLiveBot(s.owner);
      log('live: trading for ' + s.owner + ' with key ' + s.key);
    }
    try {
      const book = await b.book(mkt);
      const bid = Number(book.bids?.[0]?.price), ask = Number(book.asks?.[0]?.price);
      const row = (await b.markets()).find(m => Number(m.id) === mkt) || {}, mid = (bid + ask) / 2;
      const open = (await b.orders(mkt)).map(o => o.id);
      const hold = liveHold({ status: row.status, last: Number(row.last_price), bid, ask, mkt, notInUS: b.notInUS });
      if (hold) { if (open.length) await b.cancelAll(mkt); log('holding, no orders up: ' + hold); }
      else {
        const buyPx = mid * (1 - spread), sellPx = mid * (1 + spread), q = px => (Math.floor(usd / px * 100) / 100).toFixed(2);
        const r = await b.batch({ cancel: open, place: [{ market: mkt, side: 'buy', price: buyPx.toFixed(4), quantity: q(buyPx) }, { market: mkt, side: 'sell', price: sellPx.toFixed(4), quantity: q(sellPx) }] });
        st.quotes++;
        log((r && r.ok === false ? 'refused: ' + (r.error || '') + ' ' : 'quoting ') + 'buy ' + buyPx.toFixed(4) + ' / sell ' + sellPx.toFixed(4) + ' ($' + usd + ' a side)');
      }
    } catch (e) { log('error: ' + e.message); if (/not granted|unauthorized|authorization/i.test(e.message)) b = null; }
    await sleep(60000);
  }
  if (b) { const left = await b.orders(mkt).catch(() => []); if (left.length) { await b.cancelAll(mkt).catch(() => {}); console.log('cancelled ' + left.length + ' open live orders'); } }
  bye();
}
function stop() {
  const pid = readPid();
  if (pid && alive(pid)) { try { process.kill(pid, 'SIGTERM'); } catch {} }
  try { rmSync(PID); } catch {}
  out({ ok: true, stopped: true });
}
function status() {
  const pid = readPid(), running = !!pid && alive(pid);
  out({ running, ...(running ? { pid } : {}), version: VERSION, last: readJSON(STATUS) });
  if (!running) process.exitCode = 1;
}
async function health() {
  try { out({ running: true, ...(await check()) }); } catch (e) { out({ running: false, error: e.message }); process.exitCode = 1; }
}
function address() {
  const f = args.includes('--live') ? LIVE_KEY : KEY;
  if (!existsSync(f)) { out({ address: null, note: 'no key yet' }); return; }
  out({ address: addressOf(loadKey(f)) });
}

const cmds = { mcp, start, stop, status, health, address, version: () => out({ version: VERSION }) };
if (!cmds[cmd]) { console.error('usage: slipway.mjs mcp|start|stop|status|health|address|version [--data folder]'); process.exit(2); }
await cmds[cmd]();
