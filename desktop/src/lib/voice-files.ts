/** The files of the model that hears the voice: whether they are here, and how their download goes. */
import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useSettingsStore } from '../stores/settings';
import { queryClient } from './query-client';

export interface VoiceFiles {
  state: 'unsupported' | 'none' | 'loading' | 'ready' | 'failed';
  /** From 0 to 1. */
  progress: number;
  reason: 'network' | 'disk' | 'start' | null;
}

const KEY = ['voice', 'files'];

void listen<VoiceFiles>('voice:files', ({ payload }) => queryClient.setQueryData(KEY, payload));

export const useVoiceFiles = (): VoiceFiles | undefined =>
  useQuery({
    queryKey: KEY,
    queryFn: () => invoke<VoiceFiles>('voice_files'),
    staleTime: Number.POSITIVE_INFINITY,
  }).data;

/** Whether the model is here and the listener wants it. */
export const isVoiceOn = () =>
  useSettingsStore.getState().voiceLyrics &&
  queryClient.getQueryData<VoiceFiles>(KEY)?.state === 'ready';

/** Downloads the files; how it goes is told by `useVoiceFiles`. */
export const installVoice = () => invoke<void>('voice_install');

/** Deletes the files, or stops their download. */
export const removeVoice = () => invoke<void>('voice_remove');
