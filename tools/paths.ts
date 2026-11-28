import path from "node:path";

const PLAYGROUND = path.resolve(import.meta.dirname, "../playground");

// Turns a path from the model into a full path, and refuses anything outside playground/.
export function resolveInPlayground(inputPath: string): string {
  const fullPath = path.resolve(PLAYGROUND, inputPath);
  if (fullPath === PLAYGROUND) return fullPath;
  if (fullPath.startsWith(PLAYGROUND + path.sep)) return fullPath;
  throw new Error(
    `${inputPath} is outside the working folder. Only paths inside it are allowed. Do not retry other outside paths.`
  );
}

export const seenFiles = new Map<string, number>();
