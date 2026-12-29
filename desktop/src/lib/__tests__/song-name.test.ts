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
