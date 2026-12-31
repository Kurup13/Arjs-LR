/* AR timing logger for AR.js NFT markers.
   Load this in <head> BEFORE aframe-ar-nft.js:
   <script src="ar-timing.js"></script>                                        */
(function () {
  const rows = [];
  const loadStart = {}, foundAt = {}, visible = {}, seenThisTrial = {};
  let trialStart = null, trial = 0, bothSince = null, panel;

  const ms = () => performance.now();                 // ms since page navigation started
  const stamp = t => new Date(performance.timeOrigin + t).toISOString();

  function log(event, marker, start, end, note) {
    const t = end === undefined ? ms() : end;
    const row = {
      trial, event, marker: marker || '',
      start_time: start === undefined ? '' : stamp(start),
      end_time: stamp(t),
      since_page_start_ms: t.toFixed(0),
      duration_ms: start === undefined ? '' : (t - start).toFixed(0),
      note: note || ''
    };
    rows.push(row);
    console.log('[timing]', event, row.marker, row.duration_ms ? row.duration_ms + ' ms' : '', row.note);
    if (panel) panel.textContent = event + ' ' + row.marker + (row.duration_ms ? ': ' + row.duration_ms + ' ms' : '');
  }

  // 1) Marker load time: AR.js loads each poster in its own Web Worker
  const NativeWorker = window.Worker;
  window.Worker = class extends NativeWorker {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', e => {
        if (e.data && e.data.type === 'endLoading' && this.markerName) {
          log('marker_loaded', this.markerName, loadStart[this.markerName]);
          const el = findElement(this.markerName);
          if (el) el.dispatchEvent(new CustomEvent('nft-loaded'));
          if (rows.filter(r => r.event === 'marker_loaded').length === markers().length) testNetwork();
        }
      });
    }
    postMessage(msg, ...rest) {
      if (msg && msg.type === 'init' && msg.marker) {
        this.markerName = String(msg.marker).split('/').pop();
        loadStart[this.markerName] = ms();
        log('load_start', this.markerName);
      }
      return super.postMessage(msg, ...rest);
    }
  };

  const markers = () => Array.from(document.querySelectorAll('a-nft'));
  const nameOf = el => el.getAttribute('url').split('/').pop();
  const findElement = name => markers().find(el => nameOf(el) === name);

  // 2) Network time: a separate fresh download of each marker's three files
  let networkTested = false;
  async function testNetwork() {
    if (networkTested) return;
    networkTested = true;
    for (const el of markers()) {
      for (const ext of ['fset', 'fset3', 'iset']) {
        const url = el.getAttribute('url') + '.' + ext;
        const start = ms();
        try {
          const res = await fetch(url, { cache: 'no-store' });
          const size = (await res.arrayBuffer()).byteLength;
          log('network_test', nameOf(el), start, ms(), '.' + ext + ' ' + size + ' bytes, HTTP ' + res.status);
        } catch (err) {
          log('network_test_failed', nameOf(el), start, ms(), '.' + ext + ' ' + err.message);
        }
      }
    }
  }

  // 3) Detection time: when each poster is found and lost
  function watch(el) {
    const name = nameOf(el);
    el.addEventListener('markerFound', () => {
      const t = ms();
      visible[name] = true;
      foundAt[name] = t;
      if (trialStart !== null && !seenThisTrial[name]) {
        seenThisTrial[name] = true;
        log('first_detection_in_trial', name, trialStart, t);
      } else {
        log('marker_found', name);
      }
      if (markers().every(m => visible[nameOf(m)])) {
        bothSince = t;
        log('both_found', '', trialStart === null ? undefined : trialStart, t);
      }
    });
    el.addEventListener('markerLost', () => {
      visible[name] = false;
      log('marker_lost', name, foundAt[name], ms(), 'duration = time visible');
      if (bothSince !== null) {
        log('both_lost', '', bothSince, ms(), 'duration = time both visible');
        bothSince = null;
      }
    });
  }

  // 4) Save everything as a CSV file
  function saveCsv() {
    if (!rows.length) return;
    const cols = Object.keys(rows[0]);
    const csv = [cols.join(',')]
      .concat(rows.map(r => cols.map(c => '"' + String(r[c]).replace(/"/g, '""') + '"').join(',')))
      .join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'ar-timing-' + new Date().toISOString().replace(/[:.]/g, '-') + '.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function newTrial() {
    trial += 1;
    trialStart = ms();
    for (const k in seenThisTrial) delete seenThisTrial[k];
    log('trial_start');
  }

  window.addEventListener('camera-init', () => log('camera_ready', '', 0));

  window.addEventListener('DOMContentLoaded', () => {
    markers().forEach(watch);
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;top:10px;left:10px;z-index:10000;background:rgba(0,0,0,.8);color:#fff;padding:8px;font:12px monospace;border-radius:6px';
    const b1 = document.createElement('button'), b2 = document.createElement('button');
    b1.textContent = 'New trial';
    b2.textContent = 'Save CSV';
    b1.onclick = newTrial;
    b2.onclick = saveCsv;
    b2.style.marginLeft = '6px';
    panel = document.createElement('div');
    box.append(b1, b2, panel);
    document.body.appendChild(box);
  });
})();
