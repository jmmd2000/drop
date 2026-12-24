import { parseCode } from "@drop/protocol/client";

/** What is wrong with a code that someone typed, in words for them. Null when it could be a real one. */
export function describeCodeProblem(input: string): string | null {
  const parsed = parseCode(input);
  if (parsed.ok) return null;
  switch (parsed.problem) {
    case "format":
      return "A code is a number and two words, such as 75-rib-security.";
    case "roomNumber":
      return "The number has a mistake in it.";
    case "word":
      return `"${parsed.badWord}" isn't a word that codes use. Check its spelling.`;
  }
}
