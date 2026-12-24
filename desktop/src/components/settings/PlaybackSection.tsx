import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { switchAudioDevice } from '../../lib/audio';
import { trackedInvoke } from '../../lib/diagnostics';
import { AudioLines, Cloud, Headphones, Volume2 } from '../../lib/icons';
import { usePlayerStore } from '../../stores/player';
import { useSettingsStore } from '../../stores/settings';
import { EqualizerBoard, EqualizerControls, useEqName } from '../music/equalizer/EqualizerBoard';
import { useStreamName } from '../music/useStreamName';
import { Segmented } from '../ui/Segmented';
import { SettingRow, SettingsGroup, SettingsSection, SwitchRow } from './SettingsKit';
import { SourceRow } from './SourceRow';

interface AudioSink {
  name: string;
  description: string;
  is_default: boolean;
}

/** Where the sound can go; empty when the engine reports no devices. */
function useSinks() {
  const { t } = useTranslation();
  const [sinks, setSinks] = useState<AudioSink[]>([]);
  const [switching, setSwitching] = useState(false);
  const refresh = useCallback(() => {
    trackedInvoke<AudioSink[]>('audio_list_devices').then(setSinks).catch(console.error);
  }, []);

  // Refresh on mount and when the window regains focus (the device may have changed).
  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  const current = sinks.find((s) => s.is_default);
  const choose = async (name: string) => {
    if (switching || current?.name === name) return;
    setSwitching(true);
    try {
      await switchAudioDevice(name, true);
      setSinks((prev) => prev.map((s) => ({ ...s, is_default: s.name === name })));
      toast.success(t('settings.audioDeviceSwitched'));
    } catch (err) {
      toast.error(String(err));
    } finally {
      setSwitching(false);
    }
  };
  return { sinks, current, choose };
}

/** What happens to the sound on its way from the server to the ears. */
function Path({ output }: { output: string | undefined }) {
  const { t } = useTranslation();
  const stream = useStreamName();
  const playing = usePlayerStore((s) => s.isPlaying);
  const even = useSettingsStore((s) => s.normalizeVolume);
  const eq = useEqName();
  const steps = [
    {
      icon: <Cloud size={22} />,
      name: t('settings.pathStream'),
      value: stream ?? t('settings.pathSilent'),
    },
    {
      icon: <Volume2 size={22} />,
      name: t('settings.pathVolume'),
      value: t(even ? 'settings.pathEven' : 'settings.pathAsIs'),
    },
    { icon: <AudioLines size={22} />, name: t('eq.title'), value: eq },
    {
      icon: <Headphones size={22} />,
      name: t('settings.audioDevice'),
      value: output ?? t('settings.pathSystem'),
    },
  ];
  return (
    <ol className="sound-path" data-playing={playing || undefined}>
      {steps.map((step) => (
        <li key={step.name}>
          <span className="sound-path-dot">{step.icon}</span>
          <span className="block text-[13px] text-white/65">{step.name}</span>
          <span className="mt-0.5 block truncate text-[15px] font-semibold text-white">
            {step.value}
          </span>
        </li>
      ))}
    </ol>
  );
}

const STUCK_SKIP_SECS = [0, 10, 20, 30, 60];

export const PlaybackSection = React.memo(function PlaybackSection() {
  const { t } = useTranslation();
  const s = useSettingsStore();
  const { sinks, current, choose } = useSinks();

  return (
    <SettingsSection
      id="playback"
      title={t('settings.playback')}
      stage={<Path output={current?.description} />}
    >
      <SettingsGroup title={t('settings.groupSound')}>
        <SettingRow
          title={t('settings.soundQuality')}
          desc={t('settings.highQualityStreamingDesc')}
        >
          <Segmented
            value={s.highQualityStreaming ? 'hq' : 'sq'}
            options={[
              { id: 'sq', label: t('settings.qualitySQ') },
              { id: 'hq', label: t('settings.qualityBest') },
            ]}
            onChange={(id) => s.setHighQualityStreaming(id === 'hq')}
          />
        </SettingRow>
        <SwitchRow
          title={t('settings.normalizeVolume')}
          desc={t('settings.normalizeVolumeDesc')}
          checked={s.normalizeVolume}
          onChange={s.setNormalizeVolume}
        />
        {sinks.length > 0 && (
          <SettingRow title={t('settings.audioDevice')} stacked>
            <Segmented
              value={current?.name ?? ''}
              options={sinks.map((sink) => ({ id: sink.name, label: sink.description }))}
              onChange={(name) => void choose(name)}
            />
          </SettingRow>
        )}
      </SettingsGroup>
      <SettingsGroup>
        <div className="space-y-5">
          <SettingRow title={t('eq.title')} desc={t('eq.hint')}>
            <EqualizerControls />
          </SettingRow>
          <EqualizerBoard />
        </div>
      </SettingsGroup>
      <SettingsGroup title={t('settings.groupSources')}>
        <SourceRow />
        <SettingRow title={t('settings.stuckSkip')} desc={t('settings.stuckSkipDesc')}>
          <Segmented
            value={String(s.stuckSkipSecs)}
            options={STUCK_SKIP_SECS.map((secs) => ({
              id: String(secs),
              label: secs === 0 ? t('settings.off') : t('settings.seconds', { count: secs }),
            }))}
            onChange={(id) => s.setStuckSkipSecs(Number(id))}
          />
        </SettingRow>
      </SettingsGroup>
    </SettingsSection>
  );
});
