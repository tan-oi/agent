import { exec } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import z from "zod";

const runCommandSchema = z.object({
  command: z.string().describe("Command to run, e.g. node hello.js or ls src."),
});

const PLAYGROUND = path.resolve(import.meta.dirname, "../playground");
export const runCommandTool = {
  name: "runCommand",
  description:
    "Runs a shell command in the working folder and returns the exit code, stdout and stderr. Each call starts fresh in the working folder. Times out after 30 seconds.",
  permission: "always" as const,
  schema: runCommandSchema,

  async execute(input: z.infer<typeof runCommandSchema>): Promise<string> {
    const run = promisify(exec);
    try {
      const { stdout, stderr } = await run(input.command, {
        cwd: PLAYGROUND,
        timeout: 30_000,
        env: { PATH: process.env.PATH },
      });
      return `exit code: 0\nstdout:\n${stdout}\nstderr:\n${stderr}`;
    } catch (error: any) {
      if (error.killed) return "Command timed out after 30 seconds.";
      return `exit code: ${error.code}\nstdout:\n${error.stdout}\nstderr:\n${error.stderr}`;
    }
  },
};
