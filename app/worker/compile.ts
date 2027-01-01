import { transform } from "sucrase";
import { message, Problem } from "./errors.ts";

const ALLOWED = new Set(["react", "@inhouse/kit"]);

/** Turns a screen's TSX into CommonJS, or explains what the assistant has to fix. */
export function compileScreen(source: string): string {
  let code: string;
  try {
    code = transform(source, {
      transforms: ["typescript", "jsx", "imports"],
      jsxRuntime: "classic",
      production: true,
    }).code;
  } catch (error) {
    throw new Problem(`The screen does not compile: ${message(error)}`);
  }
  for (const [, name] of code.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    if (!ALLOWED.has(name as string))
      throw new Problem(`Screens can only import "react" and "@inhouse/kit", not "${name}".`);
  }
  if (!/exports\.\s*default\s*=|exports\.default\s*=/.test(code))
    throw new Problem("The screen needs a default export: export default function Name() { … }");
  return code;
}
