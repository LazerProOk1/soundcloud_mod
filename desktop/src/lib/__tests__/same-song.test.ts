import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isSameSong,
  isWordless,
  leadArtist,
  mostNamed,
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
