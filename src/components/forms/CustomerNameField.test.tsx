// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CustomerNameField } from "./CustomerNameField";

describe("CustomerNameField", () => {
  it("associates the accessible label and inline error with the input", () => {
    render(
      <CustomerNameField
        id="signup-name"
        label="Name"
        error="Please enter your name"
        placeholder="Name"
      />,
    );

    const input = screen.getByRole("textbox", { name: "Name" });
    const error = screen.getByRole("alert");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe(error.id);
    expect(error.textContent).toBe("Please enter your name");
    expect(input.getAttribute("autocomplete")).toBe("name");
    expect(input.getAttribute("maxlength")).toBe("100");
  });
});
