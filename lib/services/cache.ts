'use server';

import { safeAction } from '@/lib/utils/serverAction';
import { executeFullCachePurge } from '@/lib/services/cache-purge';

export const purgeAllCache = async () => {
  return safeAction(executeFullCachePurge());
};
