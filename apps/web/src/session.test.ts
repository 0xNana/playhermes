import { expect, it } from "vitest";
import { SessionStorage, publicError } from "./session";
it("disposes secrets and rejects late writes after wallet changes", async () => {
  const store = new SessionStorage();
  await store.set("permit", "private");
  expect(await store.get("permit")).toBe("private");
  store.dispose();
  await store.set("permit", "late");
  expect(await store.get("permit")).toBeNull();
});
it("never renders RPC inputs or confidential values in error messages", () => {
  expect(publicError(new Error("failure input secret=123"))).not.toContain(
    "123",
  );
  expect(publicError(new Error("User rejected request"))).toContain("declined");
  expect(publicError(new Error("network mismatch"))).toContain("Sepolia");
  expect(publicError(new Error("ACL permission denied"))).toContain(
    "Decryption denied",
  );
});
