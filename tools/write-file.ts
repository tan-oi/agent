import { z } from "zod";
import path from "node:path";
import { resolveInPlayground, seenFiles } from "./paths.ts";
import { mkdir, writeFile, stat } from "node:fs/promises";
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
    if (existed) {
      const stored = seenFiles.get(filePath);
      if (stored === undefined) {
        return `${input.path} already exists. Read it first, then write.`;
      }
      const current = (await stat(filePath)).mtimeMs;
      if (current !== stored) {
        return `${input.path} changed since you last read it. Read it again.`;
      }
    }
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, input.content, "utf8");

    seenFiles.set(filePath, (await stat(filePath)).mtimeMs);
    const size = `(${input.content.length} characters)`;
    if (existed) return `Replaced ${input.path} ${size}`;

    return `Created ${input.path} ${size}`;
  },
};
