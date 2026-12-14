import { beforeEach, describe, expect, it } from "vitest";
import {
  createProject,
  deleteProject,
  getActiveProjectId,
  listProjects,
  loadBoardFromStorage,
  saveBoardToStorage,
} from "@/components/board/board-data";

const PROJECT_DATA_PREFIX = "shark_board_project_data_";

describe("issue #25: opening /board after deleting the last project", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("registers the board it opens in the projects index", () => {
    for (const p of listProjects()) deleteProject(p.id);
    expect(listProjects()).toEqual([]);

    const activeId = getActiveProjectId();
    loadBoardFromStorage(activeId);

    const projects = listProjects();
    expect(projects.map((p) => p.id)).toContain(activeId);
    expect(window.localStorage.getItem(`${PROJECT_DATA_PREFIX}${activeId}`)).not.toBeNull();
  });

  it("keeps cards added to that board after a reload", () => {
    for (const p of listProjects()) deleteProject(p.id);

    const activeId = getActiveProjectId();
    const board = loadBoardFromStorage(activeId);
    const listId = board.lists[0]!.id;
    saveBoardToStorage(activeId, {
      ...board,
      cards: [
        ...board.cards,
        {
          id: "card_kept",
          list_id: listId,
          title: "Survives reload",
          description: null,
          position: 99_000,
          created_at: "2026-12-14T00:00:00.000Z",
        },
      ],
    });

    // Simulate a fresh page load resolving the active project again.
    const reloadedId = getActiveProjectId();
    expect(reloadedId).toBe(activeId);
    expect(listProjects().some((p) => p.id === reloadedId)).toBe(true);
    expect(loadBoardFromStorage(reloadedId).cards.some((c) => c.id === "card_kept")).toBe(true);
  });

  it("adopts orphaned board data left by the bug instead of overwriting it", () => {
    for (const p of listProjects()) deleteProject(p.id);

    // State produced by the old bug: index is empty, but board_main data exists.
    const orphan = loadBoardFromStorage("board_main");
    const orphanWithCard = {
      ...orphan,
      board: { ...orphan.board, title: "Recovered Board" },
      cards: [
        {
          id: "orphan_card",
          list_id: orphan.lists[0]!.id,
          title: "Orphaned",
          description: null,
          position: 1000,
          created_at: "2026-12-14T00:00:00.000Z",
        },
      ],
    };
    saveBoardToStorage("board_main", orphanWithCard);
    window.localStorage.setItem("shark_board_projects", "[]");

    const activeId = getActiveProjectId();
    expect(activeId).toBe("board_main");

    const project = listProjects().find((p) => p.id === "board_main");
    expect(project?.title).toBe("Recovered Board");
    expect(loadBoardFromStorage(activeId).cards.map((c) => c.id)).toEqual(["orphan_card"]);
  });

  it("does not affect normal resolution when projects exist", () => {
    const created = createProject("Reef Survey");
    expect(getActiveProjectId()).toBe(created.id);
    expect(listProjects()).toHaveLength(2);
  });
});
