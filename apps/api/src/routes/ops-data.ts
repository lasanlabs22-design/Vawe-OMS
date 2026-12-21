import { Hono } from "hono";
import { getDb } from "@vawe/db";
import { PERMISSION_KEYS } from "@vawe/shared";
import { logActivity } from "../lib/activity";
import { clientIp, fail } from "../lib/http";
import { dataSummary, loadSampleData, removeAllData, removeSampleData, type InternalFetch } from "../lib/sample-data";
import { requireSession } from "../middleware/auth";
import type { AppEnv } from "../types";

// Ops → Data: load or remove sample data, or remove all data to start fresh. Admins only (ops).
// `fetch` reaches the API's own routes, which the sample data is created through.
export function opsDataRoutes(fetch: InternalFetch) {
  const r = new Hono<AppEnv>();
  for (const path of ["/data", "/data/*"]) r.use(path, requireSession("ops"));

  r.get("/data", async (c) => c.json(await dataSummary(await getDb())));

  r.post("/data/sample", async (c) => {
    const me = c.get("user");
    if (!PERMISSION_KEYS.every((k) => me.permissions[k] === "edit")) {
      fail(403, "Loading sample data needs edit access to every module. Give yourself full access under People first.");
    }
    const db = await getDb();
    if (Object.values((await dataSummary(db)).sample).some((n) => n > 0)) fail(409, "Sample data is already loaded. Remove it first to load it again.");
    try {
      await loadSampleData(db, me.id, fetch);
    } catch (err) {
      console.error(err);
      fail(500, `${(err as Error).message} What was created so far is still sample data, and Remove sample data takes it out.`);
    }
    const summary = await dataSummary(db);
    await logActivity(db, { action: "data.sample_loaded", actorId: me.id, meta: summary.sample, ip: clientIp(c) });
    return c.json(summary);
  });

  r.delete("/data/sample", async (c) => {
    const db = await getDb();
    const before = await dataSummary(db);
    await removeSampleData(db);
    await logActivity(db, { action: "data.sample_removed", actorId: c.get("user").id, meta: before.sample, ip: clientIp(c) });
    return c.json(await dataSummary(db));
  });

  r.post("/data/wipe", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { confirm?: unknown };
    if (body.confirm !== "DELETE") fail(400, 'Type DELETE to confirm', { field: "confirm" });
    const db = await getDb();
    const before = await dataSummary(db);
    await removeAllData(db);
    await logActivity(db, { action: "data.wiped", actorId: c.get("user").id, meta: before.all, ip: clientIp(c) });
    return c.json(await dataSummary(db));
  });

  return r;
}
