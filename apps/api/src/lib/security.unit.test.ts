import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword, signJwt, verifyJwt, hashToken, newToken } from "./security.js";
describe("password hashing", () => {
  it("round-trips and rejects wrong passwords", async () => { const h = await hashPassword("correct horse battery staple"); expect(await verifyPassword("correct horse battery staple", h)).toBe(true); expect(await verifyPassword("wrong", h)).toBe(false); });
});
describe("jwt", () => {
  it("signs and verifies, rejects tampering and expiry", () => {
    const t = signJwt({ sub: "u1" }, "test-secret-for-unit-tests-123456");
    expect(verifyJwt(t, "test-secret-for-unit-tests-123456").sub).toBe("u1");
    expect(() => verifyJwt(t, "other-secret-for-unit-tests-12345")).toThrow();
    const expired = signJwt({ sub: "u1" }, "test-secret-for-unit-tests-123456", -10);
    expect(() => verifyJwt(expired, "test-secret-for-unit-tests-123456")).toThrow(/expired/);
  });
});
describe("token hashing", () => { it("is peppered and stable", () => { const t = newToken(); expect(hashToken(t, "pepper-123")).toBe(hashToken(t, "pepper-123")); expect(hashToken(t, "pepper-123")).not.toBe(hashToken(t, "pepper-456")); }); });
