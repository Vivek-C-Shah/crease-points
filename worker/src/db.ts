// Thin helpers over D1. Each request gets a Db; statements run one by one, or atomically with batch().
export type Row = Record<string, unknown>;

export class Db {
  constructor(private d1: D1Database) {}

  stmt(sql: string, ...args: unknown[]): D1PreparedStatement {
    return this.d1.prepare(sql).bind(...args.map((a) => (a === undefined ? null : typeof a === "boolean" ? Number(a) : a)));
  }

  async all<T = Row>(sql: string, ...args: unknown[]): Promise<T[]> {
    return (await this.stmt(sql, ...args).all<T>()).results;
  }

  async first<T = Row>(sql: string, ...args: unknown[]): Promise<T | null> {
    return await this.stmt(sql, ...args).first<T>();
  }

  async run(sql: string, ...args: unknown[]): Promise<D1Result> {
    return await this.stmt(sql, ...args).run();
  }

  async batch(stmts: D1PreparedStatement[]): Promise<void> {
    if (stmts.length) await this.d1.batch(stmts);
  }
}

export const nowIso = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();
export const parseJson = <T>(v: unknown, d: T): T => {
  if (typeof v !== "string" || !v) return d;
  try {
    return JSON.parse(v) as T;
  } catch {
    return d;
  }
};
/** "?, ?, ?" for an IN (...) list. */
export const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ");
