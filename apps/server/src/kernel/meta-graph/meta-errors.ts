import { MetaApiError } from './meta.types';

export type SendErrorAction =
  | 'retry' // back off and try again
  | 'retry_once' // delay, one more attempt
  | 'skip' // give up on this message only
  | 'suppress' // the number is not reachable: mark the contact invalid
  | 'opt_out' // the contact stopped marketing messages
  | 'stop_step' // the template is broken: stop the step and alert
  | 'pause_connection' // token or payment problem: stop sending on the number
  | 'require_template'; // free-form message outside the 24-hour window

/** Maps a Meta error to what the sending engine does next (PRD Appendix A, SND-04). */
export function classifyMetaError(error: unknown): { action: SendErrorAction; code: number; message: string } {
  if (!(error instanceof MetaApiError)) {
    // Network failures and timeouts are worth retrying.
    return { action: 'retry', code: 0, message: error instanceof Error ? error.message : String(error) };
  }
  const { code, httpStatus, message } = error;
  let action: SendErrorAction;
  if (code === 4 || code === 130429 || code === 80007) action = 'retry';
  else if (code === 131056) action = 'retry_once';
  else if (code === 131026) action = 'suppress';
  else if (code === 131047) action = 'require_template';
  else if (code === 131049) action = 'skip';
  else if (code === 131050) action = 'opt_out';
  else if (code === 131042 || code === 190) action = 'pause_connection';
  else if (code >= 132000 && code < 133000) action = 'stop_step';
  else if (httpStatus >= 500) action = 'retry';
  else action = 'skip';
  return { action, code, message };
}
