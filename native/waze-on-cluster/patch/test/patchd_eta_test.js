#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Robert Nisipeanu
/* patchd's arrival-time card on CarPlay's cluster map ({"cmd":"carplay-eta"}):
 * on by default, as every release since 0.10.4 writes the ShowUI URL edit,
 * also with a file that holds neither "on" nor "off"; the choice saved in
 * carplay-eta (0644) and reported as `eta` in every status; a bad value
 * refused with nothing written; the choice kept across a restart. Without
 * the patch on nothing is planned (locate_test.js plans --eta on a
 * synthetic build; patchd_patch_test.js and patchd_activate_test.js plan
 * against a carplay binary, with the default). */
'use strict';
var cp = require('child_process');
var fs = require('fs');
var net = require('net');
var path = require('path');
var tmp = require('./tmp.js');

var PATCHD = path.join(__dirname, '..', 'patchd.js');
var dir = tmp.dir();
var SOCK = path.join(dir, 'sock', 'patch.sock');
var ETA = path.join(dir, 'carplay-eta');

var ENV = Object.assign({}, process.env, {
        WOC_PATCH_SOCK: SOCK,
        WOC_PATCH_GROUP: '',
        WOC_LOCAL_CONF: path.join(dir, 'waze-on-cluster.local.conf'),
        WOC_STATE_DIR: dir,
        WOC_CARPLAY: path.join(dir, 'no-carplay'),
        WOC_STREAM_STATE: path.join(dir, 'no-stream.json'),
        WOC_RESYNC_FILE: path.join(dir, 'resync.json'),
        WOC_RECMGR_CONF: path.join(dir, 'no-recmgr'),
        WOC_RECMGR_AT_BOOT: path.join(dir, 'no-recmgr-at-boot.json'),
        WOC_PROC_STAT: path.join(dir, 'no-stat'),
        WOC_BOOT_ID: path.join(dir, 'no-boot-id'),
        WOC_MOUNT: path.join(dir, 'no-mount'),
        WOC_PROC_MOUNTS: path.join(dir, 'no-mounts'),
        WOC_CAPTURE_SOCK: path.join(dir, 'no-capture.sock'),
        WOC_DLT_RECEIVE: path.join(dir, 'no-dlt-receive'),
        WOC_DLT_RETRY_MS: '600000',
        WOC_REMOUNT_LOCK: path.join(dir, 'remount.lock'),
});
var out = '';
function start() {
    var c = cp.spawn(process.execPath, [PATCHD], { env: ENV, stdio: ['ignore', 'pipe', 'pipe'] });
    c.stdout.on('data', function (d) { out += d; });
    c.stderr.on('data', function (d) { out += d; });
    return c;
}
var p = start();

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* On a fresh connection, optionally send cmd, and resolve to the first
 * message done(msg) accepts after it (the status sent on connect counts
 * when there is no cmd). */
function session(cmd, done) {
    return new Promise(function (resolve, reject) {
        var s = net.connect(SOCK), buf = '', sent = !cmd;
        s.setEncoding('utf8');
        s.on('data', function (d) {
            buf += d;
            var lines = buf.split('\n');
            buf = lines.pop();
            lines.forEach(function (l) {
                var m = null;
                try { m = JSON.parse(l); } catch (e) { return; }
                if (!sent && m.ev === 'status') { sent = true; s.write(JSON.stringify(cmd) + '\n'); return; }
                if (sent && done(m)) { s.end(); resolve(m); }
            });
        });
        s.on('error', reject);
        setTimeout(function () { s.destroy(); reject(new Error('no answer to ' + JSON.stringify(cmd))); }, 30000);
    });
}
function settled(m) { return m.ev === 'status' && m.state !== 'busy' && !m.busy; }

var passed = 0, total = 0;
function ok(name, cond, detail) {
    total++;
    if (cond) passed++;
    process.stdout.write((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : '  (' + detail + ')') + '\n');
}

(async function () {
    /* patchd's line once its socket takes connections (the file is there a moment before) */
    for (var t = 0; t < 5000 && out.split('patchd listening on').length < 2; t += 50) await sleep(50);
    var st = await session(null, settled);
    ok('no choice saved: the status reports the card on', st.eta === 'on' && !fs.existsSync(ETA), JSON.stringify(st));
    st = await session({ cmd: 'carplay-eta', on: 0 }, function (m) { return settled(m) && m.eta === 'off'; });
    ok('off: saved and reported, without the patch on nothing planned', st.eta === 'off' && fs.readFileSync(ETA, 'utf8') === 'off\n' &&
        !/applying|planned/.test(out), JSON.stringify(st));
    ok('the file readable by every user (0644), whatever the umask', (fs.statSync(ETA).mode & 0o777) === 0o644, (fs.statSync(ETA).mode & 0o777).toString(8));
    var r = await session({ cmd: 'carplay-eta', on: 2 }, function (m) { return m.ev === 'refused'; });
    ok('an on that is not 0 or 1 is refused, nothing written', r.cmd === 'carplay-eta' && /0 or 1/.test(r.reason) &&
        fs.readFileSync(ETA, 'utf8') === 'off\n', JSON.stringify(r));
    p.kill();
    await new Promise(function (resolve) { p.on('exit', resolve); });
    try { fs.unlinkSync(SOCK); } catch (e) {}
    p = start();
    for (t = 0; t < 5000 && out.split('patchd listening on').length < 3; t += 50) await sleep(50);
    st = await session(null, settled);
    ok('started again: the choice kept', st.eta === 'off', JSON.stringify(st));
    st = await session({ cmd: 'carplay-eta', on: 1 }, function (m) { return settled(m) && m.eta === 'on'; });
    ok('on: saved and reported', st.eta === 'on' && fs.readFileSync(ETA, 'utf8') === 'on\n', JSON.stringify(st));
    fs.writeFileSync(ETA, 'no\n');
    st = await session(null, settled);
    ok('a file holding neither on nor off: the default, on', st.eta === 'on', JSON.stringify(st));
})().catch(function (e) {
    ok('no error: ' + e.message, false);
}).then(function () {
    p.kill();
    process.stdout.write(passed + '/' + total + ' passed\n');
    if (passed !== total) { process.stdout.write(out); process.exitCode = 1; }
});
