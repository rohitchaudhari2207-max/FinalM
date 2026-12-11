import test from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { handleRequest } from '../server.js';

function dispatch(url) {
  return new Promise((resolve) => {
    let statusCode = 200;
    let headers = {};
    const chunks = [];

    const res = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.from(chunk));
        callback();
      }
    });

    res.writeHead = (code, hdrs = {}) => {
      statusCode = code;
      headers = hdrs;
    };

    res.on('finish', () => {
      resolve({
        status: statusCode,
        headers,
        body: Buffer.concat(chunks).toString('utf8')
      });
    });

    handleRequest({ url }, res);
  });
}

test('Static handler serves all 8 HTML pages, CSS, JS, and returns 404 for unknown routes', async () => {
  const pages = [
    '/',
    '/index.html',
    '/register.html',
    '/login.html',
    '/dashboard.html',
    '/profile.html',
    '/find-roommates.html',
    '/roommate-details.html',
    '/about.html'
  ];

  for (const page of pages) {
    const res = await dispatch(page);
    assert.equal(res.status, 200, `Expected 200 for ${page}`);
    assert.match(res.headers['Content-Type'], /text\/html/);
    assert.match(res.body, /Roommate Finder/);
  }

  const cssRes = await dispatch('/css/styles.css');
  assert.equal(cssRes.status, 200);
  assert.match(cssRes.headers['Content-Type'], /text\/css/);

  const jsRes = await dispatch('/js/matching.js');
  assert.equal(jsRes.status, 200);
  assert.match(jsRes.headers['Content-Type'], /application\/javascript/);

  const missingRes = await dispatch('/does-not-exist.html');
  assert.equal(missingRes.status, 404);
});
