import { connectAccounts } from "../online/accounts.ts";
import { connectBotSaves, handleBotSave } from "../online/bot-saves.ts";
import { createRooms } from "../online/rooms.ts";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";

import { tankArena, guestOwner } from "../online/tank-arena.ts";
import { tankStore } from "../online/tank-store.ts";

const routes = new Map([
  ["/", ["./tank.html", "text/html"]],
  ["/ui/tank.css", ["./tank.css", "text/css"]],
  ["/ui/tank.ts", ["./tank.ts", "text/javascript"]],
  ["/game/tanks.ts", ["../game/tanks.ts", "text/javascript"]],
  ["/ui/style.css", ["./style.css", "text/css"]],
  ["/ui/skill-worker.ts", ["./skill-worker.ts", "text/javascript"]],
  ["/ui/viewer.ts", ["./viewer.ts", "text/javascript"]],
  ["/game/catalog.ts", ["../game/catalog.ts", "text/javascript"]],
  ["/ai/progression.ts", ["../ai/progression.ts", "text/javascript"]],
  ["/ai/game-policy.ts", ["../ai/game-policy.ts", "text/javascript"]],
  ["/game/duel.ts", ["../game/duel.ts", "text/javascript"]],
  ["/game/stacking.ts", ["../game/stacking.ts", "text/javascript"]],
  ["/ai/coaching.ts", ["../ai/coaching.ts", "text/javascript"]],
  ["/ai/baselines.ts", ["../ai/baselines.ts", "text/javascript"]],
]);

const saves = process.env.DATABASE_URL ? await connectBotSaves(process.env.DATABASE_URL) : undefined;
const accounts = await connectAccounts();
const tanks = tankArena(await tankStore(process.env.DATABASE_URL));
setInterval(tanks.tick, 250).unref();
const rooms = createRooms(undefined, accounts?.saveReplay);
const server = createServer(async (request, response) => {
  const path = request.url?.split("?")[0] ?? "";
  if (path.startsWith("/api/") || path.startsWith("/auth/")) {
    try {
      if (path.startsWith("/api/tank/")) {
        const send = (status: number, data: unknown) => {
          response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
          response.end(JSON.stringify(data));
        };
        const expectedOrigin = process.env.APP_ORIGIN
          ? new URL(process.env.APP_ORIGIN).origin
          : "http://" + request.headers.host;
        if (
          request.method !== "POST" ||
          (request.headers.origin &&
            request.headers.origin !== expectedOrigin &&
            !(request.headers.origin === "https://" + request.headers.host && !process.env.APP_ORIGIN))
        )
          return send(403, { error: "Invalid request origin." });
        const key = request.headers["x-tank-session"];
        if (typeof key !== "string" || !/^[a-f0-9-]{36}$/.test(key))
          return send(400, { error: "Missing pilot session." });
        let raw = "";
        for await (const chunk of request.iterator({ destroyOnReturn: false })) {
          raw += chunk.toString();
          if (raw.length > 2048) return send(400, { error: "Request too large." });
        }
        let body;
        try {
          body = JSON.parse(raw || "{}");
        } catch {
          return send(400, { error: "Invalid request." });
        }
        const profile = await accounts?.roomProfile(request);
        try {
          const data = await tanks.command(
            profile ? "account:" + profile.owner : guestOwner(key),
            profile?.username || (profile ? "Pilot" : "Guest"),
            path.slice(10),
            body ?? {},
          );
          return send(200, data);
        } catch (error) {
          return send(400, {
            error:
              error instanceof Error && !(error as any).code
                ? error.message
                : "Could not save the update. Try again.",
          });
        }
      } else if (path.startsWith("/api/account") || path.startsWith("/auth/")) {
        if (accounts) await accounts.handle(request, response, path);
        else {
          response.writeHead(path === "/api/account" && request.method === "GET" ? 200 : 503, {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          });
          response.end(JSON.stringify({ enabled: false, error: "Google sign-in is not configured." }));
        }
      } else if (path.startsWith("/api/bot-saves")) {
        await handleBotSave(request, response, path, saves);
      } else {
        const profile = request.method === "POST" ? await accounts?.roomProfile(request) : undefined;
        await rooms.handle(request, response, path, profile?.owner, profile?.username);
      }
    } catch (error) {
      console.error(error);
      if (!response.headersSent) {
        response.writeHead(500, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        response.end(JSON.stringify({ error: "Server request failed. Try again." }));
      } else {
        response.end();
      }
    }
    return;
  }
  const route = routes.get(path);
  if (request.method !== "GET" || !route) {
    response.writeHead(404).end();
    return;
  }
  try {
    const source = await readFile(new URL(route[0], import.meta.url), "utf8");
    const body = path.endsWith(".ts") ? stripTypeScriptTypes(source) : source;
    response.writeHead(200, { "Content-Type": `${route[1]}; charset=utf-8` });
    response.end(body);
  } catch (error) {
    console.error(error);
    response.writeHead(500).end();
  }
});

const port = Number(process.env.PORT ?? 4173);
const host = process.env.HOST ?? (process.env.PORT ? "0.0.0.0" : "127.0.0.1");
server.listen(port, host, () => {
  const address = server.address();
  if (address && typeof address !== "string")
    console.log(`Arena listening on http://${host}:${address.port}`);
});
