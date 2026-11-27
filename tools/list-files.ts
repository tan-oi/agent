import { readdir } from "node:fs/promises";
import { z } from "zod";
import { resolveInPlayground } from "./paths.ts";

const listFilesSchema = z.object({
  path: z
    .string()
    .describe(
      "Folder to list, relative to the working folder. Use . for the top."
    ),
  query: z
    .string()
    .optional()
    .describe(
      "Only return names containing this text. Matches names, not file contents."
    ),
});

export const listFilesTool = {
  name: "listFiles",
  description:
    "Lists the file and folder names in one folder, one per line. Does not include subfolder contents or read files.",
  permission: "ask" as "ask" | "allow" | "always",
  schema: listFilesSchema,

  async execute(input: z.infer<typeof listFilesSchema>): Promise<string> {
    const folder = resolveInPlayground(input.path);
    const entries = await readdir(folder, { withFileTypes: true });

    // Folders get a / so the model does not try to read them as files.
    let names = entries.map((entry) => {
      if (entry.isDirectory()) return `${entry.name}/`;
      return entry.name;
    });
    if (names.length === 0) return "(empty folder)";

    if (input.query) {
      const query = input.query.toLowerCase();
      names = names.filter((name) => name.toLowerCase().includes(query));
      if (names.length === 0) return `No names contain "${input.query}"`;
    }

    return names.join("\n");
  },
};
