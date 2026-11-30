'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame } = require('./helpers/game-harness');

// Expected values are explicit game rules, not imported constants or a copy of
// the scoring formula. No wall-clock sleeps, private state access or test hooks.
function start(utility = 'smoke') {
  const game = createGame();
  assert.equal(game.visible('start'), true);
  game.click('btn-play');
  game.click('btn-' + utility);
  return game;
}

function land(game, dx = 0, dy = 0) {
  game.throwAt(game.target.x + dx, game.target.y + dy);
  game.tickAfter(450);
}

function finishTimeouts(game, count) {
  for (let i = 0; i < count; i++) {
    game.tickAfter(8000);
    game.tickAfter(950);
  }
}

function assertStats(game, accuracy, streak) {
  assert.match(game.el('score-stats').innerHTML, new RegExp('Avg accuracy <b>' + accuracy + '%</b>'));
  assert.match(game.el('score-stats').innerHTML, new RegExp('Best streak <b>' + streak + '</b>'));
  assert.match(game.el('score-stats').innerHTML, /Rounds <b>8<\/b>/);
}

for (const utility of ['smoke', 'flash']) {
  const points = utility === 'smoke' ? 125 : 250;
  test(utility + ': exactly eight rounds, perfect totals, and no ninth round', () => {
    const game = start(utility);
    for (let round = 1; round <= 8; round++) {
      assert.equal(game.visible('play'), true);
      assert.equal(game.text('hud-round'), round + '/8');
      assert.equal(game.text('hud-score'), String((round - 1) * points));
      land(game);
      assert.equal(game.text('hud-score'), String(round * points));
      assert.equal(game.text('hud-streak'), String(round));
      game.tickAfter(949);
      assert.equal(game.visible('play'), true);
      assert.equal(game.text('hud-round'), round + '/8');
      game.tickAfter(1);
    }
    assert.equal(game.visible('score'), true);
    assert.equal(game.visible('play'), false);
    assert.equal(game.text('score-big'), String(8 * points));
    assertStats(game, 100, 8);
    game.throwAt();
    game.tickAfter(100000);
    assert.equal(game.visible('score'), true);
    assert.equal(game.text('score-big'), String(8 * points));
    assert.equal(game.text('hud-round'), '8/8');
  });
}

// Inclusive perfect radius, just outside it, linear falloff, rounding,
// falloff boundary, and clamping. Accuracy has its own falloff (a zero-point
// throw can still have a little accuracy); utility radius is visual, not a
// hard scoring cutoff. dx/dy also check Euclidean rather than axis distance.
const scoringCases = [
  ['smoke', 0, 0, 125, 100],
  ['smoke', 20, 0, 107, 82],
  ['smoke', 20.1, 0, 82, 82],
  ['smoke', 33, 44, 50, 51],
  ['smoke', 70, 0, 36, 37],
  ['smoke', 109, 0, 1, 2],
  ['smoke', 110, 0, 0, 1],
  ['smoke', 300, 0, 0, 0],
  ['flash', 0, 0, 250, 100],
  ['flash', 12, 0, 210, 81],
  ['flash', 12.1, 0, 160, 81],
  ['flash', 26, 0, 113, 58],
  ['flash', -18, -24, 100, 52],
  ['flash', 59, 0, 3, 6],
  ['flash', 60, 0, 0, 4],
  ['flash', 300, 0, 0, 0]
];
for (const [utility, dx, dy, points, accuracy] of scoringCases) {
  test(`${utility}: offset (${dx}, ${dy}) scores ${points} with ${accuracy}% accuracy`, () => {
    const game = start(utility);
    for (let round = 1; round <= 8; round++) {
      land(game, dx, dy);
      assert.equal(game.text('hud-score'), String(points * round));
      game.tickAfter(950);
    }
    assert.equal(game.text('score-big'), String(points * 8));
    assertStats(game, accuracy, points > 0 ? 8 : 0);
  });
}

test('flight lasts 450 ms; repeat clicks and timer deliveries cannot double-score', () => {
  const game = start();
  game.throwAt();
  game.throwAt(30, 30); // cannot replace the projectile
  game.tickAfter(449);
  assert.equal(game.text('hud-score'), '0');
  game.tickAfter(1);
  assert.equal(game.text('hud-score'), '125');
  game.throwAt(); // cannot throw during feedback
  game.tickAfter(0);
  game.tickAfter(949);
  assert.equal(game.text('hud-score'), '125');
  assert.equal(game.text('hud-round'), '1/8');
  game.tickAfter(1);
  assert.equal(game.text('hud-round'), '2/8');
  assert.equal(game.text('hud-score'), '125');
});

test('all eight timeouts award zero and end the session', () => {
  const game = start();
  game.tickAfter(7999);
  assert.equal(game.text('hud-round'), '1/8');
  game.tickAfter(1);
  assert.equal(game.text('hud-time'), '0.0');
  assert.equal(game.el('round-bar-fill').style.width, '0%');
  game.throwAt(); // cannot throw after the timeout was processed
  game.tickAfter(949);
  assert.equal(game.text('hud-round'), '1/8');
  game.tickAfter(1);
  assert.equal(game.text('hud-round'), '2/8');
  finishTimeouts(game, 7);
  assert.equal(game.visible('score'), true);
  assert.equal(game.text('score-big'), '0');
  assertStats(game, 0, 0);
  assert.match(game.el('score-stats').innerHTML, /Time <b>1:11<\/b>/);
});

for (const delay of [8000, 8001, 9000]) {
  test(`click at ${delay} ms cannot bypass an undelivered deadline timer`, () => {
    const game = start();
    game.elapse(delay); // no interval callback yet
    game.throwAt();
    game.tickAfter(450);
    assert.equal(game.text('hud-score'), '0');
    game.tickAfter(950);
    assert.equal(game.text('hud-round'), '2/8');
  });
}

test('throw just before deadline still lands even after the deadline', () => {
  const game = start();
  game.elapse(7999);
  game.throwAt();
  game.tickAfter(450);
  assert.equal(game.text('hud-score'), '125');
  game.tickAfter(950);
  assert.equal(game.text('hud-round'), '2/8');
});

test('misses and timeouts break streaks, preserve best streak, and count toward average', () => {
  const game = start();
  for (let round = 0; round < 2; round++) {
    land(game);
    game.tickAfter(950);
  }
  land(game, 300);
  assert.equal(game.text('hud-streak'), '0');
  game.tickAfter(950);
  land(game);
  assert.equal(game.text('hud-streak'), '1');
  game.tickAfter(950);
  game.tickAfter(8000);
  assert.equal(game.text('hud-streak'), '0');
  game.tickAfter(950);
  finishTimeouts(game, 3);
  assert.equal(game.text('score-big'), '375');
  assertStats(game, 38, 2); // 300 / 8, rounded
});

for (const [from, to, first, second, radius] of [
  ['smoke', 'flash', 125, 250, 70],
  ['flash', 'smoke', 250, 125, 26]
]) {
  test(`switch ${from} to ${to} in flight only affects the next throw`, () => {
    const game = start(from);
    game.throwAt();
    game.click('btn-' + to);
    assert.equal(game.el('btn-' + to).classList.contains('selected'), true);
    assert.equal(game.el('btn-' + from).classList.contains('selected'), false);
    game.tickAfter(450);
    assert.equal(game.text('hud-score'), String(first));
    const arcs = game.renderAfter(500);
    assert.ok(arcs.some(arc => arc.x === 260 && arc.y === 300 && arc.radius === radius),
      'landing effect must retain the thrown utility radius');
    game.tickAfter(450);
    assert.match(game.text('round-hint'), new RegExp(to.toUpperCase()));
    land(game);
    assert.equal(game.text('hud-score'), String(first + second));
  });
}

test('utility selection while aiming updates the hint and uses the selected scoring', () => {
  const game = start();
  game.click('btn-flash');
  assert.match(game.text('round-hint'), /FLASH/);
  land(game);
  assert.equal(game.text('hud-score'), '250');
});

test('rendering does not land projectiles or advance rounds; a delayed tick resolves once', () => {
  const game = start();
  game.throwAt();
  game.renderAfter(5000);
  assert.equal(game.text('hud-score'), '0');
  game.tickAfter();
  assert.equal(game.text('hud-score'), '125');
  assert.equal(game.text('hud-round'), '1/8');
  game.tickAfter();
  assert.equal(game.text('hud-score'), '125');
  game.tickAfter(950);
  assert.equal(game.text('hud-round'), '2/8');
});

test('replay clears previous score, accuracy, streaks and save status', () => {
  const game = start('flash');
  for (let round = 0; round < 8; round++) {
    land(game);
    game.tickAfter(950);
  }
  game.el('input-name').value = 'TST';
  game.click('btn-save');
  assert.equal(game.el('btn-save').disabled, true);
  game.click('btn-again');
  assert.equal(game.visible('play'), true);
  assert.equal(game.text('hud-round'), '1/8');
  assert.equal(game.text('hud-score'), '0');
  assert.equal(game.text('hud-streak'), '0');
  assert.equal(game.el('btn-save').disabled, false);
  assert.equal(game.text('save-msg'), '');
  finishTimeouts(game, 8);
  assert.equal(game.text('score-big'), '0');
  assertStats(game, 0, 0);
});
