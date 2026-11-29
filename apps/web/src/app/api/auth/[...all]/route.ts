import { toNextJsHandler } from 'better-auth/next-js';
import { getAuth } from '@/server/auth';

// Rutas de Better Auth (/api/auth/sign-up/email, /sign-in/email, /sign-out, /get-session…).
const handler = (request: Request) => getAuth().handler(request);
export const { GET, POST, PATCH, PUT, DELETE } = toNextJsHandler(handler);
