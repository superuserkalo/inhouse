/** An error whose message is meant for the person using the app. */
export class Problem extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 = 400,
  ) {
    super(message);
    this.name = "Problem";
  }
}

/**
 * Durable Object calls lose the error class, so a `Problem` crosses that boundary as a value.
 * `attempt` wraps the result on the inside and `settle` unwraps it on the outside.
 */
export type Outcome<T> = { ok: true; value: T } | { ok: false; error: string; status: Problem["status"] };

export async function attempt<T>(run: () => T | Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    if (error instanceof Problem) return { ok: false, error: error.message, status: error.status };
    throw error;
  }
}

export function settle<T>(outcome: Outcome<T>): T {
  if (outcome.ok) return outcome.value;
  throw new Problem(outcome.error, outcome.status);
}

export const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
