// Cloud workspace. Every card comes from the signed-in user's projects query.
export function createProjectHome({ onOpen, onCreate, onRename, onArchive, onSignIn, onSignOut, onRefresh, target }) {
  const style = document.createElement('style');
  style.textContent = `
  #focus-home{position:fixed;inset:0;z-index:90;background:#f7f7f8;color:#27262c;font:14px Inter,'Noto Sans Thai',sans-serif;overflow:auto}
  #focus-home[hidden]{display:none!important}#focus-home *{box-sizing:border-box}#focus-home button,#focus-home input,#focus-home select{font:inherit}
  #focus-home button{cursor:pointer}#focus-home button:focus-visible,#focus-home input:focus-visible,#focus-home select:focus-visible{outline:3px solid #ae9aca;outline-offset:2px}
  .fh-shell{min-height:100vh;display:grid;grid-template-columns:236px minmax(0,1fr)}.fh-side{display:flex;flex-direction:column;background:#fff;border-right:1px solid #e6e5e9;padding:26px 14px}
  .fh-logo{display:flex;align-items:center;gap:11px;padding:3px 13px 37px;font-size:18px;font-weight:800;letter-spacing:-.6px}.fh-logo img{width:38px;height:38px;object-fit:contain}.fh-logo small{display:block;font-size:10px;color:#929099;letter-spacing:.13em}
  .fh-nav{display:grid;gap:4px}.fh-nav button{width:100%;border:0;background:transparent;text-align:left;border-radius:9px;padding:12px 15px;color:#686770;font-weight:600}.fh-nav button.active{background:#f1eef4;color:#372e43}.fh-nav button:hover{background:#f7f4f9}
  .fh-sidebottom{margin-top:auto;border-top:1px solid #ecebef;padding:20px 12px 0;color:#88848e;font-size:12px}.fh-account{display:flex;align-items:center;gap:10px;margin-top:17px;color:#333;font-weight:700;overflow-wrap:anywhere}.fh-avatar{width:32px;height:32px;flex:none;border-radius:50%;display:grid;place-items:center;background:#eee7f4;color:#59496b}
  .fh-top{height:73px;display:flex;align-items:center;justify-content:space-between;padding:0 48px;background:#fff;border-bottom:1px solid #e7e6ea;color:#77727e;font-size:13px}.fh-top strong{color:#333}.fh-top button{background:none;border:0;color:#5c4b70;font-weight:700}
  .fh-content{max-width:1530px;margin:auto;padding:49px 48px 90px}.fh-hero{display:flex;align-items:end;justify-content:space-between;gap:18px}.fh-kicker{font-size:11px;letter-spacing:.15em;font-weight:800;color:#877b93;margin:0 0 12px}.fh-hero h1{font-size:38px;letter-spacing:-1.5px;line-height:1.2;margin:0 0 9px}.fh-sub{margin:0;color:#88858e;font-size:15px}
  .fh-primary{border:0;border-radius:9px;background:#28252d;color:#fff;padding:12px 18px;font-weight:700;white-space:nowrap}.fh-primary:hover{background:#51425d}.fh-primary:disabled{opacity:.45;cursor:not-allowed}
  .fh-tools{display:flex;align-items:center;justify-content:space-between;gap:20px;margin:48px 0 21px}.fh-tabs{display:flex;gap:26px;border-bottom:1px solid #dedce2}.fh-tabs button{padding:0 0 13px;background:none;border:0;color:#88848f;font-weight:700}.fh-tabs button.active{color:#4c3e60;border-bottom:2px solid #8a72a5}.fh-filters{display:flex;align-items:center;gap:9px}.fh-search,.fh-sort{height:40px;background:#fff;border:1px solid #e0dee4;border-radius:9px;padding:0 12px;color:#5e5865}.fh-search{width:250px}.fh-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px}.fh-card{min-width:0;background:#fff;border:1px solid #e8e6eb;border-radius:13px;overflow:hidden;transition:transform .18s,box-shadow .18s}.fh-card:hover{transform:translateY(-3px);box-shadow:0 15px 35px #2d27301a}
  .fh-thumb{height:205px;position:relative;overflow:hidden;background:linear-gradient(145deg,#f6f3f9,#e8e3ee 55%,#ded8e5);display:grid;place-items:center}.fh-thumb::before{content:'';position:absolute;inset:17% 13%;border:1px solid #c8bed1;border-radius:8px;transform:skewY(-10deg);box-shadow:20px 13px 0 -1px #dad2e1}.fh-thumb img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#eeeff2}.fh-placeholder{z-index:1;background:#ffffffcc;border:1px solid #ded7e5;border-radius:9px;padding:9px 13px;color:#70647c;font-weight:700}
  .fh-type{position:absolute;z-index:2;top:14px;left:14px;background:#fffffff0;padding:5px 9px;border-radius:6px;font-size:11px;font-weight:700}.fh-body{padding:18px}.fh-row{display:flex;align-items:start;gap:5px}.fh-name{font-size:16px;margin:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fh-star{background:none;border:0;font-size:22px;line-height:20px;color:#857093;padding:1px 4px}.fh-star[aria-pressed=true]{color:#795d96}.fh-meta{font-size:12px;color:#86818c;margin:9px 0 15px}.fh-badge{font-size:11px;background:#f3eef7;color:#715e82;padding:3px 7px;border-radius:5px;margin-right:5px}.fh-card-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.fh-open{background:#fff;border:1px solid #ded9e5;border-radius:7px;padding:7px 12px;color:#544567;font-size:12px;font-weight:700}.fh-open:hover{background:#f4eff8}.fh-card-btn{background:#fff;border:1px solid #e4e1ea;border-radius:7px;padding:7px 10px;color:#686270;font-size:12px;font-weight:600}.fh-card-btn:hover{background:#f7f4f9}.fh-card-btn.danger:hover{background:#fdf2f4;color:#a53a4a;border-color:#ecccd2}.fh-card-btn:disabled,.fh-open:disabled{opacity:.45;cursor:not-allowed}
  .fh-new{min-height:290px;border:1px dashed #c9c2d0;border-radius:13px;background:#faf9fb;color:#564a61;display:grid;place-content:center;justify-items:center;gap:8px}.fh-new b{font-size:29px;background:#eee8f3;width:52px;height:52px;display:grid;place-items:center;border-radius:14px}.fh-empty{grid-column:1/-1;text-align:center;padding:65px 20px;color:#817a87}.fh-message-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:15px}.fh-message{color:#b04756;margin:0}.fh-message.info{color:#5c4b70;font-weight:600}.fh-retry{border:1px solid #d9cbd0;border-radius:7px;background:#fff;color:#5c4b70;padding:5px 11px;font-size:12px;font-weight:700}.fh-retry:hover{background:#f7f4f9}
  .fh-create{border:0;border-radius:14px;padding:27px;width:min(420px,calc(100vw - 32px));box-shadow:0 30px 80px #0004}.fh-create::backdrop{background:#19151db3}.fh-create h2{margin:0 0 16px}.fh-create label{display:block;font-weight:700;margin:12px 0 7px}.fh-create input,.fh-create select{width:100%;border:1px solid #dbd7df;border-radius:8px;padding:10px}.fh-actions{display:flex;justify-content:end;gap:9px;margin-top:23px}.fh-actions button{border:1px solid #ddd7e2;border-radius:8px;background:#fff;padding:9px 13px}.fh-actions button.fh-primary{border-color:#28252d;background:#28252d;color:#fff}.fh-actions button.fh-primary:hover{background:#51425d}
  @media(max-width:1100px){.fh-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.fh-content{padding:38px 28px}.fh-top{padding:0 28px}}@media(max-width:700px){.fh-shell{grid-template-columns:1fr}.fh-side{padding:9px 15px}.fh-logo{padding:0}.fh-nav{display:flex}.fh-sidebottom{display:none}.fh-top{height:46px;padding:0 18px}.fh-content{padding:30px 18px}.fh-hero h1{font-size:29px}.fh-tools{display:block;margin:32px 0 18px}.fh-tabs{margin-bottom:16px}.fh-filters{display:flex}.fh-search{min-width:0;flex:1}.fh-sort{max-width:135px}.fh-grid{grid-template-columns:1fr}}
  `;
  document.head.append(style);
  const root = document.createElement('div');
  root.id = 'focus-home';
  root.innerHTML = `<div class="fh-shell"><aside class="fh-side"><div class="fh-logo"><img src="../assets/foyer/Ci/Icon-Focus%203D.png" alt=""><div>FOCUS 3D<small>MOCKUP STUDIO</small></div></div><nav class="fh-nav" aria-label="หมวดโปรเจกต์"><button data-view="all" class="active">▦ &nbsp; โปรเจกต์ทั้งหมด</button><button data-view="recent">◷ &nbsp; ล่าสุด</button><button data-view="favorites">☆ &nbsp; รายการโปรด</button></nav><div class="fh-sidebottom">พื้นที่ออกแบบของคุณ<div class="fh-account"><span class="fh-avatar">F</span><span data-account>ยังไม่เข้าสู่ระบบ</span></div></div></aside><main><div class="fh-top"><span>Workspace &nbsp;/&nbsp; <strong>Projects · ${target === 'prod' ? 'Cloud' : target === 'dev' ? 'Cloud Dev' : 'Cloud local'}</strong></span><div><button data-refresh hidden>รีเฟรชรายการ</button><button data-signin>เข้าสู่ระบบ</button><button data-signout hidden>ออกจากระบบ</button><button data-editor hidden>กลับไปตัวแก้ไข 3D ↗</button></div></div><div class="fh-content"><div class="fh-hero"><div><p class="fh-kicker">YOUR WORKSPACE</p><h1>โปรเจกต์ของคุณ</h1><p class="fh-sub">กลับไปทำงานต่อ หรือเริ่มสร้างพื้นที่ใหม่ของคุณ</p></div><button class="fh-primary" data-create>＋ &nbsp; สร้างโปรเจกต์ใหม่</button></div><div class="fh-tools"><div class="fh-tabs"><button data-view="all" class="active">ทั้งหมด</button><button data-view="recent">ล่าสุด</button><button data-view="favorites">รายการโปรด</button></div><div class="fh-filters"><input class="fh-search" data-search type="search" placeholder="ค้นหาโปรเจกต์" aria-label="ค้นหาโปรเจกต์"><select class="fh-sort" data-sort aria-label="เรียงโปรเจกต์"><option value="new">แก้ไขล่าสุด</option><option value="old">แก้ไขเก่าสุด</option><option value="name">ชื่อ ก–ฮ</option></select></div></div><section class="fh-grid" data-grid aria-label="รายการโปรเจกต์"></section><div class="fh-message-row"><p class="fh-message" data-message role="status"></p><button type="button" class="fh-retry" data-retry hidden>ลองใหม่</button></div></div></main></div><dialog class="fh-create"><form method="dialog"><h2>สร้างโปรเจกต์ใหม่</h2><label for="fh-project-name">ชื่อโปรเจกต์</label><input id="fh-project-name" name="name" required maxlength="200" placeholder="เช่น บูธงานแสดงสินค้า"><label for="fh-project-type">ประเภทงาน</label><select id="fh-project-type" name="type"><option>Booth Design</option><option>Stage Design</option><option>Exhibition</option><option>3D Project</option></select><div class="fh-actions"><button type="button" data-cancel-create>ยกเลิก</button><button type="submit" class="fh-primary" value="create">สร้างและเปิด</button></div></form></dialog><dialog class="fh-create fh-rename"><form method="dialog"><h2>เปลี่ยนชื่อโปรเจกต์</h2><label for="fh-rename-input">ชื่อโปรเจกต์ใหม่</label><input id="fh-rename-input" name="name" required maxlength="200"><div class="fh-actions"><button type="button" data-cancel-rename>ยกเลิก</button><button type="submit" class="fh-primary" value="rename">บันทึกชื่อ</button></div></form></dialog><dialog class="fh-create fh-archive"><form method="dialog"><h2>เก็บโปรเจกต์เข้าคลัง</h2><p data-archive-text style="color:#66616c;line-height:1.5;margin:0"></p><div class="fh-actions"><button type="button" data-cancel-archive>ยกเลิก</button><button type="submit" class="fh-primary" value="archive">ยืนยันเก็บเข้าคลัง</button></div></form></dialog>`;
  document.body.append(root);
  const $ = s => root.querySelector(s);
  let user, projects = [], covers = new Map(), view = 'all', visible = true, busy = false, editorOpened = false, renamingProject = null, archivingProject = null;
  const clearCover = cover => { if (cover?.url?.startsWith('blob:')) URL.revokeObjectURL(cover.url); };
  const favoriteKey = () => 'focus-project-favorites:' + target + ':' + user?.id;
  const favorites = () => { try { return new Set(JSON.parse(localStorage.getItem(favoriteKey()) || '[]')); } catch { return new Set(); } };
  const dateText = value => value ? new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
  function button(label, cls, click) { const el = document.createElement('button'); el.textContent = label; el.className = cls; el.onclick = click; return el; }
  function render() {
    root.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    $('[data-account]').textContent = user?.email || 'ยังไม่เข้าสู่ระบบ';
    $('[data-editor]').hidden = !editorOpened;
    $('[data-signin]').hidden = Boolean(user);
    $('[data-signout]').hidden = !user;
    $('[data-refresh]').hidden = !user;
    $('[data-signin]').disabled = busy;
    $('[data-signout]').disabled = busy;
    $('[data-refresh]').disabled = busy;
    const grid = $('[data-grid]'); grid.replaceChildren();
    if (!user) { grid.append(Object.assign(document.createElement('div'), { className: 'fh-empty', textContent: 'เข้าสู่ระบบเพื่อดูโปรเจกต์ที่บันทึกไว้บน Cloud' })); return; }
    const starred = favorites(), query = $('[data-search]').value.trim().toLocaleLowerCase();
    let rows = projects.filter(p => (view !== 'favorites' || starred.has(p.id)) && (!query || p.name.toLocaleLowerCase().includes(query)));
    const sort = $('[data-sort]').value;
    if (view === 'recent') {
      rows.sort((a, b) => new Date(b.last_opened_at || b.updated_at) - new Date(a.last_opened_at || a.updated_at));
      rows = rows.slice(0, 12);
    } else {
      rows.sort((a,b) => sort === 'name' ? a.name.localeCompare(b.name, 'th') : sort === 'old' ? new Date(a.updated_at)-new Date(b.updated_at) : new Date(b.updated_at)-new Date(a.updated_at));
    }
    for (const project of rows) {
      const card = document.createElement('article'); card.className = 'fh-card'; card.dataset.projectId = project.id;
      const thumb = document.createElement('div'); thumb.className = 'fh-thumb';
      const cover = covers.get(project.id);
      if (cover?.url) { const img = document.createElement('img'); img.src = cover.url; img.alt = 'ภาพพรีวิว ' + project.name; thumb.append(img); }
      else { const fallback = document.createElement('span'); fallback.className = 'fh-placeholder'; fallback.textContent = 'FOCUS 3D'; thumb.append(fallback); }
      const type = document.createElement('span'); type.className = 'fh-type'; type.textContent = cover?.type || '3D Project'; thumb.append(type);
      const body = document.createElement('div'); body.className = 'fh-body';
      const row = document.createElement('div'); row.className = 'fh-row';
      const heading = document.createElement('h2'); heading.className = 'fh-name'; heading.title = project.name; heading.textContent = project.name;
      const star = button(starred.has(project.id) ? '★' : '☆', 'fh-star', e => { e.stopPropagation(); const ids = favorites(); ids.has(project.id) ? ids.delete(project.id) : ids.add(project.id); localStorage.setItem(favoriteKey(), JSON.stringify([...ids])); render(); });
      star.type = 'button'; star.setAttribute('aria-label', (starred.has(project.id) ? 'นำออกจาก' : 'เพิ่มใน') + 'รายการโปรด'); star.setAttribute('aria-pressed', starred.has(project.id)); row.append(heading, star);
      const meta = document.createElement('p'); meta.className = 'fh-meta'; const badge = document.createElement('span'); badge.className = 'fh-badge'; badge.textContent = '3D PROJECT'; meta.append(badge, ' แก้ไข ' + dateText(project.updated_at));
      if (projects.some(other => other.id !== project.id && other.name === project.name)) {
        const identity = document.createElement('span');
        identity.title = project.id;
        identity.textContent = ' · ' + project.id.slice(0, 8);
        meta.append(identity);
      }
      const actions = document.createElement('div'); actions.className = 'fh-card-actions';
      const open = button('เปิดโปรเจกต์ ↗', 'fh-open', () => onOpen(project)); open.disabled = busy;
      actions.append(open);
      if (onRename) {
        const rename = button('เปลี่ยนชื่อ', 'fh-card-btn', e => { e.stopPropagation(); renamingProject = project; $('.fh-rename input').value = project.name; $('.fh-rename').showModal(); $('.fh-rename input').select(); });
        rename.type = 'button'; rename.disabled = busy; actions.append(rename);
      }
      if (onArchive) {
        const archive = button('เก็บเข้าคลัง', 'fh-card-btn danger', e => { e.stopPropagation(); archivingProject = project; $('[data-archive-text]').textContent = `ต้องการเก็บ “${project.name}” เข้าคลังหรือไม่? โปรเจกต์จะถูกซ่อนจากรายการหลัก`; $('.fh-archive').showModal(); });
        archive.type = 'button'; archive.disabled = busy; actions.append(archive);
      }
      body.append(row, meta, actions); card.append(thumb, body); card.onclick = e => { if (!busy && !e.target.closest('button')) onOpen(project); }; grid.append(card);
    }
    if (view === 'all' && !query) { const create = button('＋  สร้างโปรเจกต์ใหม่', 'fh-new', () => $('[data-create]').click()); grid.append(create); }
    if (!rows.length && (view !== 'all' || query)) grid.append(Object.assign(document.createElement('p'), { className: 'fh-empty', textContent: 'ไม่พบโปรเจกต์' }));
  }
  root.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; render(); });
  $('[data-search]').oninput = render; $('[data-sort]').onchange = render;
  $('[data-create]').onclick = () => user ? $('.fh-create').showModal() : onSignIn();
  $('[data-cancel-create]').onclick = () => { $('.fh-create').close(); $('.fh-create form').reset(); };
  $('.fh-create form').onsubmit = e => { if (e.submitter && e.submitter.value !== 'create') return; e.preventDefault(); const form = e.currentTarget; const name = form.elements.name.value.trim(), type = form.elements.type.value; if (!name) return; $('.fh-create').close(); form.reset(); onCreate(name, type || '3D Project'); };
  $('[data-cancel-rename]').onclick = () => { renamingProject = null; $('.fh-rename').close(); };
  $('.fh-rename form').onsubmit = e => { if (e.submitter && e.submitter.value !== 'rename') return; e.preventDefault(); const targetProject = renamingProject; const name = e.currentTarget.elements.name.value.trim(); renamingProject = null; $('.fh-rename').close(); if (targetProject && name && name !== targetProject.name) onRename?.(targetProject, name); };
  $('[data-cancel-archive]').onclick = () => { archivingProject = null; $('.fh-archive').close(); };
  $('.fh-archive form').onsubmit = e => { if (e.submitter && e.submitter.value !== 'archive') return; e.preventDefault(); const targetProject = archivingProject; archivingProject = null; $('.fh-archive').close(); if (targetProject) onArchive?.(targetProject); };
  $('[data-signin]').onclick = onSignIn;
  $('[data-signout]').onclick = onSignOut;
  $('[data-refresh]').onclick = onRefresh;
  $('[data-editor]').onclick = () => { root.hidden = true; visible = false; };
  render();
  return {
    show(rememberEditor = false) { editorOpened ||= rememberEditor; root.hidden = false; visible = true; render(); },
    hide(rememberEditor = true) { root.hidden = true; visible = false; editorOpened ||= rememberEditor; },
    get visible() { return visible; },
    setUser(value) {
      if (user?.id !== value?.id) {
        projects = [];
        for (const cover of covers.values()) clearCover(cover);
        covers.clear();
        editorOpened = false;
      }
      user = value;
      render();
    },
    setProjects(value) {
      const previous = new Map(projects.map(project => [project.id, project.head_revision]));
      const current = new Map(value.map(project => [project.id, project.head_revision]));
      for (const [id, cover] of covers) {
        if (previous.get(id) === current.get(id)) continue;
        clearCover(cover);
        covers.delete(id);
      }
      projects = value;
      render();
    },
    setCover(id, value) { clearCover(covers.get(id)); covers.set(id, value); render(); },
    setBusy(value) { busy = value; $('[data-create]').disabled = value; render(); },
    message(value, onRetry = null, isInfo = false) {
      const el = $('[data-message]');
      el.textContent = value || '';
      el.classList.toggle('info', Boolean(isInfo));
      const retry = $('[data-retry]');
      retry.hidden = !onRetry || !value;
      retry.onclick = onRetry ? () => onRetry() : null;
    },
  };
}
