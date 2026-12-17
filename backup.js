// ===== My Crochet: backup.js (save everything to a file, and bring it back) =====
function renderBackupCard() {
  const c = $('#backupcard');
  if (!c) return;
  c.innerHTML = `<b>Backup &amp; restore</b>
    <p class="small muted">Saves all your patterns, progress, notes, PDFs, photos, photo patterns and stitches into one file on your phone.</p>
    <button class="btn" id="bkdown">⬇️ Download backup</button>
    <button class="btn" id="bkup">⬆️ Restore from a backup file</button>
    <input type="file" id="bkin" accept="application/json,.json" style="display:none">`;
  $('#bkdown').onclick = () => backupAll($('#bkdown'));
  $('#bkup').onclick = () => $('#bkin').click();
  $('#bkin').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) restoreBackup(f, $('#bkup')); };
}

function blobToDataUrl(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
}

async function backupAll(btn) {
  const label = btn.textContent;
  btn.disabled = true;
  try {
    btn.textContent = 'Gathering your patterns…';
    const [p, s, ph, st, pp] = await Promise.all([
      sb.from('crochet_patterns').select('*'),
      sb.from('crochet_steps').select('*'),
      sb.from('crochet_photos').select('*'),
      sb.from('crochet_stitches').select('*'),
      sb.from('crochet_photo_patterns').select('*')
    ]);
    const err = p.error || s.error || ph.error || st.error || pp.error;
    if (err) throw err;
    const paths = [...new Set([...p.data.flatMap(x => [x.pdf_path, x.cover_path, ...(x.photo_paths || [])]), ...ph.data.map(x => x.path),
      ...st.data.flatMap(x => [x.photo_path, x.video_path]), ...pp.data.flatMap(x => x.paths || [])].filter(Boolean))];
    const files = {};
    for (let i = 0; i < paths.length; i++) {
      btn.textContent = `Saving files ${i + 1} of ${paths.length}…`;
      const { data: blob } = await sb.storage.from('crochet').download(paths[i]);
      if (blob) files[paths[i]] = await blobToDataUrl(blob);
    }
    const json = JSON.stringify({ app: 'my-crochet', version: 1, created: new Date().toISOString(),
      patterns: p.data, steps: s.data, photos: ph.data, stitches: st.data, photo_patterns: pp.data, files });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = `crochet-backup-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast(`Backup saved: ${p.data.length} patterns, ${ph.data.length} photos, ${st.data.length} stitches. Check your Downloads folder.`);
  } catch (e) {
    alert("Backup didn't finish: " + (e.message || e));
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

async function restoreBackup(file, btn) {
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { return alert("That file isn't a crochet backup."); }
  if (data.app !== 'my-crochet' || !Array.isArray(data.patterns)) return alert("That file isn't a crochet backup.");
  if (!confirm(`Restore ${data.patterns.length} patterns, ${(data.photos || []).length} photos and ${(data.stitches || []).length} stitches from ${String(data.created).slice(0, 10)}?\n\n` +
    'Patterns you deleted come back. Patterns still in the app are replaced by their backup copy. Anything added after the backup stays.')) return;
  const label = btn.textContent;
  btn.disabled = true;
  const uid = S.user.id;
  const fix = path => path ? path.replace(/^[^/]+\//, uid + '/') : path; // files go into your own folder
  const chunks = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
  try {
    const entries = Object.entries(data.files || {});
    for (let i = 0; i < entries.length; i++) {
      btn.textContent = `Restoring files ${i + 1} of ${entries.length}…`;
      const blob = await (await fetch(entries[i][1])).blob();
      const up = await sb.storage.from('crochet').upload(fix(entries[i][0]), blob, { upsert: true, contentType: blob.type });
      if (up.error) throw up.error;
    }
    btn.textContent = 'Restoring patterns…';
    for (const c of chunks(data.patterns.map(x => ({ ...x, user_id: uid, pdf_path: fix(x.pdf_path), cover_path: fix(x.cover_path),
      ...(x.photo_paths ? { photo_paths: x.photo_paths.map(fix) } : {}) })), 100)) {
      const { error } = await sb.from('crochet_patterns').upsert(c);
      if (error) throw error;
    }
    for (const c of chunks((data.steps || []).map(x => ({ ...x, user_id: uid })), 500)) {
      const { error } = await sb.from('crochet_steps').upsert(c);
      if (error) throw error;
    }
    for (const c of chunks((data.photos || []).map(x => ({ ...x, user_id: uid, path: fix(x.path) })), 200)) {
      const { error } = await sb.from('crochet_photos').upsert(c);
      if (error) throw error;
    }
    for (const c of chunks((data.stitches || []).map(x => ({ ...x, user_id: uid, photo_path: fix(x.photo_path), video_path: fix(x.video_path) })), 200)) {
      const { error } = await sb.from('crochet_stitches').upsert(c);
      if (error) throw error;
    }
    for (const c of chunks((data.photo_patterns || []).map(x => ({ ...x, user_id: uid, paths: (x.paths || []).map(fix) })), 200)) {
      const { error } = await sb.from('crochet_photo_patterns').upsert(c);
      if (error) throw error;
    }
    toast('Backup restored ✓');
    location.hash = '';
  } catch (e) {
    alert("Restore didn't finish: " + (e.message || e) + '\nYou can try again; it picks up safely.');
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}
