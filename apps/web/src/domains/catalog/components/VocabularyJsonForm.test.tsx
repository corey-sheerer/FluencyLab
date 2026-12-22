import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { VocabularyCreatedState } from "@/domains/catalog/components/VocabularyCreatedState";
import { VocabularyJsonForm } from "@/domains/catalog/components/VocabularyJsonForm";
import {
  MAX_MODULE_RESOURCES,
  type CatalogModule,
  type ResourceRef,
  type VocabularyResource,
} from "@/domains/catalog/schemas";
import type { ClipboardAdapter, JsonFileReaderAdapter } from "@/domains/catalog/vocabularyIoAdapters";
import {
  MAX_VOCABULARY_JSON_BYTES,
  VOCABULARY_EXAMPLE_JSON,
  VOCABULARY_TEMPLATE_JSON,
  type MappedVocabularyServerErrors,
} from "@/domains/catalog/vocabularyJson";

function makeModule(overrides: Partial<CatalogModule> = {}): CatalogModule {
  return {
    schema_version: "1.0",
    id: "MOD-PERSONAL00000001",
    slug: "oaxaca-food",
    language: "es",
    visibility: "personal",
    owner_user_id: "uid-learner-1",
    curation_status: "private",
    cefr_level: "A2",
    title: "Oaxaca Street Food",
    description: "Ordering tacos, salsas, and aguas frescas.",
    visual_icon: "lucide:utensils",
    resources: [],
    updated_at: "2026-12-22T12:00:00Z",
    ...overrides,
  };
}

function makeFullModule(id = "MOD-PERSONAL00000002"): CatalogModule {
  const resources: ResourceRef[] = Array.from({ length: MAX_MODULE_RESOURCES }, (_, index) => ({
    id: `VOCAB-${String(index + 1).padStart(16, "0")}`,
    resource_type: "vocabulary",
    title: `Resource ${index + 1}`,
  }));
  return makeModule({
    id,
    slug: "full-module",
    title: "Full Travel Pack",
    resources,
  });
}

const CREATED_RESOURCE: VocabularyResource = {
  schema_version: "1.0",
  id: "VOCAB-0000000000000099",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "A1",
  title: "Coffee Shop Essentials",
  resource_type: "vocabulary",
  visual_icon: "lucide:coffee",
  updated_at: "2026-12-22T12:30:00Z",
  body: {
    items: [
      {
        lexeme_id: "LEX-0000000000000001",
        term: "el café",
        part_of_speech: "noun",
        senses: [
          {
            sense_id: "SENSE-0000000000000001",
            context_tag: "beverage",
            translation: "coffee",
            definition: "A hot brewed drink.",
            frequency: "common",
            visual_icon: "lucide:coffee",
            seed_examples: [{ target: "Quiero un café.", english: "I want a coffee." }],
          },
          {
            sense_id: "SENSE-0000000000000002",
            context_tag: "place",
            translation: "café",
            definition: "A small coffee shop.",
            frequency: "standard",
            visual_icon: "lucide:utensils",
            seed_examples: [{ target: "Nos vemos en el café.", english: "See you at the café." }],
          },
        ],
      },
      {
        lexeme_id: "LEX-0000000000000002",
        term: "pedir",
        part_of_speech: "verb",
        senses: [
          {
            sense_id: "SENSE-0000000000000003",
            context_tag: "restaurant",
            translation: "to order",
            definition: "To ask for food or drinks.",
            frequency: "common",
            visual_icon: "lucide:utensils",
            seed_examples: [{ target: "¿Puedo pedir?", english: "May I order?" }],
          },
        ],
      },
    ],
  },
};

function renderWithRouter(ui: ReactElement) {
  const history = createMemoryHistory({ initialEntries: ["/create/resources"] });
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const createResourcesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create/resources",
    component: () => ui,
  });
  const createHubRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create",
    component: () => <div>Create hub</div>,
  });
  const manageModuleRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/create/modules/$moduleId",
    component: () => <div>Manage module</div>,
  });
  const studyRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/resources/$resourceId/$toolId",
    component: () => <div>Study flashcards</div>,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createResourcesRoute,
      createHubRoute,
      manageModuleRoute,
      studyRoute,
    ]),
    history,
  });

  return render(<RouterProvider router={router} />);
}

describe("VocabularyJsonForm", () => {
  it("loads the example JSON, shows a valid live preview, and enables submit", async () => {
    const user = userEvent.setup();
    render(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={null}
        onSubmit={vi.fn()}
      />,
    );

    const submitButton = screen.getByRole("button", { name: "Create vocabulary" });
    expect(submitButton).toBeDisabled();
    expect(screen.getByText("Live preview")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Load example" }));

    const textarea = screen.getByLabelText("Vocabulary JSON");
    expect(textarea).toHaveValue(VOCABULARY_EXAMPLE_JSON);
    expect(textarea).toHaveClass("text-base", "font-mono");
    expect(screen.getByText("Coffee Shop Essentials")).toBeInTheDocument();
    expect(screen.getByText("ES")).toBeInTheDocument();
    expect(screen.getByText("A1")).toBeInTheDocument();
    expect(screen.getByText("4 terms")).toBeInTheDocument();
    expect(screen.getByText("5 senses")).toBeInTheDocument();

    const previewTerms = screen.getByRole("list", { name: "Preview terms" });
    expect(within(previewTerms).getByText("el café")).toBeInTheDocument();
    expect(within(previewTerms).getByText("pedir")).toBeInTheDocument();
    expect(within(previewTerms).getByText("la taza")).toBeInTheDocument();
    expect(within(previewTerms).getByText("la cuenta")).toBeInTheDocument();
    expect(submitButton).toBeEnabled();
  });

  it("copies the template via injected ClipboardAdapter and surfaces clipboard failures", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    const clipboardAdapter: ClipboardAdapter = { writeText };

    const { rerender } = render(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={null}
        onSubmit={vi.fn()}
        clipboardAdapter={clipboardAdapter}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Copy template" }));

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(VOCABULARY_TEMPLATE_JSON);
    expect(screen.getByRole("status")).toHaveTextContent("Template copied");

    const failingClipboard: ClipboardAdapter = {
      writeText: vi.fn().mockRejectedValue(new Error("Clipboard permission denied.")),
    };
    rerender(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={null}
        onSubmit={vi.fn()}
        clipboardAdapter={failingClipboard}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Copy template" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Clipboard permission denied.");
  });

  it("uploads valid .json files and rejects invalid extensions, oversize files, and reader errors", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const onSubmit = vi.fn();
    const readText = vi.fn().mockResolvedValue(VOCABULARY_EXAMPLE_JSON);
    const fileReaderAdapter: JsonFileReaderAdapter = { readText };

    const { rerender } = render(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
        fileReaderAdapter={fileReaderAdapter}
      />,
    );

    const fileInput = screen.getByLabelText("Upload vocabulary JSON file");
    const validFile = new File([VOCABULARY_EXAMPLE_JSON], "coffee.json", {
      type: "application/json",
    });
    await user.upload(fileInput, validFile);

    expect(readText).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Vocabulary JSON")).toHaveValue(VOCABULARY_EXAMPLE_JSON);
    expect(screen.getByRole("status")).toHaveTextContent("Loaded coffee.json");
    expect(screen.getByText("Coffee Shop Essentials")).toBeInTheDocument();

    const textFile = new File(["hello"], "notes.txt", { type: "text/plain" });
    await user.upload(fileInput, textFile);
    expect(readText).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Please choose a .json file.");
    expect(onSubmit).not.toHaveBeenCalled();

    const oversizeFile = new File(["x"], "huge.json", { type: "application/json" });
    Object.defineProperty(oversizeFile, "size", { value: MAX_VOCABULARY_JSON_BYTES + 1 });
    await user.upload(fileInput, oversizeFile);
    expect(readText).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("JSON file must not be larger than 512 KiB.");
    expect(onSubmit).not.toHaveBeenCalled();

    const failingReader: JsonFileReaderAdapter = {
      readText: vi.fn().mockRejectedValue(new Error("Could not read the selected JSON file.")),
    };
    rerender(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
        fileReaderAdapter={failingReader}
      />,
    );

    await user.upload(fileInput, validFile);
    expect(failingReader.readText).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not read the selected JSON file.");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows live validation alerts for invalid JSON syntax and schema issues while keeping submit disabled", async () => {
    const user = userEvent.setup();
    render(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={null}
        onSubmit={vi.fn()}
        clipboardAdapter={{ writeText: vi.fn().mockResolvedValue(undefined) }}
      />,
    );

    const textarea = screen.getByLabelText("Vocabulary JSON");
    const submitButton = screen.getByRole("button", { name: "Create vocabulary" });

    await user.click(screen.getByRole("button", { name: "Copy template" }));
    const statusBanner = screen.getByRole("status");
    expect(statusBanner).toHaveTextContent("Template copied");

    await user.click(textarea);
    await user.paste("{ invalid");

    const syntaxAlert = screen.getByRole("alert");
    expect(textarea).toHaveAttribute("aria-invalid", "true");
    expect(textarea.getAttribute("aria-describedby")).toContain(syntaxAlert.id);
    expect(textarea.getAttribute("aria-describedby")).not.toContain("Template copied");
    expect(syntaxAlert).toHaveTextContent("Invalid JSON syntax");
    expect(submitButton).toBeDisabled();

    await user.clear(textarea);
    await user.click(textarea);
    await user.paste(
      JSON.stringify({
        title: "",
        language: "es",
        items: [],
      }),
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("title");
    expect(alert).toHaveTextContent("items");
    expect(submitButton).toBeDisabled();

    // >8 validation issues truncates to 8 + "+N more issues"
    const manyBadItems = Array.from({ length: 10 }, () => ({
      term: "",
      part_of_speech: "noun",
      senses: [{ translation: "", definition: "Def" }],
    }));
    await user.clear(textarea);
    await user.click(textarea);
    await user.paste(JSON.stringify({ title: "Test", language: "es", items: manyBadItems }));
    expect(screen.getByRole("alert")).toHaveTextContent("+");
    expect(screen.getByRole("alert")).toHaveTextContent("more issues");
  });

  it("renders subtopic count and '+N more' when preview exceeds 5 terms", async () => {
    const user = userEvent.setup();
    render(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={null}
        onSubmit={vi.fn()}
      />,
    );

    const items = Array.from({ length: 7 }, (_, idx) => ({
      term: `palabra ${idx + 1}`,
      part_of_speech: "noun",
      senses: [
        {
          sense_id: `SENSE-${String(idx + 1).padStart(16, "0")}`,
          context_tag: "general",
          translation: `word ${idx + 1}`,
          definition: "A vocabulary term.",
          frequency: "standard",
          visual_icon: "lucide:book-open",
        },
      ],
    }));

    const textarea = screen.getByLabelText("Vocabulary JSON");
    await user.click(textarea);
    await user.paste(
      JSON.stringify({
        title: "Large Set",
        language: "es",
        items,
        subtopics: [{ title: "Core", sense_ids: ["SENSE-0000000000000001"] }],
      }),
    );

    expect(screen.getByText("7 terms")).toBeInTheDocument();
    expect(screen.getByText("7 senses")).toBeInTheDocument();
    expect(screen.getByText("1 subtopic")).toBeInTheDocument();
    expect(screen.getByText("+2 more")).toBeInTheDocument();
  });

  it("supports standalone vs module selection, disables full modules, shows note, and submits flat payload", async () => {
    const user = userEvent.setup();
    const onSelectedModuleIdChange = vi.fn();
    const onSubmit = vi.fn();
    const openModule = makeModule({ id: "MOD-PERSONAL00000001", title: "Oaxaca Street Food" });
    const fullModule = makeFullModule("MOD-PERSONAL00000002");

    const { rerender } = render(
      <VocabularyJsonForm
        personalModules={[openModule, fullModule]}
        selectedModuleId=""
        onSelectedModuleIdChange={onSelectedModuleIdChange}
        moduleInfoNote="Sign in to attach this vocabulary directly to a module."
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
      />,
    );

    const select = screen.getByLabelText("Add to module");
    expect(select).toHaveValue("");
    expect(select).toHaveClass("min-h-11", "text-base");
    expect(screen.getByRole("option", { name: "Standalone (My Library only)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Oaxaca Street Food" })).toBeEnabled();
    expect(
      screen.getByRole("option", { name: "Full Travel Pack (Full — 50/50)" }),
    ).toBeDisabled();
    const moduleNote = screen.getByText("Sign in to attach this vocabulary directly to a module.");
    expect(moduleNote).toBeInTheDocument();
    expect(select).toHaveAttribute("aria-describedby", moduleNote.id);

    await user.selectOptions(select, openModule.id);
    expect(onSelectedModuleIdChange).toHaveBeenCalledWith(openModule.id);

    rerender(
      <VocabularyJsonForm
        personalModules={[openModule, fullModule]}
        selectedModuleId={openModule.id}
        onSelectedModuleIdChange={onSelectedModuleIdChange}
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Load example" }));
    const submitButton = screen.getByRole("button", { name: "Create & add to module" });
    await user.click(submitButton);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const [submittedPayload, submittedFormat] = onSubmit.mock.calls[0] ?? [];
    expect(submittedFormat).toBe("flat");
    expect(submittedPayload).toMatchObject({
      resource_type: "vocabulary",
      title: "Coffee Shop Essentials",
      language: "es",
      cefr_level: "A1",
      visual_icon: "lucide:coffee",
    });
  });

  it("renders inline RFC 7807 server errors with summary and fieldIssues", () => {
    const serverError: MappedVocabularyServerErrors = {
      summary: "Please fix the highlighted validation errors.",
      fieldIssues: [
        { path: "items[0].senses[0].translation", message: "Translation cannot be blank." },
        { path: "title", message: "Title must be 120 characters or fewer." },
      ],
    };

    render(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={serverError}
        onSubmit={vi.fn()}
      />,
    );

    const alert = screen.getByRole("alert");
    const textarea = screen.getByLabelText("Vocabulary JSON");
    expect(textarea).toHaveAttribute("aria-invalid", "true");
    expect(textarea.getAttribute("aria-describedby")).toContain(alert.id);
    expect(alert).toHaveTextContent("Please fix the highlighted validation errors.");
    expect(alert).toHaveTextContent("items[0].senses[0].translation");
    expect(alert).toHaveTextContent("Translation cannot be blank.");
    expect(alert).toHaveTextContent("title");
    expect(alert).toHaveTextContent("Title must be 120 characters or fewer.");
  });
});

describe("VocabularyCreatedState", () => {
  it("renders standalone success links and triggers onCreateAnother", async () => {
    const user = userEvent.setup();
    const onCreateAnother = vi.fn();

    renderWithRouter(
      <VocabularyCreatedState
        resource={CREATED_RESOURCE}
        attachedModule={null}
        attachFailure={null}
        isRetryingAttach={false}
        onRetryAttach={vi.fn()}
        onCreateAnother={onCreateAnother}
        returnToModule={null}
      />,
    );

    expect(await screen.findByRole("status")).toHaveTextContent("Vocabulary created");
    expect(screen.getByRole("heading", { name: "Coffee Shop Essentials" })).toBeInTheDocument();
    expect(screen.getByText("ES")).toBeInTheDocument();
    expect(screen.getByText("A1")).toBeInTheDocument();
    expect(screen.getByText("2 terms")).toBeInTheDocument();
    expect(screen.getByText("3 senses")).toBeInTheDocument();

    const startFlashcardsLink = screen.getByRole("link", { name: "Start Flashcards" });
    expect(startFlashcardsLink).toHaveAttribute(
      "href",
      "/resources/VOCAB-0000000000000099/flashcards?from=library",
    );

    const backLink = screen.getByRole("link", { name: "Back to Create" });
    expect(backLink).toHaveAttribute("href", "/create");

    await user.click(screen.getByRole("button", { name: "Create another" }));
    expect(onCreateAnother).toHaveBeenCalledTimes(1);
  });

  it("renders attached module confirmation, module flashcard link, and module return link", async () => {
    renderWithRouter(
      <VocabularyCreatedState
        resource={CREATED_RESOURCE}
        attachedModule={{ id: "MOD-PERSONAL00000001", title: "Oaxaca Street Food" }}
        attachFailure={null}
        isRetryingAttach={false}
        onRetryAttach={vi.fn()}
        onCreateAnother={vi.fn()}
        returnToModule={{ id: "MOD-PERSONAL00000001", title: "Oaxaca Street Food" }}
      />,
    );

    expect(await screen.findByText("Added to Oaxaca Street Food")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start Flashcards" })).toHaveAttribute(
      "href",
      "/resources/VOCAB-0000000000000099/flashcards?module=MOD-PERSONAL00000001",
    );
    expect(screen.getByRole("link", { name: "Back to Oaxaca Street Food" })).toHaveAttribute(
      "href",
      "/create/modules/MOD-PERSONAL00000001",
    );
  });

  it("renders partial-failure recovery banner and calls onRetryAttach", async () => {
    const user = userEvent.setup();
    const onRetryAttach = vi.fn();

    const { unmount } = renderWithRouter(
      <VocabularyCreatedState
        resource={CREATED_RESOURCE}
        attachedModule={null}
        attachFailure={{
          moduleId: "MOD-PERSONAL00000001",
          moduleTitle: "Oaxaca Street Food",
          message: "Module already reached the 50 resource limit.",
        }}
        isRetryingAttach={false}
        onRetryAttach={onRetryAttach}
        onCreateAnother={vi.fn()}
        returnToModule={null}
      />,
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Saved to My Library, but couldn't add to Oaxaca Street Food.");
    expect(alert).toHaveTextContent("Module already reached the 50 resource limit.");

    await user.click(screen.getByRole("button", { name: "Retry attach" }));
    expect(onRetryAttach).toHaveBeenCalledTimes(1);

    unmount();

    renderWithRouter(
      <VocabularyCreatedState
        resource={CREATED_RESOURCE}
        attachedModule={null}
        attachFailure={{
          moduleId: "MOD-PERSONAL00000001",
          moduleTitle: "Oaxaca Street Food",
          message: "Module already reached the 50 resource limit.",
        }}
        isRetryingAttach
        onRetryAttach={onRetryAttach}
        onCreateAnother={vi.fn()}
        returnToModule={null}
      />,
    );

    expect(await screen.findByRole("button", { name: "Retrying…" })).toBeDisabled();
  });
});
