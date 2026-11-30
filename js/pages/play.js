// The Play page: game setup (online, computer, friend, local) and the game screen.
import { Chess } from '../../vendor/chess.js';
import { Board, pieceHtml } from '../board.js';
import { GameSession, materialSummary } from '../game.js';
import { BOTS, botById, chooseBotMove, botThinkTime } from '../bots.js';
import { getEngine, whiteCp } from '../engine.js';
import { onlineClient } from '../online.js';
import { detectOpening } from '../openings.js';
import { play, soundForMove } from '../sound.js';
import { settings, storage, getRatings, applyRatingResult, saveGame } from '../store.js';
import { $, $$, html, esc, formatClock, timeControlLabel, categoryFor, other, sideName, toast, copyText, downloadFile, modal, sleep, uid } from '../util.js';
import { launch } from '../launch.js';
import { account, refresh as refreshAccount } from '../account.js';
import { backend } from '../backend.js';
import { openAuthDialog } from '../auth-ui.js';
import { VARIANTS, variantName, startFenFor, adjustBotMove } from '../variants.js';

const TIME_CONTROLS = [
  { group: 'Bullet', items: [[60, 0], [60, 1], [120, 1]] },
  { group: 'Blitz', items: [[180, 0], [180, 2], [300, 0]] },
  { group: 'Rapid', items: [[600, 0], [900, 10], [1800, 0]] },
];
const tcText = (base, inc) => (base ? `${base / 60 % 1 ? base + ' sec' : base / 60 + ' min'}${inc ? ` | ${inc}` : ''}` : 'No clock');

export function mount(root) {
  const net = onlineClient();
  const cleanups = [];
  const state = {
    tab: 'online', tc: [180, 0], rated: true, botId: 'ava', color: 'random', botTc: [600, 0], localTc: [0, 0], variant: 'standard',
    ...storage.get('play-setup', {}),
  };
  let session = null, board = null, userColor = 'w', bot = null, viewPly = null, thinking = false;
  let premove = null, takebackOfferedByOpponent = false;
  let clockTimer = null, botToken = 0, seeking = false, drawOfferedByOpponent = false, finished = false, ratingChange = null;

  root.innerHTML = `
    <div class="game-layout">
      <section class="board-col">
        <div class="player-bar" id="barTop"></div>
        <div class="board-holder"><div id="board"></div></div>
        <div class="player-bar" id="barBottom"></div>
      </section>
      <aside class="side-col card" id="sidePanel"></aside>
    </div>`;
  const panel = $('#sidePanel', root);

  board = new Board($('#board', root), {
    onMove: move => onUserMove(move),
    canMove: piece => canMovePiece(piece),
    canPremove: piece => canPremovePiece(piece),
    onPremove: move => { premove = move; if (!move) board.setPremove(null); },
  });
  board.setPosition(new Chess());
  cleanups.push(() => board.destroy());

  // ---------- setup ----------
  const persist = () => storage.set('play-setup', state);

  function renderBars() {
    const bottom = session ? userColor : 'w';
    const orientation = board.orientation;
    const bottomColor = orientation, topColor = other(orientation);
    for (const [id, color] of [['barTop', topColor], ['barBottom', bottomColor]]) {
      const bar = $(`#${id}`, root);
      const player = session?.players[color];
      const display = viewedGame();
      const summary = display ? materialSummary(display) : { captured: { w: [], b: [] }, diff: 0 };
      const lead = color === 'w' ? summary.diff : -summary.diff;
      const captured = summary.captured[color].map(type => pieceHtml({ color: other(color), type }, 'tiny')).join('');
      const label = player ? `${esc(player.name)}${player.rating ? ` <span class="rating">(${player.rating})</span>` : ''}` : (color === 'w' ? 'White' : 'Black');
      const avatar = player?.avatar ? esc(player.avatar) : esc((player?.name || (color === 'w' ? 'W' : 'B'))[0].toUpperCase());
      bar.dataset.color = color;
      bar.innerHTML = `<div class="avatar">${avatar}</div><div class="who"><strong>${label}</strong><div class="captured">${captured}${lead > 0 ? `<span class="lead">+${lead}</span>` : ''}</div></div><div class="clock" data-clock="${color}">${session && session.base ? formatClock(session.clocks[color]) : ''}</div>`;
      bar.classList.toggle('no-clock', !session || !session.base);
    }
    updateClocks();
  }

  function updateClocks() {
    if (!session) return;
    const clocks = session.mode === 'online' ? session.liveClocks() : session.clocks;
    for (const color of ['w', 'b']) {
      const el = $(`[data-clock="${color}"]`, root);
      if (!el || !session.base) continue;
      el.textContent = formatClock(clocks[color]);
      el.classList.toggle('active', session.clockRunning && session.turn === color);
      el.classList.toggle('low', clocks[color] < 20000);
    }
  }

  function viewedGame() {
    if (!session) return null;
    return viewPly == null ? session.chess : session.positionAt(viewPly);
  }

  function refreshBoard({ animate = false } = {}) {
    if (!session) return;
    const game = viewedGame(), ply = viewPly ?? session.moves.length, last = session.moves[ply - 1];
    board.setPosition(game, { lastMove: last ? { from: last.from, to: last.to } : null, animate });
    board.setInteractive(viewPly == null && !session.over && (myTurn() || premoveAllowed()));
    runPremove();
    renderBars();
    renderMoveList();
  }

  const premoveAllowed = () => Boolean(session) && !session.over && session.mode !== 'local' && session.turn !== userColor;
  const canPremovePiece = piece => premoveAllowed() && viewPly == null && piece.color === userColor;

  /** When the opponent's reply arrives, play the queued premove if it is legal. */
  function runPremove() {
    if (!premove || !session) return;
    if (session.over || session.turn !== userColor || viewPly != null) { if (session.over) { premove = null; board.setPremove(null); } return; }
    const queued = premove;
    premove = null;
    board.setPremove(null);
    const legal = session.chess.moves({ verbose: true }).some(move => move.from === queued.from && move.to === queued.to);
    if (legal) setTimeout(() => { if (session && !session.over && session.turn === userColor) onUserMove(queued); }, 40);
  }

  function myTurn() {
    if (!session || session.over) return false;
    if (session.mode === 'local') return true;
    return session.turn === userColor && !thinking;
  }

  function canMovePiece(piece) {
    if (!session || session.over || viewPly != null) return false;
    if (session.mode === 'local') return piece.color === session.turn;
    return piece.color === userColor && session.turn === userColor;
  }

  // ---------- side panel ----------
  function showSetup() {
    clearInterval(clockTimer);
    session = null;
    botToken++;
    finished = false;
    board.setPosition(new Chess());
    board.setInteractive(false);
    board.setOrientation('w');
    renderBars();
    const ratings = getRatings();
    const tab = state.tab;
    const tcButtons = (selected, onlyBase = false) => TIME_CONTROLS.map(group => `
      <div class="tc-group"><div class="tc-title">${group.group}</div><div class="tc-row">${group.items.map(([base, inc]) => `<button class="chip ${selected[0] === base && selected[1] === inc ? 'selected' : ''}" data-tc="${base},${inc}">${tcText(base, inc)}</button>`).join('')}</div></div>`).join('');
    const isPreset = value => TIME_CONTROLS.some(group => group.items.some(([b, i]) => b === value[0] && i === value[1]));
    const customTc = (value, id) => `<div class="tc-group"><div class="tc-title">Custom</div><div class="custom-tc" data-custom="${id}"><input type="number" min="1" max="180" inputmode="numeric" aria-label="Minutes" value="${isPreset(value) || !value[0] ? '' : Math.floor(value[0] / 60) || 1}" placeholder="min"/><span>min +</span><input type="number" min="0" max="60" inputmode="numeric" aria-label="Increment seconds" value="${isPreset(value) ? '' : value[1]}" placeholder="sec"/><span>sec</span><button class="btn small" data-set-custom="${id}">Set</button></div></div>`;
    const selectedTcLabel = value => `${tcText(...value)} · ${categoryFor(value[0] * 1000, value[1] * 1000)}`;

    let body = '';
    if (tab === 'online') {
      const category = categoryFor(state.tc[0] * 1000, state.tc[1] * 1000);
      body = `
        <div class="rating-line">Your ${category} rating: <strong>${ratings[category]?.value ?? '—'}</strong></div>
        ${tcButtons(state.tc)}
        ${customTc(state.tc, 'tc')}
        ${account.user
          ? `<label class="switch"><input type="checkbox" id="ratedToggle" ${state.rated ? 'checked' : ''}/><span>Rated</span></label>`
          : '<p class="muted small">Playing as a guest: games are casual. <a href="#" id="signInInline">Sign in</a> for rated games and a saved rating.</p>'}
        <div id="seekArea">${seeking
          ? '<div class="seeking"><span class="spinner"></span> Searching for an opponent…</div><button class="btn" id="cancelSeek">Cancel</button><p class="muted">Nobody here yet? Open this page in another tab or device and press Play with the same time control — or <a href="#" id="botInstead">play a computer</a>.</p>'
          : `<button class="btn btn-green btn-xl" id="startOnline">Play ${selectedTcLabel(state.tc)}</button>`}</div>
        <p class="muted small" id="onlineInfo">Checking server…</p>`;
    } else if (tab === 'computer') {
      const bots = BOTS.map(item => `<button class="bot-row ${item.id === state.botId ? 'selected' : ''}" data-bot="${item.id}"><span class="bot-avatar">${item.avatar}</span><span><strong>${esc(item.name)}</strong> <span class="rating">(${item.elo})</span><small>${esc(item.blurb)}</small></span></button>`).join('');
      body = `
        <div class="bot-list">${bots}</div>
        <div class="setup-row"><label>Play as</label><div class="seg" id="colorSeg">${['white', 'random', 'black'].map(value => `<button class="${state.color === value ? 'selected' : ''}" data-color="${value}">${value === 'white' ? '♔ White' : value === 'black' ? '♚ Black' : '🎲 Random'}</button>`).join('')}</div></div>
        <div class="setup-row"><label>Variant</label><select id="variantSel">${VARIANTS.map(v => `<option value="${v.id}" ${state.variant === v.id ? 'selected' : ''}>${v.name}</option>`).join('')}</select></div>
        <p class="muted small">${esc(VARIANTS.find(v => v.id === state.variant)?.blurb || '')}${state.variant !== 'standard' ? ' Variant games are unrated, and bots only look one move ahead for the variant rule.' : ''}</p>
        <div class="setup-row"><label>Time</label><select id="botTc">${[[0, 0], [180, 0], [300, 0], [600, 0], [900, 10], [1800, 0]].map(([b, i]) => `<option value="${b},${i}" ${state.botTc[0] === b && state.botTc[1] === i ? 'selected' : ''}>${tcText(b, i)}</option>`).join('')}</select></div>
        <button class="btn btn-green btn-xl" id="startBot">Play ${esc(botById(state.botId).name)}</button>`;
    } else if (tab === 'friend') {
      const dailyOk = Boolean(backend.features.social);
      body = `
        ${dailyOk ? `<div class="setup-row"><label>Game type</label><div class="seg" id="friendType"><button class="${state.friendType !== 'daily' ? 'selected' : ''}" data-ftype="live">Live</button><button class="${state.friendType === 'daily' ? 'selected' : ''}" data-ftype="daily">Daily (days per move)</button></div></div>` : ''}
        ${dailyOk && state.friendType === 'daily'
          ? `<div class="setup-row"><label>Days per move</label><select id="dailyDays">${[1, 2, 3, 5, 7, 14].map(d => `<option value="${d}" ${(state.days || 3) === d ? 'selected' : ''}>${d} day${d === 1 ? '' : 's'}</option>`).join('')}</select></div><p class="muted small">A daily game can take days or weeks. It appears under Friends → Your games in progress.</p>`
          : `${tcButtons(state.tc)}${customTc(state.tc, 'tc')}`}
        <div class="setup-row"><label>Play as</label><div class="seg" id="colorSeg">${['white', 'random', 'black'].map(value => `<button class="${state.color === value ? 'selected' : ''}" data-color="${value}">${value === 'white' ? '♔ White' : value === 'black' ? '♚ Black' : '🎲 Random'}</button>`).join('')}</div></div>
        <button class="btn btn-green btn-xl" id="createChallenge">Create challenge link</button>
        <div id="challengeBox"></div>
        <div class="divider"></div>
        <div class="setup-row"><label>Have a code?</label><div class="inline"><input id="joinCode" placeholder="ABC123" maxlength="8" autocomplete="off" /><button class="btn" id="joinChallenge">Join</button></div></div>`;
    } else {
      body = `
        <div class="setup-row"><label>Variant</label><select id="variantSel">${VARIANTS.map(v => `<option value="${v.id}" ${state.variant === v.id ? 'selected' : ''}>${v.name}</option>`).join('')}</select></div>
        <p class="muted small">${esc(VARIANTS.find(v => v.id === state.variant)?.blurb || '')}${state.variant !== 'standard' ? ' Variant games are unrated, and bots only look one move ahead for the variant rule.' : ''}</p>
        <div class="setup-row"><label>Time</label><select id="localTc">${[[0, 0], [60, 0], [180, 2], [300, 0], [600, 0], [900, 10]].map(([b, i]) => `<option value="${b},${i}" ${state.localTc[0] === b && state.localTc[1] === i ? 'selected' : ''}>${tcText(b, i)}</option>`).join('')}</select></div>
        <p class="muted">Two players share this screen. White moves first.</p>
        <button class="btn btn-green btn-xl" id="startLocal">Start game</button>`;
    }

    panel.innerHTML = `
      <div class="panel-title">Play Chess</div>
      <div class="tabs" id="setupTabs">${[['online', 'Online'], ['computer', 'Computer'], ['friend', 'Friend'], ['local', 'Pass & play']].map(([key, label]) => `<button class="${tab === key ? 'selected' : ''}" data-tab="${key}">${label}</button>`).join('')}</div>
      <div class="setup-body">${body}</div>`;
    wireSetup();
  }

  function wireSetup() {
    $$('#setupTabs button', panel).forEach(button => button.addEventListener('click', () => { state.tab = button.dataset.tab; persist(); showSetup(); }));
    $$('[data-tc]', panel).forEach(button => button.addEventListener('click', () => { state.tc = button.dataset.tc.split(',').map(Number); persist(); showSetup(); }));
    $$('[data-bot]', panel).forEach(button => button.addEventListener('click', () => { state.botId = button.dataset.bot; persist(); showSetup(); }));
    $$('[data-ftype]', panel).forEach(button => button.addEventListener('click', () => { state.friendType = button.dataset.ftype; persist(); showSetup(); }));
    $('#dailyDays', panel)?.addEventListener('change', event => { state.days = Number(event.target.value); persist(); });
    $$('#colorSeg button', panel).forEach(button => button.addEventListener('click', () => { state.color = button.dataset.color; persist(); showSetup(); }));
    $$('[data-set-custom]', panel).forEach(button => button.addEventListener('click', () => {
      const inputs = $$('input', button.parentElement), minutes = Number(inputs[0].value), seconds = Number(inputs[1].value || 0);
      if (!(minutes >= 1 && minutes <= 180) || !(seconds >= 0 && seconds <= 60)) { toast('Use 1–180 minutes and 0–60 seconds of increment'); return; }
      state.tc = [Math.round(minutes * 60), Math.round(seconds)];
      persist();
      showSetup();
    }));
    $('#variantSel', panel)?.addEventListener('change', event => { state.variant = event.target.value; persist(); showSetup(); });
    $('#botTc', panel)?.addEventListener('change', event => { state.botTc = event.target.value.split(',').map(Number); persist(); });
    $('#localTc', panel)?.addEventListener('change', event => { state.localTc = event.target.value.split(',').map(Number); persist(); });
    $('#signInInline', panel)?.addEventListener('click', event => { event.preventDefault(); openAuthDialog('login'); });
    $('#ratedToggle', panel)?.addEventListener('change', event => { state.rated = event.target.checked; persist(); });
    $('#startBot', panel)?.addEventListener('click', () => {
      const chosen = state.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : state.color === 'white' ? 'w' : 'b';
      startBotGame(botById(state.botId), chosen, state.botTc);
    });
    $('#startLocal', panel)?.addEventListener('click', () => startLocalGame(state.localTc));
    $('#startOnline', panel)?.addEventListener('click', startSeek);
    $('#cancelSeek', panel)?.addEventListener('click', async () => { seeking = false; try { await net.cancelSeek(); } catch { /* ignore */ } showSetup(); });
    $('#botInstead', panel)?.addEventListener('click', async event => { event.preventDefault(); seeking = false; try { await net.cancelSeek(); } catch { /* ignore */ } state.tab = 'computer'; showSetup(); });
    $('#createChallenge', panel)?.addEventListener('click', createChallenge);
    $('#joinChallenge', panel)?.addEventListener('click', joinChallenge);
    if (state.tab === 'online') net.status().then(st => { const info = $('#onlineInfo', panel); if (info) info.textContent = st.ok ? 'Connected to the multiplayer service.' : st.message; });
  }

  // ---------- starting games ----------
  function beginSession(config, color, opponentBot = null) {
    clearInterval(clockTimer);
    botToken++;
    thinking = false;
    finished = false;
    ratingChange = null;
    drawOfferedByOpponent = false;
    viewPly = null;
    premove = null;
    board.setPremove(null);
    session = new GameSession(config);
    userColor = color;
    bot = opponentBot;
    board.setOrientation(color);
    board.clearMarks();
    getEngine('play').newGame();
    play('start');
    session.lastTick = Date.now();
    clockTimer = setInterval(onClockTick, 100);
    renderGamePanel();
    refreshBoard();
    maybeBotMove();
  }

  function userProfile(category) {
    return { name: settings.name || 'You', rating: getRatings()[category]?.value, type: 'human' };
  }

  function startBotGame(chosen, color, tc) {
    const [base, inc] = tc;
    const me = userProfile('bots');
    const opponent = { name: chosen.name, rating: chosen.elo, avatar: chosen.avatar, type: 'bot' };
    beginSession({ mode: 'bot', base: base * 1000, inc: inc * 1000, white: color === 'w' ? me : opponent, black: color === 'w' ? opponent : me, rated: true, variant: state.variant, fen: launch.fen || startFenFor(state.variant) || undefined }, color, chosen);
  }

  function startLocalGame(tc) {
    const [base, inc] = tc;
    beginSession({ mode: 'local', base: base * 1000, inc: inc * 1000, white: { name: 'White', type: 'human' }, black: { name: 'Black', type: 'human' }, variant: state.variant, fen: launch.fen || startFenFor(state.variant) || undefined }, 'w');
  }

  /** True when online play is available; otherwise explains why (and offers sign-in when that is the fix). */
  async function ensureOnline() {
    const st = await net.status();
    if (st.ok) return true;
    toast(st.message);
    if (st.needsSignIn) openAuthDialog('login');
    return false;
  }

  async function startSeek() {
    const category = categoryFor(state.tc[0] * 1000, state.tc[1] * 1000);
    if (!(await ensureOnline())) return;
    await net.connect();
    try {
      seeking = true;
      showSetup();
      const result = await net.seek({ name: settings.name, rating: getRatings()[category]?.value, base: state.tc[0], inc: state.tc[1], rated: state.rated && Boolean(account.user) });
      if (result.status === 'matched') seeking = false;
    } catch (error) { seeking = false; toast(error.message); showSetup(); }
  }

  async function createChallenge() {
    if (!(await ensureOnline())) return;
    await net.connect();
    try {
      const color = state.color === 'white' ? 'w' : state.color === 'black' ? 'b' : null;
      const daily = state.friendType === 'daily' && backend.features.social ? (state.days || 3) : null;
      const { code } = await net.createChallenge({ name: settings.name, rating: getRatings().blitz.value, base: state.tc[0], inc: state.tc[1], color, daily });
      if (daily) toast('Daily challenge created — share the link; the game appears under Friends when they join');
      const link = `${location.origin}${location.pathname}#play?join=${code}`;
      $('#challengeBox', panel).innerHTML = `<div class="challenge-box"><div class="code">${code}</div><input readonly value="${esc(link)}" id="challengeLink"/><button class="btn" id="copyLink">Copy link</button><p class="muted small">Waiting for your friend to join…</p></div>`;
      $('#copyLink', panel).addEventListener('click', async () => toast((await copyText(link)) ? 'Link copied' : 'Copy failed'));
    } catch (error) { toast(error.message); }
  }

  async function joinChallenge(codeOverride) {
    const code = (typeof codeOverride === 'string' ? codeOverride : $('#joinCode', panel)?.value || '').trim();
    if (!code) { toast('Enter a challenge code'); return; }
    if (!(await ensureOnline())) return;
    await net.connect();
    try { await net.acceptChallenge({ name: settings.name, rating: getRatings().blitz.value, code }); } catch (error) { toast(error.message); }
  }

  // ---------- online events ----------
  const onSnapshot = event => reconcile(event.detail);
  net.addEventListener('snapshot', onSnapshot);
  net.addEventListener('chat', event => { if (session?.mode === 'online') appendChat(event.detail); });
  cleanups.push(() => net.removeEventListener('snapshot', onSnapshot));

  function reconcile(snap) {
    if (!snap) return;
    if (snap.gameId !== net.gameId) {
      if (snap.result) return; // ignore stale, finished games
      net.adopt(snap.gameId);
    }
    const color = snap.you;
    if (!session || session.id !== snap.gameId) {
      const category = categoryFor(snap.base, snap.inc);
      const info = player => ({ name: player.name, rating: player.rating, type: 'remote' });
      seeking = false;
      beginSession({ id: snap.gameId, mode: 'online', base: snap.base, inc: snap.inc * 1, white: info(snap.players.w), black: info(snap.players.b), rated: snap.rated }, color);
      session.category = category;
      if (snap.moves.length === 0) toast(`Game started — you are ${sideName(color)}`);
    }
    const local = session.moves.map(move => move.san), remote = snap.moves.map(move => move.san);
    const prefixOk = local.every((san, index) => remote[index] === san);
    if (!prefixOk) {
      // Local state diverged (e.g. a rejected move): rebuild from the server's list.
      session = new GameSession({ id: snap.gameId, mode: 'online', base: snap.base, inc: snap.inc, white: session.players.w, black: session.players.b, rated: snap.rated });
      session.category = categoryFor(snap.base, snap.inc);
    }
    let lastApplied = null;
    for (let index = session.moves.length; index < snap.moves.length; index++) lastApplied = session.makeMove(snap.moves[index]);
    session.setClocks(snap.clocks.w, snap.clocks.b);
    drawOfferedByOpponent = Boolean(snap.drawOffer && snap.drawOffer !== userColor);
    takebackOfferedByOpponent = Boolean(snap.takebackOffer && snap.takebackOffer !== userColor);
    if (lastApplied) { play(soundForMove(lastApplied, session.chess)); viewPly = null; }
    const hadRatingChange = Boolean(session.serverRatingChange);
    session.daily = snap.daily || null;
    session.deadline = snap.deadline || null;
    session.serverRatingChange = snap.ratingChanges?.[userColor] || null;
    // With Firestore the rating change can arrive a moment after the result: update the card when it does.
    if (session.over && finished && !hadRatingChange && session.serverRatingChange) { ratingChange = session.serverRatingChange; renderGamePanel(); refreshAccount(); }
    if (snap.result && !session.over) session.finish(snap.result);
    refreshBoard({ animate: Boolean(lastApplied) && lastApplied.color !== userColor });
    renderGamePanel();
    if (session.over) onGameOver();
  }

  // ---------- gameplay ----------
  function onUserMove(move) {
    if (!session || session.over) return;
    const made = session.makeMove(move);
    if (!made) { play('illegal'); refreshBoard(); return; }
    viewPly = null;
    board.setEngineArrows([]); // a hint arrow is only valid for the position it was given for
    play(soundForMove(made, session.chess));
    if (session.mode === 'online') net.move(move).catch(error => { toast(error.message); net.sync().then(reconcile).catch(() => {}); });
    refreshBoard();
    renderGamePanel(true);
    if (session.over) onGameOver();
    else maybeBotMove();
  }

  async function maybeBotMove() {
    if (!session || session.mode !== 'bot' || session.over || session.turn === userColor || thinking) return;
    const token = ++botToken, fen = session.chess.fen(), started = Date.now();
    thinking = true;
    board.setInteractive(premoveAllowed());
    setStatus(`${bot.name} is thinking…`);
    try {
      let move = await chooseBotMove(bot, fen);
      if (move && session?.variant) move = adjustBotMove(session.variant, fen, session.moves.map(m => m.san), move);
      const wait = botThinkTime(bot) - (Date.now() - started);
      if (wait > 0) await sleep(wait);
      if (token !== botToken || !session || session.over) return;
      thinking = false;
      if (!move) return;
      const made = session.makeMove(move);
      if (!made) return;
      play(soundForMove(made, session.chess));
      viewPly = null;
      refreshBoard({ animate: true });
      renderGamePanel(true);
      if (session.over) onGameOver();
    } catch (error) {
      if (token === botToken) toast(`The computer could not move: ${error.message}`);
    } finally {
      if (token === botToken) { thinking = false; if (session && !session.over) { board.setInteractive(viewPly == null && myTurn()); setStatus(''); } }
    }
  }

  function setStatus(text) { const el = $('#gameStatus', panel); if (el) el.textContent = text; }

  let lastLowSecond = -1;
  function onClockTick() {
    if (!session) return;
    if (session.mode === 'online') { updateClocks(); lowTimeBeep(session.liveClocks()); return; }
    const flagged = session.tick();
    updateClocks();
    lowTimeBeep(session.clocks);
    if (flagged) { refreshBoard(); renderGamePanel(); onGameOver(); }
  }

  function lowTimeBeep(clocks) {
    const mine = session.mode === 'local' ? clocks[session.turn] : clocks[userColor];
    if (!session.clockRunning || mine > 10000 || (session.mode !== 'local' && session.turn !== userColor)) return;
    const second = Math.ceil(mine / 1000);
    if (second !== lastLowSecond) { lastLowSecond = second; play('lowtime'); }
  }

  function onGameOver() {
    if (finished) return;
    finished = true;
    clearInterval(clockTimer);
    botToken++;
    thinking = false;
    premove = null;
    board.setPremove(null);
    board.setInteractive(false);
    if (!session.chess.isCheckmate()) play('end');
    const userWon = session.result.winner === userColor, draw = !session.result.winner;
    if (session.mode === 'bot' && !session.result.aborted && !session.hintsUsed && !session.variant) {
      ratingChange = applyRatingResult('bots', session.players[other(userColor)].rating || 800, draw ? 0.5 : userWon ? 1 : 0);
    } else if (session.mode === 'online') {
      // Online ratings are computed by the server for rated games between accounts.
      ratingChange = session.serverRatingChange || null;
      if (ratingChange) refreshAccount();
    }
    if (!session.result.aborted && session.moves.length > 0) saveGame(session.toRecord(session.mode === 'local' ? null : userColor));
    renderGamePanel();
    if (session.mode !== 'local' && !draw && userWon) play('win');
  }

  // ---------- game panel ----------
  function renderGamePanel(keepScroll = false) {
    if (!session) return;
    const over = session.over;
    const result = over ? resultCard() : '';
    const online = session.mode === 'online';
    const canTakeback = !over && session.moves.length > 0;
    const canAbort = !over && session.moves.length < 2 && online;
    const header = session.variant ? `${esc(variantName(session.variant))} · ${session.mode === 'bot' ? esc(bot.name) : 'Pass &amp; play'}` : session.mode === 'bot' ? `Playing ${esc(bot.name)} <span class="rating">(${bot.elo})</span>` : online ? 'Online game' : 'Pass & play';
    const hoursLeft = session.deadline ? Math.max(0, Math.round((session.deadline - Date.now()) / 3600000)) : 0;
    const clockLabel = session.daily ? `Daily · ${session.daily} d/move${session.deadline && !over ? ` · ${hoursLeft >= 48 ? `${Math.round(hoursLeft / 24)} d` : `${hoursLeft} h`} left` : ''}` : session.base ? timeControlLabel(session.base, session.inc) : 'No clock';
    const scroll = $('#moveList', panel)?.scrollTop;
    panel.innerHTML = `
      <div class="panel-title">${header}<span class="tag">${clockLabel}</span></div>
      <div class="opening-line" id="openingLine"></div>
      ${result}
      ${takebackOfferedByOpponent && !over ? '<div class="banner">Your opponent asks to take back a move. <button class="btn btn-small btn-green" data-act="accept-takeback">Accept</button> <button class="btn btn-small" data-act="decline-takeback">Decline</button></div>' : ''}
      ${drawOfferedByOpponent && !over ? '<div class="banner">Your opponent offers a draw. <button class="btn btn-small btn-green" data-act="accept-draw">Accept</button> <button class="btn btn-small" data-act="decline-draw">Decline</button></div>' : ''}
      <div class="move-list" id="moveList" tabindex="0" aria-label="Moves"></div>
      <div class="status" id="gameStatus" role="status"></div>
      <div class="nav-controls">
        <button class="btn icon" data-act="first" title="First move">⏮</button><button class="btn icon" data-act="prev" title="Previous move (←)">◀</button><button class="btn icon" data-act="next" title="Next move (→)">▶</button><button class="btn icon" data-act="last" title="Latest move">⏭</button>
      </div>
      <div class="controls">
        ${over ? '' : `${canAbort ? '<button class="btn" data-act="abort">✖ Abort</button>' : ''}
        ${!canAbort && !over ? `<button class="btn" data-act="draw">½ Draw</button><button class="btn" data-act="resign">⚑ Resign</button>` : ''}
        ${canTakeback ? '<button class="btn" data-act="takeback">↩ Takeback</button>' : ''}
        ${session.mode === 'bot' && !over && !session.variant ? `<button class="btn" data-act="hint" ${(session.hintsUsed || 0) >= 3 ? 'disabled' : ''}>💡 Hint (${3 - (session.hintsUsed || 0)})</button>` : ''}`}
        <button class="btn" data-act="flip">⇅ Flip</button>
        <button class="btn" data-act="copy-pgn">PGN</button>
        <button class="btn" data-act="copy-fen">FEN</button>
      </div>
      ${online ? '<div class="chat"><div class="chat-log" id="chatLog"></div><form id="chatForm"><input id="chatInput" maxlength="300" placeholder="Say something nice…" autocomplete="off"/></form></div>' : ''}`;
    renderMoveList();
    if (keepScroll && scroll != null) $('#moveList', panel).scrollTop = scroll;
    wireGamePanel();
    updateOpeningLine();
  }

  function resultCard() {
    const { winner, aborted } = session.result;
    const me = session.mode === 'local' ? null : userColor;
    const title = aborted ? 'Game aborted' : !winner ? 'Draw' : session.mode === 'local' ? `${sideName(winner)} wins` : winner === me ? 'You won!' : 'You lost';
    const rating = ratingChange ? `<div class="rating-change ${ratingChange.after >= ratingChange.before ? 'up' : 'down'}">${ratingChange.after} (${ratingChange.after >= ratingChange.before ? '+' : ''}${ratingChange.after - ratingChange.before})</div>` : '';
    const canRematch = session.mode !== 'online' || true;
    return `<div class="result-card"><h3>${title}</h3><p>${esc(session.describeResult())}</p>${rating}
      <div class="result-actions"><button class="btn btn-green" data-act="review">Game review</button><button class="btn" data-act="rematch">${session.mode === 'online' ? 'Rematch' : 'Play again'}</button><button class="btn" data-act="new">New game</button></div></div>`;
  }

  function wireGamePanel() {
    panel.onclick = async event => {
      const target = event.target.closest('[data-act], [data-ply]');
      if (!target) return;
      if (target.dataset.ply) { goToPly(Number(target.dataset.ply)); return; }
      await act(target.dataset.act);
    };
    $('#chatForm', panel)?.addEventListener('submit', async event => {
      event.preventDefault();
      const input = $('#chatInput', panel), text = input.value.trim();
      if (!text) return;
      input.value = '';
      try { await net.chat(text); } catch (error) { toast(error.message); }
    });
  }

  function appendChat(message) {
    const log = $('#chatLog', panel);
    if (!log) return;
    log.append(html(`<div class="chat-line"><b>${esc(message.name)}:</b> ${esc(message.text)}</div>`));
    log.scrollTop = log.scrollHeight;
    if (message.color !== userColor) play('notify');
  }

  async function act(action) {
    if (!session && action !== 'new') return;
    switch (action) {
      case 'first': goToPly(0); break;
      case 'prev': goToPly((viewPly ?? session.moves.length) - 1); break;
      case 'next': goToPly((viewPly ?? session.moves.length) + 1); break;
      case 'last': goToPly(session.moves.length); break;
      case 'flip': board.flip(); renderBars(); break;
      case 'copy-fen': toast((await copyText(viewedGame().fen())) ? 'FEN copied' : 'Copy failed'); break;
      case 'copy-pgn': toast((await copyText(session.pgn())) ? 'PGN copied' : 'Copy failed'); break;
      case 'resign': {
        if (settings.confirmResign && !(await modal({ title: 'Resign this game?', body: '<p>You will lose the game.</p>', buttons: [{ label: 'Cancel', value: false }, { label: 'Resign', value: true, primary: true }] }))) return;
        if (session.mode === 'online') { try { await net.resign(); } catch (error) { toast(error.message); } return; }
        session.resign(session.mode === 'local' ? session.turn : userColor);
        refreshBoard(); renderGamePanel(); onGameOver();
        break;
      }
      case 'abort':
        if (session.mode === 'online') { try { await net.abort(); } catch (error) { toast(error.message); } }
        break;
      case 'draw': await offerDraw(); break;
      case 'hint': await showHint(); break;
      case 'accept-draw': try { await net.respondDraw(true); } catch (error) { toast(error.message); } break;
      case 'decline-draw': try { await net.respondDraw(false); } catch (error) { toast(error.message); } break;
      case 'accept-takeback': try { await net.respondTakeback(true); } catch (error) { toast(error.message); } break;
      case 'decline-takeback': try { await net.respondTakeback(false); } catch (error) { toast(error.message); } break;
      case 'takeback': {
        if (session.mode === 'online') { try { await net.offerTakeback(); toast('Takeback requested'); } catch (error) { toast(error.message); } break; }
        const color = session.mode === 'local' ? other(session.turn) : userColor;
        botToken++; thinking = false;
        if (session.takeback(color)) { viewPly = null; play('move'); refreshBoard(); renderGamePanel(); maybeBotMove(); }
        break;
      }
      case 'review': goReview(); break;
      case 'rematch': await rematch(); break;
      case 'new': leaveGame(); showSetup(); break;
      default: break;
    }
  }

  /** Bot games: ask the engine for the best move (3 per game). A game that used hints is unrated. */
  async function showHint() {
    if (!session || session.over || session.mode !== 'bot') return;
    if (session.turn !== userColor || thinking) { toast('Wait for your turn to ask for a hint'); return; }
    if ((session.hintsUsed || 0) >= 3) { toast('No hints left in this game'); return; }
    session.hintsUsed = (session.hintsUsed || 0) + 1;
    const fen = session.chess.fen();
    try {
      const result = await getEngine('hint').analyze(fen, { depth: 13 });
      if (!session || session.chess.fen() !== fen || !result.bestmove) return;
      board.setEngineArrows([{ from: result.bestmove.slice(0, 2), to: result.bestmove.slice(2, 4), color: 3, opacity: 0.85, width: 16 }]);
      toast(`Hint: ${session.hintsUsed} of 3 used — this game will not change your rating`);
    } catch { toast('The engine could not give a hint'); }
    renderGamePanel(true);
  }

  async function offerDraw() {
    if (session.mode === 'online') { try { await net.offerDraw(); toast('Draw offer sent'); } catch (error) { toast(error.message); } return; }
    if (session.mode === 'local') { session.agreeDraw(); refreshBoard(); renderGamePanel(); onGameOver(); return; }
    toast(`Offering a draw to ${bot.name}…`);
    try {
      const result = await getEngine('play').analyze(session.chess.fen(), { depth: 8 });
      const cp = whiteCp(result.lines[0], session.chess.fen()) * (userColor === 'w' ? -1 : 1); // from the bot's side
      const accept = cp <= 30 || (session.moves.length > 80 && cp <= 120);
      if (accept) { session.agreeDraw(); refreshBoard(); renderGamePanel(); onGameOver(); }
      else toast(`${bot.name} declined the draw`);
    } catch { toast(`${bot.name} declined the draw`); }
  }

  async function rematch() {
    if (session.mode === 'online') {
      try {
        const result = await net.rematch();
        if (result.status === 'offered') toast('Rematch offered — waiting for your opponent');
      } catch (error) { toast(error.message); }
      return;
    }
    if (session.mode === 'bot') startBotGame(bot, other(userColor), [session.base / 1000, session.inc / 1000]);
    else startLocalGame([session.base / 1000, session.inc / 1000]);
  }

  function leaveGame() {
    if (session?.mode === 'online') net.forgetGame();
    session = null;
  }

  function goReview() {
    sessionStorage.setItem('chess-next-review-pgn', session.pgn());
    sessionStorage.setItem('chess-next-review-color', session.mode === 'local' ? 'w' : userColor);
    location.hash = '#review';
  }

  function goToPly(ply) {
    if (!session) return;
    const max = session.moves.length;
    ply = Math.max(0, Math.min(max, ply));
    const previous = viewPly ?? max;
    viewPly = ply === max ? null : ply;
    const move = session.moves[ply - 1];
    if (move && ply !== previous) play(soundForMove(move, null));
    refreshBoard({ animate: Math.abs(ply - previous) === 1 });
  }

  function renderMoveList() {
    const list = $('#moveList', panel);
    if (!list || !session) return;
    const current = viewPly ?? session.moves.length;
    let out = '';
    for (let i = 0; i < session.moves.length; i += 2) {
      const white = session.moves[i], black = session.moves[i + 1];
      out += `<div class="move-row"><span class="num">${i / 2 + 1}.</span><button data-ply="${i + 1}" class="${i + 1 === current ? 'current' : ''}">${esc(white.san)}</button>${black ? `<button data-ply="${i + 2}" class="${i + 2 === current ? 'current' : ''}">${esc(black.san)}</button>` : '<span></span>'}</div>`;
    }
    list.innerHTML = out || '<div class="muted empty-moves">Make your first move.</div>';
    list.querySelector('.current')?.scrollIntoView({ block: 'nearest' });
    updateOpeningLine();
  }

  function updateOpeningLine() {
    const line = $('#openingLine', panel);
    if (!line || !session) return;
    const opening = detectOpening(session.moves.map(move => move.san));
    line.textContent = opening ? `${opening.eco} · ${opening.name}` : '';
  }

  // ---------- keyboard ----------
  const onKey = event => {
    if (!session || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (event.key === 'ArrowLeft') { goToPly((viewPly ?? session.moves.length) - 1); event.preventDefault(); }
    else if (event.key === 'ArrowRight') { goToPly((viewPly ?? session.moves.length) + 1); event.preventDefault(); }
    else if (event.key === 'ArrowUp') { goToPly(0); event.preventDefault(); }
    else if (event.key === 'ArrowDown') { goToPly(session.moves.length); event.preventDefault(); }
    else if (event.key.toLowerCase() === 'f') { board.flip(); renderBars(); }
  };
  document.addEventListener('keydown', onKey);
  cleanups.push(() => document.removeEventListener('keydown', onKey));

  // ---------- boot ----------
  const startup = launch.next;
  launch.next = null;
  const joinParam = new URLSearchParams(location.hash.split('?')[1] || '').get('join');
  if (startup) {
    // Another page (openings, puzzles, review) asked to start a game from a position.
    launch.fen = startup.fen;
    const chosenBot = startup.bot ? botById(startup.bot) : null;
    if (startup.mode === 'bot') startBotGame(chosenBot || botById(state.botId), startup.color || 'w', startup.tc || state.botTc);
    else startLocalGame(startup.tc || [0, 0]);
    launch.fen = undefined;
  } else if (joinParam) {
    state.tab = 'friend';
    showSetup();
    history.replaceState(null, '', '#play');
    joinChallenge(joinParam);
  } else if (net.gameId) {
    net.connect();
    showSetup();
    net.sync().then(snap => { if (snap && !snap.result) reconcile(snap); else net.forgetGame(); }).catch(() => net.forgetGame());
  } else showSetup();
  if (state.tab === 'online' || net.gameId) net.connect();

  return () => {
    clearInterval(clockTimer);
    botToken++;
    getEngine('play').stop();
    cleanups.forEach(fn => fn());
  };
}
