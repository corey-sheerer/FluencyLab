import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import { Toaster, toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { catalogQueryKeys } from "@/domains/catalog/catalogQueryKeys";
import { ModuleEditDialog } from "@/domains/catalog/components/ModuleEditDialog";
import type { CatalogModule } from "@/domains/catalog/schemas";
import { server } from "@/test/setup";

const BASE_MODULE: CatalogModule = {
  schema_version: "1.0",
  id: "MOD-PERSONAL00000001",
  slug: "oaxaca-street-food",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "A1",
  title: "Oaxaca Street Food",
  description: "Key phrases for ordering tacos and salsas.",
  visual_icon: "lucide:coffee",
  resources: [
    {
      id: "VOCAB-0000000000000001",
      resource_type: "vocabulary",
      title: "Taco Stand Basics",
    },
  ],
  updated_at: "2026-12-21T18:00:00Z",
};

const OTHER_MODULE: CatalogModule = {
  ...BASE_MODULE,
  id: "MOD-PERSONAL00000002",
  slug: "market-shopping",
  title: "Market Shopping",
  description: "Numbers and bargaining at the market.",
  cefr_level: "A2",
  visual_icon: "lucide:book-open",
  resources: [],
  updated_at: "2026-12-21T19:00:00Z",
};

function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
    },
  });
}

function renderDialogHarness(
  module: CatalogModule = BASE_MODULE,
  onUpdated = vi.fn(),
  queryClient: QueryClient = createTestQueryClient(),
) {
  function Harness() {
    const [open, setOpen] = useState(true);
    return (
      <QueryClientProvider client={queryClient}>
        <button type="button" onClick={() => setOpen(true)}>
          Open dialog
        </button>
        <ModuleEditDialog
          open={open}
          onOpenChange={setOpen}
          module={module}
          onUpdated={onUpdated}
        />
        <Toaster />
      </QueryClientProvider>
    );
  }

  return {
    queryClient,
    onUpdated,
    ...render(<Harness />),
  };
}

describe("ModuleEditDialog", () => {
  afterEach(() => {
    toast.dismiss();
  });
  it("prefills title, description, cefr_level, and visual_icon from module without privacy hint", () => {
    renderDialogHarness();

    const dialog = screen.getByRole("dialog", { name: "Edit module" });
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Oaxaca Street Food");
    expect(within(dialog).getByLabelText("Description")).toHaveValue(
      "Key phrases for ordering tacos and salsas.",
    );

    const levelGroup = within(dialog).getByRole("group", { name: "Level (optional)" });
    expect(within(levelGroup).getByRole("button", { name: "A1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const iconGroup = within(dialog).getByRole("group", { name: "Icon" });
    expect(within(iconGroup).getByRole("button", { name: "Coffee cup" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    expect(
      within(dialog).queryByText("Saved privately to My Library · Spanish (es)"),
    ).not.toBeInTheDocument();
  });

  it("submits PATCH without language, clears cefr_level to explicit null, updates caches, closes dialog, and shows toast", async () => {
    const user = userEvent.setup();
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(catalogQueryKeys.moduleDetail(BASE_MODULE.id), BASE_MODULE);
    queryClient.setQueryData(catalogQueryKeys.personalModules, [OTHER_MODULE, BASE_MODULE]);

    let capturedBody: unknown = null;
    const updatedModule: CatalogModule = {
      ...BASE_MODULE,
      title: "Oaxaca Markets & Tacos",
      description: "Updated phrases for markets and stalls.",
      cefr_level: null,
      visual_icon: "lucide:flame",
      updated_at: "2026-12-22T12:00:00Z",
    };

    server.use(
      http.get("http://localhost:8000/v1/modules", ({ request: req }) => {
        if (new URL(req.url).searchParams.get("visibility") === "personal") {
          return HttpResponse.json([updatedModule, OTHER_MODULE]);
        }
        return HttpResponse.json([]);
      }),
      http.patch(`http://localhost:8000/v1/modules/${BASE_MODULE.id}`, async ({ request: req }) => {
        capturedBody = await req.json();
        return HttpResponse.json(updatedModule);
      }),
    );

    const { onUpdated } = renderDialogHarness(BASE_MODULE, vi.fn(), queryClient);

    const dialog = screen.getByRole("dialog", { name: "Edit module" });
    const titleInput = within(dialog).getByLabelText("Title");
    const descriptionInput = within(dialog).getByLabelText("Description");

    await user.clear(titleInput);
    await user.type(titleInput, "Oaxaca Markets & Tacos");
    await user.clear(descriptionInput);
    await user.type(descriptionInput, "Updated phrases for markets and stalls.");

    await user.click(
      within(within(dialog).getByRole("group", { name: "Level (optional)" })).getByRole("button", {
        name: "None",
      }),
    );

    const iconGroup = within(dialog).getByRole("group", { name: "Icon" });
    await user.click(within(iconGroup).getByRole("button", { name: "Show more icons" }));
    await user.click(within(iconGroup).getByRole("button", { name: "Flame" }));

    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    expect(capturedBody).toEqual({
      title: "Oaxaca Markets & Tacos",
      description: "Updated phrases for markets and stalls.",
      cefr_level: null,
      visual_icon: "lucide:flame",
    });
    expect(capturedBody).not.toHaveProperty("language");

    expect(onUpdated).toHaveBeenCalledTimes(1);
    expect(onUpdated).toHaveBeenCalledWith(updatedModule);

    expect(queryClient.getQueryData(catalogQueryKeys.moduleDetail(BASE_MODULE.id))).toEqual(
      updatedModule,
    );
    const cachedPersonal = queryClient.getQueryData<CatalogModule[]>(
      catalogQueryKeys.personalModules,
    );
    expect(cachedPersonal?.[0]).toEqual(updatedModule);

    expect(await screen.findByText("Module updated")).toBeInTheDocument();
  });

  it("keeps dialog open on 422 ProblemDetail error, renders inline field error, and clears stale error on reopen", async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(`http://localhost:8000/v1/modules/${BASE_MODULE.id}`, () =>
        HttpResponse.json(
          {
            title: "Validation failed",
            status: 422,
            detail: "One or more fields are invalid.",
            error_code: "validation_error",
            errors: {
              title: "A module with this title already exists.",
            },
          },
          { status: 422 },
        ),
      ),
    );

    renderDialogHarness();

    const dialog = screen.getByRole("dialog", { name: "Edit module" });
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(
      await within(dialog).findByText("A module with this title already exists."),
    ).toHaveAttribute("role", "alert");
    expect(screen.getByRole("dialog", { name: "Edit module" })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const reopenedDialog = screen.getByRole("dialog", { name: "Edit module" });
    expect(
      within(reopenedDialog).queryByText("A module with this title already exists."),
    ).not.toBeInTheDocument();
    expect(within(reopenedDialog).getByLabelText("Title")).toHaveValue("Oaxaca Street Food");
  });
});
