/* ============================================================
   AI Task Dashboard — API server
   Express + MySQL (mysql2/promise)

   Endpoints
     GET    /api/health            → { ok: true }
     GET    /api/projects          → every project, fully nested
     GET    /api/projects/:id      → one project, fully nested
     POST   /api/projects          → create (whole nested object)
     PUT    /api/projects/:id      → replace (whole nested object)
     PATCH  /api/subtasks/:id      → tick a subtask / change an estimate
     DELETE /api/projects/:id      → delete
     POST   /api/generate          → turn questionnaire answers into a plan
   ============================================================ */

const express = require("express");
const mysql = require("mysql2/promise");
const path = require("path");
require("dotenv").config();

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

const pool = mysql.createPool({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "task_dashboard",
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true
});

const USER_ID = 1; // swap for real auth when you add it

/* ---------- helpers ---------- */
const asDate = v => (v ? String(v).slice(0, 10) : null);

async function loadProjects(where = "", params = []) {
  const [projects] = await pool.query(
    `SELECT * FROM projects WHERE user_id = ? ${where} ORDER BY created_at DESC`, [USER_ID, ...params]);
  if (!projects.length) return [];

  const ids = projects.map(p => p.id);
  const [ms] = await pool.query(`SELECT * FROM milestones WHERE project_id IN (?) ORDER BY position`, [ids]);
  const msIds = ms.map(m => m.id);
  const [qs] = msIds.length
    ? await pool.query(`SELECT * FROM quests WHERE milestone_id IN (?) ORDER BY position`, [msIds]) : [[]];
  const qIds = qs.map(q => q.id);
  const [subs] = qIds.length
    ? await pool.query(`SELECT * FROM subtasks WHERE quest_id IN (?) ORDER BY position`, [qIds]) : [[]];
  const [deps] = qIds.length
    ? await pool.query(`SELECT * FROM quest_deps WHERE quest_id IN (?)`, [qIds]) : [[]];
  const [acts] = await pool.query(
    `SELECT * FROM activity WHERE project_id IN (?) ORDER BY ts DESC`, [ids]);

  const byQuest = {}, byMs = {}, byProj = {}, depsBy = {}, actBy = {};
  subs.forEach(s => (byQuest[s.quest_id] ||= []).push({
    id: s.id, title: s.title, estMin: s.est_minutes,
    actualMin: s.actual_minutes, done: !!s.is_done, doneAt: s.done_at
  }));
  deps.forEach(d => (depsBy[d.quest_id] ||= []).push(d.depends_on));
  qs.forEach(q => (byMs[q.milestone_id] ||= []).push({
    id: q.id, title: q.title, priority: q.priority, due: asDate(q.due_date),
    open: !!q.is_open, deps: depsBy[q.id] || [], subtasks: byQuest[q.id] || []
  }));
  ms.forEach(m => (byProj[m.project_id] ||= []).push({
    id: m.id, title: m.title, due: asDate(m.due_date), open: !!m.is_open, quests: byMs[m.id] || []
  }));
  acts.forEach(a => (actBy[a.project_id] ||= []).push({ ts: Number(a.ts), text: a.text }));

  return projects.map(p => ({
    id: p.id,
    name: p.name,
    description: p.description || "",
    goal: p.goal || "",
    status: p.status,
    priority: p.priority,
    deadline: asDate(p.deadline),
    hoursPerDay: Number(p.hours_per_day),
    notes: p.notes || "",
    createdAt: Number(p.created_at),
    milestones: byProj[p.id] || [],
    activity: actBy[p.id] || []
  }));
}

/** Write a whole nested project inside one transaction. */
async function writeProject(p, { replace }) {
  const cx = await pool.getConnection();
  try {
    await cx.beginTransaction();

    if (replace) {
      // children go with it (ON DELETE CASCADE), then we rewrite them
      await cx.query(`DELETE FROM milestones WHERE project_id = ?`, [p.id]);
      await cx.query(`DELETE FROM activity   WHERE project_id = ?`, [p.id]);
    }

    await cx.query(
      `INSERT INTO projects (id, user_id, name, description, goal, status, priority, deadline, hours_per_day, notes, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
         name=VALUES(name), description=VALUES(description), goal=VALUES(goal),
         status=VALUES(status), priority=VALUES(priority), deadline=VALUES(deadline),
         hours_per_day=VALUES(hours_per_day), notes=VALUES(notes)`,
      [p.id, USER_ID, p.name, p.description, p.goal, p.status, p.priority,
      p.deadline || null, p.hoursPerDay, p.notes, p.createdAt]);

    for (const [mi, m] of (p.milestones || []).entries()) {
      await cx.query(
        `INSERT INTO milestones (id, project_id, title, due_date, position, is_open) VALUES (?,?,?,?,?,?)`,
        [m.id, p.id, m.title, m.due || null, mi, m.open ? 1 : 0]);

      for (const [qi, q] of (m.quests || []).entries()) {
        await cx.query(
          `INSERT INTO quests (id, milestone_id, title, priority, due_date, position, is_open) VALUES (?,?,?,?,?,?,?)`,
          [q.id, m.id, q.title, q.priority || "medium", q.due || null, qi, q.open ? 1 : 0]);

        for (const [si, s] of (q.subtasks || []).entries()) {
          await cx.query(
            `INSERT INTO subtasks (id, quest_id, title, est_minutes, actual_minutes, is_done, done_at, position)
             VALUES (?,?,?,?,?,?,?,?)`,
            [s.id, q.id, s.title, s.estMin || 30, s.actualMin ?? null, s.done ? 1 : 0, s.doneAt || null, si]);
        }
      }
    }

    // dependencies last, so every quest row already exists
    for (const m of p.milestones || []) {
      for (const q of m.quests || []) {
        for (const d of q.deps || []) {
          await cx.query(`INSERT IGNORE INTO quest_deps (quest_id, depends_on) VALUES (?,?)`, [q.id, d]);
        }
      }
    }

    for (const a of (p.activity || []).slice(0, 60)) {
      await cx.query(`INSERT INTO activity (project_id, ts, text) VALUES (?,?,?)`, [p.id, a.ts, a.text]);
    }

    await cx.commit();
  } catch (e) {
    await cx.rollback();
    throw e;
  } finally {
    cx.release();
  }
}

/* ---------- routes ---------- */
app.get("/api/health", (_req, res) => res.json({ ok: true, db: process.env.DB_NAME || "task_dashboard" }));

app.get("/api/projects", async (_req, res) => {
  try { res.json(await loadProjects()); }
  catch (e) { console.error(e); res.status(500).json({ error: "Could not load projects" }); }
});

app.get("/api/projects/:id", async (req, res) => {
  try {
    const [p] = await loadProjects("AND id = ?", [req.params.id]);
    p ? res.json(p) : res.status(404).json({ error: "No project with that id" });
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not load the project" }); }
});

app.post("/api/projects", async (req, res) => {
  try { await writeProject(req.body, { replace: false }); res.status(201).json({ id: req.body.id }); }
  catch (e) { console.error(e); res.status(500).json({ error: "Could not save the project" }); }
});

app.put("/api/projects/:id", async (req, res) => {
  try { await writeProject({ ...req.body, id: req.params.id }, { replace: true }); res.json({ ok: true }); }
  catch (e) { console.error(e); res.status(500).json({ error: "Could not update the project" }); }
});

/** Fine-grained tick, if you prefer it over sending the whole project. */
app.patch("/api/subtasks/:id", async (req, res) => {
  const { done, estMin, actualMin, title } = req.body;
  try {
    await pool.query(
      `UPDATE subtasks SET
         is_done        = COALESCE(?, is_done),
         done_at        = CASE WHEN ? = 1 THEN ? WHEN ? = 0 THEN NULL ELSE done_at END,
         est_minutes    = COALESCE(?, est_minutes),
         actual_minutes = COALESCE(?, actual_minutes),
         title          = COALESCE(?, title)
       WHERE id = ?`,
      [done == null ? null : (done ? 1 : 0), done ? 1 : 0, Date.now(), done === false ? 0 : -1,
      estMin ?? null, actualMin ?? null, title ?? null, req.params.id]);
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not update the subtask" }); }
});

app.delete("/api/projects/:id", async (req, res) => {
  try { await pool.query(`DELETE FROM projects WHERE id = ? AND user_id = ?`, [req.params.id, USER_ID]); res.json({ ok: true }); }
  catch (e) { console.error(e); res.status(500).json({ error: "Could not delete the project" }); }
});

/* ---------- plan generation ----------
   Uses whichever key is set in .env — GEMINI_API_KEY (free, from
   aistudio.google.com) is tried first, then ANTHROPIC_API_KEY.
   With neither, this returns 501 and the frontend falls back to
   its own built-in planner, so the app keeps working either way. */
app.post("/api/generate", async (req, res) => {
  const geminiKey = process.env.GEMINI_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!geminiKey && !anthropicKey) return res.status(501).json({ error: "No model key configured" });

  const a = req.body || {};
  const prompt = `Turn this person's answers into a concrete project plan.

What they want to do: ${a.what || "(not given)"}
What the finished result looks like: ${a.result || "(not given)"}
Why they are doing it: ${a.why || "(not given)"}
Deadline: ${a.deadline || "(open ended)"}
Time available per day: ${a.hoursPerDay || 2} hours
Already finished: ${a.done || "nothing"}
Constraints: ${a.constraints || "none given"}

Return ONLY valid JSON, no markdown fence and no commentary, shaped exactly like:
{"name":"short project name","description":"one sentence","goal":"one sentence",
 "milestones":[{"title":"...","quests":[{"title":"...","priority":"low|medium|high|critical",
 "subtasks":[{"title":"concrete action","estMin":45}]}]}]}

Rules: 3 to 5 milestones. 1 to 3 quests per milestone. 2 to 5 subtasks per quest.
Every subtask is one concrete action someone can sit down and do, sized between 15 and 240 minutes.
Skip anything listed as already finished. Respect the stated constraints.`;

  try {
    let text;

    if (geminiKey) {
      const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", maxOutputTokens: 4000 }
          })
        });
      const data = await r.json();
      if (data.error) throw new Error(data.error.message || "Gemini request failed");
      text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("").trim();
    } else {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": anthropicKey,
          "anthropic-version": "2023-06-01"
        },
        body: JSON.stringify({
          model: process.env.MODEL || "claude-sonnet-5",
          max_tokens: 4000,
          messages: [{ role: "user", content: prompt }]
        })
      });
      const data = await r.json();
      if (data.error) throw new Error(data.error.message || "Anthropic request failed");
      text = (data.content || []).map(c => c.text || "").join("").trim();
    }

    const json = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    res.json(JSON.parse(json));
  } catch (e) {
    console.error("generate failed:", e.message);
    res.status(502).json({ error: "The model call failed" });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Orbit running on http://localhost:${PORT}`));