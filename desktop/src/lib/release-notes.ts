const IMAGE = /!\[[^\]]*\]\(([^)]+)\)/;
/** Shown when a release has no picture of its own (patch releases). */
const DEFAULT_BANNER =
  'https://raw.githubusercontent.com/LazerProOk1/soundcloud_mod/main/docs/banner.webp';
/** The notes are in Russian, and all of them in English fold away under this title. */
const ENGLISH =
  /<details[^>]*>\s*<summary>(?:<b>)?In English(?:<\/b>)?<\/summary>(.*?)<\/details>/is;

/**
 * The release body is written for the GitHub page. In the app only "what's new" matters, in the
 * language of the app: the banner becomes the header picture, the title is the dialog's own, and
 * the commit list and the "which file to download" section are dropped.
 */
export function releaseNotes(body: string, language: string) {
  const banner = body.match(IMAGE)?.[1] ?? DEFAULT_BANNER;
  const text = (!language.startsWith('ru') && body.match(ENGLISH)?.[1]) || body;
  const cut = text.search(/<details|^###\s+(Какой файл скачать|Which file)/im);
  const lines = (cut >= 0 ? text.slice(0, cut) : text)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !IMAGE.test(l) && !/^#\s|^##\s|^\*\*In English/.test(l));
  return { banner, lines };
}
