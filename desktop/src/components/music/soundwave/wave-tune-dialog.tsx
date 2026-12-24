import React from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from '../../../lib/icons';
import { Button } from '../../ui/Button';
import { LiquidSwitch } from '../../ui/LiquidSwitch';
import { Segmented } from '../../ui/Segmented';
import { Sheet } from '../../ui/Sheet';
import { CHARACTERS, LANG_CHOICES, useWaveTune, VibeTiles } from './wave-tune-fields';

function Field({
  title,
  desc,
  children,
}: {
  title: string;
  desc?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="mb-3 text-[15px] font-semibold text-white">{title}</p>
      {children}
      {desc && <p className="mt-2.5 text-[13px] leading-snug text-white/65">{desc}</p>}
    </div>
  );
}

/** Wave tuning in one place: character, mood and language, then "Listen". */
export const WaveTuneDialog = React.memo(function WaveTuneDialog({
  open,
  onOpenChange,
  onListen,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onListen: () => void;
}) {
  const { t } = useTranslation();
  const tune = useWaveTune();
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('waveTune.title')}
      width={620}
      footer={
        <>
          <Button kind="quiet" className="-ml-3 px-3" onClick={tune.reset}>
            {t('waveTune.reset')}
          </Button>
          <Button
            kind="main"
            className="px-6"
            icon={<Play size={16} fill="currentColor" />}
            onClick={() => {
              onListen();
              onOpenChange(false);
            }}
          >
            {t('waveTune.listen')}
          </Button>
        </>
      }
    >
      <div className="space-y-8">
        <Field title={t('waveTune.mood')}>
          <VibeTiles vibe={tune.vibe} onChange={tune.setVibe} />
        </Field>
        <Field title={t('waveTune.character')} desc={t(`waveTune.charDesc.${tune.character}`)}>
          <Segmented
            value={tune.character}
            options={CHARACTERS.map((id) => ({ id, label: t(`waveTune.char.${id}`) }))}
            onChange={tune.setCharacter}
          />
        </Field>
        <Field title={t('waveTune.language')}>
          <Segmented
            value={tune.lang}
            options={LANG_CHOICES.map((id) => ({ id, label: t(`waveTune.lang.${id}`) }))}
            onChange={tune.setLang}
          />
        </Field>
        <Field
          title={t('waveTune.source')}
          desc={t(tune.ytm ? 'waveTune.sourceYtmDesc' : 'waveTune.sourceScDesc')}
        >
          <Segmented
            value={tune.ytm ? 'ytm' : 'sc'}
            options={[
              { id: 'ytm', label: t('waveTune.sourceYtm') },
              { id: 'sc', label: t('waveTune.sourceSc') },
            ]}
            onChange={(id) => tune.setYtm(id === 'ytm')}
          />
        </Field>
        <div className="flex items-center justify-between gap-6">
          <div>
            <p className="text-[15px] font-semibold text-white">{t('waveTune.noVariants')}</p>
            <p className="mt-1 text-[13px] leading-snug text-white/65">
              {t('waveTune.noVariantsDesc')}
            </p>
          </div>
          <LiquidSwitch
            checked={tune.noVariants}
            onChange={tune.setNoVariants}
            label={t('waveTune.noVariants')}
          />
        </div>
      </div>
    </Sheet>
  );
});
