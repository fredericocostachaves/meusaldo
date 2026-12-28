import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL ?? "postgres://user:pass@localhost/db";

export const sql = neon(url);
