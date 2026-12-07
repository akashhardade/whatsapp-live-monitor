import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "../src/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sqlPath = path.join(__dirname, "..", "sql", "schema.sql");
const sql = fs.readFileSync(sqlPath, "utf8");

await pool.query(sql);
console.log("Migrated", sqlPath);
await pool.end();
