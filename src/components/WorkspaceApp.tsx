"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import type { ApiProject, ApiTask, ApiUser, Role, TaskStatus } from "@/types/api";

type AuthMode = "login" | "signup";
type ApiError = { error?: string };

const statuses: { value: TaskStatus; label: string }[] = [
  { value: "TODO", label: "To do" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "BLOCKED", label: "Blocked" },
  { value: "DONE", label: "Done" },
];

async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options?.headers ?? {}),
    },
  });
  const data = (await response.json()) as T & ApiError;
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function formatDate(value: string | null) {
  if (!value) return "No due date";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(
    new Date(value),
  );
}

function isOverdue(task: ApiTask) {
  return Boolean(task.dueDate && task.status !== "DONE" && new Date(task.dueDate) < new Date());
}

function taskProject(projects: ApiProject[], task: ApiTask) {
  return projects.find((project) => project.id === task.projectId);
}

function percent(value: number, total: number) {
  return total === 0 ? 0 : Math.round((value / total) * 100);
}

function activeTaskForMember(projects: ApiProject[], memberId: string, excludeTaskId?: string) {
  return projects
    .flatMap((project) => project.tasks)
    .find((task) => task.assigneeId === memberId && task.status !== "DONE" && task.id !== excludeTaskId);
}

export function WorkspaceApp() {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [projects, setProjects] = useState<ApiProject[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const selectedProject = projects.find((project) => project.id === selectedProjectId) ?? projects[0];
  const allTasks = useMemo(() => projects.flatMap((project) => project.tasks), [projects]);
  const myTasks = useMemo(() => allTasks.filter((task) => task.assigneeId === user?.id), [allTasks, user?.id]);

  const stats = useMemo(
    () => ({
      projects: projects.length,
      tasks: allTasks.length,
      done: allTasks.filter((task) => task.status === "DONE").length,
      overdue: allTasks.filter(isOverdue).length,
      assigned: myTasks.length,
      myDone: myTasks.filter((task) => task.status === "DONE").length,
      myOverdue: myTasks.filter(isOverdue).length,
    }),
    [allTasks, myTasks, projects.length],
  );

  async function refresh() {
    const [{ projects: nextProjects }, { users: nextUsers }] = await Promise.all([
      api<{ projects: ApiProject[] }>("/api/projects"),
      api<{ users: ApiUser[] }>("/api/users"),
    ]);
    setProjects(nextProjects);
    setUsers(nextUsers);
    if (!selectedProjectId && nextProjects[0]) setSelectedProjectId(nextProjects[0].id);
  }

  useEffect(() => {
    api<{ user: ApiUser | null }>("/api/auth/me")
      .then(async (data) => {
        setUser(data.user);
        if (data.user) await refresh();
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") ?? ""),
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      role: String(form.get("role") ?? "MEMBER") as Role,
    };

    try {
      const endpoint = authMode === "login" ? "/api/auth/login" : "/api/auth/register";
      const data = await api<{ user: ApiUser }>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setUser(data.user);
      await refresh();
    } catch (exception) {
      setMessage(exception instanceof Error ? exception.message : "Authentication failed");
    }
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST", body: "{}" });
    setUser(null);
    setProjects([]);
    setUsers([]);
    setSelectedProjectId("");
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const memberIds = form.getAll("memberIds").map(String);

    try {
      const data = await api<{ project: ApiProject }>("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          description: form.get("description"),
          memberIds,
        }),
      });
      setProjects((currentProjects) => [
        data.project,
        ...currentProjects.filter((project) => project.id !== data.project.id),
      ]);
      setSelectedProjectId(data.project.id);
      formElement.reset();
      setMessage("Project created successfully.");
      void refresh();
    } catch (exception) {
      setMessage(exception instanceof Error ? exception.message : "Could not create project");
    }
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProject) return;
    const formElement = event.currentTarget;
    setMessage("");
    const form = new FormData(formElement);

    try {
      const data = await api<{ task: ApiTask }>(`/api/projects/${selectedProject.id}/tasks`, {
        method: "POST",
        body: JSON.stringify({
          title: form.get("title"),
          description: form.get("description"),
          status: form.get("status"),
          assigneeId: form.get("assigneeId"),
          dueDate: form.get("dueDate"),
        }),
      });
      setProjects((currentProjects) =>
        currentProjects.map((project) =>
          project.id === selectedProject.id
            ? {
                ...project,
                tasks: [data.task, ...project.tasks.filter((task) => task.id !== data.task.id)],
              }
            : project,
        ),
      );
      formElement.reset();
      setMessage("Task created successfully.");
      void refresh();
    } catch (exception) {
      setMessage(exception instanceof Error ? exception.message : "Could not create task");
    }
  }

  async function updateTask(taskId: string, patch: Partial<ApiTask>) {
    try {
      await api(`/api/tasks/${taskId}`, { method: "PATCH", body: JSON.stringify(patch) });
      await refresh();
    } catch (exception) {
      setMessage(exception instanceof Error ? exception.message : "Could not update task");
    }
  }

  async function deleteProject(projectId: string) {
    await api(`/api/projects/${projectId}`, { method: "DELETE" });
    setSelectedProjectId("");
    await refresh();
  }

  async function deleteTask(taskId: string) {
    await api(`/api/tasks/${taskId}`, { method: "DELETE" });
    await refresh();
  }

  if (loading) {
    return <main className="center-screen">Loading workspace...</main>;
  }

  if (!user) {
    return (
      <AuthScreen authMode={authMode} message={message} onAuthModeChange={setAuthMode} onSubmit={handleAuth} />
    );
  }

  if (user.role === "ADMIN") {
    return (
      <AdminDashboard
        user={user}
        users={users}
        projects={projects}
        selectedProject={selectedProject}
        selectedProjectId={selectedProjectId}
        stats={stats}
        message={message}
        onLogout={logout}
        onSelectProject={setSelectedProjectId}
        onCreateProject={createProject}
        onCreateTask={createTask}
        onUpdateTask={updateTask}
        onDeleteProject={deleteProject}
        onDeleteTask={deleteTask}
      />
    );
  }

  return (
    <MemberDashboard
      user={user}
      projects={projects}
      tasks={myTasks}
      stats={stats}
      message={message}
      onLogout={logout}
      onUpdateStatus={(taskId, status) => updateTask(taskId, { status })}
    />
  );
}

function AuthScreen({
  authMode,
  message,
  onAuthModeChange,
  onSubmit,
}: {
  authMode: AuthMode;
  message: string;
  onAuthModeChange: (mode: AuthMode) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div>
          <p className="eyebrow">Full-stack assessment project</p>
          <h1>Team Task Manager</h1>
          <p className="lead">Create projects, assign work, track overdue tasks, and control access by role.</p>
        </div>

        <div className="auth-card">
          <div className="segmented">
            <button className={authMode === "login" ? "active" : ""} onClick={() => onAuthModeChange("login")}>
              Login
            </button>
            <button className={authMode === "signup" ? "active" : ""} onClick={() => onAuthModeChange("signup")}>
              Signup
            </button>
          </div>

          <form onSubmit={onSubmit} className="stack">
            {authMode === "signup" && (
              <label>
                Name
                <input name="name" minLength={2} placeholder="Aarav Sharma" />
              </label>
            )}
            <label>
              Email
              <input name="email" type="email" required placeholder="you@example.com" />
            </label>
            <label>
              Password
              <input name="password" type="password" required minLength={8} placeholder="Minimum 8 characters" />
            </label>
            {authMode === "signup" && (
              <label>
                Role
                <select name="role" defaultValue="MEMBER">
                  <option value="MEMBER">Member</option>
                  <option value="ADMIN">Admin</option>
                </select>
              </label>
            )}
            {message && <p className="alert">{message}</p>}
            <button className="primary" type="submit">
              {authMode === "login" ? "Login" : "Create account"}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}

function AdminDashboard({
  user,
  users,
  projects,
  selectedProject,
  selectedProjectId,
  stats,
  message,
  onLogout,
  onSelectProject,
  onCreateProject,
  onCreateTask,
  onUpdateTask,
  onDeleteProject,
  onDeleteTask,
}: {
  user: ApiUser;
  users: ApiUser[];
  projects: ApiProject[];
  selectedProject?: ApiProject;
  selectedProjectId: string;
  stats: { projects: number; tasks: number; done: number; overdue: number };
  message: string;
  onLogout: () => void;
  onSelectProject: (projectId: string) => void;
  onCreateProject: (event: FormEvent<HTMLFormElement>) => void;
  onCreateTask: (event: FormEvent<HTMLFormElement>) => void;
  onUpdateTask: (taskId: string, patch: Partial<ApiTask>) => void;
  onDeleteProject: (projectId: string) => void;
  onDeleteTask: (taskId: string) => void;
}) {
  const memberPerformance = useMemo(() => {
    const assignedTasks = projects.flatMap((project) => project.tasks).filter((task) => task.assigneeId);
    return users
      .filter((member) => member.role === "MEMBER")
      .map((member) => {
        const memberTasks = assignedTasks.filter((task) => task.assigneeId === member.id);
        const completed = memberTasks.filter((task) => task.status === "DONE").length;
        const overdue = memberTasks.filter(isOverdue).length;
        return {
          member,
          assigned: memberTasks.length,
          completed,
          overdue,
          blocked: memberTasks.filter((task) => task.status === "BLOCKED").length,
          completionRate: percent(completed, memberTasks.length),
        };
      })
      .sort((a, b) => b.assigned - a.assigned || b.completionRate - a.completionRate);
  }, [projects, users]);
  const availableAssignees = users.filter((item) => item.role === "MEMBER" && !activeTaskForMember(projects, item.id));

  return (
    <main className="workspace admin-workspace">
      <aside className="sidebar">
        <div>
          <p className="eyebrow">Admin console</p>
          <h1>Team Task Manager</h1>
        </div>
        <nav className="project-list" aria-label="Projects">
          {projects.map((project) => (
            <button
              key={project.id}
              className={project.id === selectedProjectId ? "active" : ""}
              onClick={() => onSelectProject(project.id)}
            >
              <span>{project.name}</span>
              <small>
                {project.members.length + 1} people, {project.tasks.length} tasks
              </small>
            </button>
          ))}
          {projects.length === 0 && <p className="muted">No projects yet. Create the first one.</p>}
        </nav>
        <button className="ghost" onClick={onLogout}>
          Logout
        </button>
      </aside>

      <section className="content">
        <header className="topbar">
          <div>
            <p className="eyebrow">Management dashboard</p>
            <h2>{selectedProject ? selectedProject.name : "Project command center"}</h2>
          </div>
          <div className="user-pill">{user.name} - Admin</div>
        </header>

        {message && <p className="alert">{message}</p>}

        <section className="stats-grid" aria-label="Workspace stats">
          <Stat label="Projects" value={stats.projects} />
          <Stat label="All tasks" value={stats.tasks} />
          <Stat label="Completed" value={stats.done} />
          <Stat label="Overdue" value={stats.overdue} tone={stats.overdue ? "danger" : "good"} />
        </section>

        <MemberPerformancePanel performance={memberPerformance} />

        <section className="split">
          <form className="panel stack" onSubmit={onCreateProject}>
            <div>
              <h3>Create project</h3>
              <p className="muted">Admin action: create projects and assign the initial team.</p>
            </div>
            <label>
              Project name
              <input name="name" required minLength={3} placeholder="Website launch" />
            </label>
            <label>
              Description
              <textarea name="description" rows={3} placeholder="Scope, goals, and delivery notes" />
            </label>
            <label>
              Team members
              <select name="memberIds" multiple size={Math.min(Math.max(users.length, 3), 6)}>
                {users
                  .filter((item) => item.id !== user.id)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} - {item.role}
                    </option>
                  ))}
              </select>
            </label>
            <button className="primary" type="submit">
              Create project
            </button>
          </form>

          <form className="panel stack" onSubmit={onCreateTask}>
            <div>
              <h3>Create and assign task</h3>
              <p className="muted">Admin action: define work, assign owners, and set delivery dates.</p>
            </div>
            <label>
              Task title
              <input name="title" required minLength={3} placeholder="Prepare release checklist" />
            </label>
            <label>
              Details
              <textarea name="description" rows={3} placeholder="Acceptance criteria and notes" />
            </label>
            <div className="field-row">
              <label>
                Status
                <select name="status" defaultValue="TODO">
                  {statuses.map((status) => (
                    <option key={status.value} value={status.value}>
                      {status.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Due date
                <input name="dueDate" type="date" />
              </label>
            </div>
            <label>
              Assignee
              <select name="assigneeId" defaultValue="">
                <option value="">Unassigned</option>
                {availableAssignees.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <span className="field-hint">Only members without an active task are available.</span>
            </label>
            <button className="primary" type="submit" disabled={!selectedProject}>
              Add task
            </button>
          </form>
        </section>

        {selectedProject && (
          <section className="panel">
            <div className="section-head">
              <div>
                <h3>{selectedProject.name}</h3>
                <p className="muted">{selectedProject.description || "No project description added."}</p>
              </div>
              <button className="danger" onClick={() => onDeleteProject(selectedProject.id)}>
                Delete project
              </button>
            </div>
            <div className="team-line">
              <span>Owner: {selectedProject.owner.name}</span>
              {selectedProject.members.map(({ user: member }) => (
                <span key={member.id}>{member.name}</span>
              ))}
            </div>
            <TaskBoard
              tasks={selectedProject.tasks}
              projects={projects}
              users={users}
              mode="admin"
              onUpdateTask={onUpdateTask}
              onDeleteTask={onDeleteTask}
            />
          </section>
        )}
      </section>
    </main>
  );
}

function MemberDashboard({
  user,
  projects,
  tasks,
  stats,
  message,
  onLogout,
  onUpdateStatus,
}: {
  user: ApiUser;
  projects: ApiProject[];
  tasks: ApiTask[];
  stats: { assigned: number; myDone: number; myOverdue: number; projects: number };
  message: string;
  onLogout: () => void;
  onUpdateStatus: (taskId: string, status: TaskStatus) => void;
}) {
  const openTasks = tasks.filter((task) => task.status !== "DONE");
  const doneTasks = tasks.filter((task) => task.status === "DONE");
  const statusCounts = statuses.map((status) => ({
    ...status,
    count: tasks.filter((task) => task.status === status.value).length,
  }));

  return (
    <main className="member-shell">
      <header className="member-hero">
        <div>
          <p className="eyebrow">Member workspace</p>
          <h1>My assigned work</h1>
          <p className="lead">Members can view project context and update status for tasks assigned to them.</p>
        </div>
        <div className="member-actions">
          <div className="user-pill">{user.name} - Member</div>
          <button className="primary" onClick={onLogout}>
            Logout
          </button>
        </div>
      </header>

      {message && <p className="alert">{message}</p>}

      <section className="stats-grid compact-stats" aria-label="Member stats">
        <Stat label="My tasks" value={stats.assigned} />
        <Stat label="Open" value={openTasks.length} />
        <Stat label="Done" value={stats.myDone} tone="good" />
        <Stat label="Overdue" value={stats.myOverdue} tone={stats.myOverdue ? "danger" : "good"} />
      </section>

      <section className="panel member-progress-panel">
        <div>
          <h3>My performance</h3>
          <p className="muted">Progress by current task status.</p>
        </div>
        <div className="member-progress-grid">
          <DonutChart value={percent(stats.myDone, stats.assigned)} label="Complete" />
          <div className="status-bars">
            {statusCounts.map((status) => (
              <MetricBar
                key={status.value}
                label={status.label}
                value={status.count}
                total={Math.max(stats.assigned, 1)}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="member-layout">
        <section className="panel">
          <div className="section-head">
            <div>
              <h3>Priority queue</h3>
              <p className="muted">Your editable action is task status. Assignment and task details are admin controlled.</p>
            </div>
          </div>
          <div className="member-task-list">
            {openTasks.map((task) => (
              <MemberTaskCard
                key={task.id}
                task={task}
                project={taskProject(projects, task)}
                onUpdateStatus={onUpdateStatus}
              />
            ))}
            {openTasks.length === 0 && <p className="muted empty-state">No open assigned tasks.</p>}
          </div>
        </section>

        <aside className="panel member-side">
          <h3>Project context</h3>
          <div className="member-projects">
            {projects.map((project) => (
              <article key={project.id} className="project-summary">
                <strong>{project.name}</strong>
                <p>{project.description || "No description added."}</p>
                <div className="task-meta">
                  <span>{project.owner.name}</span>
                  <span>{project.tasks.filter((task) => task.assigneeId === user.id).length} assigned</span>
                </div>
              </article>
            ))}
            {projects.length === 0 && <p className="muted">You are not assigned to any project yet.</p>}
          </div>
        </aside>
      </section>

      {doneTasks.length > 0 && (
        <section className="panel">
          <h3>Completed work</h3>
          <div className="done-grid">
            {doneTasks.map((task) => (
              <MemberTaskCard
                key={task.id}
                task={task}
                project={taskProject(projects, task)}
                onUpdateStatus={onUpdateStatus}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function MemberPerformancePanel({
  performance,
}: {
  performance: {
    member: ApiUser;
    assigned: number;
    completed: number;
    overdue: number;
    blocked: number;
    completionRate: number;
  }[];
}) {
  const maxAssigned = Math.max(...performance.map((item) => item.assigned), 1);
  const topPerformer = performance.find((item) => item.assigned > 0);

  return (
    <section className="panel analytics-panel">
      <div className="section-head">
        <div>
          <h3>Member performance</h3>
          <p className="muted">Completion rate, workload, overdue tasks, and blocked work across the team.</p>
        </div>
        <div className="analytics-highlight">
          <span>Top rate</span>
          <strong>{topPerformer ? `${topPerformer.completionRate}%` : "0%"}</strong>
        </div>
      </div>

      <div className="analytics-grid">
        <div className="chart-card">
          <h4>Completion rate</h4>
          <div className="performance-list">
            {performance.map((item) => (
              <article key={item.member.id} className="performance-row">
                <div className="performance-row-head">
                  <span>{item.member.name}</span>
                  <strong>{item.completionRate}%</strong>
                </div>
                <div className="bar-track">
                  <div className="bar-fill good-fill" style={{ width: `${item.completionRate}%` }} />
                </div>
                <small>
                  {item.completed}/{item.assigned} done
                </small>
              </article>
            ))}
            {performance.length === 0 && <p className="muted empty-state">No members found yet.</p>}
          </div>
        </div>

        <div className="chart-card">
          <h4>Workload distribution</h4>
          <div className="workload-chart">
            {performance.map((item) => (
              <div className="workload-column" key={item.member.id}>
                <div className="workload-bar-wrap">
                  <div className="workload-bar" style={{ height: `${Math.max(8, (item.assigned / maxAssigned) * 100)}%` }} />
                </div>
                <strong>{item.assigned}</strong>
                <span>{item.member.name.split(" ")[0]}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="chart-card risk-card">
          <h4>Delivery risk</h4>
          {performance.map((item) => (
            <div className="risk-row" key={item.member.id}>
              <span>{item.member.name}</span>
              <div>
                <b>{item.overdue}</b> overdue
              </div>
              <div>
                <b>{item.blocked}</b> blocked
              </div>
            </div>
          ))}
          {performance.length === 0 && <p className="muted empty-state">No risk data available.</p>}
        </div>
      </div>
    </section>
  );
}

function DonutChart({ value, label }: { value: number; label: string }) {
  return (
    <div className="donut" style={{ background: `conic-gradient(var(--teal) ${value}%, #e8edf2 0)` }}>
      <div>
        <strong>{value}%</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}

function MetricBar({ label, value, total }: { label: string; value: number; total: number }) {
  const width = percent(value, total);
  return (
    <div className="metric-bar">
      <div className="performance-row-head">
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

function TaskBoard({
  tasks,
  projects,
  users,
  mode,
  onUpdateTask,
  onDeleteTask,
}: {
  tasks: ApiTask[];
  projects: ApiProject[];
  users: ApiUser[];
  mode: "admin";
  onUpdateTask: (taskId: string, patch: Partial<ApiTask>) => void;
  onDeleteTask: (taskId: string) => void;
}) {
  return (
    <div className="task-board">
      {statuses.map((status) => (
        <div className="column" key={status.value}>
          <h4>{status.label}</h4>
          {tasks
            .filter((task) => task.status === status.value)
            .map((task) => (
              <article className={`task ${isOverdue(task) ? "overdue" : ""}`} key={task.id}>
                <TaskReadout task={task} />
                <div className="task-actions">
                  <select
                    value={task.status}
                    onChange={(event) => onUpdateTask(task.id, { status: event.target.value as TaskStatus })}
                  >
                    {statuses.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  {mode === "admin" && (
                    <select
                      value={task.assigneeId ?? ""}
                      onChange={(event) => onUpdateTask(task.id, { assigneeId: event.target.value || null })}
                    >
                      <option value="">Unassigned</option>
                      {users
                        .filter((item) => item.role === "MEMBER")
                        .map((item) => {
                          const activeTask = activeTaskForMember(projects, item.id, task.id);
                          return (
                            <option key={item.id} value={item.id} disabled={Boolean(activeTask)}>
                              {activeTask ? `${item.name} - busy` : item.name}
                            </option>
                          );
                        })}
                    </select>
                  )}
                  <button className="danger compact" onClick={() => onDeleteTask(task.id)}>
                    Delete
                  </button>
                </div>
              </article>
            ))}
        </div>
      ))}
    </div>
  );
}

function MemberTaskCard({
  task,
  project,
  onUpdateStatus,
}: {
  task: ApiTask;
  project?: ApiProject;
  onUpdateStatus: (taskId: string, status: TaskStatus) => void;
}) {
  return (
    <article className={`task member-task ${isOverdue(task) ? "overdue" : ""}`}>
      <div className="member-task-head">
        <div>
          <strong>{task.title}</strong>
          <p>{project?.name ?? "Unknown project"}</p>
        </div>
        <span className={`status-chip ${task.status.toLowerCase().replace("_", "-")}`}>{task.status.replace("_", " ")}</span>
      </div>
      <p>{task.description || "No task details."}</p>
      <div className="task-meta">
        <span>{formatDate(task.dueDate)}</span>
        <span>{isOverdue(task) ? "Overdue" : "On schedule"}</span>
      </div>
      <label>
        Update status
        <select value={task.status} onChange={(event) => onUpdateStatus(task.id, event.target.value as TaskStatus)}>
          {statuses.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
    </article>
  );
}

function TaskReadout({ task }: { task: ApiTask }) {
  return (
    <>
      <div>
        <strong>{task.title}</strong>
        <p>{task.description || "No task details."}</p>
      </div>
      <div className="task-meta">
        <span>{task.assignee?.name ?? "Unassigned"}</span>
        <span>{formatDate(task.dueDate)}</span>
      </div>
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "danger" | "good" }) {
  return (
    <div className={`stat ${tone ?? ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
