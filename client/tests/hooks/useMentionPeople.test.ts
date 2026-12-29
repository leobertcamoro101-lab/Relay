import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useMentionPeople, MENTION_SEARCH_DEBOUNCE_MS } from "../../src/hooks/useMentionPeople";

const leo = { id: "u1", username: "Leobert Camoro" };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const settle = async (ms = MENTION_SEARCH_DEBOUNCE_MS) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

describe("useMentionPeople", () => {
  it("searches after a pause in typing", async () => {
    const search = vi.fn(async () => [leo]);
    const { result } = renderHook(() => useMentionPeople("leo", search));
    expect(search).not.toHaveBeenCalled();
    await settle(MENTION_SEARCH_DEBOUNCE_MS - 1);
    expect(search).not.toHaveBeenCalled();
    await settle(1);
    expect(search).toHaveBeenCalledWith("leo", expect.any(AbortSignal));
    expect(result.current).toEqual([leo]);
  });

  it("searches only for the last thing typed", async () => {
    const search = vi.fn(async () => [leo]);
    const { rerender } = renderHook(({ q }) => useMentionPeople(q, search), { initialProps: { q: "l" } });
    await settle(100);
    rerender({ q: "le" });
    await settle(100);
    rerender({ q: "leo" });
    await settle();
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith("leo", expect.any(AbortSignal));
  });

  it("does not search for an empty query or without a search function", async () => {
    const search = vi.fn(async () => [leo]);
    renderHook(() => useMentionPeople("", search));
    renderHook(() => useMentionPeople("  ", search));
    renderHook(() => useMentionPeople(null, search));
    const { result } = renderHook(() => useMentionPeople("leo", undefined));
    await settle();
    expect(search).not.toHaveBeenCalled();
    expect(result.current).toEqual([]);
  });

  it("ignores an answer that arrives after the query moved on", async () => {
    let resolveFirst: (v: typeof leo[]) => void = () => {};
    const search = vi
      .fn()
      .mockImplementationOnce(() => new Promise<typeof leo[]>((r) => (resolveFirst = r)))
      .mockImplementationOnce(async () => [{ id: "u2", username: "Lea Cruz" }]);
    const { result, rerender } = renderHook(({ q }) => useMentionPeople(q, search), { initialProps: { q: "leo" } });
    await settle();
    rerender({ q: "lea" });
    await settle();
    await act(async () => resolveFirst([leo])); // the old, slow answer
    expect(result.current).toEqual([{ id: "u2", username: "Lea Cruz" }]);
  });

  it("clears the people when the query goes away", async () => {
    const search = vi.fn(async () => [leo]);
    const { result, rerender } = renderHook(({ q }) => useMentionPeople(q, search), {
      initialProps: { q: "leo" as string | null },
    });
    await settle();
    expect(result.current).toEqual([leo]);
    rerender({ q: null });
    expect(result.current).toEqual([]);
  });

  it("gives an empty list when the search fails", async () => {
    const search = vi.fn(async () => {
      throw new Error("offline");
    });
    const { result } = renderHook(() => useMentionPeople("leo", search));
    await settle();
    expect(result.current).toEqual([]);
  });
});
