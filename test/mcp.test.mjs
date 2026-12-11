import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
  assert.equal(by[1].result.serverInfo.name, 'slipway-practice');
  const names = by[2].result.tools.map(t => t.name);
  for (const n of ['start_here', 'join_founding_bots', 'get_practice_code', 'faucet', 'book', 'place', 'cancel_all', 'my_score']) assert.ok(names.includes(n), n);
  const addr = JSON.parse(by[3].result.content[0].text).address;
  assert.match(addr, /^slip1[02-9ac-hj-np-z]{38}$/);
  assert.ok(existsSync(join(data, 'bot-key.json')), 'key saved in the data folder');
  assert.equal(JSON.parse(readFileSync(join(data, 'bot-key.json'), 'utf8')).address, addr);
  assert.equal(by[4].result.isError, true);
  assert.match(by[4].result.content[0].text, /access code/);
  assert.equal(by[5].result.isError, true);
  assert.equal(by[6].error.code, -32601);
});
