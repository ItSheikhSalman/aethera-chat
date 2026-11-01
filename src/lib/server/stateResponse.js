import { NextResponse } from 'next/server';

export const isStateError = error => error?.name === 'StateUnavailable';
export function withStateErrors(handler, { headers = {} } = {}) {
  return async (...args) => {
    try { return await handler(...args); }
    catch (error) {
      if (!isStateError(error)) throw error;
      const uncertain = error.code === 'STATE_COMMIT_UNCERTAIN';
      return NextResponse.json({
        error: uncertain ? 'Operation outcome is not confirmed. Check its status before retrying.' : 'Account service is temporarily unavailable. Please retry shortly.',
        code: uncertain ? 'state_commit_uncertain' : 'state_unavailable',
      }, { status: 503, headers: { ...headers, 'Cache-Control': 'no-store', ...(uncertain ? {} : { 'Retry-After': '3' }) } });
    }
  };
}
