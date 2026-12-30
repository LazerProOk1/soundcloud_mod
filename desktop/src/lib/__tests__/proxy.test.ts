import assert from 'node:assert/strict';
import test from 'node:test';
import { proxyUrl, readProxyAddress, readProxyPort } from '../proxy.ts';

test('the names of sites are looked up behind the proxy', () => {
  const at = { on: true, host: '127.0.0.1', port: 7897 };
  assert.equal(proxyUrl({ ...at, kind: 'socks5' }), 'socks5h://127.0.0.1:7897');
  assert.equal(proxyUrl({ ...at, kind: 'socks4' }), 'socks4a://127.0.0.1:7897');
  assert.equal(proxyUrl({ ...at, kind: 'http' }), 'http://127.0.0.1:7897');
  assert.equal(proxyUrl({ ...at, kind: 'http', on: false }), null);
});

test('an address is read the way it is copied from other programs', () => {
  assert.deepEqual(readProxyAddress(' 127.0.0.1 '), { host: '127.0.0.1' });
  assert.deepEqual(readProxyAddress('localhost:1080'), { host: 'localhost', port: 1080 });
  assert.deepEqual(readProxyAddress('socks5://my-proxy.example:1080/'), {
    host: 'my-proxy.example',
    port: 1080,
    kind: 'socks5',
  });
  assert.deepEqual(readProxyAddress('HTTPS://localhost'), { host: 'localhost', kind: 'http' });
  assert.deepEqual(readProxyAddress('ss://localhost'), { host: 'localhost' });
  assert.deepEqual(readProxyAddress('[::1]:7890'), { host: '[::1]', port: 7890 });
  for (const text of [
    '',
    'a b',
    '127.0.0.1:0',
    '127.0.0.1:99999',
    'user:pass@host:1',
    'host/path',
    '192.168.1.300',
    '1.2.3.4.5',
    '[1]',
  ])
    assert.equal(readProxyAddress(text), null, text);
});

test('a port is a number from 1 to 65535', () => {
  assert.equal(readProxyPort(' 7897 '), 7897);
  for (const text of ['', '0', '65536', '-1', '80a', '1e3'])
    assert.equal(readProxyPort(text), null, text);
});
