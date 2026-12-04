import { Chess } from "chess.js";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthedUserFromRequest } from "@/lib/supabase-auth-request";
import { createServiceSupabase } from "@/lib/supabase-service";
import type { PvpGameRow, PvpMoveRow } from "@/lib/pvp-chess";
import { replayGameFromUcis, normalizeUci } from "@/lib/pvp-chess";
import { applyUciMove } from "@/lib/learn-chess-utils";
import {
  applyMoveClockUpdate,
  checkTimeoutForTimedGame,
  lagCompensationMs,
} from "@/lib/pvp-clock-server";
import { computeMoveTimeSpentMs } from "@/lib/pvp-move-time";
import { pvpRateLimitOrResponse } from "@/lib/pvp-api-rate-limit";
import { notifyCorrespondenceYourTurn } from "@/lib/pvp-correspondence-notify";

import type { PvpMoveResponse } from "@/lib/api-contract";
import { parseJsonBody } from "@/lib/api-validation";

const moveBodySchema = z.object({
  uci: z.string().max(8),
  thinkMs: z.unknown().optional(),
});

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ gameId: string }> }
) {
  const limited = await pvpRateLimitOrResponse(request, { windowMs: 60_000, max: 120 });
  if (limited) return limited;

  const user = await getAuthedUserFromRequest(request, supabaseUrl, supabaseAnonKey);
  if (!user) return jsonError("Unauthorized", 401);

  const sb = createServiceSupabase();
  if (!sb) return jsonError("Server misconfigured", 503);

  const { gameId } = await context.params;
  const parsedBody = await parseJsonBody(request, moveBodySchema, { maxBytes: 2_000 });
  if (!parsedBody.ok) return jsonError("Invalid UCI", parsedBody.status);
  const body = parsedBody.data;
  const uci = normalizeUci(body.uci);
  if (!uci) return jsonError("Invalid UCI", 400);

  const { data: game, error: gErr } = await sb
    .from("pvp_games")
    .select("*")
    .eq("id", gameId)
    .maybeSingle();

  if (gErr || !game) return jsonError("Game not found", 404);
  const row = game as PvpGameRow;

  if (row.status !== "playing") return jsonError("Game is not active", 400);
  if (!row.black_user_id) return jsonError("Game not started", 400);

  const isWhite = row.white_user_id === user.id;
  const isBlack = row.black_user_id === user.id;
  if (!isWhite && !isBlack) return jsonError("Forbidden", 403);

  const { data: moveRows, error: mErr } = await sb
    .from("pvp_moves")
    .select("ply,uci,played_by")
    .eq("game_id", gameId)
    .order("ply", { ascending: true });

  if (mErr) return jsonError("Failed to load moves", 500);

  const sorted = (moveRows ?? []) as Pick<PvpMoveRow, "ply" | "uci" | "played_by">[];
  const ucis = sorted.map((r) => r.uci);
  const chess = replayGameFromUcis(ucis);

  const now = Date.now();
  const expectWhite = chess.turn() === "w";
  const isMover = expectWhite ? isWhite : isBlack;
  const lagMs =
    isMover && row.clock_mode === "timed"
      ? lagCompensationMs(computeMoveTimeSpentMs(row.clock_turn_started_at, now), body.thinkMs)
      : 0;
  const timeoutEarly = checkTimeoutForTimedGame(row, chess, now - lagMs);
  if (timeoutEarly) {
    await sb.from("pvp_games").update(timeoutEarly).eq("id", gameId).eq("status", "playing");
    return jsonError(timeoutEarly.status === "aborted" ? "Game aborted" : "Game over (time)", 400);
  }

  const expectedPly = ucis.length + 1;
  if (!isMover) return jsonError("Not your turn", 400);

  const clock = applyMoveClockUpdate(row, chess, now, lagMs);
  if (clock.kind === "timeout") {
    await sb.from("pvp_games").update(clock.patch).eq("id", gameId).eq("status", "playing");
    return jsonError(clock.patch.status === "aborted" ? "Game aborted" : "Time forfeiture", 400);
  }

  const timeSpentMs =
    row.clock_mode === "timed" || row.clock_mode === "correspondence"
      ? computeMoveTimeSpentMs(row.clock_turn_started_at, now)
      : null;

  // Applied on the replayed game so threefold repetition sees the full history.
  const next: Chess = chess;
  if (!applyUciMove(next, uci)) return jsonError("Illegal move", 400);

  let result: string | null = row.result;
  let resultReason: string | null = row.result_reason;
  let newStatus: PvpGameRow["status"] = row.status;

  if (next.isCheckmate()) {
    const loser = next.turn();
    result = loser === "w" ? "0-1" : "1-0";
    resultReason = "checkmate";
    newStatus = "finished";
  } else if (next.isStalemate()) {
    result = "1/2-1/2";
    resultReason = "stalemate";
    newStatus = "finished";
  } else if (next.isThreefoldRepetition()) {
    result = "1/2-1/2";
    resultReason = "threefold_repetition";
    newStatus = "finished";
  } else if (next.isInsufficientMaterial()) {
    result = "1/2-1/2";
    resultReason = "insufficient_material";
    newStatus = "finished";
  } else if (next.isDrawByFiftyMoves()) {
    result = "1/2-1/2";
    resultReason = "fifty_move_rule";
    newStatus = "finished";
  }

  const ongoingClock: Record<string, unknown> = {
    draw_offered_by: null,
    takeback_offered_by: null,
  };
  if (row.clock_mode === "timed" && clock.kind === "tick") {
    ongoingClock.white_remaining_ms = clock.white_remaining_ms;
    ongoingClock.black_remaining_ms = clock.black_remaining_ms;
    ongoingClock.clock_turn_started_at = clock.clock_turn_started_at;
  } else if (row.clock_mode === "correspondence" && clock.kind === "tick") {
    ongoingClock.clock_turn_started_at = clock.clock_turn_started_at;
  }

  // The (game_id, ply) unique constraint serializes concurrent moves, so the move goes in first.
  const { data: insertedMove, error: insErr } = await sb
    .from("pvp_moves")
    .insert({
      game_id: gameId,
      ply: expectedPly,
      uci,
      played_by: user.id,
      time_spent_ms: timeSpentMs,
    })
    .select("id, game_id, ply, uci, played_by, created_at, time_spent_ms")
    .single();

  if (insErr || !insertedMove) {
    if (insErr?.code === "23505") return jsonError("Move already submitted", 409);
    console.error("[pvp/move] insert failed", insErr);
    return jsonError("Insert failed", 500);
  }

  const gameUpdate =
    newStatus === "finished"
      ? { status: newStatus, result, result_reason: resultReason, ...ongoingClock }
      : ongoingClock;
  const { data: updatedRows, error: updErr } = await sb
    .from("pvp_games")
    .update(gameUpdate)
    .eq("id", gameId)
    .eq("status", "playing")
    .select("id");

  if (updErr || !updatedRows?.length) {
    // Resigned, timed out or aborted between the read and this move: undo the insert.
    await sb.from("pvp_moves").delete().eq("id", insertedMove.id);
    if (updErr) {
      console.error("[pvp/move] game update failed", updErr);
      return jsonError("Update failed", 500);
    }
    return jsonError("Game is not active", 409);
  }

  if (newStatus !== "finished") {
    void notifyCorrespondenceYourTurn(
      sb,
      { ...row, ...ongoingClock } as PvpGameRow,
      user.id,
      gameId,
      request.headers.get("origin")
    );
  }

  const gamePatch: Partial<PvpGameRow> = {
    status: newStatus,
    result,
    result_reason: resultReason,
    draw_offered_by: null,
    takeback_offered_by: null,
  };
  if (row.clock_mode === "timed" && clock.kind === "tick") {
    gamePatch.white_remaining_ms = clock.white_remaining_ms;
    gamePatch.black_remaining_ms = clock.black_remaining_ms;
    gamePatch.clock_turn_started_at = clock.clock_turn_started_at;
  } else if (row.clock_mode === "correspondence" && clock.kind === "tick") {
    gamePatch.clock_turn_started_at = clock.clock_turn_started_at;
  }

  return NextResponse.json({
    ok: true,
    ply: expectedPly,
    uci,
    move: insertedMove,
    game: gamePatch,
    gameOver: newStatus === "finished",
    result,
    resultReason,
    serverNow: Date.now(),
  } satisfies PvpMoveResponse);
}
