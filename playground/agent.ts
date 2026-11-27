import * as readline from "node:readline/promises";

const API_KEY = process.env.OPENROUTER_API_KEY;
if (!API_KEY) {
  console.error(
    "OPENROUTER_API_KEY is not set. Run with: node --env-file=.env agent.ts"
  );
  process.exit(1);
}

const MODEL = "deepseek/deepseek-v4.1-flash";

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

  for (let i = 0; i < maxSteps; i++) {
    const data = await callModel(messages);
    //push to messages irrespective. dont want to tshow ui the tool-call or step? filter it outside.
    messages.push(data.choices[0].message);
    console.log(data.choices[0].message.content);
    break;

    //if stop reason === tool-call, make the tool call add its result back to the messages and
  }

  console.log("!------------!");
}
