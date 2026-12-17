import * as readline from "node:readline/promises";
import { z } from "zod";
import { apiTools, tools } from "./tools/index.ts";
import {
  askForPermission,
  needPermission,
  type ToolCall,
} from "./tools/permissions.ts";

const API_KEY = process.env.OPENROUTER_API_KEY;
if (!API_KEY) {
  console.error(
    "OPENROUTER_API_KEY is not set. Run with: node --env-file=.env agent.ts"
  );
  process.exit(1);
}

const MODEL = "deepseek/deepseek-v4.1-flash";
const autoMode = false;

async function callModel(messages: any[]) {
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
      tools: apiTools,
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

async function callModelStream(messages: any[]) {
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

      tools: apiTools,
    }),
  });

  if (!res.ok || !res.body) {
    throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // A network chunk can end mid-line, so only handle complete lines.
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) {
      if (line.trim() === "") continue;
      console.log(line);
    }
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});
const messages: any[] = [];

while (true) {
  const maxSteps = 10;
  const text = await rl.question("you: ");
  messages.push({ role: "user", content: text });

  let finished = false;
  for (let i = 0; i < maxSteps; i++) {
    const data = await callModel(messages);
    console.log(`step ${i + 1}`);
    const message = data.choices[0].message;
    messages.push(message);

    const toolCalls = message.tool_calls;
    if (toolCalls?.length) {
      for (const toolCall of toolCalls) {
        console.log(
          "tool:",
          toolCall.function.name,
          toolCall.function.arguments
        );
        const result = await runTool(toolCall);
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: result,
        });
      }
      continue;
    }

    console.log(message.content);
    finished = true;
    break;
  }

  if (!finished) {
    console.log(`stopped after ${maxSteps} steps`);
  }
}

async function runTool(tool: ToolCall): Promise<string> {
  const toolfromList = tools.find((t) => t.name === tool.function.name);
  if (!toolfromList) {
    return "Failed due to wrong tool name";
  }

  try {
    const args = JSON.parse(tool.function.arguments);
    const parsed = toolfromList.schema.safeParse(args);
    if (!parsed.success)
      return `Wrong inputs:\n${z.prettifyError(parsed.error)}`;

    if (needPermission(toolfromList, autoMode)) {
      const approved = await askForPermission(rl, tool);
      if (!approved)
        return `User denied this action. Do not retry it; ask the user what to do`;
    }

    return await toolfromList.execute(parsed.data);
  } catch (error) {
    return `Tool failed: ${
      error instanceof Error ? error.message : String(error)
    }`;
  }
}
