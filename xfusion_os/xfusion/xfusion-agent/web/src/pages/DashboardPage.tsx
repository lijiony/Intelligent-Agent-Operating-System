import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Clock3,
  Cpu,
  HardDrive,
  MemoryStick,
  Network,
  Radio,
  Server,
  Shield,
} from "lucide-react";
import { api } from "@/lib/api";
import type {
  OsInfoResponse,
  OsMetricsResponse,
  ProcessInfo,
  SessionInfo,
  ServiceInfo,
  StatusResponse,
  TaskRecord,
} from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/i18n";
import { cn, timeAgo } from "@/lib/utils";

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let current = value;
  let index = 0;
  while (current >= 1024 && index < units.length - 1) {
    current /= 1024;
    index += 1;
  }
  return `${current.toFixed(current >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatRate(value: number): string {
  return `${formatBytes(value)}/s`;
}

function Sparkline({
  values,
  stroke = "#ffe6cb",
  glow = "rgba(255, 230, 203, 0.3)",
}: {
  values: number[];
  stroke?: string;
  glow?: string;
}) {
  const chartId = useId().replace(/:/g, "");

  if (values.length < 2) {
    return (
      <div className="monitor-surface metric-grid flex h-32 w-full items-center justify-center">
        <div className="h-px w-2/3 bg-border/70" />
      </div>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const chartHeight = 100;
  const chartWidth = 100;
  const topPadding = 12;
  const bottomPadding = 12;
  const plotHeight = chartHeight - topPadding - bottomPadding;
  const points = values.map((value, index) => {
    const x = (index / Math.max(values.length - 1, 1)) * chartWidth;
    const y = topPadding + (1 - (value - min) / range) * plotHeight;
    return { x, y };
  });
  const pointsAttr = points.map((point) => `${point.x},${point.y}`).join(" ");
  const areaAttr = `0,${chartHeight} ${pointsAttr} ${chartWidth},${chartHeight}`;
  const lastPoint = points[points.length - 1];
  const previousPoint = points[points.length - 2] ?? lastPoint;

  return (
    <div className="monitor-surface metric-grid relative h-32 w-full overflow-hidden">
      <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="h-full w-full overflow-visible">
        <defs>
          <linearGradient id={`${chartId}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.4" />
            <stop offset="65%" stopColor={stroke} stopOpacity="0.1" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0" />
          </linearGradient>
          <filter id={`${chartId}-glow`} x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="0" stdDeviation="2.8" floodColor={glow} floodOpacity="0.7" />
          </filter>
        </defs>

        {[20, 40, 60, 80].map((y) => (
          <line
            key={y}
            x1="0"
            y1={y}
            x2={chartWidth}
            y2={y}
            stroke="currentColor"
            strokeOpacity="0.08"
            strokeDasharray="2 4"
          />
        ))}

        <polygon points={areaAttr} fill={`url(#${chartId}-fill)`} />
        <polyline
          fill="none"
          stroke={stroke}
          strokeWidth="3"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={pointsAttr}
          vectorEffect="non-scaling-stroke"
          filter={`url(#${chartId}-glow)`}
        />
        <line
          x1={lastPoint.x}
          y1={lastPoint.y}
          x2={lastPoint.x}
          y2={chartHeight}
          stroke={stroke}
          strokeOpacity="0.18"
          strokeDasharray="2 3"
        />
        <circle cx={previousPoint.x} cy={previousPoint.y} r="1.2" fill={stroke} opacity="0.45" />
        <circle cx={lastPoint.x} cy={lastPoint.y} r="2.3" fill={stroke} />
        <circle className="chart-pulse-ring" cx={lastPoint.x} cy={lastPoint.y} r="2.3" fill={stroke} />
      </svg>
    </div>
  );
}

interface MetricTone {
  fill: string;
  glow: string;
  chipClassName: string;
  valueClassName: string;
}

function MetricCard({
  title,
  value,
  detail,
  icon: Icon,
  values,
  tone,
}: {
  title: string;
  value: string;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
  values: number[];
  tone: MetricTone;
}) {
  const last = values[values.length - 1] ?? 0;
  const previous = values[values.length - 2] ?? last;
  const delta = last - previous;
  const isUp = delta >= 0;
  const TrendIcon = isUp ? ArrowUpRight : ArrowDownRight;
  const deltaText = `${delta > 0 ? "+" : ""}${delta.toFixed(Math.abs(delta) >= 10 ? 0 : 1)}`;

  return (
    <Card className="group min-h-[17rem]">
      <CardHeader className="border-b-0 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              <span
                className="h-2.5 w-2.5 rounded-full shadow-[0_0_16px_currentColor]"
                style={{ backgroundColor: tone.fill, color: tone.fill }}
              />
              <span>{title}</span>
            </div>
            <div className={cn("font-expanded text-4xl tracking-[0.08em]", tone.valueClassName)}>
              {value}
            </div>
          </div>

          <div className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] uppercase tracking-[0.16em]", tone.chipClassName)}>
            <Icon className="h-3.5 w-3.5" />
            <TrendIcon className="h-3.5 w-3.5" />
          </div>
        </div>

        <div className="flex items-end justify-between gap-4">
          <div className="max-w-[16rem] text-xs leading-5 text-muted-foreground">{detail}</div>
          <div className={cn("text-xs tracking-[0.18em]", delta === 0 ? "text-muted-foreground" : tone.valueClassName)}>
            {deltaText}
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <Sparkline values={values} stroke={tone.fill} glow={tone.glow} />
      </CardContent>
    </Card>
  );
}

function getSourceLabel(source: string | null | undefined, t: ReturnType<typeof useI18n>["t"]): string {
  switch (source) {
    case "cli":
      return t.sessions.sources.cli;
    case "api_server":
      return t.sessions.sources.apiServer;
    case "telegram":
      return t.sessions.sources.telegram;
    case "discord":
      return t.sessions.sources.discord;
    case "slack":
      return t.sessions.sources.slack;
    case "whatsapp":
      return t.sessions.sources.whatsapp;
    case "cron":
      return t.sessions.sources.cron;
    default:
      return source ?? t.sessions.sources.local;
  }
}

function getSessionTitle(session: SessionInfo, t: ReturnType<typeof useI18n>["t"]): string {
  if (session.title && session.title !== "Untitled") {
    return session.title;
  }
  if (session.preview) {
    return session.preview.slice(0, 72);
  }
  return t.sessions.untitledSession;
}

export default function DashboardPage() {
  const { t } = useI18n();
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [info, setInfo] = useState<OsInfoResponse | null>(null);
  const [metrics, setMetrics] = useState<OsMetricsResponse | null>(null);
  const [history, setHistory] = useState<OsMetricsResponse[]>([]);
  const [processes, setProcesses] = useState<ProcessInfo[]>([]);
  const [recentSessions, setRecentSessions] = useState<SessionInfo[]>([]);
  const [services, setServices] = useState<ServiceInfo[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const historyRef = useRef<OsMetricsResponse[]>([]);

  useEffect(() => {
    const loadStatic = () => {
      api.getStatus().then(setStatus).catch(() => {});
      api.getOsInfo().then(setInfo).catch(() => {});
      api.getSessions(6).then((resp) => setRecentSessions(resp.sessions)).catch(() => {});
      api.getOsMetricHistory(60)
        .then((resp) => {
          historyRef.current = resp.items;
          setHistory(resp.items);
          if (resp.items.length > 0) {
            setMetrics((current) => current ?? resp.items[resp.items.length - 1]);
          }
        })
        .catch(() => {});
      api.getProcesses(8).then((resp) => setProcesses(resp.items)).catch(() => {});
      api.getServices(8).then((resp) => setServices(resp.items)).catch(() => {});
      api.getTasks().then((resp) => setTasks(resp.items)).catch(() => {});
    };

    loadStatic();
    const refreshTimer = window.setInterval(loadStatic, 10000);

    const token = window.__HERMES_SESSION_TOKEN__;
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!token) return;
      socket = new WebSocket(
        `${protocol}://${window.location.host}/ws/os/metrics?token=${encodeURIComponent(token)}`,
      );
      socket.onmessage = (event) => {
        const sample = JSON.parse(event.data) as OsMetricsResponse;
        setMetrics(sample);
        const next = [...historyRef.current, sample].slice(-60);
        historyRef.current = next;
        setHistory(next);
      };
      socket.onclose = () => {
        reconnectTimer = window.setTimeout(connect, 2500);
      };
    };

    connect();

    return () => {
      window.clearInterval(refreshTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, []);

  const cpuHistory = useMemo(
    () => history.map((sample) => sample.cpu.percent),
    [history],
  );
  const memoryHistory = useMemo(
    () => history.map((sample) => sample.memory.percent),
    [history],
  );
  const diskHistory = useMemo(
    () => history.map((sample) => sample.disk.percent),
    [history],
  );
  const networkHistory = useMemo(
    () => history.map((sample) => sample.network.rx_rate + sample.network.tx_rate),
    [history],
  );

  const taskSummary = useMemo(() => {
    return {
      running: tasks.filter((task) => task.status === "RUNNING").length,
      paused: tasks.filter((task) => task.status === "PAUSED").length,
      completed: tasks.filter((task) => task.status === "COMPLETED").length,
    };
  }, [tasks]);

  const metricTones = useMemo(
    () => ({
      cpu: {
        fill: "#5eead4",
        glow: "rgba(94, 234, 212, 0.45)",
        chipClassName: "border-teal-400/25 bg-teal-500/10 text-teal-200",
        valueClassName: "text-teal-100",
      },
      memory: {
        fill: "#fbbf24",
        glow: "rgba(251, 191, 36, 0.42)",
        chipClassName: "border-amber-400/25 bg-amber-500/10 text-amber-100",
        valueClassName: "text-amber-50",
      },
      disk: {
        fill: "#fb7185",
        glow: "rgba(251, 113, 133, 0.4)",
        chipClassName: "border-rose-400/25 bg-rose-500/10 text-rose-100",
        valueClassName: "text-rose-50",
      },
      network: {
        fill: "#60a5fa",
        glow: "rgba(96, 165, 250, 0.42)",
        chipClassName: "border-sky-400/25 bg-sky-500/10 text-sky-100",
        valueClassName: "text-sky-50",
      },
    }),
    [],
  );

  if (!status || !info || !metrics) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="dashboard-hero overflow-hidden">
        <CardContent className="grid gap-6 p-6 lg:grid-cols-[1.85fr_1fr]">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{t.dashboard.v2Tag}</Badge>
              <Badge
                variant={status.gateway_running ? "success" : "outline"}
                className="gap-1.5"
              >
                <Radio className="h-3 w-3" />
                {status.gateway_running ? t.status.running : t.status.stopped}
              </Badge>
              <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-background/20 px-3 py-1 text-[11px] tracking-[0.18em] text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.7)]" />
                {t.common.live}
              </div>
            </div>

            <div>
              <h1 className="font-expanded text-3xl tracking-[0.08em] uppercase sm:text-4xl">
                {t.dashboard.title}
              </h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">
                {t.dashboard.subtitle}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="monitor-surface p-4">
                <div className="text-[11px] tracking-[0.18em] text-muted-foreground">{t.dashboard.host}</div>
                <div className="mt-2 font-expanded text-lg tracking-[0.08em]">{info.hostname}</div>
              </div>
              <div className="monitor-surface p-4">
                <div className="text-[11px] tracking-[0.18em] text-muted-foreground">{t.dashboard.sessions}</div>
                <div className="mt-2 font-expanded text-lg tracking-[0.08em]">{status.total_sessions ?? recentSessions.length}</div>
              </div>
              <div className="monitor-surface p-4">
                <div className="text-[11px] tracking-[0.18em] text-muted-foreground">{t.dashboard.liveSessions}</div>
                <div className="mt-2 font-expanded text-lg tracking-[0.08em]">{status.active_sessions}</div>
              </div>
              <div className="monitor-surface p-4">
                <div className="text-[11px] tracking-[0.18em] text-muted-foreground">{t.dashboard.uptime}</div>
                <div className="mt-2 font-expanded text-lg tracking-[0.08em]">
                  {Math.round(metrics.uptime_seconds / 60)} min
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-3 text-xs text-muted-foreground sm:grid-cols-2">
            <div className="monitor-surface p-4">
              <div className="text-[10px] uppercase tracking-[0.12em]">{t.dashboard.system}</div>
              <div className="mt-2 text-sm text-foreground">
                {info.distro.name} {info.distro.version}
              </div>
            </div>
            <div className="monitor-surface p-4">
              <div className="text-[10px] uppercase tracking-[0.12em]">{t.dashboard.kernel}</div>
              <div className="mt-2 text-sm text-foreground">{info.kernel}</div>
            </div>
            <div className="monitor-surface p-4">
              <div className="text-[10px] uppercase tracking-[0.12em]">{t.dashboard.packageManager}</div>
              <div className="mt-2 text-sm text-foreground">{info.distro.package_manager}</div>
            </div>
            <div className="monitor-surface p-4">
              <div className="text-[10px] uppercase tracking-[0.12em]">{t.dashboard.serviceManager}</div>
              <div className="mt-2 text-sm text-foreground">{info.distro.service_manager}</div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-4 md:grid-cols-2">
        <MetricCard
          title={t.dashboard.cpu}
          value={`${metrics.cpu.percent.toFixed(1)}%`}
          detail={`${metrics.cpu.cores} ${t.dashboard.cores} · load ${metrics.cpu.load1.toFixed(2)}`}
          icon={Cpu}
          values={cpuHistory}
          tone={metricTones.cpu}
        />
        <MetricCard
          title={t.dashboard.memory}
          value={`${metrics.memory.percent.toFixed(1)}%`}
          detail={`${formatBytes(metrics.memory.used)} / ${formatBytes(metrics.memory.total)}`}
          icon={MemoryStick}
          values={memoryHistory}
          tone={metricTones.memory}
        />
        <MetricCard
          title={t.dashboard.disk}
          value={`${metrics.disk.percent.toFixed(1)}%`}
          detail={`${formatBytes(metrics.disk.used)} / ${formatBytes(metrics.disk.total)}`}
          icon={HardDrive}
          values={diskHistory}
          tone={metricTones.disk}
        />
        <MetricCard
          title={t.dashboard.network}
          value={formatRate(metrics.network.rx_rate + metrics.network.tx_rate)}
          detail={`${t.dashboard.rx}: ${formatRate(metrics.network.rx_rate)} · ${t.dashboard.tx}: ${formatRate(metrics.network.tx_rate)}`}
          icon={Network}
          values={networkHistory}
          tone={metricTones.network}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>{t.dashboard.processes}</CardTitle>
              <Badge variant="secondary">{metrics.process_count}</Badge>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                <tr>
                  <th className="pb-2">{t.dashboard.name}</th>
                  <th className="pb-2">PID</th>
                  <th className="pb-2">CPU</th>
                  <th className="pb-2">MEM</th>
                </tr>
              </thead>
              <tbody>
                {processes.map((process) => (
                  <tr key={process.pid} className="border-t border-border/50 transition-colors hover:bg-foreground/5">
                    <td className="py-3 font-mono-ui">{process.name}</td>
                    <td className="py-2 text-muted-foreground">{process.pid}</td>
                    <td className="py-2">{process.cpu_percent.toFixed(1)}%</td>
                    <td className="py-2">{process.memory_percent.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{t.dashboard.tasks}</CardTitle>
                <Activity className="h-4 w-4 text-muted-foreground" />
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <div className="monitor-surface flex items-center justify-between p-3">
                <span>{t.dashboard.runningTasks}</span>
                <Badge variant={taskSummary.running > 0 ? "success" : "outline"}>
                  {taskSummary.running}
                </Badge>
              </div>
              <div className="monitor-surface flex items-center justify-between p-3">
                <span>{t.dashboard.pausedTasks}</span>
                <Badge variant="outline">{taskSummary.paused}</Badge>
              </div>
              <div className="monitor-surface flex items-center justify-between p-3">
                <span>{t.dashboard.completedTasks}</span>
                <Badge variant="secondary">{taskSummary.completed}</Badge>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{t.dashboard.services}</CardTitle>
                <Server className="h-4 w-4 text-muted-foreground" />
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {services.map((service) => (
                <div key={service.name} className="monitor-surface flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <div className="truncate font-mono-ui">{service.name}</div>
                    <div className="text-xs text-muted-foreground">{service.description}</div>
                  </div>
                  <Badge variant={service.active === "active" ? "success" : "outline"}>
                    {service.active}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{t.dashboard.agentHealth}</CardTitle>
                <Shield className="h-4 w-4 text-muted-foreground" />
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="monitor-surface flex items-center justify-between p-3">
                <span>{t.dashboard.gateway}</span>
                <Badge variant={status.gateway_running ? "success" : "outline"}>
                  {status.gateway_running ? t.status.running : t.status.stopped}
                </Badge>
              </div>
              <div className="monitor-surface flex items-center justify-between p-3">
                <span>{t.dashboard.sessions}</span>
                <Badge variant="secondary">{status.total_sessions ?? recentSessions.length}</Badge>
              </div>
              <div className="monitor-surface flex items-center justify-between p-3">
                <span>{t.dashboard.liveSessions}</span>
                <Badge variant="secondary">{status.active_sessions}</Badge>
              </div>
              <div className="monitor-surface flex items-center justify-between p-3">
                <span>{t.dashboard.uptime}</span>
                <span className="text-muted-foreground">
                  {Math.round(metrics.uptime_seconds / 60)} min
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CardTitle>{t.dashboard.recentSessions}</CardTitle>
                  <Clock3 className="h-4 w-4 text-muted-foreground" />
                </div>
                <Link
                  to="/sessions"
                  className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground transition-colors hover:text-foreground"
                >
                  {t.sessions.openHistory}
                </Link>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {recentSessions.length === 0 ? (
                <div className="monitor-surface p-4 text-muted-foreground">
                  {t.dashboard.noRecentSessions}
                </div>
              ) : (
                recentSessions.map((session) => (
                  <div key={session.id} className="monitor-surface flex items-start justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <div className="truncate font-mono-ui">{getSessionTitle(session, t)}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {getSourceLabel(session.source, t)} · {timeAgo(session.last_active)}
                      </div>
                    </div>
                    {session.is_active && <Badge variant="success">{t.common.live}</Badge>}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
