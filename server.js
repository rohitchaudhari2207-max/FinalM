import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
const ROOT_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
  '.sql': 'text/plain; charset=utf-8'
};

function loadLocalEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadLocalEnv();

function getServerSupabaseEnv() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, anonKey, serviceRoleKey };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

async function supabaseFetch(baseUrl, apiKey, endpoint, options = {}) {
  const res = await fetch(`${baseUrl}${endpoint}`, {
    ...options,
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }
  return { ok: res.ok, status: res.status, data };
}

/**
 * Verifies the caller's Supabase JWT and confirms they exist in public.admin_users.
 * Never trusts client-provided roles; always verifies against Supabase Auth & DB.
 */
async function verifyAdminRequest(req) {
  const { url, anonKey, serviceRoleKey } = getServerSupabaseEnv();

  if (!url || !serviceRoleKey) {
    return {
      errorStatus: 503,
      errorMessage: 'Server admin configuration missing. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server.'
    };
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { errorStatus: 401, errorMessage: 'Missing authorization token.' };
  }

  // 1. Validate JWT with Supabase Auth
  const userRes = await fetch(`${url}/auth/v1/user`, {
    headers: {
      apikey: anonKey || serviceRoleKey,
      Authorization: `Bearer ${token}`
    }
  });

  if (!userRes.ok) {
    return { errorStatus: 401, errorMessage: 'Invalid or expired session token.' };
  }

  const authUser = await userRes.json();
  if (!authUser?.id) {
    return { errorStatus: 401, errorMessage: 'Unable to resolve authenticated user.' };
  }

  // 2. Verify active admin record in public.admin_users using service_role
  const adminCheck = await supabaseFetch(
    url,
    serviceRoleKey,
    `/rest/v1/admin_users?id=eq.${encodeURIComponent(authUser.id)}&is_active=eq.true&select=id,email,full_name,role,is_active`
  );

  if (!adminCheck.ok || !Array.isArray(adminCheck.data) || adminCheck.data.length === 0) {
    return { errorStatus: 403, errorMessage: 'Forbidden: Administrator privileges required.' };
  }

  return {
    admin: adminCheck.data[0],
    env: { url, serviceRoleKey }
  };
}

async function writeAdminLog(env, { adminId, adminEmail, action, targetType, targetId, details }) {
  await supabaseFetch(env.url, env.serviceRoleKey, '/rest/v1/admin_activity_logs', {
    method: 'POST',
    body: JSON.stringify({
      admin_id: adminId,
      admin_email: adminEmail,
      action,
      target_type: targetType || 'system',
      target_id: targetId || '',
      details: details || ''
    })
  });
}

async function handleAdminApi(req, res, urlPath) {
  const method = req.method || 'GET';

  if (urlPath === '/api/admin/health' && method === 'GET') {
    const { url, serviceRoleKey } = getServerSupabaseEnv();
    return sendJson(res, 200, {
      ok: true,
      supabaseUrlConfigured: Boolean(url),
      serviceRoleConfigured: Boolean(serviceRoleKey)
    });
  }

  const auth = await verifyAdminRequest(req);
  if (auth.errorStatus) {
    return sendJson(res, auth.errorStatus, { error: auth.errorMessage });
  }

  const { admin, env } = auth;

  // GET /api/admin/me
  if (urlPath === '/api/admin/me' && method === 'GET') {
    return sendJson(res, 200, { admin, serviceRoleConfigured: true });
  }

  // GET /api/admin/students - combines auth.users, profiles, preferences, and admin_users
  if (urlPath === '/api/admin/students' && method === 'GET') {
    const [authUsersRes, profilesRes, prefsRes, adminsRes] = await Promise.all([
      supabaseFetch(env.url, env.serviceRoleKey, '/auth/v1/admin/users?page=1&per_page=1000'),
      supabaseFetch(env.url, env.serviceRoleKey, '/rest/v1/profiles?select=*&order=created_at.desc'),
      supabaseFetch(env.url, env.serviceRoleKey, '/rest/v1/preferences?select=*'),
      supabaseFetch(env.url, env.serviceRoleKey, '/rest/v1/admin_users?select=id')
    ]);

    if (!authUsersRes.ok) {
      return sendJson(res, 502, { error: 'Failed to fetch registered users from Supabase Auth.' });
    }

    const adminIds = new Set((adminsRes.data || []).map((a) => a.id));
    const profileMap = new Map((profilesRes.data || []).map((p) => [p.id, p]));
    const prefMap = new Map((prefsRes.data || []).map((pr) => [pr.user_id, pr]));

    const rawUsers = authUsersRes.data?.users || [];
    const students = rawUsers
      .filter((u) => !adminIds.has(u.id))
      .map((u) => {
        const profile = profileMap.get(u.id) || null;
        const preferences = prefMap.get(u.id) || null;
        const isBanned = Boolean(u.banned_until && new Date(u.banned_until) > new Date());
        return {
          id: u.id,
          email: u.email,
          full_name: profile?.full_name || u.user_metadata?.full_name || 'Unfinished Registration',
          created_at: u.created_at,
          last_sign_in_at: u.last_sign_in_at,
          email_confirmed_at: u.email_confirmed_at,
          has_profile: Boolean(profile),
          is_verified: Boolean(profile?.is_verified),
          account_status: isBanned ? 'suspended' : profile?.account_status || 'active',
          profile,
          preferences
        };
      });

    return sendJson(res, 200, { students });
  }

  // PATCH /api/admin/students/:id - verify, unverify, suspend, reactivate
  const studentPatchMatch = urlPath.match(/^\/api\/admin\/students\/([0-9a-fA-F-]{36})$/);
  if (studentPatchMatch && method === 'PATCH') {
    const targetId = studentPatchMatch[1];
    if (targetId === admin.id) {
      return sendJson(res, 400, { error: 'Administrators cannot modify their own account status.' });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }

    const action = body.action;
    if (!['verify', 'unverify', 'suspend', 'reactivate'].includes(action)) {
      return sendJson(res, 400, { error: 'Invalid student action.' });
    }

    // Prevent modifying another admin
    const targetAdminCheck = await supabaseFetch(
      env.url,
      env.serviceRoleKey,
      `/rest/v1/admin_users?id=eq.${encodeURIComponent(targetId)}&select=id`
    );
    if (Array.isArray(targetAdminCheck.data) && targetAdminCheck.data.length > 0) {
      return sendJson(res, 403, { error: 'Cannot modify another administrator account.' });
    }

    if (action === 'verify' || action === 'unverify') {
      const isVerified = action === 'verify';
      const updateRes = await supabaseFetch(
        env.url,
        env.serviceRoleKey,
        `/rest/v1/profiles?id=eq.${encodeURIComponent(targetId)}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ is_verified: isVerified })
        }
      );
      if (!updateRes.ok) {
        return sendJson(res, 502, { error: 'Failed to update student verification status.' });
      }
      if (!Array.isArray(updateRes.data) || updateRes.data.length === 0) {
        return sendJson(res, 400, { error: 'Student must create a profile before verification.' });
      }
      await writeAdminLog(env, {
        adminId: admin.id,
        adminEmail: admin.email,
        action: isVerified ? 'Student Verified' : 'Student Verification Removed',
        targetType: 'student',
        targetId,
        details: `${isVerified ? 'Verified' : 'Unverified'} student ${updateRes.data[0].full_name}`
      });
      return sendJson(res, 200, { ok: true, profile: updateRes.data[0] });
    }

    if (action === 'suspend' || action === 'reactivate') {
      const suspending = action === 'suspend';
      const banDuration = suspending ? '876000h' : 'none';

      const authBanRes = await supabaseFetch(
        env.url,
        env.serviceRoleKey,
        `/auth/v1/admin/users/${encodeURIComponent(targetId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({ ban_duration: banDuration })
        }
      );

      if (!authBanRes.ok) {
        return sendJson(res, 502, { error: 'Failed to update auth suspension status.' });
      }

      const accountStatus = suspending ? 'suspended' : 'active';
      await supabaseFetch(
        env.url,
        env.serviceRoleKey,
        `/rest/v1/profiles?id=eq.${encodeURIComponent(targetId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ account_status: accountStatus })
        }
      );

      await writeAdminLog(env, {
        adminId: admin.id,
        adminEmail: admin.email,
        action: suspending ? 'Account Suspended' : 'Account Reactivated',
        targetType: 'student',
        targetId,
        details: `${suspending ? 'Suspended' : 'Reactivated'} user ${authBanRes.data?.email || targetId}`
      });

      return sendJson(res, 200, { ok: true, account_status: accountStatus });
    }
  }

  // DELETE /api/admin/students/:id - permanently delete user from auth.users (cascades to profile)
  if (studentPatchMatch && method === 'DELETE') {
    const targetId = studentPatchMatch[1];
    if (targetId === admin.id) {
      return sendJson(res, 400, { error: 'Administrators cannot delete their own account.' });
    }

    const targetAdminCheck = await supabaseFetch(
      env.url,
      env.serviceRoleKey,
      `/rest/v1/admin_users?id=eq.${encodeURIComponent(targetId)}&select=id`
    );
    if (Array.isArray(targetAdminCheck.data) && targetAdminCheck.data.length > 0) {
      return sendJson(res, 403, { error: 'Cannot delete another administrator account.' });
    }

    const delRes = await supabaseFetch(
      env.url,
      env.serviceRoleKey,
      `/auth/v1/admin/users/${encodeURIComponent(targetId)}`,
      { method: 'DELETE' }
    );

    if (!delRes.ok) {
      return sendJson(res, 502, { error: 'Failed to delete student account.' });
    }

    await writeAdminLog(env, {
      adminId: admin.id,
      adminEmail: admin.email,
      action: 'Student Account Deleted',
      targetType: 'student',
      targetId,
      details: `Permanently deleted student account ${targetId}`
    });

    return sendJson(res, 200, { ok: true });
  }

  // DELETE /api/admin/profiles/:id - remove only the roommate profile row
  const profileDelMatch = urlPath.match(/^\/api\/admin\/profiles\/([0-9a-fA-F-]{36})$/);
  if (profileDelMatch && method === 'DELETE') {
    const targetId = profileDelMatch[1];
    const delRes = await supabaseFetch(
      env.url,
      env.serviceRoleKey,
      `/rest/v1/profiles?id=eq.${encodeURIComponent(targetId)}`,
      {
        method: 'DELETE',
        headers: { Prefer: 'return=representation' }
      }
    );

    if (!delRes.ok) {
      return sendJson(res, 502, { error: 'Failed to delete roommate profile.' });
    }

    const deletedName = delRes.data?.[0]?.full_name || targetId;
    await writeAdminLog(env, {
      adminId: admin.id,
      adminEmail: admin.email,
      action: 'Profile Deleted',
      targetType: 'profile',
      targetId,
      details: `Removed roommate profile for ${deletedName}`
    });

    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { error: 'Admin API endpoint not found.' });
}

export async function handleRequest(req, res) {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath.startsWith('/api/admin')) {
    try {
      await handleAdminApi(req, res, urlPath);
    } catch (err) {
      console.error('[server] Admin API error:', err);
      sendJson(res, 500, { error: 'Internal server error.' });
    }
    return;
  }

  let safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  if (safePath === '/' || safePath === '\\') {
    safePath = '/index.html';
  }

  const filePath = path.join(ROOT_DIR, safePath);

  if (!filePath.startsWith(ROOT_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>404 - Page Not Found</h1><p><a href="/index.html">Return Home</a></p>');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(filePath).pipe(res);
  });
}

export const server = http.createServer(handleRequest);

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  server.listen(PORT, () => {
    console.log(`Roommate Finder server running at http://localhost:${PORT}`);
  });
}
