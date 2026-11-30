import { games } from "../game/catalog.ts";
import { isTrainingPoints, trainTier } from "../ai/progression.ts";
import { validateReplay, type Replay } from "../game/replays.ts";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import pg from "pg";
import { isWeights, starter } from "../ai/coaching.ts";

const trainingEpoch = "2026-11-29-reset";
const token = () => randomBytes(32).toString("base64url");
const hash = (value: string) => createHash("sha256").update(value).digest("base64url");
const secretPattern = /^[\w-]{43}$/;
export function parseUsername(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const name = value.trim();
  if (!/^[A-Za-z][A-Za-z0-9_]{2,19}$/.test(name) || /^(guest|player[0-9]*|admin|moderator|system)$/i.test(name)) return;
  return name;
}

const lifetime = 30 * 24 * 60 * 60;

function cookie(request: IncomingMessage, name: string) {
  return request.headers.cookie?.split("; ").find((part) => part.startsWith(name + "="))?.slice(name.length + 1);
}

function json(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

export async function connectAccounts() {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, APP_ORIGIN,
    DATABASE_URL: database } = process.env;
  if (!clientId || !clientSecret || !APP_ORIGIN || !database) return;
  const origin = new URL(APP_ORIGIN);
  if (origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "127.0.0.1")) {
    throw Error("APP_ORIGIN must use HTTPS, except on 127.0.0.1.");
  }
  const secure = origin.protocol === "https:" ? "; Secure" : "";
  const callback = new URL("/auth/google/callback", origin).href;
  const pool = new pg.Pool({ connectionString: database, connectionTimeoutMillis: 5000, max: 4 });
  pool.on("error", (error) => console.error("Account database connection error", error.code));
  await pool.query(`
    CREATE TABLE IF NOT EXISTS arena_accounts (
      google_sub text PRIMARY KEY,
      weights jsonb,
      version integer NOT NULL DEFAULT 0
    );
    ALTER TABLE arena_accounts ADD COLUMN IF NOT EXISTS training_points integer NOT NULL DEFAULT 0;
    ALTER TABLE arena_accounts ADD COLUMN IF NOT EXISTS username text;
    CREATE UNIQUE INDEX IF NOT EXISTS arena_accounts_username ON arena_accounts (lower(username));
    CREATE TABLE IF NOT EXISTS arena_training_receipts (
      google_sub text NOT NULL REFERENCES arena_accounts(google_sub),
      id text NOT NULL,
      PRIMARY KEY (google_sub, id)
    );
    CREATE TABLE IF NOT EXISTS arena_sessions (
      digest text PRIMARY KEY,
      google_sub text NOT NULL REFERENCES arena_accounts(google_sub),
      expires_at timestamptz NOT NULL
    );
    CREATE TABLE IF NOT EXISTS arena_replays (
      google_sub text NOT NULL REFERENCES arena_accounts(google_sub),
      id text NOT NULL,
      replay jsonb NOT NULL,
      outcome jsonb NOT NULL,
      saved_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (google_sub, id)
    );
    CREATE INDEX IF NOT EXISTS arena_replays_recent ON arena_replays (google_sub, saved_at DESC, id DESC);
  `);
  // The marker and reset commit together, including when two instances start concurrently.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS arena_training_resets (id text PRIMARY KEY);
  `);
  await pool.query(`
    WITH reset AS (
      INSERT INTO arena_training_resets (id) VALUES ($1)
      ON CONFLICT DO NOTHING RETURNING id
    )
    UPDATE arena_accounts SET weights = '[0,0]'::jsonb, version = version + 1
    WHERE EXISTS (SELECT 1 FROM reset)
  `, [trainingEpoch]);
  function setCookie(name: string, value: string, maxAge: number) {
    return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
  }
  function redirect(response: ServerResponse, location: string, cookies: string[] = []) {
    response.writeHead(303, { Location: location, "Set-Cookie": cookies, "Cache-Control":"no-store" });
    response.end();
  }
  async function account(request: IncomingMessage) {
    const session = cookie(request, "arena_session");
    if (!session || !secretPattern.test(session)) return;
    const { rows } = await pool.query(
      `SELECT a.google_sub, a.weights, a.version, a.training_points, a.username FROM arena_accounts a JOIN arena_sessions s
      ON a.google_sub = s.google_sub WHERE s.digest = $1 AND s.expires_at > now()`, [hash(session)],
    );
    return rows[0];
  }

  async function saveReplay(owner: string, replay: Replay, outcome: "draw" | 0 | 1) {
    await pool.query(
      "INSERT INTO arena_replays (google_sub, id, replay, outcome) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
      [owner, replay.id, JSON.stringify(replay), JSON.stringify(outcome)],
    );
  }

  async function handle(request: IncomingMessage, response: ServerResponse, path: string) {
    if (path === "/auth/google" && request.method === "GET") {
      const state = token();
      const verifier = token();
      const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      url.search = new URLSearchParams({
        client_id: clientId, redirect_uri: callback, response_type: "code", scope: "openid",
        state, code_challenge: hash(verifier), code_challenge_method: "S256",
      }).toString();
      return redirect(response, url.href, [setCookie("arena_oauth", state + "." + verifier, 600)]);
    }
    if (path === "/auth/google/callback" && request.method === "GET") {
      const url = new URL(request.url!, origin);
      const state = url.searchParams.get("state");
      const code = url.searchParams.get("code");
      const [expected, verifier] = (cookie(request, "arena_oauth") ?? "").split(".");
      const expired = setCookie("arena_oauth", "", 0);
      if (!state || !code || !secretPattern.test(state) || !secretPattern.test(expected) ||
          !verifier || !secretPattern.test(verifier) ||
          !timingSafeEqual(Buffer.from(state), Buffer.from(expected))) {
        return redirect(response, "/?signin=failed", [expired]);
      }
      const exchange = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST", signal: AbortSignal.timeout(8000), body: new URLSearchParams({
          code, client_id: clientId, client_secret: clientSecret, redirect_uri: callback,
          grant_type: "authorization_code", code_verifier: verifier,
        }),
      });
      if (!exchange.ok) return redirect(response, "/?signin=failed", [expired]);
      const { access_token: accessToken } = await exchange.json();
      const info = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8000),
      });
      if (!info.ok) return redirect(response, "/?signin=failed", [expired]);
      const { sub } = await info.json();
      if (typeof sub !== "string" || !sub) return redirect(response, "/?signin=failed", [expired]);
      const session = token();
      const previous = cookie(request, "arena_session");
      if (previous && secretPattern.test(previous)) {
        await pool.query("DELETE FROM arena_sessions WHERE digest = $1", [hash(previous)]);
      }
      await pool.query("DELETE FROM arena_sessions WHERE expires_at <= now()");
      await pool.query("INSERT INTO arena_accounts (google_sub) VALUES ($1) ON CONFLICT DO NOTHING", [sub]);
      await pool.query("INSERT INTO arena_sessions VALUES ($1, $2, now() + interval '30 days')", [hash(session), sub]);
      return redirect(response, "/", [expired, setCookie("arena_session", session, lifetime)]);
    }

    if (path === "/api/account" && request.method === "GET") {
      const row = await account(request);
      return json(response, 200, { enabled: true, signedIn: Boolean(row), username: row?.username, weights: row?.weights, version: row?.version, points: row?.training_points, account: row ? hash(trainingEpoch + ":" + row.google_sub) : undefined });
    }
    if (path === "/api/account/username" && request.method === "PUT" && request.headers.origin === origin.origin) {
      const row = await account(request);
      if (!row) return json(response, 401, { error: "Sign in to set a username." });
      let raw = "";
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        raw += chunk.toString();
        if (raw.length > 256) return json(response, 400, { error: "Invalid username." });
      }
      let username;
      try { username = parseUsername(JSON.parse(raw).username); } catch {}
      if (!username) return json(response, 400, { error: "Choose 3–20 letters, numbers, or underscores, starting with a letter." });
      try {
        await pool.query("UPDATE arena_accounts SET username = $1 WHERE google_sub = $2", [username, row.google_sub]);
      } catch (error) {
        if ((error as { code?: string }).code === "23505") return json(response, 409, { error: "That username is taken." });
        throw error;
      }
      return json(response, 200, { username });
    }
    if (path === "/api/account/replays" && request.method === "GET") {
      const row = await account(request);
      if (!row) return json(response, 401, { error: "Sign in to open match history." });
      const rawOffset = new URL(request.url!, origin).searchParams.get("offset") ?? "0";
      const offset = Number(rawOffset);
      if (!Number.isSafeInteger(offset) || offset < 0) return json(response, 400, { error: "Invalid history page." });
      const { rows } = await pool.query(
        "SELECT id, replay, outcome, saved_at FROM arena_replays WHERE google_sub = $1 ORDER BY saved_at DESC, id DESC LIMIT 21 OFFSET $2",
        [row.google_sub, offset],
      );
      return json(response, 200, { items: rows.slice(0, 20), more: rows.length > 20 });
    }

    if (path === "/api/account/replays" && request.method === "POST" && request.headers.origin === origin.origin) {
      const row = await account(request);
      if (!row) return json(response, 401, { error: "Sign in to save a replay." });
      let raw = "";
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        raw += chunk.toString();
        if (raw.length > 4096) return json(response, 400, { error: "Invalid replay." });
      }
      let payload;
      try { payload = JSON.parse(raw); } catch { return json(response, 400, { error: "Invalid replay." }); }
      const result = validateReplay(payload);
      if (!result) return json(response, 400, { error: "Only valid, completed games can be saved." });
      if (result.replay.mode === "online" || result.replay.seat !== 0) {
        return json(response, 400, { error: "Online results are saved by the battle server." });
      }
      await saveReplay(row.google_sub, result.replay, result.outcome);
      return json(response, 200, { saved: true });
    }

    if (path === "/api/account/logout" && request.method === "POST" && request.headers.origin === origin.origin) {
      const session = cookie(request, "arena_session");
      if (session && secretPattern.test(session)) {
        await pool.query("DELETE FROM arena_sessions WHERE digest = $1", [hash(session)]);
      }
      response.setHeader("Set-Cookie", setCookie("arena_session", "", 0));
      return json(response, 200, { signedIn: false });
    }
    if (path === "/api/account/training" && request.method === "POST" && request.headers.origin === origin.origin) {
      const row = await account(request);
      if (!row) return json(response, 401, { error: "Sign in to sync training." });
      let raw = "";
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        raw += chunk.toString();
        if (raw.length > 4096) return json(response, 400, { error: "Invalid training update." });
      }
      let body;
      try { body = JSON.parse(raw); } catch { return json(response, 400, { error: "Invalid training update." }); }
      if (!body || body.account !== hash(trainingEpoch + ":" + row.google_sub)) {
        return json(response, 409, { error: "The signed-in account changed." });
      }
      if (typeof body.id !== "string" || !/^[a-f0-9-]{36}$|^online-[A-F0-9]{12}-[01]$/.test(body.id) ||
          !["initialize", "game"].includes(body.kind)) {
        return json(response, 400, { error: "Invalid training update." });
      }
      if (body.kind === "initialize" && (!isWeights(body.weights) || !isTrainingPoints(body.points ?? 0))) {
        return json(response, 400, { error: "Invalid initial training." });
      }

      const verified = body.kind === "game" ? validateReplay({ ...body,
        id: "00000000-0000-0000-0000-000000000000", mode: "training" }) : undefined;
      if (body.kind === "game" && (!verified || verified.replay.game === "stacking")) {
        return json(response, 400, { error: "Training requires a completed game." });
      }

      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const { rows: [saved] } = await client.query(
          "SELECT weights, version, training_points FROM arena_accounts WHERE google_sub = $1 FOR UPDATE", [row.google_sub],
        );
        const receipt = await client.query(`INSERT INTO arena_training_receipts VALUES ($1, $2)
          ON CONFLICT DO NOTHING RETURNING id`, [row.google_sub, body.id]);
        let weights = isWeights(saved.weights) ? saved.weights : starter;
        let version = saved.version;
        let points = saved.training_points;
        if (receipt.rowCount) {
          if (body.kind === "initialize" && saved.weights == null) { weights = body.weights; points = body.points ?? 0; }
          else if (verified && verified.replay.game !== "stacking") {
            const { game, seed, moves, seat } = verified.replay;
            const rules = games[game];
            const positions = [rules.start(seed)];
            for (const move of moves) positions.push(rules.apply(positions.at(-1)!, move));
            ({ weights, points } = trainTier(game, positions, moves, seat, weights, points));
          }
          const result = await client.query(`UPDATE arena_accounts SET weights = $1, training_points = $3, version = version + 1
            WHERE google_sub = $2 RETURNING version`, [JSON.stringify(weights), row.google_sub, points]);
          version = result.rows[0].version;
        }
        await client.query("COMMIT");
        return json(response, 200, { weights, version, points });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }

    return json(response, 404, { error: "Unknown account action." });
  }
  return { handle, saveReplay, async roomProfile(request: IncomingMessage): Promise<{ owner: string; username?: string } | undefined> {
    if (request.headers.origin !== origin.origin) return;
    const row = await account(request);
    if (row) return { owner: row.google_sub, username: row.username ?? undefined };
  } };
}
