import type { DB, Entry } from "./db";
export const tables: string[];
export function initial(login: string): Entry[];
export function validateBatch(
  s: { login: string },
  db: DB,
  batch: Entry[],
): void;
export function restoreBatch(s: { login: string }, db: DB): Entry[];
