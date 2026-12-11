import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { PortfolioState } from "@/types/asset";

let dbInstance: DatabaseSync | null = null;

function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dataDir = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = path.join(dataDir, "portfolio.db");
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS portfolios (
      user_id TEXT PRIMARY KEY,
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  dbInstance = db;
  return db;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export interface DbUser {
  id: string;
  username: string;
  createdAt: string;
}

export function createUser(
  username: string,
  password: string,
  initialState?: PortfolioState
): DbUser {
  const db = getDb();
  const normalized = username.trim();
  const id = `usr_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  db.prepare(
    "INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)"
  ).run(id, normalized, passwordHash, now);

  if (initialState) {
    db.prepare(
      "INSERT INTO portfolios (user_id, state_json, updated_at, version) VALUES (?, ?, ?, 1)"
    ).run(id, JSON.stringify(initialState), now);
  }

  return { id, username: normalized, createdAt: now };
}

export function authenticateUser(
  username: string,
  password: string
): DbUser | null {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT id, username, password_hash, created_at FROM users WHERE lower(username) = lower(?)"
    )
    .get(username.trim()) as
    | {
        id: string;
        username: string;
        password_hash: string;
        created_at: string;
      }
    | undefined;

  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return { id: row.id, username: row.username, createdAt: row.created_at };
}

export function findUserByUsername(username: string): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT id FROM users WHERE lower(username) = lower(?)")
    .get(username.trim());
  return Boolean(row);
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function createSession(userId: string): {
  token: string;
  expiresAt: number;
} {
  const db = getDb();
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const now = new Date().toISOString();

  // Clean up expired sessions lazily
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  db.prepare(
    "INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  ).run(token, userId, expiresAt, now);

  return { token, expiresAt };
}

export function getUserBySessionToken(token: string | undefined): DbUser | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token) as
    | {
        id: string;
        username: string;
        created_at: string;
        expires_at: number;
      }
    | undefined;

  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }
  return { id: row.id, username: row.username, createdAt: row.created_at };
}

export function deleteSession(token: string | undefined): void {
  if (!token) return;
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

export function getUserPortfolio(userId: string): {
  state: PortfolioState | null;
  updatedAt: string | null;
  version: number;
} {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT state_json, updated_at, version FROM portfolios WHERE user_id = ?"
    )
    .get(userId) as
    | { state_json: string; updated_at: string; version: number }
    | undefined;

  if (!row) {
    return { state: null, updatedAt: null, version: 0 };
  }
  try {
    return {
      state: JSON.parse(row.state_json) as PortfolioState,
      updatedAt: row.updated_at,
      version: row.version,
    };
  } catch {
    return { state: null, updatedAt: null, version: 0 };
  }
}

export function saveUserPortfolio(
  userId: string,
  state: PortfolioState
): { updatedAt: string; version: number } {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = db
    .prepare("SELECT version FROM portfolios WHERE user_id = ?")
    .get(userId) as { version: number } | undefined;

  const nextVersion = (existing?.version ?? 0) + 1;
  const json = JSON.stringify(state);

  if (existing) {
    db.prepare(
      "UPDATE portfolios SET state_json = ?, updated_at = ?, version = ? WHERE user_id = ?"
    ).run(json, now, nextVersion, userId);
  } else {
    db.prepare(
      "INSERT INTO portfolios (user_id, state_json, updated_at, version) VALUES (?, ?, ?, 1)"
    ).run(userId, json, now);
  }

  return { updatedAt: now, version: nextVersion };
}
