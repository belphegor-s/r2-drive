import { respond } from '@/lib/api/handler';
import { ApiError } from '@/lib/api/errors';

export const dynamic = 'force-dynamic';

// Unknown v1 paths get the API's JSON error instead of the HTML 404 page.
const notFound = () =>
  respond(async () => {
    throw new ApiError('not_found');
  });

export { notFound as GET, notFound as POST, notFound as PUT, notFound as PATCH, notFound as DELETE };
