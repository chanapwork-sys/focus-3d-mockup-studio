import { cloudClient, normalizeSnapshot, packScene, processJob, snapshotJob } from './cloud-save.mjs?v=20261202-1';

const projectName = 'All Rise Index';
const connect = document.querySelector('#connect');
const disconnect = document.querySelector('#disconnect');
const status = document.querySelector('#status');
const syncChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('focus-3d-cloud-sync') : null;
let connection;

async function readChange(folder) {
  try {
    const handle = await folder.getFileHandle('change.json');
    return await (await handle.getFile()).text();
  } catch (error) {
    if (error.name !== 'NotFoundError') throw error;
    return null;
  }
}

async function publishState(folder, state) {
  const handle = await folder.getFileHandle('cloud.json', { create: true });
  const writer = await handle.createWritable();
  try {
    await writer.write(JSON.stringify(state, null, 2) + '\n');
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

async function sync(link) {
  const { client, folder, owner, projectId } = link;
  const user = await client.restoreSession();
  if (user?.id !== owner) throw new Error('กรุณาเข้าสู่ระบบด้วยบัญชีเจ้าของเดิม');
  const project = (await client.list()).find(item => item.id === projectId && item.name === projectName);
  if (!project) throw new Error('เปิด All Rise Index บน Cloud ไม่ได้');
  let revision = project.head_revision;
  await refreshState(link, revision);
  if (connection !== link) return;
  const source = await readChange(folder);
  if (source && source !== link.lastChange) {
    const change = JSON.parse(source);
    if (change.projectId !== projectId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(change.requestId)) {
      throw new Error('change.json ต้องระบุรหัสโปรเจกต์และ UUID ของคำขอ');
    }
    if (!Number.isInteger(change.baseRevision) || change.baseRevision < 1 || change.baseRevision > revision) {
      throw new Error('เลข revision ใน change.json ใช้ไม่ได้');
    }
    const snapshot = normalizeSnapshot(change.scene);
    if (snapshot.projectName !== projectName) throw new Error('ชื่อฉากต้องเป็น All Rise Index');
    const packed = await packScene(snapshot);
    const job = snapshotJob({ ownerId: owner, projectId, snapshot, packed, baseRevision: change.baseRevision, importId: change.requestId });
    if (connection !== link) return;
    const saved = await processJob(client, job, async () => {
      if (connection !== link) throw new Error('หยุดเชื่อมต่อแล้ว');
    });
    revision = saved.head_revision;
    link.lastChange = source;
    syncChannel?.postMessage({ type: 'revision-updated', projectId, revision, source: 'codex-bridge' });
  }
  await refreshState(link, revision);
  if (connection === link) status.textContent = 'เชื่อมต่อ All Rise Index · revision ' + revision;
}

async function refreshState(link, revision) {
  if (revision === link.revision || connection !== link) return;
  const { client, folder, owner, projectId } = link;
  const scene = await client.open(owner, projectId, revision);
  if (connection !== link) return;
  await publishState(folder, { projectId, revision, scene });
  link.revision = revision;
}

function stop(message) {
  clearTimeout(connection?.timer);
  connection = undefined;
  connect.disabled = false;
  disconnect.disabled = true;
  status.textContent = message;
}

async function poll(link) {
  try {
    await sync(link);
  } catch (error) {
    if (connection === link) {
      status.textContent = error.code === 'PT409'
        ? 'พบ revision ใหม่บน Cloud ให้ Codex โหลด cloud.json ล่าสุดก่อนส่งการแก้ไขอีกครั้ง'
        : error.message;
    }
  }
  if (connection === link) link.timer = setTimeout(() => void poll(link), 2000);
}

disconnect.onclick = () => stop('หยุดเชื่อมต่อแล้ว');
connect.onclick = async () => {
  connect.disabled = true;
  try {
    if (!window.showDirectoryPicker) throw new Error('เปิดหน้านี้ใน Chrome หรือ Edge บนเครื่องที่มีโฟลเดอร์งาน');
    const folder = await window.showDirectoryPicker({ mode: 'readwrite', id: 'all-rise-index' });
    if (folder.name !== 'Codex-All-Rise-Index') throw new Error('เลือกโฟลเดอร์ Codex-All-Rise-Index');
    const response = await fetch('./cloud.prod.json');
    if (!response.ok) throw new Error('ไม่พบการตั้งค่า Cloud ของเว็บนี้');
    const client = cloudClient(await response.json(), fetch, localStorage);
    const user = await client.restoreSession();
    if (!user) throw new Error('เข้าสู่ระบบที่หน้า Focus 3D ก่อน');
    const matches = (await client.list()).filter(project => project.name === projectName);
    if (matches.length !== 1) throw new Error('บัญชีนี้ต้องมีโปรเจกต์ Cloud ชื่อ All Rise Index หนึ่งรายการ');
    connection = { client, folder, owner: user.id, projectId: matches[0].id,
      lastChange: await readChange(folder) };
    disconnect.disabled = false;
    await poll(connection);
  } catch (error) {
    stop(error.name === 'AbortError' ? '' : error.message);
  }
};
