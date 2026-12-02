"use strict";
// Error Deva Test File
// Copyright ©2000-2026 Quinn Michaels; All rights reserved.  
// Owner Signature Required For Lawful Use.  
// Distributed under VLA:58358091578087161518 LICENSE.md
// Wednesday, December 2, 2026 - 11:34:23 AM PST


// run with: npm test
// MongoDB tests use a local server at mongodb://127.0.0.1:27017 by default. Set MONGO_URI to use another one.
// They skip with a message when MongoDB can't be reached.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import Deva from '@indra.ai/deva';
import core from '@indra.ai/deva/package.json' with {type:'json'};
import pkg from './package.json' with {type:'json'};
import ERROR from './index.js';

const STAGES = ['start', 'enter', 'done', 'ready'];
const TIERS = ['md5', 'sha256', 'sha512'];
const PLACEHOLDER = /::[a-z-]+::|\{\{profile\.[a-z]+\}\}/;

// test database: the uri can change, the database name is fixed so the after hook only ever drops the test database.
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017';
const CLIENT_ID = `${Date.now()}${Math.floor(Math.random() * 1e7)}`.padEnd(20, '0').slice(0, 20);
const MONGO_DB = 'deva_error_test';
const MONGO_DB_ID = `${MONGO_DB}_${CLIENT_ID}`;
const COLLECTION = 'errors'; // the collection the devacore:error listener writes to.
const TEST_ID = `error-test-${Date.now()}`;

// check the server once before the tests are defined so the MongoDB tests can skip cleanly.
const mongo = new MongoClient(MONGO_URI, {serverSelectionTimeoutMS: 2000});
const MONGO_SKIP = await mongo.db('admin').command({ping: 1}).then(
	() => false,
	err => `MongoDB is not reachable at ${MONGO_URI} (${err.message}). Start a local mongod or set MONGO_URI.`
);
if (MONGO_SKIP) console.log(`⏭️ ${MONGO_SKIP}`);

// stub client built in code: the core VLA for the core check, the agent VLA for Error Deva
// and the mongo settings for the error feature.
const client = (agentVLA = pkg.VLA) => ({
	id: CLIENT_ID,
	key: 'client',
	VLA: structuredClone(core.VLA),
	prompt: {
		emoji: '🧪',
		text: 'client',
		colors: {
			label: {R: 2, G: 229, B: 77},
			text: {R: 2, G: 229, B: 77},
		},
	},
	profile: {
		id: CLIENT_ID,
		name: 'Test Client',
		describe: 'Test client for Error Deva',
		lang: 'en',
		locale: 'en-US',
		currency: 'USD',
	},
	features: {
		license: {
			concerns: [],
			global: [],
			devas: {
				error: structuredClone(agentVLA),
			},
		},
		error: {
			concerns: [],
			global: {
				mongo: {uri: MONGO_URI, database: MONGO_DB},
			},
			devas: {},
		},
	},
});

// wait for the listener to write a document, since the devacore:error listener doesn't wait on the insert.
async function findDoc(query, tries = 30) {
	for (let i = 0; i < tries; i++) {
		const doc = await mongo.db(MONGO_DB_ID).collection(COLLECTION).findOne(query);
		if (doc) return doc;
		await new Promise(r => setTimeout(r, 100));
	}
	return null;
}

let errorClient = false; // Error Deva's own MongoClient, kept so the after hook can close it.

after(async () => {
	if (!MONGO_SKIP) await mongo.db(MONGO_DB_ID).dropDatabase();
	await mongo.close();
	if (errorClient) await errorClient.close();
});

test('error builds as a Deva and waits offline before init', async () => {
	assert.ok(ERROR instanceof Deva, 'the export is a Deva');
	assert.equal(await ERROR.stop(), ERROR._messages.offline, 'stop before init answers offline');
});

test('error data has no placeholders left', () => {
	assert.doesNotMatch(JSON.stringify(pkg.data), PLACEHOLDER, 'package.json data');
	assert.doesNotMatch(JSON.stringify(pkg.VLA), PLACEHOLDER, 'package.json VLA');
	assert.doesNotMatch(pkg.copyright, PLACEHOLDER, 'package.json copyright');
});

test('error comes online and walks to ready', async () => {
	const prompts = [];
	ERROR.listen('devacore:prompt', packet => prompts.push(packet.text));
	const data = await ERROR.init(client());
	for (const k of STAGES) assert.equal(typeof data[k], 'number', `${k} timestamp`);
	assert.ok(data.start <= data.enter && data.enter <= data.done && data.done <= data.ready, 'stages in order');
	assert.equal(typeof data.id.uid, 'string', 'uid');
	for (const t of TIERS) assert.equal(typeof data[t], 'string', `${t} hash`);
	assert.ok(prompts.includes(`${ERROR.vars.messages.ready} > VLA:${pkg.VLA.uid}`), 'onReady prompts the ready message');
	assert.ok(ERROR.modules.client instanceof MongoClient, 'onReady builds the MongoClient');
	assert.equal(ERROR.vars.database, MONGO_DB_ID, 'onReady sets the database');
	errorClient = ERROR.modules.client;
});

test('error agent matches the package', () => {
	const agent = ERROR.agent();
	assert.equal(agent.key, 'error');
	assert.equal(agent.profile.name, 'Error Deva');
	assert.equal(agent.profile.owner, 'Quinn Michaels');
});

test('error utils answer with trimmed text', () => {
	const {translate, parse, process} = ERROR.utils;
	for (const util of [translate, parse, process]) assert.equal(util('  hello  '), 'hello');
});

test('error_write saves a packet to the test database', {skip: MONGO_SKIP}, async () => {
	const result = await ERROR.func.error_write(COLLECTION, {test: TEST_ID, kind: 'direct'});
	assert.equal(result.acknowledged, true, 'insert acknowledged');
	const doc = await findDoc({_id: result.insertedId});
	assert.equal(doc?.test, TEST_ID, 'the packet reads back');
	assert.equal(doc.kind, 'direct');
});

test('a devacore:error event is written to the errors collection', {skip: MONGO_SKIP}, async () => {
	const message = `error deva test ${TEST_ID}`;
	await assert.rejects(
		new Promise((resolve, reject) => ERROR.err(new Error(message), {test: TEST_ID, kind: 'event'}, reject)),
		{message},
		'err rejects with the original error'
	);
	const doc = await findDoc({'packet.test': TEST_ID, 'packet.kind': 'event'});
	assert.ok(doc, 'the error document was written');
	assert.equal(doc.key, 'error');
	assert.equal(doc.value, 'error', 'the error came from Error Deva');
	assert.equal(doc.error.name, 'Error');
	assert.equal(doc.error.message, message);
	for (const t of TIERS) assert.equal(typeof doc[t], 'string', `${t} hash on the error document`);
});

// a fake MongoDB client for the drain tests: insertOne hands back a deferred promise the test settles by hand,
// and every settled write and the close are pushed to events so the test can check the order.
const fakeClient = (events, writes) => ({
	db: () => ({
		collection: type => ({
			insertOne: packet => {
				let release, fail;
				const write = new Promise((res, rej) => {release = res; fail = rej;});
				writes.push({type, packet, release, fail});
				return write.finally(() => events.push(`write:${packet.test}`));
			},
		}),
	}),
	close: async () => {events.push('close');},
});
const tick = (ms = 50) => new Promise(r => setTimeout(r, ms));

// start a fresh Error Deva and swap its MongoClient for the fake one.
async function drainDeva(name) {
	const {default: DRAIN} = await import(`./index.js?${name}`);
	await DRAIN.init(client());
	if (DRAIN.modules.client) await DRAIN.modules.client.close(); // the real client never connected, close it before the swap
	const events = [], writes = [];
	DRAIN.modules.client = fakeClient(events, writes);
	return {DRAIN, events, writes};
}

test('onStop waits for a pending error_write before client.close', async () => {
	assert.equal(pkg.data.vars.pending, false, 'vars.pending starts false in the package');
	const {DRAIN, events, writes} = await drainDeva('drain');
	assert.ok(DRAIN.vars.pending instanceof Set, 'onReady makes vars.pending a Set');
	const logged = DRAIN.func.error_write(COLLECTION, {test: 'drain-write-1'});
	assert.equal(DRAIN.vars.pending.size, 1, 'the in-flight write is tracked');
	const stopped = DRAIN.stop();
	await tick();
	assert.deepEqual(events, [], 'client.close waits while the write is pending');
	writes[0].release({acknowledged: true});
	assert.equal((await logged).acknowledged, true, 'the write finishes');
	const data = await stopped;
	assert.deepEqual(events, ['write:drain-write-1', 'close'], 'the write settles before client.close');
	assert.equal(data.key, 'shutdown', 'the chain still ends on shutdown');
});

// the devacore:error listener calls error_write without waiting, so onStop has to drain it.
test('onStop drains a write started by the devacore:error listener', async () => {
	const {DRAIN, events, writes} = await drainDeva('drainevent');
	DRAIN.talk('devacore:error', {test: 'drain-event-1', key: 'error'});
	assert.equal(writes.length, 1, 'the listener started a write');
	assert.equal(writes[0].type, COLLECTION, 'the listener writes to the errors collection');
	assert.equal(DRAIN.vars.pending.size, 1, 'the listener write is tracked');
	const stopped = DRAIN.stop();
	await tick();
	assert.deepEqual(events, [], 'client.close waits while the listener write is pending');
	writes[0].release({acknowledged: true});
	await stopped;
	assert.deepEqual(events, ['write:drain-event-1', 'close'], 'the listener write settles before client.close');
});

test('a failed pending error_write hard fails and does not block client.close', async () => {
	const {DRAIN, events, writes} = await drainDeva('drainfail');
	const prompts = [];
	const onErrorPrompt = DRAIN.vars.messages.error; // read it now, shutdown clears vars
	DRAIN.listen('devacore:prompt', packet => prompts.push(packet.text));
	const logged = DRAIN.func.error_write(COLLECTION, {test: 'drain-fail-1'});
	const stopped = DRAIN.stop();
	await tick();
	assert.deepEqual(events, [], 'client.close waits while the write is pending');
	writes[0].fail(new Error('fake write failure'));
	await assert.rejects(logged, {message: 'fake write failure'}, 'error_write rejects with the raw write error');
	assert.ok(!prompts.includes(onErrorPrompt), 'the failure does not go through onError');
	const data = await stopped;
	assert.deepEqual(events, ['write:drain-fail-1', 'close'], 'client.close still runs after the failed write');
	assert.equal(data.key, 'shutdown');
});

test('error stops through the full chain', async () => {
	const data = await ERROR.stop();
	assert.equal(data.key, 'shutdown', 'the chain ends on shutdown');
	assert.equal(data.value, 'error');
});

// the refusal check loads a fresh Error Deva instance from the same file, so it starts from a clean state.
test('error refuses to start with a bad agent VLA', async () => {
	const {default: REFUSE} = await import('./index.js?refuse');
	const prompts = [];
	REFUSE.listen('devacore:prompt', packet => prompts.push(packet.text));
	const result = await REFUSE.init(client({uid: 'bad'}));
	assert.equal(result, REFUSE._messages.checkVLA, 'init answers with the invalid VLA message');
	assert.ok(prompts.includes(REFUSE._messages.checkVLA), 'core prompts the invalid VLA message');
	assert.equal(REFUSE._active, false, 'the Deva stays offline');
	if (REFUSE.modules?.client) await REFUSE.modules.client.close(); // close it if the Deva wrongly reached onReady
});
