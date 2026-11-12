import { describe, expect, it } from 'vitest';
import { classifyMetaError } from './meta-errors';
import { MetaApiError } from './meta.types';

const action = (code: number, status = 400) => classifyMetaError(new MetaApiError('x', code, status)).action;

describe('classifyMetaError', () => {
  it('follows Appendix A', () => {
    expect(action(130429)).toBe('retry');
    expect(action(131026)).toBe('suppress');
    expect(action(131047)).toBe('require_template');
    expect(action(131049)).toBe('skip');
    expect(action(131050)).toBe('opt_out');
    expect(action(131056)).toBe('retry_once');
    expect(action(131042)).toBe('pause_connection');
    expect(action(132001)).toBe('stop_step');
    expect(action(190, 401)).toBe('pause_connection');
    expect(action(1, 503)).toBe('retry');
  });
  it('retries network failures', () => expect(classifyMetaError(new Error('ECONNRESET')).action).toBe('retry'));
});
