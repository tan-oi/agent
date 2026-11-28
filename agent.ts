import * as readline from "node:readline/promises";
import { z } from "zod";
import { toApiTools, tools, type Tool } from "./tools/index.ts";
import { askForPermission, type ToolCall } from "./tools/permissions.ts";
import { runTool } from "./tools/run-tool.ts";

const API_KEY = process.env.OPENROUTER_API_KEY;
if (!API_KEY) {
  console.error(
    "OPENROUTER_API_KEY is not set. Run with: node --env-file=.env agent.ts"
  );
  process.exit(1);
}

const MODEL = "deepseek/deepseek-v4.1-flash";
const autoMode = false;

async function callModel(messages: any[], toolList: Tool[]) {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      reasoning: { enabled: false },
      messages,
      tools: toApiTools(toolList),
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

// Streams the reply: prints text as it arrives and returns the glued-together message.
async function callModelStream(messages: any[], toolList: Tool[]) {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      reasoning: { enabled: false },
      messages,
      stream: true,
      tools: toApiTools(toolList),
    }),
  });

  if (!res.ok || !res.body) {
    throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  const toolCalls: any[] = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // A network chunk can end mid-line, so only handle complete lines.
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) {
      if (line.trim() === "") continue;
      if (!line.startsWith("data: ")) continue;
      const payload = line.slice(6);
      if (payload === "[DONE]") continue;
      const delta = JSON.parse(payload).choices[0]?.delta;

      // Text: print each piece as it arrives.
      if (delta?.content) {
        process.stdout.write(delta.content);
        content += delta.content;
      }

      // Tool calls: id and name come in the first piece, arguments are spread over the rest.
      for (const piece of delta?.tool_calls ?? []) {
        if (!toolCalls[piece.index]) {
          toolCalls[piece.index] = {
            id: piece.id,
            type: "function",
            function: { name: piece.function.name, arguments: "" },
          };
        }
        toolCalls[piece.index].function.arguments +=
          piece.function.arguments ?? "";
      }
    }
  }

  if (content) process.stdout.write("\n");
  if (toolCalls.length === 0) return { role: "assistant", content };
  return { role: "assistant", content, tool_calls: toolCalls };
}

// Runs the agent loop on whatever array it is given and pushes every turn into it.
// label only marks the log lines as [main] or [sub].
async function runAgent(
  messages: any[],
  toolList: Tool[],
  label: string
): Promise<string> {
  const maxSteps = 10;
  for (let i = 0; i < maxSteps; i++) {
    // Logged before the call so the streamed text appears under its step.
    console.log(`[${label}] step ${i + 1}`);
    const message = await callModelStream(messages, toolList);
    messages.push(message);

    const toolCalls = message.tool_calls;
    if (toolCalls?.length) {
      for (const toolCall of toolCalls) {
        console.log(
          `[${label}] tool:`,
          toolCall.function.name,
          toolCall.function.arguments
        );
        const result = await runTool(toolCall, toolList, autoMode, ask);
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: result,
        });
      }
      continue;
    }

    return message.content;
  }

  console.log(`[${label}] stopped after ${maxSteps} steps`);
  return `stopped after ${maxSteps} steps`;
}

const delegateSchema = z.object({
  task: z
    .string()
    .describe(
      "Everything the subagent needs: what to do, which files, and exactly what to report back."
    ),
});

// Lives here, not in tools/, because it calls runAgent.
const delegateTool: Tool = {
  name: "delegate",
  description:
    "Hand a task to a subagent that starts with an empty context. Use it for jobs that need many tool calls (reading many files, trying things) when you only need the conclusion. The subagent sees nothing except task, so include every detail. It returns only its final answer. Do not use it for one or two tool calls.",
  permission: "allow",
  schema: delegateSchema,
  async execute(input: z.infer<typeof delegateSchema>): Promise<string> {
    // Fresh array and no delegate tool, so a subagent cannot start another one.
    return runAgent([{ role: "user", content: input.task }], tools, "sub");
  },
};

const mainTools: Tool[] = [...tools, delegateTool];

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});
const ask = (toolCall: ToolCall) => askForPermission(rl, toolCall);
const mainMessages: any[] = [];

while (true) {
  const text = await rl.question("you: ");
  mainMessages.push({ role: "user", content: text });
  // The answer already streamed to the screen, so it is not printed again.
  await runAgent(mainMessages, mainTools, "main");
}
