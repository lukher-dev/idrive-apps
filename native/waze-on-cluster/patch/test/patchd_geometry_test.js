#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Robert Nisipeanu
/* The geometry CarPlay's patch advertises, chosen by the patcher from the
 * tex_size of the waze-on-cluster.conf beside it (WOC_CONF here), in every
 * plan patchd makes: 1632x720 at 250x110 mm with the safe area 620x410 at
 * 506,149 for a conf of 1632x720, 1088x480 at 180x80 mm with 504x424 at
 * 286,16 for any other or none. patchd's status names it (plan_res,
 * plan_safe) beside the geometry carplay runs (res, safe), so the app shows
 * Update needed while they differ. The Patch button plans it; the turn
 * and arrival cards' change plans it again, its --eta and --turns
 * following the choice; an update's activate plans it for its own conf,
 * an earlier plan's --res and --safe (Cockpit+'s FullView) dropped from
 * the arguments it keeps and the cards choice kept. Runs the real
 * patchd.js and carplay_patch.js on a synthetic build
 * (synthetic_carplay.js), with patchd_cards_test.js's fakes; boot
 * recovery's plan is in recovery_test.js. */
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
var CONF = path.join(dir, 'waze-on-cluster.conf');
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
        WOC_CONF: CONF,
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

/* The record of the patch in memory. */
function rec() { try { return JSON.parse(fs.readFileSync(REC, 'utf8')); } catch (e) { return null; } }

var passed = 0, total = 0;
function ok(name, cond, detail) {
    total++;
    if (cond) passed++;
    process.stdout.write((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : '  (' + detail + ')') + '\n');
}

/* The deploy tool's hook (patchd.js activate), as patchd_activate_test.js runs it. */
function hook(which) {
    var r = cp.spawnSync(process.execPath, [PATCHD, which], { env: ENV, encoding: 'utf8', timeout: 60000 });
    return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

(async function () {
    var G1632 = { res: '1632x720', safe: '620x410+506+149' }, G1088 = { res: '1088x480', safe: '504x424+286+16' };
    function conf(texSize) { if (texSize) fs.writeFileSync(CONF, '# a conf\ntex_size = ' + texSize + '\n'); else try { fs.unlinkSync(CONF); } catch (e) {} }
    function runs(st, g) { return st.res === g.res && st.safe === g.safe; }
    function plans(st, g) { return st.plan_res === g.res && st.plan_safe === g.safe; }
    function geometry(args) { var o = []; for (var i = 0; i < args.length; i++) if (args[i] === '--res' || args[i] === '--safe') o.push(args[i], args[i + 1]); return o; }
    /* The cards choice in a plan's arguments: "<--eta> <--turns>", each once. */
    function cards(args) {
        var e = args.filter(function (a) { return a === '--eta'; }).length, t = args.filter(function (a) { return a === '--turns'; }).length;
        return e === 1 && t === 1 ? args[args.indexOf('--eta') + 1] + ' ' + args[args.indexOf('--turns') + 1] : null;
    }
    /* The next head-unit start: /dev/shm empty, carplay starts armed. */
    async function nextStart() {
        try { fs.unlinkSync(PENDING); } catch (e) {}
        carplayProc.start(PROC, dummy.pid, TGT, RUN);
        return session(null, settled);
    }
    /* patchd's line once its socket takes connections (slow under load: up to 30 s) */
    for (var t = 0; t < 30000 && out.split('patchd listening on').length < 2; t += 50) await sleep(50);
    conf(null);
    var st = await session(null, settled);
    ok('no conf: the status names 1088x480 as the geometry the Patch button plans', plans(st, G1088), JSON.stringify(st));
    conf('1632x720');
    st = await session(null, settled);
    ok('a conf of 1632x720: 1632x720, the safe area 620x410 at 506,149', plans(st, G1632), JSON.stringify(st));

    st = await session({ cmd: 'apply', panel: 'high', mode: 'avb' }, settled, true);
    var r0 = rec();
    ok('the Patch button: planned, no --res or --safe in its arguments, the cards on (--eta yes --turns yes)',
        !!r0 && r0.enabled === true && geometry(r0.args).length === 0 && cards(r0.args) === 'yes yes',
        JSON.stringify(st) + ' ' + JSON.stringify(r0));
    st = await nextStart();
    ok('after that start: carplay runs 1632x720 at the safe area 620x410 at 506,149, as planned', st.state === 'patched' && runs(st, G1632) && plans(st, G1632),
        JSON.stringify(st));

    st = await session({ cmd: 'carplay-turns', on: 0 }, function (m) { return settled(m) && m.turns === 'off'; });
    st = await nextStart();
    ok('the turn and arrival cards turned off: planned again with --eta no --turns no, at the same geometry',
        st.state === 'patched' && st.turns === 'off' && st.mapurl === 'map' && runs(st, G1632) && plans(st, G1632) &&
        geometry(rec().args).length === 0 && cards(rec().args) === 'no no', JSON.stringify(st) + ' ' + JSON.stringify(rec()));

    /* An update whose conf has 1088x480: the status says what carplay runs
     * is not what the Patch button plans; its activate plans 1088x480. */
    conf('1088x480');
    st = await session(null, settled);
    ok('a conf of 1088x480 now: carplay runs 1632x720, the Patch button plans 1088x480', runs(st, G1632) && plans(st, G1088), JSON.stringify(st));
    var h = hook('activate');
    st = await nextStart();
    ok('activate: planned for that conf, 1088x480 after the next start, the cards still off', h.code === 0 && st.state === 'patched' &&
        runs(st, G1088) && plans(st, G1088) && st.turns === 'off' && st.mapurl === 'map' && cards(rec().args) === 'no no',
        h.out + JSON.stringify(st) + ' ' + JSON.stringify(rec()));

    /* A plan of Cockpit+'s FullView build, its arguments with its own
     * --res and --safe: an update's activate plans without them, for the
     * conf. */
    conf('1632x720');
    var r1 = rec();
    r1.args = r1.args.concat(['--res', '1632x720', '--safe', '840x570+396+40']);
    fs.writeFileSync(REC, JSON.stringify(r1));
    h = hook('activate');
    var r2 = rec();
    st = await nextStart();
    ok('activate over a plan made with --res 1632x720 --safe 840x570+396+40: planned without them, the conf\'s safe area, the cards still off',
        h.code === 0 && !!r2 && geometry(r2.args).length === 0 && cards(r2.args) === 'no no' && st.state === 'patched' && runs(st, G1632) &&
        st.mapurl === 'map', h.out + JSON.stringify([r2 && r2.args, st]));
})().catch(function (e) {
    ok('no error: ' + e.message, false);
}).then(function () {
    p.kill();
    dummy.kill('SIGKILL');
    process.stdout.write(passed + '/' + total + ' passed\n');
    if (passed !== total) { process.stdout.write(out); process.exitCode = 1; }
});
