'use strict';

// Run the unmodified browser script in isolation. Only browser services are
// stubbed: all input handlers, scoring and state transitions come from game.js.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../game.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');

function createGame() {
  let now = 0;
  let frame;
  const intervals = [];
  const timeouts = [];
  const elements = new Map();
  const arcs = [];
  const context = {};
  for (const method of ['clearRect', 'fillRect', 'strokeRect', 'beginPath',
    'moveTo', 'lineTo', 'stroke', 'fill', 'fillText', 'setLineDash']) {
    context[method] = () => {};
  }
  context.arc = (x, y, radius) => arcs.push({ x, y, radius });

  // Use the real HTML IDs/classes so a missing or renamed control fails tests.
  for (const match of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const classes = new Set((match[0].match(/class="([^"]*)"/)?.[1] || '').split(/\s+/));
    const listeners = new Map();
    let text = '';
    const element = {
      get textContent() { return text; },
      set textContent(value) { text = String(value); },
      innerHTML: '', style: {}, disabled: false, value: '',
      classList: {
        toggle(name, force) {
          if (force) classes.add(name); else classes.delete(name);
        },
        contains: name => classes.has(name)
      },
      addEventListener(type, handler) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(handler);
      },
      dispatchEvent(event) {
        for (const handler of listeners.get(event.type) || []) handler(event);
      },
      click() { if (!this.disabled) this.dispatchEvent({ type: 'click' }); }
    };
    elements.set(match[1], element);
  }
  const canvas = elements.get('game');
  Object.assign(canvas, {
    // Nonzero offsets, borders and half-size content exercise canvasPos too.
    clientLeft: 2, clientTop: 2, clientWidth: 400, clientHeight: 260,
    getBoundingClientRect: () => ({ left: 40, top: 80 }),
    getContext: () => context
  });
  const storage = new Map();
  const math = Object.create(Math);
  math.random = () => 0.5; // anchor 6, zero jitter: target (260, 300)
  const sandbox = {
    document: { getElementById: id => {
      if (!elements.has(id)) throw new Error('Unknown element: ' + id);
      return elements.get(id);
    } },
    window: { addEventListener() {} },
    location: { search: '' },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value))
    },
    Math: math,
    performance: { now: () => now },
    setInterval: (fn, ms) => intervals.push({ fn, ms }),
    setTimeout: (fn, ms) => timeouts.push({ fn, at: now + ms }),
    requestAnimationFrame: fn => { frame = fn; }
  };
  vm.runInNewContext(source, sandbox, { filename: 'game.js' });

  function el(id) { return elements.get(id); }
  function tick() {
    for (const timer of intervals) timer.fn();
    for (let i = timeouts.length - 1; i >= 0; i--) {
      if (timeouts[i].at <= now) timeouts.splice(i, 1)[0].fn();
    }
  }
  return {
    el,
    click: id => el(id).click(),
    text: id => el(id).textContent,
    visible: screen => !el('screen-' + screen).classList.contains('hidden'),
    target: { x: 260, y: 300 },
    throwAt(x = 260, y = 300) {
      const rect = canvas.getBoundingClientRect();
      canvas.dispatchEvent({ type: 'click',
        clientX: rect.left + canvas.clientLeft + x * canvas.clientWidth / 800,
        clientY: rect.top + canvas.clientTop + y * canvas.clientHeight / 520 });
    },
    // A single timer delivery after a clock jump models throttled callbacks.
    // elapse deliberately does NOT deliver it, to test input/timer races.
    elapse(ms) { now += ms; },
    tickAfter(ms = 0) { now += ms; tick(); },
    renderAfter(ms = 0) {
      now += ms;
      arcs.length = 0;
      frame(now);
      return arcs.slice();
    }
  };
}

module.exports = { createGame };
