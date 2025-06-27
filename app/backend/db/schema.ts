import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const users = sqliteTable ("users",{
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const torrents = sqliteTable("torrents", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  infoHash: text("info_hash").notNull(),
  fileIndex: text("file_index").notNull(),
  fileName: text("file_name").notNull(),
  lastPosition: integer("last_position"),
  lastWatched: integer("last_watched"),
});

export const activeStreams = sqliteTable("active_streams", {
  userId: text("user_id").primaryKey().references(() => users.id),
  streamKey: text("stream_key").notNull(),
  startedAt: integer("started_at").notNull(),
});