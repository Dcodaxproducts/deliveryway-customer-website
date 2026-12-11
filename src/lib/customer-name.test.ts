import { describe, expect, it } from "vitest";
import { getCustomerNameValidationError, joinCustomerName, normalizeCustomerName, splitCustomerName } from "./customer-name";

describe("customer name adapter", () => {
  it.each([
    ["Ada", { firstName: "Ada", lastName: "" }],
    ["Ada Lovelace", { firstName: "Ada", lastName: "Lovelace" }],
    ["Ada King Lovelace", { firstName: "Ada", lastName: "King Lovelace" }],
    ["  Ada\tKing\nLovelace  ", { firstName: "Ada", lastName: "King Lovelace" }],
    ["李 小龍", { firstName: "李", lastName: "小龍" }],
  ])("serializes %j deterministically", (name, expected) => {
    expect(splitCustomerName(name)).toEqual(expected);
  });

  it("joins existing saved first and last names for one-field prefill", () => {
    expect(joinCustomerName("  Ada ", " King   Lovelace ")).toBe("Ada King Lovelace");
    expect(normalizeCustomerName("  Prince  ")).toBe("Prince");
  });

  it("accepts one-token ASCII and Unicode names at the length boundary", () => {
    expect(getCustomerNameValidationError("Prince")).toBeNull();
    expect(getCustomerNameValidationError("李")).toBeNull();
    expect(getCustomerNameValidationError("A".repeat(100))).toBeNull();
  });

  it("rejects whitespace-only, non-letter, and overlong names", () => {
    expect(getCustomerNameValidationError(" \t\n ")).toBe("required");
    expect(getCustomerNameValidationError("123 --")).toBe("invalid");
    expect(getCustomerNameValidationError("A".repeat(101))).toBe("tooLong");
  });
});
