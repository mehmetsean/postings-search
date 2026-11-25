// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeAccount, withAccount } from "@/test/account";
import { offAccount } from "./AccountContext";
import { SaveButton } from "./SaveButton";

afterEach(cleanup);

const props = { id: "fx-0009-bi-dev", title: "BI Developer", company: "Northwind" };

describe("SaveButton", () => {
  it("renders nothing when accounts are off, loading or signed out", () => {
    for (const account of [offAccount, fakeAccount({ status: "loading" }), fakeAccount({ status: "out", email: null })]) {
      const view = render(withAccount(account, <SaveButton {...props} />));
      expect(view.container.innerHTML).toBe("");
      view.unmount();
    }
  });

  it("saves the posting with its title and company", async () => {
    const account = fakeAccount();
    render(withAccount(account, <SaveButton {...props} />));
    fireEvent.click(screen.getByRole("button", { name: "Save BI Developer" }));
    await waitFor(() => expect(account.savePosting).toHaveBeenCalledWith({ id: "fx-0009-bi-dev", title: "BI Developer", company: "Northwind" }));
    expect(account.removePosting).not.toHaveBeenCalled();
  });

  it("offers Remove from saved for a saved posting and removes it", async () => {
    const account = fakeAccount({ postings: [{ postingId: "fx-0009-bi-dev", title: "BI Developer", company: "Northwind" }] });
    render(withAccount(account, <SaveButton {...props} />));
    fireEvent.click(screen.getByRole("button", { name: "Remove from saved BI Developer" }));
    await waitFor(() => expect(account.removePosting).toHaveBeenCalledWith("fx-0009-bi-dev"));
    expect(account.savePosting).not.toHaveBeenCalled();
  });

  it("is disabled while the save is waiting for an answer", async () => {
    let finish: (value: null) => void = () => {};
    const savePosting = vi.fn(() => new Promise<null>((resolve) => (finish = resolve)));
    render(withAccount(fakeAccount({ savePosting }), <SaveButton {...props} />));
    const button = screen.getByRole("button", { name: "Save BI Developer" }) as HTMLButtonElement;
    fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(true));
    fireEvent.click(button);
    expect(savePosting).toHaveBeenCalledTimes(1);
    finish(null);
    await waitFor(() => expect(button.disabled).toBe(false));
  });

  it("treats a different saved posting as not saved", () => {
    render(withAccount(fakeAccount({ postings: [{ postingId: "fx-0001-other-job", title: "t", company: "c" }] }), <SaveButton {...props} />));
    expect(screen.getByRole("button", { name: "Save BI Developer" })).toBeTruthy();
  });

  it("shows a failure and clears it after a good try", async () => {
    const savePosting = vi.fn().mockResolvedValueOnce("Could not save, try again").mockResolvedValueOnce(null);
    render(withAccount(fakeAccount({ savePosting }), <SaveButton {...props} />));
    fireEvent.click(screen.getByRole("button"));
    expect((await screen.findByRole("alert")).textContent).toBe("Could not save, try again");
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
