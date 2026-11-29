import type { CatalogModule } from "@/domains/catalog/schemas";

export function searchModules(modules: readonly CatalogModule[], query: string): CatalogModule[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) {
    return [...modules];
  }

  return modules.filter((module) => {
    const haystack = [
      module.title,
      module.description,
      module.slug,
      module.cefr_level ?? "",
      ...module.resources.flatMap((resource) => [resource.title, resource.resource_type]),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}
