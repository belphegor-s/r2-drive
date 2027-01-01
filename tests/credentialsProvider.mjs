// Next unwraps this CommonJS default export; plain Node does not.
import { createRequire } from 'node:module';
export default createRequire(import.meta.url)('next-auth/providers/credentials').default;
