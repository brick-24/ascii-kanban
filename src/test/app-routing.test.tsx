import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, isRedirect, rootRouteId } from "@tanstack/react-router";
import { beforeEach, describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";
import {
  createProject,
  deleteProject,
  getActiveProjectId,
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
