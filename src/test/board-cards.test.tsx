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
  getActiveProjectId,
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
      <ListColumn
        list={firstList}
        cards={listCards}
        projectId={projectId}
        onCardClick={setOpenCardId}
      />
      {detailCard && (
        <CardDetail
          card={detailCard}
          projectId={projectId}
          lists={data.lists}
          onClose={() => setOpenCardId(null)}
        />
      )}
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
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1024,
    });
    vi.restoreAllMocks();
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
    const priorityGroup = container.querySelector('[role="group"][aria-label="Priority"]')!;

    expect(titleInput).toBeInTheDocument();
    // Description input is collapsed initially (R2)
    expect(
      container.querySelector('textarea[placeholder="Add a description (optional)…"]'),
    ).toBeNull();

    // Reveal description via Ctrl+Enter in title input
    await act(async () => {
      titleInput.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    const descInput = container.querySelector(
      'textarea[placeholder="Add a description (optional)…"]',
    ) as HTMLTextAreaElement;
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

    // Form resets, collapses description, and refocuses title input for quick consecutive entry
    expect(titleInput).toHaveValue("");
    expect(
      container.querySelector('textarea[placeholder="Add a description (optional)…"]'),
    ).toBeNull();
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

    const dialog = document.body.querySelector('[role="dialog"]')!;
    const priorityGroup = dialog.querySelector('[role="group"][aria-label="Priority"]')!;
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
    const dialog = document.body.querySelector('[role="dialog"]')!;
    const priorityGroup = dialog.querySelector('[role="group"][aria-label="Priority"]')!;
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

  it("selects a card label colour on creation, renders pill bar above title, and persists across reloads", async () => {
    const project = createProject("Label Persist Test");
    const qc1 = makeQueryClient();

    await renderNode(
      <QueryClientProvider client={qc1}>
        <BoardColumnHarness projectId={project.id} />
      </QueryClientProvider>,
    );
    await flush();

    await act(async () => {
      findButtonByText(container, "+ Add a card").click();
    });

    const titleInput = container.querySelector(
      'input[placeholder="Enter a title for this card…"]',
    ) as HTMLInputElement;
    const labelGroup = container.querySelector('[role="group"][aria-label="Label colour"]')!;
    expect(labelGroup).toBeInTheDocument();
    expect(findButtonByText(labelGroup, "None")).toHaveAttribute("aria-pressed", "true");

    const purpleBtn = labelGroup.querySelector('button[aria-label="Purple"]') as HTMLButtonElement;
    expect(purpleBtn).toBeInTheDocument();
    expect(purpleBtn).toHaveClass("card-label-purple");

    await act(async () => {
      setNativeValue(titleInput, "RDBMS - SQL");
      purpleBtn.click();
    });
    expect(purpleBtn).toHaveAttribute("aria-pressed", "true");

    await act(async () => {
      titleInput.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
    });

    // Pill bar renders above the title inside the card and has no text content
    const cardTitle = findByText(container, "RDBMS - SQL")!;
    expect(cardTitle).toBeInTheDocument();
    const cardEl = cardTitle.parentElement!;
    const pill = cardEl.querySelector('[data-label-color="purple"]') as HTMLElement;
    expect(pill).toBeInTheDocument();
    expect(pill).toHaveClass("card-label-purple");
    expect(pill.textContent).toBe("");
    // Pill precedes title in DOM order
    expect(pill.compareDocumentPosition(cardTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Selected label colour resets to None after card creation
    expect(findButtonByText(labelGroup, "None")).toHaveAttribute("aria-pressed", "true");

    // Persisted in localStorage
    const persisted = loadBoardFromStorage(project.id);
    expect(persisted.cards).toHaveLength(1);
    expect(persisted.cards[0]?.label_color).toBe("purple");

    // Simulate page reload with a fresh QueryClient and remount
    await act(async () => {
      root?.unmount();
      root = null;
    });

    const qc2 = makeQueryClient();
    await renderNode(
      <QueryClientProvider client={qc2}>
        <BoardColumnHarness projectId={project.id} />
      </QueryClientProvider>,
    );
    await flush();

    const reloadedTitle = findByText(container, "RDBMS - SQL")!;
    expect(reloadedTitle).toBeInTheDocument();
    const reloadedPill = reloadedTitle.parentElement!.querySelector('[data-label-color="purple"]');
    expect(reloadedPill).toBeInTheDocument();
    expect(reloadedPill).toHaveClass("card-label-purple");
  });

  it("allows changing and clearing a card label colour in CardDetail without rendering an empty pill bar", async () => {
    const project = createProject("Label Edit Test");
    const initial = loadBoardFromStorage(project.id);
    const listId = initial.lists[0]!.id;
    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "lbl_1",
          list_id: listId,
          title: "Calibrate trench beacon",
          description: null,
          priority: null,
          label_color: "cyan",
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

    const cardTitle = findByText(container, "Calibrate trench beacon")!;
    expect(cardTitle.parentElement!.querySelector('[data-label-color="cyan"]')).toBeInTheDocument();

    await act(async () => {
      cardTitle.click();
    });

    const dialog = document.body.querySelector('[role="dialog"]')!;
    const labelGroup = dialog.querySelector('[role="group"][aria-label="Label colour"]')!;
    const cyanBtn = labelGroup.querySelector('button[aria-label="Cyan"]') as HTMLButtonElement;
    const roseBtn = labelGroup.querySelector('button[aria-label="Rose"]') as HTMLButtonElement;
    expect(cyanBtn).toHaveAttribute("aria-pressed", "true");

    // Change colour from cyan to rose
    await act(async () => {
      roseBtn.click();
    });
    await flush();
    expect(roseBtn).toHaveAttribute("aria-pressed", "true");
    expect(loadBoardFromStorage(project.id).cards[0]?.label_color).toBe("rose");
    expect(cardTitle.parentElement!.querySelector('[data-label-color="rose"]')).toBeInTheDocument();
    expect(cardTitle.parentElement!.querySelector('[data-label-color="cyan"]')).toBeNull();

    // Clear colour via None button -> no empty pill bar rendered
    await act(async () => {
      findButtonByText(labelGroup, "None").click();
    });
    await flush();
    expect(findButtonByText(labelGroup, "None")).toHaveAttribute("aria-pressed", "true");
    expect(loadBoardFromStorage(project.id).cards[0]?.label_color).toBeNull();
    expect(cardTitle.parentElement!.querySelector("[data-label-color]")).toBeNull();
  });

  it("loads legacy localStorage cards without label_color cleanly and allows setting one", async () => {
    const project = createProject("Legacy Label Test");
    const initial = loadBoardFromStorage(project.id);
    const listId = initial.lists[0]!.id;

    const legacyPayload = {
      board: initial.board,
      lists: initial.lists,
      cards: [
        {
          id: "legacy_no_label_1",
          list_id: listId,
          title: "Legacy card without label",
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
    expect(loaded.cards[0]?.label_color).toBeUndefined();

    const qc = makeQueryClient();
    await renderNode(
      <QueryClientProvider client={qc}>
        <BoardColumnHarness projectId={project.id} />
      </QueryClientProvider>,
    );
    await flush();

    const cardTitle = findByText(container, "Legacy card without label")!;
    expect(cardTitle).toBeInTheDocument();
    expect(cardTitle.parentElement!.querySelector("[data-label-color]")).toBeNull();

    await act(async () => {
      cardTitle.click();
    });

    const dialog = document.body.querySelector('[role="dialog"]')!;
    const labelGroup = dialog.querySelector('[role="group"][aria-label="Label colour"]')!;
    expect(findButtonByText(labelGroup, "None")).toHaveAttribute("aria-pressed", "true");

    // Upgrade legacy card by assigning emerald label colour
    const emeraldBtn = labelGroup.querySelector(
      'button[aria-label="Emerald"]',
    ) as HTMLButtonElement;
    await act(async () => {
      emeraldBtn.click();
    });
    await flush();
    expect(loadBoardFromStorage(project.id).cards[0]?.label_color).toBe("emerald");
    expect(
      cardTitle.parentElement!.querySelector('[data-label-color="emerald"]'),
    ).toBeInTheDocument();
  });

  it("supports keyboard-driven card creation: collapsed description, Enter, Ctrl+Enter, and Shift+Enter", async () => {
    const project = createProject("Keyboard Flow Test");
    const qc = makeQueryClient();

    await renderNode(
      <QueryClientProvider client={qc}>
        <BoardColumnHarness projectId={project.id} />
      </QueryClientProvider>,
    );
    await flush();

    // Open composer -> description input is hidden initially
    await act(async () => {
      findButtonByText(container, "+ Add a card").click();
    });

    const titleInput = container.querySelector(
      'input[placeholder="Enter a title for this card…"]',
    ) as HTMLInputElement;
    expect(titleInput).toBeInTheDocument();
    expect(
      container.querySelector('textarea[placeholder="Add a description (optional)…"]'),
    ).toBeNull();

    // 1) Pressing Enter in title creates the card immediately
    await act(async () => {
      setNativeValue(titleInput, "Quick title-only card");
      titleInput.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
    });

    expect(findByText(container, "Quick title-only card")).toBeInTheDocument();
    expect(loadBoardFromStorage(project.id).cards).toHaveLength(1);
    expect(
      container.querySelector('textarea[placeholder="Add a description (optional)…"]'),
    ).toBeNull();

    // 2) Pressing Ctrl+Enter in title reveals and focuses description input
    await act(async () => {
      setNativeValue(titleInput, "Card with detailed notes");
      titleInput.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    const descInput = container.querySelector(
      'textarea[placeholder="Add a description (optional)…"]',
    ) as HTMLTextAreaElement;
    expect(descInput).toBeInTheDocument();
    expect(document.activeElement).toBe(descInput);

    // 3) Pressing Shift+Enter in description does NOT submit (leaves default newline behavior intact)
    let shiftEnterEvent!: KeyboardEvent;
    await act(async () => {
      setNativeValue(descInput, "Line one");
      shiftEnterEvent = new KeyboardEvent("keydown", {
        key: "Enter",
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      descInput.dispatchEvent(shiftEnterEvent);
    });

    expect(shiftEnterEvent.defaultPrevented).toBe(false);
    expect(loadBoardFromStorage(project.id).cards).toHaveLength(1);
    expect(findByText(container, "Card with detailed notes")).toBeNull();

    // Simulate the resulting multiline value and press plain Enter in description to create card
    await act(async () => {
      setNativeValue(descInput, "Line one\nLine two");
      descInput.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
    });

    expect(findByText(container, "Card with detailed notes")).toBeInTheDocument();
    const persisted = loadBoardFromStorage(project.id);
    expect(persisted.cards).toHaveLength(2);
    expect(persisted.cards[1]).toMatchObject({
      title: "Card with detailed notes",
      description: "Line one\nLine two",
    });

    // Description collapses back after creation and title input regains focus
    expect(
      container.querySelector('textarea[placeholder="Add a description (optional)…"]'),
    ).toBeNull();
    expect(document.activeElement).toBe(titleInput);

    // 4) Cancelling resets expanded description and selected label colour when reopened
    const labelGroup = container.querySelector('[role="group"][aria-label="Label colour"]')!;
    await act(async () => {
      (labelGroup.querySelector('button[aria-label="Amber"]') as HTMLButtonElement).click();
      titleInput.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(
      container.querySelector('textarea[placeholder="Add a description (optional)…"]'),
    ).toBeInTheDocument();

    await act(async () => {
      (container.querySelector('button[aria-label="Cancel"]') as HTMLButtonElement).click();
    });
    expect(findButtonByText(container, "+ Add a card")).toBeInTheDocument();

    // Reopen composer: description is collapsed again and label colour is reset to None
    await act(async () => {
      findButtonByText(container, "+ Add a card").click();
    });
    expect(
      container.querySelector('textarea[placeholder="Add a description (optional)…"]'),
    ).toBeNull();
    const reopenedLabelGroup = container.querySelector(
      '[role="group"][aria-label="Label colour"]',
    )!;
    expect(findButtonByText(reopenedLabelGroup, "None")).toHaveAttribute("aria-pressed", "true");
  });
});

async function renderBoardRoute(
  qc: QueryClient,
  renderNode: (node: ReactNode) => Promise<void>,
  flush: () => Promise<void>,
) {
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
  return router;
}

function getActiveMenu(): HTMLElement {
  const menus = Array.from(document.body.querySelectorAll<HTMLElement>('[role="menu"]'));
  const menu = menus.at(-1);
  if (!menu) {
    throw new Error("No open context menu found");
  }
  return menu;
}

function findMenuItem(menu: ParentNode, label: string): HTMLElement {
  const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  const match = items.find((el) => el.textContent?.trim() === label);
  if (!match) {
    throw new Error(`Menu item "${label}" not found`);
  }
  return match;
}

async function openContextMenu(target: HTMLElement, flush: () => Promise<void>) {
  await act(async () => {
    target.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 100,
        clientY: 100,
      }),
    );
  });
  await flush();
}

async function selectRadixOption(
  trigger: HTMLElement,
  optionLabel: string,
  flush: () => Promise<void>,
) {
  await act(async () => {
    trigger.click();
  });
  await flush();
  const listbox = document.body.querySelector<HTMLElement>('[role="listbox"]');
  if (!listbox) {
    throw new Error("Select listbox did not open");
  }
  const options = Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]'));
  const match = options.find((el) => el.textContent?.trim() === optionLabel);
  if (!match) {
    throw new Error(`Select option "${optionLabel}" not found`);
  }
  await act(async () => {
    match.click();
  });
  await flush();
}

async function activateTab(tab: HTMLElement, flush: () => Promise<void>) {
  await act(async () => {
    tab.dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        button: 0,
      }),
    );
    tab.click();
  });
  await flush();
}

function findHeaderCell(table: HTMLTableElement, label: string): HTMLTableCellElement {
  const headers = Array.from(table.querySelectorAll<HTMLTableCellElement>("thead th"));
  const match = headers.find((th) => th.querySelector("button")?.textContent?.trim() === label);
  if (!match) {
    throw new Error(`Table header "${label}" not found`);
  }
  return match;
}

function getTableRowTitles(table: HTMLTableElement): string[] {
  return Array.from(table.querySelectorAll("tbody tr")).map(
    (tr) => tr.querySelector("td button")?.textContent?.trim() ?? "",
  );
}

describe("board context menu, inspector & table view", () => {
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
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1024,
    });
    vi.restoreAllMocks();
  });

  it("opens BoardCard context menu on right-click and supports inspect, priority, label colour, move, duplicate, and delete", async () => {
    const project = createProject("Context Menu Test");
    const initial = loadBoardFromStorage(project.id);
    const [list1, list2, list3] = [...initial.lists].sort(byPosition);
    const now = new Date().toISOString();

    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "ctx_1",
          list_id: list1!.id,
          title: "Sonar calibration",
          description: "Check transducer",
          priority: null,
          label_color: null,
          position: 1000,
          created_at: now,
        },
      ],
    };
    saveBoardToStorage(project.id, seeded);

    const qc = makeQueryClient();
    qc.setQueryData(boardQueryKey(project.id), seeded);

    await renderBoardRoute(qc, renderNode, flush);

    const getCardBody = (title: string) => {
      const p = findByText(container, title);
      if (!p?.parentElement) {
        throw new Error(`Card body for "${title}" not found`);
      }
      return p.parentElement;
    };

    // 1) Open inspector
    await openContextMenu(getCardBody("Sonar calibration"), flush);
    await act(async () => {
      findMenuItem(getActiveMenu(), "Open inspector").click();
    });
    await flush();

    const dialog = document.body.querySelector('[role="dialog"]')!;
    expect(dialog).toBeInTheDocument();
    expect(dialog.querySelector<HTMLInputElement>('input[aria-label="Card title"]')?.value).toBe(
      "Sonar calibration",
    );
    const footerClose = Array.from(dialog.querySelectorAll("button"))
      .filter((btn) => btn.textContent?.trim() === "Close")
      .at(-1)!;
    await act(async () => {
      footerClose.click();
    });
    await flush();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();

    // 2) Priority submenu: set High & clear None
    await openContextMenu(getCardBody("Sonar calibration"), flush);
    await act(async () => {
      findMenuItem(getActiveMenu(), "Priority").click();
    });
    await flush();
    let submenu = getActiveMenu();
    expect(findMenuItem(submenu, "None").querySelector("svg")).not.toBeNull();
    await act(async () => {
      findMenuItem(submenu, "High").click();
    });
    await flush();
    expect(findByText(container, "HIGH")).toBeInTheDocument();
    expect(loadBoardFromStorage(project.id).cards[0]?.priority).toBe("high");

    await openContextMenu(getCardBody("Sonar calibration"), flush);
    await act(async () => {
      findMenuItem(getActiveMenu(), "Priority").click();
    });
    await flush();
    submenu = getActiveMenu();
    expect(findMenuItem(submenu, "High").querySelector("svg")).not.toBeNull();
    expect(findMenuItem(submenu, "None").querySelector("svg")).toBeNull();
    await act(async () => {
      findMenuItem(submenu, "None").click();
    });
    await flush();
    expect(findByText(container, "HIGH")).toBeNull();
    expect(loadBoardFromStorage(project.id).cards[0]?.priority).toBeNull();

    // 3) Label colour submenu: set Cyan & clear None
    await openContextMenu(getCardBody("Sonar calibration"), flush);
    await act(async () => {
      findMenuItem(getActiveMenu(), "Label colour").click();
    });
    await flush();
    submenu = getActiveMenu();
    expect(findMenuItem(submenu, "None").querySelector("svg")).not.toBeNull();
    await act(async () => {
      findMenuItem(submenu, "Cyan").click();
    });
    await flush();
    expect(
      getCardBody("Sonar calibration").querySelector('[data-label-color="cyan"]'),
    ).not.toBeNull();
    expect(loadBoardFromStorage(project.id).cards[0]?.label_color).toBe("cyan");

    await openContextMenu(getCardBody("Sonar calibration"), flush);
    await act(async () => {
      findMenuItem(getActiveMenu(), "Label colour").click();
    });
    await flush();
    submenu = getActiveMenu();
    expect(findMenuItem(submenu, "Cyan").querySelector("svg")).not.toBeNull();
    await act(async () => {
      findMenuItem(submenu, "None").click();
    });
    await flush();
    expect(getCardBody("Sonar calibration").querySelector("[data-label-color]")).toBeNull();
    expect(loadBoardFromStorage(project.id).cards[0]?.label_color).toBeNull();

    // Set Medium priority and Purple label before duplicating
    await openContextMenu(getCardBody("Sonar calibration"), flush);
    await act(async () => {
      findMenuItem(getActiveMenu(), "Priority").click();
    });
    await flush();
    await act(async () => {
      findMenuItem(getActiveMenu(), "Medium").click();
    });
    await flush();

    await openContextMenu(getCardBody("Sonar calibration"), flush);
    await act(async () => {
      findMenuItem(getActiveMenu(), "Label colour").click();
    });
    await flush();
    await act(async () => {
      findMenuItem(getActiveMenu(), "Purple").click();
    });
    await flush();

    // 4) Duplicate card
    await openContextMenu(getCardBody("Sonar calibration"), flush);
    await act(async () => {
      findMenuItem(getActiveMenu(), "Duplicate card").click();
    });
    await flush();

    expect(findByText(container, "Sonar calibration (copy)")).toBeInTheDocument();
    const afterDup = loadBoardFromStorage(project.id);
    expect(afterDup.cards).toHaveLength(2);
    const copyCard = afterDup.cards.find((c) => c.title === "Sonar calibration (copy)");
    expect(copyCard).toMatchObject({
      list_id: list1!.id,
      title: "Sonar calibration (copy)",
      description: "Check transducer",
      priority: "medium",
      label_color: "purple",
    });

    // 5) Move to list submenu
    await openContextMenu(getCardBody("Sonar calibration"), flush);
    await act(async () => {
      findMenuItem(getActiveMenu(), "Move to list").click();
    });
    await flush();
    submenu = getActiveMenu();
    const currentListItem = findMenuItem(submenu, list1!.title);
    expect(currentListItem).toHaveAttribute("aria-disabled", "true");
    expect(currentListItem.querySelector("svg")).not.toBeNull();
    expect(findMenuItem(submenu, list3!.title)).toBeInTheDocument();

    await act(async () => {
      findMenuItem(submenu, list2!.title).click();
    });
    await flush();

    const afterMove = loadBoardFromStorage(project.id);
    expect(afterMove.cards.find((c) => c.id === "ctx_1")?.list_id).toBe(list2!.id);
    const columnCounts = Array.from(
      container.querySelectorAll("div.glass > div > span.text-xs.text-muted-foreground"),
    ).map((el) => el.textContent?.trim());
    expect(columnCounts).toEqual(["1", "1", "0"]);

    // 6) Delete card
    await openContextMenu(getCardBody("Sonar calibration (copy)"), flush);
    await act(async () => {
      findMenuItem(getActiveMenu(), "Delete card").click();
    });
    await flush();

    expect(findByText(container, "Sonar calibration (copy)")).toBeNull();
    const afterDelete = loadBoardFromStorage(project.id);
    expect(afterDelete.cards).toHaveLength(1);
    expect(afterDelete.cards[0]?.id).toBe("ctx_1");
  });

  it("opens CardDetail with Enter and Space on focused card body without @dnd-kit swallowing the key", async () => {
    const project = createProject("Keyboard Open Test");
    const initial = loadBoardFromStorage(project.id);
    const list1 = [...initial.lists].sort(byPosition)[0]!;
    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "kbd_1",
          list_id: list1.id,
          title: "Inspect hull valves",
          description: null,
          priority: "low",
          label_color: "emerald",
          position: 1000,
          created_at: new Date().toISOString(),
        },
      ],
    };
    saveBoardToStorage(project.id, seeded);

    const qc = makeQueryClient();
    qc.setQueryData(boardQueryKey(project.id), seeded);

    await renderBoardRoute(qc, renderNode, flush);

    const titleEl = findByText(container, "Inspect hull valves")!;
    const cardBody = titleEl.parentElement!;
    expect(cardBody).toHaveAttribute("role", "button");
    expect(cardBody).toHaveAttribute("tabindex", "0");
    expect(cardBody).not.toHaveAttribute("aria-roledescription", "sortable");
    expect(cardBody.querySelector('[data-label-color="emerald"]')).toBeInTheDocument();

    const dragHandle =
      cardBody.parentElement?.querySelector<HTMLButtonElement>("[data-card-drag-handle]");
    expect(dragHandle).not.toBeNull();
    expect(dragHandle).toHaveAttribute("aria-roledescription", "sortable");

    // Open with Enter
    await act(async () => {
      cardBody.focus();
      cardBody.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
    });
    await flush();

    let dialog = document.body.querySelector('[role="dialog"]')!;
    expect(dialog).toBeInTheDocument();
    expect(dialog.querySelector<HTMLInputElement>('input[aria-label="Card title"]')?.value).toBe(
      "Inspect hull valves",
    );

    const closeBtn = Array.from(dialog.querySelectorAll("button"))
      .filter((btn) => btn.textContent?.trim() === "Close")
      .at(-1)!;
    await act(async () => {
      closeBtn.click();
    });
    await flush();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();

    // Open with Space
    await act(async () => {
      cardBody.focus();
      cardBody.dispatchEvent(
        new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }),
      );
    });
    await flush();

    dialog = document.body.querySelector('[role="dialog"]')!;
    expect(dialog).toBeInTheDocument();
    expect(dialog.querySelector<HTMLInputElement>('input[aria-label="Card title"]')?.value).toBe(
      "Inspect hull valves",
    );
  });

  it("persists CardDetail Move-to-list changes under explicit projectId even when active project differs", async () => {
    const projectA = createProject("Project Alpha");
    const boardAInitial = loadBoardFromStorage(projectA.id);
    const [aList1, , aList3] = [...boardAInitial.lists].sort(byPosition);
    const cardA = {
      id: "alpha_card_1",
      list_id: aList1!.id,
      title: "Deep dive plan",
      description: "Verify dive bell",
      priority: "high" as const,
      label_color: "blue" as const,
      position: 1000,
      created_at: new Date().toISOString(),
    };
    const boardA: BoardData = { ...boardAInitial, cards: [cardA] };
    saveBoardToStorage(projectA.id, boardA);

    const projectB = createProject("Project Beta");
    const boardBInitial = loadBoardFromStorage(projectB.id);
    const bList1 = [...boardBInitial.lists].sort(byPosition)[0]!;
    const boardB: BoardData = {
      ...boardBInitial,
      cards: [
        {
          id: "beta_card_1",
          list_id: bList1.id,
          title: "Beta task",
          description: null,
          priority: null,
          position: 1000,
          created_at: new Date().toISOString(),
        },
      ],
    };
    saveBoardToStorage(projectB.id, boardB);

    // createProject(projectB) switched active project to projectB
    expect(getActiveProjectId()).toBe(projectB.id);

    const qc = makeQueryClient();
    qc.setQueryData(boardQueryKey(projectA.id), boardA);
    qc.setQueryData(boardQueryKey(projectB.id), boardB);

    await renderNode(
      <QueryClientProvider client={qc}>
        <CardDetail card={cardA} projectId={projectA.id} lists={boardA.lists} onClose={() => {}} />
      </QueryClientProvider>,
    );
    await flush();

    const dialog = document.body.querySelector('[role="dialog"]')!;
    const moveTrigger = dialog.querySelector<HTMLElement>('[aria-label="Move to list"]')!;
    await selectRadixOption(moveTrigger, aList3!.title, flush);

    const persistedA = loadBoardFromStorage(projectA.id);
    expect(persistedA.cards.find((c) => c.id === "alpha_card_1")?.list_id).toBe(aList3!.id);

    const persistedB = loadBoardFromStorage(projectB.id);
    expect(persistedB.cards).toHaveLength(1);
    expect(persistedB.cards[0]?.id).toBe("beta_card_1");
    expect(persistedB.cards[0]?.list_id).toBe(bList1.id);
    expect(getActiveProjectId()).toBe(projectB.id);
  });

  it("renders accessible desktop Sheet with no bg-black classes and flushes title/description on Escape and Close", async () => {
    const project = createProject("Inspector Flush Test");
    const initial = loadBoardFromStorage(project.id);
    const list1 = [...initial.lists].sort(byPosition)[0]!;
    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "flush_1",
          list_id: list1.id,
          title: "Initial Title",
          description: "Initial Notes",
          priority: null,
          label_color: null,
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
    await flush();

    await act(async () => {
      findByText(container, "Initial Title")!.click();
    });
    await flush();

    let dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute("aria-labelledby");
    expect(dialog).toHaveAttribute("aria-describedby");
    expect(container).toHaveAttribute("aria-hidden", "true");
    expect(dialog.hasAttribute("data-vaul-drawer")).toBe(false);
    expect(dialog.className).toContain("abyssal-surface");
    expect(dialog.className).not.toMatch(/bg-black\//);

    const overlay = document.body.querySelector<HTMLElement>(".abyssal-overlay");
    expect(overlay).toBeInTheDocument();
    expect(overlay!.className).not.toMatch(/bg-black\//);
    expect(
      Array.from(document.body.querySelectorAll("*")).some(
        (el) => typeof el.className === "string" && /bg-black\//.test(el.className),
      ),
    ).toBe(false);

    const buttons = Array.from(dialog.querySelectorAll("button"));
    expect(buttons.some((b) => b.textContent?.trim() === "Done")).toBe(false);
    expect(buttons.some((b) => b.textContent?.trim() === "Close")).toBe(true);

    // Edit title & description without blurring, then press Escape
    let titleInput = dialog.querySelector<HTMLInputElement>('input[aria-label="Card title"]')!;
    let descTextarea = dialog.querySelector<HTMLTextAreaElement>("#card-detail-description")!;
    await act(async () => {
      setNativeValue(titleInput, "Escape Flushed Title");
      descTextarea.focus();
      setNativeValue(descTextarea, "Escape Flushed Notes");
      descTextarea.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    await flush();

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(loadBoardFromStorage(project.id).cards[0]).toMatchObject({
      title: "Escape Flushed Title",
      description: "Escape Flushed Notes",
    });

    // Reopen and edit without blurring, then click footer Close
    await act(async () => {
      findByText(container, "Escape Flushed Title")!.click();
    });
    await flush();

    dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
    titleInput = dialog.querySelector<HTMLInputElement>('input[aria-label="Card title"]')!;
    descTextarea = dialog.querySelector<HTMLTextAreaElement>("#card-detail-description")!;
    const footerClose = Array.from(dialog.querySelectorAll("button"))
      .filter((b) => b.textContent?.trim() === "Close")
      .at(-1)!;

    await act(async () => {
      setNativeValue(titleInput, "Close Flushed Title");
      descTextarea.focus();
      setNativeValue(descTextarea, "Close Flushed Notes");
      footerClose.click();
    });
    await flush();

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(loadBoardFromStorage(project.id).cards[0]).toMatchObject({
      title: "Close Flushed Title",
      description: "Close Flushed Notes",
    });
  });

  it("deletes card without flushing stale edits and renders bottom Vaul Drawer on mobile viewport", async () => {
    const project = createProject("Delete No Flush Test");
    const initial = loadBoardFromStorage(project.id);
    const list1 = [...initial.lists].sort(byPosition)[0]!;
    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "del_1",
          list_id: list1.id,
          title: "Delete Target",
          description: "Original Notes",
          priority: null,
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
    await flush();

    await act(async () => {
      findByText(container, "Delete Target")!.click();
    });
    await flush();

    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
    const titleInput = dialog.querySelector<HTMLInputElement>('input[aria-label="Card title"]')!;
    const descTextarea = dialog.querySelector<HTMLTextAreaElement>("#card-detail-description")!;

    await act(async () => {
      setNativeValue(titleInput, "Stale Unflushed Title");
      descTextarea.focus();
      setNativeValue(descTextarea, "Stale Unflushed Notes");
      findButtonByText(dialog, "Delete card").click();
    });
    await flush();

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(loadBoardFromStorage(project.id).cards).toHaveLength(0);

    // Mobile viewport renders Vaul Drawer
    await act(async () => {
      root?.unmount();
      root = null;
    });

    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 375,
    });

    const mobileProject = createProject("Mobile Drawer Test");
    const mobileInitial = loadBoardFromStorage(mobileProject.id);
    const mobileList1 = [...mobileInitial.lists].sort(byPosition)[0]!;
    const mobileSeeded: BoardData = {
      ...mobileInitial,
      cards: [
        {
          id: "mob_1",
          list_id: mobileList1.id,
          title: "Mobile Drawer Card",
          description: null,
          priority: "medium",
          position: 1000,
          created_at: new Date().toISOString(),
        },
      ],
    };
    saveBoardToStorage(mobileProject.id, mobileSeeded);

    const mobileQc = makeQueryClient();
    mobileQc.setQueryData(boardQueryKey(mobileProject.id), mobileSeeded);

    await renderNode(
      <QueryClientProvider client={mobileQc}>
        <BoardColumnHarness projectId={mobileProject.id} />
      </QueryClientProvider>,
    );
    await flush();

    await act(async () => {
      findByText(container, "Mobile Drawer Card")!.click();
    });
    await flush();

    const drawer = document.body.querySelector<HTMLElement>("[data-vaul-drawer]");
    expect(drawer).toBeInTheDocument();
    expect(drawer).toHaveAttribute("role", "dialog");
    expect(findButtonByText(drawer!, "Close")).toBeInTheDocument();
    expect(findButtonByText(drawer!, "Delete card")).toBeInTheDocument();
  });

  it("toggles Kanban/Table view with localStorage persistence across remounts and filters Table view", async () => {
    const project = createProject("View Toggle Test");
    const initial = loadBoardFromStorage(project.id);
    const [list1, list2] = [...initial.lists].sort(byPosition);
    const now = new Date().toISOString();

    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "vt_1",
          list_id: list1!.id,
          title: "High reef task",
          description: null,
          priority: "high",
          position: 1000,
          created_at: now,
        },
        {
          id: "vt_2",
          list_id: list1!.id,
          title: "Medium current task",
          description: null,
          priority: "medium",
          position: 2000,
          created_at: now,
        },
        {
          id: "vt_3",
          list_id: list2!.id,
          title: "Second high task",
          description: null,
          priority: "high",
          position: 1000,
          created_at: now,
        },
      ],
    };
    saveBoardToStorage(project.id, seeded);

    const qc1 = makeQueryClient();
    qc1.setQueryData(boardQueryKey(project.id), seeded);

    await renderBoardRoute(qc1, renderNode, flush);

    const tabsList = container.querySelector('[role="tablist"][aria-label="Board view"]')!;
    const kanbanTab = Array.from(tabsList.querySelectorAll<HTMLElement>('[role="tab"]')).find(
      (t) => t.textContent?.trim() === "Kanban",
    )!;
    const tableTab = Array.from(tabsList.querySelectorAll<HTMLElement>('[role="tab"]')).find(
      (t) => t.textContent?.trim() === "Table",
    )!;

    expect(kanbanTab).toHaveAttribute("aria-selected", "true");
    expect(container.querySelector("table")).toBeNull();

    // Toggle to Table view
    await activateTab(tableTab, flush);

    expect(tableTab).toHaveAttribute("aria-selected", "true");
    expect(window.localStorage.getItem("shark_board_view_mode")).toBe("table");
    let table = container.querySelector("table")!;
    expect(table).toBeInTheDocument();
    expect(getTableRowTitles(table)).toEqual([
      "High reef task",
      "Medium current task",
      "Second high task",
    ]);

    // Remount Board with a fresh QueryClient -> persists "table" mode
    await act(async () => {
      root?.unmount();
      root = null;
    });

    const qc2 = makeQueryClient();
    qc2.setQueryData(boardQueryKey(project.id), seeded);
    await renderBoardRoute(qc2, renderNode, flush);

    table = container.querySelector("table")!;
    expect(table).toBeInTheDocument();
    const remountedTableTab = Array.from(
      container.querySelectorAll<HTMLElement>(
        '[role="tablist"][aria-label="Board view"] [role="tab"]',
      ),
    ).find((t) => t.textContent?.trim() === "Table")!;
    expect(remountedTableTab).toHaveAttribute("aria-selected", "true");

    // Priority filter applies to Table view rows
    const filterGroup = container.querySelector('[role="group"][aria-label="Filter by priority"]')!;
    await act(async () => {
      findButtonByText(filterGroup, "High").click();
    });
    expect(getTableRowTitles(table)).toEqual(["High reef task", "Second high task"]);
    expect(findByText(container, "Showing 2 of 3 cards")).toBeInTheDocument();

    // Filter with zero matches shows empty state & "Show all priorities" button
    await act(async () => {
      findButtonByText(filterGroup, "Low").click();
    });
    expect(findByText(container, "No cards match the active filter.")).toBeInTheDocument();
    await act(async () => {
      findButtonByText(container, "Show all priorities").click();
    });
    expect(findButtonByText(filterGroup, "All")).toHaveAttribute("aria-pressed", "true");
    expect(getTableRowTitles(table)).toHaveLength(3);

    // Toggle back to Kanban view -> persists "board"
    const remountedKanbanTab = Array.from(
      container.querySelectorAll<HTMLElement>(
        '[role="tablist"][aria-label="Board view"] [role="tab"]',
      ),
    ).find((t) => t.textContent?.trim() === "Kanban")!;
    await activateTab(remountedKanbanTab, flush);

    expect(window.localStorage.getItem("shark_board_view_mode")).toBe("board");
    expect(container.querySelector("table")).toBeNull();
    expect(findByText(container, "High reef task")).toBeInTheDocument();
  });

  it("sorts BoardTableView columns deterministically, updates inline List/Priority without opening inspector, and opens CardDetail on row click", async () => {
    const project = createProject("Table View Interactions Test");
    const initial = loadBoardFromStorage(project.id);
    const [list1, list2, list3] = [...initial.lists].sort(byPosition);

    const seeded: BoardData = {
      ...initial,
      cards: [
        {
          id: "tbl_beta",
          list_id: list2!.id,
          title: "Beta beacon",
          description: "Check buoy light",
          priority: "low",
          label_color: "amber",
          position: 1000,
          created_at: "2026-01-02T00:00:00.000Z",
        },
        {
          id: "tbl_alpha",
          list_id: list3!.id,
          title: "Alpha anchor",
          description: null,
          priority: "high",
          label_color: "rose",
          position: 1000,
          created_at: "2026-01-03T00:00:00.000Z",
        },
        {
          id: "tbl_gamma",
          list_id: list1!.id,
          title: "Gamma sonar",
          description: null,
          priority: "medium",
          label_color: null,
          position: 1000,
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ],
    };
    saveBoardToStorage(project.id, seeded);
    window.localStorage.setItem("shark_board_view_mode", "table");

    const qc = makeQueryClient();
    qc.setQueryData(boardQueryKey(project.id), seeded);

    await renderBoardRoute(qc, renderNode, flush);

    const table = container.querySelector("table")!;
    expect(table).toBeInTheDocument();

    const titleHead = findHeaderCell(table, "Title");
    const listHead = findHeaderCell(table, "List");
    const priorityHead = findHeaderCell(table, "Priority");
    const labelHead = findHeaderCell(table, "Label");
    const createdHead = findHeaderCell(table, "Created");

    // Default sort: List ascending
    expect(listHead).toHaveAttribute("aria-sort", "ascending");
    expect(titleHead).toHaveAttribute("aria-sort", "none");
    expect(getTableRowTitles(table)).toEqual(["Gamma sonar", "Beta beacon", "Alpha anchor"]);

    // List descending
    await act(async () => {
      listHead.querySelector("button")!.click();
    });
    expect(listHead).toHaveAttribute("aria-sort", "descending");
    expect(getTableRowTitles(table)).toEqual(["Alpha anchor", "Beta beacon", "Gamma sonar"]);

    // Title ascending / descending
    await act(async () => {
      titleHead.querySelector("button")!.click();
    });
    expect(titleHead).toHaveAttribute("aria-sort", "ascending");
    expect(listHead).toHaveAttribute("aria-sort", "none");
    expect(getTableRowTitles(table)).toEqual(["Alpha anchor", "Beta beacon", "Gamma sonar"]);

    await act(async () => {
      titleHead.querySelector("button")!.click();
    });
    expect(titleHead).toHaveAttribute("aria-sort", "descending");
    expect(getTableRowTitles(table)).toEqual(["Gamma sonar", "Beta beacon", "Alpha anchor"]);

    // Priority descending / ascending
    await act(async () => {
      priorityHead.querySelector("button")!.click();
    });
    expect(priorityHead).toHaveAttribute("aria-sort", "descending");
    expect(getTableRowTitles(table)).toEqual(["Alpha anchor", "Gamma sonar", "Beta beacon"]);

    await act(async () => {
      priorityHead.querySelector("button")!.click();
    });
    expect(priorityHead).toHaveAttribute("aria-sort", "ascending");
    expect(getTableRowTitles(table)).toEqual(["Beta beacon", "Gamma sonar", "Alpha anchor"]);

    // Label ascending / descending (Amber < Rose, unlabeled last on asc)
    await act(async () => {
      labelHead.querySelector("button")!.click();
    });
    expect(labelHead).toHaveAttribute("aria-sort", "ascending");
    expect(getTableRowTitles(table)).toEqual(["Beta beacon", "Alpha anchor", "Gamma sonar"]);

    await act(async () => {
      labelHead.querySelector("button")!.click();
    });
    expect(labelHead).toHaveAttribute("aria-sort", "descending");
    expect(getTableRowTitles(table)).toEqual(["Gamma sonar", "Alpha anchor", "Beta beacon"]);

    // Created descending / ascending
    await act(async () => {
      createdHead.querySelector("button")!.click();
    });
    expect(createdHead).toHaveAttribute("aria-sort", "descending");
    expect(getTableRowTitles(table)).toEqual(["Alpha anchor", "Beta beacon", "Gamma sonar"]);

    await act(async () => {
      createdHead.querySelector("button")!.click();
    });
    expect(createdHead).toHaveAttribute("aria-sort", "ascending");
    expect(getTableRowTitles(table)).toEqual(["Gamma sonar", "Beta beacon", "Alpha anchor"]);

    // Inline List select updates card & persists without opening CardDetail
    const gammaListTrigger = table.querySelector<HTMLElement>(
      '[aria-label="List for Gamma sonar"]',
    )!;
    await selectRadixOption(gammaListTrigger, list3!.title, flush);

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(loadBoardFromStorage(project.id).cards.find((c) => c.id === "tbl_gamma")?.list_id).toBe(
      list3!.id,
    );

    // Inline Priority select updates card & persists without opening CardDetail
    const gammaPriorityTrigger = table.querySelector<HTMLElement>(
      '[aria-label="Priority for Gamma sonar"]',
    )!;
    await selectRadixOption(gammaPriorityTrigger, "High", flush);
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(loadBoardFromStorage(project.id).cards.find((c) => c.id === "tbl_gamma")?.priority).toBe(
      "high",
    );

    await selectRadixOption(gammaPriorityTrigger, "None", flush);
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(
      loadBoardFromStorage(project.id).cards.find((c) => c.id === "tbl_gamma")?.priority,
    ).toBeNull();

    // Clicking a table row opens CardDetail and marks row as selected
    const betaRow = Array.from(table.querySelectorAll<HTMLTableRowElement>("tbody tr")).find(
      (tr) => tr.querySelector("td button")?.textContent?.trim() === "Beta beacon",
    )!;
    await act(async () => {
      betaRow.click();
    });
    await flush();

    const dialog = document.body.querySelector('[role="dialog"]')!;
    expect(dialog).toBeInTheDocument();
    expect(dialog.querySelector<HTMLInputElement>('input[aria-label="Card title"]')?.value).toBe(
      "Beta beacon",
    );
    expect(betaRow).toHaveAttribute("data-state", "selected");
  });
});
