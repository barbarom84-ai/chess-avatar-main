import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stockfishClient, WORKER_IDLE_GRACE_MS } from "./stockfish-client";
import { chessAvatarClient } from "./chessavatar-client";

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  terminated = false;
  readonly posted: unknown[] = [];

  constructor(readonly url: string) {
    FakeWorker.instances.push(this);
  }

  postMessage(msg: unknown) {
    this.posted.push(msg);
    if (msg === "uci") this.emit("id name Fake 1.0\nuciok");
    else if (msg === "isready") this.emit("readyok");
  }

  emit(data: string) {
    queueMicrotask(() => this.onmessage?.({ data } as MessageEvent));
  }

  terminate() {
    this.terminated = true;
  }
}

async function flushMicrotasks() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

beforeEach(() => {
  FakeWorker.instances = [];
  vi.useFakeTimers();
  vi.stubGlobal("Worker", FakeWorker);
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("stockfishClient worker lifecycle", () => {
  it("keeps the worker for a grace delay after the last release and reuses it", () => {
    stockfishClient.acquire();
    expect(FakeWorker.instances).toHaveLength(1);
    const worker = FakeWorker.instances[0]!;

    stockfishClient.release();
    vi.advanceTimersByTime(WORKER_IDLE_GRACE_MS - 1);
    expect(worker.terminated).toBe(false);

    stockfishClient.acquire();
    expect(FakeWorker.instances).toHaveLength(1);

    stockfishClient.release();
    vi.advanceTimersByTime(WORKER_IDLE_GRACE_MS);
    expect(worker.terminated).toBe(true);
  });

  it("does not terminate while another consumer still holds the engine", () => {
    stockfishClient.acquire();
    stockfishClient.acquire();
    const worker = FakeWorker.instances[0]!;

    stockfishClient.release();
    vi.advanceTimersByTime(WORKER_IDLE_GRACE_MS * 2);
    expect(worker.terminated).toBe(false);

    stockfishClient.release();
    vi.advanceTimersByTime(WORKER_IDLE_GRACE_MS);
    expect(worker.terminated).toBe(true);
  });
});

describe("chessAvatarClient state notifications", () => {
  it("notifies listeners when the UCI handshake completes", async () => {
    const listener = vi.fn();
    const unsubscribe = chessAvatarClient.onStateChange(listener);
    chessAvatarClient.acquire();

    await flushMicrotasks();
    expect(chessAvatarClient.isReady).toBe(true);
    expect(listener).toHaveBeenCalled();

    unsubscribe();
    chessAvatarClient.release();
    vi.advanceTimersByTime(10_000);
    expect(FakeWorker.instances[0]!.terminated).toBe(true);
  });

  it("throttles search-stat notifications", async () => {
    chessAvatarClient.acquire();
    await flushMicrotasks();
    const worker = FakeWorker.instances[0]!;

    const listener = vi.fn();
    const unsubscribe = chessAvatarClient.onStateChange(listener);
    for (let depth = 1; depth <= 5; depth++) {
      worker.emit(`info depth ${depth} score cp 20 nodes 100 nps 1000 time 5`);
    }
    await flushMicrotasks();
    expect(listener).not.toHaveBeenCalled();

    vi.advanceTimersByTime(250);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(chessAvatarClient.searchStats?.depth).toBe(5);

    unsubscribe();
    chessAvatarClient.release();
  });
});
