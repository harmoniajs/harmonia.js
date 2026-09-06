# harmonia.js

A typed Discord.js framework for commands, components, guards, persisted interaction state, and plain-object UI composition.

This package is under active development.

## State stores

`StateStore.take()` is an atomic destructive read. A successful take can still be lost if a remote
store executes it and the connection fails before delivering the response; it is an at-most-once
primitive, not a durable job claim.

The memory store prunes expired entries on access and during later writes, and coordinates only
within one JavaScript process. The Redis store uses native `GETDEL` and requires Redis 6.2+, Valkey,
or a compatible service. Its client shape directly matches Bun's `RedisClient` and positional
ioredis-style commands: lowercase `getdel()` and `set(key, value, "PX", milliseconds)`. Node-redis
and Upstash use different method or option shapes and need a thin adapter. Redis credentials need
`GET`, `SET`, `DEL`, and `GETDEL`; scripting permission is not required.

The file store uses `node:sqlite` in Bun and Node 24.15 or newer. It opens and owns an independent
SQLite database configured with `createFileStore({ file: "./data/harmonia.sqlite" })`, creates its
schema, enables WAL mode, and consumes state with `DELETE ... RETURNING`. Call `close()` during
application shutdown. Expired rows remain hidden and are pruned during writes. The database must be
on a local filesystem that supports SQLite WAL sidecar files. Lock contention rejects immediately by
default; set `busyTimeoutMs` to opt into a synchronous lock wait that blocks the JavaScript thread.

The Memcached store accepts a normalized promise client exposing `gets`, `set`, `cas`, and `delete`.
CAS replaces a value with a short-lived consumed marker before deletion, so only one caller receives
it. Memcached TTLs have one-second precision, values may be evicted, and lifetimes beyond 30 days use
absolute Unix timestamps as required by the Memcached protocol.
