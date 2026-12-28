// The page on a phone's home screen: without a name, a start and icons of the
// stated sizes, Chrome makes a bookmark of it, with the bars back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const at = (path) => new URL('../' + path, import.meta.url);

test('the manifest opens the page full screen and sideways, and its icons are what it says', () => {
    assert.match(readFileSync(at('index.html'), 'utf8'), /<link rel="manifest" href="html\/manifest\.json">/);
    const m = JSON.parse(readFileSync(at('html/manifest.json'), 'utf8'));
    assert.deepEqual([m.display, m.orientation, !!m.name], ['fullscreen', 'landscape', true]);
    assert.equal(new URL(m.start_url, 'https://x/html/manifest.json').pathname, '/');
    for (const size of ['192x192', '512x512']) assert.ok(m.icons.some((i) => i.sizes === size), size);
    for (const icon of m.icons) {
        const png = readFileSync(at('html/' + icon.src));
        assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
    }
});
