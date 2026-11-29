import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  boardQueryKey,
  byPosition,
  createProject,
  loadBoardFromStorage,
  saveBoardToStorage,
  useBoard,
  type BoardData,
} from "@/components/board/board-data";
import { Board } from "@/components/board/Board";
import { CardDetail } from "@/components/board/CardDetail";
import { ListColumn } from "@/components/board/ListColumn";
import { PriorityBadge } from "@/components/board/PriorityBadge";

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
        // Prefer leaf-ish nodes unless button/span with dot+label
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

function BoardColumnHarness({ projectId }: { projectId: string }) {
  const { data } = useBoard(projectId);
  const [openCardId, setOpenCardId] = useState<string | null>(null);

  if (!data) return null;
  const firstList = [...data.lists].sort(byPosition)[0];
  if (!firstList) return null;

  const listCards = data.cards.filter((c) => c.list_id === firstList.id).sort(byPosition);
  const detailCard = openCardId ? (data.cards.find((c) => c.id === openCardId) ?? null) : null;

  return (
    <>
      <ListColumn list={firstList} cards={listCards} onCardClick={setOpenCardId} />
      {detailCard && <CardDetail card={detailCard} onClose={() => setOpenCardId(null)} />}
    </>
  );
}

describe("board cards priority & composer", () => {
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

  it("renders PriorityBadge labels for low/medium/high and nothing when unset", async () => {
    await renderNode(
      <div>
        <PriorityBadge priority="low" />
        <PriorityBadge priority="medium" />
        <PriorityBadge priority="high" />
        <PriorityBadge priority={null} />
        <PriorityBadge />
      </div>,
    );

    expect(findByText(container, "LOW")).toBeInTheDocument();
    expect(findByText(container, "MED")).toBeInTheDocument();
    expect(findByText(container, "HIGH")).toBeInTheDocument();
    expect(container.querySelectorAll("span > span")).toHaveLength(3);
  });

  it("CardComposer creates a card with title, description, and priority and persists it", async () => {
    const project = createProject("Composer Test");
    const qc = makeQueryClient();

    await renderNode(
      <QueryClientProvider client={qc}>
        <BoardColumnHarness projectId={project.id} />
      </QueryClientProvider>,
    );
    await flush();

    const addButton = findButtonByText(container, "+ Add a card");
    await act(async () => {
      addButton.click();
    });

    const titleInput = container.querySelector(
      'input[placeholder="Enter a title for this card…"]',
    ) as HTMLInputElement;
    const descInput = container.querySelector(
      'textarea[placeholder="Add a description (optional)…"]',
    ) as HTMLTextAreaElement;
    const priorityGroup = container.querySelector('[role="group"][aria-label="Priority"]')!;

    expect(titleInput).toBeInTheDocument();
    expect(descInput).toBeInTheDocument();

    await act(async () => {
      setNativeValue(titleInput, "Deploy hydrophone array");
      setNativeValue(descInput, "Anchor at 1200m depth");
      findButtonByText(priorityGroup, "High").click();
    });

    await act(async () => {
      findButtonByText(container, "Add card").click();
    });

    expect(findByText(container, "Deploy hydrophone array")).toBeInTheDocument();
    expect(findByText(container, "Anchor at 1200m depth")).toBeInTheDocument();
    expect(findByText(container, "HIGH")).toBeInTheDocument();

    // Form resets and refocuses title input for quick consecutive entry
    expect(titleInput).toHaveValue("");
    expect(descInput).toHaveValue("");
    expect(findButtonByText(priorityGroup, "None")).toHaveAttribute("aria-pressed", "true");
    expect(document.activeElement).toBe(titleInput);

    const persisted = loadBoardFromStorage(project.id);
    expect(persisted.cards).toHaveLength(1);
    expect(persisted.cards[0]).toMatchObject({
      title: "Deploy hydrophone array",
      description: "Anchor at 1200m depth",
      priority: "high",
    });

    // Escape closes and resets the composer
    await act(async () => {
      setNativeValue(titleInput, "Draft");
      titleInput.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    expect(findButtonByText(container, "+ Add a card")).toBeInTheDocument();
  });

  it("renders PriorityBadge on BoardCard and allows editing and clearing priority in CardDetail", async () => {
    const project = createProject("Detail Test");
    const initial = loadBoardFromStorage(project.id);
    const listId = initial.lists[0]!.id;
    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "c_1",
          list_id: listId,
          title: "Inspect sonar dome",
          description: "Check hull seals",
          priority: "low",
          position: 1000,
          created_at: new Date().toISOString(),
        },
      ],
    };
    saveBoardToStorage(project.id, seeded);

    const qc = makeQueryClient();
    qc.setQueryData(boardQueryKey(project.id), seeded);

    await renderNode(
      <QueryClientProvider client={qc}>
        <BoardColumnHarness projectId={project.id} />
      </QueryClientProvider>,
    );

    const cardTitle = findByText(container, "Inspect sonar dome")!;
    expect(cardTitle).toBeInTheDocument();
    expect(findByText(container, "LOW")).toBeInTheDocument();

    await act(async () => {
      cardTitle.click();
    });

    const priorityGroup = container.querySelector('[role="group"][aria-label="Priority"]')!;
    expect(findButtonByText(priorityGroup, "Low")).toHaveAttribute("aria-pressed", "true");

    // Edit priority to medium
    await act(async () => {
      findButtonByText(priorityGroup, "Med").click();
    });
    await flush();
    expect(findButtonByText(priorityGroup, "Med")).toHaveAttribute("aria-pressed", "true");
    expect(loadBoardFromStorage(project.id).cards[0]?.priority).toBe("medium");
    expect(findByText(container, "MED")).toBeInTheDocument();

    // Clear priority to None
    await act(async () => {
      findButtonByText(priorityGroup, "None").click();
    });
    await flush();
    expect(findButtonByText(priorityGroup, "None")).toHaveAttribute("aria-pressed", "true");
    expect(loadBoardFromStorage(project.id).cards[0]?.priority).toBeNull();
    expect(findByText(container, "MED")).toBeNull();
  });

  it("loads legacy localStorage cards without priority field cleanly", async () => {
    const project = createProject("Legacy Test");
    const initial = loadBoardFromStorage(project.id);
    const listId = initial.lists[0]!.id;

    // Persist raw JSON omitting `priority` completely, matching pre-feature localStorage data
    const legacyPayload = {
      board: initial.board,
      lists: initial.lists,
      cards: [
        {
          id: "legacy_card_1",
          list_id: listId,
          title: "Legacy task without priority",
          description: null,
          position: 1000,
          created_at: new Date().toISOString(),
        },
      ],
    };
    window.localStorage.setItem(
      `shark_board_project_data_${project.id}`,
      JSON.stringify(legacyPayload),
    );

    const loaded = loadBoardFromStorage(project.id);
    expect(loaded.cards).toHaveLength(1);
    expect(loaded.cards[0]?.priority).toBeUndefined();

    const qc = makeQueryClient();
    await renderNode(
      <QueryClientProvider client={qc}>
        <BoardColumnHarness projectId={project.id} />
      </QueryClientProvider>,
    );
    await flush();

    const cardTitle = findByText(container, "Legacy task without priority")!;
    expect(cardTitle).toBeInTheDocument();
    expect(findByText(container, "LOW")).toBeNull();
    expect(findByText(container, "MED")).toBeNull();
    expect(findByText(container, "HIGH")).toBeNull();

    await act(async () => {
      cardTitle.click();
    });
    const priorityGroup = container.querySelector('[role="group"][aria-label="Priority"]')!;
    expect(findButtonByText(priorityGroup, "None")).toHaveAttribute("aria-pressed", "true");

    // Updating priority on a legacy card upgrades it cleanly
    await act(async () => {
      findButtonByText(priorityGroup, "High").click();
    });
    await flush();
    expect(loadBoardFromStorage(project.id).cards[0]?.priority).toBe("high");
    expect(findByText(container, "HIGH")).toBeInTheDocument();
  });

  it("filters board cards by priority and displays visible/total counts per column", async () => {
    const project = createProject("Filter Test");
    const initial = loadBoardFromStorage(project.id);
    const [list1, list2] = [...initial.lists].sort(byPosition);
    const now = new Date().toISOString();

    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "f_high_1",
          list_id: list1!.id,
          title: "High priority task",
          description: null,
          priority: "high",
          position: 1000,
          created_at: now,
        },
        {
          id: "f_med_1",
          list_id: list1!.id,
          title: "Medium priority task",
          description: null,
          priority: "medium",
          position: 2000,
          created_at: now,
        },
        {
          id: "f_low_1",
          list_id: list1!.id,
          title: "Low priority task",
          description: null,
          priority: "low",
          position: 3000,
          created_at: now,
        },
        {
          id: "f_none_1",
          list_id: list1!.id,
          title: "Unassigned priority task",
          description: null,
          priority: null,
          position: 4000,
          created_at: now,
        },
        {
          id: "f_high_2",
          list_id: list2!.id,
          title: "Second list high task",
          description: null,
          priority: "high",
          position: 1000,
          created_at: now,
        },
      ],
    };
    saveBoardToStorage(project.id, seeded);

    const qc = makeQueryClient();
    qc.setQueryData(boardQueryKey(project.id), seeded);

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

    const filterGroup = container.querySelector('[role="group"][aria-label="Filter by priority"]')!;
    expect(filterGroup).toBeInTheDocument();
    expect(findButtonByText(filterGroup, "All")).toHaveAttribute("aria-pressed", "true");

    const getColumnCounts = () =>
      Array.from(
        container.querySelectorAll("div.glass > div > span.text-xs.text-muted-foreground"),
      ).map((el) => el.textContent?.trim());

    expect(getColumnCounts()).toEqual(["4", "1", "0"]);
    expect(findByText(container, "High priority task")).toBeInTheDocument();
    expect(findByText(container, "Medium priority task")).toBeInTheDocument();
    expect(findByText(container, "Low priority task")).toBeInTheDocument();
    expect(findByText(container, "Unassigned priority task")).toBeInTheDocument();
    expect(findByText(container, "Second list high task")).toBeInTheDocument();

    // Filter: High
    await act(async () => {
      findButtonByText(filterGroup, "High").click();
    });
    expect(findButtonByText(filterGroup, "High")).toHaveAttribute("aria-pressed", "true");
    expect(getColumnCounts()).toEqual(["1/4", "1/1", "0/0"]);
    expect(findByText(container, "High priority task")).toBeInTheDocument();
    expect(findByText(container, "Second list high task")).toBeInTheDocument();
    expect(findByText(container, "Medium priority task")).toBeNull();
    expect(findByText(container, "Low priority task")).toBeNull();
    expect(findByText(container, "Unassigned priority task")).toBeNull();

    // Filter: Medium
    await act(async () => {
      findButtonByText(filterGroup, "Medium").click();
    });
    expect(findButtonByText(filterGroup, "Medium")).toHaveAttribute("aria-pressed", "true");
    expect(getColumnCounts()).toEqual(["1/4", "0/1", "0/0"]);
    expect(findByText(container, "Medium priority task")).toBeInTheDocument();
    expect(findByText(container, "High priority task")).toBeNull();

    // Filter: Low
    await act(async () => {
      findButtonByText(filterGroup, "Low").click();
    });
    expect(findButtonByText(filterGroup, "Low")).toHaveAttribute("aria-pressed", "true");
    expect(getColumnCounts()).toEqual(["1/4", "0/1", "0/0"]);
    expect(findByText(container, "Low priority task")).toBeInTheDocument();
    expect(findByText(container, "Medium priority task")).toBeNull();

    // Filter: None
    await act(async () => {
      findButtonByText(filterGroup, "None").click();
    });
    expect(findButtonByText(filterGroup, "None")).toHaveAttribute("aria-pressed", "true");
    expect(getColumnCounts()).toEqual(["1/4", "0/1", "0/0"]);
    expect(findByText(container, "Unassigned priority task")).toBeInTheDocument();
    expect(findByText(container, "Low priority task")).toBeNull();

    // Reset to All
    await act(async () => {
      findButtonByText(filterGroup, "All").click();
    });
    expect(findButtonByText(filterGroup, "All")).toHaveAttribute("aria-pressed", "true");
    expect(getColumnCounts()).toEqual(["4", "1", "0"]);
    expect(findByText(container, "Unassigned priority task")).toBeInTheDocument();
    expect(findByText(container, "High priority task")).toBeInTheDocument();
  });
});
