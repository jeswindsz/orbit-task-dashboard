# Orbit — AI task dashboard

Turns a vague goal into milestones, tasks, subtasks and time estimates, then tracks progress as you tick things off.

Stack: vanilla JS frontend (no build step) · Express API · MySQL 8.

```
app/
├── public/          index.html · styles.css · app.js     ← the whole frontend
├── server.js        REST API + plan generation endpoint
├── schema.sql       MySQL tables, indexes and a progress view
├── package.json
└── .env.example
```

## Run it

```bash
# 1. database
mysql -u root -p < schema.sql

# 2. config
cp .env.example .env        # fill in your MySQL password

# 3. install and start
npm install
npm start                   # http://localhost:3000
```

Open the URL and the frontend talks to MySQL. The sidebar shows **MySQL connected** when the API is reachable.

**No MySQL handy?** Open `public/index.html` directly in a browser. The health check fails, the app switches to `localStorage`, seeds three example projects and every feature still works. That is the fallback mode, not a separate build.

## Plan generation

`POST /api/generate` calls Anthropic's API when `ANTHROPIC_API_KEY` is set in `.env`, asking for strict JSON and validating the shape before it reaches the UI.

Without a key the endpoint returns 501 and the frontend uses its own rule-based planner in `localPlan()` — it matches the wording of your answers against templates for software, study, writing, launch, events and habits, then spreads estimates and suggested dates across the time you said you have. You always get an editable plan; the key only makes it sharper.

## API

| Method | Path | Does |
|---|---|---|
| GET | `/api/health` | connection probe used by the frontend |
| GET | `/api/projects` | every project, fully nested |
| GET | `/api/projects/:id` | one project |
| POST | `/api/projects` | create from the nested object |
| PUT | `/api/projects/:id` | replace it (transactional rewrite of all children) |
| PATCH | `/api/subtasks/:id` | tick one subtask or change its estimate |
| DELETE | `/api/projects/:id` | delete, children cascade |
| POST | `/api/generate` | answers → plan JSON |

Writes go through one transaction and roll back together, so a half-saved plan is not possible. `PUT` deletes and rewrites the children of a project — simple and safe for single-user work. If you put this in front of several users, switch the hot paths (ticking a subtask, reordering) to the fine-grained `PATCH` route and add row-level auth.

## Data model

`projects → milestones → quests → subtasks`, plus `quest_deps` for "this task waits on that one" and `activity` for the history feed. Progress is never stored: it is counted from subtasks, so it cannot drift out of sync. The `project_progress` view does the same count in SQL if you want to report on it.

## What's in the UI

Dashboard with a card per project (completion ring, progress bar, current milestone, subtask counts, remaining time, deadline, priority, overdue badge, and View / Edit / Pause / Complete). Stat strip, a progress chart across all projects, and All / Active / Completed / Overdue filters. Smart alerts for overdue, near-deadline, behind-schedule and blocked work.

Seven-question setup flow with skippable steps → generated plan → a review screen where you rename anything, change any estimate and delete what you don't need before it hits the board.

Project page with milestones, expandable tasks, subtask checklists, estimated vs logged time, projected finish date, timeline, notes and activity log. Drag ⠿ to reorder milestones and tasks. Ticking a subtask rolls straight up into milestone and project progress, and finishing the last one completes the project.

Also: deadline calendar, archive with restore, `/` to search, `⌘K`/`Ctrl+K` command palette, undo on every completion, and a mobile layout where the sidebar becomes a bottom bar.

## Things left as exercises

Auth is stubbed at `USER_ID = 1`. Notifications are in-app toasts only — no push or email. Add `express-rate-limit` and a validation layer (zod, joi) before exposing `/api/generate` publicly, since it spends tokens.
