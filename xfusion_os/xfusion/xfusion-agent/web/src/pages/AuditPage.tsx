import { useCallback, useEffect, useState } from "react";
import { Download, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { AuditLogItem, AuditLogsResponse } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n";

export default function AuditPage() {
  const { t } = useI18n();
  const [search, setSearch] = useState("");
  const [data, setData] = useState<AuditLogsResponse | null>(null);
  const [selected, setSelected] = useState<AuditLogItem | null>(null);

  const load = useCallback(() => {
    api
      .getAuditLogs({ page: 1, pageSize: 50, search })
      .then((resp) => {
        setData(resp);
        setSelected((current) => current ?? resp.items[0] ?? null);
      })
      .catch(() => {});
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>{t.audit.title}</CardTitle>
            <div className="flex items-center gap-2">
              <a
                className="inline-flex h-8 items-center gap-2 border border-border px-3 text-[0.65rem] tracking-[0.1em] uppercase"
                href={api.getAuditExportUrl("json", { search })}
                target="_blank"
                rel="noreferrer"
              >
                <Download className="h-3.5 w-3.5" />
                JSON
              </a>
              <a
                className="inline-flex h-8 items-center gap-2 border border-border px-3 text-[0.65rem] tracking-[0.1em] uppercase"
                href={api.getAuditExportUrl("csv", { search })}
                target="_blank"
                rel="noreferrer"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </a>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder={t.audit.search}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <Button variant="outline" onClick={load}>
              {t.common.refresh}
            </Button>
          </div>

          <div className="space-y-2">
            {data.items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelected(item)}
                className={`w-full border p-3 text-left transition-colors ${
                  selected?.id === item.id
                    ? "border-foreground/30 bg-foreground/5"
                    : "border-border hover:bg-foreground/5"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-mono-ui text-sm">
                      {String(item.input?.command || item.operation_type)}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {item.timestamp}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{item.result}</Badge>
                    <Badge
                      variant={
                        item.risk_level === "fatal"
                          ? "destructive"
                          : item.risk_level === "high"
                            ? "secondary"
                            : "outline"
                      }
                    >
                      {item.risk_level}
                    </Badge>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="h-fit">
        <CardHeader>
          <CardTitle>{t.audit.details}</CardTitle>
        </CardHeader>
        <CardContent>
          {!selected && <div className="text-sm text-muted-foreground">{t.audit.empty}</div>}
          {selected && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">{selected.operation_type}</Badge>
                <Badge variant="outline">{selected.result}</Badge>
                <Badge variant="outline">{selected.risk_level}</Badge>
              </div>
              <div className="text-xs text-muted-foreground">{selected.timestamp}</div>
              <pre className="overflow-x-auto border border-border bg-background/30 p-3 font-courier text-xs whitespace-pre-wrap">
                {JSON.stringify(selected, null, 2)}
              </pre>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
