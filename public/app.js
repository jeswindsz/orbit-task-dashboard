/* ============================================================
   AI Task Dashboard — frontend
   Works in two modes:
     api    → talks to the Express + MySQL backend
     local  → falls back to localStorage (demo / offline)
   ============================================================ */

const API = (window.API_BASE || "") + "/api";

/* ---------- tiny helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const esc = (s = "") => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const DAY = 86400000;

const todayISO = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => new Date(new Date(d).getTime() + n * DAY);
const iso = d => new Date(d).toISOString().slice(0, 10);

function fmtDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
function fmtShort(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
function fmtDur(min) {
  min = Math.round(min || 0);
  if (min <= 0) return "0m";
  if (min < 60) return min + "m";
  const h = Math.floor(min / 60), m = min % 60;
  if (h < 24) return m ? `${h}h ${m}m` : `${h}h`;
  const d = Math.floor(h / 8), rh = h % 8; // 8h working day
  return rh ? `${d}d ${rh}h` : `${d}d`;
}
function daysLeft(deadline) {
  if (!deadline) return null;
  return Math.ceil((new Date(deadline + "T23:59:59") - new Date()) / DAY);
}
function relTime(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86400) return Math.floor(s / 3600) + "h ago";
  if (s < 604800) return Math.floor(s / 86400) + "d ago";
  return new Date(ts).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

const ICONS = {
  grid: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z"/>',
  cal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
  box: '<path d="M3 7h18v13H3zM3 3h18v4H3zM10 12h4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: '<path d="M6 4l14 8-14 8z"/>',
  pause: '<path d="M7 4h4v16H7zM13 4h4v16h-4z"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  trash: '<path d="M4 7h16M9 7V5h6v2M6 7l1 14h10l1-14"/>',
  edit: '<path d="M4 20h4L20 8l-4-4L4 16z"/>',
  eye: '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
  flag: '<path d="M5 22V3h14l-3 5 3 5H5"/>',
  undo: '<path d="M3 10h11a5 5 0 0 1 0 10h-4M3 10l5-5M3 10l5 5"/>'
};
const icon = (n, size = 17) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ""}</svg>`;

/* ============================================================
   STORE
   ============================================================ */
const store = {
  mode: "local",
  projects: [],

  async init() {
    try {
      if (window.DEMO_LOCAL_ONLY) throw 0;
      const r = await fetch(API + "/health", { cache: "no-store" });
      if (!r.ok) throw 0;
      this.mode = "api";
      this.projects = await (await fetch(API + "/projects")).json();
    } catch {
      this.mode = "local";
      const raw = localStorage.getItem("atd.projects");
      this.projects = raw ? JSON.parse(raw) : seedProjects();
      this.flushLocal();
    }
  },

  flushLocal() {
    try { localStorage.setItem("atd.projects", JSON.stringify(this.projects)); } catch {}
  },

  _timers: {},
  save(p) {
    if (this.mode === "local") return this.flushLocal();
    clearTimeout(this._timers[p.id]);
    this._timers[p.id] = setTimeout(() => {
      fetch(`${API}/projects/${p.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p)
      }).catch(() => toast("Could not reach the server. Changes are kept in this tab.", "red"));
    }, 400);
  },

  async create(p) {
    this.projects.unshift(p);
    if (this.mode === "local") this.flushLocal();
    else await fetch(API + "/projects", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p)
    }).catch(() => toast("Saved locally — the server is not reachable.", "red"));
  },

  async remove(id) {
    this.projects = this.projects.filter(p => p.id !== id);
    if (this.mode === "local") this.flushLocal();
    else await fetch(`${API}/projects/${id}`, { method: "DELETE" }).catch(() => {});
  },

  get(id) { return this.projects.find(p => p.id === id); }
};

/* ============================================================
   PROGRESS MATH
   ============================================================ */
function allSubs(p) {
  return p.milestones.flatMap(m => m.quests.flatMap(q => q.subtasks));
}
function stats(p) {
  const subs = allSubs(p);
  const done = subs.filter(s => s.done);
  const remainMin = subs.filter(s => !s.done).reduce((a, s) => a + (s.estMin || 0), 0);
  const spentMin = done.reduce((a, s) => a + (s.actualMin ?? s.estMin ?? 0), 0);
  const estMin = subs.reduce((a, s) => a + (s.estMin || 0), 0);
  const pct = subs.length ? Math.round((done.length / subs.length) * 100) : 0;
  const perDay = (p.hoursPerDay || 2) * 60;
  const eta = remainMin > 0 ? iso(addDays(new Date(), Math.ceil(remainMin / perDay))) : todayISO();
  const dl = daysLeft(p.deadline);
  return {
    total: subs.length, done: done.length, remain: subs.length - done.length,
    pct, remainMin, spentMin, estMin, eta,
    daysLeft: dl,
    overdue: p.status !== "completed" && dl !== null && dl < 0,
    behind: p.status === "active" && p.deadline && remainMin > 0 && new Date(eta) > new Date(p.deadline)
  };
}
function msStats(m) {
  const subs = m.quests.flatMap(q => q.subtasks);
  const done = subs.filter(s => s.done).length;
  return { total: subs.length, done, pct: subs.length ? Math.round((done / subs.length) * 100) : 0 };
}
function questStats(q) {
  const done = q.subtasks.filter(s => s.done).length;
  return { total: q.subtasks.length, done, pct: q.subtasks.length ? Math.round((done / q.subtasks.length) * 100) : 0 };
}
function currentMilestone(p) {
  return p.milestones.find(m => msStats(m).pct < 100) || p.milestones[p.milestones.length - 1];
}
function isBlocked(p, quest) {
  if (!quest.deps || !quest.deps.length) return false;
  const all = p.milestones.flatMap(m => m.quests);
  return quest.deps.some(id => {
    const dep = all.find(q => q.id === id);
    return dep && questStats(dep).pct < 100;
  });
}
function logEvent(p, text) {
  p.activity.unshift({ ts: Date.now(), text });
  p.activity = p.activity.slice(0, 60);
}

/* ============================================================
   PLAN GENERATION
   Tries the backend (real model call). Falls back to a local
   rule-based planner so the app always produces a plan.
   ============================================================ */
const TEMPLATES = [
  {
    key: "software",
    match: /\b(app|website|web|site|software|platform|dashboard|api|saas|game|extension|bot|portfolio|mobile)\b/i,
    milestones: [
      ["Scope and design", [
        ["Define what ships first", [["Write the one-line problem statement", 20], ["List must-have vs nice-to-have features", 40], ["Cut the list down to a first version", 25]]],
        ["Sketch the interface", [["Map the main screens and flows", 60], ["Draft a wireframe for each screen", 90], ["Pick colours, type and spacing", 45]]]
      ]],
      ["Foundation", [
        ["Set up the project", [["Create the repo and project skeleton", 30], ["Add linting, formatting and scripts", 30], ["Set up deploys to a staging URL", 60]]],
        ["Data and models", [["Design the data model", 60], ["Write the schema and migrations", 75], ["Seed realistic test data", 40]]]
      ]],
      ["Build the core", [
        ["Core screens", [["Build the main list/overview screen", 180], ["Build the detail screen", 150], ["Wire up create and edit flows", 120]]],
        ["Business logic", [["Implement the key calculations", 120], ["Handle empty, loading and error states", 90], ["Add input validation", 60]]]
      ]],
      ["Polish and launch", [
        ["Quality pass", [["Test on mobile and tablet widths", 60], ["Fix the top ten rough edges", 120], ["Check keyboard and screen-reader basics", 45]]],
        ["Ship it", [["Write the README and setup notes", 45], ["Deploy to production", 60], ["Share it and collect first feedback", 30]]]
      ]]
    ]
  },
  {
    key: "learning",
    match: /\b(learn|study|course|exam|certification|revise|revision|prepare for|tutorial|practice|language|gate|neet|jee|upsc)\b/i,
    milestones: [
      ["Get oriented", [
        ["Map the syllabus", [["List every topic you need to cover", 40], ["Mark what you already know", 25], ["Rank topics by weight and difficulty", 30]]],
        ["Pick your materials", [["Choose one main source to follow", 30], ["Set up notes and a practice log", 25]]]
      ]],
      ["Core concepts", [
        ["First pass through the basics", [["Study the foundational topics", 240], ["Write summary notes for each", 120], ["Do 20 warm-up problems", 90]]],
        ["Fill the gaps", [["Re-read the topics you scored worst on", 120], ["Explain each weak topic out loud", 60]]]
      ]],
      ["Advanced work", [
        ["Harder material", [["Work through the advanced topics", 300], ["Build a formula/reference sheet", 60], ["Solve 30 mixed problems", 150]]],
        ["Spaced review", [["Review week 1 notes", 45], ["Review week 2 notes", 45]]]
      ]],
      ["Test readiness", [
        ["Mock runs", [["Take a full timed mock test", 180], ["Review every mistake in detail", 90], ["Take a second timed mock", 180]]],
        ["Final week", [["Skim all summary notes", 90], ["Rest and set up the exam day plan", 30]]]
      ]]
    ]
  },
  {
    key: "writing",
    match: /\b(write|writing|book|novel|thesis|paper|blog|article|essay|report|newsletter|script|documentation)\b/i,
    milestones: [
      ["Find the shape", [
        ["Decide the angle", [["Write the core argument in one sentence", 25], ["List who it is for and what they get", 25]]],
        ["Outline", [["Draft a section-by-section outline", 60], ["Note the evidence needed per section", 45]]]
      ]],
      ["Research", [
        ["Gather material", [["Collect sources and references", 120], ["Take structured notes per source", 150], ["Mark the gaps still to fill", 30]]]
      ]],
      ["Draft", [
        ["Write it through", [["Draft the opening", 90], ["Draft the middle sections", 300], ["Draft the conclusion", 60]]],
        ["Fill the holes", [["Add the missing evidence", 90], ["Check every fact and citation", 75]]]
      ]],
      ["Revise and publish", [
        ["Edit", [["Structural edit — cut and reorder", 120], ["Line edit for clarity", 120], ["Proofread the final pass", 60]]],
        ["Publish", [["Format for the target medium", 45], ["Publish and share", 30]]]
      ]]
    ]
  },
  {
    key: "launch",
    match: /\b(launch|business|startup|product|marketing|campaign|sell|store|shop|freelance|client|brand|revenue)\b/i,
    milestones: [
      ["Validate", [
        ["Understand the customer", [["Write down who has this problem", 30], ["Talk to five potential customers", 150], ["Summarise what you heard", 45]]],
        ["Check the market", [["Study three competitors", 90], ["Decide your positioning", 45]]]
      ]],
      ["Build the offer", [
        ["Define what you sell", [["Write the offer and pricing", 60], ["List what is included and excluded", 30]]],
        ["Assets", [["Write the landing page copy", 90], ["Build the landing page", 150], ["Set up payments or signup", 60]]]
      ]],
      ["Go to market", [
        ["Channels", [["Pick two channels to focus on", 30], ["Prepare a two-week content plan", 90], ["Write the launch announcement", 60]]],
        ["Launch", [["Publish everywhere on launch day", 60], ["Reply to every comment and question", 90]]]
      ]],
      ["Learn and iterate", [
        ["Measure", [["Set up basic analytics", 45], ["Review the first-week numbers", 45], ["Interview three early users", 90]]],
        ["Improve", [["Ship the top requested fix", 120]]]
      ]]
    ]
  },
  {
    key: "event",
    match: /\b(event|trip|travel|wedding|party|conference|meetup|move|relocat|renovat|holiday|vacation)\b/i,
    milestones: [
      ["Decide the basics", [
        ["Lock the essentials", [["Fix the date and the headcount", 30], ["Set the budget ceiling", 30], ["Choose the place", 90]]]
      ]],
      ["Bookings", [
        ["Reserve everything", [["Book the venue or tickets", 60], ["Arrange transport", 45], ["Confirm accommodation", 45]]],
        ["Suppliers", [["Shortlist and contact suppliers", 90], ["Confirm quotes in writing", 45]]]
      ]],
      ["Preparation", [
        ["Logistics", [["Build the hour-by-hour schedule", 60], ["Write the packing or setup list", 30], ["Share details with everyone involved", 30]]],
        ["Contingency", [["Note what could go wrong and the backup", 30]]]
      ]],
      ["The day and after", [
        ["Run it", [["Do a final confirmation round", 30], ["Run the day", 480]]],
        ["Wrap up", [["Settle payments", 30], ["Write down what to do differently", 20]]]
      ]]
    ]
  },
  {
    key: "habit",
    match: /\b(fitness|gym|workout|run|marathon|diet|health|habit|meditat|sleep|routine|weight)\b/i,
    milestones: [
      ["Baseline", [
        ["Know your starting point", [["Record current numbers", 20], ["Book a check-up if needed", 30], ["Define the one metric that matters", 20]]]
      ]],
      ["Build the routine", [
        ["Design the plan", [["Write the weekly schedule", 45], ["Prepare the space and equipment", 60]]],
        ["Week one and two", [["Complete week one sessions", 300], ["Complete week two sessions", 300], ["Log how each session felt", 30]]]
      ]],
      ["Make it stick", [
        ["Consistency block", [["Complete weeks three and four", 600], ["Review and adjust the plan", 45]]]
      ]],
      ["Progress check", [
        ["Measure again", [["Re-record your numbers", 20], ["Compare against the baseline", 25], ["Set the next target", 25]]]
      ]]
    ]
  }
];

const GENERIC = {
  key: "generic",
  milestones: [
    ["Clarify", [
      ["Define the outcome", [["Write down what finished looks like", 25], ["List the constraints you must work within", 25], ["Note what is explicitly out of scope", 20]]]
    ]],
    ["Prepare", [
      ["Gather what you need", [["List the tools, people and material required", 30], ["Collect or request everything missing", 60]]],
      ["Plan the order", [["Break the work into chunks", 45], ["Decide what must happen first", 30]]]
    ]],
    ["Execute", [
      ["Main work — first half", [["Complete the first chunk", 180], ["Review progress against the outcome", 30]]],
      ["Main work — second half", [["Complete the remaining chunks", 240], ["Fix whatever the review surfaced", 90]]]
    ]],
    ["Finish", [
      ["Close it out", [["Do a quality pass on the whole thing", 90], ["Hand over, publish or deliver", 45], ["Write a short retrospective", 25]]]
    ]]
  ]
};

function pickTemplate(text) {
  return TEMPLATES.find(t => t.match.test(text)) || GENERIC;
}

function titleFrom(answers) {
  const t = (answers.what || "").trim();
  if (!t) return "Untitled project";
  const first = t.split(/[.\n]/)[0].replace(/^(i want to|i need to|i'm going to|im going to|planning to|help me|build|create|make)\s+/i, m => m);
  return first.length > 62 ? first.slice(0, 59).trim() + "…" : first;
}

/** Rule-based planner used when no model is reachable. */
function localPlan(answers) {
  const tpl = pickTemplate([answers.what, answers.result, answers.why, answers.constraints].join(" "));
  const doneText = (answers.done || "").toLowerCase();
  const name = titleFrom(answers);

  const milestones = tpl.milestones.map(([mTitle, quests], mi) => ({
    id: uid(),
    title: mTitle,
    quests: quests.map(([qTitle, subs], qi) => ({
      id: uid(),
      title: qTitle,
      priority: mi === 0 ? "high" : mi === tpl.milestones.length - 1 ? "medium" : "medium",
      deps: [],
      open: mi === 0 && qi === 0,
      subtasks: subs.map(([sTitle, est]) => ({
        id: uid(), title: sTitle, estMin: est, actualMin: null,
        done: doneText.length > 12 && mi === 0 && /already|done|finish|complete|set up|setup/.test(doneText) && Math.random() < 0.0,
        doneAt: null
      }))
    }))
  }));

  // chain dependencies: each quest waits on the previous one
  const flat = milestones.flatMap(m => m.quests);
  flat.forEach((q, i) => { if (i > 0) q.deps = [flat[i - 1].id]; });

  // spread suggested deadlines across the available window
  const perDay = (Number(answers.hoursPerDay) || 2) * 60;
  const totalMin = flat.flatMap(q => q.subtasks).reduce((a, s) => a + s.estMin, 0);
  const start = new Date();
  let acc = 0;
  flat.forEach(q => {
    acc += q.subtasks.reduce((a, s) => a + s.estMin, 0);
    q.due = iso(addDays(start, Math.ceil(acc / perDay)));
  });
  milestones.forEach(m => { m.due = m.quests[m.quests.length - 1].due; });

  return {
    name,
    description: (answers.result || answers.what || "").trim().slice(0, 240) || "No description yet.",
    goal: (answers.why || "").trim() || "Finish this without it dragging on.",
    milestones,
    estimatedEnd: iso(addDays(start, Math.ceil(totalMin / perDay)))
  };
}

async function generatePlan(answers) {
  try {
    const r = await fetch(API + "/generate", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(answers)
    });
    if (!r.ok) throw 0;
    const plan = await r.json();
    return normalisePlan(plan, answers);
  } catch {
    await new Promise(r => setTimeout(r, 900)); // let the generating state breathe
    return localPlan(answers);
  }
}

/** Defensive: a model can return a slightly different shape. */
function normalisePlan(plan, answers) {
  if (!plan || !Array.isArray(plan.milestones) || !plan.milestones.length) return localPlan(answers);
  const perDay = (Number(answers.hoursPerDay) || 2) * 60;
  const milestones = plan.milestones.map(m => ({
    id: uid(),
    title: m.title || "Milestone",
    due: m.due || null,
    quests: (m.quests || m.tasks || []).map(q => ({
      id: uid(),
      title: q.title || "Task",
      priority: ["low", "medium", "high", "critical"].includes(q.priority) ? q.priority : "medium",
      deps: [], open: false, due: q.due || null,
      subtasks: (q.subtasks || []).map(s => ({
        id: uid(),
        title: typeof s === "string" ? s : s.title || "Subtask",
        estMin: Math.max(5, Number(typeof s === "object" ? s.estMin || s.minutes : 30) || 30),
        actualMin: null, done: false, doneAt: null
      }))
    })).filter(q => q.subtasks.length)
  })).filter(m => m.quests.length);

  if (!milestones.length) return localPlan(answers);

  const flat = milestones.flatMap(m => m.quests);
  flat.forEach((q, i) => { if (i > 0) q.deps = [flat[i - 1].id]; });
  if (flat[0]) flat[0].open = true;
  let acc = 0;
  flat.forEach(q => {
    acc += q.subtasks.reduce((a, s) => a + s.estMin, 0);
    if (!q.due) q.due = iso(addDays(new Date(), Math.ceil(acc / perDay)));
  });
  milestones.forEach(m => { if (!m.due) m.due = m.quests[m.quests.length - 1].due; });

  return {
    name: plan.name || titleFrom(answers),
    description: plan.description || answers.result || answers.what || "",
    goal: plan.goal || answers.why || "",
    milestones,
    estimatedEnd: plan.estimatedEnd || iso(addDays(new Date(), Math.ceil(acc / perDay)))
  };
}

/* ============================================================
   SEED (first run in local mode)
   ============================================================ */
function seedProjects() {
  const mk = (answers, over = {}) => {
    const plan = localPlan(answers);
    const p = {
      id: uid(),
      name: over.name || plan.name,
      description: over.description || plan.description,
      goal: plan.goal,
      status: "active",
      priority: over.priority || "medium",
      deadline: over.deadline,
      hoursPerDay: Number(answers.hoursPerDay) || 2,
      createdAt: Date.now() - (over.age || 5) * DAY,
      notes: over.notes || "",
      milestones: plan.milestones,
      activity: [{ ts: Date.now() - (over.age || 5) * DAY, text: "Project created from the setup questions" }]
    };
    // mark a slice of work as already done
    const subs = allSubs(p);
    const n = Math.round(subs.length * (over.progress ?? 0.3));
    subs.slice(0, n).forEach((s, i) => {
      s.done = true;
      s.actualMin = Math.round(s.estMin * (0.8 + Math.random() * 0.6));
      s.doneAt = Date.now() - (n - i) * DAY * 0.7;
    });
    if (n) logEvent(p, `${n} subtasks completed`);
    return p;
  };

  return [
    mk({ what: "Build a personal portfolio website", result: "A fast, single-page portfolio with three case studies and a contact form.", why: "To get freelance clients without relying on job boards.", hoursPerDay: 3 },
      { name: "Portfolio site rebuild", deadline: iso(addDays(new Date(), 18)), priority: "high", progress: 0.42, age: 12, description: "A fast single-page portfolio with three case studies and a working contact form." }),
    mk({ what: "Study for the data structures exam", result: "Confident on trees, graphs and dynamic programming.", why: "Final exam counts for 60% of the grade.", hoursPerDay: 2 },
      { name: "Data structures final", deadline: iso(addDays(new Date(), -2)), priority: "critical", progress: 0.55, age: 21, description: "Cover trees, graphs and dynamic programming well enough to solve unseen problems." }),
    mk({ what: "Launch a small design service", result: "A landing page, a clear offer and the first three paying clients.", why: "Turn evening work into steady side income.", hoursPerDay: 1.5 },
      { name: "Side service launch", deadline: iso(addDays(new Date(), 45)), priority: "medium", progress: 0.12, age: 4, description: "A landing page, one clear offer, and the first three paying clients." })
  ];
}

/* ============================================================
   APP STATE + ROUTER
   ============================================================ */
const ui = {
  view: "dashboard",   // dashboard | project | calendar | archive
  projectId: null,
  filter: "all",       // all | active | completed | overdue
  query: ""
};

function go(view, projectId = null) {
  ui.view = view;
  ui.projectId = projectId;
  window.scrollTo({ top: 0, behavior: "instant" });
  render();
}

/* ============================================================
   RENDER
   ============================================================ */
function render() {
  renderRail();
  const host = $("#view");
  const map = { dashboard: viewDashboard, project: viewProject, calendar: viewCalendar, archive: viewArchive };
  host.innerHTML = `<div class="view">${(map[ui.view] || viewDashboard)()}</div>`;
  wire();
  requestAnimationFrame(() => {
    $$("[data-w]").forEach(el => { el.style.width = el.dataset.w + "%"; });
    $$("[data-ring]").forEach(el => {
      const c = 2 * Math.PI * 26;
      el.style.strokeDasharray = c;
      el.style.strokeDashoffset = c * (1 - el.dataset.ring / 100);
    });
    $$("[data-ring-lg]").forEach(el => {
      const c = 2 * Math.PI * 40;
      el.style.strokeDasharray = c;
      el.style.strokeDashoffset = c * (1 - el.dataset.ringLg / 100);
    });
  });
}

function renderRail() {
  const live = store.projects.filter(p => p.status !== "archived");
  const counts = {
    dashboard: live.filter(p => p.status !== "completed").length,
    archive: store.projects.filter(p => p.status === "archived" || p.status === "completed").length
  };
  $("#nav").innerHTML = [
    ["dashboard", "grid", "Dashboard", counts.dashboard],
    ["calendar", "cal", "Calendar", ""],
    ["archive", "box", "Archive", counts.archive]
  ].map(([k, ic, label, n]) => `
    <button data-go="${k}" class="${ui.view === k ? "on" : ""}">
      <span class="ic">${icon(ic)}</span>${label}${n ? `<span class="tally">${n}</span>` : ""}
    </button>`).join("");

  $("#mode").innerHTML = `<span class="mode-pill"><span class="dot ${store.mode === "api" ? "" : "local"}"></span>${store.mode === "api" ? "MySQL connected" : "Saved in this browser"}</span>`;
}

/* ---------- dashboard ---------- */
function visibleProjects() {
  let list = store.projects.filter(p => p.status !== "archived");
  if (ui.filter === "active") list = list.filter(p => p.status === "active" || p.status === "paused");
  if (ui.filter === "completed") list = list.filter(p => p.status === "completed");
  if (ui.filter === "overdue") list = list.filter(p => stats(p).overdue);
  const q = ui.query.trim().toLowerCase();
  if (q) {
    list = list.filter(p =>
      (p.name + " " + p.description + " " + p.milestones.map(m => m.title + m.quests.map(x => x.title + x.subtasks.map(s => s.title).join(" ")).join(" ")).join(" "))
        .toLowerCase().includes(q));
  }
  return list;
}

function viewDashboard() {
  const live = store.projects.filter(p => p.status !== "archived");
  const st = live.map(stats);
  const sum = (f) => st.reduce((a, s) => a + f(s), 0);
  const active = live.filter(p => p.status === "active").length;
  const completedProjects = live.filter(p => p.status === "completed").length;
  const overdueTasks = live.filter(p => stats(p).overdue).length;

  const cards = visibleProjects();
  const counts = {
    all: live.length,
    active: live.filter(p => p.status === "active" || p.status === "paused").length,
    completed: live.filter(p => p.status === "completed").length,
    overdue: live.filter(p => stats(p).overdue).length
  };

  return `
  <div class="page">
    <div class="page-head">
      <div>
        <h1>Everything you have in flight</h1>
        <p>${active} project${active === 1 ? "" : "s"} running · ${fmtDur(sum(s => s.remainMin))} of work left</p>
      </div>
      <button class="btn primary" data-new>${icon("plus")} New project</button>
    </div>

    <div class="stats">
      <div class="stat"><div class="num">${active}</div><small>Active projects</small></div>
      <div class="stat good"><div class="num">${sum(s => s.done)}</div><small>Tasks completed</small></div>
      <div class="stat"><div class="num">${sum(s => s.remain)}</div><small>Tasks remaining</small></div>
      <div class="stat"><div class="num">${Math.round(sum(s => s.estMin) / 60)}h</div><small>Estimated total</small></div>
      <div class="stat ${overdueTasks ? "warn" : ""}"><div class="num">${overdueTasks}</div><small>Overdue projects</small></div>
      <div class="stat"><div class="num">${completedProjects}</div><small>Projects finished</small></div>
    </div>

    ${live.length ? `
    <div class="panel">
      <div class="panel-head">
        <h2>Progress across every project</h2>
        <span class="hint">share of subtasks completed</span>
      </div>
      <div class="chart">
        ${live.map(p => {
          const s = stats(p);
          const tone = p.status === "completed" ? "green" : s.overdue ? "red" : s.behind ? "amber" : "";
          return `<div class="chart-row" data-open="${p.id}" style="cursor:pointer">
            <span class="lbl">${esc(p.name)}</span>
            <span class="track ${tone}"><i data-w="${s.pct}"></i></span>
            <span class="val">${s.pct}%</span>
          </div>`;
        }).join("")}
      </div>
    </div>` : ""}

    ${renderAlerts(live)}

    <div class="page-head" style="margin:26px 0 0">
      <div class="filters">
        ${[["all", "All"], ["active", "Active"], ["completed", "Completed"], ["overdue", "Overdue"]]
          .map(([k, l]) => `<button class="chip ${ui.filter === k ? "on" : ""}" data-filter="${k}">${l}<span class="n">${counts[k]}</span></button>`).join("")}
      </div>
    </div>

    ${cards.length || ui.query ? `
      <div class="grid">
        ${cards.map(projectCard).join("")}
        ${ui.query ? "" : `<button class="add-card" data-new>
          <span class="plus">+</span>
          <b>Add a project</b>
          <small>Answer a few questions and get a plan with milestones, tasks and time estimates.</small>
        </button>`}
      </div>
      ${ui.query && !cards.length ? `<div class="empty"><h3>Nothing matches “${esc(ui.query)}”</h3><p>Try a different word, or clear the search to see everything.</p><button class="btn" data-clear-search>Clear search</button></div>` : ""}
    ` : emptyState()}
  </div>`;
}

function emptyState() {
  return `<div class="empty" style="margin-top:20px">
    <h3>Nothing here yet</h3>
    <p>Describe what you are trying to do in plain words. You get back milestones, tasks, subtasks and a time estimate you can edit.</p>
    <button class="btn primary" data-new>${icon("plus")} Start your first project</button>
  </div>`;
}

function renderAlerts(list) {
  const items = [];
  list.forEach(p => {
    if (p.status === "completed") return;
    const s = stats(p);
    if (s.overdue) items.push(["red", `<b>${esc(p.name)}</b> passed its deadline ${Math.abs(s.daysLeft)} day${Math.abs(s.daysLeft) === 1 ? "" : "s"} ago`, p.id]);
    else if (s.daysLeft !== null && s.daysLeft <= 3) items.push(["amber", `<b>${esc(p.name)}</b> is due in ${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} with ${s.remain} tasks left`, p.id]);
    else if (s.behind) items.push(["amber", `<b>${esc(p.name)}</b> is tracking to finish ${fmtShort(s.eta)}, past its ${fmtShort(p.deadline)} deadline`, p.id]);
    const blocked = p.milestones.flatMap(m => m.quests).filter(q => isBlocked(p, q) && questStats(q).done > 0);
    if (blocked.length) items.push(["purple", `<b>${esc(p.name)}</b> has ${blocked.length} task${blocked.length === 1 ? "" : "s"} waiting on earlier work`, p.id]);
  });
  if (!items.length) return "";
  return `<div class="alerts">${items.slice(0, 4).map(([tone, html, id]) =>
    `<div class="alert ${tone}">${icon(tone === "red" ? "bolt" : tone === "amber" ? "clock" : "flag")}<span>${html}</span>
      <button class="btn sm ghost go" data-open="${id}">Open</button></div>`).join("")}</div>`;
}

function projectCard(p) {
  const s = stats(p);
  const ms = currentMilestone(p);
  const tone = p.status === "completed" ? "green" : s.overdue ? "red" : "";
  return `
  <article class="card ${s.overdue && p.status !== "completed" ? "overdue" : ""} ${p.status === "completed" ? "done" : ""} ${p.status === "paused" ? "paused" : ""}">
    <div class="card-top">
      <div class="t">
        <h3 data-open="${p.id}">${esc(p.name)}</h3>
        <p class="desc">${esc(p.description)}</p>
      </div>
      <div class="ring ${tone}">
        <svg width="62" height="62"><circle class="bgc" cx="31" cy="31" r="26"/><circle class="fgc" cx="31" cy="31" r="26" data-ring="${s.pct}"/></svg>
        <span>${s.pct}%</span>
      </div>
    </div>

    <div class="tags">
      <span class="tag s-${p.status}">${p.status === "active" ? "In progress" : p.status === "paused" ? "Paused" : "Completed"}</span>
      <span class="tag p-${p.priority}">${icon("flag", 12)} ${p.priority}</span>
      ${s.overdue && p.status !== "completed" ? `<span class="tag late">${icon("bolt", 12)} ${Math.abs(s.daysLeft)}d overdue</span>` : ""}
      ${!s.overdue && s.behind ? `<span class="tag p-high">behind schedule</span>` : ""}
    </div>

    <span class="track ${tone}"><i data-w="${s.pct}"></i></span>

    <div class="meta">
      <div><span class="k">Current milestone</span><span class="v">${esc(ms ? ms.title : "—")}</span></div>
      <div><span class="k">Subtasks</span><span class="v">${s.done} done · ${s.remain} left</span></div>
      <div><span class="k">Time remaining</span><span class="v">${fmtDur(s.remainMin)}</span></div>
      <div><span class="k">Deadline</span><span class="v ${s.overdue && p.status !== "completed" ? "red" : ""}">${fmtShort(p.deadline)}${s.daysLeft !== null && s.daysLeft >= 0 && p.status !== "completed" ? ` · ${s.daysLeft}d` : ""}</span></div>
    </div>

    <div class="card-actions">
      <button class="btn sm" data-open="${p.id}">${icon("eye", 14)} View</button>
      <button class="btn sm" data-edit="${p.id}">${icon("edit", 14)} Edit</button>
      ${p.status !== "completed" ? `<button class="btn sm" data-pause="${p.id}">${icon(p.status === "paused" ? "play" : "pause", 14)} ${p.status === "paused" ? "Resume" : "Pause"}</button>` : ""}
      ${p.status !== "completed"
        ? `<button class="btn sm" data-complete="${p.id}">${icon("check", 14)} Complete</button>`
        : `<button class="btn sm" data-archive="${p.id}">${icon("box", 14)} Archive</button>`}
    </div>
  </article>`;
}

/* ---------- project detail ---------- */
function viewProject() {
  const p = store.get(ui.projectId);
  if (!p) return viewDashboard();
  const s = stats(p);
  const tone = p.status === "completed" ? "green" : s.overdue ? "red" : "";

  return `
  <div class="page">
    <div class="crumb">
      <button data-go="dashboard">Dashboard</button> ${icon("chev", 13)} <span>${esc(p.name)}</span>
    </div>

    <div class="detail-head">
      <div class="ring ${tone}">
        <svg width="92" height="92"><circle class="bgc" cx="46" cy="46" r="40"/><circle class="fgc" cx="46" cy="46" r="40" data-ring-lg="${s.pct}"/></svg>
        <span>${s.pct}%</span>
      </div>
      <div style="flex:1;min-width:240px">
        <h1 style="font-size:25px">${esc(p.name)}</h1>
        <p style="color:var(--muted);margin:6px 0 10px;max-width:70ch">${esc(p.description)}</p>
        <div class="tags">
          <span class="tag s-${p.status}">${p.status === "active" ? "In progress" : p.status === "paused" ? "Paused" : p.status === "archived" ? "Archived" : "Completed"}</span>
          <span class="tag p-${p.priority}">${icon("flag", 12)} ${p.priority}</span>
          <span class="tag">${icon("clock", 12)} ${fmtDur(s.remainMin)} left</span>
          ${s.overdue && p.status !== "completed" ? `<span class="tag late">${Math.abs(s.daysLeft)}d overdue</span>` : ""}
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn sm" data-edit="${p.id}">${icon("edit", 14)} Edit</button>
        ${p.status !== "completed" ? `<button class="btn sm" data-pause="${p.id}">${icon(p.status === "paused" ? "play" : "pause", 14)} ${p.status === "paused" ? "Resume" : "Pause"}</button>` : ""}
        ${p.status !== "completed" ? `<button class="btn sm primary" data-complete="${p.id}">${icon("check", 14)} Complete</button>` : `<button class="btn sm" data-archive="${p.id}">Archive</button>`}
      </div>
    </div>

    ${p.goal ? `<div class="alert purple" style="margin-top:18px">${icon("bolt")}<span>Why this matters: ${esc(p.goal)}</span></div>` : ""}

    <div class="split">
      <div>
        <div class="panel">
          <div class="panel-head">
            <h2>Milestones and tasks</h2>
            <span class="hint">drag ⠿ to reorder · click a circle to tick it off</span>
          </div>
          <div id="ms-list">${p.milestones.map((m, i) => milestoneBlock(p, m, i)).join("")}</div>
          <button class="btn sm" data-add-ms style="margin-top:6px">${icon("plus", 14)} Add milestone</button>
        </div>

        <div class="panel" style="margin-top:16px">
          <div class="panel-head"><h2>Notes</h2><span class="hint">saved as you type</span></div>
          <textarea class="notes" data-notes placeholder="Anything worth remembering: decisions, links, blockers.">${esc(p.notes || "")}</textarea>
        </div>
      </div>

      <div class="side">
        <div class="panel">
          <div class="panel-head"><h2>At a glance</h2></div>
          <div class="kv"><span>Subtasks done</span><span>${s.done} / ${s.total}</span></div>
          <div class="kv"><span>Estimated total</span><span>${fmtDur(s.estMin)}</span></div>
          <div class="kv"><span>Time logged</span><span>${fmtDur(s.spentMin)}</span></div>
          <div class="kv"><span>Remaining</span><span>${fmtDur(s.remainMin)}</span></div>
          <div class="kv"><span>Working time per day</span><span>${p.hoursPerDay}h</span></div>
          <div class="kv"><span>Projected finish</span><span class="${s.behind ? "" : ""}" style="${s.behind ? "color:var(--amber)" : ""}">${fmtShort(s.eta)}</span></div>
          <div class="kv"><span>Deadline</span><span style="${s.overdue ? "color:var(--red)" : ""}">${fmtShort(p.deadline)}</span></div>
        </div>

        <div class="panel">
          <div class="panel-head"><h2>Timeline</h2></div>
          <div class="timeline">
            <div class="tl-item done"><time>${fmtShort(p.createdAt)}</time>Project created</div>
            ${p.milestones.map(m => {
              const st = msStats(m);
              return `<div class="tl-item ${st.pct === 100 ? "done" : ""}"><time>${fmtShort(m.due)}</time>${esc(m.title)} — ${st.done}/${st.total} done</div>`;
            }).join("")}
            <div class="tl-item"><time>${fmtShort(p.deadline)}</time>Deadline</div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h2>Activity</h2></div>
          <div class="log">
            ${p.activity.length ? p.activity.slice(0, 20).map(a =>
              `<div class="log-item"><span class="bullet"></span><div><span>${esc(a.text)}</span><time>${relTime(a.ts)}</time></div></div>`).join("")
              : `<p style="color:var(--faint);font-size:13px;margin:0">Nothing logged yet. Tick a subtask and it shows up here.</p>`}
          </div>
        </div>

        <button class="btn sm danger" data-delete="${p.id}" style="width:100%">${icon("trash", 14)} Delete project</button>
      </div>
    </div>
  </div>`;
}

function milestoneBlock(p, m, i) {
  const st = msStats(m);
  const open = m.open ?? (st.pct < 100);
  return `
  <div class="ms ${open ? "open" : ""} drag-item" draggable="true" data-ms="${m.id}">
    <div class="ms-head" data-toggle-ms="${m.id}">
      <span class="grip" title="Drag to reorder">⠿</span>
      <span class="idx ${st.pct === 100 ? "done" : ""}">${st.pct === 100 ? "✓" : i + 1}</span>
      <h3>${esc(m.title)}</h3>
      <span class="pct">${st.done}/${st.total} · ${st.pct}%</span>
      <span class="caret">${icon("chev", 15)}</span>
    </div>
    <div class="ms-bar"><i data-w="${st.pct}"></i></div>
    <div class="ms-body">
      ${m.quests.map(q => questBlock(p, m, q)).join("")}
      <button class="btn sm ghost" data-add-quest="${m.id}" style="margin-top:10px">${icon("plus", 13)} Add task</button>
    </div>
  </div>`;
}

function questBlock(p, m, q) {
  const st = questStats(q);
  const blocked = isBlocked(p, q);
  return `
  <div class="quest ${q.open ? "open" : ""} ${blocked ? "blocked" : ""} drag-item" draggable="true" data-quest="${q.id}" data-in-ms="${m.id}">
    <div class="quest-head" data-toggle-q="${q.id}">
      <span class="grip">⠿</span>
      <span class="caret">${icon("chev", 13)}</span>
      <h4>${esc(q.title)}</h4>
      ${blocked ? `<span class="tag" title="Waiting on the previous task">blocked</span>` : ""}
      <span class="tag p-${q.priority}">${q.priority}</span>
      <span class="tag">${st.done}/${st.total}</span>
    </div>
    <div class="sub-list">
      ${q.subtasks.map(s => `
        <div class="sub ${s.done ? "done" : ""}" data-sub-row="${s.id}">
          <button class="box" data-toggle-sub="${s.id}" aria-label="${s.done ? "Mark as not done" : "Mark as done"}">${icon("check", 12)}</button>
          <span class="label" data-rename-sub="${s.id}" title="Click to rename">${esc(s.title)}</span>
          <button class="est" data-est="${s.id}" title="Click to change the estimate">${fmtDur(s.estMin)}${s.done && s.actualMin ? ` · took ${fmtDur(s.actualMin)}` : ""}</button>
          <button class="del grip" data-del-sub="${s.id}" title="Remove">✕</button>
        </div>`).join("")}
      <button class="btn sm ghost" data-add-sub="${q.id}" style="margin-top:8px">${icon("plus", 13)} Add subtask</button>
    </div>
  </div>`;
}

/* ---------- calendar ---------- */
let calCursor = new Date();
function viewCalendar() {
  const first = new Date(calCursor.getFullYear(), calCursor.getMonth(), 1);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7)); // Monday first
  const marks = {};
  const push = (date, label, tone, pid) => {
    if (!date) return;
    (marks[date] ||= []).push({ label, tone, pid });
  };
  store.projects.filter(p => p.status !== "archived").forEach(p => {
    const s = stats(p);
    push(p.deadline, `${p.name} due`, s.overdue && p.status !== "completed" ? "red" : p.status === "completed" ? "green" : "", p.id);
    p.milestones.forEach(m => push(m.due, m.title, msStats(m).pct === 100 ? "green" : "", p.id));
  });

  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i);
    const key = iso(d);
    const out = d.getMonth() !== calCursor.getMonth();
    const isToday = key === todayISO();
    cells.push(`<div class="day ${out ? "out" : ""} ${isToday ? "today" : ""}">
      <div class="n">${d.getDate()}</div>
      ${(marks[key] || []).slice(0, 3).map(mk => `<div class="pip ${mk.tone}" data-open="${mk.pid}" title="${esc(mk.label)}">${esc(mk.label)}</div>`).join("")}
    </div>`);
  }

  return `
  <div class="page">
    <div class="page-head">
      <div>
        <h1>${calCursor.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h1>
        <p>Deadlines and milestone dates across every project</p>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn sm" data-cal="-1">Previous</button>
        <button class="btn sm" data-cal="0">Today</button>
        <button class="btn sm" data-cal="1">Next</button>
      </div>
    </div>
    <div class="panel">
      <div class="cal">
        ${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => `<div class="dow">${d}</div>`).join("")}
        ${cells.join("")}
      </div>
    </div>
  </div>`;
}

/* ---------- archive ---------- */
function viewArchive() {
  const list = store.projects.filter(p => p.status === "archived" || p.status === "completed");
  return `
  <div class="page">
    <div class="page-head">
      <div><h1>Archive</h1><p>Finished and shelved projects. Restore one to bring it back to the dashboard.</p></div>
    </div>
    ${list.length ? `<div class="grid">${list.map(p => {
      const s = stats(p);
      return `<article class="card done">
        <div class="card-top">
          <div class="t"><h3 data-open="${p.id}">${esc(p.name)}</h3><p class="desc">${esc(p.description)}</p></div>
          <div class="ring ${s.pct === 100 ? "green" : ""}">
            <svg width="62" height="62"><circle class="bgc" cx="31" cy="31" r="26"/><circle class="fgc" cx="31" cy="31" r="26" data-ring="${s.pct}"/></svg>
            <span>${s.pct}%</span>
          </div>
        </div>
        <div class="meta">
          <div><span class="k">Finished</span><span class="v">${s.done}/${s.total} subtasks</span></div>
          <div><span class="k">Time logged</span><span class="v">${fmtDur(s.spentMin)}</span></div>
        </div>
        <div class="card-actions">
          <button class="btn sm" data-open="${p.id}">View</button>
          <button class="btn sm" data-restore="${p.id}">Restore</button>
          <button class="btn sm danger" data-delete="${p.id}">Delete</button>
        </div>
      </article>`;
    }).join("")}</div>` : `<div class="empty"><h3>The archive is empty</h3><p>Completed projects land here once you archive them.</p></div>`}
  </div>`;
}

/* ============================================================
   EVENT WIRING
   ============================================================ */
function on(sel, fn, ev = "click") {
  $$(sel).forEach(el => el.addEventListener(ev, e => fn(el, e)));
}

function wire() {
  on("[data-go]", el => go(el.dataset.go));
  on("[data-open]", (el, e) => { e.stopPropagation(); go("project", el.dataset.open); });
  on("[data-new]", () => openWizard());
  on("[data-filter]", el => { ui.filter = el.dataset.filter; render(); });
  on("[data-clear-search]", () => { ui.query = ""; $("#q").value = ""; render(); });
  on("[data-cal]", el => {
    const d = Number(el.dataset.cal);
    calCursor = d === 0 ? new Date() : new Date(calCursor.getFullYear(), calCursor.getMonth() + d, 1);
    render();
  });

  on("[data-pause]", (el, e) => {
    e.stopPropagation();
    const p = store.get(el.dataset.pause);
    p.status = p.status === "paused" ? "active" : "paused";
    logEvent(p, p.status === "paused" ? "Project paused" : "Project resumed");
    store.save(p); render();
    toast(p.status === "paused" ? "Paused" : "Resumed");
  });

  on("[data-complete]", (el, e) => {
    e.stopPropagation();
    const p = store.get(el.dataset.complete);
    const before = JSON.parse(JSON.stringify({ status: p.status, subs: allSubs(p).map(s => ({ id: s.id, done: s.done, doneAt: s.doneAt })) }));
    p.status = "completed";
    allSubs(p).forEach(s => { if (!s.done) { s.done = true; s.doneAt = Date.now(); } });
    logEvent(p, "Project marked complete");
    store.save(p); render();
    toast("Project completed", "green", () => {
      p.status = before.status;
      const map = Object.fromEntries(before.subs.map(s => [s.id, s]));
      allSubs(p).forEach(s => { const b = map[s.id]; if (b) { s.done = b.done; s.doneAt = b.doneAt; } });
      p.activity.shift();
      store.save(p); render();
    });
  });

  on("[data-archive]", (el, e) => {
    e.stopPropagation();
    const p = store.get(el.dataset.archive);
    p.status = "archived"; logEvent(p, "Project archived");
    store.save(p); go("dashboard");
    toast("Moved to the archive", "", () => { p.status = "completed"; store.save(p); render(); });
  });

  on("[data-restore]", el => {
    const p = store.get(el.dataset.restore);
    p.status = stats(p).pct === 100 ? "completed" : "active";
    logEvent(p, "Restored from the archive");
    store.save(p); render(); toast("Restored");
  });

  on("[data-delete]", el => {
    const p = store.get(el.dataset.delete);
    confirmDialog(`Delete “${p.name}”?`, "This removes the project and all of its tasks. It cannot be undone.", async () => {
      await store.remove(p.id);
      go("dashboard"); toast("Project deleted", "red");
    });
  });

  on("[data-edit]", (el, e) => { e.stopPropagation(); editProject(store.get(el.dataset.edit)); });

  /* --- detail interactions --- */
  on("[data-toggle-ms]", el => {
    const p = store.get(ui.projectId);
    const m = p.milestones.find(x => x.id === el.dataset.toggleMs);
    m.open = !(m.open ?? msStats(m).pct < 100);
    store.save(p); render();
  });
  on("[data-toggle-q]", el => {
    const p = store.get(ui.projectId);
    const q = p.milestones.flatMap(m => m.quests).find(x => x.id === el.dataset.toggleQ);
    q.open = !q.open; store.save(p); render();
  });

  on("[data-toggle-sub]", el => toggleSub(el.dataset.toggleSub));

  on("[data-est]", el => {
    const p = store.get(ui.projectId);
    const s = allSubs(p).find(x => x.id === el.dataset.est);
    const v = prompt("Estimate in minutes (e.g. 45, 120):", s.estMin);
    if (v === null) return;
    const n = Math.max(5, parseInt(v, 10) || s.estMin);
    s.estMin = n; store.save(p); render();
  });

  on("[data-rename-sub]", el => {
    const p = store.get(ui.projectId);
    const s = allSubs(p).find(x => x.id === el.dataset.renameSub);
    const v = prompt("Subtask", s.title);
    if (v && v.trim()) { s.title = v.trim(); store.save(p); render(); }
  });

  on("[data-del-sub]", el => {
    const p = store.get(ui.projectId);
    p.milestones.forEach(m => m.quests.forEach(q => { q.subtasks = q.subtasks.filter(s => s.id !== el.dataset.delSub); }));
    store.save(p); render();
  });

  on("[data-add-sub]", el => {
    const p = store.get(ui.projectId);
    const q = p.milestones.flatMap(m => m.quests).find(x => x.id === el.dataset.addSub);
    const v = prompt("New subtask");
    if (!v || !v.trim()) return;
    q.subtasks.push({ id: uid(), title: v.trim(), estMin: 30, actualMin: null, done: false, doneAt: null });
    q.open = true; logEvent(p, `Added subtask “${v.trim()}”`);
    store.save(p); render();
  });

  on("[data-add-quest]", el => {
    const p = store.get(ui.projectId);
    const m = p.milestones.find(x => x.id === el.dataset.addQuest);
    const v = prompt("New task");
    if (!v || !v.trim()) return;
    m.quests.push({ id: uid(), title: v.trim(), priority: "medium", deps: [], open: true, due: m.due, subtasks: [{ id: uid(), title: "First step", estMin: 30, actualMin: null, done: false, doneAt: null }] });
    m.open = true; store.save(p); render();
  });

  on("[data-add-ms]", () => {
    const p = store.get(ui.projectId);
    const v = prompt("New milestone");
    if (!v || !v.trim()) return;
    p.milestones.push({ id: uid(), title: v.trim(), due: p.deadline, open: true, quests: [] });
    store.save(p); render();
  });

  const notes = $("[data-notes]");
  if (notes) {
    let t;
    notes.addEventListener("input", () => {
      const p = store.get(ui.projectId);
      p.notes = notes.value;
      clearTimeout(t); t = setTimeout(() => store.save(p), 500);
    });
  }

  enableDrag();
}

function toggleSub(id) {
  const p = store.get(ui.projectId);
  const sub = allSubs(p).find(s => s.id === id);
  if (!sub) return;
  const wasPct = stats(p).pct;

  sub.done = !sub.done;
  sub.doneAt = sub.done ? Date.now() : null;
  if (sub.done && sub.actualMin == null) sub.actualMin = sub.estMin;

  const owner = p.milestones.find(m => m.quests.some(q => q.subtasks.includes(sub)));
  logEvent(p, `${sub.done ? "Completed" : "Reopened"} “${sub.title}”`);

  const s = stats(p);
  if (owner && msStats(owner).pct === 100 && sub.done) logEvent(p, `Milestone finished: ${owner.title}`);
  if (s.pct === 100 && wasPct < 100 && p.status === "active") {
    p.status = "completed";
    logEvent(p, "Every subtask is done — project completed");
  }
  if (s.pct < 100 && p.status === "completed") p.status = "active";

  store.save(p);
  render();

  if (sub.done) {
    toast(`Completed “${sub.title.length > 30 ? sub.title.slice(0, 30) + "…" : sub.title}”`, "green", () => {
      sub.done = false; sub.doneAt = null;
      if (p.status === "completed" && stats(p).pct < 100) p.status = "active";
      p.activity = p.activity.filter(a => !a.text.includes(sub.title) || a.ts < Date.now() - 60000);
      store.save(p); render();
    });
  }
}

/* ---------- drag and drop ---------- */
function enableDrag() {
  let dragged = null;
  $$(".drag-item").forEach(el => {
    el.addEventListener("dragstart", e => {
      dragged = el; el.classList.add("dragging"); e.stopPropagation();
      e.dataTransfer.effectAllowed = "move";
    });
    el.addEventListener("dragend", () => {
      el.classList.remove("dragging");
      $$(".drop-hint").forEach(x => x.classList.remove("drop-hint"));
      dragged = null;
    });
    el.addEventListener("dragover", e => {
      if (!dragged || dragged === el) return;
      const sameKind = (dragged.dataset.ms && el.dataset.ms) ||
        (dragged.dataset.quest && el.dataset.quest && dragged.dataset.inMs === el.dataset.inMs);
      if (!sameKind) return;
      e.preventDefault(); e.stopPropagation();
      el.classList.add("drop-hint");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drop-hint"));
    el.addEventListener("drop", e => {
      if (!dragged || dragged === el) return;
      e.preventDefault(); e.stopPropagation();
      const p = store.get(ui.projectId);
      if (dragged.dataset.ms && el.dataset.ms) {
        move(p.milestones, dragged.dataset.ms, el.dataset.ms);
        logEvent(p, "Milestones reordered");
      } else if (dragged.dataset.quest && el.dataset.quest) {
        const m = p.milestones.find(x => x.id === el.dataset.inMs);
        move(m.quests, dragged.dataset.quest, el.dataset.quest);
        logEvent(p, "Tasks reordered");
      }
      store.save(p); render();
    });
  });

  function move(arr, fromId, toId) {
    const f = arr.findIndex(x => x.id === fromId), t = arr.findIndex(x => x.id === toId);
    if (f < 0 || t < 0) return;
    arr.splice(t, 0, arr.splice(f, 1)[0]);
  }
}

/* ============================================================
   MODALS
   ============================================================ */
function modal(html, opts = {}) {
  const scrim = document.createElement("div");
  scrim.className = "scrim";
  scrim.innerHTML = `<div class="modal ${opts.wide ? "wide" : ""}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(scrim);
  const close = () => scrim.remove();
  scrim.addEventListener("mousedown", e => { if (e.target === scrim && !opts.sticky) close(); });
  document.addEventListener("keydown", function esc(e) {
    if (e.key === "Escape" && document.body.contains(scrim) && !opts.sticky) { close(); document.removeEventListener("keydown", esc); }
  });
  setTimeout(() => { const f = scrim.querySelector("input,textarea,button"); f && f.focus(); }, 30);
  return { el: scrim, box: scrim.firstElementChild, close };
}

function confirmDialog(title, body, onYes) {
  const m = modal(`
    <div class="modal-head"><div><h2>${esc(title)}</h2><p>${esc(body)}</p></div></div>
    <div class="modal-foot"><div class="spacer"></div>
      <button class="btn" data-no>Keep it</button>
      <button class="btn danger" data-yes>Delete</button>
    </div>`);
  m.box.querySelector("[data-no]").onclick = m.close;
  m.box.querySelector("[data-yes]").onclick = () => { m.close(); onYes(); };
}

/* ---------- the add-project wizard ---------- */
const QUESTIONS = [
  { key: "what", title: "What are you planning to do?", sub: "One or two sentences in your own words is plenty.", type: "textarea", ph: "e.g. Build a booking site for my mother's salon", required: true },
  { key: "result", title: "What should the finished thing look like?", sub: "Describe the result you would be happy to sign off on.", type: "textarea", ph: "e.g. Customers can pick a service, choose a slot and get a confirmation email" },
  { key: "why", title: "Why are you doing this?", sub: "The reason behind it shapes what gets prioritised.", type: "textarea", ph: "e.g. She loses bookings to phone tag every week" },
  { key: "deadline", title: "When does it need to be done?", sub: "Pick a date, or skip if it is open-ended.", type: "date" },
  { key: "hoursPerDay", title: "How much time can you give it per day?", sub: "Used to work out a realistic finish date.", type: "hours" },
  { key: "done", title: "What have you already finished?", sub: "Anything done already gets left out of the plan.", type: "textarea", ph: "e.g. Domain bought, logo ready" },
  { key: "constraints", title: "Anything the plan must work around?", sub: "Tools, budget, people, rules, fixed dates.", type: "textarea", ph: "e.g. Must use WordPress, budget under ₹5,000" }
];

function openWizard() {
  let step = 0;
  const answers = { hoursPerDay: 2 };
  const m = modal("", { sticky: true, wide: false });

  function paint() {
    const q = QUESTIONS[step];
    m.box.innerHTML = `
      <div class="modal-head">
        <div>
          <h2>New project</h2>
          <p>Question ${step + 1} of ${QUESTIONS.length}${q.required ? "" : " · optional"}</p>
        </div>
        <button class="x" data-x aria-label="Close">✕</button>
      </div>
      <div class="steps">${QUESTIONS.map((_, i) => `<i class="${i <= step ? "on" : ""}"></i>`).join("")}</div>
      <h3 class="q-title">${q.title}</h3>
      <p class="q-sub">${q.sub}</p>
      <div class="field">${fieldFor(q, answers)}</div>
      <div class="modal-foot">
        ${step > 0 ? `<button class="btn" data-back>Back</button>` : ""}
        <div class="spacer"></div>
        ${q.required ? "" : `<button class="skip" data-skip>Skip this</button>`}
        <button class="btn primary" data-next>${step === QUESTIONS.length - 1 ? "Generate the plan" : "Continue"}</button>
      </div>`;

    const input = m.box.querySelector("[data-in]");
    if (input) { input.focus(); input.addEventListener("keydown", e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey || q.type !== "textarea")) { e.preventDefault(); next(); } }); }
    m.box.querySelector("[data-x]").onclick = () => confirmClose();
    m.box.querySelector("[data-next]").onclick = next;
    const back = m.box.querySelector("[data-back]"); if (back) back.onclick = () => { collect(); step--; paint(); };
    const skip = m.box.querySelector("[data-skip]"); if (skip) skip.onclick = () => { step++; step >= QUESTIONS.length ? finish() : paint(); };
    m.box.querySelectorAll("[data-hours]").forEach(b => b.onclick = () => {
      answers.hoursPerDay = Number(b.dataset.hours);
      m.box.querySelectorAll("[data-hours]").forEach(x => x.classList.toggle("on", x === b));
    });
  }

  function collect() {
    const input = m.box.querySelector("[data-in]");
    if (input) answers[QUESTIONS[step].key] = input.value.trim();
  }

  function next() {
    collect();
    const q = QUESTIONS[step];
    if (q.required && !answers[q.key]) {
      const input = m.box.querySelector("[data-in]");
      input.style.borderColor = "var(--red)";
      input.placeholder = "This one is needed — a short sentence is enough";
      return;
    }
    step++;
    step >= QUESTIONS.length ? finish() : paint();
  }

  function confirmClose() {
    if (!answers.what) return m.close();
    if (confirm("Discard this project setup?")) m.close();
  }

  async function finish() {
    m.box.innerHTML = `<div class="gen">
      <div class="orb"></div>
      <h3>Building your plan</h3>
      <p>Breaking the work into milestones, tasks and time estimates.</p>
    </div>`;
    const plan = await generatePlan(answers);
    reviewStep(m, plan, answers);
  }

  paint();
}

function fieldFor(q, answers) {
  const v = answers[q.key] ?? "";
  if (q.type === "textarea") return `<textarea data-in placeholder="${esc(q.ph || "")}">${esc(v)}</textarea>`;
  if (q.type === "date") return `<input data-in type="date" value="${esc(v || iso(addDays(new Date(), 30)))}" min="${todayISO()}">
    <p class="help">Leave it as it is if you are not sure — you can change it later.</p>`;
  if (q.type === "hours") return `<div class="filters">
      ${[0.5, 1, 2, 3, 4, 6, 8].map(h => `<button type="button" class="chip ${answers.hoursPerDay === h ? "on" : ""}" data-hours="${h}">${h}h</button>`).join("")}
    </div><p class="help">Realistic beats ambitious — this sets the projected finish date.</p>`;
  return `<input data-in type="text" value="${esc(v)}" placeholder="${esc(q.ph || "")}">`;
}

/* ---------- review / edit the generated plan ---------- */
function reviewStep(m, plan, answers) {
  const totalMin = () => plan.milestones.flatMap(ms => ms.quests.flatMap(q => q.subtasks)).reduce((a, s) => a + s.estMin, 0);
  const perDay = (Number(answers.hoursPerDay) || 2) * 60;

  function paint() {
    const tm = totalMin();
    const eta = iso(addDays(new Date(), Math.ceil(tm / perDay)));
    const nSubs = plan.milestones.flatMap(ms => ms.quests.flatMap(q => q.subtasks)).length;
    m.box.classList.add("wide");
    m.box.innerHTML = `
      <div class="modal-head">
        <div><h2>Check the plan before it goes on the board</h2>
        <p>Rename anything, change an estimate, or drop what you do not need.</p></div>
        <button class="x" data-x>✕</button>
      </div>

      <div class="field"><label>Project name</label><input data-name type="text" value="${esc(plan.name)}"></div>
      <div class="field"><label>Description</label><textarea data-desc style="min-height:64px">${esc(plan.description)}</textarea></div>
      <div class="row2">
        <div class="field"><label>Deadline</label><input data-dl type="date" value="${esc(answers.deadline || iso(addDays(new Date(), 30)))}"></div>
        <div class="field"><label>Priority</label>
          <select data-prio>${["low", "medium", "high", "critical"].map(x => `<option ${x === "medium" ? "selected" : ""}>${x}</option>`).join("")}</select>
        </div>
      </div>

      <div class="rev-sum">
        <span><b>${plan.milestones.length}</b> milestones</span>
        <span><b>${plan.milestones.flatMap(x => x.quests).length}</b> tasks</span>
        <span><b>${nSubs}</b> subtasks</span>
        <span>Estimated <b>${fmtDur(tm)}</b></span>
        <span>At ${answers.hoursPerDay || 2}h a day, done around <b>${fmtShort(eta)}</b></span>
      </div>

      <div data-tree>
        ${plan.milestones.map((ms, mi) => `
          <div class="rev-ms">
            <div class="hd">
              <span class="idx" style="color:var(--violet);font-size:12px">M${mi + 1}</span>
              <input class="ttl" data-ms-title="${ms.id}" value="${esc(ms.title)}">
              <button class="del grip" data-del-ms="${ms.id}">✕</button>
            </div>
            ${ms.quests.map(q => `
              <div class="rev-q">
                <div class="rev-line">
                  <input type="text" data-q-title="${q.id}" value="${esc(q.title)}" style="font-weight:500">
                  <button class="del grip" data-del-q="${q.id}">✕</button>
                </div>
                ${q.subtasks.map(s => `
                  <div class="rev-line">
                    <span style="color:var(--faint)">•</span>
                    <input type="text" data-s-title="${s.id}" value="${esc(s.title)}">
                    <input type="number" min="5" step="5" data-s-est="${s.id}" value="${s.estMin}" title="minutes">
                    <button class="del grip" data-del-s="${s.id}">✕</button>
                  </div>`).join("")}
              </div>`).join("")}
          </div>`).join("")}
      </div>

      <div class="modal-foot">
        <button class="btn" data-regen>Start over</button>
        <div class="spacer"></div>
        <button class="btn primary" data-save>Add to dashboard</button>
      </div>`;

    m.box.querySelector("[data-x]").onclick = m.close;
    m.box.querySelector("[data-regen]").onclick = () => { m.close(); openWizard(); };
    m.box.querySelector("[data-save]").onclick = save;

    m.box.querySelectorAll("[data-ms-title]").forEach(i => i.oninput = () => {
      plan.milestones.find(x => x.id === i.dataset.msTitle).title = i.value;
    });
    m.box.querySelectorAll("[data-q-title]").forEach(i => i.oninput = () => {
      plan.milestones.flatMap(x => x.quests).find(x => x.id === i.dataset.qTitle).title = i.value;
    });
    m.box.querySelectorAll("[data-s-title]").forEach(i => i.oninput = () => {
      findSub(i.dataset.sTitle).title = i.value;
    });
    m.box.querySelectorAll("[data-s-est]").forEach(i => i.onchange = () => {
      findSub(i.dataset.sEst).estMin = Math.max(5, parseInt(i.value, 10) || 30);
      paint();
    });
    m.box.querySelectorAll("[data-del-ms]").forEach(b => b.onclick = () => {
      plan.milestones = plan.milestones.filter(x => x.id !== b.dataset.delMs); paint();
    });
    m.box.querySelectorAll("[data-del-q]").forEach(b => b.onclick = () => {
      plan.milestones.forEach(ms => ms.quests = ms.quests.filter(x => x.id !== b.dataset.delQ));
      plan.milestones = plan.milestones.filter(ms => ms.quests.length); paint();
    });
    m.box.querySelectorAll("[data-del-s]").forEach(b => b.onclick = () => {
      plan.milestones.forEach(ms => ms.quests.forEach(q => q.subtasks = q.subtasks.filter(x => x.id !== b.dataset.delS)));
      plan.milestones.forEach(ms => ms.quests = ms.quests.filter(q => q.subtasks.length));
      plan.milestones = plan.milestones.filter(ms => ms.quests.length); paint();
    });
  }

  function findSub(id) {
    return plan.milestones.flatMap(ms => ms.quests.flatMap(q => q.subtasks)).find(s => s.id === id);
  }

  async function save() {
    if (!plan.milestones.length) return toast("Add at least one milestone before saving.", "red");
    const p = {
      id: uid(),
      name: m.box.querySelector("[data-name]").value.trim() || plan.name,
      description: m.box.querySelector("[data-desc]").value.trim(),
      goal: plan.goal,
      status: "active",
      priority: m.box.querySelector("[data-prio]").value,
      deadline: m.box.querySelector("[data-dl]").value || null,
      hoursPerDay: Number(answers.hoursPerDay) || 2,
      createdAt: Date.now(),
      notes: answers.constraints ? "Constraints: " + answers.constraints : "",
      milestones: plan.milestones,
      activity: [{ ts: Date.now(), text: "Project created from the setup questions" }]
    };
    await store.create(p);
    m.close();
    go("project", p.id);
    toast("Project added", "green");
  }

  paint();
}

/* ---------- edit an existing project ---------- */
function editProject(p) {
  const m = modal(`
    <div class="modal-head"><div><h2>Edit project</h2><p>The plan itself stays as it is.</p></div><button class="x" data-x>✕</button></div>
    <div class="field"><label>Name</label><input data-n type="text" value="${esc(p.name)}"></div>
    <div class="field"><label>Description</label><textarea data-d style="min-height:70px">${esc(p.description)}</textarea></div>
    <div class="field"><label>Why it matters</label><input data-g type="text" value="${esc(p.goal || "")}"></div>
    <div class="row2">
      <div class="field"><label>Deadline</label><input data-dl type="date" value="${esc(p.deadline || "")}"></div>
      <div class="field"><label>Priority</label><select data-p>${["low", "medium", "high", "critical"].map(x => `<option ${x === p.priority ? "selected" : ""}>${x}</option>`).join("")}</select></div>
    </div>
    <div class="field"><label>Hours available per day</label><input data-h type="number" min="0.5" step="0.5" value="${p.hoursPerDay}"></div>
    <div class="modal-foot"><div class="spacer"></div><button class="btn" data-x2>Cancel</button><button class="btn primary" data-save>Save changes</button></div>`);

  m.box.querySelector("[data-x]").onclick = m.close;
  m.box.querySelector("[data-x2]").onclick = m.close;
  m.box.querySelector("[data-save]").onclick = () => {
    p.name = m.box.querySelector("[data-n]").value.trim() || p.name;
    p.description = m.box.querySelector("[data-d]").value.trim();
    p.goal = m.box.querySelector("[data-g]").value.trim();
    p.deadline = m.box.querySelector("[data-dl]").value || null;
    p.priority = m.box.querySelector("[data-p]").value;
    p.hoursPerDay = Math.max(0.5, Number(m.box.querySelector("[data-h]").value) || 2);
    logEvent(p, "Project details updated");
    store.save(p); m.close(); render(); toast("Changes saved");
  };
}

/* ---------- command palette ---------- */
function openPalette() {
  const m = modal(`
    <div class="modal-head"><div><h2>Jump to</h2><p>Search projects and tasks, or run an action.</p></div><button class="x" data-x>✕</button></div>
    <div class="field" style="margin-bottom:6px"><input data-cq type="text" placeholder="Type a project, a task, or an action…" autocomplete="off"></div>
    <div class="cmd-list" data-cl></div>`);
  m.box.querySelector("[data-x]").onclick = m.close;
  const input = m.box.querySelector("[data-cq]");
  const list = m.box.querySelector("[data-cl]");
  let sel = 0, items = [];

  function build(q) {
    q = q.trim().toLowerCase();
    const acts = [
      { ic: "plus", label: "New project", hint: "wizard", run: () => { m.close(); openWizard(); } },
      { ic: "grid", label: "Go to dashboard", run: () => { m.close(); go("dashboard"); } },
      { ic: "cal", label: "Open calendar", run: () => { m.close(); go("calendar"); } },
      { ic: "box", label: "Open archive", run: () => { m.close(); go("archive"); } }
    ];
    const projs = store.projects.map(p => ({ ic: "eye", label: p.name, hint: "project", run: () => { m.close(); go("project", p.id); } }));
    const tasks = store.projects.flatMap(p => p.milestones.flatMap(ms => ms.quests.flatMap(qq =>
      qq.subtasks.map(s => ({ ic: "check", label: s.title, hint: p.name, run: () => { m.close(); go("project", p.id); } })))));
    items = [...acts, ...projs, ...tasks].filter(i => !q || (i.label + " " + (i.hint || "")).toLowerCase().includes(q)).slice(0, 12);
    sel = 0; paint();
  }
  function paint() {
    list.innerHTML = items.length
      ? items.map((i, n) => `<button class="cmd-item ${n === sel ? "sel" : ""}" data-i="${n}"><span class="ic">${icon(i.ic, 15)}</span>${esc(i.label)}${i.hint ? `<small>${esc(i.hint)}</small>` : ""}</button>`).join("")
      : `<p style="color:var(--faint);padding:12px;font-size:13.5px">No match. Try fewer words.</p>`;
    list.querySelectorAll("[data-i]").forEach(b => b.onclick = () => items[b.dataset.i].run());
  }
  input.addEventListener("input", () => build(input.value));
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { sel = (sel + 1) % items.length; paint(); e.preventDefault(); }
    if (e.key === "ArrowUp") { sel = (sel - 1 + items.length) % items.length; paint(); e.preventDefault(); }
    if (e.key === "Enter" && items[sel]) items[sel].run();
  });
  build("");
}

/* ---------- toasts with undo ---------- */
function toast(msg, tone = "", undo) {
  const host = $("#toasts");
  const el = document.createElement("div");
  el.className = "toast " + tone;
  el.innerHTML = `<span>${esc(msg)}</span>`;
  if (undo) {
    const b = document.createElement("button");
    b.className = "undo";
    b.innerHTML = icon("undo", 14) + " Undo";
    b.onclick = () => { undo(); kill(); };
    el.appendChild(b);
  }
  host.appendChild(el);
  const t = setTimeout(kill, undo ? 7000 : 3200);
  function kill() {
    clearTimeout(t);
    el.classList.add("leaving");
    setTimeout(() => el.remove(), 220);
  }
}

/* ============================================================
   BOOT
   ============================================================ */
document.addEventListener("keydown", e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPalette(); }
  if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
    e.preventDefault(); $("#q").focus();
  }
});

(async function boot() {
  await store.init();
  $("#q").addEventListener("input", e => {
    ui.query = e.target.value;
    if (ui.view !== "dashboard") ui.view = "dashboard";
    const pos = e.target.selectionStart;
    render();
    const q = $("#q"); q.value = ui.query; q.focus(); q.setSelectionRange(pos, pos);
  });
  $("#palette").addEventListener("click", openPalette);
  $("#new-top").addEventListener("click", () => openWizard());
  render();
})();
