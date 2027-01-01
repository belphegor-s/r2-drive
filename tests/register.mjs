// Lets `node --test` load app code the way Next does: "@/..." and extensionless
// imports. Also points the app at fake credentials so no test can reach real R2.
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = pathToFileURL(`${process.cwd()}/`);

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'next-auth/providers/credentials' && context.conditions.includes('import')) {
      return next(new URL('tests/credentialsProvider.mjs', root).href, context);
    }
    const base = specifier.startsWith('@/') ? new URL(specifier.slice(2), root) : /^\.\.?\//.test(specifier) && context.parentURL ? new URL(specifier, context.parentURL) : null;
    if (base && !base.href.includes('/node_modules/')) {
      const file = fileURLToPath(base);
      if (!/\.(m?js|json)$/.test(file) && existsSync(`${file}.js`)) return next(`${base.href}.js`, context);
      if (specifier.startsWith('@/')) return next(base.href, context);
    }
    return next(specifier, context);
  },
});

if (!process.env.LIVE_R2) {
  Object.assign(process.env, {
    R2_ACCOUNT_ID: 'test-account',
    R2_ACCESS_KEY_ID: 'test-key',
    R2_SECRET_ACCESS_KEY: 'test-secret',
    R2_BUCKET_NAME: 'test-public',
    R2_PRIVATE_BUCKET_NAME: 'test-private',
    NEXTAUTH_SECRET: 'test-nextauth-secret',
    API_MAX_FILE_BYTES: String(20 * 1024 * 1024),
    API_RATE_LIMIT_PER_MINUTE: '1000',
  });
}
