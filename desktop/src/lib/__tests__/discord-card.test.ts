import assert from 'node:assert/strict';
import test from 'node:test';
import { type DiscordCardChoice, discordCard } from '../discord-card.ts';

const track = { title: 'Freaks', artist: 'Surf Curse', cover: 'c.jpg', url: 'https://x/y' };
const choice: DiscordCardChoice = {
  mode: 'track',
  status: 'artist',
  cover: true,
  time: true,
  button: true,
  hidePaused: false,
};

test('a playing track shows everything that is on', () => {
  assert.deepEqual(discordCard(track, true, choice, 'Paused'), {
    details: 'Freaks',
    state: 'Surf Curse',
    cover: 'c.jpg',
    time: true,
    button: 'https://x/y',
    status: 'artist',
  });
});

test('a pause is told in words or hides the card', () => {
  const card = discordCard(track, false, choice, 'Paused');
  assert.equal(card?.state, 'Paused');
  assert.equal(card?.time, false);
  assert.equal(card?.status, 'app');
  assert.equal(discordCard(track, false, { ...choice, hidePaused: true }, 'Paused'), null);
});

test('activity only never tells the title', () => {
  const card = discordCard(track, true, { ...choice, mode: 'activity', status: 'track' }, 'Paused');
  assert.equal(card?.details, '');
  assert.equal(card?.state, '');
  assert.equal(card?.status, 'app');
});

test('artist only never tells the title in the member list', () => {
  const card = discordCard(track, true, { ...choice, mode: 'artist', status: 'track' }, 'Paused');
  assert.equal(card?.details, 'Surf Curse');
  assert.equal(card?.status, 'app');
});
