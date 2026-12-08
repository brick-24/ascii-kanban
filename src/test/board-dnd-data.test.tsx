import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  boardQueryKey,
  byPosition,
  createProject,
  loadBoardFromStorage,
  saveBoardToStorage,
  useBoardActions,
  type BoardData,
  type Card,
  type List,
} from "@/components/board/board-data";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const STEP = 1000;

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
}

function makeList(partial: Partial<List> & Pick<List, "id" | "title" | "position">): List {
  return {
    board_id: "board_test",
    created_at: "2026-12-01T12:00:00.000Z",
    ...partial,
  };
}

function makeCard(partial: Partial<Card> & Pick<Card, "id" | "list_id" | "title">): Card {
  return {
    description: null,
    priority: null,
    label_color: null,
    position: STEP,
    created_at: "2026-12-01T12:00:00.000Z",
    ...partial,
  };
}

function makeBoard(cards: Card[], lists?: List[]): BoardData {
  const now = "2026-12-01T12:00:00.000Z";
  return {
    board: {
      id: "board_test",
      title: "DnD Data Board",
      owner_id: "local",
      created_at: now,
    },
    lists: lists ?? [
      makeList({ id: "l_source", title: "Backlog", position: STEP }),
      makeList({ id: "l_target", title: "In progress", position: STEP * 2 }),
      makeList({ id: "l_empty", title: "Done", position: STEP * 3 }),
    ],
    cards,
  };
}

function ActionsHarness({
  projectId,
  onActions,
}: {
  projectId: string;
  onActions: (actions: ReturnType<typeof useBoardActions>) => void;
}) {
  const actions = useBoardActions(projectId);
  onActions(actions);
  return null;
}

describe("useBoardActions moveCardLocal", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  const renderNode = async (node: ReactNode) => {
    await act(async () => {
      if (!root) root = createRoot(container);
      root.render(node);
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

  async function mountBoardActions(board: BoardData) {
    const project = createProject(board.board.title);
    const seeded: BoardData = {
      ...board,
      board: { ...board.board, id: project.id },
      lists: board.lists.map((l) => ({ ...l, board_id: project.id })),
    };
    saveBoardToStorage(project.id, seeded);

    const qc = makeQueryClient();
    qc.setQueryData(boardQueryKey(project.id), seeded);

    let latestActions: ReturnType<typeof useBoardActions> | null = null;
    await renderNode(
      <QueryClientProvider client={qc}>
        <ActionsHarness
          projectId={project.id}
          onActions={(actions) => {
            latestActions = actions;
          }}
        />
      </QueryClientProvider>,
    );

    const moveCard = async (cardId: string, toListId: string, toIndex: number) => {
      await act(async () => {
        latestActions!.moveCardLocal(cardId, toListId, toIndex);
      });
    };

    const expectListState = (listIds: string[]) => {
      const cached = qc.getQueryData<BoardData>(boardQueryKey(project.id));
      const stored = loadBoardFromStorage(project.id);
      expect(cached).toBeDefined();
      expect(stored).toEqual(cached);

      const orderedIdsByList: Record<string, string[]> = {};
      for (const listId of listIds) {
        const cachedCards = cached!.cards.filter((c) => c.list_id === listId).sort(byPosition);
        const storedCards = stored.cards.filter((c) => c.list_id === listId).sort(byPosition);
        const expectedPositions = cachedCards.map((_, index) => (index + 1) * STEP);

        expect(cachedCards.map((c) => c.position)).toEqual(expectedPositions);
        expect(storedCards.map((c) => c.position)).toEqual(expectedPositions);
        expect(storedCards.map((c) => c.id)).toEqual(cachedCards.map((c) => c.id));

        orderedIdsByList[listId] = storedCards.map((c) => c.id);
      }

      return orderedIdsByList;
    };

    return { projectId: project.id, qc, moveCard, expectListState };
  }

  describe("same-list vertical reorder", () => {
    it("moves the first card to last and persists monotonic STEP=1000 positions", async () => {
      const board = makeBoard([
        makeCard({ id: "c1", list_id: "l_source", title: "Card 1", position: STEP }),
        makeCard({ id: "c2", list_id: "l_source", title: "Card 2", position: STEP * 2 }),
        makeCard({ id: "c3", list_id: "l_source", title: "Card 3", position: STEP * 3 }),
        makeCard({ id: "c4", list_id: "l_source", title: "Card 4", position: STEP * 4 }),
      ]);

      const { moveCard, expectListState } = await mountBoardActions(board);

      await moveCard("c1", "l_source", 3);

      expect(expectListState(["l_source"])).toEqual({
        l_source: ["c2", "c3", "c4", "c1"],
      });
    });

    it("moves the last card to first and persists monotonic STEP=1000 positions", async () => {
      const board = makeBoard([
        makeCard({ id: "c1", list_id: "l_source", title: "Card 1", position: STEP }),
        makeCard({ id: "c2", list_id: "l_source", title: "Card 2", position: STEP * 2 }),
        makeCard({ id: "c3", list_id: "l_source", title: "Card 3", position: STEP * 3 }),
        makeCard({ id: "c4", list_id: "l_source", title: "Card 4", position: STEP * 4 }),
      ]);

      const { moveCard, expectListState } = await mountBoardActions(board);

      await moveCard("c4", "l_source", 0);

      expect(expectListState(["l_source"])).toEqual({
        l_source: ["c4", "c1", "c2", "c3"],
      });
    });

    it("moves middle cards both down and up within the same list", async () => {
      const board = makeBoard([
        makeCard({ id: "c1", list_id: "l_source", title: "Card 1", position: STEP }),
        makeCard({ id: "c2", list_id: "l_source", title: "Card 2", position: STEP * 2 }),
        makeCard({ id: "c3", list_id: "l_source", title: "Card 3", position: STEP * 3 }),
        makeCard({ id: "c4", list_id: "l_source", title: "Card 4", position: STEP * 4 }),
      ]);

      const { moveCard, expectListState } = await mountBoardActions(board);

      // Move middle card c2 (index 1) down to index 2 -> [c1, c3, c2, c4]
      await moveCard("c2", "l_source", 2);
      expect(expectListState(["l_source"])).toEqual({
        l_source: ["c1", "c3", "c2", "c4"],
      });

      // Move middle card c2 (now index 2) back up to index 1 -> [c1, c2, c3, c4]
      await moveCard("c2", "l_source", 1);
      expect(expectListState(["l_source"])).toEqual({
        l_source: ["c1", "c2", "c3", "c4"],
      });
    });
  });

  describe("cross-list card move with scrambled data.cards array order", () => {
    it("preserves relative position order in the source list when data.cards array order differs from position order", async () => {
      const board = makeBoard([
        // Source list cards stored out of position order in data.cards
        makeCard({ id: "c4", list_id: "l_source", title: "Card 4", position: STEP * 4 }),
        makeCard({ id: "c2", list_id: "l_source", title: "Card 2", position: STEP * 2 }),
        makeCard({ id: "c1", list_id: "l_source", title: "Card 1", position: STEP }),
        makeCard({ id: "c3", list_id: "l_source", title: "Card 3", position: STEP * 3 }),
        // Target list cards also out of position order in data.cards
        makeCard({ id: "t2", list_id: "l_target", title: "Target 2", position: STEP * 2 }),
        makeCard({ id: "t1", list_id: "l_target", title: "Target 1", position: STEP }),
      ]);

      const { moveCard, expectListState } = await mountBoardActions(board);

      await moveCard("c2", "l_target", 1);

      expect(expectListState(["l_source", "l_target"])).toEqual({
        l_source: ["c1", "c3", "c4"],
        l_target: ["t1", "c2", "t2"],
      });
    });

    it("preserves source relative position order across multiple cross-list moves when source cards were reordered earlier", async () => {
      const board = makeBoard([
        makeCard({ id: "c1", list_id: "l_source", title: "Card 1", position: STEP }),
        makeCard({ id: "c2", list_id: "l_source", title: "Card 2", position: STEP * 2 }),
        makeCard({ id: "c3", list_id: "l_source", title: "Card 3", position: STEP * 3 }),
        makeCard({ id: "c4", list_id: "l_source", title: "Card 4", position: STEP * 4 }),
        makeCard({ id: "t1", list_id: "l_target", title: "Target 1", position: STEP }),
      ]);

      const { moveCard, expectListState } = await mountBoardActions(board);

      // Reorder same list first (array order in data.cards stays [c1, c2, c3, c4],
      // while positions become c4=1000, c3=2000, c1=3000, c2=4000)
      await moveCard("c4", "l_source", 0);
      await moveCard("c3", "l_source", 1);
      expect(expectListState(["l_source"])).toEqual({
        l_source: ["c4", "c3", "c1", "c2"],
      });

      // Now move c3 to l_target; remaining source cards must stay [c4, c1, c2]
      await moveCard("c3", "l_target", 0);
      expect(expectListState(["l_source", "l_target"])).toEqual({
        l_source: ["c4", "c1", "c2"],
        l_target: ["c3", "t1"],
      });
    });
  });

  describe("moving a card into an empty list", () => {
    it("places the moved card at position 1000 in the empty list and renumbers the source list", async () => {
      const board = makeBoard([
        makeCard({ id: "c1", list_id: "l_source", title: "Card 1", position: STEP }),
        makeCard({ id: "c2", list_id: "l_source", title: "Card 2", position: STEP * 2 }),
        makeCard({ id: "c3", list_id: "l_source", title: "Card 3", position: STEP * 3 }),
      ]);

      const { moveCard, expectListState } = await mountBoardActions(board);

      await moveCard("c2", "l_empty", 0);

      expect(expectListState(["l_source", "l_empty"])).toEqual({
        l_source: ["c1", "c3"],
        l_empty: ["c2"],
      });
    });

    it("empties the source list cleanly when moving its only card into an empty list", async () => {
      const board = makeBoard([
        makeCard({ id: "solo", list_id: "l_source", title: "Solo Card", position: STEP }),
      ]);

      const { moveCard, expectListState } = await mountBoardActions(board);

      await moveCard("solo", "l_empty", 0);

      expect(expectListState(["l_source", "l_empty"])).toEqual({
        l_source: [],
        l_empty: ["solo"],
      });
    });
  });
});
