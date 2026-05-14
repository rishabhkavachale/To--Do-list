# Team Task Manager

A full-stack Next.js app for the assessment brief: authentication, project/team management, task assignment, status tracking, overdue visibility, REST APIs, SQLite persistence, and role-based access control.

## Stack

- Next.js App Router
- React and TypeScript
- Prisma ORM
- SQLite with `better-sqlite3`
- Signed HTTP-only cookie sessions
- Railway-ready deployment config

## Features

- Signup and login
- First registered user becomes an admin automatically
- Admin/member roles
- Project creation with team members
- Task creation, assignment, due dates, and status updates
- Dashboard metrics for projects, tasks, completed work, and overdue work
- REST API routes under `/api`
- SQLite schema with relationships and cascade rules

## Local Setup

```bash
npm install
npm run db:push
npm run dev
```

Open `http://localhost:3000`.

## Environment

```bash
DATABASE_URL="file:./dev.db"
SESSION_SECRET="use-a-long-random-secret"
APP_URL="http://localhost:3000"
```

Copy `.env.example` to `.env` locally. In production, set these variables in the hosting dashboard or container runtime instead of committing secrets.

## API Overview

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/users`
- `GET /api/projects`
- `POST /api/projects`
- `GET /api/projects/:id`
- `PATCH /api/projects/:id`
- `DELETE /api/projects/:id`
- `POST /api/projects/:id/members`
- `DELETE /api/projects/:id/members`
- `POST /api/projects/:id/tasks`
- `PATCH /api/tasks/:id`
- `DELETE /api/tasks/:id`

## Railway Deployment

1. Push this repo to GitHub.
2. Create a new Railway project from the GitHub repo.
3. Add environment variables:
   - `DATABASE_URL=file:./dev.db` or `file:/data/app.db` when using a mounted volume
   - `SESSION_SECRET=<long random secret, 32+ characters>`
   - `APP_URL=<your live URL>`
4. Deploy. Railway uses `railway.json` to run Prisma generation, push the SQLite schema, and start the app.

For persistent production data on Railway, attach a volume and point `DATABASE_URL` to a file path inside that mounted volume.

`npm run db:push` uses Prisma first and falls back to `scripts/setup-db.mjs` if the Prisma schema engine fails on the host environment.

## Docker Deployment

Build the image:

```bash
docker build -t team-task-manager .
```

Run with real deployment credentials:

```bash
docker run -p 3000:3000 \
  -v team-task-manager-data:/data \
  -e DATABASE_URL="file:/data/app.db" \
  -e SESSION_SECRET="replace-with-a-real-32-character-minimum-secret" \
  -e APP_URL="https://your-domain.com" \
  team-task-manager
```

The container creates the SQLite schema on startup and stores the database in `/data/app.db`.
