// Forum and blogs (Firebase only): topics by category, replies, delete your own.
import { forumClient } from '../online.js';
import { FORUM_CATEGORIES } from '../backends/firebase-forum.js';
import { backend } from '../backend.js';
import { account } from '../account.js';
import { openAuthDialog } from '../auth-ui.js';
import { $, $$, esc, toast, modal } from '../util.js';

const ago = t => {
  const s = Math.max(1, Math.round((Date.now() - t) / 1000));
  return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
};
const paragraphs = text => esc(text).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');

export function mount(root) {
  const forum = forumClient();
  if (!forum || backend.kind !== 'firebase') {
    root.innerHTML = '<div class="page-head"><h1>Forum</h1></div><div class="card empty"><h3>The forum needs the online service</h3><p class="muted">It is available when the site is connected to Firebase.</p><a class="btn" href="#home">Back home</a></div>';
    return () => {};
  }
  if (!account.user) {
    root.innerHTML = '<div class="page-head"><h1>Forum</h1></div><div class="card empty"><h3>Sign in to read and post</h3><button class="btn btn-green" id="signin">Sign in</button></div>';
    $('#signin', root).onclick = () => openAuthDialog('login');
    return () => {};
  }

  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const topicId = params.get('t'), category = params.get('cat');
  let alive = true;

  async function showList() {
    root.innerHTML = '<div class="page-head"><h1>Forum &amp; blogs</h1><p class="muted">Talk chess, share a game, or write a post.</p></div><div id="body"><span class="spinner"></span></div>';
    try {
      const topics = await forum.list(category);
      if (!alive) return;
      $('#body', root).innerHTML = `
        <div class="toolbar"><button class="btn btn-green" id="newTopic">＋ New post</button>
          <div class="seg">${[null, ...FORUM_CATEGORIES].map(c => `<a class="${(category || null) === c ? 'selected' : ''}" href="#forum${c ? `?cat=${encodeURIComponent(c)}` : ''}">${c || 'All'}</a>`).join('')}</div></div>
        <div class="cards">${topics.length ? topics.map(t => `<a class="card club-card" href="#forum?t=${t.id}"><h3>${esc(t.title)}</h3><p class="muted">${esc(t.body.slice(0, 140))}${t.body.length > 140 ? '…' : ''}</p><span class="muted small">${esc(t.category)} · ${esc(t.name)} · ${t.replyCount} repl${t.replyCount === 1 ? 'y' : 'ies'} · active ${ago(t.lastAt)}</span></a>`).join('') : '<p class="muted">Nothing here yet — start the conversation!</p>'}</div>`;
      $('#newTopic', root).onclick = async () => {
        const values = await modal({ title: 'New post', body: `<label class="field"><span>Category</span><select id="fCat">${FORUM_CATEGORIES.map(c => `<option>${c}</option>`).join('')}</select></label><label class="field"><span>Title</span><input id="fTitle" maxlength="100"/></label><label class="field"><span>Text</span><textarea id="fBody" maxlength="5000" style="min-height:140px"></textarea></label>`, buttons: [{ label: 'Cancel', value: null }, { label: 'Post', value: true, primary: true }], read: d => ({ category: d.querySelector('#fCat').value, title: d.querySelector('#fTitle').value, body: d.querySelector('#fBody').value }) });
        if (!values || typeof values !== 'object') return;
        try { const id = await forum.create(values); location.hash = `#forum?t=${id}`; } catch (error) { toast(error.message); }
      };
    } catch (error) { if (alive) $('#body', root).innerHTML = `<p class="bad">${esc(error.message)}</p>`; }
  }

  async function showTopic() {
    root.innerHTML = '<div id="body"><span class="spinner"></span></div>';
    try {
      const [topic, replies] = await Promise.all([forum.get(topicId), forum.replies(topicId)]);
      if (!alive) return;
      if (!topic) { $('#body', root).innerHTML = '<div class="card empty"><h3>That post no longer exists</h3><a class="btn" href="#forum">Back to the forum</a></div>'; return; }
      const mine = topic.uid === account.user.uid;
      $('#body', root).innerHTML = `
        <p><a href="#forum">← All posts</a></p>
        <div class="page-head"><h1>${esc(topic.title)}</h1><p class="muted">${esc(topic.category)} · by ${esc(topic.name)} · ${ago(topic.created)}</p></div>
        <div class="card forum-post">${paragraphs(topic.body)}${mine ? '<p><button class="btn small" id="delTopic">Delete post</button></p>' : ''}</div>
        <div class="section-title">${replies.length} repl${replies.length === 1 ? 'y' : 'ies'}</div>
        ${replies.map(r => `<div class="card forum-reply"><div class="muted small"><strong>${esc(r.name)}</strong> · ${ago(r.t)}</div>${paragraphs(r.text)}</div>`).join('')}
        <div class="card"><label class="field"><span>Your reply</span><textarea id="replyText" maxlength="2000" style="min-height:90px"></textarea></label><button class="btn btn-green" id="sendReply">Reply</button></div>`;
      $('#sendReply', root).onclick = async () => {
        try { await forum.reply(topicId, $('#replyText', root).value); if (alive) showTopic(); } catch (error) { toast(error.message); }
      };
      $('#delTopic', root)?.addEventListener('click', async () => {
        if (!(await modal({ title: 'Delete this post?', body: '<p>Replies will no longer be reachable.</p>', buttons: [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, primary: true }] }))) return;
        try { await forum.remove(topicId); location.hash = '#forum'; } catch (error) { toast(error.message); }
      });
    } catch (error) { if (alive) $('#body', root).innerHTML = `<p class="bad">${esc(error.message)}</p>`; }
  }

  topicId ? showTopic() : showList();
  return () => { alive = false; };
}
