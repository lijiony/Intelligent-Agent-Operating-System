import {
  BarChart3,
  Clock3,
  FileText,
  KeyRound,
  Settings,
  SlidersHorizontal,
} from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import AnalyticsPage from "@/pages/AnalyticsPage";
import ConfigPage from "@/pages/ConfigPage";
import CronPage from "@/pages/CronPage";
import EnvPage from "@/pages/EnvPage";
import LogsPage from "@/pages/LogsPage";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";

const SETTINGS_TABS = [
  { key: "config", icon: SlidersHorizontal },
  { key: "keys", icon: KeyRound },
  { key: "logs", icon: FileText },
  { key: "cron", icon: Clock3 },
  { key: "analytics", icon: BarChart3 },
] as const;

export default function SettingsPage() {
  const { t } = useI18n();

  return (
    <Tabs defaultValue="config" className="gap-5">
      {(active, setActive) => (
        <>
          <Card className="overflow-hidden">
            <CardHeader className="border-b-0 pb-2">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-background/20 px-3 py-1 text-[11px] tracking-[0.16em] text-muted-foreground">
                    <Settings className="h-3.5 w-3.5" />
                    {t.app.nav.settings}
                  </div>

                  <div className="space-y-3">
                    <CardTitle className="text-base tracking-[0.05em] sm:text-lg">
                      {t.settings.title}
                    </CardTitle>
                    <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
                      {t.settings.subtitle}
                    </p>
                  </div>
                </div>

                <div className="grid min-w-[14rem] gap-2 sm:grid-cols-2">
                  <div className="settings-stat-card">
                    <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      {t.settings.workspaceCount}
                    </div>
                    <div className="mt-2 font-expanded text-xl tracking-[0.08em]">
                      {SETTINGS_TABS.length}
                    </div>
                  </div>
                  <div className="settings-stat-card">
                    <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      {t.settings.activeWorkspace}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <Badge variant="success">{(t.settings.tabs as Record<string, string>)[active] ?? active}</Badge>
                    </div>
                  </div>
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-3">
              <TabsList className="settings-tab-grid !grid !h-auto !w-full !border-b-0">
                {SETTINGS_TABS.map(({ key, icon: Icon }) => (
                  <TabsTrigger
                    key={key}
                    value={key}
                    active={active === key}
                    onClick={() => setActive(key)}
                    className={cn(
                      "settings-tab-trigger min-h-[5.25rem] w-full items-start justify-start rounded-[1.25rem] border px-4 py-3 text-left after:hidden",
                      "whitespace-normal normal-case tracking-[0.03em] leading-5",
                      active === key
                        ? "border-foreground/25 bg-foreground/10 text-foreground shadow-[0_28px_80px_-48px_rgba(255,230,203,0.7)]"
                        : "border-border/70 bg-background/20 text-muted-foreground hover:border-border hover:bg-foreground/5 hover:text-foreground",
                    )}
                  >
                    <span className="flex w-full items-start gap-3">
                      <span
                        className={cn(
                          "mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border",
                          active === key
                            ? "border-foreground/20 bg-foreground/12 text-foreground"
                            : "border-border/70 bg-background/35 text-muted-foreground",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>

                      <span className="min-w-0 space-y-1">
                        <span className="block text-sm font-medium">
                          {(t.settings.tabs as Record<string, string>)[key] ?? key}
                        </span>
                        <span className="block text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                          {active === key ? t.settings.currentWorkspace : t.settings.switchWorkspace}
                        </span>
                      </span>
                    </span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </CardContent>
          </Card>

          <div className="settings-panel-stack">
            {active === "config" && <ConfigPage />}
            {active === "keys" && <EnvPage />}
            {active === "logs" && <LogsPage />}
            {active === "cron" && <CronPage />}
            {active === "analytics" && <AnalyticsPage />}
          </div>
        </>
      )}
    </Tabs>
  );
}
