## 0.3.0 (2026-12-25)

### Breaking Changes

- send messages anywhere with `bot` ([#129](https://github.com/harmoniajs/harmonia.js/pull/129)) ([`404b411`](https://github.com/harmoniajs/harmonia.js/commit/404b411d0a766e7d892e76bdd2cac86da6fa938d))
- create components by calling them ([#135](https://github.com/harmoniajs/harmonia.js/pull/135)) ([`4f7c067`](https://github.com/harmoniajs/harmonia.js/commit/4f7c0670a5273852d5bd4699a951b8e23ca4fb68))

### Features

- send views anywhere with `bot.mount()` ([#130](https://github.com/harmoniajs/harmonia.js/pull/130)) ([`ce410a1`](https://github.com/harmoniajs/harmonia.js/commit/ce410a15ea29f3facce4a6462ce32d0f65de238f))
- pass `env` to Solid's click handlers ([#133](https://github.com/harmoniajs/harmonia.js/pull/133)) ([`2cf1a8d`](https://github.com/harmoniajs/harmonia.js/commit/2cf1a8d6238548518df9cc00233724fdbbfc7e44))
- send views with `bot.dm()` ([#134](https://github.com/harmoniajs/harmonia.js/pull/134)) ([`b245025`](https://github.com/harmoniajs/harmonia.js/commit/b245025cd6bfcd9e9447285d7bf0d2773d6ab5c2))
- open a modal before a command or button runs ([#136](https://github.com/harmoniajs/harmonia.js/pull/136)) ([`f5a4b92`](https://github.com/harmoniajs/harmonia.js/commit/f5a4b9211eed845537b7258268b170a35daf456b))

## 0.2.0 (2026-12-25)

### Breaking Changes

- add scheduled tasks ([#108](https://github.com/harmoniajs/harmonia.js/pull/108)) ([`e5337a7`](https://github.com/harmoniajs/harmonia.js/commit/e5337a7181a0520de32421e0ba64f07e7525ae14))
- remove version from durable views ([#115](https://github.com/harmoniajs/harmonia.js/pull/115)) ([`d0cd054`](https://github.com/harmoniajs/harmonia.js/commit/d0cd054e75613cd67d51dfabb0d32b2ad2667e6f))
- rename the owned message to notYours ([#119](https://github.com/harmoniajs/harmonia.js/pull/119)) ([`086f94b`](https://github.com/harmoniajs/harmonia.js/commit/086f94beb0fbbc36fd1ab7eb05702e77a657770f))

### Features

- open modals from Solid buttons ([#122](https://github.com/harmoniajs/harmonia.js/pull/122)) ([`a076908`](https://github.com/harmoniajs/harmonia.js/commit/a076908629aacf24fddb52f221da8ba98671a37a))

## 0.1.4 (2026-12-24)

### Features

- let apps replace Harmonia's own messages ([#99](https://github.com/harmoniajs/harmonia.js/pull/99)) ([`691f37e`](https://github.com/harmoniajs/harmonia.js/commit/691f37e3e0339921a104760e903130429a29a63c))

## 0.1.3 (2026-12-24)

### Fixes

- count clicks from people who see an older message ([#89](https://github.com/harmoniajs/harmonia.js/pull/89)) ([`ce5ed11`](https://github.com/harmoniajs/harmonia.js/commit/ce5ed11cd7ff94fea91ba05843f8eb70f28a0231))

## 0.1.2 (2026-12-24)

### Features

- count every click on a control with an id ([#84](https://github.com/harmoniajs/harmonia.js/pull/84)) ([`7d18b80`](https://github.com/harmoniajs/harmonia.js/commit/7d18b8070ff2fcef4f0e990a3f9fedc51f1ba12a))
- set how long a durable view lasts ([#87](https://github.com/harmoniajs/harmonia.js/pull/87)) ([`c3cd784`](https://github.com/harmoniajs/harmonia.js/commit/c3cd78414ddd8cb1da2ce336e8de594beef1e114))

### Fixes

- show the newest state after a rush of clicks over HTTP ([#86](https://github.com/harmoniajs/harmonia.js/pull/86)) ([`431b357`](https://github.com/harmoniajs/harmonia.js/commit/431b3575f1f10d7f98a3420151f51df404a143bb))

## 0.1.1 (2026-12-24)

### Fixes

- publish with provenance ([#78](https://github.com/harmoniajs/harmonia.js/pull/78)) ([`addaba1`](https://github.com/harmoniajs/harmonia.js/commit/addaba1219c3c1b7799fc14c08c6d1cea1a35416))

## 0.1.0 (2026-12-24)

### Breaking Changes

- rebuild reactive views on Solid 2 ([#25](https://github.com/harmoniajs/harmonia.js/pull/25)) ([`242fb78`](https://github.com/harmoniajs/harmonia.js/commit/242fb785f91501c8a01f9c46c19116fb9ef60fda))
- serve components and Solid views over HTTP ([#26](https://github.com/harmoniajs/harmonia.js/pull/26)) ([`d9507fd`](https://github.com/harmoniajs/harmonia.js/commit/d9507fd399c722bc8239e55859b688efae063d29))
- support every modal field ([#38](https://github.com/harmoniajs/harmonia.js/pull/38)) ([`d6e0a8c`](https://github.com/harmoniajs/harmonia.js/commit/d6e0a8c5ec243286c4f6728b21829303a4b9045e))

### Features

- establish the Harmonia framework baseline ([`37ea099`](https://github.com/harmoniajs/harmonia.js/commit/37ea099e5c87f9a8d02952845f2e1c38eb955391))
- add persistent reactive Discord views ([#1](https://github.com/harmoniajs/harmonia.js/pull/1)) ([`3db758e`](https://github.com/harmoniajs/harmonia.js/commit/3db758ef73b565512accdf2f1238d310e625f8c2))
- make discord.js optional for HTTP apps ([#59](https://github.com/harmoniajs/harmonia.js/pull/59)) ([`7f51194`](https://github.com/harmoniajs/harmonia.js/commit/7f5119418d9e1d079b3d648ffeef37078eb98246))
- let running handlers finish before detaching ([#66](https://github.com/harmoniajs/harmonia.js/pull/66)) ([`9f41d9f`](https://github.com/harmoniajs/harmonia.js/commit/9f41d9fb26d27b9a72caff3692f463fd032c057e))

### Fixes

- preserve reply privacy and stabilize alpha releases ([#8](https://github.com/harmoniajs/harmonia.js/pull/8)) ([`7dc7411`](https://github.com/harmoniajs/harmonia.js/commit/7dc741185c98713127c949c4232d5db85c933b5d))
- import harmonia.js instead of bundling a copy ([#14](https://github.com/harmoniajs/harmonia.js/pull/14)) ([`eec95b1`](https://github.com/harmoniajs/harmonia.js/commit/eec95b16b24f08a4a14f19574db5688ca4006e64))
- inline Discord's enums, so bots load under Vitest ([#61](https://github.com/harmoniajs/harmonia.js/pull/61)) ([`068ba66`](https://github.com/harmoniajs/harmonia.js/commit/068ba6659c93327ed04bfc2ff2edcd497c922337))
- recover views from failures and changes elsewhere ([#64](https://github.com/harmoniajs/harmonia.js/pull/64)) ([`5dce6cc`](https://github.com/harmoniajs/harmonia.js/commit/5dce6cc4950b275d3a10e15b7854eec579947635))

## 0.1.0-alpha.4 (2026-12-24)

### Breaking Changes

- support every modal field ([#38](https://github.com/harmoniajs/harmonia.js/pull/38)) ([`d6e0a8c`](https://github.com/harmoniajs/harmonia.js/commit/d6e0a8c5ec243286c4f6728b21829303a4b9045e))

### Features

- make discord.js optional for HTTP apps ([#59](https://github.com/harmoniajs/harmonia.js/pull/59)) ([`7f51194`](https://github.com/harmoniajs/harmonia.js/commit/7f5119418d9e1d079b3d648ffeef37078eb98246))
- let running handlers finish before detaching ([#66](https://github.com/harmoniajs/harmonia.js/pull/66)) ([`9f41d9f`](https://github.com/harmoniajs/harmonia.js/commit/9f41d9fb26d27b9a72caff3692f463fd032c057e))

### Fixes

- inline Discord's enums, so bots load under Vitest ([#61](https://github.com/harmoniajs/harmonia.js/pull/61)) ([`068ba66`](https://github.com/harmoniajs/harmonia.js/commit/068ba6659c93327ed04bfc2ff2edcd497c922337))
- recover views from failures and changes elsewhere ([#64](https://github.com/harmoniajs/harmonia.js/pull/64)) ([`5dce6cc`](https://github.com/harmoniajs/harmonia.js/commit/5dce6cc4950b275d3a10e15b7854eec579947635))

## 0.1.0-alpha.3 (2026-12-21)

### Breaking Changes

- rebuild reactive views on Solid 2 ([#25](https://github.com/harmoniajs/harmonia.js/pull/25)) ([`242fb78`](https://github.com/harmoniajs/harmonia.js/commit/242fb785f91501c8a01f9c46c19116fb9ef60fda))
- serve components and Solid views over HTTP ([#26](https://github.com/harmoniajs/harmonia.js/pull/26)) ([`d9507fd`](https://github.com/harmoniajs/harmonia.js/commit/d9507fd399c722bc8239e55859b688efae063d29))

## 0.1.0-alpha.2 (2026-12-21)

### Fixes

- import harmonia.js instead of bundling a copy ([#14](https://github.com/harmoniajs/harmonia.js/pull/14)) ([`eec95b1`](https://github.com/harmoniajs/harmonia.js/commit/eec95b16b24f08a4a14f19574db5688ca4006e64))

## 0.1.0-alpha.1 (2026-12-21)

### Features

- establish the Harmonia framework baseline ([`37ea099`](https://github.com/harmoniajs/harmonia.js/commit/37ea099e5c87f9a8d02952845f2e1c38eb955391))
- add persistent reactive Discord views ([#1](https://github.com/harmoniajs/harmonia.js/pull/1)) ([`3db758e`](https://github.com/harmoniajs/harmonia.js/commit/3db758ef73b565512accdf2f1238d310e625f8c2))

### Fixes

- preserve reply privacy and stabilize alpha releases ([#8](https://github.com/harmoniajs/harmonia.js/pull/8)) ([`7dc7411`](https://github.com/harmoniajs/harmonia.js/commit/7dc741185c98713127c949c4232d5db85c933b5d))
