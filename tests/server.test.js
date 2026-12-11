import test from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { handleRequest } from '../server.js';

function dispatch(url, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve) => {
    let statusCode = 200;
    let resHeaders = {};
    const chunks = [];

    const res = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.from(chunk));
        callback();
      }
    });

    res.writeHead = (code, hdrs = {}) => {
      statusCode = code;
      resHeaders = hdrs;
    };

    res.on('finish', () => {
      resolve({
        status: statusCode,
        headers: resHeaders,
        body: Buffer.concat(chunks).toString('utf8')
      });
    });

    const req = {
      url,
      method,
      headers,
      on: (event, cb) => {
        if (event === 'end') cb();
      }
    };

    handleRequest(req, res);
  });
}

test('Static handler serves all student & admin HTML pages, CSS, JS, and 404', async () => {
  const pages = [
    '/',
    '/index.html',
    '/register.html',
    '/login.html',
    '/dashboard.html',
    '/profile.html',
    '/find-roommates.html',
    '/roommate-details.html',
    '/about.html',
    '/admin-login.html',
    '/admin.html'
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

  const jsRes = await dispatch('/js/pages/adminDashboard.js');
  assert.equal(jsRes.status, 200);
  assert.match(jsRes.headers['Content-Type'], /application\/javascript/);

  const missingRes = await dispatch('/does-not-exist.html');
  assert.equal(missingRes.status, 404);
});

test('Admin API health endpoint responds and protected admin routes reject unauthenticated requests', async () => {
  const healthRes = await dispatch('/api/admin/health');
  assert.equal(healthRes.status, 200);
  const healthJson = JSON.parse(healthRes.body);
  assert.equal(healthJson.ok, true);

  const unauthMe = await dispatch('/api/admin/me');
  assert.ok(unauthMe.status === 401 || unauthMe.status === 503, `Expected 401/503, got ${unauthMe.status}`);

  const unauthStudents = await dispatch('/api/admin/students');
  assert.ok(
    unauthStudents.status === 401 || unauthStudents.status === 503,
    `Expected 401/503, got ${unauthStudents.status}`
  );
});
