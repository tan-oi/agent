import { z } from "zod";
import type { Tool } from "./index.ts";
import { needPermission, type ToolCall } from "./permissions.ts";

// Asks the user whether a tool call may run. Passed in so tests can answer without a terminal.
export type Ask = (toolCall: ToolCall) => Promise<boolean>;

export async function runTool(
  toolCall: ToolCall,
  toolList: Tool[],
  autoMode: boolean,
  ask: Ask
): Promise<string> {
  const tool = toolList.find((t) => t.name === toolCall.function.name);
  if (!tool) {
    return "Failed due to wrong tool name";
  }

  try {
    const args = JSON.parse(toolCall.function.arguments);
    const parsed = tool.schema.safeParse(args);
    if (!parsed.success)
      return `Wrong inputs:\n${z.prettifyError(parsed.error)}`;

    if (needPermission(tool, autoMode)) {
      const approved = await ask(toolCall);
      if (!approved)
        return `User denied this action. Do not retry it; ask the user what to do.`;
    }

    return await tool.execute(parsed.data);
  } catch (error) {
    return `Tool failed: ${
      error instanceof Error ? error.message : String(error)
    }`;
  }
}
