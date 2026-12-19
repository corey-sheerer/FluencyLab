---
trigger: glob
globs: "**/apps/web/**/*.ts, **/apps/web/**/*.tsx, **/apps/web/**/*.css, **/apps/web/package.json, **/apps/web/components.json"
description: "Hybrid DDD, shadcn/ui + Tailwind CSS v4 tokens, mobile-first reactivity, request-sheet retries, Zustand/TanStack Query separation, and high-signal Vitest standards for apps/web"
---

# 1. Tooling, Vite & Quality Gates
- **Bundler & Env Vars:** Vite is the bundler. Validate all `import.meta.env.VITE_*` variables at startup in `src/config/env.ts` using Zod. NEVER reference `process.env`.
- **Quality Gates (Must pass before completing any task):**
  - `npm run typecheck` (`tsc --noEmit` in strict mode)
  - `npm run lint`
  - `npm run test` (`vitest run`)

---

# 2. Hybrid Domain-Driven Directory Layout
Use a **hybrid vertical-slice architecture**: domain-specific UI, state, and queries live inside `src/domains/<domain>/`, while truly reusable, domain-agnostic UI primitives live in `src/components/`. Anyone opening the repo must immediately distinguish shared primitives from domain-owned components.

```text
apps/web/
├── package.json
├── vite.config.ts
└── src/
    ├── main.tsx                         # App entry, QueryClientProvider, global ErrorBoundary
    ├── index.css                        # Tailwind CSS v4 entry: @import "tailwindcss" and @theme tokens
    ├── config/
    │   └── env.ts                       # Zod-validated VITE_* environment variables
    ├── lib/
    │   ├── http/
    │   │   ├── request.ts               # Centralized HTTP "request sheet": retries, timeouts, auth, ProblemDetail parser
    │   │   └── errors.ts                # Typed ApiRequestError mirroring backend RFC 7807 ProblemDetail
    │   └── utils.ts                     # cn() helper used by shadcn/ui and domain widgets
    ├── api/                             # Auto-generated OpenAPI TypeScript types ONLY (do not hand-edit)
    ├── components/                      # SHARED components ONLY (zero domain imports allowed)
    │   ├── ui/                          # shadcn/ui primitives (new-york): Button, Dialog, Tabs, Progress
    │   ├── layout/                      # AppShell, Sidebar, Header
    │   └── feedback/                    # ErrorBoundary, EmptyState, RetryBanner
    ├── stores/                          # Global cross-domain client UI state (e.g., useAppUiStore.ts)
    └── domains/
        └── <domain_name>/               # e.g., chat/, sessions/, documents/
            ├── components/              # NOT shared: domain-specific components (e.g., SessionList.tsx)
            ├── hooks/                   # TanStack Query hooks & domain orchestration (useSessions.ts)
            ├── stores/                  # Strong domain client state (useSessionWorkspaceStore.ts)
            └── types.ts                 # Domain view models & narrow types derived from src/api/
```

### Component & Import Boundary Rules (Strictly Enforced)
1. **Shared vs. Domain Components:**
   - `src/components/` MUST remain 100% domain-agnostic. It MUST NEVER import from `src/domains/` or `src/api/`.
   - Components used by a single domain MUST live in `src/domains/<domain>/components/`. Only promote a component to `src/components/` when two or more domains genuinely share it.
2. **No Cross-Domain Component Reach-In:** Domain A (`domains/chat/`) MUST NEVER import internal components or stores directly from Domain B (`domains/sessions/`). Expose public cross-domain contracts via an explicit `domains/<domain>/index.ts` barrel if needed.
3. **Zero Raw `fetch` Calls:** Components and hooks MUST NEVER call `window.fetch` or `axios` directly. All HTTP calls go through `src/lib/http/request.ts`.

---

# 3. Centralized HTTP Request Sheet (`src/lib/http/request.ts`)
All network communication flows through a single typed `request<TResponse>()` utility so retries, timeouts, headers, and RFC 7807 error normalization behave identically across every domain:
- **Automatic Retry Policy:**
  - Retry transient failures (`408`, `429`, `502`, `503`, `504`, or network `TypeError`) using exponential backoff with jitter (e.g., 300ms, 900ms, 2100ms; max 3 attempts).
  - Respect `Retry-After` headers on `429` / `503` responses.
  - NEVER retry `400`, `401`, `403`, `404`, or `422` client/validation errors—fail immediately.
  - Only retry mutating `POST` requests when an explicit `idempotencyKey` or `retry: true` option is passed.
- **Timeouts & Cancellation:** Support `AbortSignal` forwarding (from TanStack Query) combined with a default `AbortSignal.timeout(15_000)`.
- **RFC 7807 Error Normalization:** Parse non-2xx responses into a typed `ApiRequestError` containing `status`, `errorCode`, `title`, `detail`, and field-level `errors` map so UI components display deterministic messages.

---

# 4. Strong State Management & TypeScript Rules
- **Strict TypeScript:**
  - `any`, `@ts-ignore`, `@ts-expect-error`, and unsafe `as` type assertions are BANNED. Narrow `unknown` inputs with type guards or Zod schemas.
  - Every component MUST define an explicit `interface <ComponentName>Props`. Never use `React.FC`.
- **Two-Tier Strong State Architecture:**
  1. **Server State (TanStack Query):** All backend data lives in TanStack Query (`useQuery`, `useMutation`) inside `domains/<domain>/hooks/`. Define a typed `queryKeys` factory per domain. NEVER copy server payloads into Zustand or `useState`.
  2. **Strong Client State (Zustand):** Complex domain UI state (active session selection, draft composer state, multi-step wizard state, panel layout, optimistic UI flags) lives in strongly-typed Zustand stores (`domains/<domain>/stores/use<Domain>Store.ts`) with explicit `State` and `Actions` interfaces—not scattered across dozens of `useState` hooks.
- **Banned React Anti-Patterns:**
  - NEVER fetch data inside `useEffect`.
  - NEVER use `useEffect` to sync derived state or mirror props into state—compute derived values inline during render or via Zustand selectors.

---

# 5. High-Signal Vitest Standards (Zero Test Bloat)
Tests must protect real user workflows and state transitions—NEVER pad the repo with low-value boilerplate tests:
- **Colocation:** Place tests next to the code they verify (`SessionList.test.tsx`, `request.test.ts`, `useSessionWorkspaceStore.test.ts`).
- **Explicitly BANNED Low-Value Tests:**
  - **NO property-based / fuzz testing** (`fast-check`, random input generators) on UI components or stores.
  - **NO snapshot tests** (`toMatchSnapshot()`, `toMatchInlineSnapshot()`).
  - **NO trivial render smoke tests** (`expect(screen.getByText('Title')).toBeInTheDocument()` with zero interaction or logic).
  - **NO testing third-party library internals** (do not test that Zod validates strings or Zustand sets a boolean).
- **What TO Test (High-Value Only):**
  1. **HTTP Request Sheet (`request.test.ts`):** Verify retry backoff on `503`/`429`, immediate failure on `400`/`422` without retries, timeout aborts, and `ProblemDetail` error parsing.
  2. **Complex Domain Stores (`use<Domain>Store.test.ts`):** Verify multi-step state transitions, reset flows, and edge-case state invariants.
  3. **Critical Domain User Flows (`<DomainFlow>.test.tsx`):** Using `@testing-library/react` + `userEvent` + MSW (`msw`), test complete user interactions (submitting a form, rendering API validation/error banners, optimistic updates, and retry buttons).

---

# 6. Design System & Theme Architecture (shadcn/ui + Tailwind CSS v4)
- **Component Foundation:** Use `shadcn/ui` primitives (`new-york` style, React 19 compatible without `forwardRef`) installed into `src/components/ui/` alongside `lucide-react` icons and `sonner` for toasts. Add new primitives via `npx shadcn@latest add <component>` rather than building accessible dialogs, popovers, tabs, or progress bars from scratch.
- **CSS-Native Theme Tokens (`src/index.css`):** Configure Tailwind CSS v4 via `@import "tailwindcss";` and define all brand colors (OKLCH), surface tokens, border radii, and font scales inside `@theme` / `:root` and `.dark` blocks—never use a legacy `tailwind.config.js` file.
- **Semantic Token Enforcement:** NEVER hardcode hex colors or raw palette utilities (e.g., `bg-blue-500`, `text-slate-700`) inside domain components. Always use semantic tokens (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`) so light/dark modes and module themes switch cleanly.
- **Domain Learning Widgets (`src/domains/<domain>/components/`):** Build interactive learning UI (3D flashcard flip containers, inline cloze-deletion inputs, mastery progress rings, audio playback bars) by composing `src/components/ui/` primitives with the `cn` utility (`import { cn } from "@/lib/utils"`) and `motion` (`framer-motion`) for tactile feedback.
- **Banned Styling Patterns:** NEVER install Ant Design, Material UI, or CSS-in-JS runtime libraries (`styled-components`, `@emotion/*`), and NEVER create per-component `.css` or `.module.css` files.

```css
/* src/index.css */
@import "tailwindcss";

@theme {
  --font-sans: "Inter", ui-sans-serif, system-ui, sans-serif;
  --radius-lg: 0.75rem;
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-primary: var(--primary);
  --color-muted-foreground: var(--muted-foreground);
  --color-border: var(--border);
}

:root {
  --background: oklch(0.985 0.002 247);
  --foreground: oklch(0.21 0.006 256);
  --card: oklch(1 0 0);
  --primary: oklch(0.511 0.23 277);
  --muted-foreground: oklch(0.554 0.022 257);
  --border: oklch(0.929 0.006 255);
}

.dark {
  --background: oklch(0.18 0.006 256);
  --foreground: oklch(0.985 0.002 247);
  --card: oklch(0.23 0.006 256);
  --primary: oklch(0.68 0.18 277);
  --muted-foreground: oklch(0.72 0.02 257);
  --border: oklch(0.32 0.01 256);
}
```

---

# 7. Mobile-First Reactivity & Cross-Platform Readiness
- **Mobile-First Breakpoints:** Author all Tailwind layout classes mobile-first (`flex-col md:flex-row`, `p-4 md:p-6`). Default layouts target 375px–430px phone viewports; desktop layouts are progressive enhancements via `md:` / `lg:` breakpoints.
- **Dynamic Viewport & Safe Areas:** Use `min-h-dvh` / `h-dvh` instead of `100vh`, `h-screen`, or `min-h-screen` so mobile browser URL bars and virtual keyboards do not clip flashcard controls or chat inputs. Apply `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` padding to sticky headers and bottom action bars.
- **Touch & Input Ergonomics:**
  - Every interactive target (flashcard rating buttons, audio replay, cloze pills, nav items) MUST meet a minimum `44x44px` (`min-h-11 min-w-11`) touch target.
  - Support both touch/pointer interactions and desktop keyboard shortcuts (`Space` to flip, `1-4` to rate) on flashcards and exercises—never gate core actions behind hover-only (`group-hover:`) states.
  - Enforce `text-base` (`16px`) minimum on `<input>` and `<textarea>` elements to prevent iOS Safari auto-zoom on focus.
- **DOM-Free Domain Logic (Mobile Portability):** Keep `src/lib/http/`, `src/api/`, `src/domains/<domain>/hooks/`, and `src/domains/<domain>/stores/` completely free of direct `window`, `document`, and `localStorage` calls (inject storage adapters into Zustand `persist` middleware) so domain state and queries can be packaged via Capacitor or shared with a future React Native client.

```tsx
<header className="sticky top-0 flex min-h-11 items-center bg-background px-4 pt-[env(safe-area-inset-top)]">
  <Button className="min-h-11 min-w-11" aria-label="Replay audio" />
</header>
<main className="min-h-dvh bg-background pb-[env(safe-area-inset-bottom)]" />
```

---

# 8. Canonical Reference Slice (Follow This Exact Pattern)

```ts
// src/lib/http/errors.ts
export interface ProblemDetailPayload {
  type?: string;
  title: string;
  status: number;
  detail: string;
  error_code: string;
  errors?: Record<string, string>;
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly errorCode: string;
  readonly title: string;
  readonly detail: string;
  readonly fieldErrors: Record<string, string>;

  constructor(payload: ProblemDetailPayload) {
    super(payload.detail || payload.title);
    this.name = "ApiRequestError";
    this.status = payload.status;
    this.errorCode = payload.error_code;
    this.title = payload.title;
    this.detail = payload.detail;
    this.fieldErrors = payload.errors ?? {};
  }
}
```
