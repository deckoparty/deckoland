// The Decko's walk on the real desktop. It never moves or changes anything: it only strolls between the
// icons and windows it is told about, and opens an icon when you press "열어보기".
(() => {
  const T = window.__TAURI_INTERNALS__;
  const call = (cmd, args) => (T ? T.invoke(cmd, args) : Promise.resolve());
  const $ = (id) => document.getElementById(id);
  const petEl = $('pet');
  const bodyEl = $('body');
  const sprite = $('sprite');
  const bubble = $('bubble');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let info = null;
  let dpr = window.devicePixelRatio || 1;
  let scan = { icons: [], windows: [], taskbar: null };
  let name = '덱코';

  const pet = { x: 200, y: 400, face: 1, mode: 'idle', until: 0, target: null, speed: 74, perch: null, ask: null };
  let last = performance.now();
  let drag = null;
  let bubbleUntil = 0;

  // Scanner rectangles are physical screen pixels; the page works in CSS pixels from the overlay's corner.
  const css = (r) => ({ ...r, x: (r.x - info.x) / dpr, y: (r.y - info.y) / dpr, w: r.w / dpr, h: r.h / dpr });
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const view = () => ({ w: info.w / dpr, h: info.h / dpr });

  function icons() {
    return scan.icons.map((i) => ({ ...css(i), name: i.name }));
  }
  function wins() {
    // Windows with some sky above them, so the Decko is not standing off-screen.
    return scan.windows.map((w) => ({ ...css(w), title: w.title })).filter((w) => w.w > 240 && w.y > 110);
  }
  function primary() {
    return css(info.primary);
  }

  function say(text, ms = 3200, buttons = null) {
    bubble.replaceChildren(document.createTextNode(text));
    if (buttons) {
      const row = document.createElement('div');
      row.className = 'row';
      for (const [label, ghost, fn] of buttons) {
        const b = document.createElement('button');
        b.textContent = label;
        if (ghost) b.className = 'ghost';
        b.onclick = (e) => {
          e.stopPropagation();
          fn();
        };
        row.append(b);
      }
      bubble.append(row);
    }
    bubble.hidden = false;
    bubbleUntil = performance.now() + ms;
  }
  function hush() {
    bubble.hidden = true;
    pet.ask = null;
  }

  function setMode(mode, seconds) {
    pet.mode = mode;
    pet.until = performance.now() + seconds * 1000;
    const cls = bodyEl.parentElement.classList;
    cls.toggle('walking', mode === 'walk');
    cls.toggle('sit', mode === 'sit');
    cls.toggle('nap', mode === 'nap');
  }

  function walkTo(x, y, then) {
    pet.target = { x, y, then };
    pet.perch = null;
    setMode('walk', 120);
  }

  function decide() {
    hush();
    const roll = Math.random();
    const list = icons();
    const roofs = wins();
    const bar = scan.taskbar ? css(scan.taskbar) : null;
    if (roll < 0.5 && list.length) {
      const icon = pick(list);
      const left = Math.random() < 0.5;
      const x = left ? icon.x - 26 : icon.x + icon.w + 26;
      const y = icon.y + icon.h * 0.78;
      walkTo(x, y, () => lookAt(icon));
    } else if (roll < 0.7 && roofs.length) {
      const win = pick(roofs);
      const dx = rand(40, win.w - 40);
      walkTo(win.x + dx, win.y + 2, () => perchOn(win, dx));
    } else if (roll < 0.82 && bar) {
      walkTo(rand(bar.x + 60, bar.x + bar.w - 60), bar.y + 2, () => sit('여기 앉으면 다 보여요~', 6));
    } else if (roll < 0.9) {
      setMode('nap', rand(6, 10));
      say('zZ…', 4000);
    } else {
      const p = primary();
      walkTo(rand(p.x + 80, p.x + p.w - 80), rand(p.y + 160, p.y + p.h - 120), () => setMode('idle', rand(1.5, 3.5)));
    }
  }

  function lookAt(icon) {
    pet.face = icon.x + icon.w / 2 >= pet.x ? 1 : -1;
    setMode('idle', 6);
    const title = icon.name;
    if (Number.isSafeInteger(icon.id) && Math.random() < 0.4) {
      pet.ask = icon.id;
      say(`${title}…\n열어볼까요?`, 7000, [
        ['열어보기', false, () => openIt(icon.id)],
        ['다음에', true, hush],
      ]);
    } else {
      say(pick([`${title} 구경 중!`, `이게 뭐지? ${title}`, `${title}… 두근두근`]), 4200);
    }
  }

  async function openIt(id) {
    hush();
    const ok = await call('open_item', { id }).catch(() => false);
    say(ok ? '짜잔, 열었어요!' : '앱을 열지 않았어요.', 2600);
    setMode('idle', 3);
  }

  function perchOn(win, dx) {
    pet.perch = { id: win.id, dx };
    sit(`${win.title.slice(0, 18)} 위에 올라왔어요`, rand(7, 11));
  }

  function sit(text, seconds) {
    setMode('sit', seconds);
    say(text, 3600);
  }

  function follow() {
    // Keep riding a window that moves; drop down when it closes.
    if (!pet.perch) return;
    const win = wins().find((w) => w.id === pet.perch.id);
    if (!win) {
      pet.perch = null;
      const bar = scan.taskbar ? css(scan.taskbar) : null;
      say('어라, 창이 사라졌어요!', 2500);
      if (bar) walkTo(pet.x, bar.y + 2, () => setMode('idle', 2));
      else setMode('idle', 1);
      return;
    }
    pet.x = win.x + Math.min(pet.perch.dx, win.w - 20);
    pet.y = win.y + 2;
  }

  function step(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (info && !drag) {
      if (pet.mode === 'walk' && pet.target) {
        const dx = pet.target.x - pet.x;
        const dy = pet.target.y - pet.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 4) {
          const then = pet.target.then;
          pet.target = null;
          setMode('idle', 1);
          then?.();
        } else {
          const move = Math.min(dist, pet.speed * dt * (calm ? 1.4 : 1));
          pet.x += (dx / dist) * move;
          pet.y += (dy / dist) * move;
          if (Math.abs(dx) > 2) pet.face = dx > 0 ? 1 : -1;
        }
      } else if (now > pet.until) {
        decide();
      }
      if (pet.mode === 'sit') follow();
      if (!bubble.hidden && now > bubbleUntil && !pet.ask) hush();
      if (pet.ask && now > bubbleUntil) hush();
    }
    paint();
    requestAnimationFrame(step);
  }

  function paint() {
    petEl.style.transform = `translate(${pet.x.toFixed(1)}px, ${pet.y.toFixed(1)}px)`;
    bodyEl.style.transform = `translateX(-50%) scaleX(${pet.face})`;
    if (!bubble.hidden) {
      const h = bodyEl.getBoundingClientRect().height || 76;
      bubble.style.left = `${Math.max(120, Math.min(view().w - 120, pet.x))}px`;
      bubble.style.top = `${Math.max(bubble.offsetHeight + 14, pet.y - h - 12)}px`;
    }
  }

  // ---- mouse: the shell only forwards the mouse while the cursor is over the Decko or its bubble ----
  function hitRects() {
    const out = [];
    for (const el of [bodyEl, bubble]) {
      if (el.hidden) continue;
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      const pad = 6;
      out.push({
        x: info.x + (r.left - pad) * dpr,
        y: info.y + (r.top - pad) * dpr,
        w: (r.width + pad * 2) * dpr,
        h: (r.height + pad * 2) * dpr,
      });
    }
    return out;
  }
  let sent = '';
  setInterval(() => {
    if (!info) return;
    const rects = hitRects();
    const key = JSON.stringify(rects.map((r) => [r.x | 0, r.y | 0, r.w | 0, r.h | 0]));
    if (key !== sent) {
      sent = key;
      call('set_walk_hit', { rects }).catch(() => {});
    }
  }, 50);

  function heart() {
    const h = document.createElement('div');
    h.className = 'heart';
    h.textContent = '💗';
    h.style.left = `${pet.x - 10 + rand(-14, 14)}px`;
    h.style.top = `${pet.y - 90}px`;
    document.body.append(h);
    setTimeout(() => h.remove(), 1200);
  }

  bodyEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    bodyEl.setPointerCapture(e.pointerId);
    drag = { moved: false, sx: e.clientX, sy: e.clientY, ox: pet.x, oy: pet.y };
  });
  bodyEl.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 5) {
      drag.moved = true;
      pet.target = null;
      pet.perch = null;
      setMode('idle', 999);
      bodyEl.classList.add('drag');
      say('우와~!', 60000);
    }
    if (drag.moved) {
      pet.x = e.clientX;
      pet.y = e.clientY + 30;
    }
  });
  bodyEl.addEventListener('pointerup', () => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    bodyEl.classList.remove('drag');
    if (moved) {
      say('여기도 좋네요!', 2200);
      setMode('idle', 3);
    } else {
      heart();
      bodyEl.parentElement.classList.add('hop');
      setTimeout(() => bodyEl.parentElement.classList.remove('hop'), 520);
      say(pick(['헤헤', '쓰다듬어 줘서 고마워요!', '산책 중이에요~']), 2200);
    }
  });
  bodyEl.addEventListener('dblclick', () => call('go_home').catch(() => {}));

  async function refresh() {
    const latest = await call('get_walk_scan').catch(() => null);
    if (latest) scan = latest;
  }

  async function start() {
    info = await call('get_walk_info').catch(() => null);
    if (!info) return;
    dpr = window.devicePixelRatio || info.scale || 1;
    sprite.src = info.image;
    name = info.name;
    await refresh();
    setInterval(refresh, 1500);
    // Appear on the primary monitor's taskbar, like stepping out of the home window.
    const p = primary();
    const bar = scan.taskbar ? css(scan.taskbar) : null;
    pet.x = p.x + p.w * 0.5;
    pet.y = bar ? bar.y + 2 : p.y + p.h - 60;
    say(`${name}, 산책 나왔어요!\n(두 번 누르거나 트레이에서 집으로)`, 4200);
    setMode('idle', 3);
    requestAnimationFrame(step);
  }

  if (T) start();
})();
