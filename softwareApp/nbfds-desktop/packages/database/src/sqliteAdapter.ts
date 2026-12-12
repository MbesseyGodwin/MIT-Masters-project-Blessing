import fs from "fs";
import path from "path";
import initSqlJs, { Database as SqlJsDatabase, SqlJsStatic } from "sql.js";

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

function resolveWasmPath(): string | undefined {
  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const candidates = [
    resPath ? path.join(resPath, "sql-wasm.wasm") : "",
    path.resolve(__dirname, "..", "..", "..", "node_modules", "sql.js", "dist", "sql-wasm.wasm"),
    path.resolve(process.cwd(), "node_modules", "sql.js", "dist", "sql-wasm.wasm"),
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    const wasmFile = resolveWasmPath();
    sqlJsPromise = initSqlJs(wasmFile ? { locateFile: () => wasmFile } : undefined);
  }
  return sqlJsPromise;
}

export class SqliteAdapter {
  private db: SqlJsDatabase;
  private filePath: string;
  private persistTimer: NodeJS.Timeout | null = null;

  private constructor(db: SqlJsDatabase, filePath: string) {
    this.db = db;
    this.filePath = filePath;
  }

  public static async open(filePath: string): Promise<SqliteAdapter> {
    const SQL = await getSqlJs();
    if (filePath !== ":memory:") {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      if (fs.existsSync(filePath)) {
        const buf = fs.readFileSync(filePath);
        return new SqliteAdapter(new SQL.Database(buf), filePath);
      }
    }
    return new SqliteAdapter(new SQL.Database(), filePath);
  }

  public saveToDisk(): void {
    if (this.filePath === ":memory:") return;
    const data = this.db.export();
    fs.writeFileSync(this.filePath, Buffer.from(data));
  }

  private scheduleSave(): void {
    if (this.filePath === ":memory:") return;
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.saveToDisk();
    }, 50);
  }

  public exec(sql: string): void {
    this.db.run(sql);
    this.saveToDisk();
  }

  public prepare(sql: string) {
    return {
      run: (...params: unknown[]): { lastInsertRowid: number } => {
        const stmt = this.db.prepare(sql);
        try {
          stmt.bind(params.map((p) => (p === undefined ? null : p)) as (string | number | null | Uint8Array)[]);
          stmt.step();
        } finally {
          stmt.free();
        }
        const rowIdRes = this.db.exec("SELECT last_insert_rowid() as id");
        const lastId = rowIdRes.length > 0 ? Number(rowIdRes[0].values[0][0]) : 0;
        this.scheduleSave();
        return { lastInsertRowid: lastId };
      },
      get: (...params: unknown[]): Record<string, unknown> | undefined => {
        const stmt = this.db.prepare(sql);
        try {
          stmt.bind(params.map((p) => (p === undefined ? null : p)) as (string | number | null | Uint8Array)[]);
          if (stmt.step()) {
            return stmt.getAsObject() as Record<string, unknown>;
          }
          return undefined;
        } finally {
          stmt.free();
        }
      },
      all: (...params: unknown[]): Array<Record<string, unknown>> => {
        const stmt = this.db.prepare(sql);
        const rows: Array<Record<string, unknown>> = [];
        try {
          stmt.bind(params.map((p) => (p === undefined ? null : p)) as (string | number | null | Uint8Array)[]);
          while (stmt.step()) {
            rows.push(stmt.getAsObject() as Record<string, unknown>);
          }
          return rows;
        } finally {
          stmt.free();
        }
      },
    };
  }

  public close(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.saveToDisk();
    this.db.close();
  }
}
