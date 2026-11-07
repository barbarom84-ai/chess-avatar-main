/**
 * Apply game_reviews DDL via the Supabase SQL HTTP endpoint when available.
 * Falls back to printing SQL if the endpoint rejects the request.
 *
 * Usage: npx tsx scripts/ensure-game-reviews-table.ts
 */
import { config } from "dotenv";
import { readFileSync } from "fs";
import { resolve } from "path";

config({ path: ".env.local" });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const sql = readFileSync(
  resolve("supabase/migrations/20261107120000_game_reviews_update_policy.sql"),
  "utf8"
);

async function main() {
  if (!url || !serviceKey) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }

  // Supabase SQL API (pg-meta) — present on hosted projects for service role in some setups.
  const endpoints = [
    `${url}/pg/query`,
    `${url}/rest/v1/rpc/exec_sql`,
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query: sql }),
      });
      const text = await res.text();
      console.log(endpoint, res.status, text.slice(0, 300));
      if (res.ok) {
        console.log("Applied migration via", endpoint);
        return;
      }
    } catch (e) {
      console.log(endpoint, "error", e);
    }
  }

  console.log(
    "\nCould not apply DDL automatically. Run this SQL in the Supabase SQL Editor:\n"
  );
  console.log(sql);
}

main();
