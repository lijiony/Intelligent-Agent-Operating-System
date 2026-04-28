import { useEffect, useState } from "react";
import { Shield, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";
import type {
  SecurityDecision,
  SecurityRule,
  SecurityRulesResponse,
  SecurityStatsResponse,
} from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n";

const EMPTY_RULE: SecurityRule = {
  id: "",
  category: "",
  risk: "medium",
  description: "",
  mutating: true,
  enabled: true,
  patterns: [],
};

export default function SecurityPage() {
  const { t } = useI18n();
  const [stats, setStats] = useState<SecurityStatsResponse | null>(null);
  const [decisions, setDecisions] = useState<SecurityDecision[]>([]);
  const [rules, setRules] = useState<SecurityRulesResponse | null>(null);
  const [drafts, setDrafts] = useState<Record<string, SecurityRule>>({});
  const [newRule, setNewRule] = useState<SecurityRule>(EMPTY_RULE);

  const load = () => {
    api.getSecurityStats().then(setStats).catch(() => {});
    api.getSecurityDecisions(20).then((resp) => setDecisions(resp.items)).catch(() => {});
    api.getSecurityRules().then((resp) => {
      setRules(resp);
      setDrafts(
        Object.fromEntries(resp.rules.map((rule) => [rule.id, { ...rule }])),
      );
    }).catch(() => {});
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, []);

  if (!stats || !rules) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const saveRule = async (rule: SecurityRule) => {
    await api.updateSecurityRule(rule.id, rule);
    load();
  };

  const createRule = async () => {
    if (!newRule.category.trim() || newRule.patterns.length === 0) return;
    await api.createSecurityRule({
      ...newRule,
      id: newRule.category.trim(),
      category: newRule.category.trim(),
    });
    setNewRule(EMPTY_RULE);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader><CardTitle>{t.security.totalDecisions}</CardTitle></CardHeader>
          <CardContent className="font-mondwest text-2xl">{stats.total_decisions}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t.security.pending}</CardTitle></CardHeader>
          <CardContent className="font-mondwest text-2xl">{stats.pending_decisions}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t.security.rules}</CardTitle></CardHeader>
          <CardContent className="font-mondwest text-2xl">{stats.rule_count}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t.security.protectedPaths}</CardTitle></CardHeader>
          <CardContent className="font-mondwest text-2xl">{stats.protected_path_count}</CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>{t.security.recentDecisions}</CardTitle>
              <ShieldAlert className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {decisions.map((decision) => (
              <div key={decision.id} className="border border-border/70 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="font-mono-ui text-sm">{decision.command || t.security.noCommand}</div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{decision.action || "n/a"}</Badge>
                    <Badge
                      variant={
                        decision.risk_level === "fatal"
                          ? "destructive"
                          : decision.risk_level === "high"
                            ? "secondary"
                            : "outline"
                      }
                    >
                      {decision.risk_level || "low"}
                    </Badge>
                  </div>
                </div>
                <div className="mt-2 text-xs text-muted-foreground">
                  {decision.explanation}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>{t.security.createRule}</CardTitle>
              <Shield className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              placeholder={t.security.ruleName}
              value={newRule.category}
              onChange={(event) => setNewRule((current) => ({ ...current, category: event.target.value }))}
            />
            <Input
              placeholder={t.security.ruleDescription}
              value={newRule.description}
              onChange={(event) => setNewRule((current) => ({ ...current, description: event.target.value }))}
            />
            <textarea
              className="min-h-24 w-full border border-border bg-background/40 p-3 font-courier text-sm"
              placeholder={t.security.patternsPlaceholder}
              value={newRule.patterns.join("\n")}
              onChange={(event) =>
                setNewRule((current) => ({
                  ...current,
                  patterns: event.target.value
                    .split("\n")
                    .map((value) => value.trim())
                    .filter(Boolean),
                }))
              }
            />
            <div className="flex items-center justify-between text-sm">
              <span>{t.security.enabled}</span>
              <Switch
                checked={newRule.enabled}
                onCheckedChange={(enabled) => setNewRule((current) => ({ ...current, enabled }))}
              />
            </div>
            <Button className="w-full" onClick={createRule}>
              {t.security.saveRule}
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t.security.rules}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {rules.rules.map((rule) => {
            const draft = drafts[rule.id] ?? rule;
            return (
              <div key={rule.id} className="border border-border/70 p-3">
                <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr_auto]">
                  <div className="space-y-2">
                    <Input
                      value={draft.category}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [rule.id]: { ...draft, category: event.target.value, id: rule.id },
                        }))
                      }
                    />
                    <Input
                      value={draft.description}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [rule.id]: { ...draft, description: event.target.value, id: rule.id },
                        }))
                      }
                    />
                    <textarea
                      className="min-h-24 w-full border border-border bg-background/40 p-3 font-courier text-sm"
                      value={draft.patterns.join("\n")}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [rule.id]: {
                            ...draft,
                            id: rule.id,
                            patterns: event.target.value.split("\n").map((value) => value.trim()).filter(Boolean),
                          },
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span>{t.security.risk}</span>
                      <Badge variant="outline">{draft.risk}</Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>{t.security.enabled}</span>
                      <Switch
                        checked={draft.enabled}
                        onCheckedChange={(enabled) =>
                          setDrafts((current) => ({
                            ...current,
                            [rule.id]: { ...draft, enabled, id: rule.id },
                          }))
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <span>{t.security.mutating}</span>
                      <Switch
                        checked={draft.mutating}
                        onCheckedChange={(mutating) =>
                          setDrafts((current) => ({
                            ...current,
                            [rule.id]: { ...draft, mutating, id: rule.id },
                          }))
                        }
                      />
                    </div>
                  </div>

                  <Button size="sm" onClick={() => saveRule(draft)}>
                    {t.security.saveRule}
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
