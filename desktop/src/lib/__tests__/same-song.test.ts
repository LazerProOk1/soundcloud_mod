import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isSameSong,
  isWordless,
  leadArtist,
  mostNamed,
  plainTitle,
  sameArtist,
  sameTitle,
  withoutArtist,
} from '../same-song.ts';

const song = (title: string, artist?: string, seconds?: number) => ({ title, artist, seconds });

test('a longer title that only begins the same is another song', () => {
  const asked = song('Million', 'kizaru', 132);
  assert.ok(!isSameSong(asked, song('Million Miles Away', 'The Offspring', 219.8)));
  assert.ok(!isSameSong(asked, song('Million', 'Enima', 214)));
  assert.ok(isSameSong(asked, song('Million', 'Big Baby Tape, kizaru', 134.8)));
});

test('one song under different names', () => {
  assert.ok(isSameSong(song('Я сошла с ума', 'Тату', 190), song('Я сошла с ума', 't.A.T.u.', 209)));
  assert.ok(isSameSong(song('En Nuit', 'Vidéoclub', 223), song('En nuit', 'VIDEOCLUB', 223)));
  assert.ok(
    isSameSong(song('Судно (Борис Рыжий)', 'Molchat Doma', 141), song('Sudno', 'Молчат Дома', 141)),
  );
  assert.ok(isSameSong(song('Song', 'some uploader', 180), song('Song', 'The Artist', 181)));
});

test('the artist may stand after the song', () => {
  const asked = { ...song('Never Be Alone - Shadrow [FNaF 4]', 'Shadrow', 209), sure: true };
  assert.ok(isSameSong(asked, song('Never Be Alone', 'Shadrow', 180)));
  assert.ok(isSameSong(asked, song('Never Be Alone (FNAF4 Song) - Shadrow', 'Shadrow', 200)));
  assert.equal(withoutArtist('Payphone - Maroon 5', 'Maroon 5'), 'Payphone');
  // Somebody else's name, or a part of the title.
  assert.equal(withoutArtist('Exmilitary - Takyon', 'Death Grips'), 'Exmilitary - Takyon');
  assert.equal(withoutArtist('Gimme - Baby', 'Big Baby Tape'), 'Gimme - Baby');
});

test('a short title belongs to many songs', () => {
  const asked = song('NOBODY', 'Aarne & Toxis & Big Baby Tape', 184.5);
  assert.ok(isSameSong(asked, song('NOBODY', 'Aarne, Toxi$, Big Baby Tape', 180.8)));
  // The same name and nearly the same length, by somebody else.
  assert.ok(!isSameSong(asked, song('Nobody', 'T DOLLAR', 182)));
  assert.ok(!isSameSong({ ...asked, sure: true }, song('Nobody', 'T DOLLAR', 184.5)));
});

test('names of performers', () => {
  assert.equal(leadArtist('Aarne & Toxis & Big Baby Tape'), 'Aarne');
  assert.equal(leadArtist('AC/DC'), 'AC');
  assert.equal(leadArtist('Пошлая Молли'), 'Пошлая Молли');
  assert.ok(sameArtist('Пошлая Молли', 'Poshlaya Molly'));
});

test('parts of a series are told apart by their length', () => {
  const by = 'The Living Tombstone';
  const found = song("Five Nights at Freddy's", by, 166);
  assert.ok(isSameSong(song("Five Nights at Freddy's 1 Song", by, 166), found));
  const again = song("Five Nights At Freddy's - Remastered", by, 168);
  assert.ok(isSameSong(song("Five Nights at Freddy's 1 Song", by, 166), again));
  assert.ok(!isSameSong(song("Five Nights at Freddy's 2 Song", by, 180), found));
});

test('finds songs of one name whoever sings them', () => {
  assert.ok(sameTitle('Million', 'MILLION (Remix)'));
  assert.ok(!sameTitle('Million', 'Billion'));
  // "й" as one sign and as two.
  assert.ok(sameTitle('Чужо\u0438\u0306', 'чужой'));
  assert.ok(!sameTitle('', 'Million'));
});

test('a song has no words when nearly all its entries say so', () => {
  const asked = { title: 'Quiet Rooms', artist: 'Mara', seconds: 200, sure: true };
  const entries = (marked: number, sung: number, title = 'Quiet Rooms', artist = 'Mara') =>
    Array.from({ length: marked + sung }, (_, i) => ({
      title,
      artist,
      seconds: 200,
      instrumental: i < marked,
    }));
  assert.ok(isWordless(asked, entries(4, 0)));
  assert.ok(isWordless(asked, entries(19, 1)), 'one entry with a foreign text');
  assert.ok(!isWordless(asked, entries(2, 18)), 'a few wrong marks');
  assert.ok(!isWordless(asked, []), 'nothing is known');
  assert.ok(!isWordless(asked, entries(5, 0, 'Quiet Rooms (Instrumental)')), 'of a sung song');
  assert.ok(!isWordless(asked, entries(5, 0, 'Quiet Rooms', 'Somebody')), 'another artist');
});

test('an artist known abroad under another spelling', () => {
  for (const [own, abroad] of [
    ['Скриптонит', 'Scriptonite'],
    ['Макс Корж', 'Max Korzh'],
    ['Хаски', 'Husky'],
    ['Агата Кристи', 'Agatha Christie'],
    ['Хлеб', 'CREAM SODA, Khleb'],
  ]) {
    assert.ok(sameArtist(own, abroad), abroad);
    assert.ok(sameArtist(abroad, own), own);
  }
  assert.ok(!sameArtist('Земфира', 'Zveri'));
  assert.ok(!sameArtist('Баста', 'Kasta'));
  // Two names in one script are compared letter by letter.
  assert.ok(!sameArtist('Haski', 'Husky'));
  assert.ok(isSameSong(song('Тает лёд', 'Грибы'), song('Тает лёд текст песни', 'Грибы')));
});

test('the song that most searches name goes first', () => {
  const [river, live, other] = [
    song('River', 'Nina Les, Ivan Poe'),
    song('River (Live)', 'Nina Les'),
    song('River', 'Somebody'),
  ];
  assert.deepEqual(mostNamed([[other, river], [live], []]), [river, other]);
  assert.deepEqual(mostNamed([]), []);
});

test('plainTitle leaves the name whatever a re-release adds', () => {
  for (const added of [
    ...[' (Live)', ' [Remix]', ' - Remastered 2011', ' - 2011 Remaster', ' - Radio Edit'],
    ...[' - Single Version', ' - Original Mix', ' - Live at Wembley', ' - Mono', ' - Stereo'],
    ...[' feat. Bo', ' ft. Bo', ' ft Bo', ' prod. Bo', ' lyrics', ' текст песни', ' – live'],
    ' (Live) - Remastered 2011',
  ])
    assert.equal(plainTitle(`Quiet Rooms${added}`), 'Quiet Rooms', added);
  for (const title of ['Alive - Again', 'Feature Film', 'Lyrics of Fury', '(Interlude)'])
    assert.equal(plainTitle(title), title);
});

test('the first of several performers, however they are joined', () => {
  for (const and of [
    ...[', ', '; ', ' & ', '/', ' • ', ' + ', ' feat. ', ' feat ', ' ft. ', ' ft ', ' x ', ' х '],
    ...[' vs ', ' vs. ', ' and ', ' и '],
  ]) {
    assert.equal(leadArtist(`Mara${and}Bo`), 'Mara', and);
    assert.ok(sameArtist(`Mara${and}Bohdan`, 'Bohdan'), and);
  }
  for (const one of ['Max Vsx', 'Sandand', '& Sons', 'Lil Nas X'])
    assert.equal(leadArtist(one), one);
});

test('a name inside another one is the same only when it is long enough', () => {
  assert.ok(sameArtist('Mara Quill', 'Mara'));
  assert.ok(!sameArtist('Bob Marley', 'Bob'));
  assert.ok(sameArtist('Bob', 'BOB'));
  assert.ok(!sameArtist(undefined, undefined) && !sameArtist('Mara', undefined));
  // How names sound abroad.
  for (const [own, abroad] of [
    ['Феникс', 'Phoenix'],
    ['Михаил', 'Mikhail'],
    ['Мартин', 'Marthin'],
    ['Кости', 'Costi'],
    ['Филипп', 'Filip'],
  ])
    assert.ok(sameArtist(own, abroad), abroad);
});

test('the limits of what one length can say', () => {
  const asked = song('Nobody', 'Some Channel', 180);
  const found = (seconds: number | undefined, title = 'Nobody', artist = 'Mara') =>
    song(title, artist, seconds);
  assert.ok(isSameSong(asked, found(182)) && isSameSong(asked, found(178)));
  assert.ok(!isSameSong(asked, found(182.1)) && !isSameSong(asked, found(undefined)));
  assert.ok(!isSameSong({ ...asked, seconds: undefined }, found(180)));
  // Fourteen letters are hardly ever shared by two songs, thirteen may be.
  assert.ok(isSameSong(song('Abcdefg hijklmn', 'x'), song('Abcdefg hijklmn', 'y')));
  assert.ok(!isSameSong(song('Abcdefg hijklm', 'x'), song('Abcdefg hijklm', 'y')));
  // One title inside the other: the artist and five seconds.
  const part = song('Quiet Rooms 1', 'Mara', 180);
  assert.ok(isSameSong(part, found(185, 'Quiet Rooms')));
  assert.ok(!isSameSong(part, found(185.1, 'Quiet Rooms')));
  assert.ok(!isSameSong(part, found(180, 'Quiet Rooms', 'Somebody')));
  // Another script: the artist and two seconds.
  const own = song('Тихие комнаты', 'Mara', 180);
  assert.ok(isSameSong(own, found(182, 'Quiet Rooms')));
  assert.ok(!isSameSong(own, found(183, 'Quiet Rooms')));
  assert.ok(!isSameSong(own, found(180, 'Quiet Rooms', 'Somebody')));
  // Two titles in one script that have nothing in common.
  assert.ok(!isSameSong(song('Silver', 'Mara', 180), song('Gold', 'Mara', 180)));
});

test('four of five entries make a song wordless, three of four do not', () => {
  const asked = { title: 'Quiet Rooms', artist: 'Mara', seconds: 200 };
  const entries = (marked: number, sung: number) =>
    Array.from({ length: marked + sung }, (_, i) => ({ ...asked, instrumental: i < marked }));
  assert.ok(isWordless(asked, entries(4, 1)));
  assert.ok(!isWordless(asked, entries(3, 1)));
  assert.ok(!isWordless(asked, entries(0, 5)));
});

test('a song named first twice goes before one that is named second three times', () => {
  const [a, b, c] = [song('One', 'A'), song('Two', 'B'), song('Three', 'C')];
  assert.deepEqual(
    mostNamed([
      [a, b],
      [a, b],
      [c, b],
    ]),
    [a, b, c],
  );
  // Of the copies of one song the first that came stays.
  const live = song('One (Live)', 'A');
  assert.deepEqual(mostNamed([[live], [a]]), [live]);
});
