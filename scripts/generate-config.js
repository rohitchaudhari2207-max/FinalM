import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadDotEnv() {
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

loadDotEnv();

const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
const configPath = path.join(ROOT_DIR, 'js', 'config.js');

if (!supabaseUrl || !supabaseAnonKey) {
  console.log(
    '[generate-config] SUPABASE_URL or SUPABASE_ANON_KEY not set in environment; keeping existing js/config.js.'
  );
  process.exit(0);
}

const content = `/**
 * Supabase Project Configuration (Generated at build time from environment variables)
 *
 * SECURITY NOTE:
 * Never place your \`service_role\` key in frontend code. Only use the public \`anon\` key.
 */
export const SUPABASE_CONFIG = {
  url: ${JSON.stringify(supabaseUrl)},
  anonKey: ${JSON.stringify(supabaseAnonKey)}
};

export function isSupabaseConfigured() {
  const { url, anonKey } = SUPABASE_CONFIG;
  return (
    typeof url === 'string' &&
    url.startsWith('https://') &&
    !url.includes('YOUR_SUPABASE_URL') &&
    typeof anonKey === 'string' &&
    anonKey.length > 20 &&
    !anonKey.includes('YOUR_SUPABASE_ANON_KEY')
  );
}
`;

fs.writeFileSync(configPath, content, 'utf8');
console.log('[generate-config] Wrote js/config.js from environment variables.');
