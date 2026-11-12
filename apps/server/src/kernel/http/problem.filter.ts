import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { FastifyReply } from 'fastify';

interface FastifyError {
  statusCode: number;
  title?: string;
  message?: string;
}

const isFastifyError = (error: unknown): error is FastifyError => {
  const status = (error as FastifyError | null)?.statusCode;
  return typeof status === 'number' && status >= 400 && status < 500;
};

/** Returns errors as RFC 9457 problem details. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  catch(exception: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let title = 'Something went wrong on our side';
    let extra: Record<string, unknown> = {};

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') title = body;
      else {
        const { message, title: bodyTitle, statusCode: _s, error: _e, ...rest } = body as Record<string, unknown>;
        title = String(bodyTitle ?? (Array.isArray(message) ? message.join('. ') : message) ?? exception.message);
        extra = rest;
      }
    } else if (isFastifyError(exception)) {
      // Raised by Fastify plugins before Nest is involved: rate limits, oversized uploads, malformed bodies.
      status = exception.statusCode;
      title = exception.title ?? exception.message ?? title;
    } else {
      this.logger.error(exception instanceof Error ? (exception.stack ?? exception.message) : String(exception));
    }

    void reply
      .status(status)
      .header('content-type', 'application/problem+json')
      .send({ type: 'about:blank', status, title, ...extra });
  }
}
