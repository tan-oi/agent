import { z } from "zod";
import path from "node:path";
import { resolveInPlayground } from "./paths.ts";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const writeFileSchema = z.object({
  path: z
    .string()
    .describe(
      "File to write, relative to the working folder, e.g. primes.js or src/main.ts"
    ),
  content: z
    .string()
    .describe("The full text of the file. Replaces everything in it."),
});

export const writeFileTool = {
  name: "writeFile",
  permission: "ask" as const,
  description:
    "Creates a file, or replaces it if it exists. Missing folders are created. If the file exists, read it first.",
  schema: writeFileSchema,

  async execute(input: z.infer<typeof writeFileSchema>): Promise<string> {
    const filePath = resolveInPlayground(input.path);

    const existed = existsSync(filePath);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, input.content, "utf8");

    const size = `(${input.content.length} characters)`;
    if (existed) return `Replaced ${input.path} ${size}`;

    return `Created ${input.path} ${size}`;
  },
};
