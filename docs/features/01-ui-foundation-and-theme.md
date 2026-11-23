# Feature 01: Web Scaffold, Tooling (nvm, Vite, Vitest) & Warm Editorial Paper Theme

## Goal

Bootstrap the `apps/web` React + TypeScript application from scratch with a pinned Node.js LTS environment `.nvmrc`), Vite bundler, Vitest behavioral test runner, `shadcn/ui` primitives, permissive Iconify wrapper `AppIcon`), and our **Warm Editorial Paper** Tailwind CSS v4 OKLCH theme `src/index.css`) paired with a mobile-first `AppShell` and placeholder Landing Zone.

---

## Step 1: Node Environment & Vite Scaffold `apps/web`)

1. **Pin Node.js Version:**

   - Create `.nvmrc` at repository root and inside `apps/web/.nvmrc` pinned to `22` (Active LTS).

2. **Initialize Vite + React + TypeScript:**

   - Scaffold `apps/web` using Vite `react-ts` template) with strict TypeScript `"strict": true`, `"noUncheckedIndexedAccess": true` in `tsconfig.app.json`) and path alias `@/*` -> `./src/*`.

3. **Install Core Dependencies:**

   - **UI & Styling:** `tailwindcss`, `@tailwindcss/vite`, `clsx`, `tailwind-merge`, `class-variance-authority`, `@iconify/react`, `sonner`

   - **State & Data:** `@tanstack/react-query`, `zustand`, `zod`

   - **Testing & Linting:** `vitest`, `@vitest/ui`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `msw`

4. **Configure `package.json` Scripts:**

   - `"dev": "vite"`

   - `"build": "tsc -b && vite build"`

   - `"typecheck": "tsc --noEmit"`

   - `"lint": "eslint ."`

   - `"test": "vitest run"`

---

## Step 2: Warm Editorial Paper Design System `apps/web/src/index.css`)

Configure Tailwind CSS v4 using CSS-first `@import "tailwindcss";` and `@theme inline` (no legacy `tailwind.config.js`). Load Google Fonts `Fraunces` for target vocabulary display headers + `Inter` for clean UI copy) in `index.html`.

```css

@import "tailwindcss";

@theme inline {

  --color-background: var(--background);

  --color-foreground: var(--foreground);

  --color-card: var(--card);

  --color-card-foreground: var(--card-foreground);

  --color-popover: var(--popover);

  --color-popover-foreground: var(--popover-foreground);

  --color-primary: var(--primary);

  --color-primary-foreground: var(--primary-foreground);

  --color-secondary: var(--secondary);

  --color-secondary-foreground: var(--secondary-foreground);

  --color-muted: var(--muted);

  --color-muted-foreground: var(--muted-foreground);

  --color-accent: var(--accent);

  --color-accent-foreground: var(--accent-foreground);

  --color-destructive: var(--destructive);

  --color-border: var(--border);

  --color-input: var(--input);

  --color-ring: var(--ring);

  --radius-lg: var(--radius);

  --radius-md: calc(var(--radius) - 2px);

  --radius-sm: calc(var(--radius) - 4px);

  --font-sans: "Inter", ui-sans-serif, system-ui, sans-serif;

  --font-display: "Fraunces", Georgia, serif;

}

/* Warm Editorial Paper — Light Mode */

:root {

  --radius: 0.875rem;

  --background: oklch(0.985 0.008 85);      /* Warm cream paper */

  --foreground: oklch(0.21 0.015 60);       /* Deep espresso ink */

  --card: oklch(1 0 0);                     /* Crisp off-white card */

  --card-foreground: oklch(0.21 0.015 60);

  --popover: oklch(1 0 0);

  --popover-foreground: oklch(0.21 0.015 60);

  --primary: oklch(0.58 0.16 38);           /* Terracotta primary action */

  --primary-foreground: oklch(0.99 0.005 85);

  --secondary: oklch(0.94 0.014 80);        /* Warm sand pill */

  --secondary-foreground: oklch(0.28 0.02 60);

  --muted: oklch(0.95 0.01 82);

  --muted-foreground: oklch(0.48 0.018 65);

  --accent: oklch(0.93 0.025 75);

  --accent-foreground: oklch(0.24 0.02 60);

  --destructive: oklch(0.56 0.2 25);

  --border: oklch(0.89 0.014 78);           /* Subtle warm stone border */

  --input: oklch(0.89 0.014 78);

  --ring: oklch(0.58 0.16 38);

}

/* Warm Editorial Paper — Dark Mode */

.dark {

  --background: oklch(0.17 0.012 65);       /* Deep espresso charcoal */

  --foreground: oklch(0.95 0.008 85);

  --card: oklch(0.21 0.014 65);

  --card-foreground: oklch(0.95 0.008 85);

  --popover: oklch(0.21 0.014 65);

  --popover-foreground: oklch(0.95 0.008 85);

  --primary: oklch(0.68 0.15 40);           /* Softened terracotta */

  --primary-foreground: oklch(0.16 0.01 65);

  --secondary: oklch(0.26 0.015 65);

  --secondary-foreground: oklch(0.92 0.01 85);

  --muted: oklch(0.25 0.014 65);

  --muted-foreground: oklch(0.68 0.015 75);

  --accent: oklch(0.28 0.02 60);

  --accent-foreground: oklch(0.95 0.008 85);

  --destructive: oklch(0.62 0.19 25);

  --border: oklch(0.30 0.015 65);

  --input: oklch(0.30 0.015 65);

  --ring: oklch(0.68 0.15 40);

}

```

---

## Step 3: Shared UI Primitives, Icon Registry & Mobile Shell

1. *`shadcn/ui` Setup `src/components/ui/`):**

   - Initialize `components.json` `new-york` style, CSS variables enabled, `@/lib/utils` `cn` helper) and install `button`, `card`, `badge`, `tabs`, `skeleton`.

2. **Permissive Icon Wrapper `src/components/ui/AppIcon.tsx`):**

   - Wrap `@iconify/react` with a TypeScript union + runtime regex guard allowing ONLY zero-attribution permissive prefixes `lucide:*`, `tabler:*`, `fluent-emoji-flat:*`, `noto:*`, `phosphor:*`), falling back to `lucide:sparkles`.

3. **Centralized HTTP Request Sheet `src/lib/http/request.ts` & `errors.ts`):**

   - Implement typed `request<TResponse>()` with exponential backoff retries on transient `4084295xx`, immediate failure on `4xx`, `AbortSignal.timeout(15_000)`, and RFC 7807 `ApiRequestError` normalization.

4. **Mobile-First `AppShell` `src/components/layout/AppShell.tsx`):**

   - Use `min-h-dvh`, `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` padding, sticky top header with light/dark theme toggle `44x44px` tap target), and `max-w-5xl` responsive container.

---

## Step 4: Placeholder Landing Screen & High-Signal Vitest Verification

1. **Placeholder Landing Page `src/domains/catalog/components/LandingPage.tsx`):**

   - Mobile-first `375px` baseline) layout rendering:

     - **Modules Section:** `Cooking & Kitchen Essentials` `A2` badge, `fluent-emoji-flat:shallow-pan-of-food`) + `Travel & Transit` `Coming Soon`).

     - **Browse by Object Type Grid `grid-cols-2 md:grid-cols-4`):** `Vocabulary`, `Recipes`, `Song Lyrics`, `Exercises` using `lucide:`* icons.

2. **Vitest Setup & Behavioral Tests `vitest.config.ts`):**

   - Configure `jsdom` environment and `@testing-library/jest-dom` setup file `src/test/setup.ts`).

   - Add two high-signal tests (zero snapshots, zero property tests):

     - `src/lib/http/request.test.ts`: verifies retry backoff on `503`, immediate throw on `422` `ProblemDetail`, and timeout handling.

     - `src/domains/catalog/components/LandingPage.test.tsx`: verifies modules and all four object type groups render with accessible `44px+` interactive targets.

3. **Quality Gates:**

   - `npm run typecheck`, `npm run lint`, and `npm run test` must all pass with zero warnings/errors.