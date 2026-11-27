import * as readline from "node:readline/promises";
import { z } from "zod";
import { apiTools, tools } from "./tools/index.ts";
import { askForPermission, needPermission } from "./tools/permissions.ts";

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
      parallel_tool_calls: false,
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
    //push to messages irrespective. dont want to tshow ui the tool-call or step? filter it outside.
    messages.push(data.choices[0].message);

    if (data.choices[0].finish_reason === "tool_calls") {
      const toolCall = data.choices[0].message.tool_calls[0];
      console.log("tool:", toolCall.function.name, toolCall.function.arguments);

      const tool = tools.find((tool) => tool.name === toolCall.function.name);
      if (!tool) {
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: "Failed due to wrong tool name",
        });
        continue;
      }

      let result: string;

      try {
        const args = JSON.parse(toolCall.function.arguments);
        const parsed = tool.schema.safeParse(args);
        if (parsed.success) {
          let approved = true;
          if (needPermission(tool, autoMode)) {
            approved = await askForPermission(rl, toolCall);
          }
          if (approved) {
            result = await tool.execute(parsed.data);
          } else {
            result =
              "User denied this. Do not retry it; ask the user what to do.";
          }
        } else {
          result = `Wrong inputs:\n${z.prettifyError(parsed.error)}`;
        }
      } catch (error) {
        result = `Tool failed: ${
          error instanceof Error ? error.message : String(error)
        }`;
      }

      messages.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: result,
      });
      continue;
    }

    console.log(data.choices[0].message.content);
    finished = true;
    break;
  }

  if (!finished) {
    console.log(`stopped after ${maxSteps} steps`);
  }
}
