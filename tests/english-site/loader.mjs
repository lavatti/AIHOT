// Test-only module hook: `@aihot/site` resolves to ./site.ts (the English-edition copy) instead of the repository's site.
const target = new URL("./site.ts", import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@aihot/site") return { url: target, shortCircuit: true };
  return nextResolve(specifier, context);
}
