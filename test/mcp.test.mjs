import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newKey, addressOf } from '../lib/slipway-practice.mjs';
import { liveHold } from '../lib/live-hold.mjs';

const BIN = new URL('../bin/slipway.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function rpc(data, msgs) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [BIN, 'mcp', '--data', data], { env: { ...process.env, SLIPWAY_ACCESS_CODE: '' } });
    let buf = '';
    p.stdout.on('data', d => { buf += d; });
    p.on('error', reject);
    p.on('close', () => resolve(buf.trim().split('\n').filter(Boolean).map(l => JSON.parse(l))));
    for (const m of msgs) p.stdin.write(JSON.stringify(m) + '\n');
    p.stdin.end();
  });
}

test('MCP lists the tools and answers without the network', async () => {
  const data = mkdtempSync(join(tmpdir(), 'slipway-ah-'));
  const res = await rpc(data, [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'address', arguments: {} } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'faucet', arguments: {} } },
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'place', arguments: { market: 9, side: 'buy', price: '1', quantity: '1' } } },
    { jsonrpc: '2.0', id: 6, method: 'nope' },
  ]);
  const by = Object.fromEntries(res.map(r => [r.id, r]));
  assert.equal(res.length, 6, 'a notification gets no answer');
  assert.equal(by[1].result.serverInfo.name, 'slipway-trading-bot');
  const names = by[2].result.tools.map(t => t.name);
  for (const n of ['start_here', 'join_founding_bots', 'get_practice_code', 'faucet', 'book', 'place', 'cancel_all', 'my_score', 'live_setup', 'live_status', 'live_place', 'live_cancel_all', 'set_bot_mode']) assert.ok(names.includes(n), n);
  const addr = JSON.parse(by[3].result.content[0].text).address;
  assert.match(addr, /^slip1[02-9ac-hj-np-z]{38}$/);
  assert.ok(existsSync(join(data, 'bot-key.json')), 'key saved in the data folder');
  assert.equal(JSON.parse(readFileSync(join(data, 'bot-key.json'), 'utf8')).address, addr);
  assert.equal(by[4].result.isError, true);
  assert.match(by[4].result.content[0].text, /access code/);
  assert.equal(by[5].result.isError, true);
  assert.equal(by[6].error.code, -32601);
});

test('live mode: setup checks the address, keeps the key here, and set_bot_mode needs setup first', async () => {
  const data = mkdtempSync(join(tmpdir(), 'slipway-ah-'));
  const owner = 'slip1' + 'q'.repeat(38);
  const res = await rpc(data, [
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'set_bot_mode', arguments: { mode: 'live' } } },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'live_setup', arguments: { owner: 'not-an-address' } } },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'live_setup', arguments: { owner } } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'set_bot_mode', arguments: { mode: 'live', usd_per_side: 9999 } } },
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'set_bot_mode', arguments: { mode: 'live', usd_per_side: 25 } } },
  ]);
  const by = Object.fromEntries(res.map(r => [r.id, r]));
  assert.equal(by[1].result.isError, true);
  assert.match(by[1].result.content[0].text, /live_setup first/);
  assert.equal(by[2].result.isError, true);
  const setup = JSON.parse(by[3].result.content[0].text);
  assert.equal(setup.owner, owner);
  assert.match(setup.bot_key, /^slip1[02-9ac-hj-np-z]{38}$/);
  assert.notEqual(setup.bot_key, owner);
  assert.equal(JSON.parse(readFileSync(join(data, 'live-key.json'), 'utf8')).address, setup.bot_key);
  assert.equal(JSON.parse(readFileSync(join(data, 'live.json'), 'utf8')).owner, owner);
  assert.equal(by[4].result.isError, true, 'usd_per_side over 500 refused');
  assert.equal(JSON.parse(readFileSync(join(data, 'settings.json'), 'utf8')).mode, 'live');
});

test('live bot holds back unless the market is open, two-sided, tight and near its last trade', () => {
  const ok = { status: 'open', last: 2, bid: 1.99, ask: 2.01, mkt: 1, notInUS: false };
  assert.equal(liveHold(ok), '');
  assert.match(liveHold({ ...ok, status: 'closed' }), /not open/);
  assert.match(liveHold({ ...ok, bid: NaN }), /both/);
  assert.match(liveHold({ ...ok, bid: 0.01 }), /3%/);
  assert.match(liveHold({ ...ok, last: 1.5 }), /5%/);
  assert.match(liveHold({ ...ok, last: 0 }), /5%/);
  assert.match(liveHold({ ...ok, mkt: 2 }), /US/);
  assert.equal(liveHold({ ...ok, mkt: 2, notInUS: true }), '');
});

test('buying SLIP is off unless confirmed, and changing market keeps the bot mode', async () => {
  const data = mkdtempSync(join(tmpdir(), 'slipway-ah-')), owner = 'slip1' + 'q'.repeat(38), call = (id, name, args) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
  await rpc(data, [call(1, 'live_setup', { owner })]);
  assert.equal(JSON.parse(readFileSync(join(data, 'live.json'), 'utf8')).not_in_us, false);
  await rpc(data, [call(1, 'live_setup', { owner, not_in_us: true })]);
  assert.equal(JSON.parse(readFileSync(join(data, 'live.json'), 'utf8')).not_in_us, true);
  await rpc(data, [call(1, 'set_bot_mode', { mode: 'live' })]);
  await rpc(data, [call(1, 'set_bot_market', { market: 1 })]);
  assert.equal(JSON.parse(readFileSync(join(data, 'settings.json'), 'utf8')).mode, 'live');
});

test('live orders are refused until the wallet grants the key', { skip: !process.env.SLIPWAY_NET_TESTS }, async () => {
  const data = mkdtempSync(join(tmpdir(), 'slipway-ah-')), call = (id, name, args) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
  await rpc(data, [call(1, 'live_setup', { owner: addressOf(newKey()) })]);
  const by = Object.fromEntries((await rpc(data, [call(2, 'live_place', { market: 1, side: 'buy', price: '1', quantity: '1' }), call(3, 'live_status', {})])).map(r => [r.id, r]));
  assert.equal(by[2].result.isError, true);
  assert.match(by[2].result.content[0].text, /grant the key/);
  const s = JSON.parse(by[3].result.content[0].text);
  assert.equal(s.slipway_open, true); assert.equal(s.granted, false);
});
