const bucket = 'project-assets';
export const devOrigin = 'https://sfockyurcnobzevqxiwu.supabase.co';
const encoder = new TextEncoder();

export async function digest(bytes) {
  const raw = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(raw)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function assetUuid(hash) {
  return [hash.slice(0, 8), hash.slice(8, 12), '8' + hash.slice(13, 16),
    '8' + hash.slice(17, 20), hash.slice(20, 32)].join('-');
}

async function visit(value, transform) {
  const replacement = await transform(value);
  if (replacement !== value) return replacement;
  if (Array.isArray(value)) return Promise.all(value.map(item => visit(item, transform)));
  if (value && typeof value === 'object') {
    return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([key, item]) =>
      [key, await visit(item, transform)])));
  }
  return value;
}

export async function packScene(snapshot) {
  const assets = new Map();
  const packed = new Map();
  const scene = await visit(snapshot, value => {
    if (value && typeof value === 'object' && Object.hasOwn(value, '$boothAsset')) {
      throw new Error('JSON มีคีย์ $boothAsset ที่สงวนไว้สำหรับ Cloud');
    }
    if (typeof value !== 'string' || !value.startsWith('data:')) return value;
    // Cache the promise as well as the result so repeated textures are decoded once.
    if (!packed.has(value)) packed.set(value, (async () => {
      const comma = value.indexOf(',');
      const mime = /^data:([\w.+-]+\/[\w.+-]+);base64$/i.exec(value.slice(0, comma))?.[1];
      if (!mime) throw new Error('ไฟล์แนบต้องเป็น data URL แบบ base64');
      const bytes = Uint8Array.from(atob(value.slice(comma + 1)), char => char.charCodeAt(0));
      const hash = await digest(bytes);
      const assetId = assetUuid(hash);
      const previous = assets.get(assetId);
      if (previous && previous.hash !== hash) throw new Error('รหัสไฟล์แนบชนกัน');
      assets.set(assetId, { assetId, hash, mime, bytes });
      return { $boothAsset: assetId, mime, sha256: hash };
    })());
    return packed.get(value);
  });
  return { scene, assets: [...assets.values()].sort((a, b) => a.assetId.localeCompare(b.assetId)) };
}

function encodeBase64(bytes) {
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 24576) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
  }
  return chunks.join('');
}

export async function unpackScene(scene, assetIds, download) {
  const allowed = new Set(assetIds);
  const files = new Map();
  return visit(scene, async value => {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, '$boothAsset')) return value;
    const id = value.$boothAsset;
    if (!allowed.has(id) || !/^[\w.+-]+\/[\w.+-]+$/.test(value.mime)) throw new Error('ข้อมูลอ้างอิงไฟล์แนบไม่ถูกต้อง');
    if (!files.has(id)) files.set(id, download(id));
    const bytes = await files.get(id);
    if (await digest(bytes) !== value.sha256) throw new Error('ไฟล์แนบไม่ตรงกับ SHA-256 ที่บันทึก');
    return 'data:' + value.mime + ';base64,' + encodeBase64(bytes);
  });
}

export function cloudClient({ url, publishableKey, target = 'local' }, fetcher = fetch, storage) {
  const endpoint = new URL(url);
  const allowedTarget = target === 'prod'
    ? endpoint.protocol === 'https:' && endpoint.hostname.endsWith('.supabase.co') && /^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)
    : target === 'dev'
      ? endpoint.origin === devOrigin && /^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)
      : target === 'local' && endpoint.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(endpoint.hostname);
  if (!allowedTarget || endpoint.username || endpoint.password || endpoint.pathname !== '/' || endpoint.search || endpoint.hash) {
    throw new Error('Cloud save รองรับเฉพาะ localhost, Dev Singapore หรือ Supabase HTTPS Production ที่กำหนดไว้');
  }
  let session;
  let refreshTimer;
  const storageKey = 'booth-cloud-auth:' + endpoint.origin;
  const withSessionLock = action => storage && globalThis.navigator?.locks
    ? navigator.locks.request(storageKey, action)
    : action();
  function loadSession() {
    if (!storage) return session;
    const saved = storage.getItem(storageKey);
    try {
      return JSON.parse(saved);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return null;
    }
  }

  function refreshStoredSession() {
    restoreSession().catch(() => {
      refreshTimer = setTimeout(refreshStoredSession, 30000);
    });
  }
  function saveSession(value) {
    if (storage) {
      if (value) storage.setItem(storageKey, JSON.stringify(value));
      else storage.removeItem(storageKey);
    }
    session = value;
    clearTimeout(refreshTimer);
    if (storage && value) {
      const delay = Math.max(1000, value.expires_at * 1000 - Date.now() - 60000);
      refreshTimer = setTimeout(refreshStoredSession, delay);
    }
  }

  function acceptSession(value) {
    const { access_token, refresh_token, expires_at, expires_in, user } = value;
    saveSession({ access_token, refresh_token, expires_at: expires_at ?? Math.floor(Date.now() / 1000) + expires_in,
      user: { id: user.id, email: user.email } });
    return session.user;
  }

  function restoreSession() {
    return withSessionLock(async () => {
      const saved = loadSession();
      if (!saved?.refresh_token || !saved.user?.id || !Number.isFinite(saved.expires_at)) {
        saveSession(null);
        return;
      }
      if (saved.expires_at * 1000 > Date.now() + 60000) {
        saveSession(saved);
        return saved.user;
      }
      try {
        return acceptSession(await json('/auth/v1/token?grant_type=refresh_token',
          { refresh_token: saved.refresh_token }, true));
      } catch (error) {
        if (![400, 401, 403].includes(error.httpStatus)) throw error;
        saveSession(null);
      }
    });
  }

  async function request(path, { body, headers, publicRequest = false, method = 'GET', binary = false } = {}) {
    if (!publicRequest && storage) await restoreSession();
    if (!publicRequest && !session) throw new Error('ลงชื่อเข้าใช้ Cloud ก่อน');
    const response = await fetcher(endpoint.origin + path, {
      method, body, redirect: 'error', headers: { apikey: publishableKey,
        ...(publicRequest ? {} : { Authorization: 'Bearer ' + session.access_token }), ...headers },
    });
    if (!response.ok) {
      const info = await response.json().catch(() => ({}));
      const error = new Error(info.message ?? info.msg ?? info.error_description ?? info.error ?? ('HTTP ' + response.status));
      Object.assign(error, { httpStatus: response.status, code: info.error_code ?? info.code, details: info.details });
      throw error;
    }
    if (binary) return new Uint8Array(await response.arrayBuffer());
    if (response.status !== 204) return response.json();
  }
  const json = (path, data, publicRequest = false) => request(path, {
    method: 'POST', publicRequest, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const objectPath = (owner, project, id) => [bucket, owner, project, id].map(encodeURIComponent).join('/');
  const download = (owner, project, id) =>
    request('/storage/v1/object/authenticated/' + objectPath(owner, project, id), { binary: true });
  return {
    async signIn(email, password) {
      return withSessionLock(async () => acceptSession(
        await json('/auth/v1/token?grant_type=password', { email, password }, true)));
    },
    restoreSession,
    async signOut() {
      return withSessionLock(async () => {
        const saved = loadSession();
        saveSession(null);
        if (!saved?.access_token) return;
        const response = await fetcher(endpoint.origin + '/auth/v1/logout?scope=local', {
          method: 'POST', redirect: 'error', headers: { apikey: publishableKey,
            Authorization: 'Bearer ' + saved.access_token },
        });
        if (!response.ok && ![401, 403].includes(response.status)) {
          throw new Error('ออกจากระบบบนเครื่องแล้ว แต่ Dev Auth ไม่ยืนยันการออกจากระบบ');
        }
      });
    },
    list: () => request('/rest/v1/projects?select=id,name,head_revision,updated_at,created_at&archived_at=is.null&order=updated_at.desc'),
    async touchActivity(owner, project) {
      const now = new Date().toISOString();
      const updated = await request('/rest/v1/project_activity?user_id=eq.' + encodeURIComponent(owner) + '&project_id=eq.' + encodeURIComponent(project), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({ last_opened_at: now }),
      });
      if (Array.isArray(updated) && updated.length) return updated[0];
      return request('/rest/v1/project_activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ project_id: project, last_opened_at: now }),
      });
    },
    async listActivity() {
      return request('/rest/v1/project_activity?select=project_id,last_opened_at&order=last_opened_at.desc&limit=20');
    },
    async projectCover(owner, project, revision) {
      const query = new URLSearchParams({ project_id: 'eq.' + project, revision: 'eq.' + revision,
        select: 'preview:scene->preview,project_type:scene->>projectType,asset_ids' });
      const [saved] = await request('/rest/v1/project_revisions?' + query);
      const preview = saved?.preview;
      const type = saved?.project_type || '3D Project';
      if (!preview) return { type };
      if (typeof preview === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(preview)) {
        return { type, url: preview };
      }
      if (saved.asset_ids?.includes(preview.$boothAsset) && /^image\/(jpeg|png|webp)$/.test(preview.mime)) {
        const bytes = await download(owner, project, preview.$boothAsset);
        if (await digest(bytes) !== preview.sha256) throw new Error('ภาพพรีวิวไม่ตรงกับข้อมูลที่บันทึก');
        return { type, url: URL.createObjectURL(new Blob([bytes], { type: preview.mime })) };
      }
      return { type };
    },
    async open(owner, project, revision) {
      const query = new URLSearchParams({ project_id: 'eq.' + project, revision: 'eq.' + revision,
        select: 'scene,asset_ids,schema_version' });
      const [saved] = await request('/rest/v1/project_revisions?' + query);
      if (!saved || saved.scene.boothImportPending) throw new Error('โปรเจกต์ยังนำเข้าไม่ครบ ให้ทำรายการค้างต่อในเครื่องเดิม');
      const scene = await unpackScene(saved.scene, saved.asset_ids, id => download(owner, project, id));
      return { ...scene, version: saved.schema_version };
    },
    download,
    async upload(owner, project, item) {
      try {
        await request('/storage/v1/object/' + objectPath(owner, project, item.assetId), {
          method: 'POST', headers: { 'Content-Type': item.mime, 'x-upsert': 'false' }, body: item.bytes,
        });
      } catch (uploadError) {
        // A previous response may have been lost after Storage committed the object.
        const existing = await download(owner, project, item.assetId).catch(() => null);
        if (!existing) throw uploadError;
        if (await digest(existing) !== item.hash) throw new Error('พบไฟล์รหัสเดิมแต่เนื้อหาไม่ตรงกัน');
      }
    },
    async commit(entry, expectedRevision, requestId, scene, assetIds) {
      const [saved] = await json('/rest/v1/rpc/commit_project_revision', {
        p_project_id: entry.projectId, p_expected_revision: expectedRevision,
        p_request_id: requestId, p_name: scene.projectName, p_schema_version: entry.schemaVersion,
        p_scene: scene, p_asset_ids: assetIds,
      });
      return saved;
    },
    async renameProject(projectId, name) {
      const [updated] = await json('/rest/v1/rpc/rename_project', {
        p_project_id: projectId, p_name: name,
      });
      return updated;
    },
    async archiveProject(projectId, archived = true) {
      const [updated] = await json('/rest/v1/rpc/archive_project', {
        p_project_id: projectId, p_archived: archived,
      });
      return updated;
    },
  };
}

export function snapshotJob({ ownerId, snapshot, packed, projectId = crypto.randomUUID(),
  importId = crypto.randomUUID(), baseRevision = 0, sourceHash = null }) {
  return { ownerId, projectId, importId, baseRevision, sourceHash, schemaVersion: snapshot.version,
    initialRequestId: crypto.randomUUID(), scene: packed.scene, assets: packed.assets };
}

export async function processJob(client, job, persist, progress = () => {}) {
  if (job.completed) return job.completed;
  let baseRevision = job.baseRevision;
  if (baseRevision === 0 && job.assets.length) {
    const initial = { projectName: job.scene.projectName, objects: [], boothImportPending: true };
    await client.commit(job, 0, job.initialRequestId, initial, []);
    baseRevision = 1;
  }
  const uploaded = new Set(job.uploaded ?? []);
  for (const item of job.assets) {
    if (uploaded.has(item.assetId)) continue;
    progress(uploaded.size, job.assets.length);
    await client.upload(job.ownerId, job.projectId, item);
    uploaded.add(item.assetId);
    job.uploaded = [...uploaded];
    await persist(job);
  }
  const completed = await client.commit(job, baseRevision, job.importId, job.scene,
    job.assets.map(item => item.assetId));
  // The completed marker is persisted before the caller may reuse the result.
  await persist({ ...job, completed, assets: [], scene: undefined });
  return completed;
}

export const CURRENT_SCHEMA_VERSION = 6;

export function migrateScene(input) {
  if (!input || !Array.isArray(input.objects)) throw new Error('รูปแบบไฟล์โปรเจกต์ไม่ถูกต้อง');
  const rawVersion = input.version ?? 1;
  if (!Number.isInteger(rawVersion) || rawVersion < 1) throw new Error('ไม่พบเลข schema version ที่รองรับ');
  if (rawVersion > CURRENT_SCHEMA_VERSION) {
    throw new Error(`ไฟล์นี้ใช้ schema v${rawVersion} ซึ่งใหม่กว่าที่แอปรองรับ (v${CURRENT_SCHEMA_VERSION}) กรุณาอัปเดตแอปก่อนเปิด`);
  }
  const scene = { ...input };
  // Stepwise forward migration from legacy schemas (v1-v5) to v6.
  if (rawVersion < 3) {
    scene.groups = Array.isArray(scene.groups) ? scene.groups : [];
    scene.assets = Array.isArray(scene.assets) ? scene.assets : [];
  }
  if (rawVersion < 6) {
    scene.projectName = typeof scene.projectName === 'string' && scene.projectName.trim() ? scene.projectName.trim() : 'โปรเจกต์ที่ย้ายรุ่น';
    scene.projectType = scene.projectType || '3D Project';
    scene.cameraViews = Array.isArray(scene.cameraViews) ? scene.cameraViews : [];
    scene.floor = { width: 3, depth: 3, height: 2.5, color: '#f8f7f5', pattern: 'solid', ...(scene.floor || {}) };
    scene.version = CURRENT_SCHEMA_VERSION;
  }
  return scene;
}

export function normalizeSnapshot(input) {
  if (!input || !Array.isArray(input.objects) || !Number.isInteger(input.version)
      || input.version < 1 || input.version > CURRENT_SCHEMA_VERSION) throw new Error('รองรับ JSON โปรเจกต์ schema 1–6');
  const projectName = typeof input.projectName === 'string' ? input.projectName.trim().slice(0, 200) : '';
  return { ...input, projectName: projectName || 'โปรเจกต์ใหม่' };
}

export const hashSource = text => digest(encoder.encode(text));
