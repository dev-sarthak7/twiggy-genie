const FALLBACK_MESSAGE = 'Twiggy could not be reached. Check your connection and try again.';

/** Reads the message from an API error body, which looks like `{"error":{"code","message"}}`. */
export function errorMessageFrom(body: string): string {
  try {
    return String(JSON.parse(body).error.message);
  } catch {
    return FALLBACK_MESSAGE;
  }
}

/** Calls the Twiggy API from the browser. Throws an Error whose message is fit to display. */
export async function callApi<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      ...(body === undefined
        ? {}
        : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    });
  } catch {
    throw new Error(FALLBACK_MESSAGE);
  }
  const text = await response.text();
  if (!response.ok) throw new Error(errorMessageFrom(text));
  return JSON.parse(text) as T;
}

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : FALLBACK_MESSAGE;
