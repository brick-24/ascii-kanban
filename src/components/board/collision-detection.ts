import {
  closestCenter,
  closestCorners,
  type ClientRect,
  type Collision,
  type CollisionDetection,
  type DroppableContainer,
  type UniqueIdentifier,
} from "@dnd-kit/core";

export interface BoardCollisionOptions {
  activeListIdRef?: { current: string | null };
  lastOverIdRef?: { current: UniqueIdentifier | null };
}

function toCollision(container: DroppableContainer, value = 0): Collision {
  return {
    id: container.id,
    data: { droppableContainer: container, value },
  };
}

function verticalDistance(y: number, rect: ClientRect): number {
  if (y < rect.top) return rect.top - y;
  if (y > rect.bottom) return y - rect.bottom;
  return 0;
}

/**
 * Creates a pointer-boundary collision detector for the Kanban board:
 * - Card drags switch lists as soon as `pointerCoordinates.x` crosses a list boundary,
 *   retaining the previous collision in inter-column gaps to prevent flicker.
 * - List drags collide only against other list containers using `closestCenter`.
 * - Keyboard drags (`pointerCoordinates === null`) fall back to `closestCorners`.
 */
export function createBoardCollisionDetection(options?: BoardCollisionOptions): CollisionDetection {
  return (args) => {
    const { active, droppableContainers, droppableRects, pointerCoordinates } = args;
    const activeType = active.data.current?.["type"];

    if (activeType === "list") {
      const listContainers = droppableContainers.filter(
        (container) => container.data.current?.["type"] === "list",
      );
      return closestCenter({ ...args, droppableContainers: listContainers });
    }

    if (activeType === "card") {
      if (!pointerCoordinates) {
        return closestCorners(args);
      }

      const { x: px, y: py } = pointerCoordinates;

      let targetList: DroppableContainer | null = null;
      for (const container of droppableContainers) {
        if (container.data.current?.["type"] !== "list") continue;
        const rect = droppableRects.get(container.id);
        if (rect && px >= rect.left && px <= rect.right) {
          targetList = container;
          break;
        }
      }

      if (!targetList) {
        const lastId = options?.lastOverIdRef?.current;
        if (lastId != null) {
          const matched = droppableContainers.find((container) => container.id === lastId);
          if (matched) {
            return [toCollision(matched)];
          }
        }
        return [];
      }

      const targetListId = String(targetList.id);
      const activeListId =
        options?.activeListIdRef?.current ??
        (active.data.current?.["listId"] as string | undefined) ??
        null;

      const cardsInList: Array<{ container: DroppableContainer; rect: ClientRect }> = [];
      for (const container of droppableContainers) {
        if (container.data.current?.["type"] !== "card") continue;
        if (String(container.data.current?.["listId"]) !== targetListId) continue;
        const rect = droppableRects.get(container.id);
        if (!rect) continue;
        cardsInList.push({ container, rect });
      }
      cardsInList.sort((a, b) => a.rect.top - b.rect.top);

      let chosen: DroppableContainer;

      if (targetListId !== activeListId) {
        const otherCards = cardsInList.filter(({ container }) => container.id !== active.id);
        if (otherCards.length === 0) {
          chosen = targetList;
        } else {
          const firstBelow = otherCards.find(({ rect }) => py <= rect.bottom);
          chosen = firstBelow ? firstBelow.container : targetList;
        }
      } else {
        if (cardsInList.length === 0) {
          chosen = targetList;
        } else {
          let best = cardsInList[0]!;
          let bestDist = verticalDistance(py, best.rect);
          for (let i = 1; i < cardsInList.length; i++) {
            const candidate = cardsInList[i]!;
            const dist = verticalDistance(py, candidate.rect);
            if (dist < bestDist || (dist === bestDist && candidate.container.id === active.id)) {
              best = candidate;
              bestDist = dist;
            }
          }
          chosen = best.container;
        }
      }

      if (options?.lastOverIdRef) {
        options.lastOverIdRef.current = chosen.id;
      }

      return [toCollision(chosen)];
    }

    return closestCorners(args);
  };
}
