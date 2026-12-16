import { AnimatePresence, motion } from "framer-motion";
import { Menu, Moon, Sun, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useTheme } from "../../state/ThemeContext";
import { Button } from "../ui/Button";
import { Container } from "./Container";
import { TrustBar } from "./TrustBar";

function QuoteLensMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="text-[var(--ink)] shrink-0"
    >
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="1.6" />
      <rect
        x="6.5"
        y="10.25"
        width="11"
        height="3.5"
        rx="1.75"
        fill="var(--accent)"
        fillOpacity="0.22"
        stroke="var(--accent)"
        strokeWidth="1.2"
      />
      <circle cx="10.5" cy="12" r="1.75" fill="var(--accent)" />
    </svg>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    // Hysteresis: shrinking the header (h-18 -> h-14) makes the page 16px
    // shorter, which near the bottom of a short page clamps scrollY back under
    // a single threshold and flips the header back, causing a jitter loop.
    // Separate enter/leave thresholds (gap > 16px) keep it stable.
    const onScroll = () =>
      setScrolled((prev) => (prev ? window.scrollY > 8 : window.scrollY > 64));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="relative min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)]">
      {/* Subtle instrument background texture */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 paper-grain" />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[520px] z-0 measurement-grid"
      />

      <header
        className={`sticky top-0 z-40 transition-all duration-200 ${
          scrolled ? "glass-nav" : "bg-transparent border-b border-transparent"
        }`}
      >
        <Container
          className={`flex items-center justify-between gap-4 transition-all duration-200 ${
            scrolled ? "h-14" : "h-18"
          }`}
        >
          <div className="flex items-center gap-8">
            <Link
              to="/"
              className="text-[17px] font-semibold tracking-[-0.02em] text-[var(--ink)] no-underline flex items-center gap-2.5"
            >
              <QuoteLensMark />
              <span>QuoteLens</span>
            </Link>

            <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
              <NavLink
                to="/new"
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-[8px] text-[14px] font-medium transition-colors no-underline ${
                    isActive
                      ? "bg-[var(--surface-sunken)] text-[var(--ink)]"
                      : "text-[var(--muted)] hover:text-[var(--ink)]"
                  }`
                }
              >
                Compare
              </NavLink>
              <NavLink
                to="/cases"
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-[8px] text-[14px] font-medium transition-colors no-underline ${
                    isActive
                      ? "bg-[var(--surface-sunken)] text-[var(--ink)]"
                      : "text-[var(--muted)] hover:text-[var(--ink)]"
                  }`
                }
              >
                My comparisons
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              className="h-9 w-9 inline-flex items-center justify-center rounded-[10px] border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-sunken)] cursor-pointer transition-colors shadow-[var(--shadow-sm)]"
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            <Button
              size="sm"
              className="hidden sm:inline-flex"
              onClick={() => navigate("/new", { viewTransition: true })}
            >
              Compare quotes
            </Button>

            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden h-9 w-9 inline-flex items-center justify-center rounded-[10px] border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </Container>
      </header>

      <AnimatePresence>
        {mobileOpen && (
          <div
            className="fixed inset-0 z-50 md:hidden flex justify-end"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile menu"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-black/30 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              className="relative z-10 w-72 bg-[var(--surface)] border-l border-[var(--hairline)] p-6 flex flex-col gap-6"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[16px]">QuoteLens</span>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileOpen(false)}
                  className="p-1.5 rounded-[8px] hover:bg-[var(--surface-sunken)] text-[var(--muted)] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex flex-col gap-2">
                <Link
                  to="/new"
                  className="px-3 py-2.5 rounded-[10px] text-[15px] font-medium text-[var(--ink)] hover:bg-[var(--surface-sunken)] no-underline"
                >
                  Compare
                </Link>
                <Link
                  to="/cases"
                  className="px-3 py-2.5 rounded-[10px] text-[15px] font-medium text-[var(--ink)] hover:bg-[var(--surface-sunken)] no-underline"
                >
                  My comparisons
                </Link>
              </nav>
              <Button
                className="w-full mt-auto"
                onClick={() => navigate("/new", { viewTransition: true })}
              >
                Compare quotes
              </Button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <main className="relative z-10 flex-1 py-8 sm:py-12">
        <Container>{children}</Container>
      </main>

      <div className="relative z-10">
        <TrustBar />
      </div>
    </div>
  );
}
