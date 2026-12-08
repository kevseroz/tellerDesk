import { randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';

// Only letters, digits, "-" and "_", so a client cannot inject strange text into our logs.
const VALID_REQUEST_ID = /^[\w-]{1,100}$/;

// Gives every request an id and logs one line when the response is sent.
// The id is in every log line of that request (req.log) and in the X-Request-Id
// response header, so a client can report an id and we can find all its logs.
export function requestLogger(logger: Logger) {
  return pinoHttp({
    logger,

    genReqId(req, res) {
      // Keep the id from a gateway / other service if it sent one, so one request
      // can be followed across services. Otherwise create a new one.
      const incoming = req.headers['x-request-id'];
      const id =
        typeof incoming === 'string' && VALID_REQUEST_ID.test(incoming) ? incoming : randomUUID();

      res.setHeader('X-Request-Id', id);
      return id;
    },

    // 5xx = our bug -> error. 4xx = client mistake -> warn. Everything else -> info.
    // A successful /health is not logged: Docker calls it every 10 seconds, and those
    // lines would bury the real ones. A failing /health (503) is still logged as an error.
    customLogLevel(req, res, error) {
      if (error || res.statusCode >= 500) return 'error';
      if (req.url === '/health') return 'silent';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
  });
}
