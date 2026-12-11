import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

let status = "off";
const enable = vi.fn(async () => "on");
const disable = vi.fn();
vi.mock("../../src/utils/notifications", () => ({
  getSnapshot: () => status,
  getStatus: () => status,
  subscribe: () => () => {},
  enableNotifications: () => enable(),
  disableNotifications: () => disable(),
}));
import { useNotificationSettings } from "../../src/hooks/useNotificationSettings";

beforeEach(() => { enable.mockClear(); disable.mockClear(); });

describe("useNotificationSettings", () => {
  it("off -> asks to enable", () => {
    status = "off";
    const { result } = renderHook(() => useNotificationSettings());
    act(() => result.current.toggle());
    expect(enable).toHaveBeenCalledTimes(1);
  });
  it("on -> disables", () => {
    status = "on";
    const { result } = renderHook(() => useNotificationSettings());
    act(() => result.current.toggle());
    expect(disable).toHaveBeenCalledTimes(1);
  });
  it.each(["blocked", "unsupported"])("%s -> does nothing", (s) => {
    status = s;
    const { result } = renderHook(() => useNotificationSettings());
    act(() => result.current.toggle());
    expect(enable).not.toHaveBeenCalled();
    expect(disable).not.toHaveBeenCalled();
  });
});
