import { QueryClient } from '@tanstack/react-query';
import { isBusy } from './server-busy';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 3,
      // 503: the server is busy for a few seconds and asks to come again.
      retry: (failures, error) => failures < (isBusy(error) ? 3 : 1),
      refetchOnWindowFocus: false,
    },
  },
});
