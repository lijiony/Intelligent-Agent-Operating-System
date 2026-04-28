import { useEffect, useMemo, useState } from "react";
import { Play, Pause, Plus, RefreshCw, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { TaskRecord, TaskTemplate } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";

function statusVariant(status: string): "success" | "secondary" | "outline" | "destructive" {
  switch (status) {
    case "COMPLETED":
      return "success";
    case "FAILED":
      return "destructive";
    case "RUNNING":
      return "secondary";
    default:
      return "outline";
  }
}

export default function TasksPage() {
  const { t } = useI18n();
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const load = () => {
    api
      .getTasks()
      .then((resp) => {
        setTasks(resp.items);
        setTemplates(resp.templates);
        setSelectedTaskId((current) => current ?? resp.items[0]?.task_id ?? null);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 3000);
    return () => window.clearInterval(timer);
  }, []);

  const selectedTask = useMemo(
    () => tasks.find((task) => task.task_id === selectedTaskId) ?? tasks[0] ?? null,
    [selectedTaskId, tasks],
  );

  const runAction = async (taskId: string, action: "run" | "pause" | "delete") => {
    setBusyTaskId(taskId);
    try {
      if (action === "run") await api.runTask(taskId);
      if (action === "pause") await api.pauseTask(taskId);
      if (action === "delete") await api.deleteTaskRecord(taskId);
      load();
    } finally {
      setBusyTaskId(null);
    }
  };

  const createFromTemplate = async (template: TaskTemplate) => {
    setBusyTaskId(template.id);
    try {
      const created = await api.createTask({ template_name: template.id });
      await api.runTask(created.task_id);
      setSelectedTaskId(created.task_id);
      load();
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>{t.tasks.title}</CardTitle>
              <Button variant="outline" size="sm" onClick={load}>
                <RefreshCw className="h-3.5 w-3.5" />
                {t.common.refresh}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 lg:grid-cols-2">
            {templates.map((template) => (
              <Card key={template.id} className="border-border/70 bg-background/30">
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-expanded text-sm uppercase tracking-[0.08em]">
                        {template.name}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {template.step_count} {t.tasks.steps}
                      </div>
                    </div>
                    <Badge variant="secondary">{template.step_count}</Badge>
                  </div>
                  <Button
                    size="sm"
                    className="w-full"
                    onClick={() => createFromTemplate(template)}
                    disabled={busyTaskId === template.id}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t.tasks.createAndRun}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>{t.tasks.queue}</CardTitle>
              <Badge variant="secondary">{tasks.length}</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {tasks.length === 0 && (
              <div className="text-sm text-muted-foreground">{t.tasks.empty}</div>
            )}
            {tasks.map((task) => (
              <button
                key={task.task_id}
                type="button"
                onClick={() => setSelectedTaskId(task.task_id)}
                className={`w-full border p-3 text-left transition-colors ${
                  selectedTask?.task_id === task.task_id
                    ? "border-foreground/30 bg-foreground/5"
                    : "border-border hover:bg-foreground/5"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-mondwest text-sm uppercase tracking-[0.08em]">
                      {task.task_name}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {task.completed_steps}/{task.total_steps} {t.tasks.steps}
                    </div>
                  </div>
                  <Badge variant={statusVariant(task.status)}>{task.status}</Badge>
                </div>
              </button>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="h-fit">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>{t.tasks.details}</CardTitle>
            {selectedTask && (
              <Badge variant={statusVariant(selectedTask.status)}>{selectedTask.status}</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {!selectedTask && (
            <div className="text-sm text-muted-foreground">{t.tasks.empty}</div>
          )}
          {selectedTask && (
            <>
              <div className="space-y-2">
                <div className="font-expanded text-sm uppercase tracking-[0.08em]">
                  {selectedTask.task_name}
                </div>
                <div className="text-xs text-muted-foreground">
                  {t.tasks.progress}: {selectedTask.progress_percent.toFixed(0)}%
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => runAction(selectedTask.task_id, "run")}
                  disabled={busyTaskId === selectedTask.task_id}
                >
                  <Play className="h-3.5 w-3.5" />
                  {t.tasks.run}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => runAction(selectedTask.task_id, "pause")}
                  disabled={busyTaskId === selectedTask.task_id}
                >
                  <Pause className="h-3.5 w-3.5" />
                  {t.tasks.pause}
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => runAction(selectedTask.task_id, "delete")}
                  disabled={busyTaskId === selectedTask.task_id}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t.common.delete}
                </Button>
              </div>

              <div className="space-y-2">
                {selectedTask.steps.map((step) => (
                  <div key={step.id} className="border border-border/70 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-mondwest text-xs uppercase tracking-[0.08em]">
                          {step.name}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {step.description || step.command}
                        </div>
                      </div>
                      <Badge variant={statusVariant(step.status)}>{step.status}</Badge>
                    </div>
                    <div className="mt-2 font-mono-ui text-[11px] text-muted-foreground">
                      {step.command}
                    </div>
                    {step.error && (
                      <div className="mt-2 text-xs text-destructive">{step.error}</div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
