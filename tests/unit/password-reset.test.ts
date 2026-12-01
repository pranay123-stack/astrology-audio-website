import { describe, expect, it } from "vitest";
import { forgotPasswordSchema, newPasswordSchema } from "@/lib/validation";

describe("admin password reset input", () => {
  it("asks for a real email", () => {
    expect(forgotPasswordSchema.safeParse({ email: "achourasia203@gmail.com" }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: "not-an-email" }).success).toBe(false);
  });

  it("accepts a new password of 10+ characters typed the same twice", () => {
    expect(newPasswordSchema.safeParse({ password: "Kp-Astro-2026", confirm: "Kp-Astro-2026" }).success).toBe(true);
  });

  it("rejects a short password, one over bcrypt's 72-byte limit, and a mismatched confirmation", () => {
    const short = newPasswordSchema.safeParse({ password: "Amit2020", confirm: "Amit2020" });
    expect(short.success).toBe(false);
    expect(short.error?.issues[0]?.message).toBe("Use at least 10 characters");
    expect(newPasswordSchema.safeParse({ password: "x".repeat(73), confirm: "x".repeat(73) }).success).toBe(false);
    const mismatch = newPasswordSchema.safeParse({ password: "Kp-Astro-2026", confirm: "Kp-Astro-2027" });
    expect(mismatch.success).toBe(false);
    expect(mismatch.error?.issues[0]).toMatchObject({ path: ["confirm"], message: "The two passwords do not match" });
  });
});
