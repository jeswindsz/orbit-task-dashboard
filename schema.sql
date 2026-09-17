-- ============================================================
--  AI Task Dashboard — MySQL 8 schema
--  Run once:  mysql -u root -p < schema.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS task_dashboard
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE task_dashboard;

-- ------------------------------------------------------------
-- Users (single-user out of the box; the API uses user_id = 1)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email         VARCHAR(190) NOT NULL UNIQUE,
  display_name  VARCHAR(120) NOT NULL DEFAULT 'You',
  password_hash VARCHAR(255) NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT IGNORE INTO users (id, email, display_name) VALUES (1, 'you@local', 'You');

-- ------------------------------------------------------------
-- Projects
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projects (
  id             CHAR(16)     NOT NULL PRIMARY KEY,
  user_id        INT UNSIGNED NOT NULL DEFAULT 1,
  name           VARCHAR(200) NOT NULL,
  description    TEXT         NULL,
  goal           TEXT         NULL,
  status         ENUM('active','paused','completed','archived') NOT NULL DEFAULT 'active',
  priority       ENUM('low','medium','high','critical')         NOT NULL DEFAULT 'medium',
  deadline       DATE         NULL,
  hours_per_day  DECIMAL(4,2) NOT NULL DEFAULT 2.00,
  notes          MEDIUMTEXT   NULL,
  created_at     BIGINT       NOT NULL,
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_projects_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_projects_user_status (user_id, status),
  INDEX idx_projects_deadline (deadline)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- Milestones
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS milestones (
  id          CHAR(16)     NOT NULL PRIMARY KEY,
  project_id  CHAR(16)     NOT NULL,
  title       VARCHAR(200) NOT NULL,
  due_date    DATE         NULL,
  position    SMALLINT     NOT NULL DEFAULT 0,
  is_open     TINYINT(1)   NOT NULL DEFAULT 1,
  CONSTRAINT fk_ms_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  INDEX idx_ms_project (project_id, position)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- Quests (tasks)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quests (
  id            CHAR(16)     NOT NULL PRIMARY KEY,
  milestone_id  CHAR(16)     NOT NULL,
  title         VARCHAR(250) NOT NULL,
  priority      ENUM('low','medium','high','critical') NOT NULL DEFAULT 'medium',
  due_date      DATE         NULL,
  position      SMALLINT     NOT NULL DEFAULT 0,
  is_open       TINYINT(1)   NOT NULL DEFAULT 0,
  CONSTRAINT fk_q_ms FOREIGN KEY (milestone_id) REFERENCES milestones(id) ON DELETE CASCADE,
  INDEX idx_q_ms (milestone_id, position)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- Dependencies between quests (quest waits on depends_on)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quest_deps (
  quest_id    CHAR(16) NOT NULL,
  depends_on  CHAR(16) NOT NULL,
  PRIMARY KEY (quest_id, depends_on),
  CONSTRAINT fk_dep_quest FOREIGN KEY (quest_id)   REFERENCES quests(id) ON DELETE CASCADE,
  CONSTRAINT fk_dep_other FOREIGN KEY (depends_on) REFERENCES quests(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- Subtasks — the unit progress is calculated from
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS subtasks (
  id             CHAR(16)     NOT NULL PRIMARY KEY,
  quest_id       CHAR(16)     NOT NULL,
  title          VARCHAR(300) NOT NULL,
  est_minutes    SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  actual_minutes SMALLINT UNSIGNED NULL,
  is_done        TINYINT(1)   NOT NULL DEFAULT 0,
  done_at        BIGINT       NULL,
  position       SMALLINT     NOT NULL DEFAULT 0,
  CONSTRAINT fk_sub_quest FOREIGN KEY (quest_id) REFERENCES quests(id) ON DELETE CASCADE,
  INDEX idx_sub_quest (quest_id, position),
  INDEX idx_sub_done (is_done)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- Activity log
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS activity (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id  CHAR(16) NOT NULL,
  ts          BIGINT   NOT NULL,
  text        VARCHAR(400) NOT NULL,
  CONSTRAINT fk_act_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  INDEX idx_act_project (project_id, ts DESC)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- Convenience view: progress per project
-- ------------------------------------------------------------
CREATE OR REPLACE VIEW project_progress AS
SELECT
  p.id,
  p.name,
  p.status,
  p.deadline,
  COUNT(s.id)                                                   AS total_subtasks,
  SUM(s.is_done)                                                AS done_subtasks,
  ROUND(100 * COALESCE(SUM(s.is_done), 0) / NULLIF(COUNT(s.id), 0)) AS percent_complete,
  SUM(CASE WHEN s.is_done = 0 THEN s.est_minutes ELSE 0 END)     AS remaining_minutes,
  SUM(COALESCE(s.actual_minutes, 0))                            AS logged_minutes
FROM projects p
LEFT JOIN milestones m ON m.project_id = p.id
LEFT JOIN quests   q  ON q.milestone_id = m.id
LEFT JOIN subtasks s  ON s.quest_id = q.id
GROUP BY p.id, p.name, p.status, p.deadline;
