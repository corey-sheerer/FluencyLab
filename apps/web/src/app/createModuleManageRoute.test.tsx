import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { App } from "@/App";
import type { AuthUser } from "@/domains/auth/authAdapter";
import { createMemoryAuthAdapter } from "@/domains/auth/memoryAuthAdapter";
import type { CatalogModule, CatalogResource, ResourceRef } from "@/domains/catalog/schemas";
import { resetHttpAuth } from "@/lib/http/request";
import { server } from "@/test/setup";

const SIGNED_IN_USER: AuthUser = {
  uid: "uid-learner-1",
  email: "learner@example.com",
  displayName: "Elena Vega",
  photoURL: null,
};

const API_USER_PAYLOAD = {
  id: "uid-learner-1",
  email: "learner@example.com",
  email_verified: true,
  display_name: "Elena Vega",
  avatar_url: null,
  auth_providers: ["google.com"],
  status: "active" as const,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  last_seen_at: "2026-01-01T00:00:00Z",
};

const REF_TACOS: ResourceRef = {
  id: "VOCAB-0000000000000001",
  resource_type: "vocabulary",
  title: "Taco Stand Basics",
};

const REF_SALSA: ResourceRef = {
  id: "VOCAB-0000000000000002",
  resource_type: "vocabulary",
  title: "Salsa & Spice Levels",
};

const REF_DRINKS: ResourceRef = {
  id: "VOCAB-0000000000000003",
  resource_type: "vocabulary",
  title: "Aguas Frescas",
};

const PERSONAL_RESOURCE_TACOS: CatalogResource = {
  schema_version: "1.0",
  id: REF_TACOS.id,
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "A1",
  title: REF_TACOS.title,
  resource_type: "vocabulary",
  visual_icon: "lucide:utensils",
  updated_at: "2026-12-21T16:00:00Z",
};

const GLOBAL_RESOURCE_SALSA: CatalogResource = {
  schema_version: "1.0",
  id: REF_SALSA.id,
  language: "es",
  visibility: "global",
  owner_user_id: null,
  curation_status: "approved",
  cefr_level: "A2",
  title: REF_SALSA.title,
  resource_type: "vocabulary",
  visual_icon: "lucide:flame",
  updated_at: "2026-11-28T17:41:00Z",
};

const GLOBAL_MODULE: CatalogModule = {
  schema_version: "1.0",
  id: "MOD-A17C4E90B2D86F31",
  slug: "spanish-cooking",
  language: "es",
  visibility: "global",
  owner_user_id: null,
  curation_status: "approved",
  cefr_level: "A2",
  title: "Cooking & Kitchen",
  description: "Kitchen Spanish for the stove.",
  visual_icon: "fluent-emoji-flat:shallow-pan-of-food",
  resources: [REF_TACOS, REF_SALSA],
  updated_at: "2026-11-28T17:41:00Z",
};

const PERSONAL_MODULE_EMPTY: CatalogModule = {
  schema_version: "1.0",
  id: "MOD-PERSONAL12345678",
  slug: "oaxaca-market",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "B1",
  title: "Oaxaca Market Phrases",
  description: "Bargaining and produce vocabulary for street markets.",
  visual_icon: "lucide:coffee",
  resources: [],
  updated_at: "2026-12-21T16:00:00Z",
};

function renderManageApp(
  initialEntry: string,
  initialAuthState: "initializing" | AuthUser | null = null,
) {
  const history = createMemoryHistory({ initialEntries: [initialEntry] });
  const adapter = createMemoryAuthAdapter({ initialState: initialAuthState });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }

  return {
    history,
    client,
    ...render(<App history={history} authAdapter={adapter} />, { wrapper: Wrapper }),
  };
}

const patchResourceIdsSchema = z.object({
  resource_ids: z.array(z.string()).optional(),
});

async function readPatchResourceIds(request: Request): Promise<string[]> {
  const parsed = patchResourceIdsSchema.parse(await request.json());
  return parsed.resource_ids ?? [];
}

function getManagedOrder(): string[] {
  const section = screen.getByRole("heading", { name: "Resources" }).closest("section");
  if (!section) {
    throw new Error("Expected Resources section to exist");
  }
  return within(section)
    .getAllByRole("group", { name: /^Manage / })
    .map((group) => group.getAttribute("aria-label") ?? "");
}

function registerBaseHandlers(moduleRef: { current: CatalogModule }) {
  server.use(
    http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
    http.get("http://localhost:8000/v1/modules", ({ request }) => {
      const visibility = new URL(request.url).searchParams.get("visibility");
      if (visibility === "personal") {
        return HttpResponse.json(
          moduleRef.current.visibility === "personal" ? [moduleRef.current] : [],
        );
      }
      return HttpResponse.json([GLOBAL_MODULE]);
    }),
    http.get("http://localhost:8000/v1/modules/:moduleId", ({ params }) => {
      if (params.moduleId === GLOBAL_MODULE.id) {
        return HttpResponse.json(GLOBAL_MODULE);
      }
      if (params.moduleId === moduleRef.current.id) {
        return HttpResponse.json(moduleRef.current);
      }
      return HttpResponse.json(
        {
          title: "Not found",
          status: 404,
          detail: "Module not found.",
          error_code: "not_found",
        },
        { status: 404 },
      );
    }),
  );
}

describe("/create/modules/$moduleId management integration", () => {
  beforeAll(() => {
    // jsdom lacks Pointer Capture APIs used by sonner's toast swipe-to-dismiss pointerdown handler.
    if (typeof HTMLElement.prototype.setPointerCapture !== "function") {
      HTMLElement.prototype.setPointerCapture = () => {};
    }
    if (typeof HTMLElement.prototype.releasePointerCapture !== "function") {
      HTMLElement.prototype.releasePointerCapture = () => {};
    }
  });

  afterEach(() => {
    toast.dismiss();
    resetHttpAuth();
  });

  it("fires zero module detail GETs while initializing or signed out and shows Manage module header + login redirect", async () => {
    let detailGetCalls = 0;
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([GLOBAL_MODULE])),
      http.get("http://localhost:8000/v1/modules/:moduleId", () => {
        detailGetCalls += 1;
        return HttpResponse.json(PERSONAL_MODULE_EMPTY);
      }),
    );

    const initializingView = renderManageApp(
      `/create/modules/${PERSONAL_MODULE_EMPTY.id}`,
      "initializing",
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Manage module" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Loading modules")).toBeInTheDocument();
    expect(detailGetCalls).toBe(0);
    initializingView.unmount();

    renderManageApp(`/create/modules/${PERSONAL_MODULE_EMPTY.id}`, null);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Manage module" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create" })).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("heading", { level: 2, name: "Sign in to manage this module" }),
    ).toBeInTheDocument();

    const main = screen.getByRole("main");
    const signInLink = within(main).getByRole("link", { name: "Sign in" });
    expect(signInLink.className).toContain("min-h-11");
    expect(signInLink).toHaveAttribute(
      "href",
      `/login?redirect=${encodeURIComponent(`/create/modules/${PERSONAL_MODULE_EMPTY.id}`)}`,
    );
    expect(within(main).getByRole("link", { name: "Back to Create" })).toHaveAttribute(
      "href",
      "/create",
    );
    expect(detailGetCalls).toBe(0);
  });

  it("renders read-only guard card with View in Learn link and zero edit controls or PATCH calls for global modules", async () => {
    let patchCalls = 0;
    registerBaseHandlers({ current: GLOBAL_MODULE });
    server.use(
      http.patch(`http://localhost:8000/v1/modules/${GLOBAL_MODULE.id}`, () => {
        patchCalls += 1;
        return HttpResponse.json(GLOBAL_MODULE);
      }),
    );

    renderManageApp(`/create/modules/${GLOBAL_MODULE.id}`, SIGNED_IN_USER);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Catalog modules can't be edited." }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Manage module" }),
    ).toBeInTheDocument();

    const viewInLearn = screen.getByRole("link", { name: "View in Learn" });
    expect(viewInLearn).toHaveAttribute("href", `/modules/${GLOBAL_MODULE.id}`);
    expect(screen.getByRole("link", { name: "Back to Create" })).toHaveAttribute("href", "/create");

    expect(screen.queryByRole("button", { name: "Edit details" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add resource" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move .* up/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move .* down/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove .* from module/ })).not.toBeInTheDocument();
    expect(patchCalls).toBe(0);
  });

  it("renders Module not found and Back to Create link on 404", async () => {
    registerBaseHandlers({ current: PERSONAL_MODULE_EMPTY });

    renderManageApp("/create/modules/MOD-DOESNOTEXIST99", SIGNED_IN_USER);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Module not found" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Manage module" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Create" })).toHaveAttribute("href", "/create");
  });

  it("renders empty personal module management controls and attaches resources via ResourcePicker", async () => {
    const user = userEvent.setup();
    const moduleState = { current: PERSONAL_MODULE_EMPTY };
    const patchBodies: unknown[] = [];
    const resourceCatalog: Record<string, ResourceRef> = {
      [REF_TACOS.id]: REF_TACOS,
      [REF_SALSA.id]: REF_SALSA,
    };

    registerBaseHandlers(moduleState);
    server.use(
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          return HttpResponse.json([PERSONAL_RESOURCE_TACOS]);
        }
        return HttpResponse.json([GLOBAL_RESOURCE_SALSA]);
      }),
      http.patch(
        `http://localhost:8000/v1/modules/${PERSONAL_MODULE_EMPTY.id}`,
        async ({ request }) => {
          const ids = await readPatchResourceIds(request);
          patchBodies.push({ resource_ids: ids });
          const nextRefs = ids
            .map((id) => resourceCatalog[id])
            .filter((ref): ref is ResourceRef => Boolean(ref));
          moduleState.current = {
            ...moduleState.current,
            resources: nextRefs,
            updated_at: "2026-12-22T12:00:00Z",
          };
          return HttpResponse.json(moduleState.current);
        },
      ),
    );

    renderManageApp(`/create/modules/${PERSONAL_MODULE_EMPTY.id}`, SIGNED_IN_USER);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Oaxaca Market Phrases" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Back to Create" })).toHaveAttribute("href", "/create");

    const studyLink = screen.getByRole("link", { name: "Study module" });
    expect(studyLink).toHaveAttribute("href", `/modules/${PERSONAL_MODULE_EMPTY.id}`);
    expect(screen.getByRole("button", { name: "Edit details" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Start building this module" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create vocabulary" })).toHaveAttribute(
      "href",
      `/create/resources/vocabulary?module=${PERSONAL_MODULE_EMPTY.id}`,
    );

    await user.click(screen.getByRole("button", { name: "Add existing resource" }));
    const dialog = await screen.findByRole("dialog", { name: "Add resources" });
    await user.click(await within(dialog).findByRole("button", { name: /Taco Stand Basics/ }));
    await user.click(within(dialog).getByRole("button", { name: "Add 1 resource" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(patchBodies).toEqual([{ resource_ids: [REF_TACOS.id] }]);
    expect(screen.getByText("Taco Stand Basics")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add resource" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Open / })).not.toBeInTheDocument();
  });

  it("updates title, description, and CEFR null without language and updates AppShell heading immediately", async () => {
    const user = userEvent.setup();
    const moduleState = { current: PERSONAL_MODULE_EMPTY };
    let capturedPatchBody: unknown = null;

    registerBaseHandlers(moduleState);
    server.use(
      http.patch(
        `http://localhost:8000/v1/modules/${PERSONAL_MODULE_EMPTY.id}`,
        async ({ request }) => {
          capturedPatchBody = await request.json();
          moduleState.current = {
            ...moduleState.current,
            title: "Oaxaca Night Markets",
            description: "Updated market stalls vocabulary.",
            cefr_level: null,
            updated_at: "2026-12-22T12:05:00Z",
          };
          return HttpResponse.json(moduleState.current);
        },
      ),
    );

    renderManageApp(`/create/modules/${PERSONAL_MODULE_EMPTY.id}`, SIGNED_IN_USER);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Oaxaca Market Phrases" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit details" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit module" });

    const titleInput = within(dialog).getByLabelText("Title");
    const descriptionInput = within(dialog).getByLabelText("Description");
    await user.clear(titleInput);
    await user.type(titleInput, "Oaxaca Night Markets");
    await user.clear(descriptionInput);
    await user.type(descriptionInput, "Updated market stalls vocabulary.");

    const levelGroup = within(dialog).getByRole("group", { name: "Level (optional)" });
    await user.click(within(levelGroup).getByRole("button", { name: "None" }));
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    expect(capturedPatchBody).toEqual({
      title: "Oaxaca Night Markets",
      description: "Updated market stalls vocabulary.",
      cefr_level: null,
      visual_icon: "lucide:coffee",
    });
    expect(capturedPatchBody).not.toHaveProperty("language");

    expect(
      screen.getByRole("heading", { level: 1, name: "Oaxaca Night Markets" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Updated market stalls vocabulary.")).toBeInTheDocument();
    expect(screen.queryByText("B1")).not.toBeInTheDocument();
  });

  it("handles reorder boundary disabled states, in-flight locking, optimistic reorder, and error rollback toast", async () => {
    const user = userEvent.setup();
    const initialModule: CatalogModule = {
      ...PERSONAL_MODULE_EMPTY,
      resources: [REF_TACOS, REF_SALSA, REF_DRINKS],
    };
    const moduleState = { current: initialModule };
    const refsById: Record<string, ResourceRef> = {
      [REF_TACOS.id]: REF_TACOS,
      [REF_SALSA.id]: REF_SALSA,
      [REF_DRINKS.id]: REF_DRINKS,
    };

    let resolvePendingPatch: (() => void) | undefined;
    let shouldFailPatch = false;

    function consumePendingPatch(): (() => void) | undefined {
      const resolve = resolvePendingPatch;
      resolvePendingPatch = undefined;
      return resolve;
    }

    registerBaseHandlers(moduleState);
    server.use(
      http.patch(`http://localhost:8000/v1/modules/${initialModule.id}`, async ({ request }) => {
        const ids = await readPatchResourceIds(request);
        await new Promise<void>((resolve) => {
          resolvePendingPatch = resolve;
        });
        if (shouldFailPatch) {
          return HttpResponse.json(
            {
              title: "Internal server error",
              status: 500,
              detail: "Could not save order.",
              error_code: "internal_error",
            },
            { status: 500 },
          );
        }
        const nextRefs = ids
          .map((id) => refsById[id])
          .filter((ref): ref is ResourceRef => Boolean(ref));
        moduleState.current = {
          ...moduleState.current,
          resources: nextRefs,
          updated_at: "2026-12-22T12:10:00Z",
        };
        return HttpResponse.json(moduleState.current);
      }),
    );

    renderManageApp(`/create/modules/${initialModule.id}`, SIGNED_IN_USER);

    expect(await screen.findByText("Taco Stand Basics")).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Move Taco Stand Basics up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move Taco Stand Basics down" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Move Aguas Frescas up" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Move Aguas Frescas down" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Move Salsa & Spice Levels up" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Move Salsa & Spice Levels down" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Remove Taco Stand Basics from module" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Move Aguas Frescas up" })).toBeDisabled();
    });

    consumePendingPatch()?.();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Move Aguas Frescas up" })).toBeEnabled();
    });

    expect(getManagedOrder()).toEqual([
      "Manage Salsa & Spice Levels",
      "Manage Taco Stand Basics",
      "Manage Aguas Frescas",
    ]);

    shouldFailPatch = true;
    expect(resolvePendingPatch).toBeUndefined();
    await user.click(screen.getByRole("button", { name: "Move Aguas Frescas up" }));
    await waitFor(() => {
      expect(resolvePendingPatch).toBeDefined();
    });
    consumePendingPatch()?.();

    expect(
      await screen.findByText("Couldn't save resource order. Please try again."),
    ).toBeInTheDocument();

    expect(getManagedOrder()).toEqual([
      "Manage Salsa & Spice Levels",
      "Manage Taco Stand Basics",
      "Manage Aguas Frescas",
    ]);
  });

  it("detaches a resource with non-stale Undo preserving an intervening mutation", async () => {
    const user = userEvent.setup();
    const initialModule: CatalogModule = {
      ...PERSONAL_MODULE_EMPTY,
      resources: [REF_TACOS, REF_SALSA, REF_DRINKS],
    };
    const moduleState = { current: initialModule };
    const refsById: Record<string, ResourceRef> = {
      [REF_TACOS.id]: REF_TACOS,
      [REF_SALSA.id]: REF_SALSA,
      [REF_DRINKS.id]: REF_DRINKS,
    };
    const patchHistory: string[][] = [];

    registerBaseHandlers(moduleState);
    server.use(
      http.patch(`http://localhost:8000/v1/modules/${initialModule.id}`, async ({ request }) => {
        const ids = await readPatchResourceIds(request);
        patchHistory.push(ids);
        const nextRefs = ids
          .map((id) => refsById[id])
          .filter((ref): ref is ResourceRef => Boolean(ref));
        moduleState.current = {
          ...moduleState.current,
          resources: nextRefs,
          updated_at: "2026-12-22T12:15:00Z",
        };
        return HttpResponse.json(moduleState.current);
      }),
    );

    renderManageApp(`/create/modules/${initialModule.id}`, SIGNED_IN_USER);
    expect(await screen.findByText("Salsa & Spice Levels")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove Salsa & Spice Levels from module" }));

    expect(await screen.findByText("Removed Salsa & Spice Levels")).toBeInTheDocument();
    expect(screen.queryByText("Salsa & Spice Levels")).not.toBeInTheDocument();
    expect(patchHistory[0]).toEqual([REF_TACOS.id, REF_DRINKS.id]);

    await user.click(screen.getByRole("button", { name: "Move Aguas Frescas up" }));
    await waitFor(() => {
      expect(patchHistory).toHaveLength(2);
    });
    expect(patchHistory[1]).toEqual([REF_DRINKS.id, REF_TACOS.id]);

    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => {
      expect(patchHistory).toHaveLength(3);
    });
    expect(patchHistory[2]).toEqual([REF_DRINKS.id, REF_SALSA.id, REF_TACOS.id]);

    expect(getManagedOrder()).toEqual([
      "Manage Aguas Frescas",
      "Manage Salsa & Spice Levels",
      "Manage Taco Stand Basics",
    ]);
  });

  it("renders a dangling 404 resource ref cleanly and detaches it without fetching /v1/resources/:id", async () => {
    const user = userEvent.setup();
    const danglingRef: ResourceRef = {
      id: "VOCAB-0000000000000999",
      resource_type: "vocabulary",
      title: "Deleted Street Signs",
    };
    const initialModule: CatalogModule = {
      ...PERSONAL_MODULE_EMPTY,
      resources: [danglingRef, REF_TACOS],
    };
    const moduleState = { current: initialModule };
    const refsById: Record<string, ResourceRef> = {
      [REF_TACOS.id]: REF_TACOS,
    };
    const patchHistory: string[][] = [];
    let resourceGetCalls = 0;

    registerBaseHandlers(moduleState);
    server.use(
      http.get("http://localhost:8000/v1/resources/:resourceId", () => {
        resourceGetCalls += 1;
        return HttpResponse.json(
          {
            title: "Not found",
            status: 404,
            detail: "Resource not found.",
            error_code: "not_found",
          },
          { status: 404 },
        );
      }),
      http.patch(`http://localhost:8000/v1/modules/${initialModule.id}`, async ({ request }) => {
        const ids = await readPatchResourceIds(request);
        patchHistory.push(ids);
        const nextRefs = ids
          .map((id) => refsById[id])
          .filter((ref): ref is ResourceRef => Boolean(ref));
        moduleState.current = {
          ...moduleState.current,
          resources: nextRefs,
          updated_at: "2026-12-22T12:20:00Z",
        };
        return HttpResponse.json(moduleState.current);
      }),
    );

    renderManageApp(`/create/modules/${initialModule.id}`, SIGNED_IN_USER);

    expect(await screen.findByText("Deleted Street Signs")).toBeInTheDocument();
    expect(screen.getByText("Taco Stand Basics")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove Deleted Street Signs from module" }));

    expect(await screen.findByText("Removed Deleted Street Signs")).toBeInTheDocument();
    expect(screen.queryByText("Deleted Street Signs")).not.toBeInTheDocument();
    expect(screen.getByText("Taco Stand Basics")).toBeInTheDocument();
    expect(patchHistory).toEqual([[REF_TACOS.id]]);
    expect(resourceGetCalls).toBe(0);
  });
});
