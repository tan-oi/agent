import { z } from "zod";
import { listFilesTool } from "./list-files.ts";
import { readFileTool } from "./read-files.ts";
import { writeFileTool } from "./write-file.ts";
import { runCommandTool } from "./run-command.ts";

export interface Tool {
  name: string;
  description: string;

  permission: "always" | "allow" | "ask";
  schema: z.ZodType;
  execute: (input: any) => Promise<string>;
}

export const tools: Tool[] = [
  listFilesTool,
  readFileTool,
  writeFileTool,
  runCommandTool,
];

// The same tools in the shape the API expects. execute stays here.
export function toApiTools(list: Tool[]) {
  return list.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: z.toJSONSchema(tool.schema),
    },
  }));
}
