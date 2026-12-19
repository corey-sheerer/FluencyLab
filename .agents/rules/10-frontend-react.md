---
trigger: glob
globs: "**/apps/web/**/*.ts, **/apps/web/**/*.tsx, **/apps/web/**/*.css, **/apps/web/package.json, **/apps/web/components.json"
description: "Hybrid DDD, modular decomposition, extensibility, shadcn/ui + Tailwind CSS v4 tokens, mobile-first reactivity, request-sheet retries, state architecture, and high-signal Vitest standards for apps/web"
---

# 1. Tooling, Vite & Quality Gates
- **Bundler & Env Vars:** Vite is the bundler. Validate all `import.meta.env.VITE_*` variables at startup in `src/config/env.ts` using Zod. NEVER reference `process.env`.
- **Quality Gates (Must pass before completing any task):**
  - `npm run typecheck` (`tsc --noEmit` in strict mode)
  - `npm run lint`
  - `npm run test` (`vitest run`)

---

# 2. Hybrid Domain-Driven Directory Layout & Boundaries
Use a **hybrid vertical-slice architecture**: domain-specific logic, hooks, state, and UI live inside `src/domains/<domain>/`, cross-domain composition lives in `src/app/`, and domain-agnostic UI primitives live in `src/components/`.

```text
apps/web/src/
├── main.tsx                     # App entry, QueryClientProvider, RouterProvider, global ErrorBoundary
├── index.css                    # Tailwind CSS v4 entry: @import "tailwindcss" and @theme OKLCH tokens
├── config/
│   └── env.ts                   # Zod-validated VITE_* environment variables
├── app/                         # Cross-domain composition layer ONLY
│   ├── router.tsx               # URL-first routing (@tanstack/react-router)
│   ├── studyTools.tsx           # Declarative registries (e.g., Study Tool Registry)
│   └── toStudySenses.ts         # Anti-Corruption Layer (ACL) adapters between domains
├── lib/
│   ├── http/
│   │   ├── request.ts           # Centralized HTTP "request sheet": retries, timeouts, auth, ProblemDetail
│   │   └── errors.ts            # Typed ApiRequestError mirroring backend RFC 7807 ProblemDetail
│   ├── media/                   # Portable media URL resolution & preloading helpers
│   └── utils.ts                 # cn() helper used by shadcn/ui and domain widgets
├── api/                         # Auto-generated OpenAPI TypeScript types ONLY (do not hand-edit)
├── components/                  # SHARED, domain-agnostic components ONLY (zero domain/api imports)
│   ├── ui/                      # shadcn/ui primitives (new-york), AppIcon, icon-allowlist.ts
│   ├── layout/                  # AppShell, Sidebar, Header
│   └── feedback/                # ErrorBoundary, EmptyState, RetryBanner
├── stores/                      # Global cross-domain client UI state (e.g., useThemeStore.ts)
└── domains/
    └── <domain_name>/           # e.g., catalog/, study/, language/, parsing/, home/
        ├── components/          # Domain-owned UI components (focused, single-responsibility)
        ├── use*.ts              # TanStack Query hooks & side-effect orchestration hooks
        ├── *Reducer.ts / *.ts   # Pure domain logic, state reducers, & Zod schemas (no React/DOM)
        ├── *Adapter.ts / *.ts   # Injected browser/IO adapters (storage, audio, timers)
        └── stores/              # Domain client stores when state spans sibling subtrees
```

### Import & Boundary Rules (Strictly Enforced)
1. **Shared vs. Domain Components:**
   - `src/components/` MUST remain 100% domain-agnostic—NEVER import from `src/domains/`, `src/app/`, or `src/api/`.
   - Single-domain UI stays in `src/domains/<domain>/components/`. Promote a component to `src/components/` only when **two or more domains** genuinely share it, keeping it stateless and domain-neutral.
2. **No Cross-Domain Reach-In:** Domain A (e.g., `domains/catalog/`) MUST NEVER import internal components, hooks, or stores from Domain B (e.g., `domains/study/`). Cross-domain wiring and data mapping belong in `src/app/` via explicit Anti-Corruption Layer adapters (e.g., `toStudySenses.ts`).
3. **Zero Raw `fetch` Calls:** Components and hooks MUST NEVER call `window.fetch` or `axios` directly. All HTTP calls go through `src/lib/http/request.ts`.

---

# 3. Modularity, Decomposition & Extensibility
Write features as small, composable units rather than monolithic files:
- **Four-Layer Separation Inside a Domain:**
  1. **Pure Domain Logic (`*.ts`):** Keep calculations, filtering, formatting, validation, and reducers free of React and DOM imports so they are reusable across tools and fast to unit test.
  2. **Injected Browser/IO Adapters (`*.ts`):** Isolate `navigator`, `localStorage`, `AudioContext`, speech APIs, and timers behind small typed interfaces so callers stay portable and deterministically testable with fakes.
  3. **Orchestration & Query Hooks (`use*.ts`):** Coordinate TanStack Query calls, subscriptions, and side effects in dedicated hooks. Never suppress `react-hooks/exhaustive-deps` to coordinate async callbacks or refs—refactor to a reducer or dedicated hook.
  4. **Thin, Single-Responsibility UI (`components/*.tsx`):** Keep components focused on rendering and delegating user intent.
- **Anti-Monolith Ceiling:** Treat **~250 lines** as a soft ceiling for React components. When a screen has multiple sections or modes (e.g., setup vs. active session, or `normal` / `write` / `speak`), split the shell, state controller (`useReducer`), mode-specific controls, and forms into focused sibling files before the component bloats.
- **Composition Over Prop Explosion:** Prefer small composable components (`children`, slots, compound pieces) over monolithic components configured by sprawling boolean flags (avoid `<Card isCompact isSpeaking showRetry hideHeader />`).
- **Declarative Extensibility:** When supporting multiple `ResourceType`s, study tools, or interaction modes, register capabilities declaratively in typed maps/registries (e.g., `src/app/studyTools.tsx`, `resourceTypes.ts`) and use discriminated unions instead of growing `if/else` or `switch` chains across UI files.

---

# 4. Centralized HTTP Request Sheet & Contract Safety
All network communication flows through `src/lib/http/request.ts` (`request<TResponse>()`):
- **Automatic Retry Policy:**
  - Retry transient failures (`408`, `429`, `502`, `503`, `504`, or network `TypeError`) using exponential backoff with jitter (max 3 attempts) and respect `Retry-After` headers.
  - NEVER retry `400`, `401`, `403`, `404`, or `422` client/validation errors—fail immediately.
  - Only retry mutating `POST` requests when an explicit `idempotencyKey` or `retry: true` option is passed.
- **Timeouts & Cancellation:** Forward `AbortSignal` from TanStack Query combined with a default `AbortSignal.timeout(15_000)`.
- **RFC 7807 Error Normalization:** Parse non-2xx responses into `ApiRequestError` (`src/lib/http/errors.ts`) with `status`, `errorCode`, `title`, `detail`, and `fieldErrors`.
- **Single Source of Truth for API Types:** Generate wire types in `src/api/schema.ts` via `make web-api-types` (never hand-edit). Validate runtime payloads with domain Zod schemas that type-check against `src/api/schema.ts` rather than maintaining duplicate hand-written wire interfaces.

---

# 5. State Management & Strict TypeScript
- **Strict TypeScript:**
  - `any`, `@ts-ignore`, `@ts-expect-error`, and unsafe `as` type assertions are BANNED. Narrow `unknown` inputs with type guards or Zod schemas.
  - Every component MUST define an explicit `interface <ComponentName>Props`. Never use `React.FC`.
- **Choose the Right State Layer:**

  | State Kind | Where It Lives | Example |
  | :--- | :--- | :--- |
  | Navigation & shareable filters | **URL (`@tanstack/react-router`)** | Active module, resource, study tool, search query |
  | Backend / async data | **TanStack Query** (`use*.ts` + typed `queryKeys`) | Modules, vocabulary resources, user profile |
  | Complex local feature state machine | **Pure `useReducer`** (`*Reducer.ts`) | Active study session, multi-step wizard |
  | Cross-component or persisted client state | **Zustand** (explicit `State` & `Actions` interfaces) | Theme preference, workspace layout |
  | Simple leaf UI toggle | **`useState`** | Popover open, inline disclosure |

- **Banned React Anti-Patterns:**
  - NEVER copy server payloads from TanStack Query into Zustand or `useState`.
  - NEVER use `useState` view flags for screen navigation when a URL route belongs in `@tanstack/react-router`.
  - NEVER fetch data inside `useEffect`, and NEVER use `useEffect` to sync derived state or mirror props into state—compute derived values during render or via selectors.

---

# 6. Design System, Accessibility & Reusable UX States
- **Component Foundation:** Use `shadcn/ui` primitives (`new-york` style, React 19 compatible without `forwardRef`) in `src/components/ui/` alongside `sonner` for toasts and `cn` (`@/lib/utils`). Add new primitives via `npx shadcn@latest add <component>` rather than rebuilding accessible dialogs, popovers, or tabs from scratch.
- **Icons & Visual Assets:** Render icons via `AppIcon` / `@iconify/react` restricted strictly to the zero-attribution permissive allowlist in `src/components/ui/icon-allowlist.ts` (`lucide:*`, `tabler:*`, `fluent-emoji-flat:*`, `noto:*`, `phosphor:*`) or `lucide-react` for UI chrome. Never use `CC BY` icon packs. Resolve bespoke `visual_asset` paths through `src/lib/media/resolveMediaUrl.ts`.
- **CSS-Native Theme Tokens (`src/index.css`):** Configure Tailwind CSS v4 via `@import "tailwindcss";` with `@theme` / `:root` / `.dark` OKLCH tokens—never use `tailwind.config.js`.
- **Semantic Token Enforcement:** NEVER hardcode hex colors or raw palette utilities (`bg-blue-500`, `text-slate-700`) inside components. Use semantic tokens (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`).
- **Banned Styling Patterns:** NEVER install Ant Design, Material UI, or CSS-in-JS runtimes (`styled-components`, `@emotion/*`), and NEVER create per-component `.css` or `.module.css` files. Prefer Tailwind CSS transitions and `tw-animate-css` over adding heavy animation libraries.
- **Accessibility & Async UX States:**
  - Use semantic HTML (`<button>`, `<fieldset>`, `<legend>`, proper heading hierarchy), provide `aria-label` on icon-only controls, and respect `prefers-reduced-motion`.
  - Every async view MUST handle loading (skeletons), empty, and recoverable error (retry) states cleanly using shared feedback primitives rather than ad-hoc inline fallback strings.

---

# 7. Mobile-First Reactivity & Cross-Platform Readiness
- **Mobile-First Breakpoints:** Author all Tailwind layouts mobile-first (`flex-col md:flex-row`, `p-4 md:p-6`), targeting `375px–430px` phone viewports first and enhancing progressively at `md:` / `lg:`.
- **Dynamic Viewport & Safe Areas:** Use `min-h-dvh` / `h-dvh` instead of `100vh`, `h-screen`, or `min-h-screen`. Apply `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` padding to sticky headers and bottom action bars.
- **Touch & Input Ergonomics:**
  - Every interactive target MUST meet a minimum `44x44px` (`min-h-11 min-w-11`) touch target.
  - Support both touch/pointer interactions and desktop keyboard shortcuts—never gate core actions behind hover-only (`group-hover:`) states.
  - Enforce `text-base` (`16px`) minimum on `<input>`, `<select>`, and `<textarea>` elements to prevent iOS Safari auto-zoom.
- **DOM-Free Domain Logic (Mobile Portability):** Keep `src/lib/http/`, `src/api/`, pure domain modules, reducers, hooks, and stores completely free of direct `window`, `document`, `navigator`, and `localStorage` calls (inject adapters) so domain logic remains portable to Capacitor or React Native.

---

# 8. High-Signal Vitest Standards (Zero Test Bloat)
Tests must protect real domain invariants and user workflows—NEVER pad the repo with low-value boilerplate:
- **Colocation:** Place tests next to the code they verify (`deckBuilder.test.ts`, `FlashcardSession.test.tsx`, `request.test.ts`).
- **Explicitly BANNED Low-Value Tests:**
  - **NO property-based / fuzz testing** (`fast-check`, random input generators) on UI components or stores.
  - **NO snapshot tests** (`toMatchSnapshot()`, `toMatchInlineSnapshot()`).
  - **NO trivial render smoke tests** (`expect(screen.getByText('Title')).toBeInTheDocument()` with zero interaction or logic).
  - **NO testing third-party library internals** (do not test that Zod validates strings or Zustand sets a boolean).
- **What TO Test (High-Value Only):**
  1. **Pure Domain Logic & Reducers:** Deterministic unit tests with injected clocks/randomness covering edge cases and state transitions.
  2. **HTTP Request Sheet (`request.test.ts`):** Retry backoff on `503`/`429`, immediate failure on `400`/`422`, timeout aborts, and `ProblemDetail` parsing.
  3. **Complex Domain Stores:** Multi-step transitions, reset flows, and state invariants.
  4. **Critical Domain User Flows (`<Flow>.test.tsx`):** Using `@testing-library/react` + `userEvent` + MSW (`msw`), test complete user interactions, API validation/error banners, and retry flows via accessible roles/labels.
