import { useEffect, useMemo } from "react";
import { Routes, Route, NavLink, Navigate, useLocation } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Clock,
  FileText,
  KeyRound,
  MessageSquare,
  Package,
  Settings,
  Puzzle,
  Sparkles,
  Terminal,
  Globe,
  Database,
  Shield,
  Wrench,
  Zap,
  Heart,
  Star,
  Code,
  Eye,
} from "lucide-react";
import { Cell, Grid, SelectionSwitcher, Typography } from "@nous-research/ui";
import { cn } from "@/lib/utils";
import { Backdrop } from "@/components/Backdrop";
import ChatPage from "@/pages/ChatPage";
import DashboardPage from "@/pages/DashboardPage";
import TasksPage from "@/pages/TasksPage";
import SecurityPage from "@/pages/SecurityPage";
import AuditPage from "@/pages/AuditPage";
import SettingsPage from "@/pages/SettingsPage";
import ConfigPage from "@/pages/ConfigPage";
import EnvPage from "@/pages/EnvPage";
import SessionsPage from "@/pages/SessionsPage";
import LogsPage from "@/pages/LogsPage";
import AnalyticsPage from "@/pages/AnalyticsPage";
import CronPage from "@/pages/CronPage";
import SkillsPage from "@/pages/SkillsPage";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { useI18n } from "@/i18n";
import { usePlugins } from "@/plugins";
import type { RegisteredPlugin } from "@/plugins";

const BUILTIN_NAV: NavItem[] = [
  {
    path: "/chat",
    labelKey: "chat",
    label: "Chat",
    icon: MessageSquare,
  },
  {
    path: "/sessions",
    labelKey: "sessions",
    label: "Sessions",
    icon: Clock,
  },
  {
    path: "/",
    labelKey: "dashboard",
    label: "Dashboard",
    icon: BarChart3,
  },
  { path: "/tasks", labelKey: "tasks", label: "Tasks", icon: Terminal },
  { path: "/security", labelKey: "security", label: "Security", icon: Shield },
  { path: "/skills", labelKey: "skills", label: "Skills", icon: Package },
  { path: "/audit", labelKey: "audit", label: "Audit", icon: FileText },
  { path: "/settings", labelKey: "settings", label: "Settings", icon: Settings },
];

// Plugins can reference any of these by name in their manifest — keeps bundle
// size sane vs. importing the full lucide-react set.
const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Activity,
  BarChart3,
  Clock,
  FileText,
  KeyRound,
  MessageSquare,
  Package,
  Settings,
  Puzzle,
  Sparkles,
  Terminal,
  Globe,
  Database,
  Shield,
  Wrench,
  Zap,
  Heart,
  Star,
  Code,
  Eye,
};

function resolveIcon(
  name: string,
): React.ComponentType<{ className?: string }> {
  return ICON_MAP[name] ?? Puzzle;
}

function buildNavItems(
  builtIn: NavItem[],
  plugins: RegisteredPlugin[],
): NavItem[] {
  const items = [...builtIn];

  for (const { manifest } of plugins) {
    const pluginItem: NavItem = {
      path: manifest.tab.path,
      label: manifest.label,
      icon: resolveIcon(manifest.icon),
    };

    const pos = manifest.tab.position ?? "end";
    if (pos === "end") {
      items.push(pluginItem);
    } else if (pos.startsWith("after:")) {
      const target = "/" + pos.slice(6);
      const idx = items.findIndex((i) => i.path === target);
      items.splice(idx >= 0 ? idx + 1 : items.length, 0, pluginItem);
    } else if (pos.startsWith("before:")) {
      const target = "/" + pos.slice(7);
      const idx = items.findIndex((i) => i.path === target);
      items.splice(idx >= 0 ? idx : items.length, 0, pluginItem);
    } else {
      items.push(pluginItem);
    }
  }

  return items;
}

export default function App() {
  const { t } = useI18n();
  const { plugins } = usePlugins();
  const location = useLocation();

  const navItems = useMemo(
    () => buildNavItems(BUILTIN_NAV, plugins),
    [plugins],
  );
  const navLabels = t.app.nav as Record<string, string>;
  const routeTitles = useMemo<Record<string, string>>(
    () => ({
      "/": navLabels.dashboard,
      "/chat": navLabels.chat,
      "/tasks": navLabels.tasks,
      "/security": navLabels.security,
      "/audit": navLabels.audit,
      "/settings": navLabels.settings,
      "/skills": navLabels.skills,
      "/sessions": navLabels.sessions,
      "/analytics": navLabels.analytics,
      "/logs": navLabels.logs,
      "/cron": navLabels.cron,
      "/config": navLabels.config,
      "/env": navLabels.env,
    }),
    [navLabels],
  );
  const pageTitle = useMemo(() => {
    const navMatch = navItems.find((item) => item.path === location.pathname);
    if (navMatch) {
      return navMatch.labelKey ? (navLabels[navMatch.labelKey] ?? navMatch.label) : navMatch.label;
    }
    return routeTitles[location.pathname] ?? t.app.webUi;
  }, [location.pathname, navItems, navLabels, routeTitles, t.app.webUi]);

  useEffect(() => {
    document.title = `${t.app.brand} | ${pageTitle}`;
  }, [pageTitle, t.app.brand]);

  return (
    <div className="app-shell text-midground font-mondwest bg-black min-h-screen flex flex-col uppercase antialiased overflow-x-hidden">
      <SelectionSwitcher />
      <Backdrop />

      <header
        className={cn(
          "fixed top-0 left-0 right-0 z-40",
          "border-b border-current/15",
          "bg-background-base/78 backdrop-blur-xl shadow-[0_18px_60px_-36px_rgba(0,0,0,0.95)]",
        )}
      >
        <div className="mx-auto flex h-12 max-w-[1600px]">
          <div className="min-w-0 flex-1 overflow-x-auto scrollbar-none">
            <Grid
              className="h-full !border-t-0 !border-b-0"
              style={{
                gridTemplateColumns: `auto repeat(${navItems.length}, auto)`,
              }}
            >
              <Cell className="flex items-center !p-0 !px-3 sm:!px-5">
                <Typography
                  className="font-bold text-[1.0625rem] sm:text-[1.125rem] leading-[0.95] tracking-[0.0525rem] text-midground"
                  style={{ mixBlendMode: "plus-lighter" }}
                >
                  {t.app.brand}
                </Typography>
              </Cell>

              {navItems.map(({ path, label, labelKey, icon: Icon }) => (
                <Cell key={path} className="relative !p-0">
                  <NavLink
                    to={path}
                    end={path === "/"}
                    className={({ isActive }) =>
                      cn(
                        "group relative mx-1 my-1 flex h-[calc(100%-0.5rem)] w-[calc(100%-0.5rem)] items-center gap-1.5 rounded-full border",
                        "px-2.5 sm:px-4 py-2",
                        "font-mondwest text-[0.65rem] sm:text-[0.8rem] tracking-[0.12em]",
                        "whitespace-nowrap transition-all duration-200 cursor-pointer",
                        "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-midground",
                        isActive
                          ? "border-border/70 bg-foreground/10 text-midground shadow-[0_12px_42px_-30px_rgba(255,230,203,0.85)]"
                          : "border-transparent opacity-60 hover:border-border/55 hover:bg-foreground/5 hover:opacity-100",
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="hidden sm:inline">
                          {labelKey
                            ? ((t.app.nav as Record<string, string>)[
                                labelKey
                              ] ?? label)
                            : label}
                        </span>

                        <span
                          aria-hidden
                          className="absolute inset-0 rounded-full bg-midground opacity-0 pointer-events-none transition-opacity duration-200 group-hover:opacity-5"
                        />

                        {isActive && (
                          <span
                            aria-hidden
                            className="absolute inset-x-5 bottom-0 h-px bg-midground/80"
                            style={{ mixBlendMode: "plus-lighter" }}
                          />
                        )}
                      </>
                    )}
                  </NavLink>
                </Cell>
              ))}
            </Grid>
          </div>

          <Grid className="h-full shrink-0 !border-t-0 !border-b-0">
            <Cell className="flex items-center gap-2 !p-0 !px-2 sm:!px-4">
              <ThemeSwitcher />
              <LanguageSwitcher />
              <Typography
                mondwest
                className="hidden sm:inline text-[0.7rem] tracking-[0.15em] opacity-50"
              >
                {t.app.webUi}
              </Typography>
            </Cell>
          </Grid>
        </div>
      </header>

      <main className="relative z-2 mx-auto w-full max-w-[1600px] flex-1 px-3 pt-16 pb-4 sm:px-6 sm:pt-20 sm:pb-8">
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/security" element={<SecurityPage />} />
          <Route path="/audit" element={<AuditPage />} />
          <Route path="/settings" element={<SettingsPage />} />

          <Route path="/sessions" element={<SessionsPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/logs" element={<LogsPage />} />
          <Route path="/cron" element={<CronPage />} />
          <Route path="/skills" element={<SkillsPage />} />
          <Route path="/config" element={<ConfigPage />} />
          <Route path="/env" element={<EnvPage />} />

          {plugins.map(({ manifest, component: PluginComponent }) => (
            <Route
              key={manifest.name}
              path={manifest.tab.path}
              element={<PluginComponent />}
            />
          ))}

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <footer className="relative z-2 border-t border-current/15 bg-background-base/55 backdrop-blur-md">
        <Grid className="mx-auto max-w-[1600px] !border-t-0 !border-b-0">
          <Cell className="flex items-center !px-3 sm:!px-6 !py-3">
            <Typography
              mondwest
              className="text-[0.7rem] sm:text-[0.8rem] tracking-[0.12em] opacity-60"
            >
              {t.app.footer.name}
            </Typography>
          </Cell>
          <Cell className="flex items-center justify-end !px-3 sm:!px-6 !py-3">
            <Typography
              mondwest
              className="text-[0.6rem] sm:text-[0.7rem] tracking-[0.15em] text-midground"
              style={{ mixBlendMode: "plus-lighter" }}
            >
              {t.app.footer.org}
            </Typography>
          </Cell>
        </Grid>
      </footer>
    </div>
  );
}

interface NavItem {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  labelKey?: string;
  path: string;
}
