import { createWorkbench } from './core/workbench.mjs';

export { createWorkbench };

export async function loadWorkbench(bundleUrl, options) {
  const response = await fetch(bundleUrl);
  if (!response.ok) throw new Error(`无法加载演练数据（HTTP ${response.status}）。`);
  return createWorkbench(await response.json(), options);
}
