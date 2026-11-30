import fs from 'node:fs';
import process from 'node:process';

const SESSION_FILE = 'session.json';

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} di .env`);
  return value;
}

// Jendela jam WIB dalam menit sejak 00:00; kedua batas ikut (07:00 masih masuk).
const WINDOWS = { masuk: [6 * 60, 7 * 60], pulang: [15 * 60 + 30, 18 * 60] };
const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const ACTION = (() => {
  const [hour, minute] = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date()).split(':').map(Number);
  const now = hour * 60 + minute;
  const action = Object.keys(WINDOWS).find((name) => WINDOWS[name][0] <= now && now <= WINDOWS[name][1]);
  if (!action) {
    const ranges = Object.entries(WINDOWS).map(([name, [from, to]]) => `${name} ${clock(from)}–${clock(to)}`);
    console.error(`Sekarang ${clock(now)} WIB, di luar jam presensi (${ranges.join(', ')})`);
    process.exit(1);
  }
  console.log(`Sekarang ${clock(now)} WIB → presensi ${action}`);
  return action;
})();

const {
  origin: ORIGIN,
  username: USERNAME,
  password: PASSWORD,
  latitude: LATITUDE,
  longitude: LONGITUDE,
  authBase: AUTH_BASE,
  ipUrl: IP_URL,
} = (() => {
  try {
    const origin = new URL(required('PUSAKA_LOGIN_URL')).origin;
    const latitude = Number(required('PUSAKA_LATITUDE'));
    const longitude = Number(required('PUSAKA_LONGITUDE'));
    if (!Number.isFinite(latitude) || Math.abs(latitude) > 90) {
      throw new Error('PUSAKA_LATITUDE harus angka antara -90 dan 90');
    }
    if (!Number.isFinite(longitude) || Math.abs(longitude) > 180) {
      throw new Error('PUSAKA_LONGITUDE harus angka antara -180 dan 180');
    }
    return {
      origin,
      username: required('PUSAKA_USERNAME'),
      password: required('PUSAKA_PASSWORD'),
      latitude,
      longitude,
      authBase: process.env.PUSAKA_AUTH_URL?.trim() || 'https://pusaka-auth.kemenag.go.id/',
      ipUrl: process.env.PUSAKA_IP_URL?.trim() || 'https://my-ip-pusaka.kemenag.go.id',
    };
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
})();

const MONTHS = {
  Januari: 1, Februari: 2, Maret: 3, April: 4, Mei: 5, Juni: 6,
  Juli: 7, Agustus: 8, September: 9, Oktober: 10, November: 11, Desember: 12,
};

class Cookies {
  constructor(entries = []) {
    this.map = new Map(entries.map(({ name, value }) => [name, value]));
  }

  static load() {
    if (!fs.existsSync(SESSION_FILE)) return new Cookies();
    try {
      return new Cookies(JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8')).cookies);
    } catch {
      return new Cookies();
    }
  }

  header() {
    return [...this.map].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  absorb(response) {
    for (const raw of response.headers.getSetCookie?.() ?? []) {
      const [pair, ...attributes] = raw.split(';');
      const separator = pair.indexOf('=');
      const name = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1).trim();
      const expired = attributes.some((attribute) => {
        const match = attribute.trim().match(/^expires=(.+)$/i);
        return match && Date.parse(match[1]) < Date.now();
      });
      if (value && !expired) this.map.set(name, value);
      else this.map.delete(name);
    }
  }

  save() {
    const cookies = [...this.map].map(([name, value]) => ({ name, value }));
    fs.writeFileSync(SESSION_FILE, JSON.stringify({ cookies }, null, 2));
  }
}

const cookies = Cookies.load();

async function request(url, options = {}) {
  const headers = { accept: 'application/json', ...options.headers };
  const cookie = cookies.header();
  if (cookie) headers.cookie = cookie;
  const response = await fetch(url, { ...options, headers, redirect: 'manual' });
  cookies.absorb(response);
  return response;
}

async function readSession() {
  const response = await request(`${ORIGIN}/api/auth/session`);
  if (!response.ok) throw new Error(`Gagal membaca sesi (HTTP ${response.status})`);
  const session = await response.json();
  return session?.user && session?.token ? session : null;
}

async function login() {
  const csrfResponse = await request(`${ORIGIN}/api/auth/csrf`);
  const { csrfToken } = await csrfResponse.json();

  const response = await request(`${ORIGIN}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-auth-return-redirect': '1',
      origin: ORIGIN,
      referer: `${ORIGIN}/login`,
    },
    body: new URLSearchParams({
      csrfToken,
      email: USERNAME,
      password: PASSWORD,
      callbackUrl: `${ORIGIN}/profile`,
      json: 'true',
    }),
  });
  const result = await response.json().catch(() => null);

  const session = await readSession();
  if (!session) {
    const rejected = result?.url?.includes('error=');
    throw new Error(rejected ? 'Login gagal: username/password ditolak' : 'Login gagal: sesi tidak terbentuk');
  }
  cookies.save();
  console.log('Login berhasil');
  return session;
}

async function ensureSession() {
  const session = await readSession();
  if (session && Date.parse(session.expired_at ?? 0) > Date.now()) return session;
  return login();
}

function jakartaToday() {
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date()).split('-').map(Number);
  return { year, month, day };
}

function isToday(tgl, today) {
  const parts = tgl?.split(', ')[1]?.split(' ');
  if (!parts || parts.length !== 3) return false;
  return Number(parts[0]) === today.day
    && MONTHS[parts[1]] === today.month
    && Number(parts[2]) === today.year;
}

const hasTime = (value) => value != null && value !== '-' && String(value).trim() !== '';

async function readHistory(token, today) {
  const url = new URL('presensi/api/riwayat-presensi', AUTH_BASE);
  url.searchParams.set('bulan', String(today.month));
  url.searchParams.set('tahun', String(today.year));

  const response = await fetch(url, {
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${token}`,
      'x-requested-with': 'XMLHttpRequest',
    },
  });
  const body = await response.json().catch(() => null);
  if (response.status === 404) return []; // bulan tanpa riwayat
  if (!response.ok || body?.status !== true || !Array.isArray(body.data)) {
    throw new Error(body?.message ?? `Gagal mengambil riwayat presensi (HTTP ${response.status})`);
  }
  return body.data;
}

// null = boleh POST; string = alasan berhenti tanpa POST.
function skipReason(action, entry) {
  const masuk = entry && hasTime(entry.jam_msk);
  if (action === 'masuk') return masuk ? 'Anda sudah absen masuk' : null;

  if (!masuk) throw new Error('Belum presensi masuk hari ini, presensi pulang dibatalkan');
  return hasTime(entry.jam_plg) ? 'Anda sudah absen pulang' : null;
}

async function presensi(session, action) {
  const today = jakartaToday();
  const history = await readHistory(session.token, today);
  const skip = skipReason(action, history.find((row) => isToday(row.tgl, today)));
  if (skip) {
    console.log(skip);
    return 'already';
  }

  const ipResponse = await fetch(IP_URL).catch(() => null);
  const clientIp = ipResponse?.ok ? (await ipResponse.text()).trim() : '';
  const response = await fetch(new URL('presensi/api/post-presensi', AUTH_BASE), {
    method: 'POST',
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${session.token}`,
      'content-type': 'application/json',
      'x-requested-with': 'XMLHttpRequest',
      origin: ORIGIN,
      referer: `${ORIGIN}/profile/presence`,
    },
    body: JSON.stringify({
      client_ip: clientIp,
      user_latitude: String(LATITUDE),
      user_longitude: String(LONGITUDE),
      presence_action: action === 'masuk' ? 'in' : 'out',
    }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`Presensi ${action} gagal${body?.message ? `: ${body.message}` : ` (HTTP ${response.status})`}`);
  }

  const saved = await readHistory(session.token, today)
    .then((rows) => rows.find((row) => isToday(row.tgl, today)))
    .catch(() => null);
  const jam = action === 'masuk' ? saved?.jam_msk : saved?.jam_plg;
  console.log(hasTime(jam) ? `Presensi ${action} berhasil, ${jam}` : `Presensi ${action} berhasil`);
  return 'done';
}

async function logout() {
  const csrfResponse = await request(`${ORIGIN}/api/auth/csrf`);
  const { csrfToken } = await csrfResponse.json();

  await request(`${ORIGIN}/api/auth/signout`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-auth-return-redirect': '1',
      origin: ORIGIN,
      referer: `${ORIGIN}/profile`,
    },
    body: new URLSearchParams({
      csrfToken,
      callbackUrl: `${ORIGIN}/login`,
      json: 'true',
    }),
  });

  if (await readSession()) {
    throw new Error('Logout gagal: sesi masih aktif');
  }
  fs.rmSync(SESSION_FILE, { force: true });
  console.log('Logout berhasil');
}

try {
  const session = await ensureSession();
  if (await presensi(session, ACTION) === 'done') {
    await logout();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
