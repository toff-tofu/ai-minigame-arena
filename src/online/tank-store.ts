import pg from "pg";
import { fresh, type Action, type Kit, type Profile } from "../game/tanks.ts";

export type Result = {
  id: string;
  opponent: string;
  arena: string;
  outcome: "win" | "loss" | "draw";
  reason: string;
  time: number;
};
export async function tankStore(database?: string) {
  const pool = database ? new pg.Pool({ connectionString: database, max: 3 }) : undefined;
  pool?.on("error", (e) => console.error("Tank database connection error", e.code));
  await pool?.query(`CREATE TABLE IF NOT EXISTS tank_profiles (
    owner text PRIMARY KEY, kit jsonb NOT NULL, learned jsonb NOT NULL DEFAULT '[]',
    xp integer NOT NULL DEFAULT 0, wins integer NOT NULL DEFAULT 0, losses integer NOT NULL DEFAULT 0, draws integer NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS tank_results (owner text NOT NULL, id text NOT NULL, result jsonb NOT NULL, PRIMARY KEY(owner,id));`);
  const memory = new Map<string, Profile>(),
    results = new Map<string, Map<string, Result>>();
  async function get(owner: string): Promise<Profile> {
    if (pool) {
      await pool.query("INSERT INTO tank_profiles(owner,kit) VALUES($1,$2) ON CONFLICT DO NOTHING", [
        owner,
        JSON.stringify(fresh().kit),
      ]);
      return (
        await pool.query("SELECT kit, learned, xp, wins, losses, draws FROM tank_profiles WHERE owner=$1", [
          owner,
        ])
      ).rows[0];
    }
    if (!memory.has(owner)) memory.set(owner, fresh());
    return structuredClone(memory.get(owner)!);
  }
  return {
    get,
    async fit(owner: string, kit: Kit) {
      if (pool)
        await pool.query("UPDATE tank_profiles SET kit=$2 WHERE owner=$1", [owner, JSON.stringify(kit)]);
      else memory.get(owner)!.kit = [...kit];
    },
    async learn(owner: string, action: Action) {
      if (pool)
        await pool.query(
          "UPDATE tank_profiles SET learned=learned || $2::jsonb WHERE owner=$1 AND NOT learned @> $2::jsonb",
          [owner, JSON.stringify([action])],
        );
      else if (!memory.get(owner)!.learned.includes(action)) memory.get(owner)!.learned.push(action);
    },
    async score(owner: string, r: Result) {
      if (pool)
        await pool.query(
          `WITH receipt AS (INSERT INTO tank_results VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING owner)
      UPDATE tank_profiles SET xp=xp+1, wins=wins+$4, losses=losses+$5, draws=draws+$6 WHERE owner IN (SELECT owner FROM receipt)`,
          [
            owner,
            r.id,
            JSON.stringify(r),
            Number(r.outcome === "win"),
            Number(r.outcome === "loss"),
            Number(r.outcome === "draw"),
          ],
        );
      else {
        if (!results.has(owner)) results.set(owner, new Map());
        if (results.get(owner)!.has(r.id)) return;
        results.get(owner)!.set(r.id, r);
        const p = memory.get(owner)!;
        p.xp++;
        p[r.outcome === "win" ? "wins" : r.outcome === "loss" ? "losses" : "draws"]++;
      }
    },
    async history(owner: string): Promise<Result[]> {
      if (pool)
        return (
          await pool.query(
            "SELECT result FROM tank_results WHERE owner=$1 ORDER BY (result->>'time')::bigint DESC LIMIT 30",
            [owner],
          )
        ).rows.map((r) => r.result);
      return [...(results.get(owner)?.values() ?? [])].reverse().slice(0, 30);
    },
  };
}
