import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Clock3, MessageSquare, Plus, Send, Square } from "lucide-react";
import { api } from "@/lib/api";
import type { SessionInfo, SessionMessage } from "@/lib/api";
import { Markdown } from "@/components/Markdown";
import { Toast } from "@/components/Toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectOption } from "@/components/ui/select";
import { useToast } from "@/hooks/useToast";
import { useI18n } from "@/i18n";
import { cn, timeAgo } from "@/lib/utils";

function createSessionId(): string {
  return `web-${crypto.randomUUID()}`;
}

function extractDelta(payload: string): string {
  try {
    const parsed = JSON.parse(payload) as {
      choices?: Array<{
        delta?: { content?: string };
        message?: { content?: string };
      }>;
    };
    return parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content ?? "";
  } catch {
    return "";
  }
}

async function readErrorMessage(response: Response): Promise<string> {
  const text = await response.text().catch(() => response.statusText);
  if (!text) return response.statusText;
  try {
    const parsed = JSON.parse(text) as {
      detail?: string;
      error?: { message?: string };
    };
    return parsed.detail ?? parsed.error?.message ?? text;
  } catch {
    return text;
  }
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

function ChatBubble({ message }: { message: SessionMessage }) {
  const { t } = useI18n();
  const toolCallNames =
    message.tool_calls?.map((toolCall) => toolCall.function.name).filter((name) => !!name) ?? [];

  const roleStyle = (() => {
    switch (message.role) {
      case "user":
        return {
          label: t.sessions.roles.user,
          shell: "border-foreground/20 bg-foreground/10",
          labelClassName: "text-foreground",
        };
      case "assistant":
        return {
          label: t.sessions.roles.assistant,
          shell: "border-border/70 bg-background/25",
          labelClassName: "text-emerald-200",
        };
      case "tool":
        return {
          label: message.tool_name ? `${t.sessions.roles.tool}: ${message.tool_name}` : t.sessions.roles.tool,
          shell: "border-warning/25 bg-warning/8",
          labelClassName: "text-warning",
        };
      default:
        return {
          label: t.sessions.roles.system,
          shell: "border-border/60 bg-secondary/55",
          labelClassName: "text-muted-foreground",
        };
    }
  })();

  return (
    <article className={cn("rounded-[1.25rem] border p-4", roleStyle.shell)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className={cn("text-[10px] uppercase tracking-[0.16em]", roleStyle.labelClassName)}>
          {roleStyle.label}
        </div>
        {message.timestamp && (
          <div className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            {timeAgo(message.timestamp)}
          </div>
        )}
      </div>

      {message.content ? (
        <Markdown content={message.content} />
      ) : toolCallNames.length > 0 ? null : (
        <div className="text-sm text-muted-foreground">{t.chat.streaming}</div>
      )}

      {toolCallNames.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {toolCallNames.map((name) => (
            <Badge key={`${message.timestamp ?? "tool"}-${name}`} variant="warning">
              {name}
            </Badge>
          ))}
        </div>
      )}
    </article>
  );
}

export default function ChatPage() {
  const { t } = useI18n();
  const [messages, setMessages] = useState<SessionMessage[]>([]);
  const [input, setInput] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [recentSessions, setRecentSessions] = useState<SessionInfo[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [savingModel, setSavingModel] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState(() => createSessionId());
  const abortRef = useRef<AbortController | null>(null);
  const sessionIdRef = useRef(activeSessionId);
  const { toast, showToast } = useToast();

  const refreshRecentSessions = async () => {
    try {
      const response = await api.getSessions(10, 0);
      setRecentSessions(response.sessions);
    } catch {
      // ignore sidebar refresh failures
    }
  };

  useEffect(() => {
    let active = true;

    Promise.allSettled([api.getConfig(), api.getChatModels(), api.getSessions(10, 0)]).then(
      ([configResult, modelsResult, sessionsResult]) => {
        if (!active) return;

        const configuredModel =
          configResult.status === "fulfilled" && typeof configResult.value.model === "string"
            ? configResult.value.model.trim()
            : "";
        const discoveredModels =
          modelsResult.status === "fulfilled"
            ? (modelsResult.value.data ?? modelsResult.value.models ?? [])
                .map((item) => item.id)
                .filter((item) => !!item)
            : [];

        const nextModels = Array.from(
          new Set([configuredModel, ...discoveredModels].filter((item): item is string => !!item)),
        );
        const fallbackModel = configuredModel || nextModels[0] || "xfusion-os-agent";

        setModels(nextModels.length > 0 ? nextModels : [fallbackModel]);
        setModel(fallbackModel);

        if (sessionsResult.status === "fulfilled") {
          setRecentSessions(sessionsResult.value.sessions);
        }
      },
    );

    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, []);

  const currentSession = recentSessions.find((session) => session.id === activeSessionId) ?? null;

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const startNewChat = () => {
    if (streaming) return;
    const nextSessionId = createSessionId();
    sessionIdRef.current = nextSessionId;
    setActiveSessionId(nextSessionId);
    setMessages([]);
    setInput("");
  };

  const loadSession = async (session: SessionInfo) => {
    if (streaming) return;
    setLoadingHistory(true);
    try {
      const response = await api.getSessionMessages(session.id);
      sessionIdRef.current = session.id;
      setActiveSessionId(session.id);
      setMessages(response.messages);
      setInput("");
    } catch (error) {
      showToast(
        `${t.sessions.loadFailed}: ${error instanceof Error ? error.message : "unknown error"}`,
        "error",
      );
    } finally {
      setLoadingHistory(false);
    }
  };

  const selectModel = async (nextModel: string) => {
    if (!nextModel || nextModel === model || savingModel || streaming) {
      return;
    }

    const previousModel = model;
    setModel(nextModel);
    setSavingModel(true);

    try {
      const config = await api.getConfig();
      await api.saveConfig({ ...config, model: nextModel });
      showToast(t.chat.modelSynced, "success");
    } catch (error) {
      setModel(previousModel);
      showToast(
        `${t.chat.modelSyncFailed}: ${error instanceof Error ? error.message : "unknown error"}`,
        "error",
      );
    } finally {
      setSavingModel(false);
    }
  };

  const sendMessage = async () => {
    const content = input.trim();
    if (!content || streaming || !model || savingModel || loadingHistory) return;

    const userMessage: SessionMessage = { role: "user", content };
    const assistantPlaceholder: SessionMessage = { role: "assistant", content: "" };
    setMessages((current) => [...current, userMessage, assistantPlaceholder]);
    setInput("");
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const headers = new Headers({ "Content-Type": "application/json" });
      const token = window.__HERMES_SESSION_TOKEN__;
      if (token) headers.set("Authorization", `Bearer ${token}`);

      const response = await fetch("/api/chat/completions", {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content }],
          stream: true,
          session_id: sessionIdRef.current,
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error(await readErrorMessage(response));
      }

      const returnedSessionId =
        response.headers.get("X-XFusion-Session-Id")?.trim() ||
        response.headers.get("X-Hermes-Session-Id")?.trim();
      if (returnedSessionId) {
        sessionIdRef.current = returnedSessionId;
        setActiveSessionId(returnedSessionId);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          const delta = extractDelta(payload);
          if (!delta) continue;
          setMessages((current) => {
            const next = [...current];
            const last = next[next.length - 1];
            if (last?.role === "assistant") {
              next[next.length - 1] = { ...last, content: `${last.content ?? ""}${delta}` };
            }
            return next;
          });
        }
      }
    } catch (error) {
      setMessages((current) => {
        const next = [...current];
        const last = next[next.length - 1];
        if (last?.role === "assistant" && !(last.content ?? "").trim()) {
          next[next.length - 1] = {
            ...last,
            content: `${t.chat.failed}: ${error instanceof Error ? error.message : "unknown error"}`,
          };
        }
        return next;
      });
    } finally {
      abortRef.current = null;
      setStreaming(false);
      void refreshRecentSessions();
    }
  };

  const handleComposerKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter") return;
    if (event.shiftKey) return;
    if ((event.nativeEvent as KeyboardEvent).isComposing) return;

    event.preventDefault();
    void sendMessage();
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage();
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <Card className="min-h-[74vh]">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-2">
              <CardTitle>{t.chat.title}</CardTitle>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="outline">{currentSession ? t.chat.continueSession : t.chat.newChat}</Badge>
                <span>{currentSession ? getSourceLabel(currentSession.source, t) : t.sessions.sources.apiServer}</span>
                {currentSession && <span>{timeAgo(currentSession.last_active)}</span>}
              </div>
            </div>

            <div className="text-right text-xs text-muted-foreground">
              <div className="break-all font-mono-ui">{model || "xfusion-os-agent"}</div>
              <div>{savingModel ? t.chat.modelSyncing : streaming ? t.chat.streaming : t.chat.ready}</div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex h-full flex-col gap-4">
          <div className="min-h-[26rem] flex-1 overflow-y-auto rounded-[1.35rem] border border-border/60 bg-background/20 p-4">
            {loadingHistory ? (
              <div className="flex h-full min-h-[18rem] items-center justify-center text-sm text-muted-foreground">
                {t.chat.loadingHistory}
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-full min-h-[18rem] flex-col items-center justify-center gap-3 rounded-[1.25rem] border border-dashed border-border/70 px-6 text-center">
                <MessageSquare className="h-8 w-8 text-muted-foreground" />
                <div className="max-w-xl space-y-2">
                  <p className="text-sm text-foreground">{t.chat.empty}</p>
                  <p className="text-xs leading-5 text-muted-foreground">{t.chat.historyEmpty}</p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((message, index) => (
                  <ChatBubble key={`${message.role}-${message.timestamp ?? index}-${index}`} message={message} />
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="rounded-[1.5rem] border border-border/70 bg-background/35 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
          >
            <textarea
              className="min-h-32 w-full resize-y rounded-[1.1rem] border border-border/70 bg-background/50 p-4 font-courier text-sm leading-6 outline-none transition-colors focus:border-foreground/35"
              placeholder={t.chat.placeholder}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleComposerKeyDown}
              disabled={streaming || loadingHistory}
            />

            <div className="mt-3 flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
              <div className="space-y-1 text-xs text-muted-foreground">
                <div>{t.chat.composerHint}</div>
                <div>{savingModel ? t.chat.modelSyncing : streaming ? t.chat.streaming : t.chat.ready}</div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={startNewChat}
                  disabled={streaming || loadingHistory}
                  className="h-11 min-w-[9rem] justify-center"
                >
                  <Plus className="h-4 w-4" />
                  {t.chat.newChat}
                </Button>

                {streaming ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={stop}
                    className="h-11 min-w-[9rem] justify-center"
                  >
                    <Square className="h-4 w-4" />
                    {t.chat.stop}
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    className="h-11 min-w-[10rem] justify-center text-[0.72rem]"
                    disabled={!input.trim() || !model || savingModel || loadingHistory}
                  >
                    <Send className="h-4 w-4" />
                    {t.chat.send}
                  </Button>
                )}
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid h-fit gap-4 xl:sticky xl:top-4">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CardTitle>{t.sessions.recent}</CardTitle>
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

          <CardContent className="space-y-3">
            {recentSessions.length === 0 ? (
              <div className="rounded-[1.2rem] border border-dashed border-border/70 p-4 text-sm text-muted-foreground">
                {t.chat.historyEmpty}
              </div>
            ) : (
              <div className="max-h-[24rem] space-y-2 overflow-y-auto pr-1">
                {recentSessions.map((session) => {
                  const isActive = session.id === activeSessionId;
                  return (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => void loadSession(session)}
                      disabled={streaming || loadingHistory}
                      className={cn(
                        "w-full rounded-[1.2rem] border p-3 text-left transition-all",
                        isActive
                          ? "border-foreground/30 bg-foreground/8 shadow-[0_22px_60px_-40px_rgba(255,230,203,0.75)]"
                          : "border-border/70 bg-background/20 hover:border-border hover:bg-foreground/5",
                        (streaming || loadingHistory) && "cursor-not-allowed opacity-70",
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm text-foreground">
                            {getSessionTitle(session, t)}
                          </div>
                          <div className="mt-1 truncate text-xs text-muted-foreground">
                            {session.preview || t.sessions.noMessages}
                          </div>
                        </div>
                        {session.is_active && <Badge variant="success">{t.common.live}</Badge>}
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                        <span>{getSourceLabel(session.source, t)}</span>
                        <span>{timeAgo(session.last_active)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>{t.chat.models}</CardTitle>
              <MessageSquare className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-1.5">
              <div className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                {t.chat.quickSelect}
              </div>
              <Select
                value={model}
                onValueChange={(value) => void selectModel(value)}
                disabled={savingModel || streaming}
              >
                {models.map((item) => (
                  <SelectOption key={item} value={item}>
                    {item}
                  </SelectOption>
                ))}
              </Select>
            </div>

            <div className="rounded-[1.1rem] border border-border/70 bg-background/25 p-3">
              <div className="mb-1 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                {t.chat.currentModel}
              </div>
              <div className="break-all font-mono-ui text-sm">{model || "xfusion-os-agent"}</div>
            </div>

            <div className="grid gap-1.5">
              <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                <span>{t.chat.scrollList}</span>
                <span>{models.length}</span>
              </div>
              <div className="max-h-[20rem] space-y-2 overflow-y-auto pr-1">
                {models.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => void selectModel(item)}
                    disabled={savingModel || streaming}
                    className={cn(
                      "w-full rounded-[1.1rem] border p-3 text-left text-sm transition-colors",
                      item === model
                        ? "border-foreground/30 bg-foreground/8"
                        : "border-border/70 bg-background/15 hover:bg-foreground/5",
                      (savingModel || streaming) && "cursor-not-allowed opacity-70",
                    )}
                    title={item}
                  >
                    <div className="truncate font-mono-ui">{item}</div>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Toast toast={toast} />
    </div>
  );
}
