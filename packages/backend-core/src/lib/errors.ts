/** An error with an HTTP status. Services throw it; the error handler turns it into { error } JSON. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Name of the underlying error (e.g. InvalidCredentialsError), sent as { name } so callers can rethrow it. */
    readonly errorName?: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (message: string) => new HttpError(400, message);
export const notFound = (message = 'Not found') => new HttpError(404, message);
