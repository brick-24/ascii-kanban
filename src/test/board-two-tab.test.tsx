import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  boardQueryKey,
  createProject,
  deleteProject,
  getActiveProjectId,
  importBoardPayload,
  listProjects,
  loadBoardFromStorage,
  saveBoardToStorage,
  useBoardActions,
  type BoardData,
} from "@/components/board/board-data";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function ActionsHarness({
  projectId,
  onActions,
}: {
  projectId: string;
  onActions: (actions: ReturnType<typeof useBoardActions>) => void;
}) {
  onActions(useBoardActions(projectId));
  return null;
}

describe("boards saved under an unlisted project id stay visible", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    window.localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => root?.unmount());
      root = null;
    }
    container.remove();
  });

  it("keeps edits from a tab whose project was deleted in another tab", async () => {
    // The only project is a user-created one (not the board_main default that the
    // empty-index fallback already adopts).
    for (const p of listProjects()) deleteProject(p.id);
    const created = createProject("Reef Survey");
    window.localStorage.setItem("shark_board_projects", JSON.stringify([created]));

    // Tab A opens /board on that project.
    const projectId = getActiveProjectId();
    expect(projectId).toBe(created.id);
    const board = loadBoardFromStorage(projectId);
    const listId = board.lists[0]!.id;

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData<BoardData>(boardQueryKey(projectId), board);
    let tabA: ReturnType<typeof useBoardActions> | null = null;
    await act(async () => {
      root = createRoot(container);
      root.render(
        <QueryClientProvider client={qc}>
          <ActionsHarness projectId={projectId} onActions={(a) => (tabA = a)} />
        </QueryClientProvider>,
      );
    });

    // Tab B deletes that project (shared localStorage).
    deleteProject(projectId);
    expect(listProjects()).toEqual([]);

    // Tab A, still showing the stale board, adds a card.
    await act(async () => {
      await tabA!.addCard(listId, "Edit from tab A");
    });

    // A fresh load of /board must show the board holding that edit.
    const reopenedId = getActiveProjectId();
    expect(listProjects().map((p) => p.id)).toContain(projectId);
    expect(reopenedId).toBe(projectId);
    expect(loadBoardFromStorage(reopenedId).cards.map((c) => c.title)).toContain("Edit from tab A");
  });

  it("lists a board saved directly under an unlisted id, using the board's title", () => {
    listProjects(); // seed the starter project
    const data = loadBoardFromStorage("board_main");
    saveBoardToStorage("stray_id", {
      ...data,
      board: { ...data.board, id: "stray_id", title: "Stray Board" },
    });

    expect(listProjects().find((p) => p.id === "stray_id")?.title).toBe("Stray Board");
    expect(listProjects().filter((p) => p.id === "stray_id")).toHaveLength(1);
  });

  it("lists a board created by importing into an unlisted fallback project", () => {
    listProjects();
    const { projectId } = importBoardPayload(
      { cards: [{ title: "Imported card" }] },
      "unlisted_target",
    );

    expect(projectId).toBe("unlisted_target");
    expect(listProjects().some((p) => p.id === "unlisted_target")).toBe(true);
  });

  it("does not duplicate or rename projects that are already listed", () => {
    const [starter] = listProjects();
    const data = loadBoardFromStorage(starter!.id);
    saveBoardToStorage(starter!.id, { ...data, cards: [] });

    expect(listProjects()).toEqual([starter]);
  });
});
