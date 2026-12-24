import { focusManager, QueryClient } from '@tanstack/react-query';
import { busyDelay, isBusy } from './server-busy';

// Music is listened to with the window behind others, and the sign-in happens in the browser. By default
// a hidden window stops asking a busy server again, and the pages take the paused lists for empty ones.
focusManager.setFocused(true);

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 3,
      // 503: the server is busy for a few seconds and asks to come again.
      retry: (failures, error) => failures < (isBusy(error) ? 3 : 1),
      retryDelay: (failures) => busyDelay(failures),
      refetchOnWindowFocus: false,
    },
  },
});
