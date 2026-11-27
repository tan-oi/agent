import { Interface } from "node:readline/promises";

export function needPermission(
  tool: { permission: "ask" | "always" | "allow" },
  autoMode: boolean
): boolean {
  if (tool.permission === "always") return true;

  if (tool.permission === "ask" && !autoMode) return true;
  else return false;
}
export type ToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};
export async function askForPermission(
  rl: Interface,
  toolCall: ToolCall
): Promise<boolean> {
  const toAsk = `Model wants to run ${toolCall.function.name} with ${toolCall.function.arguments}`;
  const text = await rl.question(`${toAsk}? y/n `);

  return text.trim().toLowerCase() === "y";
}
