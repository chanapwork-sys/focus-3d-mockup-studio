import { cloudClient, hashSource, normalizeSnapshot, packScene, processJob, snapshotJob } from './cloud-save.mjs?v=20261202-1';
import { createProjectHome } from './project-home.mjs?v=20261202-1';

function openJournal() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('booth-studio-cloud-local', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('jobs', { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function journal(db, method, value) {
  const connection = await db;
  return new Promise((resolve, reject) => {
    const tx = connection.transaction('jobs', method === 'put' || method === 'delete' ? 'readwrite' : 'readonly');
    const store = tx.objectStore('jobs');
    const request = value === undefined ? store[method]() : store[method](value);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

export function installCloudPanel({ container, getSnapshot, restoreProject, newProject, capturePreview, config, isEditing = () => false, onSaveState = () => {} }) {
  const persistSession = config.target === 'dev' || config.target === 'prod';
  const client = cloudClient(config, fetch, persistSession ? window.localStorage : undefined);
  const cloudLabel = config.target === 'prod' ? 'Cloud' : config.target === 'dev' ? 'Cloud Dev' : 'Cloud local';
  const db = openJournal();
  db.catch(() => {});
  const launch = document.createElement('button');
  launch.className = 'btn';
  launch.textContent = cloudLabel;
  const homeButton = document.createElement('button');
  homeButton.className = 'btn';
  homeButton.textContent = 'โปรเจกต์ของคุณ';
  const dialog = document.createElement('dialog');
  dialog.style.cssText = 'max-width:min(560px,92vw);max-height:80vh;overflow:auto;border:1px solid #d8dbe2;border-radius:12px;padding:20px;color:#24252b';
  dialog.innerHTML = `<h2>${cloudLabel}</h2>
    <form data-auth hidden>
      <label>อีเมล <input type="email" name="email" autocomplete="username" required></label>
      <label>รหัสผ่าน <input type="password" name="password" autocomplete="current-password" required></label>
      <button class="btn" type="submit">เข้าสู่ระบบ</button>
    </form>
    <section data-work hidden>
      <p data-account></p>
      <p><button class="btn" data-save>บันทึกฉากปัจจุบัน</button>
      <button class="btn" data-load>โหลดรายการโปรเจกต์</button>
      <button class="btn" data-exit>ออกจากระบบ</button></p>
      <label>นำเข้า JSON ขึ้น Cloud <input type="file" accept=".json,application/json" data-import></label>
      <ul data-pending></ul><ul data-projects></ul>
    </section>
    <p role="status" aria-live="polite" data-status></p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-retry hidden>ลองใหม่</button><button class="btn" data-close>ปิด</button></div>`;
  document.body.append(dialog);
  container.append(launch);
  container.prepend(homeButton);
  const find = selector => dialog.querySelector(selector);
  const status = text => { find('[data-status]').textContent = text; };
  let user;
  let active;
  let busy = false;
  let coverLoad = 0;
  let autosaveTimer;
  let conflictPaused = false;
  let pendingInitialProjectId = new URLSearchParams(location.search).get('project');
  const syncChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('focus-3d-cloud-sync') : null;
  let remoteCheckInFlight = false;
  let notifiedRemoteRevision = 0;
  const liveSyncBanner = document.createElement('div');
  liveSyncBanner.hidden = true;
  liveSyncBanner.style.cssText = 'position:fixed;top:72px;left:50%;transform:translateX(-50%);z-index:90;display:none;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;background:#1e293b;color:#fff;font-size:12.5px;box-shadow:0 10px 28px rgba(15,23,42,.28)';
  liveSyncBanner.innerHTML = '<span data-sync-msg>พบฉบับใหม่บน Cloud</span><button type="button" class="btn" data-sync-load style="padding:4px 10px;font-size:12px;background:#2563eb;border-color:#2563eb;color:#fff">โหลดฉบับล่าสุด</button><button type="button" class="btn" data-sync-dismiss style="padding:4px 8px;font-size:12px;background:transparent;border-color:#64748b;color:#e2e8f0">ปิด</button>';
  document.body.append(liveSyncBanner);
  const hideLiveSyncBanner = () => { liveSyncBanner.hidden = true; liveSyncBanner.style.display = 'none'; };
  const showLiveSyncBanner = (projectId, latestRevision) => {
    liveSyncBanner.querySelector('[data-sync-msg]').textContent = `พบฉบับใหม่ (revision ${latestRevision}) จาก Codex / เครื่องอื่น`;
    liveSyncBanner.querySelector('[data-sync-load]').onclick = () => {
      void run(async () => {
        if (active?.projectId !== projectId || active.revision >= latestRevision) return;
        if (!await canReplaceEditor()) return;
        await open(projectId, latestRevision, { preserveCamera: true, confirmedSnapshot: sceneSignature(snapshotText()) });
      });
    };
    liveSyncBanner.querySelector('[data-sync-dismiss]').onclick = hideLiveSyncBanner;
    liveSyncBanner.hidden = false;
    liveSyncBanner.style.display = 'flex';
  };
  let editorSnapshot = JSON.stringify(getSnapshot());
  const syncProjectUrl = projectId => {
    try {
      const url = new URL(location.href);
      if (projectId) url.searchParams.set('project', projectId);
      else url.searchParams.delete('project');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {}
  };
  const snapshotText = () => JSON.stringify(getSnapshot());
  const sceneSignature = text => {
    if (!text) return text;
    const snapshot = JSON.parse(text);
    delete snapshot.camera;
    return JSON.stringify(snapshot);
  };
  const editorHasChanges = () => isEditing() ||
    sceneSignature(snapshotText()) !== sceneSignature(editorSnapshot);

  const confirmDialog = document.createElement('dialog');
  confirmDialog.style.cssText = 'margin:auto;box-sizing:border-box;border:0;border-radius:14px;padding:24px;max-width:min(460px,90vw);box-shadow:0 20px 70px #0005';
  confirmDialog.innerHTML = '<h2>มีงานที่ยังไม่ได้บันทึก</h2><p>หากเปลี่ยนโปรเจกต์ การเปลี่ยนแปลงในฉากนี้จะหายไป</p><div style="display:flex;justify-content:flex-end;gap:8px"><button class="btn" data-cancel>ยกเลิก</button><button class="btn dark" data-confirm>เปลี่ยนโปรเจกต์</button></div>';
  document.body.append(confirmDialog);
  const conflictDialog = document.createElement('dialog');
  conflictDialog.style.cssText = 'margin:auto;box-sizing:border-box;border:0;border-radius:14px;padding:24px;max-width:min(480px,92vw);box-shadow:0 20px 70px #0005';
  conflictDialog.innerHTML = '<h2>พบฉบับใหม่กว่าบน Cloud</h2><p data-conflict-text>โปรเจกต์นี้ถูกบันทึกจากเครื่องอื่นแล้ว คุณต้องการเปิดฉบับล่าสุดหรือบันทึกงานปัจจุบันเป็นสำเนาใหม่?</p><div style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:16px"><button class="btn" data-cancel>ยกเลิก</button><button class="btn" data-latest>เปิดฉบับล่าสุด</button><button class="btn dark" data-copy>บันทึกเป็นสำเนาใหม่</button></div>';
  document.body.append(conflictDialog);
  const askConflictAction = latestRevision => {
    conflictDialog.querySelector('[data-conflict-text]').textContent =
      `บน Cloud มี revision ${latestRevision} แล้ว การบันทึกทับอาจเขียนทับงานของอีกเครื่อง คุณต้องการเปิดฉบับล่าสุดหรือบันทึกงานปัจจุบันเป็นสำเนาใหม่?`;
    if (conflictDialog.open) return Promise.resolve('cancel');
    return new Promise(resolve => {
      const finish = value => { conflictDialog.close(); resolve(value); };
      conflictDialog.querySelector('[data-cancel]').onclick = () => finish('cancel');
      conflictDialog.querySelector('[data-latest]').onclick = () => finish('latest');
      conflictDialog.querySelector('[data-copy]').onclick = () => finish('copy');
      conflictDialog.oncancel = event => { event.preventDefault(); finish('cancel'); };
      conflictDialog.showModal();
    });
  };
  const canReplaceEditor = async () => {
    if (!editorHasChanges()) return true;
    if (confirmDialog.open) return false;
    return new Promise(resolve => {
      const finish = value => { confirmDialog.close(); resolve(value); };
      confirmDialog.querySelector('[data-cancel]').onclick = () => finish(false);
      confirmDialog.querySelector('[data-confirm]').onclick = () => finish(true);
      confirmDialog.oncancel = event => { event.preventDefault(); finish(false); };
      confirmDialog.showModal();
    });
  };
  const home = createProjectHome({ target: config.target,
    onOpen: project => run(async () => {
      if (active?.projectId === project.id) { home.hide(); return; }
      if (!await canReplaceEditor()) { home.hide(); return; }
      await open(project.id, project.head_revision); dialog.close();
    }),
    onCreate: (name, type) => run(async () => { if (!await canReplaceEditor()) { home.hide(); return; } await newProject(name, type); active = undefined; syncProjectUrl(null); editorSnapshot = undefined; onSaveState('dirty'); home.hide(); dialog.close(); }),
    onRename: (project, name) => run(async () => {
      try { await client.renameProject(project.id, name); }
      catch (error) {
        if (error.code === 'PGRST202' || error.httpStatus === 404) throw new Error('ต้องรัน migration 20261201000400_manage_project.sql บน Supabase ก่อนใช้เปลี่ยนชื่อ');
        throw error;
      }
      status('เปลี่ยนชื่อโปรเจกต์เป็น “' + name + '” แล้ว');
      await refresh();
    }),
    onArchive: project => run(async () => {
      try { await client.archiveProject(project.id, true); }
      catch (error) {
        if (error.code === 'PGRST202' || error.httpStatus === 404) throw new Error('ต้องรัน migration 20261201000400_manage_project.sql บน Supabase ก่อนใช้เก็บเข้าคลัง');
        throw error;
      }
      if (active?.projectId === project.id) { active = undefined; syncProjectUrl(null); editorSnapshot = undefined; onSaveState('dirty'); }
      status('เก็บโปรเจกต์ “' + project.name + '” เข้าคลังแล้ว');
      await refresh();
    }),
    onSignIn: () => launch.click(), onSignOut: () => find('[data-exit]').click(),
    onRefresh: () => run(refresh) });
  const showHome = () => { pendingInitialProjectId = null; hideLiveSyncBanner(); syncProjectUrl(null); home.show(true); run(restoreAccount); };
  homeButton.onclick = showHome;
  async function loadCovers(items, owner) {
    const load = ++coverLoad;
    for (let start=0; start<items.length && load===coverLoad; start+=4) {
      await Promise.allSettled(items.slice(start,start+4).map(async project => {
        const cover = await client.projectCover(owner, project.id, project.head_revision);
        if (load === coverLoad) home.setCover(project.id, cover);
        else if (cover.url?.startsWith('blob:')) URL.revokeObjectURL(cover.url);
      }));
    }
  }
  const jobs = async () => (await journal(db, 'getAll')).filter(job => job.ownerId === user?.id);
  const persist = entry => journal(db, 'put', entry);
  const keyFor = suffix => user.id + '/' + suffix;
  const withLock = (key, fn) => {
    if (!navigator.locks) throw new Error('ต้องใช้เบราว์เซอร์ที่รองรับ Web Locks เพื่อบันทึกจากหลายแท็บ');
    return navigator.locks.request('booth-cloud/' + key, fn);
  };

  function addAction(list, label, action) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.className = 'btn';
    button.textContent = label;
    button.onclick = () => run(action);
    item.append(button);
    list.append(item);
  }

  async function refresh() {
    if (!user) return;
    const pending = find('[data-pending]');
    pending.replaceChildren();
    for (const job of await jobs()) {
      if (job.completed) continue;
      addAction(pending, 'ทำต่อ: ' + job.scene.projectName, async () => {
        if (!await canReplaceEditor()) return;
        const saved = await withLock(job.key, () => resume(job.key));
        await open(saved.job.projectId, saved.revision.head_revision);
        status('นำเข้าหรือบันทึกงานค้างสำเร็จ');
        await refresh();
      });
    }
    const projects = find('[data-projects]');
    projects.replaceChildren();
    const [items, activity] = await Promise.all([client.list(), client.listActivity().catch(() => [])]);
    const openedAt = new Map(activity.map(row => [row.project_id, row.last_opened_at]));
    const enriched = items.map(project => ({ ...project, last_opened_at: openedAt.get(project.id) ?? null }));
    home.setProjects(enriched);
    for (const project of enriched) {
      addAction(projects, project.name + ' · revision ' + project.head_revision,
        async () => { if (await canReplaceEditor()) return open(project.id, project.head_revision); });
    }
    if (pendingInitialProjectId && !active?.projectId) {
      const targetId = pendingInitialProjectId;
      pendingInitialProjectId = null;
      const target = enriched.find(project => project.id === targetId && !project.archived_at);
      if (target) {
        await open(target.id, target.head_revision);
        return;
      }
      syncProjectUrl(null);
    }
    void loadCovers(enriched, user.id);
  }

  function friendlyError(error) {
    if (error.code === 'PT409') return `มีฉบับใหม่บน Cloud (revision ${error.details}) — กดบันทึกหรือ "ลองใหม่" เพื่อเลือกเปิดฉบับล่าสุดหรือบันทึกเป็นสำเนา`;
    if (!navigator.onLine || /failed to fetch|networkerror|load failed/i.test(error.message || '')) {
      return 'เชื่อมต่ออินเทอร์เน็ตหรือ Cloud ไม่ได้ — งานที่แก้ไขยังอยู่ในเครื่อง กด "ลองใหม่" เมื่อพร้อม';
    }
    if ([401, 403].includes(error.httpStatus)) return 'เซสชันหมดอายุหรือไม่มีสิทธิ์เข้าถึง — กรุณาเข้าสู่ระบบใหม่อีกครั้ง';
    return (error.message || 'เกิดข้อผิดพลาด') + (user ? ' · งานที่เข้าคิวแล้วทำต่อได้' : '');
  }

  let lastFailedAction = null;
  const retryBtn = find('[data-retry]');
  retryBtn.onclick = () => { if (lastFailedAction) void run(lastFailedAction); };

  async function run(action) {
    if (busy) return;
    busy = true;
    home.setBusy(true);
    home.message('');
    retryBtn.hidden = true;
    const controls = [...dialog.querySelectorAll('button,input')];
    for (const control of controls) control.disabled = true;
    try {
      await action();
      lastFailedAction = null;
    } catch (error) {
      lastFailedAction = action;
      const message = friendlyError(error);
      status(message);
      home.message(message, () => { void run(action); });
      retryBtn.hidden = false;
      if (user) await refresh().catch(() => {});
    } finally {
      for (const control of controls) control.disabled = false;
      busy = false;
      home.setBusy(false);
    }
  }

  async function resume(key) {
    const job = await journal(db, 'get', key);
    const revision = await processJob(client, job, persist,
      (done, total) => status('อัปโหลดไฟล์ ' + done + '/' + total));
    return { job, revision };
  }

  async function open(projectId, revision, { silent = false, preserveCamera = false, confirmedSnapshot } = {}) {
    let slowTimer;
    if (!silent) {
      home.message('กำลังโหลดฉากและไฟล์แนบ...', null, true);
      slowTimer = setTimeout(() => {
        home.message('กำลังโหลดไฟล์ขนาดใหญ่ กรุณารอสักครู่...', null, true);
      }, 2500);
    }
    try {
      const scene = await client.open(user.id, projectId, revision);
      if ((silent && editorHasChanges()) ||
          (confirmedSnapshot !== undefined && (isEditing() || sceneSignature(snapshotText()) !== confirmedSnapshot))) {
        notifiedRemoteRevision = revision;
        conflictPaused = true;
        showLiveSyncBanner(projectId, revision);
        return;
      }
      const app = container.closest('.app');
      const wasInert = app?.inert;
      const lockEditor = app && (silent || confirmedSnapshot !== undefined);
      if (lockEditor) app.inert = true;
      try {
        await restoreProject(scene, projectId, { preserveCamera });
      } finally {
        if (lockEditor) app.inert = wasInert;
      }
      active = { projectId, revision };
      notifiedRemoteRevision = revision;
      hideLiveSyncBanner();
      syncProjectUrl(projectId);
      conflictPaused = false;
      clearTimeout(autosaveTimer);
      editorSnapshot = snapshotText();
      onSaveState('saved', editorSnapshot);
      if (!silent) {
        home.message('');
        home.hide();
      }
      status((silent ? 'ซิงก์ฉบับล่าสุดแล้ว · ' : 'เปิด ') + scene.projectName + ' · revision ' + revision);
      if (!silent) void client.touchActivity(user.id, projectId).catch(() => {});
    } finally {
      clearTimeout(slowTimer);
    }
  }

  launch.onclick = () => {
    dialog.showModal();
    run(restoreAccount);
  };
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  find('[data-close]').onclick = () => dialog.close();
  const form = find('[data-auth]');
  function showAccount() {
    form.hidden = Boolean(user);
    find('[data-work]').hidden = !user;
    find('[data-account]').textContent = user?.email ?? '';
    home.setUser(user);
  }

  async function restoreAccount() {
    form.hidden = true;
    status('กำลังตรวจสอบบัญชี');
    const restored = await client.restoreSession();
    if (user?.id !== restored?.id) { active = undefined; coverLoad++; }
    user = restored;
    showAccount();
    status(user ? 'เข้าสู่ระบบแล้ว' : '');
    if (user) await refresh();
  }

  form.onsubmit = event => {
    event.preventDefault();
    if (busy) return;
    const credentials = new FormData(form);
    run(async () => {
      try { user = await client.signIn(credentials.get('email'), credentials.get('password')); }
      finally { form.elements.password.value = ''; }
      showAccount();
      status('เข้าสู่ระบบแล้ว');
      await refresh();
    });
  };
  find('[data-exit]').onclick = () => run(async () => {
    try {
      await client.signOut();
      status('ออกจากระบบแล้ว');
    } finally {
      user = undefined;
      coverLoad++;
      active = undefined;
      pendingInitialProjectId = null;
      syncProjectUrl(null);
      showAccount();
      home.show();
      find('[data-projects]').replaceChildren();
      find('[data-pending]').replaceChildren();
    }
  });
  find('[data-load]').onclick = () => run(refresh);
  find('[data-import]').onchange = event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    run(async () => {
      if (!await canReplaceEditor()) return;
      const source = await file.text();
      const sourceHash = await hashSource(source);
      const key = keyFor('import/' + sourceHash);
      const { job, revision } = await withLock(key, async () => {
        if (!(await journal(db, 'get', key))) {
          const snapshot = normalizeSnapshot(JSON.parse(source));
          const packed = await packScene(snapshot);
          await persist({ ...snapshotJob({ ownerId: user.id, snapshot, packed, sourceHash }), key });
        }
        return resume(key);
      });
      await open(job.projectId, revision.head_revision);
      await refresh();
    });
  };
  async function saveAsCopy(sourceSnapshot) {
    const baseName = (sourceSnapshot.projectName || 'โปรเจกต์ใหม่').replace(/\s*\(สำเนา\)$/, '');
    const copyName = (baseName + ' (สำเนา)').slice(0, 200);
    const copyProjectId = crypto.randomUUID();
    const copyKey = keyFor('save/' + copyProjectId);
    const copySnapshot = normalizeSnapshot({ ...sourceSnapshot, projectName: copyName, preview: capturePreview() });
    const result = await withLock(copyKey, async () => {
      const packed = await packScene(copySnapshot);
      await persist({ ...snapshotJob({ ownerId: user.id, snapshot: copySnapshot, packed, projectId: copyProjectId, baseRevision: 0 }), key: copyKey });
      return resume(copyKey);
    });
    await open(copyProjectId, result.revision.revision);
    status('บันทึกเป็นสำเนาใหม่แล้ว · revision ' + result.revision.revision);
    await refresh().catch(() => {});
  }

  async function handleConflict({ key, projectId, latestRevision, fallbackSnapshot }) {
    const choice = await askConflictAction(latestRevision);
    if (choice === 'latest') {
      await journal(db, 'delete', key);
      await open(projectId, latestRevision);
      status('เปิดฉบับล่าสุดบน Cloud แล้ว · revision ' + latestRevision);
      await refresh().catch(() => {});
      return true;
    }
    if (choice === 'copy') {
      await journal(db, 'delete', key);
      await saveAsCopy(fallbackSnapshot);
      return true;
    }
    return false;
  }

  async function saveCurrentScene({ silent = false } = {}) {
    if (silent && (!user || !active?.projectId || conflictPaused || !navigator.onLine)) return;
    if (silent && snapshotText() === editorSnapshot) return;
    onSaveState('saving');
    try {
      const editorState = getSnapshot();
      const snapshot = normalizeSnapshot({ ...editorState, preview: capturePreview() });
      const projectId = active?.projectId ?? crypto.randomUUID();
      const key = keyFor('save/' + projectId);
      const baseRevision = active?.revision ?? 0;
      try {
        const result = await withLock(key, async () => {
          const existing = await journal(db, 'get', key);
          if (existing && !existing.completed) return { ...await resume(key), resumed: true };
          const packed = await packScene(snapshot);
          await persist({ ...snapshotJob({ ownerId: user.id, snapshot, packed, projectId, baseRevision }), key });
          active = { projectId, revision: baseRevision };
          return { ...await resume(key), resumed: false };
        });
        active = { projectId, revision: result.revision.revision };
        notifiedRemoteRevision = active.revision;
        hideLiveSyncBanner();
        syncProjectUrl(projectId);
        syncChannel?.postMessage({ type: 'revision-updated', projectId, revision: active.revision, source: 'editor' });
        conflictPaused = false;
        if (!result.resumed) editorSnapshot = JSON.stringify(editorState);
        onSaveState(result.resumed ? 'dirty' : 'saved', editorSnapshot);
        status(result.resumed ? 'บันทึกฉบับที่ค้างแล้ว กดบันทึกอีกครั้งเพื่อส่งฉบับปัจจุบัน'
          : (silent ? 'บันทึกอัตโนมัติแล้ว · revision ' : 'บันทึก Cloud แล้ว · revision ') + active.revision);
        if (baseRevision === 0) void client.touchActivity(user.id, projectId).catch(() => {});
        await refresh().catch(error => { status('บันทึกแล้ว แต่โหลดรายการใหม่ไม่ได้: ' + error.message); });
      } catch (error) {
        if (error.code === 'PT409') {
          conflictPaused = true;
          if (!silent) {
            const resolved = await handleConflict({ key, projectId, latestRevision: error.details, fallbackSnapshot: editorState });
            if (resolved) { conflictPaused = false; return; }
          } else {
            status('พบฉบับใหม่บน Cloud · กดบันทึกเพื่อจัดการ conflict');
          }
        }
        throw error;
      }
    } catch (error) {
      onSaveState(navigator.onLine ? 'error' : 'offline');
      if (!silent) throw error;
    }
  }

  function scheduleAutosave(delayMs = 4500) {
    clearTimeout(autosaveTimer);
    if (!user || !active?.projectId || conflictPaused || !navigator.onLine) return;
    autosaveTimer = setTimeout(() => {
      if (!busy && user && active?.projectId && !conflictPaused && navigator.onLine && snapshotText() !== editorSnapshot) {
        void run(() => saveCurrentScene({ silent: true }));
      }
    }, delayMs);
  }

  async function checkRemoteRevision(hintRevision = 0) {
    if (remoteCheckInFlight || busy || !user || !active?.projectId || !navigator.onLine) return;
    if (document.hidden && !hintRevision) return;
    remoteCheckInFlight = true;
    try {
      const currentProjectId = active.projectId;
      const currentRevision = active.revision || 0;
      let latestRevision = hintRevision > currentRevision ? hintRevision : 0;
      if (!latestRevision) {
        const items = await client.list();
        const remote = items.find(p => p.id === currentProjectId && !p.archived_at);
        if (!remote || remote.head_revision <= currentRevision) return;
        latestRevision = remote.head_revision;
      }
      if (busy || !active || active.projectId !== currentProjectId || latestRevision <= active.revision) return;
      if (!editorHasChanges()) {
        await run(() => open(currentProjectId, latestRevision, { silent: true, preserveCamera: true }));
      } else if (notifiedRemoteRevision < latestRevision) {
        notifiedRemoteRevision = latestRevision;
        conflictPaused = true;
        showLiveSyncBanner(currentProjectId, latestRevision);
      }
    } catch {
      // Silent background sync check; user can still save/reload normally.
    } finally {
      remoteCheckInFlight = false;
    }
  }
  if (syncChannel) {
    syncChannel.onmessage = event => {
      const msg = event?.data;
      if (msg?.type === 'revision-updated' && msg.projectId && msg.projectId === active?.projectId && Number.isSafeInteger(msg.revision) && msg.revision > (active.revision || 0)) {
        void checkRemoteRevision(msg.revision);
      }
    };
  }
  const remotePollTimer = setInterval(() => {
    if (!document.hidden && user && active?.projectId && !busy && navigator.onLine) void checkRemoteRevision();
  }, 4000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && user && active?.projectId && !busy && navigator.onLine) void checkRemoteRevision();
  });

  window.addEventListener('offline', () => { clearTimeout(autosaveTimer); onSaveState('offline'); });
  window.addEventListener('online', () => {
    onSaveState(snapshotText() === editorSnapshot ? 'saved' : 'dirty');
    scheduleAutosave(1500);
    void checkRemoteRevision();
  });

  find('[data-save]').onclick = () => run(() => saveCurrentScene({ silent: false }));
  // Dev sessions survive refresh; local sessions remain confined to this page.
  if (config.target === 'local') home.hide(false);
  run(restoreAccount);
  return { detach() { clearTimeout(autosaveTimer); hideLiveSyncBanner(); active = undefined; conflictPaused = false; editorSnapshot = undefined; onSaveState('dirty'); }, showHome,
    save() { if (!user) { launch.click(); return; } find('[data-save]').click(); },
    scheduleAutosave,
    canReplaceEditor };
}
