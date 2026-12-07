import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ascii-ocean/AsciiBackground", () => ({
  AsciiBackground: () => null,
}));

import { routeTree } from "@/routeTree.gen";
import { Board } from "@/components/board/Board";
import {
  boardQueryKey,
  byPosition,
  createProject,
  getBoardProgress,
  getProjectProgressSummary,
  isCardDone,
  isDoneList,
  listProjects,
  loadBoardFromStorage,
  saveBoardToStorage,
  setActiveProjectId,
  useBoardActions,
  type BoardData,
  type Card,
  type List,
} from "@/components/board/board-data";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
}

function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  descriptor?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

function findButtonByText(container: ParentNode, text: string): HTMLButtonElement {
  const buttons = Array.from(container.querySelectorAll("button"));
  const match = buttons.find((btn) => btn.textContent?.trim() === text);
  if (!match) {
    throw new Error(`Button with text "${text}" not found`);
  }
  return match;
}

function findByText(container: ParentNode, text: string): HTMLElement | null {
  const elements = Array.from(container.querySelectorAll("*"));
  return (
    (elements.find((el) => {
      if (el.children.length > 0 && el.tagName !== "BUTTON" && el.tagName !== "SPAN") {
        const directText = Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent ?? "")
          .join("")
          .trim();
        return directText === text;
      }
      return el.textContent?.trim() === text;
    }) as HTMLElement | undefined) ?? null
  );
}

function makeBoard(overrides?: Partial<BoardData>): BoardData {
  const now = "2026-12-01T12:00:00.000Z";
  return {
    board: {
      id: "board_test",
      title: "Test Board",
      owner_id: "local",
      created_at: now,
    },
    lists: [
      {
        id: "l_backlog",
        board_id: "board_test",
        title: "Backlog",
        position: 1000,
        created_at: now,
      },
      {
        id: "l_progress",
        board_id: "board_test",
        title: "In progress",
        position: 2000,
        created_at: now,
      },
      { id: "l_done", board_id: "board_test", title: "Done", position: 3000, created_at: now },
    ],
    cards: [],
    ...overrides,
  };
}

function makeCard(partial: Partial<Card> & Pick<Card, "id" | "list_id" | "title">): Card {
  return {
    description: null,
    priority: null,
    label_color: null,
    position: 1000,
    created_at: "2026-12-01T12:00:00.000Z",
    ...partial,
  };
}

function makeList(partial: Partial<List> & Pick<List, "id" | "title" | "position">): List {
  return {
    board_id: "board_test",
    created_at: "2026-12-01T12:00:00.000Z",
    ...partial,
  };
}

function MoveCardTestButton({
  projectId,
  cardId,
  toListId,
}: {
  projectId: string;
  cardId: string;
  toListId: string;
}) {
  const actions = useBoardActions(projectId);
  const [moved, setMoved] = useState(false);
  return (
    <button
      type="button"
      data-testid="move-card-to-done-harness"
      onClick={() => {
        actions.moveCardLocal(cardId, toListId, 0);
        setMoved(true);
      }}
    >
      {moved ? "Moved" : "Move to Done"}
    </button>
  );
}

describe("board telemetry & progress calculations", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("computes starter board progress (1/4 done, 25%, hasDoneList: true)", () => {
    const projects = listProjects();
    expect(projects).toHaveLength(1);
    const starterId = projects[0]!.id;

    const data = loadBoardFromStorage(starterId);
    const progress = getBoardProgress(data);

    expect(progress.totalCards).toBe(4);
    expect(progress.doneCards).toBe(1);
    expect(progress.remainingCards).toBe(3);
    expect(progress.completionPercent).toBe(25);
    expect(progress.hasDoneList).toBe(true);
    expect(progress.subtasks).toBeNull();
    expect(progress.dueDates).toBeNull();

    expect(
      progress.byList.map((item) => ({ title: item.title, total: item.total, done: item.done })),
    ).toEqual([
      { title: "Backlog", total: 2, done: 0 },
      { title: "In progress", total: 1, done: 0 },
      { title: "Done", total: 1, done: 1 },
    ]);

    expect(getProjectProgressSummary(starterId)).toEqual({
      projectId: starterId,
      totalCards: 4,
      doneCards: 1,
      remainingCards: 3,
      completionPercent: 25,
    });
  });

  it("handles a 0-card empty board without NaN", () => {
    const emptyProject = createProject("Empty Abyss");
    const emptyBoard = loadBoardFromStorage(emptyProject.id);
    const progress = getBoardProgress(emptyBoard);

    expect(progress.totalCards).toBe(0);
    expect(progress.doneCards).toBe(0);
    expect(progress.remainingCards).toBe(0);
    expect(progress.completionPercent).toBe(0);
    expect(Number.isNaN(progress.completionPercent)).toBe(false);
    expect(progress.hasDoneList).toBe(true);
    expect(progress.subtasks).toBeNull();
    expect(progress.dueDates).toBeNull();

    expect(getProjectProgressSummary(emptyProject.id)).toEqual({
      projectId: emptyProject.id,
      totalCards: 0,
      doneCards: 0,
      remainingCards: 0,
      completionPercent: 0,
    });
  });

  it("reports 0% and hasDoneList: false when a board has no Done list", () => {
    const board = makeBoard({
      lists: [
        makeList({ id: "l_todo", title: "To Do", position: 1000 }),
        makeList({ id: "l_doing", title: "Doing", position: 2000 }),
      ],
      cards: [
        makeCard({ id: "c1", list_id: "l_todo", title: "Task 1" }),
        makeCard({ id: "c2", list_id: "l_doing", title: "Task 2" }),
      ],
    });

    const progress = getBoardProgress(board);
    expect(progress.hasDoneList).toBe(false);
    expect(progress.totalCards).toBe(2);
    expect(progress.doneCards).toBe(0);
    expect(progress.remainingCards).toBe(2);
    expect(progress.completionPercent).toBe(0);
  });

  it("supports case-insensitive Done list matching and explicit is_done / completed overrides", () => {
    const upperDone = makeList({ id: "l_upper", title: "DONE", position: 1000 });
    const paddedDone = makeList({ id: "l_padded", title: "  done  ", position: 2000 });
    const shippedOverride = makeList({
      id: "l_shipped",
      title: "Shipped",
      position: 3000,
      is_done: true,
    });
    const fakeDone = makeList({
      id: "l_fake_done",
      title: "Done",
      position: 4000,
      is_done: false,
    });
    const backlog = makeList({ id: "l_backlog", title: "Backlog", position: 5000 });

    expect(isDoneList(upperDone)).toBe(true);
    expect(isDoneList(paddedDone)).toBe(true);
    expect(isDoneList(shippedOverride)).toBe(true);
    expect(isDoneList(fakeDone)).toBe(false);
    expect(isDoneList(backlog)).toBe(false);

    const cardCompletedInBacklog = makeCard({
      id: "c_backlog_done",
      list_id: backlog.id,
      title: "Completed early",
      completed: true,
    });
    const cardIncompleteInDone = makeCard({
      id: "c_done_reopened",
      list_id: upperDone.id,
      title: "Reopened task",
      completed: false,
    });
    const cardInShipped = makeCard({
      id: "c_shipped",
      list_id: shippedOverride.id,
      title: "Shipped task",
    });
    const cardInPaddedDone = makeCard({
      id: "c_padded",
      list_id: paddedDone.id,
      title: "Padded done task",
    });
    const cardInFakeDone = makeCard({
      id: "c_fake_done",
      list_id: fakeDone.id,
      title: "Not actually done",
    });

    expect(isCardDone(cardCompletedInBacklog, backlog)).toBe(true);
    expect(isCardDone(cardIncompleteInDone, upperDone)).toBe(false);
    expect(isCardDone(cardInShipped, shippedOverride)).toBe(true);
    expect(isCardDone(cardInPaddedDone, paddedDone)).toBe(true);
    expect(isCardDone(cardInFakeDone, fakeDone)).toBe(false);

    const board = makeBoard({
      lists: [backlog, fakeDone, shippedOverride, paddedDone, upperDone],
      cards: [
        cardCompletedInBacklog,
        cardIncompleteInDone,
        cardInShipped,
        cardInPaddedDone,
        cardInFakeDone,
      ],
    });

    const progress = getBoardProgress(board);
    expect(progress.hasDoneList).toBe(true);
    expect(progress.totalCards).toBe(5);
    expect(progress.doneCards).toBe(3);
    expect(progress.remainingCards).toBe(2);
    expect(progress.completionPercent).toBe(60);
    // byList is sorted by list.position
    expect(progress.byList.map((item) => item.listId)).toEqual([
      upperDone.id,
      paddedDone.id,
      shippedOverride.id,
      fakeDone.id,
      backlog.id,
    ]);
  });

  it("computes byList, byPriority, byLabel, and conditional subtasks and dueDates breakdowns", () => {
    const now = new Date("2026-12-07T12:00:00.000Z");

    const boardWithoutExtras = makeBoard({
      cards: [
        makeCard({
          id: "b1",
          list_id: "l_backlog",
          title: "No extras",
          subtasks: [],
          due_date: "   ",
        }),
      ],
    });
    const noExtrasProgress = getBoardProgress(boardWithoutExtras, now);
    expect(noExtrasProgress.subtasks).toBeNull();
    expect(noExtrasProgress.dueDates).toBeNull();

    const board = makeBoard({
      cards: [
        makeCard({
          id: "c_high_purple",
          list_id: "l_backlog",
          title: "Overdue high purple",
          priority: "high",
          label_color: "purple",
          due_date: "2026-12-06T12:00:00.000Z", // overdue (< now)
          subtasks: [
            { id: "s1", title: "Sub 1", done: true },
            { id: "s2", title: "Sub 2", done: false },
          ],
        }),
        makeCard({
          id: "c_med_cyan",
          list_id: "l_progress",
          title: "Due soon med cyan",
          priority: "medium",
          label_color: "cyan",
          due_date: "2026-12-08T12:00:00.000Z", // within 48h window
          subtasks: [{ id: "s3", title: "Sub 3", done: true }],
        }),
        makeCard({
          id: "c_low_emerald_done",
          list_id: "l_done",
          title: "Done low emerald",
          priority: "low",
          label_color: "emerald",
          due_date: "2026-12-05T00:00:00.000Z", // completedWithDueDate, not overdue
        }),
        makeCard({
          id: "c_none_amber",
          list_id: "l_backlog",
          title: "Later none amber",
          priority: null,
          label_color: "amber",
          due_date: "2026-12-20T00:00:00.000Z", // beyond 48h window
        }),
        makeCard({
          id: "c_rose_done",
          list_id: "l_done",
          title: "Done rose",
          priority: "high",
          label_color: "rose",
        }),
        makeCard({
          id: "c_blue",
          list_id: "l_backlog",
          title: "Backlog blue",
          priority: "low",
          label_color: "blue",
        }),
        makeCard({
          id: "c_unlabeled",
          list_id: "l_progress",
          title: "Unlabeled",
          priority: null,
          label_color: null,
        }),
      ],
    });

    const progress = getBoardProgress(board, now);

    expect(progress.byList).toEqual([
      { listId: "l_backlog", title: "Backlog", isDoneList: false, total: 3, done: 0, remaining: 3 },
      {
        listId: "l_progress",
        title: "In progress",
        isDoneList: false,
        total: 2,
        done: 0,
        remaining: 2,
      },
      { listId: "l_done", title: "Done", isDoneList: true, total: 2, done: 2, remaining: 0 },
    ]);

    expect(progress.byPriority).toEqual([
      { priority: "high", label: "High", total: 2, done: 1, remaining: 1 },
      { priority: "medium", label: "Medium", total: 1, done: 0, remaining: 1 },
      { priority: "low", label: "Low", total: 2, done: 1, remaining: 1 },
      { priority: "none", label: "None", total: 2, done: 0, remaining: 2 },
    ]);

    expect(progress.byLabel).toEqual([
      { color: "purple", label: "Purple", total: 1, done: 0, remaining: 1 },
      { color: "cyan", label: "Cyan", total: 1, done: 0, remaining: 1 },
      { color: "emerald", label: "Emerald", total: 1, done: 1, remaining: 0 },
      { color: "amber", label: "Amber", total: 1, done: 0, remaining: 1 },
      { color: "rose", label: "Rose", total: 1, done: 1, remaining: 0 },
      { color: "blue", label: "Blue", total: 1, done: 0, remaining: 1 },
      { color: "none", label: "None", total: 1, done: 0, remaining: 1 },
    ]);

    expect(progress.subtasks).toEqual({
      total: 3,
      done: 2,
      remaining: 1,
      completionPercent: 67,
    });

    expect(progress.dueDates).toEqual({
      withDueDate: 4,
      overdue: 1,
      dueSoon: 1,
      completedWithDueDate: 1,
    });
  });
});

describe("Project selector & Board telemetry UI", () => {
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

  beforeEach(() => {
    window.localStorage.clear();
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
  });

  it("renders local completion stats and progressbars on / for starter, empty, and seeded projects", async () => {
    const starter = listProjects()[0]!;
    const emptyProject = createProject("Empty Trench");
    const seededProject = createProject("Coral Reef Survey");
    const seededData = loadBoardFromStorage(seededProject.id);
    const [backlogList, , doneList] = [...seededData.lists].sort(byPosition);
    saveBoardToStorage(seededProject.id, {
      ...seededData,
      cards: [
        makeCard({ id: "s1", list_id: doneList!.id, title: "Done 1", position: 1000 }),
        makeCard({ id: "s2", list_id: doneList!.id, title: "Done 2", position: 2000 }),
        makeCard({ id: "s3", list_id: backlogList!.id, title: "Remaining 1", position: 1000 }),
      ],
    });

    const qc = makeQueryClient();
    const router = createRouter({
      routeTree,
      context: { queryClient: qc },
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    await router.load();

    await renderNode(<RouterProvider router={router} />);
    await flush();

    const starterText = container.querySelector(
      `[data-testid="project-progress-text-${starter.id}"]`,
    );
    expect(starterText?.textContent?.trim()).toBe("1/4 · 25%");
    expect(
      container.querySelector(
        `[role="progressbar"][aria-label="${starter.title} completion progress"]`,
      ),
    ).toHaveAttribute("aria-valuenow", "25");

    const emptyText = container.querySelector(
      `[data-testid="project-progress-text-${emptyProject.id}"]`,
    );
    expect(emptyText?.textContent?.trim()).toBe("0/0 · 0%");
    expect(
      container.querySelector(
        `[role="progressbar"][aria-label="${emptyProject.title} completion progress"]`,
      ),
    ).toHaveAttribute("aria-valuenow", "0");

    const seededText = container.querySelector(
      `[data-testid="project-progress-text-${seededProject.id}"]`,
    );
    expect(seededText?.textContent?.trim()).toBe("2/3 · 67%");
    expect(
      container.querySelector(
        `[role="progressbar"][aria-label="${seededProject.title} completion progress"]`,
      ),
    ).toHaveAttribute("aria-valuenow", "67");
  });

  async function renderBoardRoute(qc: QueryClient, extraChild?: ReactNode) {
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
        {extraChild}
      </QueryClientProvider>,
    );
    await flush();
  }

  it("displays live BoardHeader progress, updates immediately on card create/move/delete, and ignores active priority filters", async () => {
    const starter = listProjects()[0]!;
    setActiveProjectId(starter.id);
    const starterData = loadBoardFromStorage(starter.id);
    const doneList = [...starterData.lists].sort(byPosition).find((l) => l.title === "Done")!;
    const cardToMove = starterData.cards.find((c) => c.list_id !== doneList.id)!;

    const qc = makeQueryClient();
    qc.setQueryData(boardQueryKey(starter.id), starterData);

    await renderBoardRoute(
      qc,
      <MoveCardTestButton projectId={starter.id} cardId={cardToMove.id} toListId={doneList.id} />,
    );

    const getTrigger = () =>
      container.querySelector('[data-testid="board-progress-trigger"]') as HTMLButtonElement;
    const getHeaderProgressBar = () =>
      getTrigger().querySelector('[role="progressbar"]') as HTMLElement;

    // Starter board: 1/4 done · 25%
    expect(getTrigger().textContent).toContain("1/4 done · 25%");
    expect(getHeaderProgressBar()).toHaveAttribute("aria-valuenow", "25");

    // Priority filters hide cards in columns, but header telemetry remains board-wide (1/4 done · 25%)
    const filterGroup = container.querySelector('[role="group"][aria-label="Filter by priority"]')!;
    for (const label of ["High", "Low", "None"] as const) {
      await act(async () => {
        findButtonByText(filterGroup, label).click();
      });
      expect(getTrigger().textContent).toContain("1/4 done · 25%");
      expect(getHeaderProgressBar()).toHaveAttribute("aria-valuenow", "25");
    }
    await act(async () => {
      findButtonByText(filterGroup, "All").click();
    });

    // Create a card in Backlog via CardComposer -> 1/5 done · 20%
    const addButtons = Array.from(container.querySelectorAll("button")).filter(
      (b) => b.textContent?.trim() === "+ Add a card",
    );
    await act(async () => {
      addButtons[0]!.click();
    });
    const titleInput = container.querySelector(
      'input[placeholder="Enter a title for this card…"]',
    ) as HTMLInputElement;
    await act(async () => {
      setNativeValue(titleInput, "Verify deep-sea telemetry");
      findButtonByText(container, "Add card").click();
    });
    expect(getTrigger().textContent).toContain("1/5 done · 20%");
    expect(getHeaderProgressBar()).toHaveAttribute("aria-valuenow", "20");

    // Move an existing card into Done -> 2/5 done · 40%
    await act(async () => {
      (
        container.querySelector('[data-testid="move-card-to-done-harness"]') as HTMLButtonElement
      ).click();
    });
    expect(getTrigger().textContent).toContain("2/5 done · 40%");
    expect(getHeaderProgressBar()).toHaveAttribute("aria-valuenow", "40");

    // Delete the newly created card via CardDetail -> 2/4 done · 50%
    const createdCardEl = findByText(container, "Verify deep-sea telemetry")!;
    await act(async () => {
      createdCardEl.click();
    });
    await act(async () => {
      findButtonByText(document.body, "Delete card").click();
    });
    expect(getTrigger().textContent).toContain("2/4 done · 50%");
    expect(getHeaderProgressBar()).toHaveAttribute("aria-valuenow", "50");
  });

  it("opens TelemetryDashboard dialog with all chart sections and optional subtask/due-date summaries", async () => {
    const project = createProject("Telemetry Modal Board");
    setActiveProjectId(project.id);
    const initial = loadBoardFromStorage(project.id);
    const [backlog, inProgress, done] = [...initial.lists].sort(byPosition);

    const seeded: BoardData = {
      ...initial,
      cards: [
        makeCard({
          id: "t1",
          list_id: backlog!.id,
          title: "Backlog high purple",
          priority: "high",
          label_color: "purple",
          due_date: "2020-01-01T00:00:00.000Z",
          subtasks: [
            { id: "st1", title: "Step 1", done: true },
            { id: "st2", title: "Step 2", done: false },
          ],
        }),
        makeCard({
          id: "t2",
          list_id: inProgress!.id,
          title: "In progress med",
          priority: "medium",
          label_color: "cyan",
        }),
        makeCard({
          id: "t3",
          list_id: done!.id,
          title: "Done low emerald",
          priority: "low",
          label_color: "emerald",
        }),
      ],
    };
    saveBoardToStorage(project.id, seeded);

    const qc = makeQueryClient();
    qc.setQueryData(boardQueryKey(project.id), seeded);

    await renderBoardRoute(qc);

    const trigger = container.querySelector(
      '[data-testid="board-progress-trigger"]',
    ) as HTMLButtonElement;
    expect(trigger.textContent).toContain("1/3 done · 33%");

    await act(async () => {
      trigger.click();
    });
    await flush();

    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(dialog).not.toBeNull();
    expect(dialog!.textContent).toContain("Telemetry Modal Board — Telemetry");
    expect(dialog!.textContent).toContain("1/3 · 33%");
    expect(dialog!.textContent).toContain("Done vs. Remaining");
    expect(dialog!.textContent).toContain("Cards per List");
    expect(dialog!.textContent).toContain("Priority Mix");
    expect(dialog!.textContent).toContain("Label Breakdown");
    expect(dialog!.textContent).toContain("Subtasks");
    expect(dialog!.textContent).toContain("1/2 · 50%");
    expect(dialog!.textContent).toContain("Due dates");
    expect(dialog!.textContent).toContain("Overdue:");
  });

  it("opens TelemetryDashboard cleanly on a 0-card board without NaN or crash", async () => {
    const emptyProject = createProject("Zero Card Telemetry");
    setActiveProjectId(emptyProject.id);
    const emptyBoard = loadBoardFromStorage(emptyProject.id);

    const qc = makeQueryClient();
    qc.setQueryData(boardQueryKey(emptyProject.id), emptyBoard);

    await renderBoardRoute(qc);

    const trigger = container.querySelector(
      '[data-testid="board-progress-trigger"]',
    ) as HTMLButtonElement;
    expect(trigger.textContent).toContain("0/0 done · 0%");
    expect(trigger.querySelector('[role="progressbar"]')).toHaveAttribute("aria-valuenow", "0");

    await act(async () => {
      trigger.click();
    });
    await flush();

    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(dialog).not.toBeNull();
    expect(dialog!.textContent).toContain("Zero Card Telemetry — Telemetry");
    expect(dialog!.textContent).toContain("No cards yet — 0/0 done · 0%");
    expect(dialog!.textContent).toContain("Done vs. Remaining");
    expect(dialog!.textContent).toContain("Cards per List");
    expect(dialog!.textContent).toContain("Priority Mix");
    expect(dialog!.textContent).toContain("Label Breakdown");
    expect(dialog!.textContent).not.toContain("NaN");
  });
});
