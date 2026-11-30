// Local tournaments: Swiss and round-robin pairings, results entry, standings with Buchholz, CSV export.
import { storage } from '../store.js';
import { $, esc, downloadFile, modal } from '../util.js';

const KEY = 'local-tournament';

export function standings(tournament) {
  const table = new Map(tournament.players.map(player => [player.id, { ...player, points: 0, wins: 0, draws: 0, losses: 0, opponents: [], whites: 0, buchholz: 0 }]));
  for (const round of tournament.rounds) for (const match of round.matches) {
    const white = table.get(match.white), black = match.black ? table.get(match.black) : null;
    if (match.bye) { white.points += 1; continue; }
    if (!match.result || !black) continue;
    white.opponents.push(black.id); black.opponents.push(white.id); white.whites++;
    if (match.result === '1-0') { white.points++; white.wins++; black.losses++; }
    else if (match.result === '0-1') { black.points++; black.wins++; white.losses++; }
    else { white.points += 0.5; black.points += 0.5; white.draws++; black.draws++; }
  }
  for (const player of table.values()) player.buchholz = player.opponents.reduce((sum, id) => sum + table.get(id).points, 0);
  return [...table.values()].sort((a, b) => b.points - a.points || b.buchholz - a.buchholz || b.wins - a.wins || a.name.localeCompare(b.name));
}

/** Circle-method round robin; an odd field gets a bye each round. */
export function roundRobin(players) {
  const ring = players.map(player => player.id);
  if (ring.length % 2) ring.push(null);
  const rounds = [];
  for (let round = 0; round < ring.length - 1; round++) {
    const matches = [];
    for (let i = 0; i < ring.length / 2; i++) {
      let a = ring[i], b = ring[ring.length - 1 - i];
      if (a === null || b === null) { matches.push({ white: a ?? b, black: null, bye: true, result: 'bye' }); continue; }
      if ((round + i) % 2) [a, b] = [b, a];
      matches.push({ white: a, black: b, bye: false, result: null });
    }
    rounds.push({ matches });
    ring.splice(1, 0, ring.pop());
  }
  return rounds;
}

/** Swiss pairing: by score, avoiding rematches, balancing colours, one bye if odd. */
export function swissRound(tournament) {
  const table = standings(tournament), played = new Set();
  for (const round of tournament.rounds) for (const match of round.matches) if (match.black) { played.add(`${match.white}:${match.black}`); played.add(`${match.black}:${match.white}`); }
  const pool = table.map(player => player.id), matches = [];
  if (pool.length % 2) {
    let index = pool.length - 1;
    for (let i = pool.length - 1; i >= 0; i--) if (!tournament.rounds.some(round => round.matches.some(match => match.bye && match.white === pool[i]))) { index = i; break; }
    matches.push({ white: pool.splice(index, 1)[0], black: null, bye: true, result: 'bye' });
  }
  while (pool.length) {
    const first = pool.shift();
    let pairIndex = pool.findIndex(id => !played.has(`${first}:${id}`));
    if (pairIndex < 0) pairIndex = 0;
    const second = pool.splice(pairIndex, 1)[0];
    const a = table.find(player => player.id === first), b = table.find(player => player.id === second);
    const swap = a.whites > b.whites || (a.whites === b.whites && tournament.rounds.length % 2);
    matches.push({ white: swap ? second : first, black: swap ? first : second, bye: false, result: null });
  }
  return { matches };
}

const score = value => (Number.isInteger(value) ? String(value) : value.toFixed(1));

export function mount(root) {
  const read = () => storage.get(KEY, null);
  const write = tournament => { storage.set(KEY, tournament); window.dispatchEvent(new Event('chess-next-progress')); };

  function render() {
    const tournament = read();
    if (!tournament) return renderSetup();
    const table = standings(tournament), round = tournament.rounds[tournament.current], pending = round.matches.filter(match => !match.result).length;
    const last = tournament.current === tournament.rounds.length - 1;
    const canAdvance = tournament.current === tournament.active && !pending && !tournament.completed;
    const total = tournament.format === 'swiss' ? tournament.roundCount : tournament.rounds.length;
    const advanceLabel = tournament.completed ? 'Event complete' : pending ? 'Enter all results' : !last ? 'Next round' : tournament.format === 'swiss' && tournament.rounds.length < tournament.roundCount ? 'Pair next round' : 'Complete event';
    root.innerHTML = `
      <div class="page-head"><h1>${esc(tournament.name)}</h1><p class="muted">${tournament.format === 'swiss' ? 'Swiss' : 'Round robin'} · ${tournament.players.length} players · ${tournament.completed ? 'Complete' : `Round ${tournament.current + 1} of ${total}`}</p></div>
      <div class="game-layout tournament"><section class="card">
        <div class="panel-title">Round ${tournament.current + 1}<span><button class="btn small" id="prevRound" ${tournament.current === 0 ? 'disabled' : ''}>←</button> <button class="btn small" id="nextRound" ${last ? 'disabled' : ''}>→</button></span></div>
        ${round.matches.map((match, index) => `<div class="pairing"><div class="pair-names"><strong>${esc(name(tournament, match.white))}</strong><span class="vs">${match.bye ? 'BYE' : match.result === '1-0' ? '1 – 0' : match.result === '0-1' ? '0 – 1' : match.result ? '½ – ½' : 'vs'}</span><strong>${match.bye ? 'Full point' : esc(name(tournament, match.black))}</strong></div>
          ${!match.bye && tournament.current === tournament.active && !tournament.completed ? `<div class="seg">${[['1-0', 'White wins'], ['1/2-1/2', 'Draw'], ['0-1', 'Black wins']].map(([value, label]) => `<button class="${match.result === value ? 'selected' : ''}" data-match="${index}" data-result="${value}">${label}</button>`).join('')}</div>` : ''}</div>`).join('')}
        <div class="controls"><button class="btn btn-green" id="advance" ${canAdvance ? '' : 'disabled'}>${advanceLabel}</button><button class="btn" id="newEvent">New event</button></div></section>
      <aside class="card side-col"><div class="panel-title">Standings<button class="btn small" id="exportCsv">Export CSV</button></div>
        <table class="standings"><thead><tr><th>#</th><th>Player</th><th>Pts</th><th title="Buchholz">BH</th></tr></thead><tbody>${table.map((player, i) => `<tr class="${i === 0 && player.points > 0 ? 'leader' : ''}"><td>${i + 1}</td><td>${esc(player.name)}</td><td>${score(player.points)}</td><td>${score(player.buchholz)}</td></tr>`).join('')}</tbody></table></aside></div>`;
    root.querySelectorAll('[data-match]').forEach(button => button.addEventListener('click', () => { tournament.rounds[tournament.current].matches[Number(button.dataset.match)].result = button.dataset.result; write(tournament); render(); }));
    $('#prevRound', root).onclick = () => { tournament.current--; write(tournament); render(); };
    $('#nextRound', root).onclick = () => { tournament.current++; write(tournament); render(); };
    $('#advance', root).onclick = () => {
      if (!last) tournament.current++;
      else if (tournament.format === 'swiss' && tournament.rounds.length < tournament.roundCount) { tournament.rounds.push(swissRound(tournament)); tournament.current++; }
      else tournament.completed = true;
      tournament.active = tournament.current;
      write(tournament); render();
    };
    $('#newEvent', root).onclick = async () => {
      if (!tournament.completed && !(await modal({ title: 'Start a new event?', body: '<p>The current tournament will be deleted.</p>', buttons: [{ label: 'Cancel', value: false }, { label: 'Delete & continue', value: true, primary: true }] }))) return;
      storage.remove(KEY); render();
    };
    $('#exportCsv', root).onclick = () => {
      const rows = [['Rank', 'Player', 'Points', 'Buchholz'], ...table.map((player, i) => [i + 1, player.name, score(player.points), score(player.buchholz)])];
      downloadFile(`${tournament.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-standings.csv`, rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n'), 'text/csv');
    };
  }

  const name = (tournament, id) => tournament.players.find(player => player.id === id)?.name || 'Player';

  function renderSetup() {
    root.innerHTML = `
      <div class="page-head"><h1>Tournaments</h1><p class="muted">Run an over-the-board club night: pairings, results and standings stay on this device.</p></div>
      <div class="card setup-card">
        <label class="setting stack"><strong>Event name</strong><input id="tName" maxlength="60" value="Club chess night"/></label>
        <div class="setup-row"><label>Format</label><select id="tFormat"><option value="swiss">Swiss</option><option value="roundrobin">Round robin</option></select></div>
        <div class="setup-row" id="roundsRow"><label>Rounds</label><select id="tRounds">${[3, 4, 5, 6, 7].map(n => `<option value="${n}">${n} rounds</option>`).join('')}</select></div>
        <label class="setting stack"><strong>Players</strong><textarea id="tPlayers" placeholder="One name per line (2–16)&#10;Alex&#10;Jordan&#10;Sam"></textarea></label>
        <div class="status" id="tStatus"></div>
        <button class="btn btn-green btn-xl" id="createEvent">Create tournament</button></div>`;
    $('#tFormat', root).onchange = event => { $('#roundsRow', root).hidden = event.target.value !== 'swiss'; };
    $('#createEvent', root).onclick = () => {
      const names = $('#tPlayers', root).value.split(/[\n,]+/).map(value => value.trim()).filter(Boolean);
      if (names.length < 2 || names.length > 16 || new Set(names.map(n => n.toLowerCase())).size !== names.length) { $('#tStatus', root).textContent = 'Enter 2–16 unique player names.'; return; }
      const players = names.map((n, i) => ({ id: `p${i + 1}`, name: n })), format = $('#tFormat', root).value;
      const tournament = { name: $('#tName', root).value.trim() || 'Club chess night', format, players, roundCount: format === 'swiss' ? Number($('#tRounds', root).value) : players.length % 2 ? players.length : players.length - 1, current: 0, active: 0, completed: false, created: new Date().toISOString(), rounds: [] };
      tournament.rounds = format === 'roundrobin' ? roundRobin(players) : [swissRound(tournament)];
      write(tournament); render();
    };
  }

  render();
  return () => {};
}
