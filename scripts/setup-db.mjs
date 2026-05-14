import Database from "better-sqlite3";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { mkdirSync } from "node:fs";

function sqlitePathFromUrl(url) {
  const value = url || "file:./dev.db";
  if (!value.startsWith("file:")) {
    throw new Error("This project is configured for SQLite. DATABASE_URL must start with file:");
  }

  const filePath = value.replace(/^file:/, "");
  return isAbsolute(filePath) ? filePath : resolve(process.cwd(), filePath);
}

const dbPath = sqlitePathFromUrl(process.env.DATABASE_URL);
mkdirSync(dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS User (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  passwordHash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'MEMBER',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS Project (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  ownerId TEXT NOT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT Project_ownerId_fkey FOREIGN KEY (ownerId) REFERENCES User (id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS ProjectMember (
  id TEXT PRIMARY KEY NOT NULL,
  projectId TEXT NOT NULL,
  userId TEXT NOT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ProjectMember_projectId_fkey FOREIGN KEY (projectId) REFERENCES Project (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT ProjectMember_userId_fkey FOREIGN KEY (userId) REFERENCES User (id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS Task (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'TODO',
  dueDate DATETIME,
  projectId TEXT NOT NULL,
  assigneeId TEXT,
  creatorId TEXT NOT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT Task_projectId_fkey FOREIGN KEY (projectId) REFERENCES Project (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT Task_assigneeId_fkey FOREIGN KEY (assigneeId) REFERENCES User (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT Task_creatorId_fkey FOREIGN KEY (creatorId) REFERENCES User (id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS ProjectMember_projectId_userId_key ON ProjectMember(projectId, userId);
CREATE INDEX IF NOT EXISTS Project_ownerId_idx ON Project(ownerId);
CREATE INDEX IF NOT EXISTS ProjectMember_userId_idx ON ProjectMember(userId);
CREATE INDEX IF NOT EXISTS Task_projectId_idx ON Task(projectId);
CREATE INDEX IF NOT EXISTS Task_assigneeId_idx ON Task(assigneeId);
CREATE INDEX IF NOT EXISTS Task_status_idx ON Task(status);
`);

db.close();
console.log(`SQLite database is ready at ${join(".", dbPath.replace(process.cwd(), ""))}`);
