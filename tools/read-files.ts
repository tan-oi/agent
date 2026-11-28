import { z } from "zod";
import { resolveInPlayground, seenFiles } from "./paths.ts";
import { readFile, stat } from "node:fs/promises";

const readFileSchema = z.object({
  path: z
    .string()
    .describe(
      "File to read, relative to the working folder, e.g. notes.txt or src/main.ts"
    ),
});

export const readFileTool = {
  name: "readFile",
  description:
    "Returns the text of one file. Files over 20,000 characters are cut.",
  permission: "ask" as const,
  schema: readFileSchema,

  async execute(input: z.infer<typeof readFileSchema>): Promise<string> {
    const file = resolveInPlayground(input.path);
    seenFiles.set(file, (await stat(file)).mtimeMs);
    const text = await readFile(file, "utf8");

    if (text.length > 20 * 1000) {
      return text.slice(0, 20 * 1000);
    }

    return text;
  },
};
