import assert from 'node:assert/strict';
import test from 'node:test';
import { bareTitle, gluedNames, readSong, severalSing } from '../song-name.ts';

const song = (title: string, ...names: string[]) => {
  const { artist, title: name } = readSong(title, names, names.length > 1);
  return artist ? `${artist} | ${name}` : name;
};

test('finds the song in the title of an upload', () => {
  assert.equal(song('Toxi$ - DANTE', 'Toxis', 'Rap Channel'), 'Toxi$ | DANTE');
  assert.equal(song('Surf Curse-Freaks', 'Surf Curse', 'Ash'), 'Surf Curse | Freaks');
  assert.equal(
    song('Overdose Чувств / True Version / Овердоз', 'темный принц', 'navarak'),
    'Overdose Чувств (True Version)',
  );
  assert.equal(
    song('Aarne & FEDUK & Scally Milano – Мечты', 'Aarne', 'Rap'),
    'Aarne & FEDUK & Scally Milano | Мечты',
  );
  assert.equal(
    song('Лепс - Григорий Лепс - Рюмка Водки На Столе', 'Лепс', 'x'),
    'Лепс | Рюмка Водки На Столе',
  );
  assert.equal(song('Браво - Любите, Девушки', 'Браво (Bravo)', 'x'), 'Браво | Любите, Девушки');
  assert.equal(song('t.A.T.u - All The Things', 't.A.T.u.', 'x'), 't.A.T.u | All The Things');
  assert.equal(song('GHOSTEMANE - AI', 'Ghostemane', 'x'), 'GHOSTEMANE | AI');
});

test('understands a title written the other way round', () => {
  assert.equal(
    song('I like the way you kiss me - Artemas SLOWED', 'Artemas', 'x'),
    'Artemas | I like the way you kiss me (SLOWED)',
  );
  assert.equal(
    song('Firework Hardstyle - prodarvee', 'prodarvee'),
    'prodarvee | Firework Hardstyle',
  );
});

test('believes the title when nobody knows the artist, but not over the server', () => {
  assert.equal(song('Jasper Forks - River Flows', 'Some Channel'), 'Jasper Forks | River Flows');
  assert.equal(song('Hide Away - Remix', 'Synapson'), 'Hide Away (Remix)');
  assert.equal(
    song('MONTAGEM FEARLESS - Slowed', 'MONTAGEM FEARLESS', 'x'),
    'MONTAGEM FEARLESS (Slowed)',
  );
  assert.equal(song('Left - Right', 'Somebody', 'Channel'), 'Left - Right');
  assert.equal(
    song('imase - NIGHT DANCER (Henicson Remix)', 'Henicson', 'Henicson'),
    'imase | NIGHT DANCER (Henicson Remix)',
  );
});

test('takes away only what is not a part of the name', () => {
  assert.equal(song('Dai Dai (Official Audio)', 'Shakira'), 'Dai Dai');
  assert.equal(song('Energy [NCS Release]', 'Elektronomia'), 'Energy');
  assert.equal(song('back to friends (reverb)', 'sombr'), 'back to friends (reverb)');
  assert.equal(song('so up (instrumental).mp3', 'x'), 'so up (instrumental)');
  assert.equal(
    song('Better Off [Dying] (prod. by IIVI)', 'x'),
    'Better Off [Dying] (prod. by IIVI)',
  );
  assert.equal(song('#HABIBATI (feat. HOFMANNITA)', 'x'), '#HABIBATI (feat. HOFMANNITA)');
  assert.equal(song('Love / Hate', 'x'), 'Love / Hate');
  assert.equal(
    song('Symphony / Message In a Bottle (X Remix)', 'x'),
    'Symphony / Message In a Bottle (X Remix)',
  );
  assert.equal(song('Anti-Hero', 'Taylor Swift'), 'Anti-Hero');
  assert.equal(song('X', 'X'), 'X');
  assert.equal(song('𝐄𝐧 𝐍𝐮𝐢𝐭', 'Videoclub'), 'En Nuit');
  assert.equal(song('Ｆｕｌｌ ½ ™', 'x'), 'Full ½ ™');
});

test('counts the performers', () => {
  assert.ok(severalSing('Aarne & FEDUK'));
  assert.ok(severalSing('GSPD х Lida'));
  assert.ok(!severalSing('Toxi$'));
});

test('bareTitle leaves the name by which a server knows the song', () => {
  for (const [upload, song] of [
    ['Animals <grave + speed\u2618\ufe0f\ud83d\udd1d>', 'Animals'],
    ['Тёплые коты [speed up] \ud83d\udc08', 'Тёплые коты'],
    ['Пьяный | Пьяный, такой красивый | speed up + Reverb', 'Пьяный'],
    ['BLAH! (Remix)┃Aura Phonk┃Viral Banger', 'BLAH!'],
    ['Gone Angels 《 Library of Ruina 》', 'Gone Angels'],
    ['Better Off Unlocked「Nightcore」', 'Better Off Unlocked'],
    ['Noite perfeita Speed up + grave', 'Noite perfeita'],
    ['Come As You Are (Remastered 2021) [HD]', 'Come As You Are'],
    ['(Keep Feeling) Fascination', '(Keep Feeling) Fascination'],
    ['drop pop candy -english ver.- (JubyPhonic + rachie)', 'drop pop candy'],
    ['Quiet Rooms - Japanese Version', 'Quiet Rooms'],
    ['Taylor - My Forever', 'Taylor - My Forever'],
    // What is left has to be a name.
    ['\ud83e\udd42\ud83e\udd42', '\ud83e\udd42\ud83e\udd42'],
    ['Grave Digger', 'Grave Digger'],
    ['All About That Bass', 'All About That Bass'],
    ['Speed', 'Speed'],
  ])
    assert.equal(bareTitle(upload), song);
});

test('gluedNames reads a dash without spaces as another name of the song', () => {
  const names = (title: string) => {
    const found = gluedNames(title);
    return found && [found.artist, found.title];
  };
  assert.deepEqual(names("MSI-You're no fun anymore"), ['MSI', "You're no fun anymore"]);
  assert.deepEqual(names('Пошлая Молли-Контракт'), ['Пошлая Молли', 'Контракт']);
  for (const title of ['Ту-лу-ла', 'ECHO', 'F-16', '777-666', 'Crusher-P'])
    assert.equal(names(title), null);
});

test('a mark after the dash belongs to the song, whoever is known', () => {
  for (const mark of [
    ...['Slowed', 'Sped Up', 'Speed Up', 'Reverb', 'Remix', 'Hardstyle Remix', 'Edit', 'Cover'],
    ...['Extended Mix', 'True Version', 'Instrumental', 'Acoustic', 'Live', 'Demo', 'Bootleg'],
    ...['Mashup', 'Nightcore', '8D', 'Extended', 'Flip', 'VIP', 'Remaster', 'Remastered'],
    ...['Part 2', 'Pt. 2', 'Vol. 3', 'Ремикс', 'Кавер', 'Минус', 'Другая версия', 'Часть 2'],
  ]) {
    assert.equal(song(`Quiet Rooms - ${mark}`, 'Some Channel'), `Quiet Rooms (${mark})`);
    assert.equal(song(`Mara - Quiet Rooms - ${mark}`, 'Mara'), `Mara | Quiet Rooms (${mark})`);
  }
  // Longer than a mark ever is.
  assert.equal(song('Mara - Live and Let Die', 'Mara'), 'Mara | Live and Let Die');
  assert.equal(song('Quiet Rooms - (Slowed)', 'x'), 'Quiet Rooms (Slowed)');
});

test('"Song - Artist" with everything that is written after the artist', () => {
  for (const [tail, version] of [
    ['SLOWED', 'SLOWED'],
    ['super slowed', 'super slowed'],
    ['ultra slowed reverb', 'ultra slowed reverb'],
    ['(sped up)', 'sped up'],
    ['speed up', 'speed up'],
    ['[remix]', 'remix'],
  ])
    assert.equal(song(`Quiet Rooms - Mara ${tail}`, 'Mara'), `Mara | Quiet Rooms (${version})`);
});

test('notes for the search go away in every spelling, whatever else is in brackets stays', () => {
  for (const note of [
    ...['Official Video', 'Official Music Video', 'official audio', 'Audio', 'Video Clip', 'Clip'],
    ...['Lyrics', 'Lyric Video', 'Official Lyrics', 'Visualizer', 'Official Visualiser', 'HD'],
    ...['HQ', '4K', 'Official Video HD', 'Official 4K Video', 'Explicit', 'OUT NOW', 'Free DL'],
    ...['Free Download', 'NCS Release', 'Премьера клипа 2024', 'Клип', 'Официальный клип'],
    ...['Текст', 'текст песни', 'Audio HQ', 'Video 4k'],
  ])
    for (const title of [
      `Quiet Rooms (${note})`,
      `Quiet Rooms [${note}]`,
      `Quiet Rooms【${note}】`,
    ])
      assert.equal(song(title, 'x'), 'Quiet Rooms', title);
  for (const note of ['Official Remix', 'Live Video Mix', 'HD Dub', 'Audiophile', 'Lyrics by Bo'])
    assert.equal(song(`Quiet Rooms (${note})`, 'x'), `Quiet Rooms (${note})`);
  assert.equal(song('(Official Video)', 'x'), '(Official Video)');
  for (const end of ['mp3', 'wav', 'FLAC', 'm4a', 'ogg'])
    assert.equal(song(`Quiet Rooms.${end}`, 'x'), 'Quiet Rooms');
  assert.equal(song('Quiet Rooms #rap #new_wave', 'x'), 'Quiet Rooms');
  assert.equal(song('Quiet_Rooms_Part', 'x'), 'Quiet Rooms Part');
  assert.equal(song('Quiet Rooms my_mix', 'x'), 'Quiet Rooms my_mix');
  assert.equal(song('  Quiet   Rooms  ', 'x'), 'Quiet Rooms');
  assert.equal(song('River / Река / Rivière', 'x'), 'River');
});

test('every dash divides the artist from the song, and every sign joins performers', () => {
  for (const dash of [' - ', ' – ', ' — ', ' ‒ ', ' ― ', ' -- ', ' -', '- ', ' // '])
    assert.equal(song(`Mara${dash}Quiet Rooms`, 'Mara'), 'Mara | Quiet Rooms', dash);
  for (const and of [', ', ' & ', ' + ', ' / ', ' x ', ' X ', ' х ', ' × ', ' feat. ', ' ft '])
    for (const names of [`Mara${and}Bo`, `Bo${and}Mara`]) {
      assert.equal(song(`${names} - Quiet Rooms`, 'Mara', 'x'), `${names} | Quiet Rooms`);
      assert.ok(severalSing(names), names);
    }
  assert.ok(severalSing('Мара и Бо') && severalSing('Mara and Bo'));
  for (const one of ['Mara', 'Lil Nas X', 'Anderson', 'Мария', 'Mara,', '& Mara', ''])
    assert.ok(!severalSing(one), one);
});

test('a name is known however its letters are written', () => {
  for (const [written, known] of [
    ['Тoxis', 'Toxi$'],
    ['P@ncho', 'Pancho'],
    ['𝐌𝐚𝐫𝐚', 'Mara'],
    ['M.A.R.A', 'MARA'],
    ['Mara', 'Mara (Official)'],
    ['Mara', 'Mara [RU]'],
  ])
    assert.equal(readSong(`Quiet Rooms - ${written}`, [known], true).title, 'Quiet Rooms', written);
  // A part of a name is not the name.
  assert.equal(song('Quiet Rooms - Mar', 'Mara', 'x'), 'Quiet Rooms - Mar');
});

test('a dash without spaces divides only after a known name', () => {
  assert.equal(song('Mara-Quiet Rooms', 'Mara'), 'Mara | Quiet Rooms');
  assert.equal(song('Mara-Quiet Rooms', 'Bo'), 'Mara-Quiet Rooms');
  assert.equal(song('Mara-', 'Mara'), 'Mara-');
  assert.equal(song('-Mara', 'Mara'), '-Mara');
});

test('bareTitle drops up to three pairs of brackets and leaves something', () => {
  for (const [upload, name] of [
    ['Song (a) [b] （c）', 'Song'],
    ['Song (a) (b) (c) (d)', 'Song (a)'],
    ['Song {x} <y>', 'Song'],
    ['1️⃣ Song', '1 Song'],
    ['(Song)', '(Song)'],
    ['Song (Live) slowed', 'Song (Live)'],
    [`Song (${'x'.repeat(61)})`, `Song (${'x'.repeat(61)})`],
    ['Song|Live', 'Song|Live'],
    ['  Song  ', 'Song'],
    ['Song - Extended Version', 'Song'],
    ['Song ~ Russian Ver.', 'Song'],
  ])
    assert.equal(bareTitle(upload), name, upload);
});
