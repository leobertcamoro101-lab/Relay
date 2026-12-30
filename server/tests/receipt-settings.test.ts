import { describe, it, expect, vi, afterEach } from "vitest";
import ReceiptOptOut, { getReceiptOptOuts } from "../src/models/receipt-optout.js";
import { getReceiptSettings, setReceiptSettings } from "../src/controllers/receipt-settings-controller.js";
import { onReceiptSettingChanged, emitReceiptSettingChanged } from "../src/util/receipt-settings.js";

afterEach(() => {
  vi.restoreAllMocks();
  onReceiptSettingChanged(null);
});

const run = async (fn: any, req: any) => {
  const res: any = { body: undefined };
  res.json = (b: unknown) => { res.body = b; return res; };
  let err: any;
  await fn({ userData: { userId: "u1" }, body: {}, ...req }, res, (e: unknown) => { err = e; });
  return { res, err };
};
const statusOf = (e: any) => e?.code ?? e?.statusCode;

describe("getReceiptSettings", () => {
  it("sends receipts unless you opted out", async () => {
    const exists = vi.spyOn(ReceiptOptOut, "exists").mockResolvedValue(null as any);
    expect((await run(getReceiptSettings, {})).res.body).toEqual({ sendReceipts: true });
    expect(exists).toHaveBeenCalledWith({ userId: "u1" });
    exists.mockResolvedValue({ _id: "x" } as any);
    expect((await run(getReceiptSettings, {})).res.body).toEqual({ sendReceipts: false });
  });
  it("500 on a database error", async () => {
    vi.spyOn(ReceiptOptOut, "exists").mockImplementation(() => { throw new Error("db"); });
    expect(statusOf((await run(getReceiptSettings, {})).err)).toBe(500);
  });
  it("422 without a signed-in user", async () => {
    expect(statusOf((await run(getReceiptSettings, { userData: undefined })).err)).toBe(422);
  });
});

describe("setReceiptSettings", () => {
  it("rejects anything but a boolean", async () => {
    for (const body of [{}, { sendReceipts: "no" }, { sendReceipts: 0 }, undefined]) {
      expect(statusOf((await run(setReceiptSettings, { body })).err)).toBe(422);
    }
  });
  it("turning receipts off saves an opt-out", async () => {
    const up = vi.spyOn(ReceiptOptOut, "updateOne").mockResolvedValue({} as any);
    const { res, err } = await run(setReceiptSettings, { body: { sendReceipts: false } });
    expect(err).toBeUndefined();
    expect(up).toHaveBeenCalledWith({ userId: "u1" }, { $setOnInsert: { userId: "u1" } }, { upsert: true });
    expect(res.body).toEqual({ sendReceipts: false });
  });
  it("turning receipts on removes the opt-out", async () => {
    const del = vi.spyOn(ReceiptOptOut, "deleteOne").mockResolvedValue({} as any);
    const { res } = await run(setReceiptSettings, { body: { sendReceipts: true } });
    expect(del).toHaveBeenCalledWith({ userId: "u1" });
    expect(res.body).toEqual({ sendReceipts: true });
  });
  it("tells the websocket server so rooms update at once", async () => {
    vi.spyOn(ReceiptOptOut, "deleteOne").mockResolvedValue({} as any);
    const heard = vi.fn();
    onReceiptSettingChanged(heard);
    await run(setReceiptSettings, { body: { sendReceipts: true } });
    expect(heard).toHaveBeenCalledWith("u1");
  });
  it("500 on a database error, and nobody is told", async () => {
    vi.spyOn(ReceiptOptOut, "updateOne").mockImplementation(() => { throw new Error("db"); });
    const heard = vi.fn();
    onReceiptSettingChanged(heard);
    expect(statusOf((await run(setReceiptSettings, { body: { sendReceipts: false } })).err)).toBe(500);
    expect(heard).not.toHaveBeenCalled();
  });
});

describe("emitReceiptSettingChanged", () => {
  it("does nothing without a listener, and never throws", () => {
    expect(() => emitReceiptSettingChanged("u1")).not.toThrow();
    onReceiptSettingChanged(() => { throw new Error("boom"); });
    expect(() => emitReceiptSettingChanged("u1")).not.toThrow();
  });
});

describe("getReceiptOptOuts", () => {
  // Say whether the database is up ourselves: a real test setup may or may not be connected.
  const up = () => true;
  const down = () => false;
  const findReturning = (docs: unknown[]) =>
    vi.spyOn(ReceiptOptOut, "find").mockReturnValue({ select: () => ({ lean: async () => docs }) } as any);

  it("is empty for no ids, without asking the database", async () => {
    const find = findReturning([]);
    expect((await getReceiptOptOuts([], up)).size).toBe(0);
    expect(find).not.toHaveBeenCalled();
  });

  it("is empty without a database connection, without asking the database", async () => {
    const find = findReturning([{ userId: "u1" }]);
    expect((await getReceiptOptOuts(["u1"], down)).size).toBe(0);
    expect(find).not.toHaveBeenCalled();
  });

  it("returns the people who opted out among the ids asked about", async () => {
    const find = findReturning([{ userId: "u2" }]);
    const out = await getReceiptOptOuts(["u1", "u2"], up);
    expect(find).toHaveBeenCalledWith({ userId: { $in: ["u1", "u2"] } });
    expect([...out]).toEqual(["u2"]);
  });

  it("hides nobody if the database errors", async () => {
    vi.spyOn(ReceiptOptOut, "find").mockImplementation(() => { throw new Error("db"); });
    expect((await getReceiptOptOuts(["u1"], up)).size).toBe(0);
  });
});
