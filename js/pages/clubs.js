// Clubs: browse, create, join and chat (Firebase only).
import { clubsClient } from '../online.js';
import { backend } from '../backend.js';
import { account } from '../account.js';
import { openAuthDialog } from '../auth-ui.js';
import { $, esc, toast, modal } from '../util.js';

export function mount(root) {
  const clubs = clubsClient();
  if (!clubs || backend.kind !== 'firebase') {
    root.innerHTML = '<div class="page-head"><h1>Clubs</h1></div><div class="card empty"><h3>Clubs need the online service</h3><p class="muted">Clubs are available when the site is connected to Firebase (see FIREBASE_SETUP.md).</p><a class="btn" href="#home">Back home</a></div>';
    return () => {};
  }
  if (!account.user) {
    root.innerHTML = '<div class="page-head"><h1>Clubs</h1></div><div class="card empty"><h3>Sign in to join clubs</h3><button class="btn btn-green" id="signin">Sign in</button></div>';
    $('#signin', root).onclick = () => openAuthDialog('login');
    return () => {};
  }

  const clubId = new URLSearchParams(location.hash.split('?')[1] || '').get('c');
  let alive = true, unsub = null;

  async function showList() {
    root.innerHTML = '<div class="page-head"><h1>Clubs</h1><p class="muted">Find a community, chat with members and organise games together.</p></div><div id="body"><span class="spinner"></span></div>';
    try {
      const [all, mine] = await Promise.all([clubs.list(), clubs.mine()]);
      if (!alive) return;
      const mineIds = new Set(mine.map(c => c.id));
      $('#body', root).innerHTML = `
        <div class="toolbar"><button class="btn btn-green" id="newClub">＋ Create a club</button></div>
        ${mine.length ? `<div class="section-title">Your clubs</div><div class="cards">${mine.map(c => `<a class="card club-card" href="#clubs?c=${c.id}"><h3>${esc(c.name)}</h3><span class="muted small">Open →</span></a>`).join('')}</div>` : ''}
        <div class="section-title">All clubs</div>
        <div class="cards">${all.length ? all.map(c => `<a class="card club-card" href="#clubs?c=${c.id}"><h3>${esc(c.name)}</h3><p class="muted">${esc(c.description || 'No description yet.')}</p><span class="muted small">${c.memberCount} member${c.memberCount === 1 ? '' : 's'} · by ${esc(c.ownerName)}${mineIds.has(c.id) ? ' · joined' : ''}</span></a>`).join('') : '<p class="muted">No clubs yet — be the first to create one!</p>'}</div>`;
      $('#newClub', root).onclick = async () => {
        const values = await modal({ title: 'Create a club', body: '<label class="field"><span>Club name</span><input id="cName" maxlength="40"/></label><label class="field"><span>Description (optional)</span><textarea id="cDesc" maxlength="300" style="min-height:70px"></textarea></label>', buttons: [{ label: 'Cancel', value: null }, { label: 'Create', value: true, primary: true }], read: d => ({ name: d.querySelector('#cName').value, description: d.querySelector('#cDesc').value }) });
        if (!values || typeof values !== 'object') return;
        try { const id = await clubs.create(values.name, values.description); location.hash = `#clubs?c=${id}`; } catch (error) { toast(error.message); }
      };
    } catch (error) { if (alive) $('#body', root).innerHTML = `<p class="bad">${esc(error.message)}</p>`; }
  }

  async function showClub(id) {
    root.innerHTML = '<div class="page-head"><a class="btn small" href="#clubs">← All clubs</a><h1 id="title">Club</h1></div><div id="body"><span class="spinner"></span></div>';
    try {
      const [club, member] = await Promise.all([clubs.get(id), clubs.isMember(id)]);
      if (!alive) return;
      if (!club) { $('#body', root).innerHTML = '<div class="card empty"><h3>This club does not exist</h3><a class="btn" href="#clubs">Back</a></div>'; return; }
      $('#title', root).textContent = club.name;
      const members = await clubs.members(id).catch(() => []);
      const owner = club.owner === account.user.id;
      $('#body', root).innerHTML = `
        <div class="game-layout friends-layout"><section class="friends-main">
          <div class="card"><p>${esc(club.description || 'No description yet.')}</p><p class="muted small">${club.memberCount} member${club.memberCount === 1 ? '' : 's'} · created by ${esc(club.ownerName)}</p>
            <div class="controls">${member ? (owner ? '<button class="btn" id="delClub">Delete club</button>' : '<button class="btn" id="leaveClub">Leave club</button>') : '<button class="btn btn-green" id="joinClub">Join this club</button>'}</div></div>
          <div class="card"><div class="panel-title">Members</div>${members.map(m => `<div class="friend-row"><b>${esc(m.username)}</b>${m.role === 'owner' ? '<span class="tag">owner</span>' : ''}</div>`).join('') || '<p class="muted">No members listed.</p>'}</div>
        </section><aside class="side-col card" id="chat"></aside></div>`;
      $('#joinClub', root)?.addEventListener('click', async () => { try { await clubs.join(id); toast('Welcome to the club!'); showClub(id); } catch (error) { toast(error.message); } });
      $('#leaveClub', root)?.addEventListener('click', async () => { try { await clubs.leave(id); location.hash = '#clubs'; } catch (error) { toast(error.message); } });
      $('#delClub', root)?.addEventListener('click', async () => { if (await modal({ title: 'Delete this club?', body: '<p>Members will lose access to it. This cannot be undone.</p>', buttons: [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, primary: true }] })) { try { await clubs.remove(id); location.hash = '#clubs'; } catch (error) { toast(error.message); } } });
      renderChat(id, member, []);
      if (member) { unsub?.(); unsub = clubs.openChat(id, messages => { if (alive) renderChat(id, true, messages); }); }
    } catch (error) { if (alive) $('#body', root).innerHTML = `<p class="bad">${esc(error.message)}</p>`; }
  }

  function renderChat(id, member, messages) {
    const host = $('#chat', root);
    if (!host) return;
    if (!member) { host.innerHTML = '<div class="panel-title">Club chat</div><p class="muted">Join the club to read and write messages.</p>'; return; }
    host.innerHTML = `<div class="panel-title">Club chat</div><div class="chat-log tall" id="log">${messages.map(m => `<div class="chat-line ${m.uid === account.user.id ? 'mine' : ''}"><b>${esc(m.name)}:</b> ${esc(m.text)}</div>`).join('') || '<span class="muted">No messages yet.</span>'}</div><form class="inline" id="form"><input id="text" maxlength="300" placeholder="Message the club…" autocomplete="off"/><button class="btn btn-green" type="submit">Send</button></form>`;
    const log = $('#log', host);
    log.scrollTop = log.scrollHeight;
    $('#form', host).onsubmit = async event => {
      event.preventDefault();
      const input = $('#text', host), text = input.value;
      if (!text.trim()) return;
      input.value = '';
      try { await clubs.sendMessage(id, text); } catch (error) { toast(error.message); }
    };
  }

  if (clubId) showClub(clubId); else showList();
  return () => { alive = false; unsub?.(); };
}
