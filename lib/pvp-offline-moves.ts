/**
 * Offline PvP move queue — stores moves locally when disconnected and replays on reconnect.
 */

import { arrayOf, isRecord, storageItem } from "@/lib/typed-storage";

const LS_KEY = "ca_pvp_pending_moves";

export interface PendingPvpMove {
  gameId: string;
  uci: string;
  clientTimestamp: number;
}

function isPendingPvpMove(value: unknown): value is PendingPvpMove {
  return (
    isRecord(value) &&
    typeof value.gameId === "string" &&
    typeof value.uci === "string" &&
    typeof value.clientTimestamp === "number"
  );
}

const pendingMoves = storageItem(LS_KEY, arrayOf(isPendingPvpMove), () => []);

export function getPendingPvpMoves(gameId: string): PendingPvpMove[] {
  return pendingMoves.get().filter((m) => m.gameId === gameId);
}

export function enqueuePendingPvpMove(gameId: string, uci: string): void {
  pendingMoves.set([...pendingMoves.get(), { gameId, uci, clientTimestamp: Date.now() }]);
}

export function clearPendingPvpMoves(gameId: string): void {
  pendingMoves.set(pendingMoves.get().filter((m) => m.gameId !== gameId));
}

export async function replayPendingPvpMoves(
  gameId: string,
  submitMove: (uci: string) => Promise<boolean>
): Promise<number> {
  const pending = getPendingPvpMoves(gameId);
  let replayed = 0;
  for (const move of pending) {
    const ok = await submitMove(move.uci);
    if (ok) replayed += 1;
    else break;
  }
  if (replayed === pending.length) {
    clearPendingPvpMoves(gameId);
  }
  return replayed;
}
