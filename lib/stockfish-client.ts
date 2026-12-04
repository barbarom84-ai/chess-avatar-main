"use client";

/**
 * Singleton Stockfish Web Worker with a serialized command queue.
 * High-priority tasks (review, bot moves) run before low-priority UI eval.
 */

import { Chess } from "chess.js";
import { parseEngineScoreLine } from "@/lib/engine-eval";
import {
  getStockfishEnginePreference,
  stockfishWorkerUrl,
  subscribeStockfishEnginePreference,
  type StockfishEngineId,
} from "@/lib/stockfish-engine-preference";

const DEBUG =
  typeof window !== "undefined" &&
  (window as unknown as { __CHESS_DEBUG?: boolean }).__CHESS_DEBUG;

export const WORKER_IDLE_GRACE_MS = 10_000;

type QueueTask = () => Promise<void>;
export type StockfishPriority = "high" | "low";

type QueuedItem = {
  task: QueueTask;
  priority: StockfishPriority;
  cancel: (err: Error) => void;
};

export type StockfishSearchCtx<T> = {
  send: (cmd: string) => void;
  stop: () => void;
  onLine: (handler: (line: string) => T | undefined) => void;
};

export type ParsedStockfishPvInfo = {
  depth: number;
  multipv: number;
  evalPawns: number;
  isMate: boolean;
  mateInMoves: number | null;
  pvUci: string[];
};

/** Parse a Stockfish `info … pv …` line. `multipv` defaults to 1 when omitted. */
export function parseStockfishPvInfoLine(
  line: string
): ParsedStockfishPvInfo | null {
  if (!line.startsWith("info ") || !line.includes(" pv ")) return null;

  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  if (!depthMatch) return null;

  const multipvMatch = line.match(/\bmultipv\s+(\d+)/);

  let evalPawns = 0;
  let isMate = false;
  let mateInMoves: number | null = null;

  const cpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
  if (cpMatch) {
    evalPawns = parseInt(cpMatch[1], 10) / 100;
  } else {
    const mateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
    if (mateMatch) {
      const mateIn = parseInt(mateMatch[1], 10);
      evalPawns = mateIn > 0 ? 10 : -10;
      isMate = true;
      mateInMoves = mateIn;
    }
  }

  const pvIndex = line.indexOf(" pv ");
  const pvPart = line.slice(pvIndex + 4).trim();
  const pvUci = pvPart.split(/\s+/).filter((m) => /^[a-h][1-8][a-h][1-8]/.test(m));
  if (pvUci.length === 0) return null;

  return {
    depth: parseInt(depthMatch[1], 10),
    multipv: multipvMatch ? parseInt(multipvMatch[1], 10) : 1,
    evalPawns,
    isMate,
    mateInMoves,
    pvUci,
  };
}

export type ContinuousPvLine = {
  multipv: number;
  evalPawns: number;
  isMate?: boolean;
  mateInMoves?: number;
  pvUci: string[];
  depth: number;
};

export type ContinuousAnalysisSnapshot = {
  evalPawns: number;
  depth: number;
  lines: ContinuousPvLine[];
};

class StockfishClient {
  private worker: Worker | null = null;
  private ready = false;
  private messageQueue: string[] = [];
  private taskQueue: QueuedItem[] = [];
  private running = false;
  private refCount = 0;
  private readyWaiters: Array<(ok: boolean) => void> = [];
  private idleEvalHandler: ((line: string) => void) | null = null;
  private continuousSessionId = 0;
  private engineId: StockfishEngineId = getStockfishEnginePreference();
  private engineDisplayName: string | null = null;
  private engineListeners = new Set<() => void>();
  private preferenceUnsub: (() => void) | null = null;
  private activeFail: ((err: Error) => void) | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  acquire(): void {
    this.refCount += 1;
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.refCount === 1) {
      this.ensurePreferenceSubscription();
      this.initWorker();
    }
  }

  /** The worker outlives the last release by a grace delay so page navigations reuse it. */
  release(): void {
    this.refCount = Math.max(0, this.refCount - 1);
    if (this.refCount > 0 || this.idleTimer) return;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.refCount > 0) return;
      this.destroyWorker();
      this.preferenceUnsub?.();
      this.preferenceUnsub = null;
    }, WORKER_IDLE_GRACE_MS);
  }

  get isReady(): boolean {
    return this.ready;
  }

  get isSearchRunning(): boolean {
    return this.running;
  }

  get activeEngineId(): StockfishEngineId {
    return this.engineId;
  }

  get activeEngineName(): string | null {
    return this.engineDisplayName;
  }

  /** Notify when the worker restarts (version change) or readiness flips. */
  onEngineChange(listener: () => void): () => void {
    this.engineListeners.add(listener);
    return () => {
      this.engineListeners.delete(listener);
    };
  }

  private notifyEngineChange(): void {
    for (const listener of this.engineListeners) {
      try {
        listener();
      } catch {
        // ignore listener errors
      }
    }
  }

  private ensurePreferenceSubscription(): void {
    if (this.preferenceUnsub || typeof window === "undefined") return;
    this.preferenceUnsub = subscribeStockfishEnginePreference((id) => {
      if (id === this.engineId && this.worker) return;
      this.restartWithEngine(id);
    });
  }

  private restartWithEngine(id: StockfishEngineId): void {
    this.engineId = id;
    const waiters = this.readyWaiters.splice(0);
    waiters.forEach((w) => w(false));
    this.destroyWorker();
    // Create the new worker before notifying listeners so waitUntilReady()
    // can attach (it resolves false immediately when worker is null).
    if (this.refCount > 0) this.initWorker();
    this.notifyEngineChange();
  }

  private initWorker(): void {
    if (this.worker) return;
    this.engineId = getStockfishEnginePreference();
    this.engineDisplayName = null;
    try {
      const worker = new Worker(stockfishWorkerUrl(this.engineId));
      this.worker = worker;

      worker.onmessage = (e: MessageEvent) => {
        const message = e.data;
        if (typeof message !== "string") return;
        if (DEBUG) console.log("Stockfish:", message);

        if (message.startsWith("id name ")) {
          this.engineDisplayName = message.slice("id name ".length).trim();
        }
        if (message.includes("uciok")) worker.postMessage("isready");
        if (message.includes("readyok")) {
          this.ready = true;
          while (this.messageQueue.length > 0) {
            const cmd = this.messageQueue.shift();
            if (cmd) worker.postMessage(cmd);
          }
          const waiters = this.readyWaiters.splice(0);
          waiters.forEach((w) => w(true));
          this.notifyEngineChange();
          this.drainQueue();
          return;
        }

        if (!this.running && this.idleEvalHandler) {
          this.idleEvalHandler(message);
        }
      };

      worker.postMessage("uci");
    } catch (error) {
      console.error("Erreur init Stockfish:", error);
      this.ready = false;
      const waiters = this.readyWaiters.splice(0);
      waiters.forEach((w) => w(false));
      this.notifyEngineChange();
    }
  }

  private destroyWorker(): void {
    const err = new Error("Stockfish engine restarted");
    this.activeFail?.(err);
    this.activeFail = null;
    const queued = this.taskQueue.splice(0);
    for (const item of queued) item.cancel(err);
    this.running = false;
    this.messageQueue = [];
    this.idleEvalHandler = null;
    this.ready = false;
    this.engineDisplayName = null;
    if (this.worker) {
      try {
        this.worker.postMessage("stop");
      } catch {
        // terminating
      }
      this.worker.terminate();
      this.worker = null;
    }
  }

  waitUntilReady(timeoutMs = 15_000): Promise<boolean> {
    if (this.ready) return Promise.resolve(true);
    if (!this.worker) return Promise.resolve(false);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.readyWaiters.indexOf(done);
        if (idx >= 0) this.readyWaiters.splice(idx, 1);
        resolve(false);
      }, timeoutMs);
      const done = (ok: boolean) => {
        clearTimeout(timer);
        resolve(ok);
      };
      this.readyWaiters.push(done);
    });
  }

  sendCommand(command: string): void {
    if (!this.worker) return;
    if (this.ready) this.worker.postMessage(command);
    else this.messageQueue.push(command);
  }

  stop(): void {
    this.sendCommand("stop");
  }

  stopContinuousAnalysis(): void {
    this.continuousSessionId += 1;
    if (this.idleEvalHandler) {
      this.stop();
      this.idleEvalHandler = null;
    }
  }

  private canRunIdleAnalysis(): boolean {
    return this.ready && !this.running && this.taskQueue.length === 0;
  }

  private parseInfoLine(line: string) {
    return parseStockfishPvInfoLine(line);
  }

  private buildContinuousSnapshot(
    lineMap: Map<number, ContinuousPvLine>
  ): ContinuousAnalysisSnapshot | null {
    const lines = [...lineMap.values()].sort((a, b) => a.multipv - b.multipv);
    if (lines.length === 0) return null;
    const primary = lines[0]!;
    return {
      evalPawns: primary.evalPawns,
      depth: primary.depth,
      lines,
    };
  }

  requestContinuousAnalysis(
    fen: string,
    onUpdate: (snapshot: ContinuousAnalysisSnapshot) => void,
    opts?: { multipv?: number }
  ): boolean {
    if (!this.canRunIdleAnalysis()) return false;

    this.stopContinuousAnalysis();
    const sessionId = this.continuousSessionId;
    const multipv = opts?.multipv ?? 3;
    const lineMap = new Map<number, ContinuousPvLine>();
    let goSent = false;

    this.idleEvalHandler = (line) => {
      if (sessionId !== this.continuousSessionId) return;
      if (!goSent && line.startsWith("bestmove")) return;

      if (line.startsWith("bestmove")) {
        this.idleEvalHandler = null;
        return;
      }

      if (!goSent) return;

      const parsed = this.parseInfoLine(line);
      if (parsed) {
        lineMap.set(parsed.multipv, {
          multipv: parsed.multipv,
          evalPawns: parsed.evalPawns,
          isMate: parsed.isMate || undefined,
          mateInMoves: parsed.mateInMoves ?? undefined,
          pvUci: parsed.pvUci,
          depth: parsed.depth,
        });
        const snapshot = this.buildContinuousSnapshot(lineMap);
        if (snapshot) onUpdate(snapshot);
      }
    };

    this.sendCommand(`setoption name MultiPV value ${multipv}`);
    this.sendCommand(`position fen ${fen}`);
    this.sendCommand("go infinite");
    goSent = true;
    return true;
  }

  requestIdleAnalysis(
    fen: string,
    depth: number,
    onLine: (line: string) => void
  ): void {
    if (!this.canRunIdleAnalysis()) return;
    this.stopContinuousAnalysis();
    let goSent = false;
    this.idleEvalHandler = (line) => {
      if (!goSent && line.startsWith("bestmove")) return;
      onLine(line);
      if (line.startsWith("bestmove")) {
        this.idleEvalHandler = null;
      }
    };
    this.sendCommand(`position fen ${fen}`);
    this.sendCommand(`go depth ${depth}`);
    goSent = true;
  }

  enqueue<T>(
    run: (ctx: StockfishSearchCtx<T>) => void,
    priority: StockfishPriority = "high"
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const cancel = (err: Error) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      const task: QueueTask = async () => {
        if (settled) return;
        if (!this.worker || !this.ready) {
          cancel(new Error("Stockfish not ready"));
          return;
        }

        this.stopContinuousAnalysis();
        this.sendCommand("stop");

        let goSent = false;
        let lineHandler: ((line: string) => T | undefined) | null = null;

        const finish = (result: T) => {
          if (settled) return;
          settled = true;
          this.activeFail = null;
          this.worker?.removeEventListener("message", listener);
          resolve(result);
        };

        const fail = (err: Error) => {
          if (settled) return;
          settled = true;
          this.activeFail = null;
          this.worker?.removeEventListener("message", listener);
          reject(err);
        };

        this.activeFail = fail;

        const listener = (e: MessageEvent) => {
          const message = e.data;
          if (typeof message !== "string" || !lineHandler) return;

          if (!goSent && message.startsWith("bestmove")) {
            return;
          }

          const result = lineHandler(message);
          if (result !== undefined) {
            finish(result);
          }
        };

        this.worker.addEventListener("message", listener);

        const ctx: StockfishSearchCtx<T> = {
          send: (cmd) => {
            if (cmd.startsWith("go ")) goSent = true;
            this.sendCommand(cmd);
          },
          stop: () => this.stop(),
          onLine: (handler) => {
            lineHandler = handler;
          },
        };

        try {
          run(ctx);
          if (!lineHandler) {
            fail(new Error("Stockfish search missing onLine handler"));
          }
        } catch (err) {
          fail(err instanceof Error ? err : new Error(String(err)));
        }
      };

      this.taskQueue.push({ task, priority, cancel });
      this.drainQueue();
    });
  }

  private drainQueue(): void {
    if (this.running || !this.ready || this.taskQueue.length === 0) return;
    const highIdx = this.taskQueue.findIndex((q) => q.priority === "high");
    const pick = highIdx >= 0 ? highIdx : 0;
    const item = this.taskQueue.splice(pick, 1)[0]!;
    this.running = true;
    void item.task().finally(() => {
      this.sendCommand("setoption name MultiPV value 1");
      this.running = false;
      this.drainQueue();
    });
  }
}

export const stockfishClient = new StockfishClient();

export type EngineLineScore = {
  move: string;
  evalPawns: number;
  isMate?: boolean;
  mateInMoves?: number;
};

export type BestMoveAndEvalResult = {
  move: string;
  evalPawns: number;
  isMate?: boolean;
  mateInMoves?: number;
  /** Engine's second line (MultiPV ≥ 2 only; absent with a single legal move). */
  second?: EngineLineScore;
};

/**
 * Accumulates Stockfish output for a best-move search. Scores are tracked per
 * `multipv` index so the second line never overwrites the first one.
 * Returns the result on the `bestmove` line, `undefined` before.
 */
export function createBestMoveAndEvalCollector(): (
  line: string
) => BestMoveAndEvalResult | undefined {
  const scores = new Map<number, Omit<EngineLineScore, "move"> & { move?: string }>();
  return (line) => {
    if (line.startsWith("info ") && line.includes(" score ")) {
      const parsed = parseStockfishPvInfoLine(line);
      if (parsed) {
        scores.set(parsed.multipv, {
          move: parsed.pvUci[0],
          evalPawns: parsed.evalPawns,
          isMate: parsed.isMate || undefined,
          mateInMoves: parsed.mateInMoves ?? undefined,
        });
      } else {
        const cp = line.match(/\bscore\s+cp\s+(-?\d+)/);
        const mate = line.match(/\bscore\s+mate\s+(-?\d+)/);
        const mp = line.match(/\bmultipv\s+(\d+)/);
        const idx = mp ? parseInt(mp[1], 10) : 1;
        if (cp) {
          scores.set(idx, { evalPawns: parseInt(cp[1], 10) / 100 });
        } else if (mate) {
          const mateIn = parseInt(mate[1], 10);
          scores.set(idx, {
            evalPawns: mateIn > 0 ? 10 : -10,
            isMate: true,
            mateInMoves: mateIn,
          });
        }
      }
    }
    if (!line.startsWith("bestmove")) return undefined;
    const move = line.split(/\s+/)[1] ?? "";
    const first = scores.get(1);
    const second = scores.get(2);
    return {
      move,
      evalPawns: first?.evalPawns ?? 0,
      isMate: first?.isMate,
      mateInMoves: first?.mateInMoves,
      second:
        second?.move && second.move !== move
          ? {
              move: second.move,
              evalPawns: second.evalPawns,
              isMate: second.isMate,
              mateInMoves: second.mateInMoves,
            }
          : undefined,
    };
  };
}

export async function stockfishGetBestMoveForFen(
  fen: string,
  depth: number,
  priority: StockfishPriority = "high"
): Promise<string> {
  return stockfishClient.enqueue((ctx) => {
    ctx.onLine((line) => {
      if (line.startsWith("bestmove")) {
        const parts = line.split(/\s+/);
        return parts[1] ?? "";
      }
      return undefined;
    });
    ctx.send(`position fen ${fen}`);
    ctx.send(`go depth ${depth}`);
    setTimeout(() => ctx.stop(), stockfishSearchBudgetMs(depth));
  }, priority);
}

export async function stockfishGetBestMoveAndEval(
  fen: string,
  depth: number,
  priority: StockfishPriority = "high",
  opts?: { multipv?: number }
): Promise<BestMoveAndEvalResult> {
  const multipv = Math.max(1, opts?.multipv ?? 1);
  return stockfishClient.enqueue((ctx) => {
    ctx.onLine(createBestMoveAndEvalCollector());

    ctx.send(`setoption name MultiPV value ${multipv}`);
    ctx.send(`position fen ${fen}`);
    ctx.send(`go depth ${depth}`);
    setTimeout(() => ctx.stop(), stockfishSearchBudgetMs(depth, multipv));
  }, priority);
}

export async function stockfishGetPositionEvaluation(
  fen: string,
  depth: number
): Promise<number> {
  const details = await stockfishGetPositionEvaluationDetails(fen, depth);
  return details.evalPawnsStm;
}

/** Side-to-move score plus mate metadata (convert with `toWhitePovEval`). */
export async function stockfishGetPositionEvaluationDetails(
  fen: string,
  depth: number
): Promise<import("@/lib/engine-eval").EngineStmScore> {
  return stockfishClient.enqueue((ctx) => {
    let last: import("@/lib/engine-eval").EngineStmScore = {
      evalPawnsStm: 0,
      isMate: false,
    };
    ctx.onLine((line) => {
      const parsed = parseEngineScoreLine(line);
      if (parsed) last = parsed;
      if (line.startsWith("bestmove")) {
        return last;
      }
      return undefined;
    });
    ctx.send(`position fen ${fen}`);
    ctx.send(`go depth ${depth}`);
    setTimeout(() => ctx.stop(), stockfishSearchBudgetMs(depth));
  }, "low");
}

export const DEFAULT_REVIEW_TOP_LINES_DEPTH = 10;
export const DEFAULT_REVIEW_TOP_LINES_MULTIPV = 3;

/** Soft deadline before sending UCI `stop` (deep MultiPV searches need more time). */
export function stockfishSearchBudgetMs(depth: number, multipv = 1): number {
  const d = Math.max(1, depth);
  const m = Math.max(1, multipv);
  return Math.min(180_000, Math.max(30_000, d * m * 3_500));
}

function legalUcisFromFen(fen: string): string[] {
  try {
    return new Chess(fen).moves({ verbose: true }).map(
      (move) => `${move.from}${move.to}${move.promotion ?? ""}`
    );
  } catch {
    return [];
  }
}

/** Finite search of the best N moves at a fixed depth (side-to-move eval). */
export async function stockfishGetTopLines(
  fen: string,
  opts?: {
    depth?: number;
    multipv?: number;
    priority?: StockfishPriority;
  }
): Promise<ContinuousAnalysisSnapshot> {
  const depth = opts?.depth ?? DEFAULT_REVIEW_TOP_LINES_DEPTH;
  const multipv = opts?.multipv ?? DEFAULT_REVIEW_TOP_LINES_MULTIPV;
  const priority = opts?.priority ?? "low";
  const legal = legalUcisFromFen(fen);
  const wanted = Math.min(multipv, Math.max(legal.length, 0));

  if (wanted === 0) {
    return { evalPawns: 0, depth: 0, lines: [] };
  }

  return stockfishClient.enqueue((ctx) => {
    const lines: ContinuousPvLine[] = [];
    const excluded = new Set<string>();
    let pvUci: string[] = [];
    let evalPawns = 0;
    let isMate = false;
    let mateInMoves: number | undefined;
    let depthSeen = 0;

    const startSearch = (): boolean => {
      const remaining = legal.filter((uci) => !excluded.has(uci));
      if (remaining.length === 0) return false;
      pvUci = [];
      evalPawns = 0;
      isMate = false;
      mateInMoves = undefined;
      ctx.send(`position fen ${fen}`);
      if (excluded.size === 0) {
        ctx.send(`go depth ${depth}`);
      } else {
        ctx.send(`go depth ${depth} searchmoves ${remaining.join(" ")}`);
      }
      return true;
    };

    const timer = setTimeout(
      () => ctx.stop(),
      stockfishSearchBudgetMs(depth, wanted)
    );
    const finish = (snapshot: ContinuousAnalysisSnapshot) => {
      clearTimeout(timer);
      return snapshot;
    };

    ctx.onLine((line) => {
      const parsed = parseStockfishPvInfoLine(line);
      if (parsed) {
        pvUci = parsed.pvUci;
        evalPawns = parsed.evalPawns;
        isMate = parsed.isMate;
        mateInMoves = parsed.mateInMoves ?? undefined;
        depthSeen = parsed.depth;
      }
      if (!line.startsWith("bestmove")) return undefined;

      const move = line.split(/\s+/)[1] ?? "";
      if (!move || move === "(none)") {
        return finish({
          evalPawns: lines[0]?.evalPawns ?? 0,
          depth: depthSeen || depth,
          lines,
        });
      }

      const linePv = pvUci[0] === move ? pvUci : [move, ...pvUci.filter((u) => u !== move)];
      lines.push({
        multipv: lines.length + 1,
        evalPawns,
        isMate: isMate || undefined,
        mateInMoves,
        pvUci: linePv.length > 0 ? linePv : [move],
        depth: depthSeen || depth,
      });
      excluded.add(move);

      if (lines.length >= wanted || !startSearch()) {
        lines.sort((a, b) => b.evalPawns - a.evalPawns);
        lines.forEach((line, index) => {
          line.multipv = index + 1;
        });
        return finish({
          evalPawns: lines[0]?.evalPawns ?? 0,
          depth: lines[0]?.depth ?? depth,
          lines,
        });
      }
      return undefined;
    });

    ctx.send("setoption name MultiPV value 1");
    startSearch();
  }, priority);
}
