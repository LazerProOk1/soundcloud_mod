import assert from 'node:assert/strict';
import test from 'node:test';
import { readSong, severalSing } from '../song-name.ts';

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
