#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Robert Nisipeanu
/* patchd's turn and arrival cards on CarPlay's cluster map
 * ({"cmd":"carplay-turns"}): on by default, as every release since 0.10.4
 * writes the ShowUI URL edit with the arrival-time card, also with a file
 * that holds neither "on" nor "off"; the choice saved in carplay-turns
 * (0644) and reported as `turns` in every status; a bad value refused with
 * nothing written; the choice kept across a restart. Without the patch on
 * nothing is planned. Refused before anything is saved on a head unit that
 * refuses our parts and for a carplay CarPlay's Patch button is refused for
 * (not patchable). With the patch on (CarPlay's Patch button's plan waiting
 * for the next head-unit start, or in effect) it is planned again from the
 * record's arguments, its --eta and --turns replaced (both yes: the root
 * path with the arrival-time card; both no: the map-only page), and waits
 * for the next head-unit start: carplay is never restarted for it, even
 * where patchd may restart it (carplay in recmgr's list at boot, the
 * tool's drop-in loaded). A choice saved but not planned again (another
 * change holds the remount lock) is what every status after it reads the
 * URL edits against, not a status read cached before it. Runs the real
 * patchd.js and carplay_patch.js on a synthetic build
 * (synthetic_carplay.js), with a fake systemctl that records every call, a
 * fake /proc (carplay_proc.js) and a dummy process standing in for carplay
 * (locate_test.js plans --eta and --turns on that build;
 * patchd_patch_test.js and patchd_activate_test.js plan against a carplay
 * binary, with the default). */
'use strict';
var car = require('./head_unit_env.js');   /* a HIGH head unit, coded KI_KOMBI_VARIANT 7, for every patcher and patchd this runs */
var carplayProc = require('./carplay_proc.js');
var synthetic = require('./synthetic_carplay.js');
var cp = require('child_process');
var fs = require('fs');
var net = require('net');
var path = require('path');
var tmp = require('./tmp.js');

var PATCHD = path.join(__dirname, '..', 'patchd.js');
var dir = tmp.dir();
var SOCK = path.join(dir, 'sock', 'patch.sock');
var CARDS = path.join(dir, 'carplay-turns');
var REC = path.join(dir, 'inmem-carplay.json');
var PENDING = path.join(dir, 'sock', 'activation-pending');
var LOCK = path.join(dir, 'remount.lock');

/* carplay: a synthetic build, run by a dummy process (its main PID) whose
 * fake /proc entry maps the file, patched in memory when its start was
 * armed. */
var TGT = path.join(dir, 'carplay');
var STOCK = synthetic.build({}).buf;
fs.writeFileSync(TGT, STOCK, { mode: 0o755 });
var PROC = path.join(dir, 'proc');
var RUN = path.join(dir, 'run');   /* WOC_PRELOAD_DIR: this boot's arming of carplay */
var LIB = path.join(dir, 'libwocpatch.so');
var PASSWD = path.join(dir, 'passwd');
var HELPER = path.join(__dirname, 'carplay_proc.js');
fs.mkdirSync(PROC);
fs.writeFileSync(LIB, 'a stand-in for libwocpatch.so\n');
fs.writeFileSync(PASSWD, 'root:x:0:0::/:/bin/sh\ncia_13002:x:13002:13002::/:/bin/false\n');
var dummy = cp.spawn(process.execPath, ['-e', 'setInterval(function () {}, 1e6)'], { stdio: 'ignore' });
function dummyAlive() { return dummy.exitCode === null && dummy.signalCode === null; }
carplayProc.start(PROC, dummy.pid, TGT, RUN);

/* patchd may restart carplay where the test lets it: carplay in both
 * restart lists as loaded at boot, and (UNIT's dropin) systemd showing the
 * tool's drop-in loaded. */
var BOOT_S = Math.floor(Date.now() / 1000) - 60;
var PROC_STAT = path.join(dir, 'stat');
var RECMGR = path.join(dir, 'recmgr-restartlist.conf');
var DROPIN = path.join(dir, 'carplay.service.d', '50-waze-on-cluster.conf');
fs.writeFileSync(PROC_STAT, 'cpu  1 2 3\nbtime ' + BOOT_S + '\n');
fs.writeFileSync(RECMGR, '[Whitelist]\ncarplay\n[WhitelistExitSuccess]\ncarplay\n');
fs.utimesSync(RECMGR, BOOT_S - 3600, BOOT_S - 3600);
var UNIT = path.join(dir, 'unit.json');
function setDropin(on) { fs.writeFileSync(UNIT, JSON.stringify({ pid: dummy.pid, dropin: on })); }
setDropin(true);

/* The fake systemctl records every call and answers what patchd and
 * inmem.js read: carplay's main PID (the dummy's while its fake /proc entry
 * is there), the drop-ins, the unit's preload and user. A start of carplay
 * runs it from the file again, armed when this boot's env file is there. */
var BIN = path.join(dir, 'bin');
var CALLS = path.join(dir, 'systemctl.calls');
fs.mkdirSync(BIN);
fs.writeFileSync(CALLS, '');
fs.writeFileSync(path.join(BIN, 'systemctl'), '#!' + process.execPath + '\n' + [
    "var fs = require('fs'), path = require('path'), a = process.argv.slice(2);",
    "var u = JSON.parse(fs.readFileSync(" + JSON.stringify(UNIT) + ", 'utf8')), cpu = a[1] === 'carplay.service';",
    "fs.appendFileSync(" + JSON.stringify(CALLS) + ", a.join(' ') + '\\n');",
    "function say(s) { process.stdout.write(s + '\\n'); }",
    "if (a[0] === 'show' && a.indexOf('DropInPaths') >= 0) say('DropInPaths=' + (cpu && u.dropin ? " + JSON.stringify(DROPIN) + " : ''));",
    "else if (a[0] === 'show' && (a.indexOf('Environment') >= 0 || a.indexOf('User') >= 0)) {",
    "    if (a.indexOf('Environment') >= 0) say('Environment=LD_PRELOAD=/usr/lib/libschedconfig.so.1');",
    "    if (a.indexOf('User') >= 0) say('User=cia_13002');",
    "}",
    "else if (a[0] === 'show') { var p = cpu && fs.existsSync(path.join(" + JSON.stringify(PROC) + ", String(u.pid))) ? u.pid : 0;",
    "    say('MainPID=' + p + '\\nInvocationID=inv-' + p + '\\nExecMainStartTimestampMonotonic=5'); }",
    "else if (a[0] === 'start' && cpu) require(" + JSON.stringify(HELPER) + ").start(" + JSON.stringify(PROC) + ", u.pid, " + JSON.stringify(TGT) + ", " + JSON.stringify(RUN) + ");",
    "else if (a[0] === 'is-active') say('active');",
].join('\n') + '\n');
fs.chmodSync(path.join(BIN, 'systemctl'), 0o755);
var callsSeen = 0;
/* The systemctl calls since the last look that would stop or start carplay. */
function restarts() {
    var all = fs.readFileSync(CALLS, 'utf8').split('\n').filter(Boolean), fresh = all.slice(callsSeen);
    callsSeen = all.length;
    return fresh.filter(function (l) { return !/^(show|is-active|is-system-running)\b/.test(l); });
}

var ENV = Object.assign({}, process.env, {
        PATH: BIN + path.delimiter + process.env.PATH,
        WOC_PATCH_SOCK: SOCK,
        WOC_PATCH_GROUP: '',
        WOC_LOCAL_CONF: path.join(dir, 'waze-on-cluster.local.conf'),
        WOC_STATE_DIR: dir,
        WOC_CARPLAY: TGT,
        WOC_AAPD: path.join(dir, 'no-aapd'),
        WOC_STREAM_STATE: path.join(dir, 'no-stream.json'),
        WOC_RESYNC_FILE: path.join(dir, 'resync.json'),
        WOC_RECMGR_CONF: RECMGR,
        WOC_RECMGR_AT_BOOT: path.join(dir, 'no-recmgr-at-boot.json'),
        WOC_CARPLAY_DROPIN: DROPIN,
        WOC_UNIT_DIRS: path.join(dir, 'no-units'),
        WOC_PROC_STAT: PROC_STAT,
        WOC_PROC: PROC,
        WOC_PRELOAD_DIR: RUN,
        WOC_PRELOAD_LIB: LIB,
        WOC_PASSWD: PASSWD,
        WOC_RESTART_POLL_MS: '20',
        WOC_BOOT_ID: path.join(dir, 'no-boot-id'),
        WOC_MOUNT: path.join(dir, 'no-mount'),
        WOC_PROC_MOUNTS: path.join(dir, 'no-mounts'),
        WOC_CAPTURE_SOCK: path.join(dir, 'no-capture.sock'),
        WOC_DLT_RECEIVE: path.join(dir, 'no-dlt-receive'),
        WOC_DLT_RETRY_MS: '600000',
        WOC_REMOUNT_LOCK: LOCK,
        WOC_OP_LOCK_WAIT_MS: '300',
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
 * when there is no cmd); with busyFirst, only after a status saying patchd
 * is busy with CarPlay, so a status an earlier command's end sends to every
 * client does not count. */
function session(cmd, done, busyFirst) {
    return new Promise(function (resolve, reject) {
        var s = net.connect(SOCK), buf = '', sent = !cmd, busy = !busyFirst;
        var timer = setTimeout(function () { s.destroy(); reject(new Error('no answer to ' + JSON.stringify(cmd))); }, 30000);
        s.setEncoding('utf8');
        s.on('data', function (d) {
            buf += d;
            var lines = buf.split('\n');
            buf = lines.pop();
            lines.forEach(function (l) {
                var m = null;
                try { m = JSON.parse(l); } catch (e) { return; }
                if (!sent && m.ev === 'status') { sent = true; s.write(JSON.stringify(cmd) + '\n'); return; }
                if (!busy) { busy = m.ev === 'status' && m.busy === 'carplay'; return; }
                if (sent && done(m)) { clearTimeout(timer); s.end(); resolve(m); }
            });
        });
        s.on('error', reject);
    });
}
function settled(m) { return m.ev === 'status' && m.state !== 'busy' && !m.busy; }
function refused(m) { return m.ev === 'refused'; }
/* The refusal, or the status a command not refused ends with. */
function answer(m) { return refused(m) || settled(m); }

/* The record of the patch in memory, and what its arguments say. */
function rec() { try { return JSON.parse(fs.readFileSync(REC, 'utf8')); } catch (e) { return null; } }
/* the values of --eta and --turns, as "eta/turns" each time both are given */
function cardValues(args) {
    var e = [], t = [];
    for (var i = 0; i < args.length; i++) { if (args[i] === '--eta') e.push(args[i + 1]); if (args[i] === '--turns') t.push(args[i + 1]); }
    return e.map(function (v, k) { return v + '/' + t[k]; }).join();
}
function withoutCards(args) { var o = []; for (var i = 0; i < args.length; i++) { if (args[i] === '--eta' || args[i] === '--turns') i++; else o.push(args[i]); } return o; }
/* The ShowUI URL the plan sends the phone (its summary's writes) */
var ETA_URL = 'maps:/car/instrumentcluster?showETA=yes', MAP_ONLY = 'maps:/car/instrumentcluster/map';
function plansUrl(r) { return r.writes && r.writes.showui; }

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
    ok('no choice saved: the status reports the cards on', st.turns === 'on' && !fs.existsSync(CARDS), JSON.stringify(st));
    restarts();
    st = await session({ cmd: 'carplay-turns', on: 0 }, function (m) { return settled(m) && m.turns === 'off'; });
    ok('off: saved and reported, without the patch on nothing planned', st.turns === 'off' && fs.readFileSync(CARDS, 'utf8') === 'off\n' &&
        !/applying|planned/.test(out) && rec() === null && !restarts().length, JSON.stringify(st));
    ok('the file readable by every user (0644), whatever the umask', (fs.statSync(CARDS).mode & 0o777) === 0o644, (fs.statSync(CARDS).mode & 0o777).toString(8));
    var r = await session({ cmd: 'carplay-turns', on: 2 }, refused);
    ok('an on that is not 0 or 1 is refused, nothing written', r.cmd === 'carplay-turns' && /0 or 1/.test(r.reason) &&
        fs.readFileSync(CARDS, 'utf8') === 'off\n', JSON.stringify(r));
    p.kill();
    await new Promise(function (resolve) { p.on('exit', resolve); });
    try { fs.unlinkSync(SOCK); } catch (e) {}
    p = start();
    for (t = 0; t < 5000 && out.split('patchd listening on').length < 3; t += 50) await sleep(50);
    st = await session(null, settled);
    ok('started again: the choice kept', st.turns === 'off', JSON.stringify(st));
    st = await session({ cmd: 'carplay-turns', on: 1 }, function (m) { return settled(m) && m.turns === 'on'; });
    ok('on: saved and reported', st.turns === 'on' && fs.readFileSync(CARDS, 'utf8') === 'on\n', JSON.stringify(st));
    fs.writeFileSync(CARDS, 'no\n');
    st = await session(null, settled);
    ok('a file holding neither on nor off: the default, on', st.turns === 'on', JSON.stringify(st));

    /* Refused before the choice is saved: as CarPlay's Patch button is. */
    fs.writeFileSync(CARDS, 'on\n');
    car.set(car.NONE);
    r = await session({ cmd: 'carplay-turns', on: 0 }, answer);
    car.set(car.HIGH);
    ok('a head unit that refuses our parts: refused, nothing saved', refused(r) && r.reason === car.REFUSED && fs.readFileSync(CARDS, 'utf8') === 'on\n', JSON.stringify(r));
    fs.writeFileSync(CARDS, 'on\n');
    fs.writeFileSync(TGT, Buffer.alloc(4096, 0x5a));
    r = await session({ cmd: 'carplay-turns', on: 0 }, answer);
    fs.writeFileSync(TGT, STOCK);
    ok('a carplay the patcher does not know: refused with the conflict the Patch button is refused for, nothing saved',
        refused(r) && /^not patchable/.test(r.reason || '') && fs.readFileSync(CARDS, 'utf8') === 'on\n' && rec() === null, JSON.stringify(r));

    /* CarPlay's Patch button (udp) where patchd may not restart carplay (no
     * drop-in loaded): planned, on trial, waiting for the next head-unit
     * start. */
    fs.writeFileSync(CARDS, 'on\n');
    setDropin(false);
    st = await session({ cmd: 'apply', panel: 'high', mode: 'udp' }, settled, true);
    var r0 = rec();
    ok('the Patch button: planned with the cards (--eta yes --turns yes, the root path with the arrival-time card) and the udp sink, on trial, ' +
        'waiting for the next head-unit start', st.carplay === 'deferred' && st.pending === 'apply' && !!r0 && r0.enabled === true && r0.trial === true &&
        r0.args.indexOf('--sink') >= 0 && cardValues(r0.args) === 'yes/yes' && plansUrl(r0) === ETA_URL, JSON.stringify(st) + ' ' + JSON.stringify(r0));

    /* patchd may restart carplay from here on. */
    setDropin(true);
    restarts();
    st = await session({ cmd: 'carplay-turns', on: 0 }, function (m) { return settled(m) && m.turns === 'off'; });
    var r1 = rec();
    ok('off while that plan waits: planned again from the record\'s arguments, --eta no --turns no in place of yes (the map-only page), still on trial',
        !!r1 && r1.enabled === true && JSON.stringify(withoutCards(r1.args)) === JSON.stringify(withoutCards(r0.args)) && cardValues(r1.args) === 'no/no' &&
        plansUrl(r1) === MAP_ONLY && r1.planSha256 !== r0.planSha256 && r1.trial === true, JSON.stringify(r1 && r1.args));
    ok('... carplay not restarted, though patchd may: the change waits for the next head-unit start',
        st.carplay === 'deferred' && st.pending === 'apply' && !restarts().length && dummyAlive(), JSON.stringify(st));

    /* The next head-unit start: /dev/shm empty, carplay starts armed. */
    try { fs.unlinkSync(PENDING); } catch (e) {}
    carplayProc.start(PROC, dummy.pid, TGT, RUN);
    st = await session(null, settled);
    ok('after the next head-unit start: patched, the map-only page (mapurl "map", not Update needed)',
        st.state === 'patched' && st.mode === 'udp' && st.mapurl === 'map' && !st.pending && st.turns === 'off', JSON.stringify(st));

    restarts();
    st = await session({ cmd: 'carplay-turns', on: 1 }, function (m) { return settled(m) && m.turns === 'on'; });
    var r2 = rec();
    ok('on with the patch in effect: planned again from the record\'s arguments (the udp sink kept), one --eta and one --turns, yes',
        !!r2 && r2.enabled === true && JSON.stringify(withoutCards(r2.args)) === JSON.stringify(withoutCards(r0.args)) && cardValues(r2.args) === 'yes/yes' &&
        plansUrl(r2) === ETA_URL, JSON.stringify(r2 && r2.args));
    ok('... carplay not restarted, though patchd may: it runs the plan without the cards until the next head-unit start',
        st.carplay === 'deferred' && st.pending === 'apply' && !restarts().length && dummyAlive(), JSON.stringify(st));

    /* The next head-unit start: carplay runs the plan with the cards. */
    try { fs.unlinkSync(PENDING); } catch (e) {}
    carplayProc.start(PROC, dummy.pid, TGT, RUN);
    st = await session(null, settled);
    ok('after that start: patched, both URL edits (mapurl "eta")', st.state === 'patched' && st.mapurl === 'eta' && !st.pending && st.turns === 'on', JSON.stringify(st));

    /* Off while another change holds the remount lock: saved, the plan not
     * made again. The status reads the edits against the choice saved, not
     * the state read before it: the ShowUI URL edit differs from it (no-eta,
     * Update needed), then and on the next connection. */
    fs.writeFileSync(LOCK, dummy.pid + '\n');
    restarts();
    st = await session({ cmd: 'carplay-turns', on: 0 }, function (m) { return m.ev === 'status' && m.state === 'error'; });
    var r3 = rec();
    ok('off with the remount lock held: saved, not planned again, carplay not restarted', fs.readFileSync(CARDS, 'utf8') === 'off\n' && !!r3 &&
        r3.planSha256 === r2.planSha256 && !restarts().length && dummyAlive(), JSON.stringify(st));
    ok('... its status reads the ShowUI URL edit against that choice (mapurl "no-eta")', st.turns === 'off' && st.mapurl === 'no-eta', JSON.stringify(st));
    fs.unlinkSync(LOCK);
    st = await session(null, settled);
    ok('... and so does the next connection\'s', st.state === 'patched' && st.turns === 'off' && st.mapurl === 'no-eta', JSON.stringify(st));
})().catch(function (e) {
    ok('no error: ' + e.message, false);
}).then(function () {
    p.kill();
    dummy.kill('SIGKILL');
    process.stdout.write(passed + '/' + total + ' passed\n');
    if (passed !== total) { process.stdout.write(out); process.exitCode = 1; }
});
