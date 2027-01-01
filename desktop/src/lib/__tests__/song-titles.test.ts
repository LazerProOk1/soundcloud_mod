import assert from 'node:assert/strict';
import { matchScore, normalize, parseTextList } from '../import-match.ts';
import { listSearch } from '../list-search.ts';
import { copiesIn, placesOf } from '../playlist-list.ts';
import { isSameSong, plainTitle, sameArtist, sameTitle, titleKey } from '../same-song.ts';
import { bareTitle, gluedNames, readSong, severalSing } from '../song-name.ts';
import {
  dedupeSongs,
  foldUploads,
  isCalledWordless,
  isRepaced,
  isVariant,
  sameSong,
  songKey,
  withoutPace,
} from '../track-variants.ts';
import { withKnownBugs } from './fixtures/known-bugs.ts';
import { INNOCENT, LONG, MARKS, ODD } from './fixtures/song-titles.ts';

const SONG = 'Quiet Rooms';
let id = 0;
const upload = (title: string, username = 'Mara', seconds = 200) =>
  ({ urn: `${id++}`, title, user: { username }, duration: seconds * 1000 }) as never;
const score = (wanted: string, got: string) =>
  matchScore({ artist: 'Mara', title: wanted, durationMs: 200_000 }, upload(got));
const read = (title: string, ...names: string[]) => {
  const { artist, title: song } = readSong(title, names.length ? names : ['Some Channel'], false);
  return artist ? `${artist} | ${song}` : song;
};

const check = withKnownBugs({
  'isVersion of song-name.ts takes any two words with a mark for a version, even after a known artist':
    ['names: "Oasis - Live Forever"', 'names: "Deep Purple - Speed King"'],
  'songKey keeps what stands after the dash, which is the mark and not the name': [
    'wave: "Night - Slowed" and "River - Slowed" are two songs',
    'wave: "Night - Radio Edit" and "River - Radio Edit" are two songs',
    'artist page: "Night - Acoustic" and "River - Acoustic" are two songs',
  ],
  'normalize of import-match.ts leaves nothing of a name that is all in brackets': [
    'import: a song whose whole name is in brackets',
  ],
  'matchScore compares letters, not words': ['import: "One" is not "Stone"'],
});

for (const { mark, kind } of MARKS) {
  const version = `${SONG} (${mark})`;

  check(`import: "${version}" is worse than the original`, () => {
    assert.ok(score(SONG, version) < score(SONG, SONG));
  });
  check(`import: "${version}" is right when it was asked for`, () => {
    assert.ok(score(version, version) >= score(SONG, SONG));
  });
  if (kind !== 'wordless')
    check(`wave: "${version}" is a fan version`, () => {
      assert.equal(isVariant(upload(version)), true);
    });
  check(`lyrics: "${version}" ${kind === 'pace' ? 'has' : 'does not have'} another speed`, () => {
    assert.equal(isRepaced({ title: version }), kind === 'pace');
  });
  check(`names: "${SONG} - ${mark}" is not a song called "${mark}"`, () => {
    assert.equal(read(`${SONG} - ${mark}`), `${SONG} (${mark})`);
  });
  check(`lyrics: "${version}" is looked up as "${SONG}"`, () => {
    assert.equal(bareTitle(version), SONG);
    assert.equal(plainTitle(version), SONG);
    assert.ok(sameTitle(SONG, version));
    assert.equal(songKey(upload(version)), songKey(upload(SONG)));
  });
  if (kind === 'pace')
    check(`lyrics: "${SONG} ${mark}" is the song at another speed`, () => {
      assert.equal(isRepaced({ title: `${SONG} ${mark}` }), true);
      assert.equal(withoutPace(`${SONG} ${mark}`), SONG);
      assert.equal(bareTitle(`${SONG} ${mark}`), SONG);
    });
}

for (const title of INNOCENT)
  check(`"${title}" is the name of a song`, () => {
    assert.equal(isVariant(upload(title)), false, 'fan version');
    assert.equal(isRepaced({ title }), false, 'repaced');
    assert.equal(isCalledWordless({ title }), false, 'wordless');
    assert.equal(withoutPace(title), title);
    assert.equal(bareTitle(title), title);
    assert.equal(read(title), title);
    assert.ok(score(title, title) >= score(SONG, SONG), 'import');
  });

for (const [title, song] of [
  ['Макс Корж - Счастье', 'Макс Корж | Счастье'],
  ['Кино - Диверсия', 'Кино | Диверсия'],
  ['Группа - Каверна', 'Группа | Каверна'],
  ['Oasis - Live Forever', 'Oasis | Live Forever'],
  ['Deep Purple - Speed King', 'Deep Purple | Speed King'],
  ['Mara - Undercover', 'Mara | Undercover'],
])
  check(`names: "${title}"`, () => {
    assert.equal(read(title, title.split(' - ')[0]), song);
  });

for (const [title, song] of [
  ['Hurry Up slowed + reverb', 'Hurry Up'],
  ['Slow Down - slowed', 'Slow Down'],
  ['Get Up nightcore', 'Get Up'],
  ['All About That Bass slowed', 'All About That Bass'],
  ['Nightcore - Hurry Up', 'Hurry Up'],
  ['Hurry Up (sped up)', 'Hurry Up'],
])
  check(`lyrics: "${title}" is "${song}"`, () => {
    assert.equal(bareTitle(title), song);
  });

for (const mark of ['Slowed', 'Radio Edit'])
  check(`wave: "Night - ${mark}" and "River - ${mark}" are two songs`, () => {
    const songs = [upload(`Night - ${mark}`, 'one', 100), upload(`River - ${mark}`, 'two')];
    assert.equal(dedupeSongs(songs).length, 2);
  });
check('artist page: "Night - Acoustic" and "River - Acoustic" are two songs', () => {
  const songs = [upload('Night - Acoustic'), upload('River - Acoustic', 'Mara', 202)];
  assert.equal(foldUploads(songs).length, 2);
});

for (const title of [
  'Bandana slowed',
  'Bandana ( s l o w e d )',
  'Bandana <grave + speed>',
  'Бандана (замедленная)',
])
  check(`a changed speed makes a fan version: "${title}"`, () => {
    assert.equal(isRepaced({ title }), true);
    assert.equal(isVariant(upload(title)), true);
  });

for (const title of [
  ...['Instrumental', 'instrumental version', 'инструментал', 'минусовка'].flatMap((mark) => [
    `${SONG} (${mark})`,
    `${SONG} [${mark}]`,
    `${SONG} - ${mark}`,
    `${SONG} ${mark}`,
  ]),
  'Повод (минус)',
])
  check(`nobody sings: "${title}"`, () => {
    assert.ok(isCalledWordless({ title }));
  });

for (const [a, b] of [
  ['Ёлка', 'Елка'],
  // macOS names files with the mark of "й" apart from the letter.
  ['Мой', 'Мо\u0438\u0306'],
  ['Beyonc\u00e9 Song', 'Beyonce\u0301 Song'],
  ['Мо\u0301лния', 'Молния'],
  ['QUIET ROOMS', 'quiet rooms'],
  ['Quiet  Rooms', 'Quiet Rooms'],
  ['Quiet Rooms!', 'Quiet Rooms'],
  ['Don’t Stop', "Don't Stop"],
]) {
  const name = `"${a}" in two spellings`;
  check(`search: ${name}`, () => {
    assert.ok(listSearch(a)(b) && listSearch(b)(a));
  });
  check(`lyrics: ${name}`, () => {
    assert.equal(titleKey(a), titleKey(b));
    assert.ok(isSameSong({ title: a, artist: 'Mara' }, { title: b, artist: 'Mara' }));
  });
  check(`wave: ${name}`, () => {
    assert.equal(songKey(upload(a)), songKey(upload(b)));
    assert.equal(foldUploads([upload(a), upload(b)]).length, 1);
  });
  check(`import: ${name}`, () => {
    assert.equal(normalize(a), normalize(b));
    assert.equal(score(a, b), score(b, b));
  });
  check(`playlist: ${name}`, () => {
    assert.equal(copiesIn(placesOf([upload(a), upload(b)]), () => 'Mara').size, 1);
  });
}

check('import: a song whose whole name is in brackets', () => {
  assert.ok(score('(Nice Dream)', '(Nice Dream)') >= score(SONG, SONG));
});
check('import: "One" is not "Stone"', () => {
  assert.ok(score('One', 'Stone') < score('One', 'One'));
});

for (const title of ODD)
  check(`no module breaks at ${JSON.stringify(title)}`, () => {
    const track = upload(title);
    parseTextList(title);
    score(title, SONG);
    score(SONG, title);
    songKey(track);
    sameSong(track, track);
    gluedNames(title);
    severalSing(title);
    sameArtist(title, title);
    listSearch(title)(title, null, undefined);
    assert.equal(isVariant(track), false);
    assert.equal(isRepaced({ title }), false);
    assert.equal(isCalledWordless({ title }), false);
    assert.equal(dedupeSongs([track, upload(SONG)]).length, 2);
    assert.equal(copiesIn(placesOf([track, upload(SONG)]), () => 'Mara').size, 0);
    // A name that was there does not turn into nothing.
    if (title.trim()) assert.ok(bareTitle(title) && withoutPace(title) && read(title));
  });

for (const empty of ['', ' ', '()', '🔥'])
  check(`a title without letters is not every song: ${JSON.stringify(empty)}`, () => {
    assert.ok(!sameTitle(empty, SONG) && !sameTitle(SONG, empty));
    assert.ok(!isSameSong({ title: empty }, { title: SONG }));
    assert.ok(!isSameSong({ title: SONG }, { title: empty }));
    assert.ok(score(empty, SONG) < 0 && score(SONG, empty) < 0);
    assert.ok(!sameArtist(empty, 'Mara') && !sameArtist('Mara', empty));
  });

check('a long and tangled title is read in no time', () => {
  for (const title of LONG) {
    const track = upload(title);
    const start = performance.now();
    parseTextList(title);
    score(title, title);
    isVariant(track);
    songKey(track);
    read(title);
    bareTitle(title);
    gluedNames(title);
    isSameSong({ title }, { title: SONG });
    listSearch(title)(title);
    copiesIn(placesOf([track, upload(title)]), () => title);
    const ms = Math.round(performance.now() - start);
    assert.ok(ms < 2_000, `${ms} ms for ${JSON.stringify(title.slice(0, 12))}`);
  }
});

check.done();
