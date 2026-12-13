import { Moon, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { useTheme } from "../../state/ThemeContext";
import { Button } from "../ui/Button";
import { TrustBar } from "./TrustBar";

export function AppShell({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)]">
      <header className="sticky top-0 z-40 glass-nav">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link
              to="/"
              className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)] no-underline flex items-center gap-2"
            >
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--accent)]"
              />
              QuoteLens
            </Link>
            <nav aria-label="Primary" className="hidden sm:flex items-center gap-1">
              <NavLink
                to="/new"
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-[10px] text-[14px] font-medium transition-colors ${
                    isActive
                      ? "bg-[var(--surface-2)] text-[var(--ink)]"
                      : "text-[var(--muted)] hover:text-[var(--ink)]"
                  }`
                }
              >
                Compare
              </NavLink>
              <NavLink
                to="/cases"
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-[10px] text-[14px] font-medium transition-colors ${
                    isActive
                      ? "bg-[var(--surface-2)] text-[var(--ink)]"
                      : "text-[var(--muted)] hover:text-[var(--ink)]"
                  }`
                }
              >
                My comparisons
              </NavLink>
              <NavLink
                to="/styleguide"
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-[10px] text-[14px] font-medium transition-colors ${
                    isActive
                      ? "bg-[var(--surface-2)] text-[var(--ink)]"
                      : "text-[var(--muted)] hover:text-[var(--ink)]"
                  }`
                }
              >
                Styleguide
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              className="h-9 w-9 inline-flex items-center justify-center rounded-[10px] border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer transition-colors"
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <Link to="/new">
              <Button size="sm">Try the demo</Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1120px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {children}
      </main>

      <TrustBar />
    </div>
  );
}
