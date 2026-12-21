# Error Deva

[![npm](https://img.shields.io/npm/v/@indra.ai/deva.error)](https://www.npmjs.com/package/@indra.ai/deva.error) [![Tests](https://github.com/indraai/deva.error/actions/workflows/test.yml/badge.svg)](https://github.com/indraai/deva.error/actions/workflows/test.yml) [![Publish](https://github.com/indraai/deva.error/actions/workflows/publish.yml/badge.svg)](https://github.com/indraai/deva.error/actions/workflows/publish.yml)

The Error Deva

The Error Deva is a specialized module in the Indra.ai ecosystem designed to handle, capture, and report errors across Deva Core and its connected agents. It provides a consistent and structured way to log, trace, and escalate issues while preserving full chain-of-custody with cryptographic validation. This ensures that every error event is not only recorded for debugging but also backed by verifiable hashes, making the records secure, auditable, and reliable.

By installing with npm install @indra.ai/deva.error --save, developers gain access to a ready-to-use error management system that integrates seamlessly into the Deva Core framework. The Error Deva transforms errors into actionable intelligence, routing them into logs, reports, and monitoring channels while maintaining compliance with the layered Vedic License Agreement (VLA). It’s more than just error handling—it’s a safeguard for lawful operation and trustworthy system oversight.

install: `npm i @indra.ai/deva.error --save`

usage: 
```js
import error from '@indra.ai/deva.error';
```

## Requirements

- Node.js with npm. Error Deva's `package.json` sets `"node": ">=22"` and `"npm": ">=9.5.1"`. Deva Core declares `"node": ">=22"` and `"npm": ">=9.5.1"` in its own `package.json`.
- A project with `"type": "module"` in its `package.json`. Error Deva is an ES module.
- `@indra.ai/deva` (Deva Core) and `mongodb`. Both install with Error Deva.
- A MongoDB server if you want errors saved. A local `mongod` at `mongodb://127.0.0.1:27017` is enough.

## Two licenses

A running Deva carries two separate licenses, and each is checked on its own.

- **The core license** comes through the client data as `client.VLA`. Deva Core checks it against the core package's VLA at the start of `init`.
- **The agent license** comes through the license feature data as `features.license.devas.error`. Deva Core checks it against the VLA in Error Deva's own `package.json` right after the features load and before `onInit`. Error Deva has no `onInit` of its own, so it has no license check of its own to change or remove.

The agent check compares the sha256 of the whole VLA object, so every field has to match exactly.

## Configuration

Error Deva reads two features from the client you pass to `init()`. The feature data loader puts them in the client, and Deva Core loads them into the Deva at startup, so both must be there before `init()` runs.

```json
"features": {
	"license": {
		"concerns": [],
		"global": [],
		"devas": {
			"error": {"uid": "58358091578087161518"}
		}
	},
	"error": {
		"concerns": [],
		"global": {
			"mongo": {
				"uri": "mongodb://127.0.0.1:27017",
				"database": "ErrorDeva"
			}
		},
		"devas": {}
	}
}
```

- `license.devas.error` is the agent VLA. The short form above only shows where it goes. It must be the full `VLA` object from this package's `package.json`, for example:

```js
import pkg from '@indra.ai/deva.error/package.json' with {type:'json'};

const devas = {error: pkg.VLA}; // goes in features.license.devas
```

- `error.global.mongo.uri` is the MongoDB connection string. If it is not set, Error Deva still comes online but builds no MongoDB client, and nothing is saved.
- `error.global.mongo.database` is the database name Error Deva writes to. `onReady` stores it in `this.vars.database` as `${database}_${client_id}`. Errors go to its `errors` collection.

## Load it

```js
import ErrorDeva from '@indra.ai/deva.error';

const data = await ErrorDeva.init(client); // client data provided by your loader
console.log(data.id.uid);
```

When the license checks pass, Error Deva walks start, enter, done and ready. In `onReady` it reads `this.error().global?.mongo`, builds a `MongoClient` in `this.modules.client` when `uri` is set, sets `this.vars.database` to `${database}_${client_id}`, sets `this.vars.pending` to a new `Set` for in-flight writes, and prompts `‼️ Error Deva Ready > VLA:58358091578087161518`.

To shut it down:

```js
await ErrorDeva.stop();
```

`onStop` waits for every pending `error_write` to settle, then closes the MongoDB client, if there is one, before Deva Core finishes the stop chain. A write that fails while `onStop` waits does not hold up the close.

## When Error Deva refuses to start

If the agent license check fails, Deva Core prompts the message, stops the Deva, and `init()` resolves with that message.

| You see | Why |
| --- | --- |
| `❌ Bad Personal VLA` | `features.license.devas` is there but has no `error` entry. |
| `❌ Invalid VLA Check` | The `error` entry doesn't match this package's VLA, or the license feature has no `devas`. |

A stopped Deva can start again. Call `init()` again with a client whose license data passes the check. Error Deva registers its listener again and builds a new MongoDB client in `onReady`.

## What it writes

Whenever a Deva calls `this.err(err, packet, reject)`, Deva Core builds an error record with the error's name, message and stack, the agent, the client, the packet that failed and the md5, sha256 and sha512 hashes, and talks it on `devacore:error`. Error Deva's `devacore:error` listener hands that record to `error_write('errors', packet)`, which saves it to the `errors` collection.

If there is no MongoDB client, `error_write` returns without writing. If the insert fails, `error_write` rejects with the original MongoDB error. It does not catch the failure, print it, or call `this.err`, so a failed write never starts a new error loop through `devacore:error`. The `devacore:error` listener does not wait on `error_write`, so a failed insert there surfaces as an unhandled rejection in the process that runs Error Deva.

Each insert is kept in `this.vars.pending` until it settles, so `onStop` can wait for it before closing the MongoDB client. Once the Deva is offline, the listener skips new writes.

When Error Deva itself errors, its `onError` prompts `‼️ Error Alert`, logs the error to the console, and rejects with the original error.

## Inside Error Deva

| Name | Kind | What it does |
| --- | --- | --- |
| `devacore:error` | listener | Returns when the Deva is offline, otherwise calls `this.func.error_write('errors', packet)` for each error record. |
| `error_write(type, packet)` | func | Inserts `packet` into the `type` collection of `this.vars.database` and tracks the insert in `this.vars.pending` until it settles. Returns the insert result, returns nothing with no client, and rejects with the MongoDB error when the insert fails. |
| `translate`, `parse`, `process` | utils | Each returns its input trimmed. |
| `onReady` | lifecycle | Builds the MongoDB client from the error feature data, sets `this.vars.pending` to a new `Set`, and prompts the ready message. |
| `onStop` | lifecycle | Waits for the pending writes with `Promise.allSettled`, closes the MongoDB client, then calls `this.close(data, resolve)`. |
| `modules.client` | module | The `MongoClient`, set in `onReady` when a `uri` is given. |

`methods` and `devas` are empty.

The `vars` in `package.json` hold:

- `pending`: `false` until `onReady` sets it to a `Set` of in-flight writes.
- `database`: `false` until `onReady` sets it to `${database}_${client_id}`, using the database name from the error feature data.
- `messages`: the prompt text for `init`, `start`, `enter`, `ready`, `stop`, `exit`, `done` and `error`.
- `live` and `ask`: settings carried in the agent data.
- `context`: empty.

`this.vars.database` and `this.vars.pending` are set in `onReady`.

## Testing

Start a local MongoDB, then run:

```bash
npm test
```

`npm test` runs `node --test`. The tests use `mongodb://127.0.0.1:27017` by default. To use another server, set `MONGO_URI`:

```bash
MONGO_URI="mongodb://127.0.0.1:27018" npm test
```

The tests always write to their own database, `deva_error_test_${client.id}`, and drop it when they finish. Only the server can change, so the cleanup never touches another database. If MongoDB can't be reached, the two MongoDB tests are skipped with a message and the rest still run. The drain tests use a fake MongoDB client in code, so they run without a server.

The tests build a stub client in code from the core VLA in `@indra.ai/deva/package.json` and the VLA in this package's `package.json`, so no client file is needed. They cover:

- error builds as a Deva and waits offline before init
- error data has no placeholders left
- error comes online and walks to ready
- error agent matches the package
- error utils answer with trimmed text
- error_write saves a packet to the test database (MongoDB)
- a devacore:error event is written to the errors collection (MongoDB)
- onStop waits for a pending error_write before client.close
- onStop drains a write started by the devacore:error listener
- a failed pending error_write hard fails and does not block client.close
- error stops through the full chain
- error refuses to start with a bad agent VLA

## Files

| File | What it holds |
| --- | --- |
| `index.js` | The Error Deva. |
| `package.json` | Package info, the package VLA, and the agent and vars data under `data`. |
| `feature/methods.js` | Feature methods that the feature loader binds at runtime (empty for now). |
| `help/main.feecting` | The main help page and the license block. |
| `help/corpus.feecting` | The help corpus. |
| `index.test.js` | The tests. |
| `assets/` | The emoji, avatar, image and background images. |
| `LICENSE.md` | The license. |

Copyright ©2000-2026 Quinn Michaels; All rights reserved.  
Owner Signature Required For Lawful Use.  
Distributed under VLA:58358091578087161518 LICENSE.md  
Wednesday, December 2, 2026 - 11:34:23 AM PST
