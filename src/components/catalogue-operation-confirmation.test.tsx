import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, it, expect, vi } from "vitest";
import { CatalogueOperationConfirmation } from "./catalogue-operation-confirmation";
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
});
it("requires a fresh preview and explicit acknowledgement before applying the stored operation", async () => {
  const done = vi.fn();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        id: "operation",
        preview: {
          eligible: [{ id: "one", name: "Fixture" }],
          blocked: [],
          unchanged: 0,
          summary: "Archive one exercise",
          state: "state",
        },
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ summary: "Archived one exercise" }),
    });
  vi.stubGlobal("fetch", fetch);
  render(
    <CatalogueOperationConfirmation
      input={{ kind: "ARCHIVE", ids: ["one"], fields: [] }}
      onClose={vi.fn()}
      onComplete={done}
    />,
  );
  const confirm = await screen.findByRole("button", {
    name: "Confirm operation",
  });
  await screen.findByText("Archive one exercise");
  expect(confirm).toBeDisabled();
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(confirm);
  await waitFor(() =>
    expect(done).toHaveBeenCalledWith("Archived one exercise"),
  );
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    action: "apply",
    operationId: "operation",
  });
});
