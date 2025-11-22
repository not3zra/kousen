// @ts-ignore
import Database from "bun:sqlite";

const db = new Database("torrent-app.sqlite");

// Users Table
db.run(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL
  );
`);

// Torrents Table
db.run(`
  CREATE TABLE IF NOT EXISTS torrents (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    info_hash TEXT NOT NULL,
    file_index TEXT NOT NULL,
    file_name TEXT NOT NULL,
    last_position INTEGER,
    last_watched INTEGER,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

// Active Streams Table
db.run(`
  CREATE TABLE IF NOT EXISTS active_streams (
    user_id TEXT PRIMARY KEY,
    stream_key TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

console.log("SQLite tables created");
