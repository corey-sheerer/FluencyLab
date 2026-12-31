export const catalogQueryKeys = {
  globalModules: ["catalog", "modules", "global"] as const,
  personalModules: ["catalog", "modules", "personal"] as const,
  moduleDetail: (moduleId: string) =>
    ["catalog", "modules", "detail", moduleId] as const,
  personalResources: ["catalog", "resources", "personal"] as const,
  globalResources: ["catalog", "resources", "global"] as const,
  resourceDetail: (resourceId: string) =>
    ["catalog", "resources", resourceId] as const,
};
