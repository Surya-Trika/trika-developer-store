import type { NextRequest } from 'next/server';
import { handleGoogleCallback } from '../../../../../lib/google-callback';

export async function GET(request: NextRequest) {
  return handleGoogleCallback(request, '/api/auth/callback/google');
}
