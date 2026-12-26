import { lazy, Suspense, useEffect, useRef } from "react";
import {
  ClerkProvider,
  SignIn,
  SignUp,
  Show,
  useAuth,
  useClerk,
} from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { shadcn } from "@clerk/themes";
import {
  Link,
  Switch,
  Route,
  useLocation,
  Router as WouterRouter,
  Redirect,
} from "wouter";
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

import { LandingPage } from "@/pages/landing";
import { PageSkeleton } from "@/components/page-skeleton";
import { ShellBoundary } from "@/components/shell-skeleton";
import NotFound from "@/pages/not-found";
import { titleFor } from "@/lib/page-title";
import { DemoLink, DemoWriteNotice } from "@/components/demo-mode";

// The signed-in app is split from the landing: a first-time visitor downloads
// the landing alone, and the app's pages load when they are opened.
const AppLayout = lazy(() =>
  import("@/components/layout").then((m) => ({ default: m.AppLayout })),
);
const DashboardPage = lazy(() =>
  import("@/pages/dashboard").then((m) => ({ default: m.DashboardPage })),
);
const JobsPage = lazy(() =>
  import("@/pages/jobs").then((m) => ({ default: m.JobsPage })),
);
const ApplicationsPage = lazy(() =>
  import("@/pages/applications").then((m) => ({
    default: m.ApplicationsPage,
  })),
);
const ProfilePage = lazy(() =>
  import("@/pages/profile").then((m) => ({ default: m.ProfilePage })),
);
const SettingsPage = lazy(() =>
  import("@/pages/settings").then((m) => ({ default: m.SettingsPage })),
);
const WelcomePage = lazy(() =>
  import("@/pages/welcome").then((m) => ({ default: m.WelcomePage })),
);
const PrivacyPage = lazy(() =>
  import("@/pages/privacy").then((m) => ({ default: m.PrivacyPage })),
);
const DemoPage = lazy(() =>
  import("@/pages/demo").then((m) => ({ default: m.DemoPage })),
);
const ToolsCapturePage = lazy(() =>
  import("@/pages/tools-capture").then((m) => ({
    default: m.ToolsCapturePage,
  })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

if (!clerkPubKey) {
  throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY in .env file");
}

/**
 * Why a Clerk publishable key is not well-formed, or null if it is.
 *
 * The key is `pk_test_` / `pk_live_` followed by base64 of the Clerk frontend
 * API host with a trailing "$". Clerk decodes it to work out where to load
 * clerk-js from, so a corrupted key does not fail loudly — it produces an empty
 * host and a request to "https:///npm/@clerk/clerk-js@6/dist/clerk.browser.js".
 */
function describeKeyProblem(key: string): string | null {
  if (!/^pk_(test|live)_/.test(key)) {
    return 'it does not start with "pk_test_" or "pk_live_"';
  }

  const encoded = key.slice(key.indexOf("_", 3) + 1);
  if (encoded.length === 0) return "it has no payload after the prefix";

  let decoded: string;
  try {
    decoded = atob(encoded);
  } catch {
    return "the part after the prefix is not valid base64";
  }

  if (!decoded.endsWith("$")) {
    return `it decodes to "${decoded}", which is not a Clerk frontend API host (a valid one ends with "$")`;
  }

  const host = decoded.slice(0, -1);
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) {
    return `it decodes to "${host}", which is not a valid hostname`;
  }

  return null;
}

// A console error, never a throw. This runs at module scope on every page load,
// so a wrong check here must not be able to white-screen the app — which is
// what makes it safe wherever it ends up running.
//
// ON WHETHER THIS SHIPS. `import.meta.env.DEV` is inlined at build time, so the
// block is dead-code eliminated when NODE_ENV resolves to production during the
// build. Measured 2026-09-14: it IS stripped under `NODE_ENV=production vite
// build`, and it is NOT stripped by a plain local `vite build`, because the
// monorepo-root .env sets `NODE_ENV=development` and vite.config.ts points
// envDir at that file. Do not "fix" that by setting NODE_ENV=production as a
// build-time variable on Render — CLAUDE.md forbids it, because pnpm then skips
// devDependencies and the build fails with `vite: not found`. If this block
// does ship, the cost is a few hundred bytes and a console line that only
// appears when the key is genuinely malformed, which is a useful diagnostic in
// any environment.
//
// WHAT IT CATCHES. The guard above only rejects an absent key. A malformed but
// truthy one sails past it, and the only symptom is a blank page plus a
// 30-second timeout on `window.Clerk.loaded` — with nothing in the error
// pointing at the key. That cost a long debugging session when a hand-edit to
// .env lost a newline and glued `PORT=8080` onto the end of
// VITE_CLERK_PUBLISHABLE_KEY. Ten seconds of validation here would have named
// the cause immediately.
if (import.meta.env.DEV) {
  const rawKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
  // The env var, not the derived `clerkPubKey`: the env var is the thing that
  // gets hand-edited, and `publishableKeyFromHost` legitimately derives a
  // different key on proxy/satellite hosts.
  const problem = rawKey ? describeKeyProblem(rawKey) : null;

  if (problem) {
    console.error(
      `[CareerRadar] VITE_CLERK_PUBLISHABLE_KEY looks malformed: ${problem}\n` +
        `  Value length: ${rawKey.length} characters.\n` +
        "  Clerk will fail to load and the app will render nothing.\n" +
        "  Check the root .env for a lost newline — an adjacent variable glued " +
        "onto the end of this one is the usual cause.\n" +
        "  Also check your shell: an exported VITE_CLERK_PUBLISHABLE_KEY " +
        "overrides the file for Vite, so repairing .env alone may change nothing.",
    );
  }
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
    // Continue with Google first and largest, above the email form.
    socialButtonsPlacement: "top" as const,
    socialButtonsVariant: "blockButton" as const,
    // The instance runs on Clerk development keys until the app has a domain
    // of its own (Clerk production keys need one; *.onrender.com cannot be
    // used). The orange "Development mode" label told every visitor so.
    unsafe_disableDevelopmentModeWarnings: true,
  },
  // Colours come from the shadcn theme, which reads the CSS tokens in
  // index.css, so the sign-in card follows light and dark mode with the rest
  // of the app. Only shape and layout are set here.
  // The landing's shape and type: Geist, the 14px card on the off-white
  // canvas with the landing's shadow, the ink pill as the primary action.
  variables: {
    fontFamily: "Geist, 'Geist Fallback', ui-sans-serif, system-ui, sans-serif",
    borderRadius: "0.625rem",
    colorPrimary: "var(--action)",
    colorTextOnPrimaryBackground: "var(--action-foreground)",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox:
      "w-[420px] max-w-full rounded-[14px]! border border-border! shadow-[var(--card-shadow)]!",
    logoBox: "flex justify-center mb-4",
    // logo.svg draws in currentColor, which an <img> resolves to black.
    logoImage: "h-10 w-auto dark:invert",
    headerTitle: "text-[20px] font-medium tracking-[-0.015em]",
    headerSubtitle: "text-[14px] text-muted-foreground",
    formButtonPrimary:
      "h-11 rounded-full! bg-action! text-action-foreground! shadow-none! hover:bg-action/85! active:scale-[0.98] transition-[background-color,scale] duration-150",
    // The most prominent control: full width, 44px, an ink hairline.
    socialButtonsBlockButton:
      "h-11 rounded-full! border-foreground/70! text-[15px] font-medium transition-[background-color,scale] duration-150 active:scale-[0.98]",
    footerActionLink: "text-primary font-medium",
    main: "w-full",
  },
};

/**
 * Wakes the API and its database while someone signs in or up. The API's
 * host sleeps when idle (docs/DEPLOY.md); without this the first screen
 * after sign-up, which is the first to need the API, would wait for it.
 * Fire and forget: nothing waits on the answer.
 */
function useWakeApi() {
  useEffect(() => {
    void fetch(`${basePath}/api/health`, { cache: "no-store" }).catch(
      () => undefined,
    );
  }, []);
}

function SignInPage() {
  useWakeApi();
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4 selection:bg-primary/20">
      <div className="flex w-full flex-col items-center gap-5">
        <SignIn
          routing="path"
          path={`${basePath}/sign-in`}
          signUpUrl={`${basePath}/sign-up`}
        />
        <DemoLink className="text-[14px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" />
      </div>
    </div>
  );
}

function SignUpPage() {
  useWakeApi();
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4 selection:bg-primary/20">
      <div className="flex w-full flex-col items-center gap-5">
        <SignUp
          routing="path"
          path={`${basePath}/sign-up`}
          signInUrl={`${basePath}/sign-in`}
        />
        <DemoLink className="text-[14px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" />
        <Link
          href="/privacy"
          className="text-[14px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          What happens to your details
        </Link>
      </div>
    </div>
  );
}

/**
 * The landing paints at once, without waiting for Clerk's script: waiting
 * held a first-time visitor on a blank page until clerk-js had loaded. A
 * signed-in visitor is sent to the dashboard as soon as Clerk knows.
 */
function HomeRedirect() {
  const { isLoaded, isSignedIn } = useAuth();
  if (isLoaded && isSignedIn) return <Redirect to="/dashboard" />;
  return <LandingPage />;
}

function ProtectedRoute({
  component: Component,
}: {
  component: React.ComponentType;
}) {
  return (
    <>
      <Show when="signed-in">
        {/* The shell's own code loads once, behind a skeleton of the
            shell; after that a page's code loads inside it, behind a
            skeleton of the page, so the screen never blanks. */}
        <ShellBoundary>
          <AppLayout>
            <Suspense fallback={<PageSkeleton />}>
              <Component />
            </Suspense>
          </AppLayout>
        </ShellBoundary>
      </Show>
      <Show when="signed-out">
        <Redirect to="/sign-in" />
      </Show>
    </>
  );
}

/** Signed in, without the app shell: the onboarding step stands alone. */
function BareProtectedRoute({
  component: Component,
}: {
  component: React.ComponentType;
}) {
  return (
    <>
      <Show when="signed-in">
        <Suspense fallback={null}>
          <Component />
        </Suspense>
      </Show>
      <Show when="signed-out">
        <Redirect to="/sign-in" />
      </Show>
    </>
  );
}

function DocumentTitle() {
  const [location] = useLocation();
  useEffect(() => {
    document.title = titleFor(location);
  }, [location]);
  return null;
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const queryClient = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (
        prevUserIdRef.current !== undefined &&
        prevUserIdRef.current !== userId
      ) {
        queryClient.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, queryClient]);

  return null;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      // A new account answers one question, then sees its ten.
      signUpFallbackRedirectUrl={`${basePath}/welcome`}
      signInFallbackRedirectUrl={`${basePath}/dashboard`}
      localization={{
        signIn: {
          start: {
            title: "Welcome back to CareerRadar",
            subtitle: "Ten roles worth applying to, every morning.",
          },
        },
        signUp: {
          start: {
            title: "Join CareerRadar",
            subtitle: "Ten roles worth applying to, every morning.",
          },
        },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <DemoWriteNotice />
        <DocumentTitle />
        <Switch>
          <Route path="/" component={HomeRedirect} />
          <Route path="/sign-in/*?" component={SignInPage} />
          <Route path="/sign-up/*?" component={SignUpPage} />
          <Route path="/demo">
            <Suspense fallback={null}>
              <DemoPage />
            </Suspense>
          </Route>
          <Route path="/privacy">
            <Suspense fallback={null}>
              <PrivacyPage />
            </Suspense>
          </Route>
          <Route path="/welcome">
            <BareProtectedRoute component={WelcomePage} />
          </Route>
          <Route path="/dashboard">
            <ProtectedRoute component={DashboardPage} />
          </Route>
          <Route path="/jobs">
            <ProtectedRoute component={JobsPage} />
          </Route>
          <Route path="/applications">
            <ProtectedRoute component={ApplicationsPage} />
          </Route>
          <Route path="/profile">
            <ProtectedRoute component={ProfilePage} />
          </Route>
          <Route path="/settings">
            <ProtectedRoute component={SettingsPage} />
          </Route>
          <Route path="/tools/capture">
            <ProtectedRoute component={ToolsCapturePage} />
          </Route>
          <Route component={NotFound} />
        </Switch>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  // Light until the visitor picks otherwise; the choice is theirs and is
  // kept on this device (localStorage "theme"), landing and app alike.
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
      <TooltipProvider>
        <WouterRouter base={basePath}>
          <ClerkProviderWithRoutes />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </ThemeProvider>
  );
}

export default App;
