import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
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
import { MAX_VOCABULARY_JSON_BYTES } from "@/domains/catalog/vocabularyJson";
import {
  VOCABULARY_EXAMPLE_JSON,
  VOCABULARY_TEMPLATE_JSON,
} from "@/domains/catalog/vocabularyJsonTemplates";
import type { MappedVocabularyServerErrors } from "@/domains/catalog/vocabularyServerErrors";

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

  it("hides cover icon field when empty or invalid, and defaults collapsed with humanized label when valid", async () => {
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

    expect(screen.queryByRole("button", { name: "Change icon" })).not.toBeInTheDocument();

    const textarea = screen.getByLabelText("Vocabulary JSON");
    await user.click(textarea);
    await user.paste("{ invalid");
    expect(screen.queryByRole("button", { name: "Change icon" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Load example" }));

    const toggleButton = screen.getByRole("button", { name: "Change icon" });
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
    expect(toggleButton).toHaveClass("min-h-11");
    const activeLabel = screen.getByText("Coffee cup");
    expect(activeLabel).toBeInTheDocument();
    expect(activeLabel.textContent).not.toMatch(/^(lucide|tabler|fluent-emoji-flat|noto|phosphor):/i);
    expect(screen.queryByRole("group", { name: "Cover icon" })).not.toBeInTheDocument();
  });

  it("expands picker, searches icons, updates preview without mutating JSON, blocks Enter submit, and submits overridden icon", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const onDraftChange = vi.fn();

    render(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
        onDraftChange={onDraftChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Load example" }));
    onDraftChange.mockClear();

    const toggleButton = screen.getByRole("button", { name: "Change icon" });
    await user.click(toggleButton);
    expect(toggleButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("group", { name: "Cover icon" })).toBeInTheDocument();

    const searchInput = screen.getByRole("searchbox", { name: "Search icons" });
    await user.type(searchInput, "Airport & Travel{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();

    expect(screen.getByRole("button", { name: "Airplane" })).toBeInTheDocument();
    const luggageButton = screen.getByRole("button", { name: "Luggage" });
    await user.click(luggageButton);

    expect(onDraftChange).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Vocabulary JSON")).toHaveValue(VOCABULARY_EXAMPLE_JSON);
    expect(screen.getByText("Luggage")).toBeInTheDocument();

    const previewHeading = screen.getByText("Coffee Shop Essentials");
    const previewCard = previewHeading.closest('[data-slot="card"]');
    expect(previewCard).not.toBeNull();
    expect(previewCard?.querySelector('[data-icon="lucide:luggage"]')).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "Create vocabulary" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const [submittedPayload] = onSubmit.mock.calls[0] ?? [];
    expect(submittedPayload).toMatchObject({ visual_icon: "lucide:luggage" });

    // Re-selecting the raw JSON's own icon clears override and reverts preview + submission
    await user.click(screen.getByRole("button", { name: "Clear icon search" }));
    await user.click(screen.getByRole("button", { name: "Coffee cup" }));
    expect(screen.getByText("Coffee cup")).toBeInTheDocument();
    expect(previewCard?.querySelector('[data-icon="lucide:coffee"]')).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "Create vocabulary" }));
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit.mock.calls[1]?.[0]).toMatchObject({ visual_icon: "lucide:coffee" });
  });

  it("preserves override across non-icon JSON edits and transient syntax errors, and supersedes when visual_icon changes in JSON", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Load example" }));
    await user.click(screen.getByRole("button", { name: "Change icon" }));
    await user.click(screen.getByRole("button", { name: "Airplane" }));

    const textarea = screen.getByLabelText("Vocabulary JSON");

    // Transient syntax error hides picker without clearing to empty, then restoring valid JSON with edited title preserves override
    fireEvent.change(textarea, { target: { value: "{ invalid" } });
    expect(screen.queryByRole("button", { name: "Change icon" })).not.toBeInTheDocument();

    const editedTitleJson = VOCABULARY_EXAMPLE_JSON.replace(
      "Coffee Shop Essentials",
      "Airport Coffee",
    );
    fireEvent.change(textarea, { target: { value: editedTitleJson } });

    expect(screen.getByText("Airplane")).toBeInTheDocument();
    const previewCard = screen.getByText("Airport Coffee").closest('[data-slot="card"]');
    expect(previewCard?.querySelector('[data-icon="lucide:plane"]')).not.toBeNull();

    // Explicitly editing visual_icon in raw JSON supersedes the override
    const editedIconJson = editedTitleJson.replace("lucide:coffee", "lucide:music");
    fireEvent.change(textarea, { target: { value: editedIconJson } });

    expect(screen.getByText("Music notes")).toBeInTheDocument();
    const updatedPreviewCard = screen.getByText("Airport Coffee").closest('[data-slot="card"]');
    expect(updatedPreviewCard?.querySelector('[data-icon="lucide:music"]')).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "Create vocabulary" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
      title: "Airport Coffee",
      visual_icon: "lucide:music",
    });
  });

  it("resets override and collapses picker on Load example, valid upload, or clearing textarea, but keeps override on failed upload", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const uploadedJson = VOCABULARY_EXAMPLE_JSON.replace("Coffee Shop Essentials", "Uploaded Set");
    const readText = vi.fn().mockResolvedValue(uploadedJson);

    const { rerender } = render(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={null}
        onSubmit={vi.fn()}
        fileReaderAdapter={{ readText }}
      />,
    );

    const selectOverride = async () => {
      await user.click(screen.getByRole("button", { name: "Change icon" }));
      await user.click(screen.getByRole("button", { name: "Airplane" }));
      expect(screen.getByText("Airplane")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Change icon" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    };

    // 1. Load example resets override and collapses picker
    await user.click(screen.getByRole("button", { name: "Load example" }));
    await selectOverride();
    await user.click(screen.getByRole("button", { name: "Load example" }));
    expect(screen.getByRole("button", { name: "Change icon" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByText("Coffee cup")).toBeInTheDocument();

    // 2. Invalid upload leaves override and open picker intact
    await selectOverride();
    const fileInput = screen.getByLabelText("Upload vocabulary JSON file");
    await user.upload(fileInput, new File(["bad"], "notes.txt", { type: "text/plain" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please choose a .json file.");
    expect(screen.getByRole("button", { name: "Change icon" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByText("Airplane")).toBeInTheDocument();

    const oversizeFile = new File(["x"], "huge.json", { type: "application/json" });
    Object.defineProperty(oversizeFile, "size", { value: MAX_VOCABULARY_JSON_BYTES + 1 });
    await user.upload(fileInput, oversizeFile);
    expect(screen.getByText("Airplane")).toBeInTheDocument();

    rerender(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={null}
        onSubmit={vi.fn()}
        fileReaderAdapter={{
          readText: vi.fn().mockRejectedValue(new Error("Read failed.")),
        }}
      />,
    );
    await user.upload(
      fileInput,
      new File([uploadedJson], "valid.json", { type: "application/json" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Read failed.");
    expect(screen.getByText("Airplane")).toBeInTheDocument();

    // 3. Valid upload resets override and collapses picker
    rerender(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={null}
        onSubmit={vi.fn()}
        fileReaderAdapter={{ readText }}
      />,
    );
    await user.upload(
      fileInput,
      new File([uploadedJson], "valid.json", { type: "application/json" }),
    );
    expect(screen.getByRole("button", { name: "Change icon" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByText("Coffee cup")).toBeInTheDocument();

    // 4. Clearing textarea resets override and collapses picker
    await selectOverride();
    const textarea = screen.getByLabelText("Vocabulary JSON");
    await user.clear(textarea);
    expect(screen.queryByRole("button", { name: "Change icon" })).not.toBeInTheDocument();

    await user.click(textarea);
    await user.paste(VOCABULARY_EXAMPLE_JSON);
    expect(screen.getByRole("button", { name: "Change icon" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByText("Coffee cup")).toBeInTheDocument();
  });

  it("disables cover icon toggle and picker while submitting, and renders 422 visual_icon error once across collapsed and expanded states", async () => {
    const user = userEvent.setup();
    const onDraftChange = vi.fn();
    const visualIconError: MappedVocabularyServerErrors = {
      summary: "Please fix the highlighted validation errors.",
      fieldIssues: [{ path: "visual_icon", message: "Selected icon is not allowlisted." }],
    };

    const { rerender } = render(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={visualIconError}
        onSubmit={vi.fn()}
        onDraftChange={onDraftChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Load example" }));

    // Collapsed: visual_icon-only 422 renders strictly one role="alert" with no orphan summary alert
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getAllByText("Selected icon is not allowlisted.")).toHaveLength(1);
    expect(screen.queryByText("Please fix the highlighted validation errors.")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Vocabulary JSON")).toHaveAttribute("aria-invalid", "false");
    const toggleButton = screen.getByRole("button", { name: "Change icon" });
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
    expect(toggleButton).toHaveClass("min-h-11", "min-w-11");

    // Expanded: still strictly one role="alert" (inside CatalogIconPicker)
    await user.click(toggleButton);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getAllByText("Selected icon is not allowlisted.")).toHaveLength(1);

    // Mixed 422 (visual_icon + title): visual_icon renders inline once; title renders in VocabularyServerErrorAlert without duplicating visual_icon
    const mixedError: MappedVocabularyServerErrors = {
      summary: "Please fix the highlighted validation errors.",
      fieldIssues: [
        { path: "visual_icon", message: "Selected icon is not allowlisted." },
        { path: "title", message: "Title must be 120 characters or fewer." },
      ],
    };
    rerender(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting={false}
        serverError={mixedError}
        onSubmit={vi.fn()}
        onDraftChange={onDraftChange}
      />,
    );

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(2);
    expect(screen.getAllByText("Selected icon is not allowlisted.")).toHaveLength(1);
    expect(screen.getByText("Please fix the highlighted validation errors.")).toBeInTheDocument();
    expect(screen.getByText("Title must be 120 characters or fewer.")).toBeInTheDocument();
    expect(screen.getByLabelText("Vocabulary JSON")).toHaveAttribute("aria-invalid", "true");

    // Picking an icon triggers onDraftChange
    onDraftChange.mockClear();
    await user.click(screen.getByRole("button", { name: "Airplane" }));
    expect(onDraftChange).toHaveBeenCalledTimes(1);

    // Submitting disables toggle and picker controls
    rerender(
      <VocabularyJsonForm
        personalModules={[]}
        selectedModuleId=""
        onSelectedModuleIdChange={vi.fn()}
        isSubmitting
        serverError={visualIconError}
        onSubmit={vi.fn()}
        onDraftChange={onDraftChange}
      />,
    );

    expect(screen.getByRole("button", { name: "Change icon" })).toBeDisabled();
    expect(screen.getByRole("searchbox", { name: "Search icons" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Airplane" })).toBeDisabled();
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
