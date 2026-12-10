import type { Active, ClientRect, DroppableContainer, UniqueIdentifier } from "@dnd-kit/core";
import { describe, expect, it } from "vitest";
import { createBoardCollisionDetection } from "@/components/board/collision-detection";

function makeRect(left: number, top: number, width: number, height: number): ClientRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  };
}

function makeContainer(
  id: UniqueIdentifier,
  data: Record<string, unknown>,
  rect: ClientRect,
): DroppableContainer {
  return {
    id,
    key: id,
    data: { current: data },
    disabled: false,
    node: { current: null },
    rect: { current: rect },
  };
}

function makeActive(
  id: UniqueIdentifier,
  data: Record<string, unknown>,
  initialRect: ClientRect,
  translatedRect: ClientRect,
): Active {
  return {
    id,
    data: { current: data },
    rect: { current: { initial: initialRect, translated: translatedRect } },
  };
}

function buildBoardFixture() {
  // Two w-72 (288px) lists separated by a 16px gap (gap-4):
  // list_1: x = [0, 288]
  // gap:    x = (288, 304)
  // list_2: x = [304, 592]
  // list_3: x = [608, 896] (empty list)
  const list1Rect = makeRect(0, 60, 288, 600);
  const list2Rect = makeRect(304, 60, 288, 600);
  const list3Rect = makeRect(608, 60, 288, 600);

  // Cards sit inside px-3 (12px horizontal padding) below a 44px header
  const card1aRect = makeRect(12, 108, 264, 80); // bottom 188
  const card1bRect = makeRect(12, 196, 264, 80); // bottom 276 (8px gap-2 from card1a)
  const card2aRect = makeRect(316, 108, 264, 80); // bottom 188
  const card2bRect = makeRect(316, 196, 264, 80); // bottom 276

  const entries: Array<[DroppableContainer, ClientRect]> = [
    [makeContainer("list_1", { type: "list" }, list1Rect), list1Rect],
    [makeContainer("list_2", { type: "list" }, list2Rect), list2Rect],
    [makeContainer("list_3", { type: "list" }, list3Rect), list3Rect],
    [makeContainer("card_1a", { type: "card", listId: "list_1" }, card1aRect), card1aRect],
    [makeContainer("card_1b", { type: "card", listId: "list_1" }, card1bRect), card1bRect],
    [makeContainer("card_2a", { type: "card", listId: "list_2" }, card2aRect), card2aRect],
    [makeContainer("card_2b", { type: "card", listId: "list_2" }, card2bRect), card2bRect],
  ];

  const droppableContainers = entries.map(([c]) => c);
  const droppableRects = new Map<UniqueIdentifier, ClientRect>(entries.map(([c, r]) => [c.id, r]));

  return {
    list1Rect,
    list2Rect,
    list3Rect,
    card1aRect,
    card1bRect,
    card2aRect,
    card2bRect,
    droppableContainers,
    droppableRects,
  };
}

describe("createBoardCollisionDetection", () => {
  it("triggers cross-list collision immediately when pointer crosses target list left border, even in column padding", () => {
    const fixture = buildBoardFixture();
    const activeListIdRef = { current: "list_1" as string | null };
    const lastOverIdRef = { current: "card_1a" as UniqueIdentifier | null };
    const detect = createBoardCollisionDetection({ activeListIdRef, lastOverIdRef });

    // Dragging card_1a rightwards: pointer just crossed list_2 left edge (304)
    // and is in list_2's px-3 left padding (304..315, before card_2a.left=316),
    // while the dragged card rect is still ~90% inside list_1!
    const collisionRect = makeRect(60, 108, 264, 80);
    const active = makeActive(
      "card_1a",
      { type: "card", listId: "list_1" },
      fixture.card1aRect,
      collisionRect,
    );

    const collisions = detect({
      active,
      collisionRect,
      droppableContainers: fixture.droppableContainers,
      droppableRects: fixture.droppableRects,
      pointerCoordinates: { x: 304, y: 140 },
    });

    expect(collisions).toHaveLength(1);
    expect(collisions[0]?.id).toBe("card_2a");
    expect(lastOverIdRef.current).toBe("card_2a");
  });

  it("triggers reverse cross-list collision immediately when pointer crosses back across list_1 right border", () => {
    const fixture = buildBoardFixture();
    const activeListIdRef = { current: "list_2" as string | null };
    const lastOverIdRef = { current: "card_2a" as UniqueIdentifier | null };
    const detect = createBoardCollisionDetection({ activeListIdRef, lastOverIdRef });

    // Dragging card_2a leftwards: pointer just crossed list_1 right edge (288),
    // while the dragged card rect is still ~90% inside list_2.
    const collisionRect = makeRect(270, 108, 264, 80);
    const active = makeActive(
      "card_2a",
      { type: "card", listId: "list_2" },
      fixture.card2aRect,
      collisionRect,
    );

    const collisions = detect({
      active,
      collisionRect,
      droppableContainers: fixture.droppableContainers,
      droppableRects: fixture.droppableRects,
      pointerCoordinates: { x: 288, y: 140 },
    });

    expect(collisions).toHaveLength(1);
    expect(collisions[0]?.id).toBe("card_1a");
    expect(lastOverIdRef.current).toBe("card_1a");
  });

  it("retains lastOverIdRef in the inter-column gap (hysteresis) instead of dropping or jumping", () => {
    const fixture = buildBoardFixture();
    const activeListIdRef = { current: "list_1" as string | null };
    const lastOverIdRef = { current: "card_1a" as UniqueIdentifier | null };
    const detect = createBoardCollisionDetection({ activeListIdRef, lastOverIdRef });

    const collisionRect = makeRect(160, 108, 264, 80);
    const active = makeActive(
      "card_1a",
      { type: "card", listId: "list_1" },
      fixture.card1aRect,
      collisionRect,
    );

    // Cursor is at x = 296 (inside the 16px gap between list_1 [0..288] and list_2 [304..592])
    const collisions = detect({
      active,
      collisionRect,
      droppableContainers: fixture.droppableContainers,
      droppableRects: fixture.droppableRects,
      pointerCoordinates: { x: 296, y: 140 },
    });

    expect(collisions).toHaveLength(1);
    expect(collisions[0]?.id).toBe("card_1a");
  });

  it("targets the right vertical slot when crossing into another list (header, card, gap, below cards, empty list)", () => {
    const fixture = buildBoardFixture();
    const activeListIdRef = { current: "list_1" as string | null };
    const lastOverIdRef = { current: "card_1a" as UniqueIdentifier | null };
    const detect = createBoardCollisionDetection({ activeListIdRef, lastOverIdRef });

    const collisionRect = makeRect(200, 108, 264, 80);
    const active = makeActive(
      "card_1a",
      { type: "card", listId: "list_1" },
      fixture.card1aRect,
      collisionRect,
    );

    const checkAt = (x: number, y: number) =>
      detect({
        active,
        collisionRect,
        droppableContainers: fixture.droppableContainers,
        droppableRects: fixture.droppableRects,
        pointerCoordinates: { x, y },
      })[0]?.id;

    // Over list_2 header (above card_2a) -> inserts at card_2a (top of list_2)
    expect(checkAt(350, 80)).toBe("card_2a");
    // Aligned with card_2a -> inserts at card_2a
    expect(checkAt(350, 140)).toBe("card_2a");
    // In vertical gap between card_2a (bottom 188) and card_2b (top 196) -> inserts at card_2b
    expect(checkAt(350, 192)).toBe("card_2b");
    // Below last card (card_2b bottom 276) -> targets list_2 container (append to end)
    expect(checkAt(350, 400)).toBe("list_2");
    // Over empty list_3 -> targets list_3 container
    expect(checkAt(650, 140)).toBe("list_3");
  });

  it("handles same-list vertical targeting and breaks exact gap ties in favor of the active card", () => {
    const fixture = buildBoardFixture();
    const activeListIdRef = { current: "list_1" as string | null };
    const lastOverIdRef = { current: "card_1a" as UniqueIdentifier | null };
    const detect = createBoardCollisionDetection({ activeListIdRef, lastOverIdRef });

    const collisionRect = makeRect(12, 108, 264, 80);
    const active = makeActive(
      "card_1a",
      { type: "card", listId: "list_1" },
      fixture.card1aRect,
      collisionRect,
    );

    const checkAt = (y: number) =>
      detect({
        active,
        collisionRect,
        droppableContainers: fixture.droppableContainers,
        droppableRects: fixture.droppableRects,
        pointerCoordinates: { x: 100, y },
      })[0]?.id;

    // Above all cards -> top card
    expect(checkAt(70)).toBe("card_1a");
    // Inside card_1b -> card_1b
    expect(checkAt(220)).toBe("card_1b");
    // Below all cards -> bottom card (not list container, keeping SortableContext transforms active)
    expect(checkAt(450)).toBe("card_1b");
    // Exact midpoint of 8px gap between card_1a (bottom 188) and card_1b (top 196): y = 192
    // Distance to both is 4; tie-breaker prefers active.id ("card_1a")
    expect(checkAt(192)).toBe("card_1a");
  });

  it("collides list drags only against list containers, never card containers", () => {
    const fixture = buildBoardFixture();
    const detect = createBoardCollisionDetection();

    const collisionRect = makeRect(290, 60, 288, 600);
    const active = makeActive("list_1", { type: "list" }, fixture.list1Rect, collisionRect);

    const collisions = detect({
      active,
      collisionRect,
      droppableContainers: fixture.droppableContainers,
      droppableRects: fixture.droppableRects,
      pointerCoordinates: { x: 350, y: 140 },
    });

    expect(collisions.length).toBeGreaterThan(0);
    for (const collision of collisions) {
      expect(String(collision.id)).toMatch(/^list_/);
    }
  });

  it("falls back to closestCorners when pointerCoordinates is null (keyboard sensor)", () => {
    const fixture = buildBoardFixture();
    const detect = createBoardCollisionDetection();

    const collisionRect = makeRect(316, 108, 264, 80);
    const active = makeActive(
      "card_1a",
      { type: "card", listId: "list_1" },
      fixture.card1aRect,
      collisionRect,
    );

    const collisions = detect({
      active,
      collisionRect,
      droppableContainers: fixture.droppableContainers,
      droppableRects: fixture.droppableRects,
      pointerCoordinates: null,
    });

    expect(collisions.length).toBeGreaterThan(0);
    expect(collisions[0]?.id).toBe("card_2a");
  });
});
