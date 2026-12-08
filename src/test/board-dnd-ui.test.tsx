import { act, type ComponentProps, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { DndContext, DragEndEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let capturedDndProps: ComponentProps<typeof DndContext> | null = null;

vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/core")>();
  return {
    ...actual,
    DndContext: (props: ComponentProps<typeof actual.DndContext>) => {
      capturedDndProps = props;
      return <actual.DndContext {...props} />;
    },
  };
});

import {
  boardQueryKey,
  byPosition,
  createProject,
  loadBoardFromStorage,
  saveBoardToStorage,
  type BoardData,
} from "@/components/board/board-data";
import { Board } from "@/components/board/Board";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
}

function findButtonByText(container: ParentNode, text: string): HTMLButtonElement {
  const buttons = Array.from(container.querySelectorAll("button"));
  const match = buttons.find((btn) => btn.textContent?.trim() === text);
  if (!match) {
    throw new Error(`Button with text "${text}" not found`);
  }
  return match;
}

function getListCardTitles(container: ParentNode, listTitle: string): string[] {
  const renameButtons = Array.from(
    container.querySelectorAll<HTMLButtonElement>('button[title="Rename list"]'),
  );
  const titleBtn = renameButtons.find((btn) => btn.textContent?.trim() === listTitle);
  const column = titleBtn?.closest("div.glass");
  if (!column) {
    throw new Error(`List column "${listTitle}" not found`);
  }
  return Array.from(
    column.querySelectorAll<HTMLParagraphElement>('[role="button"] > p.break-words'),
  )
    .map((p) => p.textContent?.trim() ?? "")
    .filter(Boolean);
}

describe("Board same-list card DnD integration", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  const renderNode = async (node: ReactNode) => {
    await act(async () => {
      if (!root) root = createRoot(container);
      root.render(node);
    });
  };

  const flush = async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };

  async function renderBoardRoute(projectId: string, seeded: BoardData) {
    saveBoardToStorage(projectId, seeded);
    const qc = makeQueryClient();
    qc.setQueryData(boardQueryKey(projectId), seeded);

    const rootRoute = createRootRoute();
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/",
      component: () => null,
    });
    const boardRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/board",
      component: Board,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, boardRoute]),
      history: createMemoryHistory({ initialEntries: ["/board"] }),
    });
    await router.load();

    await renderNode(
      <QueryClientProvider client={qc}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await flush();
  }

  async function simulateCardDrag(activeId: string, overId: string, listId: string) {
    if (!capturedDndProps) {
      throw new Error("DndContext props were not captured");
    }

    const startEvent = {
      active: {
        id: activeId,
        data: { current: { type: "card", listId } },
        rect: { current: { initial: null, translated: null } },
      },
      activatorEvent: new Event("pointerdown"),
    } as unknown as DragStartEvent;

    await act(async () => {
      capturedDndProps?.onDragStart?.(startEvent);
    });

    const endEvent = {
      active: {
        id: activeId,
        data: { current: { type: "card", listId } },
        rect: { current: { initial: null, translated: null } },
      },
      over: {
        id: overId,
        data: { current: { type: "card", listId } },
        rect: { width: 200, height: 60, top: 0, left: 0, right: 200, bottom: 60 },
        disabled: false,
      },
      collisions: null,
      delta: { x: 0, y: 0 },
      activatorEvent: new Event("pointerup"),
    } as unknown as DragEndEvent;

    await act(async () => {
      capturedDndProps?.onDragEnd?.(endEvent);
    });
    await flush();
  }

  beforeEach(() => {
    window.localStorage.clear();
    capturedDndProps = null;
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    container.remove();
    vi.restoreAllMocks();
  });

  it("commits same-list drag down (first card onto last card) in DOM and localStorage", async () => {
    const project = createProject("Same-List Down");
    const initial = loadBoardFromStorage(project.id);
    const [list1] = [...initial.lists].sort(byPosition);
    const list = list1!;
    const now = "2026-12-01T12:00:00.000Z";

    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "c_1",
          list_id: list.id,
          title: "Card Alpha",
          description: null,
          priority: "medium",
          position: 1000,
          created_at: now,
        },
        {
          id: "c_2",
          list_id: list.id,
          title: "Card Beta",
          description: null,
          priority: "medium",
          position: 2000,
          created_at: now,
        },
        {
          id: "c_3",
          list_id: list.id,
          title: "Card Gamma",
          description: null,
          priority: "medium",
          position: 3000,
          created_at: now,
        },
      ],
    };

    await renderBoardRoute(project.id, seeded);
    expect(getListCardTitles(container, list.title)).toEqual([
      "Card Alpha",
      "Card Beta",
      "Card Gamma",
    ]);

    await simulateCardDrag("c_1", "c_3", list.id);

    expect(getListCardTitles(container, list.title)).toEqual([
      "Card Beta",
      "Card Gamma",
      "Card Alpha",
    ]);

    const stored = loadBoardFromStorage(project.id)
      .cards.filter((c) => c.list_id === list.id)
      .sort(byPosition);
    expect(stored.map((c) => c.id)).toEqual(["c_2", "c_3", "c_1"]);
    expect(stored.map((c) => c.position)).toEqual([1000, 2000, 3000]);
  });

  it("commits same-list drag up (last card onto first card) in DOM and localStorage", async () => {
    const project = createProject("Same-List Up");
    const initial = loadBoardFromStorage(project.id);
    const [list1] = [...initial.lists].sort(byPosition);
    const list = list1!;
    const now = "2026-12-01T12:00:00.000Z";

    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "c_1",
          list_id: list.id,
          title: "Card Alpha",
          description: null,
          priority: "medium",
          position: 1000,
          created_at: now,
        },
        {
          id: "c_2",
          list_id: list.id,
          title: "Card Beta",
          description: null,
          priority: "medium",
          position: 2000,
          created_at: now,
        },
        {
          id: "c_3",
          list_id: list.id,
          title: "Card Gamma",
          description: null,
          priority: "medium",
          position: 3000,
          created_at: now,
        },
      ],
    };

    await renderBoardRoute(project.id, seeded);
    expect(getListCardTitles(container, list.title)).toEqual([
      "Card Alpha",
      "Card Beta",
      "Card Gamma",
    ]);

    await simulateCardDrag("c_3", "c_1", list.id);

    expect(getListCardTitles(container, list.title)).toEqual([
      "Card Gamma",
      "Card Alpha",
      "Card Beta",
    ]);

    const stored = loadBoardFromStorage(project.id)
      .cards.filter((c) => c.list_id === list.id)
      .sort(byPosition);
    expect(stored.map((c) => c.id)).toEqual(["c_3", "c_1", "c_2"]);
    expect(stored.map((c) => c.position)).toEqual([1000, 2000, 3000]);
  });

  it("maps drop target to unfiltered index and preserves hidden card order under priority filter", async () => {
    const project = createProject("Filtered Same-List");
    const initial = loadBoardFromStorage(project.id);
    const [list1] = [...initial.lists].sort(byPosition);
    const list = list1!;
    const now = "2026-12-01T12:00:00.000Z";

    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "c_high_1",
          list_id: list.id,
          title: "High First",
          description: null,
          priority: "high",
          position: 1000,
          created_at: now,
        },
        {
          id: "c_low_1",
          list_id: list.id,
          title: "Low Hidden One",
          description: null,
          priority: "low",
          position: 2000,
          created_at: now,
        },
        {
          id: "c_low_2",
          list_id: list.id,
          title: "Low Hidden Two",
          description: null,
          priority: "low",
          position: 3000,
          created_at: now,
        },
        {
          id: "c_high_2",
          list_id: list.id,
          title: "High Second",
          description: null,
          priority: "high",
          position: 4000,
          created_at: now,
        },
      ],
    };

    await renderBoardRoute(project.id, seeded);

    const filterGroup = container.querySelector('[role="group"][aria-label="Filter by priority"]')!;
    await act(async () => {
      findButtonByText(filterGroup, "High").click();
    });
    await flush();

    expect(getListCardTitles(container, list.title)).toEqual(["High First", "High Second"]);

    await simulateCardDrag("c_high_1", "c_high_2", list.id);

    expect(getListCardTitles(container, list.title)).toEqual(["High Second", "High First"]);

    const stored = loadBoardFromStorage(project.id)
      .cards.filter((c) => c.list_id === list.id)
      .sort(byPosition);
    expect(stored.map((c) => c.id)).toEqual(["c_low_1", "c_low_2", "c_high_2", "c_high_1"]);
    expect(stored.map((c) => c.position)).toEqual([1000, 2000, 3000, 4000]);

    // Clearing the filter confirms full DOM order preserves hidden cards' relative order
    await act(async () => {
      findButtonByText(filterGroup, "All").click();
    });
    await flush();

    expect(getListCardTitles(container, list.title)).toEqual([
      "Low Hidden One",
      "Low Hidden Two",
      "High Second",
      "High First",
    ]);
  });

  it("cross-list drop keeps the onDragOver insertion slot (does not re-move in onDragEnd)", async () => {
    const project = createProject("Cross-List Slot");
    const initial = loadBoardFromStorage(project.id);
    const [listA, listB] = [...initial.lists].sort(byPosition);
    const sourceList = listA!;
    const targetList = listB!;
    const now = "2026-12-01T12:00:00.000Z";

    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "c_a1",
          list_id: sourceList.id,
          title: "Card A1",
          description: null,
          priority: "medium",
          position: 1000,
          created_at: now,
        },
        {
          id: "c_b1",
          list_id: targetList.id,
          title: "Card B1",
          description: null,
          priority: "medium",
          position: 1000,
          created_at: now,
        },
        {
          id: "c_b2",
          list_id: targetList.id,
          title: "Card B2",
          description: null,
          priority: "medium",
          position: 2000,
          created_at: now,
        },
      ],
    };

    await renderBoardRoute(project.id, seeded);
    expect(getListCardTitles(container, sourceList.title)).toEqual(["Card A1"]);
    expect(getListCardTitles(container, targetList.title)).toEqual(["Card B1", "Card B2"]);

    const startEvent = {
      active: {
        id: "c_a1",
        data: { current: { type: "card", listId: sourceList.id } },
        rect: { current: { initial: null, translated: null } },
      },
      activatorEvent: new Event("pointerdown"),
    } as unknown as DragStartEvent;

    await act(async () => {
      capturedDndProps?.onDragStart?.(startEvent);
    });

    const overEvent = {
      active: {
        id: "c_a1",
        data: { current: { type: "card", listId: sourceList.id } },
        rect: { current: { initial: null, translated: null } },
      },
      over: {
        id: "c_b2",
        data: { current: { type: "card", listId: targetList.id } },
        rect: { width: 200, height: 60, top: 0, left: 0, right: 200, bottom: 60 },
        disabled: false,
      },
      collisions: null,
      delta: { x: 200, y: 0 },
      activatorEvent: new Event("pointermove"),
    } as unknown as DragOverEvent;

    await act(async () => {
      capturedDndProps?.onDragOver?.(overEvent);
    });
    await flush();

    // After onDragOver, Card A1's sortable re-renders with listId = targetList.id.
    const endEvent = {
      active: {
        id: "c_a1",
        data: { current: { type: "card", listId: targetList.id } },
        rect: { current: { initial: null, translated: null } },
      },
      over: {
        id: "c_b2",
        data: { current: { type: "card", listId: targetList.id } },
        rect: { width: 200, height: 60, top: 0, left: 0, right: 200, bottom: 60 },
        disabled: false,
      },
      collisions: null,
      delta: { x: 200, y: 0 },
      activatorEvent: new Event("pointerup"),
    } as unknown as DragEndEvent;

    await act(async () => {
      capturedDndProps?.onDragEnd?.(endEvent);
    });
    await flush();

    expect(getListCardTitles(container, sourceList.title)).toEqual([]);
    expect(getListCardTitles(container, targetList.title)).toEqual([
      "Card B1",
      "Card A1",
      "Card B2",
    ]);

    const storedTarget = loadBoardFromStorage(project.id)
      .cards.filter((c) => c.list_id === targetList.id)
      .sort(byPosition);
    expect(storedTarget.map((c) => c.id)).toEqual(["c_b1", "c_a1", "c_b2"]);
    expect(storedTarget.map((c) => c.position)).toEqual([1000, 2000, 3000]);
  });
});
