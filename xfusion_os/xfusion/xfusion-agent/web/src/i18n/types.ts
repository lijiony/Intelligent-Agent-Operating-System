export type Locale = "en" | "zh";

export interface Translations {
  // ── Common ──
  common: {
    save: string;
    saving: string;
    cancel: string;
    close: string;
    delete: string;
    refresh: string;
    retry: string;
    search: string;
    loading: string;
    create: string;
    creating: string;
    set: string;
    replace: string;
    clear: string;
    live: string;
    off: string;
    enabled: string;
    disabled: string;
    active: string;
    inactive: string;
    unknown: string;
    untitled: string;
    none: string;
    form: string;
    noResults: string;
    of: string;
    page: string;
    msgs: string;
    tools: string;
    match: string;
    other: string;
    configured: string;
    removed: string;
    failedToToggle: string;
    failedToRemove: string;
    failedToReveal: string;
    collapse: string;
    expand: string;
    general: string;
    messaging: string;
  };

  // ── App shell ──
  app: {
    brand: string;
    brandShort: string;
    webUi: string;
    footer: {
      name: string;
      org: string;
    };
    nav: {
      chat: string;
      dashboard: string;
      tasks: string;
      security: string;
      audit: string;
      settings: string;
      status: string;
      sessions: string;
      analytics: string;
      logs: string;
      cron: string;
      skills: string;
      config: string;
      env: string;
      keys: string;
    };
  };

  // ── Status page ──
  status: {
    agent: string;
    gateway: string;
    activeSessions: string;
    recentSessions: string;
    connectedPlatforms: string;
    running: string;
    starting: string;
    failed: string;
    stopped: string;
    connected: string;
    disconnected: string;
    error: string;
    notRunning: string;
    startFailed: string;
    pid: string;
    runningRemote: string;
    noneRunning: string;
    gatewayFailedToStart: string;
    lastUpdate: string;
    platformError: string;
    platformDisconnected: string;
  };

  // ── Sessions page ──
  sessions: {
    title: string;
    recent: string;
    openHistory: string;
    searchPlaceholder: string;
    noSessions: string;
    noMatch: string;
    startConversation: string;
    noMessages: string;
    untitledSession: string;
    deleteSession: string;
    loadFailed: string;
    previousPage: string;
    nextPage: string;
    sources: {
      cli: string;
      apiServer: string;
      telegram: string;
      discord: string;
      slack: string;
      whatsapp: string;
      cron: string;
      local: string;
    };
    roles: {
      user: string;
      assistant: string;
      system: string;
      tool: string;
    };
  };

  // ── Analytics page ──
  analytics: {
    period: string;
    totalTokens: string;
    totalSessions: string;
    apiCalls: string;
    dailyTokenUsage: string;
    dailyBreakdown: string;
    perModelBreakdown: string;
    topSkills: string;
    skill: string;
    loads: string;
    edits: string;
    lastUsed: string;
    input: string;
    output: string;
    total: string;
    noUsageData: string;
    startSession: string;
    date: string;
    model: string;
    tokens: string;
    perDayAvg: string;
    acrossModels: string;
    inOut: string;
  };

  // ── Logs page ──
  logs: {
    title: string;
    autoRefresh: string;
    file: string;
    level: string;
    component: string;
    lines: string;
    noLogLines: string;
  };

  // ── Cron page ──
  cron: {
    newJob: string;
    nameOptional: string;
    namePlaceholder: string;
    prompt: string;
    promptPlaceholder: string;
    schedule: string;
    schedulePlaceholder: string;
    deliverTo: string;
    scheduledJobs: string;
    noJobs: string;
    last: string;
    next: string;
    pause: string;
    resume: string;
    triggerNow: string;
    delivery: {
      local: string;
      telegram: string;
      discord: string;
      slack: string;
      email: string;
    };
  };

  // ── Skills page ──
  skills: {
    title: string;
    searchPlaceholder: string;
    enabledOf: string;
    pendingTitle: string;
    auditScore: string;
    approve: string;
    reject: string;
    all: string;
    noSkills: string;
    noSkillsMatch: string;
    skillCount: string;
    resultCount: string;
    noDescription: string;
    toolsets: string;
    toolsetLabel: string;
    noToolsetsMatch: string;
    setupNeeded: string;
    disabledForCli: string;
    more: string;
  };

  dashboard: {
    title: string;
    subtitle: string;
    v2Tag: string;
    system: string;
    host: string;
    kernel: string;
    packageManager: string;
    serviceManager: string;
    cpu: string;
    memory: string;
    disk: string;
    network: string;
    cores: string;
    rx: string;
    tx: string;
    processes: string;
    services: string;
    agentHealth: string;
    gateway: string;
    sessions: string;
    liveSessions: string;
    recentSessions: string;
    noRecentSessions: string;
    uptime: string;
    tasks: string;
    runningTasks: string;
    pausedTasks: string;
    completedTasks: string;
    name: string;
  };

  tasks: {
    title: string;
    queue: string;
    empty: string;
    details: string;
    progress: string;
    steps: string;
    createAndRun: string;
    run: string;
    pause: string;
  };

  security: {
    title: string;
    totalDecisions: string;
    pending: string;
    rules: string;
    protectedPaths: string;
    recentDecisions: string;
    noCommand: string;
    createRule: string;
    ruleName: string;
    ruleDescription: string;
    patternsPlaceholder: string;
    enabled: string;
    saveRule: string;
    risk: string;
    mutating: string;
  };

  audit: {
    title: string;
    search: string;
    details: string;
    empty: string;
  };

  settings: {
    title: string;
    subtitle: string;
    workspaceCount: string;
    activeWorkspace: string;
    currentWorkspace: string;
    switchWorkspace: string;
    tabs: {
      config: string;
      keys: string;
      logs: string;
      cron: string;
      analytics: string;
    };
  };

  chat: {
    title: string;
    empty: string;
    historyEmpty: string;
    placeholder: string;
    streaming: string;
    ready: string;
    stop: string;
    send: string;
    newChat: string;
    continueSession: string;
    loadingHistory: string;
    composerHint: string;
    models: string;
    failed: string;
    modelSyncing: string;
    modelSynced: string;
    modelSyncFailed: string;
    quickSelect: string;
    currentModel: string;
    scrollList: string;
  };

  // ── Config page ──
  config: {
    configPath: string;
    exportConfig: string;
    importConfig: string;
    resetDefaults: string;
    rawYaml: string;
    searchResults: string;
    fields: string;
    noFieldsMatch: string;
    configSaved: string;
    yamlConfigSaved: string;
    failedToSave: string;
    failedToSaveYaml: string;
    failedToLoadRaw: string;
    configImported: string;
    invalidJson: string;
    categories: {
      general: string;
      agent: string;
      terminal: string;
      display: string;
      delegation: string;
      memory: string;
      compression: string;
      security: string;
      browser: string;
      voice: string;
      tts: string;
      stt: string;
      logging: string;
      discord: string;
      auxiliary: string;
    };
  };

  // ── Env / Keys page ──
  env: {
    description: string;
    changesNote: string;
    hideAdvanced: string;
    showAdvanced: string;
    llmProviders: string;
    providersConfigured: string;
    getKey: string;
    notConfigured: string;
    notSet: string;
    keysCount: string;
    enterValue: string;
    replaceCurrentValue: string;
    showValue: string;
    hideValue: string;
  };

  // ── OAuth ──
  oauth: {
    title: string;
    providerLogins: string;
    description: string;
    connected: string;
    expired: string;
    notConnected: string;
    runInTerminal: string;
    noProviders: string;
    login: string;
    disconnect: string;
    managedExternally: string;
    copied: string;
    cli: string;
    copyCliCommand: string;
    connect: string;
    sessionExpires: string;
    initiatingLogin: string;
    exchangingCode: string;
    connectedClosing: string;
    loginFailed: string;
    sessionExpired: string;
    reOpenAuth: string;
    reOpenVerification: string;
    submitCode: string;
    pasteCode: string;
    waitingAuth: string;
    enterCodePrompt: string;
    pkceStep1: string;
    pkceStep2: string;
    pkceStep3: string;
    flowLabels: {
      pkce: string;
      device_code: string;
      external: string;
    };
    expiresIn: string;
  };

  // ── Language switcher ──
  language: {
    switchTo: string;
  };

  // ── Theme switcher ──
  theme: {
    title: string;
    switchTheme: string;
  };
}
