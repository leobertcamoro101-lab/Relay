import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

let status = "off";
vi.mock("../../src/hooks/useNotificationSettings", () => ({ useNotificationSettings: () => ({ status, toggle: vi.fn() }) }));
const sub = vi.fn(async () => true);
const unsub = vi.fn(async () => {});
vi.mock("../../src/utils/push", () => ({ subscribePush: (t: string) => sub(t), unsubscribePush: (t: string) => unsub(t) }));
import { usePushSync } from "../../src/hooks/usePushSync";

beforeEach(() => { sub.mockClear(); unsub.mockClear(); });

describe("usePushSync", () => {
  it("on -> subscribes", () => {
    status = "on";
    renderHook(() => usePushSync("tok"));
    expect(sub).toHaveBeenCalledWith("tok");
    expect(unsub).not.toHaveBeenCalled();
  });
  it.each(["off", "blocked"])("%s -> unsubscribes", (s) => {
    status = s;
    renderHook(() => usePushSync("tok"));
    expect(unsub).toHaveBeenCalledWith("tok");
    expect(sub).not.toHaveBeenCalled();
  });
  it("unsupported or signed out -> does nothing", () => {
    status = "unsupported";
    renderHook(() => usePushSync("tok"));
    status = "on";
    renderHook(() => usePushSync(null));
    expect(sub).not.toHaveBeenCalled();
    expect(unsub).not.toHaveBeenCalled();
  });
});
