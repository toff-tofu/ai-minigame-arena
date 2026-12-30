import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, APP_ORIGIN, RENDER_EXTERNAL_URL } = process.env;
// Render provides the service's public onrender.com URL. APP_ORIGIN overrides it for a custom domain.
const publicOrigin = APP_ORIGIN || RENDER_EXTERNAL_URL;
const origin = clientId && clientSecret && publicOrigin ? new URL(publicOrigin) : null;
const secure = origin?.protocol === 'https:';
if (origin && !secure && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) {
  throw new Error('Google sign-in requires HTTPS outside localhost.');
}

const callback = origin && new URL('/auth/google/callback', origin).href;
const oauthCookie = secure ? '__Host-relay_oauth' : 'relay_oauth';
const sessionCookie = secure ? '__Host-relay_session' : 'relay_session';
const lifetime = 30 * 24 * 60 * 60;
// Accounts whose verified Google email earns boosted XP, and by how much.
const XP_BOOSTS = { 'hfanggamedev@gmail.com': 20 };
// Who may open the player counts: SKIRRY_OWNER_EMAIL, or several with commas.
// Their session carries a mark made from the email, never the email itself.
const ownerMark = (email) => createHmac('sha256', clientSecret).update('relay-owner:' + email).digest('base64url');
const ownerMarks = origin ? (process.env.SKIRRY_OWNER_EMAIL ?? '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean).map(ownerMark) : [];
const token = () => randomBytes(32).toString('base64url');
const digest = (value) => createHash('sha256').update(value).digest('base64url');
const signature = (value) => createHmac('sha256', clientSecret).update('relay-session:' + value).digest('base64url');

function equal(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function cookie(req, name) {
  return req.headers.cookie?.split(/;\s*/).find((part) => part.startsWith(name + '='))?.slice(name.length + 1) ?? '';
}

function setCookie(name, value, age) {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;
}

function redirect(res, location, cookies) {
  res.writeHead(303, { Location: location, 'Set-Cookie': cookies, 'Cache-Control': 'no-store' }).end();
}

export function accountSession(req) {
  if (!origin) return null;
  const session = /^([\w-]{43})\.(\d{10,13})(?:\.x(\d{1,3}))?(\.max)?(?:\.o([\w-]{43}))?\.([\w-]{43})$/.exec(cookie(req, sessionCookie));
  if (!session) return null;
  // Verify older cookies as signed so their owners can still use their accounts.
  const [, id, expires, boost, retiredGrant = '', owner, mac] = session;
  const signed = id + '.' + expires + (boost ? '.x' + boost : '') + retiredGrant + (owner ? '.o' + owner : '');
  if (Number(expires) <= Date.now() || !equal(mac, signature(signed))) return null;
  return { id: 'google-' + id, signedInAt: Number(expires) - lifetime * 1000, xpBoost: boost ? Number(boost) : 1, owner: ownerMarks.includes(owner) };
}

export const isOwner = (req) => accountSession(req)?.owner === true;

export function accountId(req) {
  return accountSession(req)?.id ?? null;
}

export function onlineAccount(req) {
  return origin && req.headers.origin === origin.origin ? accountId(req) : null;
}

export async function handleAccount(req, res, url, accountUsername, hasUsername = () => false) {
  const path = url.pathname;
  if (path === '/api/account' && req.method === 'GET') {
    const session = accountSession(req);
    const account = session?.id ?? null;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      .end(JSON.stringify({
        enabled: Boolean(origin), signedIn: Boolean(account), account,
        username: account ? accountUsername(account) : null,
        usernameSet: Boolean(account && hasUsername(account)),
        xpBoost: session?.xpBoost ?? 1,
        ...(session?.owner && { owner: true }),
      }));
    return true;
  }
  if (!origin) return false;

  if (path === '/auth/google' && req.method === 'GET') {
    const state = token();
    const verifier = token();
    const google = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    google.search = new URLSearchParams({
      client_id: clientId, redirect_uri: callback, response_type: 'code', scope: 'openid email',
      state, code_challenge: digest(verifier), code_challenge_method: 'S256',
    }).toString();
    redirect(res, google.href, [setCookie(oauthCookie, state + '.' + verifier, 600)]);
    return true;
  }

  if (path === '/auth/google/callback' && req.method === 'GET') {
    const expired = setCookie(oauthCookie, '', 0);
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state') ?? '';
    const flow = /^([\w-]{43})\.([\w-]{43})$/.exec(cookie(req, oauthCookie));
    try {
      if (!code || !flow || !equal(state, flow[1])) throw new Error('Invalid sign-in response');
      const exchange = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', signal: AbortSignal.timeout(8000), body: new URLSearchParams({
          code, client_id: clientId, client_secret: clientSecret, redirect_uri: callback,
          grant_type: 'authorization_code', code_verifier: flow[2],
        }),
      });
      if (!exchange.ok) throw new Error('Token exchange failed');
      const { access_token: accessToken } = await exchange.json();
      if (typeof accessToken !== 'string' || !accessToken) throw new Error('Missing access token');
      const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: 'Bearer ' + accessToken }, signal: AbortSignal.timeout(8000),
      });
      if (!info.ok) throw new Error('Could not look up account');
      const { sub, email, email_verified: verified } = await info.json();
      if (typeof sub !== 'string' || !sub) throw new Error('Missing account identifier');
      const known = verified === true && typeof email === 'string' ? email.toLowerCase() : '';
      const boost = XP_BOOSTS[known];
      const session = digest('relay-google:' + sub) + '.' + (Date.now() + lifetime * 1000) + (boost ? '.x' + boost : '')
        + (known && ownerMarks.includes(ownerMark(known)) ? '.o' + ownerMark(known) : '');
      redirect(res, new URL('/', origin).href, [expired, setCookie(sessionCookie, session + '.' + signature(session), lifetime)]);
    } catch {
      redirect(res, new URL('/?signin=failed', origin).href, [expired]);
    }
    return true;
  }

  if (path === '/api/account/logout' && req.method === 'POST') {
    if (req.headers.origin !== origin.origin) res.writeHead(403).end();
    else res.writeHead(204, { 'Set-Cookie': setCookie(sessionCookie, '', 0), 'Cache-Control': 'no-store' }).end();
    return true;
  }
  return false;
}
