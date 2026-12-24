import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 3,
      // 503: the server is busy for a few seconds and asks to come again.
      retry: (failures, error) =>
        failures < ((error as { status?: number }).status === 503 ? 3 : 1),
      refetchOnWindowFocus: false,
    },
  },
});
