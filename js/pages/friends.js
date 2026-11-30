// Friends: requests, invites, direct messages, challenges (live or daily) and your games in progress.
import { socialClient, onlineClient } from '../online.js';
import { backend } from '../backend.js';
import { account } from '../account.js';
import { openAuthDialog } from '../auth-ui.js';
import { $, $$, esc, toast, modal, timeControlLabel } from '../util.js';

const DAILY_CHOICES = [1, 2, 3, 5, 7, 14];

export function mount(root) {
  const social = socialClient(), online = onlineClient();
  if (!social || backend.kind !== 'firebase') {
    root.innerHTML = '<div class="page-head"><h1>Friends</h1></div><div class="card empty"><h3>Friends need the online service</h3><p class="muted">Friends, messages and daily games are available when the site is connected to Firebase (see FIREBASE_SETUP.md).</p><a class="btn" href="#home">Back home</a></div>';
    return () => {};
  }
  if (!account.user) {
    root.innerHTML = '<div class="page-head"><h1>Friends</h1></div><div class="card empty"><h3>Sign in to add friends</h3><p class="muted">Challenge friends to live or daily games and message them.</p><button class="btn btn-green" id="signin">Sign in</button></div>';
    $('#signin', root).onclick = () => openAuthDialog('login');
    return () => {};
  }
  social.start();

  let chatFriend = null, unsubChat = null, games = [], alive = true;
  root.innerHTML = `
    <div class="page-head"><h1>Friends</h1><p class="muted">Add friends by username, message them, and challenge them to live or daily (days-per-move) games.</p></div>
    <div class="game-layout friends-layout"><section id="main" class="friends-main"></section><aside class="side-col card" id="chat"></aside></div>`;

  const dayLeft = ms => { const hours = Math.max(0, Math.round((ms - Date.now()) / 3600000)); return hours >= 48 ? `${Math.round(hours / 24)} days left` : `${hours} h left`; };

  async function loadGames() {
    try { games = await online.myGames(); } catch { games = []; }
    if (alive) render();
  }

  function render() {
    const { friends, requests, invites } = social.state;
    $('#main', root).innerHTML = `
      <div class="card"><div class="panel-title">Add a friend</div>
        <form class="inline" id="addForm"><input id="addName" placeholder="Their username" autocomplete="off" maxlength="20"/><button class="btn btn-green" type="submit">Send request</button></form></div>
      ${requests.length ? `<div class="card"><div class="panel-title">Friend requests <span class="tag">${requests.length}</span></div>${requests.map(request => `<div class="friend-row"><b>${esc(request.from.username)}</b><span class="grow"></span><button class="btn small btn-green" data-accept="${request.id}">Accept</button><button class="btn small" data-decline="${request.id}">Decline</button></div>`).join('')}</div>` : ''}
      ${invites.length ? `<div class="card"><div class="panel-title">Game invites <span class="tag">${invites.length}</span></div>${invites.map(invite => `<div class="friend-row"><span><b>${esc(invite.from.username)}</b> invites you to a ${invite.daily ? `daily game (${invite.daily} day${invite.daily === 1 ? '' : 's'} per move)` : `${esc(timeControlLabel(invite.base * 1000, invite.inc * 1000))} game`}</span><span class="grow"></span><button class="btn small btn-green" data-invite-accept="${invite.id}">Play</button><button class="btn small" data-invite-decline="${invite.id}">Decline</button></div>`).join('')}</div>` : ''}
      <div class="card"><div class="panel-title">Your games in progress</div>${games.length ? games.map(game => `<button class="friend-row game-row" data-open-game="${game.id}"><span><b>${esc(game.white)}</b> vs <b>${esc(game.black)}</b> <small class="muted">${game.daily ? `Daily · ${game.daily} d/move` : esc(timeControlLabel(game.base, game.inc))}${game.rated ? ' · rated' : ''}</small></span><span class="grow"></span>${game.yourTurn ? '<span class="tag turn">Your move</span>' : '<span class="muted small">Waiting</span>'}${game.deadline ? `<small class="muted">${dayLeft(game.deadline)}</small>` : ''}</button>`).join('') : '<p class="muted">No games in progress.</p>'}</div>
      <div class="card"><div class="panel-title">Friends <span class="tag">${friends.length}</span></div>${friends.length ? friends.map(friend => `<div class="friend-row"><span class="presence ${social.isOnline(friend.uid) ? 'on' : ''}" title="${social.isOnline(friend.uid) ? 'Online' : 'Offline'}"></span><b>${esc(friend.username)}</b><span class="grow"></span><button class="btn small" data-chat="${friend.uid}">💬 Chat</button><button class="btn small btn-green" data-challenge="${friend.uid}">⚔ Challenge</button><button class="btn small" data-remove="${friend.uid}" aria-label="Remove friend" title="Remove friend">✕</button></div>`).join('') : '<p class="muted">No friends yet. Ask a friend for their username and send them a request.</p>'}</div>`;
    renderChat();
  }

  function renderChat(messages = []) {
    const host = $('#chat', root);
    if (!chatFriend) { host.innerHTML = '<div class="panel-title">Messages</div><p class="muted">Pick a friend and press Chat.</p>'; return; }
    const friend = social.state.friends.find(item => item.uid === chatFriend);
    host.innerHTML = `<div class="panel-title">${esc(friend?.username || 'Chat')}</div><div class="chat-log tall" id="dmLog">${messages.map(message => `<div class="chat-line ${message.uid === account.user.id ? 'mine' : ''}"><b>${message.uid === account.user.id ? 'You' : esc(friend?.username || '')}:</b> ${esc(message.text)}</div>`).join('') || '<span class="muted">No messages yet — say hi!</span>'}</div>
      <form id="dmForm" class="inline"><input id="dmText" maxlength="500" placeholder="Message…" autocomplete="off"/><button class="btn btn-green" type="submit">Send</button></form>`;
    const log = $('#dmLog', host);
    log.scrollTop = log.scrollHeight;
    $('#dmForm', host).onsubmit = async event => {
      event.preventDefault();
      const input = $('#dmText', host), text = input.value;
      if (!text.trim()) return;
      input.value = '';
      try { await social.sendMessage(chatFriend, text); } catch (error) { toast(error.message); }
    };
  }

  function openChat(friendUid) {
    unsubChat?.();
    chatFriend = friendUid;
    renderChat();
    unsubChat = social.openChat(friendUid, messages => { if (alive && chatFriend === friendUid) renderChat(messages); });
  }

  async function challengeDialog(friend) {
    const result = await modal({
      title: `Challenge ${friend.username}`,
      body: `<label class="field"><span>Game type</span><select id="chType"><option value="300,0">Blitz 5 min</option><option value="180,2">Blitz 3 | 2</option><option value="600,0">Rapid 10 min</option><option value="900,10">Rapid 15 | 10</option><option value="daily">Daily (days per move)</option></select></label>
        <label class="field" id="dailyField" hidden><span>Days per move</span><select id="chDays">${DAILY_CHOICES.map(d => `<option value="${d}" ${d === 3 ? 'selected' : ''}>${d} day${d === 1 ? '' : 's'}</option>`).join('')}</select></label>
        <label class="field"><span>You play</span><select id="chColor"><option value="">Random</option><option value="w">White</option><option value="b">Black</option></select></label>`,
      buttons: [{ label: 'Cancel', value: null }, { label: 'Send challenge', value: true, primary: true }],
      read: dialog => ({ type: dialog.querySelector('#chType').value, days: Number(dialog.querySelector('#chDays').value), color: dialog.querySelector('#chColor').value || null }),
    });
    return result && typeof result === 'object' ? result : null;
  }
  document.addEventListener('change', event => { if (event.target.id === 'chType') { const field = document.getElementById('dailyField'); if (field) field.hidden = event.target.value !== 'daily'; } });

  root.addEventListener('submit', async event => {
    if (event.target.id !== 'addForm') return;
    event.preventDefault();
    try {
      const result = await social.sendRequest($('#addName', root).value);
      toast(result.status === 'accepted' ? `You and ${result.username} are now friends` : `Friend request sent to ${result.username}`);
      $('#addName', root).value = '';
    } catch (error) { toast(error.message); }
  });

  root.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { dataset } = button;
    try {
      if (dataset.accept) await social.acceptRequest(social.state.requests.find(r => r.id === dataset.accept));
      else if (dataset.decline) await social.declineRequest(social.state.requests.find(r => r.id === dataset.decline));
      else if (dataset.chat) openChat(dataset.chat);
      else if (dataset.remove) {
        const friend = social.state.friends.find(f => f.uid === dataset.remove);
        if (await modal({ title: `Remove ${friend?.username}?`, buttons: [{ label: 'Cancel', value: false }, { label: 'Remove', value: true, primary: true }] })) await social.removeFriend(dataset.remove);
      } else if (dataset.challenge) {
        const friend = social.state.friends.find(f => f.uid === dataset.challenge), choice = await challengeDialog(friend);
        if (!choice) return;
        const options = choice.type === 'daily' ? { daily: choice.days, color: choice.color } : { base: Number(choice.type.split(',')[0]), inc: Number(choice.type.split(',')[1]), color: choice.color };
        await social.challengeFriend(friend, options);
        toast(options.daily ? `Daily challenge sent to ${friend.username}` : `Challenge sent to ${friend.username} — the game starts when they accept`);
        if (!options.daily) location.hash = '#play';
        else loadGames();
      } else if (dataset.inviteAccept) {
        const invite = social.state.invites.find(i => i.id === dataset.inviteAccept);
        await social.acceptInvite(invite);
        if (invite.daily) { toast('Daily game started — find it under “Your games in progress”'); loadGames(); } else location.hash = '#play';
      } else if (dataset.inviteDecline) await social.declineInvite(social.state.invites.find(i => i.id === dataset.inviteDecline));
    } catch (error) { toast(error.message); }
  });
  root.addEventListener('click', event => {
    const row = event.target.closest('[data-open-game]');
    if (!row) return;
    online.adopt(row.dataset.openGame);
    location.hash = '#play';
  });

  const onUpdate = () => { if (alive) render(); };
  social.addEventListener('update', onUpdate);
  render();
  loadGames();
  const refresh = setInterval(loadGames, 30000);
  return () => { alive = false; unsubChat?.(); social.removeEventListener('update', onUpdate); clearInterval(refresh); };
}
