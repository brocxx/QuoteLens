import { motion, MotionConfig, useReducedMotion } from "framer-motion";
import { lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { KeyboardShortcuts } from "./components/KeyboardShortcuts";
import { AppShell } from "./components/layout/AppShell";
import { Button } from "./components/ui/Button";
import { Card } from "./components/ui/Card";
import { Skeleton } from "./components/ui/Skeleton";
import { ToastProvider } from "./components/ui/Toast";
import { CaseProvider } from "./state/CaseContext";
import { ThemeProvider } from "./state/ThemeContext";

const LandingPage = lazy(() =>
  import("./pages/LandingPage").then((m) => ({ default: m.LandingPage })),
);
const IntakePage = lazy(() =>
  import("./pages/IntakePage").then((m) => ({ default: m.IntakePage })),
);
const VerifyPage = lazy(() =>
  import("./pages/VerifyPage").then((m) => ({ default: m.VerifyPage })),
);
const DecisionPage = lazy(() =>
  import("./pages/DecisionPage").then((m) => ({ default: m.DecisionPage })),
);
const CasesPage = lazy(() =>
  import("./pages/CasesPage").then((m) => ({ default: m.CasesPage })),
);
const StyleguidePage = lazy(() =>
  import("./pages/StyleguidePage").then((m) => ({ default: m.StyleguidePage })),
);

function RouteFallback() {
  return (
    <Card className="space-y-3">
      <Skeleton className="h-7 w-1/3" />
      <Skeleton className="h-24 w-full" />
    </Card>
  );
}

function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <Card padding="lg" className="max-w-xl mx-auto text-center space-y-4">
      <h1 className="text-[28px] font-semibold">Page not found</h1>
      <p className="text-[15px] text-[var(--muted)]">The requested page does not exist.</p>
      <Button onClick={() => navigate("/")}>Back home</Button>
    </Card>
  );
}

function PageTransition({ children }: { children: ReactNode }) {
  const location = useLocation();
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      key={location.pathname}
      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}

function AppRoutes() {
  return (
    <AppShell>
      <Suspense fallback={<RouteFallback />}>
        <PageTransition>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/new" element={<IntakePage />} />
            <Route path="/case/:id/verify" element={<VerifyPage />} />
            <Route path="/case/:id" element={<DecisionPage />} />
            <Route path="/cases" element={<CasesPage />} />
            <Route path="/dev/styleguide" element={<StyleguidePage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </PageTransition>
      </Suspense>
    </AppShell>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <CaseProvider>
        <MotionConfig reducedMotion="user">
          <ToastProvider>
            <BrowserRouter>
              <KeyboardShortcuts />
              <AppRoutes />
            </BrowserRouter>
          </ToastProvider>
        </MotionConfig>
      </CaseProvider>
    </ThemeProvider>
  );
}

export default App;
