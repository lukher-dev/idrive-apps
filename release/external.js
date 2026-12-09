#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/**
 * Components another repository publishes, listed in this repository's
 * catalog too (this fork only: Cockpit+ from lukher-dev/idrive7-cockpit-plus),
 * so the car needs one Store source for all of them. release/external.json
 * maps each repository to the entries copied from its published catalog,
 * each artifact url and icon an https URL:
 *
 *   { "<owner>/<repo>": [ <catalog entry>, ... ] }
 *
 * The Store downloads an artifact from its url and checks its sha256, so
 * the bytes stay in the other repository's releases. publish lists the
 * entries as this file has them; a new version there is listed here after
 *
 *   node release/external.js pull <owner>/<repo>
 *
 * copies its catalog again, a commit, and a release run.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const catalog = require('./catalog.js');

const FILE = path.join(__dirname, 'external.json');
const REPO_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const HTTPS = /^https:\/\//;

/* The entries release/external.json lists, checked as a catalog's. */
function load(file = FILE) {
    if (!fs.existsSync(file)) {
        return [];
    }
    const all = JSON.parse(fs.readFileSync(file, 'utf8'));
    const out = [];
    Object.keys(all).forEach((repo) => {
        if (!REPO_NAME.test(repo) || !Array.isArray(all[repo])) {
            throw new Error(`${path.basename(file)}: "${repo}" is not <owner>/<repo> with a list of catalog entries`);
        }
        all[repo].forEach((e) => {
            if (!e || !e.artifact || !HTTPS.test(e.artifact.url || '') || (e.icon !== undefined && !HTTPS.test(e.icon))) {
                throw new Error(`${path.basename(file)}: ${e && e.id} needs an https artifact url (and icon)`);
            }
            out.push(e);
        });
    });
    catalog.parse(JSON.stringify({ schema: 2, components: out }));
    return out;
}

/* Puts the entries in the catalog being published (current: id -> entry);
 * returns those new or changed there. An id of this repository's
 * components (repoIds) is refused. */
function merge(current, entries, repoIds) {
    const clash = entries.filter((e) => repoIds.indexOf(e.id) >= 0).map((e) => e.id);
    if (clash.length) {
        throw new Error(`release/external.json lists ${clash.join(', ')}, a component of this repository`);
    }
    return entries.filter((e) => {
        if (JSON.stringify(current.get(e.id)) === JSON.stringify(e)) {
            return false;
        }
        current.set(e.id, JSON.parse(JSON.stringify(e)));
        return true;
    });
}

/* Copies <repo>'s published catalog (its release "catalog") into the file,
 * an icon named by asset name as that asset's download URL. */
function pull(repo, file = FILE) {
    if (!REPO_NAME.test(repo || '')) {
        throw new Error('usage: node release/external.js pull <owner>/<repo>');
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'external-'));
    try {
        cp.execFileSync('gh', ['release', 'download', 'catalog', '-R', repo, '-p', 'catalog.json', '-D', dir], { stdio: 'inherit' });
        const cat = catalog.parse(fs.readFileSync(path.join(dir, 'catalog.json'), 'utf8'));
        const entries = cat.components.map((e) => {
            const c = JSON.parse(JSON.stringify(e));
            if (typeof c.icon === 'string' && !HTTPS.test(c.icon)) {
                c.icon = `https://github.com/${repo}/releases/download/catalog/${encodeURIComponent(c.icon)}`;
            }
            return c;
        });
        const all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
        all[repo] = entries;
        const next = JSON.stringify(all, null, 2) + '\n';
        fs.writeFileSync(path.join(dir, 'external.json'), next);
        load(path.join(dir, 'external.json'));
        fs.writeFileSync(file, next);
        entries.forEach((e) => console.log(`${repo}: ${e.id}@${e.version}`));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

if (require.main === module) {
    const [cmd, repo] = process.argv.slice(2);
    try {
        if (cmd !== 'pull') {
            throw new Error('usage: node release/external.js pull <owner>/<repo>');
        }
        pull(repo);
    } catch (e) {
        console.error(e.message);
        process.exitCode = 1;
    }
}

module.exports = { load, merge, pull };
