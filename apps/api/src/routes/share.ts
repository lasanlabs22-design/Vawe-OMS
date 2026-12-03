import { Hono } from "hono";
import { getDb } from "@vawe/db";
import { fail } from "../lib/http";
import { readShareToken, toShare } from "../lib/share";
import type { AppEnv } from "../types";
import { loadOrderDetail } from "./orders";

/** Public, no session: an order's DWG details for whoever holds its signed share link. */
export const shareRoutes = new Hono<AppEnv>();

shareRoutes.get("/orders/:token", async (c) => {
  const id = readShareToken(c.req.param("token"));
  const detail = id && (await loadOrderDetail(await getDb(), id));
  if (!detail) fail(404, "This link is not valid");
  return c.json(toShare(detail));
});
