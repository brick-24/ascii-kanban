import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, isRedirect, rootRouteId } from "@tanstack/react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";
import {
  byPosition,
  createProject,
  deleteProject,
  getActiveProjectId,
  importBoardPayload,
  listProjects,
  loadBoardFromStorage,
  setActiveProjectId,
} from "@/components/board/board-data";

describe("App routing", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("bypasses auth guard on /board and loads without redirecting to /auth", async () => {
    const router = createRouter({
      routeTree,
      context: { queryClient: new QueryClient() },
      history: createMemoryHistory({ initialEntries: ["/board"] }),
    });

    await router.load();

    expect(router.state.location.pathname).toBe("/board");
  });

  it("redirects /auth to / now that sign-in is disabled", async () => {
    const router = createRouter({
      routeTree,
      context: { queryClient: new QueryClient() },
      history: createMemoryHistory({ initialEntries: ["/auth"] }),
    });

    await router.load();

    expect(router.state.location.pathname).toBe("/");
  });

  it("does not throw a redirect in /_authenticated beforeLoad", async () => {
    const { Route: AuthenticatedRoute } = await import("@/routes/_authenticated/route");
    const beforeLoad = AuthenticatedRoute.options.beforeLoad;
    if (beforeLoad) {
      let caught: unknown = null;
      try {
        await beforeLoad({} as never);
      } catch (err) {
        caught = err;
      }
      expect(isRedirect(caught)).toBe(false);
    } else {
      expect(beforeLoad).toBeUndefined();
    }
  });
});

describe("Project selection storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("seeds a starter project, creates/switches projects, and deletes projects", () => {
    const initial = listProjects();
    expect(initial).toHaveLength(1);
    expect(initial[0]?.title).toBe("My Ocean Board");

    const created = createProject("Deep Reef Sprint");
    expect(created.title).toBe("Deep Reef Sprint");
    expect(getActiveProjectId()).toBe(created.id);
    expect(loadBoardFromStorage(created.id).board.title).toBe("Deep Reef Sprint");

    setActiveProjectId(initial[0]!.id);
    expect(getActiveProjectId()).toBe(initial[0]!.id);

    const remaining = deleteProject(created.id);
    expect(remaining.map((p) => p.id)).toEqual([initial[0]!.id]);
  });
});

describe("importBoardPayload", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("creates a new project when payload.project does not match, adds lists and cards with STEP=1000", () => {
    const result = importBoardPayload({
      project: "Abyssal Agent Ops",
      lists: [
        {
          title: "backlog",
          cards: [{ title: "First imported card", description: "Details" }],
        },
        {
          title: "QA Review",
          cards: [{ title: "Verify sonar" }],
        },
      ],
      cards: [{ title: "Default list card" }, { list: "QA review", title: "Second QA card" }],
    });

    expect(result.addedLists).toBe(1);
    expect(result.addedCards).toBe(4);
    expect(getActiveProjectId()).toBe(result.projectId);

    const board = loadBoardFromStorage(result.projectId);
    expect(board.board.title).toBe("Abyssal Agent Ops");

    const sortedLists = [...board.lists].sort(byPosition);
    expect(sortedLists.map((l) => l.title)).toEqual([
      "Backlog",
      "In progress",
      "Done",
      "QA Review",
    ]);
    expect(sortedLists.map((l) => l.position)).toEqual([1000, 2000, 3000, 4000]);

    const backlog = sortedLists[0]!;
    const backlogCards = board.cards.filter((c) => c.list_id === backlog.id).sort(byPosition);
    expect(backlogCards.map((c) => c.title)).toEqual(["First imported card", "Default list card"]);
    expect(backlogCards.map((c) => c.position)).toEqual([1000, 2000]);
    expect(backlogCards[0]?.description).toBe("Details");

    const qaList = sortedLists[3]!;
    const qaCards = board.cards.filter((c) => c.list_id === qaList.id).sort(byPosition);
    expect(qaCards.map((c) => c.title)).toEqual(["Verify sonar", "Second QA card"]);
    expect(qaCards.map((c) => c.position)).toEqual([1000, 2000]);
  });

  it("matches existing project case-insensitively and uses fallbackProjectId when project is omitted", () => {
    const existing = createProject("Reef Patrol");
    const other = createProject("Other Board");
    setActiveProjectId(other.id);

    const res1 = importBoardPayload({
      project: "  reef patrol ",
      cards: [{ title: "Patrol north ridge" }],
    });
    expect(res1.projectId).toBe(existing.id);
    expect(getActiveProjectId()).toBe(existing.id);
    expect(res1.addedCards).toBe(1);
    expect(res1.addedLists).toBe(0);

    const res2 = importBoardPayload(
      {
        cards: [{ title: "Fallback card" }],
      },
      other.id,
    );
    expect(res2.projectId).toBe(other.id);
    const otherBoard = loadBoardFromStorage(other.id);
    expect(otherBoard.cards.some((c) => c.title === "Fallback card")).toBe(true);
  });
});
