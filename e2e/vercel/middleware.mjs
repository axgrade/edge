// The customer's middleware.ts from the package README. No config.matcher: Vercel then runs it on every path.
import { createVercelMiddleware } from '@axgrade/edge-vercel';

export default createVercelMiddleware(process.env);
