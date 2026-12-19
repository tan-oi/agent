import * as readline from "node:readline/promises";
import { z } from "zod";
import { apiTools, tools } from "./tools/index.ts";
import {
  askForPermission,
  needPermission,
  type ToolCall,
} from "./tools/permissions.ts";

const delegateSchema = z.object({
  prompt: z
    .string()
    .describe(
      "Instructions for sub-agent to do the job, the complete insreuction"
    ),
});

const delegateTool = {
  name: "delegate",
  description: "Used to offload the main loop and to save huge input charges",
  permission: "allow",
  schema: z.object({
    prompt: z
      .string()
      .describe(
        "Instructions for sub-agent to do the job, the complete insreuction"
      ),
  }),
  async execute(input: z.infer<typeof delegateSchema>) {
    const prompt = input.prompt;
    if (!prompt) return `No prompt sent by main-agent`;

    const result = await runSubAgent(prompt);

    return result;
  },
};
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
console.log(
  await runSubAgent("list the files and tell me whichi is the longest")
);
while (true) {
  const maxSteps = 10;
  const text = await rl.question("you: ");
  messages.push({ role: "user", content: text });
  console.log(`[main] pushed your text. messages has ${messages.length} items`);

  let finished = false;
  for (let i = 0; i < maxSteps; i++) {
    console.log(`[main] step ${i + 1}: calling the model with ${messages.length} items`);
    const data = await callModel(messages);
    const message = data.choices[0].message;
    messages.push(message);

    const toolCalls = message.tool_calls;
    if (toolCalls?.length) {
      console.log(`[main] model asked for ${toolCalls.length} tool call(s)`);
      for (const toolCall of toolCalls) {
        console.log(
          `[main] tool: ${toolCall.function.name} ${toolCall.function.arguments} (id ${toolCall.id})`
        );
        const result = await runTool(toolCall);
        console.log(`[main] result: ${result.slice(0, 150).replaceAll("\n", " | ")}`);
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: result,
        });
        console.log(`[main] pushed the result. messages has ${messages.length} items`);
      }
      console.log(`[main] all tool results pushed, calling the model again`);
      continue;
    }

    console.log(`[main] no tool calls, so this is the final answer:`);
    console.log(message.content);
    finished = true;
    break;
  }

  if (!finished) {
    console.log(`[main] stopped after ${maxSteps} steps`);
  }
  console.log(`[main] turn over. messages has ${messages.length} items. Waiting for you.`);
}

async function runTool(tool: ToolCall): Promise<string> {
  const toolfromList = tools.find((t) => t.name === tool.function.name);
  if (!toolfromList) {
    console.log(`[runTool] 1. no tool named "${tool.function.name}" -> stop`);
    return "Failed due to wrong tool name";
  }
  console.log(`[runTool] 1. found ${toolfromList.name}`);

  try {
    const args = JSON.parse(tool.function.arguments);
    console.log(`[runTool] 2. JSON.parse ok`);
    const parsed = toolfromList.schema.safeParse(args);
    if (!parsed.success) {
      console.log(`[runTool] 3. schema check failed -> stop`);
      return `Wrong inputs:\n${z.prettifyError(parsed.error)}`;
    }
    console.log(`[runTool] 3. schema check ok`);

    if (needPermission(toolfromList, autoMode)) {
      console.log(`[runTool] 4. needs y/n (permission: ${toolfromList.permission})`);
      const approved = await askForPermission(rl, tool);
      if (!approved) {
        console.log(`[runTool] 4. you said no -> stop`);
        return `User denied this action. Do not retry it; ask the user what to do`;
      }
      console.log(`[runTool] 4. you said yes`);
    } else {
      console.log(`[runTool] 4. no y/n needed (permission: ${toolfromList.permission})`);
    }

    console.log(`[runTool] 5. running execute`);
    return await toolfromList.execute(parsed.data);
  } catch (error) {
    console.log(`[runTool] error thrown -> stop`);
    return `Tool failed: ${
      error instanceof Error ? error.message : String(error)
    }`;
  }
}

async function runSubAgent(task: string): Promise<string> {
  const subAgentMessages = [];
  const maxSteps = 5;
  let finalContent;
  subAgentMessages.push({ role: "user", content: task });
  console.log(`[sub] START. new array with 1 item. task: ${task}`);

  let subAgentFinish = false;
  for (let i = 0; i < maxSteps; i++) {
    console.log(`[sub] step ${i + 1}: calling the model with ${subAgentMessages.length} items`);
    const data = await callModel(subAgentMessages);
    const message = data.choices[0].message;
    subAgentMessages.push(message);

    const toolCalls = message.tool_calls;
    if (toolCalls?.length) {
      console.log(`[sub] model asked for ${toolCalls.length} tool call(s)`);
      for (const toolCall of toolCalls) {
        console.log(
          `[sub] tool: ${toolCall.function.name} ${toolCall.function.arguments} (id ${toolCall.id})`
        );
        const result = await runTool(toolCall);
        console.log(`[sub] result: ${result.slice(0, 150).replaceAll("\n", " | ")}`);
        subAgentMessages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: result,
        });
        console.log(`[sub] pushed the result. sub array has ${subAgentMessages.length} items`);
      }
      continue;
    }

    console.log(`[sub] no tool calls, so this is the final answer`);
    finalContent = message.content;
    subAgentFinish = true;
    break;
  }

  if (!subAgentFinish) {
    console.log(`[sub] END. hit ${maxSteps} steps without finishing`);
    return `stopped after ${maxSteps} steps`;
  }
  console.log(
    `[sub] END. sub array had ${subAgentMessages.length} items. Only the final answer goes back; the rest is thrown away.`
  );
  return finalContent;
}
