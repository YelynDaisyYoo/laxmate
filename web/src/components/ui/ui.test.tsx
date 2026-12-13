import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { isActive } from "../shell/nav-items";
import { TextField } from "./field";
import { Segmented } from "./segmented";

describe("Segmented", () => {
  it("marks the chosen option and reports changes", async () => {
    const onChange = vi.fn();
    render(
      <Segmented
        label="리그"
        value="women"
        onChange={onChange}
        options={[
          { value: "women", label: "여자" },
          { value: "men", label: "남자" },
        ]}
      />,
    );
    expect(screen.getByRole("group", { name: "리그" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "여자" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "남자" }));
    expect(onChange).toHaveBeenCalledWith("men");
  });
});

describe("TextField", () => {
  it("ties helper and error text to the input", () => {
    render(<TextField label="등번호" helper="팀마다 바꿀 수 있어요." error="1부터 99까지 적을 수 있어요" />);
    const input = screen.getByLabelText("등번호");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("팀마다 바꿀 수 있어요. 1부터 99까지 적을 수 있어요");
  });
});

describe("isActive", () => {
  it("matches tabs by prefix but home only exactly", () => {
    expect(isActive("/", "/")).toBe(true);
    expect(isActive("/schedule/", "/")).toBe(false);
    expect(isActive("/schedule/new/", "/schedule")).toBe(true);
  });
});
