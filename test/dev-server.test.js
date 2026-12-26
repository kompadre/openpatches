// server.py passes the page's requests on to the match server, as Caddy does.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';

const freePort = () => new Promise(done => {
    const s = http.createServer().listen(0, '127.0.0.1', () => {
        const { port } = s.address();
        s.close(() => done(port));
    });
});

let match, page, base;

before(async () => {
    match = http.createServer((req, res) => {
        const parts = [];
        req.on('data', d => parts.push(d));
        req.on('end', () => {
            const body = Buffer.concat(parts);
            if (req.url.startsWith('/exports/')) {
                res.writeHead(206, { 'Content-Type': 'audio/wav', 'Content-Range': 'bytes 0-3/9' });
                return res.end('RIFF');
            }
            res.writeHead(202, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                method: req.method, url: req.url, type: req.headers['content-type'], auth: req.headers.authorization, body: body.toString('hex'),
            }));
        });
    });
    await new Promise(done => match.listen(0, '127.0.0.1', done));
    const port = await freePort();
    base = `http://127.0.0.1:${port}`;
    page = spawn('python3', ['server.py', String(port)], {
        cwd: new URL('..', import.meta.url), stdio: 'ignore',
        env: { ...process.env, FMGUESSR: `127.0.0.1:${match.address().port}` },
    });
    for (let i = 0; i < 100; i++) {
        if (await fetch(base + '/index.html').then(r => r.ok, () => false)) return;
        await new Promise(done => setTimeout(done, 50));
    }
    throw new Error('server.py did not start');
});

after(() => { page.kill(); match.close(); });

test('a request with a body reaches the match server unchanged, and so does its answer', async () => {
    const resp = await fetch(base + '/api/match?x=1', {
        method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: Buffer.from([0, 255, 13, 10]),
    });
    assert.equal(resp.status, 202);
    assert.deepEqual(await resp.json(), { method: 'POST', url: '/api/match?x=1', type: 'audio/wav', body: '00ff0d0a' });
});

test('exported sounds come from the match server, in the part that was asked for', async () => {
    const resp = await fetch(base + '/exports/job_1_2/match_1.wav', { headers: { Range: 'bytes=0-3' } });
    assert.equal(resp.status, 206);
    assert.equal(resp.headers.get('content-range'), 'bytes 0-3/9');
    assert.equal(await resp.text(), 'RIFF');
});

test('changing and deleting get through, with the login', async () => {
    for (const method of ['PUT', 'DELETE']) {
        const resp = await fetch(base + '/api/shared/abc', { method, headers: { Authorization: 'Bearer t' } });
        const got = await resp.json();
        assert.deepEqual([got.method, got.url, got.auth], [method, '/api/shared/abc', 'Bearer t']);
    }
});

test('the page itself and unknown addresses are not passed on', async () => {
    assert.match(await (await fetch(base + '/index.html')).text(), /<!doctype html>/i);
    assert.equal((await fetch(base + '/elsewhere', { method: 'POST', body: 'x' })).status, 404);
});

test('without a match server the page gets an error it can show', async () => {
    await new Promise(done => { match.close(done); match.closeAllConnections(); });
    const resp = await fetch(base + '/api/probe', { method: 'POST', body: 'x' });
    assert.equal(resp.status, 502);
    assert.match((await resp.json()).error, /no match server/);
});
