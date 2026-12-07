import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowRight, FolderKanban, Plus, Trash2 } from "lucide-react";
import { AsciiBackground } from "@/components/ascii-ocean/AsciiBackground";
import {
  createProject,
  deleteProject,
  getProjectProgressSummary,
  listProjects,
  setActiveProjectId,
  type Project,
  type ProjectProgressSummary,
} from "@/components/board/board-data";
import { Progress } from "@/components/ui/progress";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Shark Board — kanban in an ASCII ocean" },
      {
        name: "description",
        content:
          "A Trello-style kanban board drifting through a living ocean of ASCII sharks and fish.",
      },
      { property: "og:title", content: "Shark Board — kanban in an ASCII ocean" },
      {
        property: "og:description",
        content: "A Trello-style kanban board drifting through a living ocean of ASCII sharks.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<Project[]>([]);
  const [newTitle, setNewTitle] = useState("");

  useEffect(() => {
    setProjects(listProjects());
  }, []);

  const progressByProject = useMemo(
    () =>
      new Map<string, ProjectProgressSummary>(
        projects.map((project) => [project.id, getProjectProgressSummary(project.id)]),
      ),
    [projects],
  );

  function handleOpen(projectId: string) {
    setActiveProjectId(projectId);
    void navigate({ to: "/board" });
  }

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const created = createProject(title);
    setProjects(listProjects());
    setNewTitle("");
    setActiveProjectId(created.id);
    void navigate({ to: "/board" });
  }

  function handleDelete(projectId: string) {
    setProjects(deleteProject(projectId));
  }

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <AsciiBackground />
      <div className="glass relative z-10 w-full max-w-xl rounded-2xl px-8 py-9 shadow-2xl">
        <div className="text-center">
          <p className="text-xs uppercase tracking-[0.35em] text-primary">{"> systems: online_"}</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
            Shark Board
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Select a project board or create a new one. Stored locally in your browser.
          </p>
        </div>

        <form onSubmit={handleCreate} className="mt-7 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New project name…"
            aria-label="New project name"
            className="h-11 flex-1 rounded-lg border border-input bg-input/40 px-3 text-sm text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-primary/60 focus:ring-2 focus:ring-ring/40"
          />
          <button
            type="submit"
            disabled={!newTitle.trim()}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> Create project
          </button>
        </form>

        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between text-[11px] uppercase tracking-widest text-muted-foreground">
            <span>Projects</span>
            <span>{projects.length}</span>
          </div>

          {projects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
              No projects yet — create one above to dive in.
            </div>
          ) : (
            <ul className="board-scroll flex max-h-64 flex-col gap-2 overflow-y-auto pr-1">
              {projects.map((project) => {
                const summary = progressByProject.get(project.id) ?? {
                  projectId: project.id,
                  totalCards: 0,
                  doneCards: 0,
                  remainingCards: 0,
                  completionPercent: 0,
                };

                return (
                  <li
                    key={project.id}
                    className="group flex items-center gap-2 rounded-xl border border-border bg-secondary/40 p-2 transition-colors hover:border-primary/50 hover:bg-secondary/70"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpen(project.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 px-2 py-1.5 text-left"
                    >
                      <FolderKanban className="h-4 w-4 shrink-0 text-primary" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium text-foreground">
                            {project.title}
                          </span>
                          <span
                            data-testid={`project-progress-text-${project.id}`}
                            className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground"
                          >
                            {summary.doneCards}/{summary.totalCards} · {summary.completionPercent}%
                          </span>
                        </div>
                        <Progress
                          value={summary.completionPercent}
                          aria-label={`${project.title} completion progress`}
                          className="mt-1.5 h-1.5"
                        />
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(project.id)}
                      aria-label={`Delete ${project.title}`}
                      title={`Delete ${project.title}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </main>
  );
}
