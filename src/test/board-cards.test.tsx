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

    const labelGroup = container.querySelector('[role="group"][aria-label="Label colour"]')!;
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

    const labelGroup = container.querySelector('[role="group"][aria-label="Label colour"]')!;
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
