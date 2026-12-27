## 0.3.3 (2026-12-27)

### Fixes

- keep the types of options without `choices` ([#150](https://github.com/harmoniajs/harmonia.js/pull/150)) ([`6c724ad`](https://github.com/harmoniajs/harmonia.js/commit/6c724addce6e52e043c3c3760356fc61d893522a))

## 0.3.2 (2026-12-27)

### Features

- set `install` and `contexts` for a whole Gateway app ([#145](https://github.com/harmoniajs/harmonia.js/pull/145)) ([`b31bd2f`](https://github.com/harmoniajs/harmonia.js/commit/b31bd2f9f68c3f5113ad8ea690cd4b045a2af192))
- type options by their `choices` ([#146](https://github.com/harmoniajs/harmonia.js/pull/146)) ([`d585851`](https://github.com/harmoniajs/harmonia.js/commit/d5858510f548945ae79490c82ca3f4e8e75853f9))

### Fixes

- publish commands with `install` to one server ([#144](https://github.com/harmoniajs/harmonia.js/pull/144)) ([`fa92dad`](https://github.com/harmoniajs/harmonia.js/commit/fa92dadeac8e031850ef08ce53149a8ebb1c7775))

## 0.3.1 (2026-12-26)

### Features

- handle Discord webhook events ([#138](https://github.com/harmoniajs/harmonia.js/pull/138)) ([`130adf6`](https://github.com/harmoniajs/harmonia.js/commit/130adf6f8085255f8027ada5c36eabb3dfc2741d))
- acknowledge webhook events early with `ack()` ([#141](https://github.com/harmoniajs/harmonia.js/pull/141)) ([`4e26f1b`](https://github.com/harmoniajs/harmonia.js/commit/4e26f1b80de0416f220772b480a1db5e2ac41566))
- handle Discord.js events with `event()` ([#143](https://github.com/harmoniajs/harmonia.js/pull/143)) ([`743566f`](https://github.com/harmoniajs/harmonia.js/commit/743566fe1bc91c9250c2a847c6791a16b9b437ff))

## 0.3.0 (2026-12-25)

### Breaking Changes

- send messages anywhere with `bot` ([#129](https://github.com/harmoniajs/harmonia.js/pull/129)) ([`404b411`](https://github.com/harmoniajs/harmonia.js/commit/404b411d0a766e7d892e76bdd2cac86da6fa938d))
- create components by calling them ([#135](https://github.com/harmoniajs/harmonia.js/pull/135)) ([`4f7c067`](https://github.com/harmoniajs/harmonia.js/commit/4f7c0670a5273852d5bd4699a951b8e23ca4fb68))

### Features

- use all of Discord's API in handlers and tasks ([#128](https://github.com/harmoniajs/harmonia.js/pull/128)) ([`bbbb0fd`](https://github.com/harmoniajs/harmonia.js/commit/bbbb0fd4c79ccfaa84466df6371fa127de9f2ef9))
- send views anywhere with `bot.mount()` ([#130](https://github.com/harmoniajs/harmonia.js/pull/130)) ([`ce410a1`](https://github.com/harmoniajs/harmonia.js/commit/ce410a15ea29f3facce4a6462ce32d0f65de238f))
- put buttons on messages from HTTP tasks ([#132](https://github.com/harmoniajs/harmonia.js/pull/132)) ([`3a60a15`](https://github.com/harmoniajs/harmonia.js/commit/3a60a15fc97eb9dee0a2e0e40e607e4ed5d414dc))
- pass `env` to Solid's click handlers ([#133](https://github.com/harmoniajs/harmonia.js/pull/133)) ([`2cf1a8d`](https://github.com/harmoniajs/harmonia.js/commit/2cf1a8d6238548518df9cc00233724fdbbfc7e44))
- send views with `bot.dm()` ([#134](https://github.com/harmoniajs/harmonia.js/pull/134)) ([`b245025`](https://github.com/harmoniajs/harmonia.js/commit/b245025cd6bfcd9e9447285d7bf0d2773d6ab5c2))
- open a modal before a command or button runs ([#136](https://github.com/harmoniajs/harmonia.js/pull/136)) ([`f5a4b92`](https://github.com/harmoniajs/harmonia.js/commit/f5a4b9211eed845537b7258268b170a35daf456b))

## 0.2.0 (2026-12-25)

### Breaking Changes

- add scheduled tasks ([#108](https://github.com/harmoniajs/harmonia.js/pull/108)) ([`e5337a7`](https://github.com/harmoniajs/harmonia.js/commit/e5337a7181a0520de32421e0ba64f07e7525ae14))
- rename the owned message to notYours ([#119](https://github.com/harmoniajs/harmonia.js/pull/119)) ([`086f94b`](https://github.com/harmoniajs/harmonia.js/commit/086f94beb0fbbc36fd1ab7eb05702e77a657770f))

### Features

- delete a public deferral before a private reply ([#109](https://github.com/harmoniajs/harmonia.js/pull/109)) ([`6bc8fd8`](https://github.com/harmoniajs/harmonia.js/commit/6bc8fd861893cbc071182402e44f422fcb0e949b))
- add send() to handlers and edit() to tasks ([#110](https://github.com/harmoniajs/harmonia.js/pull/110)) ([`9259fab`](https://github.com/harmoniajs/harmonia.js/commit/9259fab9ce4ab2007d25d0f7613b8f602119d19d))
- translate replies, commands and modals ([#118](https://github.com/harmoniajs/harmonia.js/pull/118)) ([`98052ab`](https://github.com/harmoniajs/harmonia.js/commit/98052aba514d727034ad300ed65be7a088b672db))
- run a task again after a crash ([#121](https://github.com/harmoniajs/harmonia.js/pull/121)) ([`dda56a0`](https://github.com/harmoniajs/harmonia.js/commit/dda56a0a615876181363653cbd227aa3c5d85d20))
- open modals from Solid buttons ([#122](https://github.com/harmoniajs/harmonia.js/pull/122)) ([`a076908`](https://github.com/harmoniajs/harmonia.js/commit/a076908629aacf24fddb52f221da8ba98671a37a))
- send messages from tasks ([#123](https://github.com/harmoniajs/harmonia.js/pull/123)) ([`b812041`](https://github.com/harmoniajs/harmonia.js/commit/b812041b19332741c57a3aa7b63c23cca4e02f40))

### Fixes

- don't look up a view's message after sending it ([#111](https://github.com/harmoniajs/harmonia.js/pull/111)) ([`95dbdfb`](https://github.com/harmoniajs/harmonia.js/commit/95dbdfbd8feb77d7667617a386bb5f7382e6a407))
- keep error messages in Cloudflare's logs ([#113](https://github.com/harmoniajs/harmonia.js/pull/113)) ([`23ca3aa`](https://github.com/harmoniajs/harmonia.js/commit/23ca3aa50ec5b1b8f63a3a58c0b004f646c2e4b0))
- point type errors at the actual mistake ([#125](https://github.com/harmoniajs/harmonia.js/pull/125)) ([`d6e2c34`](https://github.com/harmoniajs/harmonia.js/commit/d6e2c341bd58ed7928b17dd7159c0f4c7b886427))

## 0.1.4 (2026-12-24)

### Features

- grey out the buttons of idle lists ([#104](https://github.com/harmoniajs/harmonia.js/pull/104)) ([`8f98393`](https://github.com/harmoniajs/harmonia.js/commit/8f98393d8fe5d58d2c7667f62f2fa254ff027061))

### Fixes

- say which testBot method a command needs ([#105](https://github.com/harmoniajs/harmonia.js/pull/105)) ([`3b2f324`](https://github.com/harmoniajs/harmonia.js/commit/3b2f32410f51bd1cb48367ed7101257b0c42520e))

## 0.1.3 (2026-12-24)

### Features

- start a bot with bun create harmonia.js ([#92](https://github.com/harmoniajs/harmonia.js/pull/92)) ([`d435ef0`](https://github.com/harmoniajs/harmonia.js/commit/d435ef07334d0e73a8307a8ab6f8221cac3cd411))
- click buttons on any message in testBot ([#96](https://github.com/harmoniajs/harmonia.js/pull/96)) ([`89c9107`](https://github.com/harmoniajs/harmonia.js/commit/89c91071dfcab9b235b2260a4dda13abc9b8c6f5))
- add cooldowns ([#97](https://github.com/harmoniajs/harmonia.js/pull/97)) ([`df62753`](https://github.com/harmoniajs/harmonia.js/commit/df627538962b3ac0cd2d510bffd43e6b8319cb75))
- let apps replace Harmonia's own messages ([#99](https://github.com/harmoniajs/harmonia.js/pull/99)) ([`691f37e`](https://github.com/harmoniajs/harmonia.js/commit/691f37e3e0339921a104760e903130429a29a63c))
- add pagination ([#100](https://github.com/harmoniajs/harmonia.js/pull/100)) ([`1a986dc`](https://github.com/harmoniajs/harmonia.js/commit/1a986dc8b69bb3b0566095523f703739a776938a))
- let modals edit their message on Discord.js ([#101](https://github.com/harmoniajs/harmonia.js/pull/101)) ([`1637cef`](https://github.com/harmoniajs/harmonia.js/commit/1637ceff48c4d1127c050b296bbe5afa90b4c346))
- jump to a page ([#102](https://github.com/harmoniajs/harmonia.js/pull/102)) ([`ab0da8a`](https://github.com/harmoniajs/harmonia.js/commit/ab0da8a3d68aece9c268234666beb409077bf9c8))

## 0.1.2 (2026-12-24)

### Fixes

- show the newest state after a rush of clicks over HTTP ([#86](https://github.com/harmoniajs/harmonia.js/pull/86)) ([`431b357`](https://github.com/harmoniajs/harmonia.js/commit/431b3575f1f10d7f98a3420151f51df404a143bb))

## 0.1.1 (2026-12-24)

### Fixes

- publish with provenance ([#78](https://github.com/harmoniajs/harmonia.js/pull/78)) ([`addaba1`](https://github.com/harmoniajs/harmonia.js/commit/addaba1219c3c1b7799fc14c08c6d1cea1a35416))

## 0.1.0 (2026-12-24)

### Breaking Changes

- define commands with factories and guards ([#17](https://github.com/harmoniajs/harmonia.js/pull/17)) ([`88a4742`](https://github.com/harmoniajs/harmonia.js/commit/88a4742cc59725a76354df790b7ca31d200dc1ff))
- move the ui helpers to harmonia.js/ui ([#24](https://github.com/harmoniajs/harmonia.js/pull/24)) ([`3a5ef54`](https://github.com/harmoniajs/harmonia.js/commit/3a5ef54d8837280ddee6cb7809491b1e0f48ae02))
- rebuild reactive views on Solid 2 ([#25](https://github.com/harmoniajs/harmonia.js/pull/25)) ([`242fb78`](https://github.com/harmoniajs/harmonia.js/commit/242fb785f91501c8a01f9c46c19116fb9ef60fda))
- serve components and Solid views over HTTP ([#26](https://github.com/harmoniajs/harmonia.js/pull/26)) ([`d9507fd`](https://github.com/harmoniajs/harmonia.js/commit/d9507fd399c722bc8239e55859b688efae063d29))
- add typed options and subcommands ([#29](https://github.com/harmoniajs/harmonia.js/pull/29)) ([`6e1aabb`](https://github.com/harmoniajs/harmonia.js/commit/6e1aabb4d2ba5105a92845f5fb53b51383f73c39))
- require a reply from every command ([#35](https://github.com/harmoniajs/harmonia.js/pull/35)) ([`28e7ebb`](https://github.com/harmoniajs/harmonia.js/commit/28e7ebb58285e0af14e1b667920bf07313716652))
- support every modal field ([#38](https://github.com/harmoniajs/harmonia.js/pull/38)) ([`d6e0a8c`](https://github.com/harmoniajs/harmonia.js/commit/d6e0a8c5ec243286c4f6728b21829303a4b9045e))
- let modules and the app reply to errors ([#44](https://github.com/harmoniajs/harmonia.js/pull/44)) ([`c2a67f5`](https://github.com/harmoniajs/harmonia.js/commit/c2a67f5f129ff7333a9d1388a6d2b79721dfe688))
- support guards on the whole app ([#47](https://github.com/harmoniajs/harmonia.js/pull/47)) ([`f7db215`](https://github.com/harmoniajs/harmonia.js/commit/f7db215d8477da3c88947b6ca43f858565d1ac5f))
- pass guard values to run as guards ([#48](https://github.com/harmoniajs/harmonia.js/pull/48)) ([`17d583f`](https://github.com/harmoniajs/harmonia.js/commit/17d583f78ef8cbc14bcdb314d6f35e41d089a25b))
- give handlers log and module ([#50](https://github.com/harmoniajs/harmonia.js/pull/50)) ([`68a8ae1`](https://github.com/harmoniajs/harmonia.js/commit/68a8ae1ce8f66104dd4bdf866444ec2f858e3873))
- set install and contexts by name ([#52](https://github.com/harmoniajs/harmonia.js/pull/52)) ([`cee217a`](https://github.com/harmoniajs/harmonia.js/commit/cee217ae1c4fcbd444df0143294851c65a1efb48))
- defer after guards ([#53](https://github.com/harmoniajs/harmonia.js/pull/53)) ([`214206c`](https://github.com/harmoniajs/harmonia.js/commit/214206c5a4cfd646fc2bf7b3d118d2c6a0646753))
- deploy commands without discord.js ([#57](https://github.com/harmoniajs/harmonia.js/pull/57)) ([`2e2b2be`](https://github.com/harmoniajs/harmonia.js/commit/2e2b2bedc7abf9e1e7c3b2ca6bb763b4a76fcb6f))

### Features

- establish the Harmonia framework baseline ([`37ea099`](https://github.com/harmoniajs/harmonia.js/commit/37ea099e5c87f9a8d02952845f2e1c38eb955391))
- support Discord application commands over HTTP ([#6](https://github.com/harmoniajs/harmonia.js/pull/6)) ([`e9611db`](https://github.com/harmoniajs/harmonia.js/commit/e9611db88793b7831141cdc999aa8ae6682e849d))
- reply with Components V2 messages ([#13](https://github.com/harmoniajs/harmonia.js/pull/13)) ([`31f8740`](https://github.com/harmoniajs/harmonia.js/commit/31f8740913d59ad97068a2fefc4c6fe9bc955756))
- make container options optional and add media helpers ([#18](https://github.com/harmoniajs/harmonia.js/pull/18)) ([`4798db9`](https://github.com/harmoniajs/harmonia.js/commit/4798db9dc2ea42c5766f9641cfbf9e1ed090b730))
- log errors that an onError replied to ([#43](https://github.com/harmoniajs/harmonia.js/pull/43)) ([`7485008`](https://github.com/harmoniajs/harmonia.js/commit/74850080b6782f91b4b2c496fe6738ff9c44c082))
- add permissions and translations to commands ([#51](https://github.com/harmoniajs/harmonia.js/pull/51)) ([`f69e73e`](https://github.com/harmoniajs/harmonia.js/commit/f69e73ea0a3037f6b8ab6aea55ca606aa3bda2a1))
- split long deferred replies on the Gateway ([#55](https://github.com/harmoniajs/harmonia.js/pull/55)) ([`8d863f2`](https://github.com/harmoniajs/harmonia.js/commit/8d863f26401217bd12a43032f3cedfb1b97782ad))
- make discord.js optional for HTTP apps ([#59](https://github.com/harmoniajs/harmonia.js/pull/59)) ([`7f51194`](https://github.com/harmoniajs/harmonia.js/commit/7f5119418d9e1d079b3d648ffeef37078eb98246))
- add harmonia.js/enums ([#63](https://github.com/harmoniajs/harmonia.js/pull/63)) ([`0b1ea3b`](https://github.com/harmoniajs/harmonia.js/commit/0b1ea3bca309ff2f76432c2f88fc31747b948869))
- let running handlers finish before detaching ([#66](https://github.com/harmoniajs/harmonia.js/pull/66)) ([`9f41d9f`](https://github.com/harmoniajs/harmonia.js/commit/9f41d9fb26d27b9a72caff3692f463fd032c057e))
- tell people when a button isn't theirs ([#67](https://github.com/harmoniajs/harmonia.js/pull/67)) ([`715d427`](https://github.com/harmoniajs/harmonia.js/commit/715d427476dcc145794fa911e849eca637cf8304))
- add testBot for testing commands ([#68](https://github.com/harmoniajs/harmonia.js/pull/68)) ([`a6a23e1`](https://github.com/harmoniajs/harmonia.js/commit/a6a23e1ce49dd904243a90748822f09da95d0103))

### Fixes

- preserve reply privacy and stabilize alpha releases ([#8](https://github.com/harmoniajs/harmonia.js/pull/8)) ([`7dc7411`](https://github.com/harmoniajs/harmonia.js/commit/7dc741185c98713127c949c4232d5db85c933b5d))
- clear content and embeds on Components V2 updates ([#20](https://github.com/harmoniajs/harmonia.js/pull/20)) ([`2a6d89a`](https://github.com/harmoniajs/harmonia.js/commit/2a6d89ad0fd4356ff3fb51893f5137851be24d56))
- send every reply of a private command privately ([#34](https://github.com/harmoniajs/harmonia.js/pull/34)) ([`bc1d27f`](https://github.com/harmoniajs/harmonia.js/commit/bc1d27f1441a772fef6fdbf627a07f49eb9eb358))
- send store failures to the app's onError ([#40](https://github.com/harmoniajs/harmonia.js/pull/40)) ([`d9fa311`](https://github.com/harmoniajs/harmonia.js/commit/d9fa3117e444cf9814c639d7e3a67bb681f43a0b))
- print the error in the default log ([#41](https://github.com/harmoniajs/harmonia.js/pull/41)) ([`ee43c9f`](https://github.com/harmoniajs/harmonia.js/commit/ee43c9fd78c82de285c1c171ceb995ee67db77a7))
- try again when Discord can't take a reply ([#45](https://github.com/harmoniajs/harmonia.js/pull/45)) ([`944549a`](https://github.com/harmoniajs/harmonia.js/commit/944549a7aceb53dac6bfbc9d28748bc232fa15b7))
- treat state that no longer fits as unavailable ([#46](https://github.com/harmoniajs/harmonia.js/pull/46)) ([`1fb0626`](https://github.com/harmoniajs/harmonia.js/commit/1fb0626b1f1114e25138b937325a3fe6b5ca8750))
- say "Something went wrong." like the Gateway ([#54](https://github.com/harmoniajs/harmonia.js/pull/54)) ([`5c8c073`](https://github.com/harmoniajs/harmonia.js/commit/5c8c0730936ce38741cc932f73c1fee3bb9cbef7))
- replace a public deferral with the error message ([#56](https://github.com/harmoniajs/harmonia.js/pull/56)) ([`b004a2e`](https://github.com/harmoniajs/harmonia.js/commit/b004a2ea114fd30050f4a20ae4aadae764ca763b))
- show docs for modal fields in editors ([#58](https://github.com/harmoniajs/harmonia.js/pull/58)) ([`71913bc`](https://github.com/harmoniajs/harmonia.js/commit/71913bcfc2cf6790129c3b847f66f5ab42d02ed2))
- inline Discord's enums, so bots load under Vitest ([#61](https://github.com/harmoniajs/harmonia.js/pull/61)) ([`068ba66`](https://github.com/harmoniajs/harmonia.js/commit/068ba6659c93327ed04bfc2ff2edcd497c922337))
- recover views from failures and changes elsewhere ([#64](https://github.com/harmoniajs/harmonia.js/pull/64)) ([`5dce6cc`](https://github.com/harmoniajs/harmonia.js/commit/5dce6cc4950b275d3a10e15b7854eec579947635))

## 0.1.0-alpha.5 (2026-12-24)

### Breaking Changes

- add typed options and subcommands ([#29](https://github.com/harmoniajs/harmonia.js/pull/29)) ([`6e1aabb`](https://github.com/harmoniajs/harmonia.js/commit/6e1aabb4d2ba5105a92845f5fb53b51383f73c39))
- require a reply from every command ([#35](https://github.com/harmoniajs/harmonia.js/pull/35)) ([`28e7ebb`](https://github.com/harmoniajs/harmonia.js/commit/28e7ebb58285e0af14e1b667920bf07313716652))
- support every modal field ([#38](https://github.com/harmoniajs/harmonia.js/pull/38)) ([`d6e0a8c`](https://github.com/harmoniajs/harmonia.js/commit/d6e0a8c5ec243286c4f6728b21829303a4b9045e))
- let modules and the app reply to errors ([#44](https://github.com/harmoniajs/harmonia.js/pull/44)) ([`c2a67f5`](https://github.com/harmoniajs/harmonia.js/commit/c2a67f5f129ff7333a9d1388a6d2b79721dfe688))
- support guards on the whole app ([#47](https://github.com/harmoniajs/harmonia.js/pull/47)) ([`f7db215`](https://github.com/harmoniajs/harmonia.js/commit/f7db215d8477da3c88947b6ca43f858565d1ac5f))
- pass guard values to run as guards ([#48](https://github.com/harmoniajs/harmonia.js/pull/48)) ([`17d583f`](https://github.com/harmoniajs/harmonia.js/commit/17d583f78ef8cbc14bcdb314d6f35e41d089a25b))
- give handlers log and module ([#50](https://github.com/harmoniajs/harmonia.js/pull/50)) ([`68a8ae1`](https://github.com/harmoniajs/harmonia.js/commit/68a8ae1ce8f66104dd4bdf866444ec2f858e3873))
- set install and contexts by name ([#52](https://github.com/harmoniajs/harmonia.js/pull/52)) ([`cee217a`](https://github.com/harmoniajs/harmonia.js/commit/cee217ae1c4fcbd444df0143294851c65a1efb48))
- defer after guards ([#53](https://github.com/harmoniajs/harmonia.js/pull/53)) ([`214206c`](https://github.com/harmoniajs/harmonia.js/commit/214206c5a4cfd646fc2bf7b3d118d2c6a0646753))
- deploy commands without discord.js ([#57](https://github.com/harmoniajs/harmonia.js/pull/57)) ([`2e2b2be`](https://github.com/harmoniajs/harmonia.js/commit/2e2b2bedc7abf9e1e7c3b2ca6bb763b4a76fcb6f))

### Features

- log errors that an onError replied to ([#43](https://github.com/harmoniajs/harmonia.js/pull/43)) ([`7485008`](https://github.com/harmoniajs/harmonia.js/commit/74850080b6782f91b4b2c496fe6738ff9c44c082))
- add permissions and translations to commands ([#51](https://github.com/harmoniajs/harmonia.js/pull/51)) ([`f69e73e`](https://github.com/harmoniajs/harmonia.js/commit/f69e73ea0a3037f6b8ab6aea55ca606aa3bda2a1))
- split long deferred replies on the Gateway ([#55](https://github.com/harmoniajs/harmonia.js/pull/55)) ([`8d863f2`](https://github.com/harmoniajs/harmonia.js/commit/8d863f26401217bd12a43032f3cedfb1b97782ad))
- make discord.js optional for HTTP apps ([#59](https://github.com/harmoniajs/harmonia.js/pull/59)) ([`7f51194`](https://github.com/harmoniajs/harmonia.js/commit/7f5119418d9e1d079b3d648ffeef37078eb98246))
- add harmonia.js/enums ([#63](https://github.com/harmoniajs/harmonia.js/pull/63)) ([`0b1ea3b`](https://github.com/harmoniajs/harmonia.js/commit/0b1ea3bca309ff2f76432c2f88fc31747b948869))
- let running handlers finish before detaching ([#66](https://github.com/harmoniajs/harmonia.js/pull/66)) ([`9f41d9f`](https://github.com/harmoniajs/harmonia.js/commit/9f41d9fb26d27b9a72caff3692f463fd032c057e))
- tell people when a button isn't theirs ([#67](https://github.com/harmoniajs/harmonia.js/pull/67)) ([`715d427`](https://github.com/harmoniajs/harmonia.js/commit/715d427476dcc145794fa911e849eca637cf8304))
- add testBot for testing commands ([#68](https://github.com/harmoniajs/harmonia.js/pull/68)) ([`a6a23e1`](https://github.com/harmoniajs/harmonia.js/commit/a6a23e1ce49dd904243a90748822f09da95d0103))

### Fixes

- send every reply of a private command privately ([#34](https://github.com/harmoniajs/harmonia.js/pull/34)) ([`bc1d27f`](https://github.com/harmoniajs/harmonia.js/commit/bc1d27f1441a772fef6fdbf627a07f49eb9eb358))
- send store failures to the app's onError ([#40](https://github.com/harmoniajs/harmonia.js/pull/40)) ([`d9fa311`](https://github.com/harmoniajs/harmonia.js/commit/d9fa3117e444cf9814c639d7e3a67bb681f43a0b))
- print the error in the default log ([#41](https://github.com/harmoniajs/harmonia.js/pull/41)) ([`ee43c9f`](https://github.com/harmoniajs/harmonia.js/commit/ee43c9fd78c82de285c1c171ceb995ee67db77a7))
- try again when Discord can't take a reply ([#45](https://github.com/harmoniajs/harmonia.js/pull/45)) ([`944549a`](https://github.com/harmoniajs/harmonia.js/commit/944549a7aceb53dac6bfbc9d28748bc232fa15b7))
- treat state that no longer fits as unavailable ([#46](https://github.com/harmoniajs/harmonia.js/pull/46)) ([`1fb0626`](https://github.com/harmoniajs/harmonia.js/commit/1fb0626b1f1114e25138b937325a3fe6b5ca8750))
- say "Something went wrong." like the Gateway ([#54](https://github.com/harmoniajs/harmonia.js/pull/54)) ([`5c8c073`](https://github.com/harmoniajs/harmonia.js/commit/5c8c0730936ce38741cc932f73c1fee3bb9cbef7))
- replace a public deferral with the error message ([#56](https://github.com/harmoniajs/harmonia.js/pull/56)) ([`b004a2e`](https://github.com/harmoniajs/harmonia.js/commit/b004a2ea114fd30050f4a20ae4aadae764ca763b))
- show docs for modal fields in editors ([#58](https://github.com/harmoniajs/harmonia.js/pull/58)) ([`71913bc`](https://github.com/harmoniajs/harmonia.js/commit/71913bcfc2cf6790129c3b847f66f5ab42d02ed2))
- inline Discord's enums, so bots load under Vitest ([#61](https://github.com/harmoniajs/harmonia.js/pull/61)) ([`068ba66`](https://github.com/harmoniajs/harmonia.js/commit/068ba6659c93327ed04bfc2ff2edcd497c922337))
- recover views from failures and changes elsewhere ([#64](https://github.com/harmoniajs/harmonia.js/pull/64)) ([`5dce6cc`](https://github.com/harmoniajs/harmonia.js/commit/5dce6cc4950b275d3a10e15b7854eec579947635))

## 0.1.0-alpha.4 (2026-12-21)

### Breaking Changes

- move the ui helpers to harmonia.js/ui ([#24](https://github.com/harmoniajs/harmonia.js/pull/24)) ([`3a5ef54`](https://github.com/harmoniajs/harmonia.js/commit/3a5ef54d8837280ddee6cb7809491b1e0f48ae02))
- rebuild reactive views on Solid 2 ([#25](https://github.com/harmoniajs/harmonia.js/pull/25)) ([`242fb78`](https://github.com/harmoniajs/harmonia.js/commit/242fb785f91501c8a01f9c46c19116fb9ef60fda))
- serve components and Solid views over HTTP ([#26](https://github.com/harmoniajs/harmonia.js/pull/26)) ([`d9507fd`](https://github.com/harmoniajs/harmonia.js/commit/d9507fd399c722bc8239e55859b688efae063d29))

### Fixes

- clear content and embeds on Components V2 updates ([#20](https://github.com/harmoniajs/harmonia.js/pull/20)) ([`2a6d89a`](https://github.com/harmoniajs/harmonia.js/commit/2a6d89ad0fd4356ff3fb51893f5137851be24d56))

## 0.1.0-alpha.3 (2026-12-21)

### Breaking Changes

- define commands with factories and guards ([#17](https://github.com/harmoniajs/harmonia.js/pull/17)) ([`88a4742`](https://github.com/harmoniajs/harmonia.js/commit/88a4742cc59725a76354df790b7ca31d200dc1ff))

### Features

- make container options optional and add media helpers ([#18](https://github.com/harmoniajs/harmonia.js/pull/18)) ([`4798db9`](https://github.com/harmoniajs/harmonia.js/commit/4798db9dc2ea42c5766f9641cfbf9e1ed090b730))

## 0.1.0-alpha.2 (2026-12-21)

### Features

- reply with Components V2 messages ([#13](https://github.com/harmoniajs/harmonia.js/pull/13)) ([`31f8740`](https://github.com/harmoniajs/harmonia.js/commit/31f8740913d59ad97068a2fefc4c6fe9bc955756))

## 0.1.0-alpha.1 (2026-12-21)

### Features

- establish the Harmonia framework baseline ([`37ea099`](https://github.com/harmoniajs/harmonia.js/commit/37ea099e5c87f9a8d02952845f2e1c38eb955391))
- support Discord application commands over HTTP ([#6](https://github.com/harmoniajs/harmonia.js/pull/6)) ([`e9611db`](https://github.com/harmoniajs/harmonia.js/commit/e9611db88793b7831141cdc999aa8ae6682e849d))

### Fixes

- preserve reply privacy and stabilize alpha releases ([#8](https://github.com/harmoniajs/harmonia.js/pull/8)) ([`7dc7411`](https://github.com/harmoniajs/harmonia.js/commit/7dc741185c98713127c949c4232d5db85c933b5d))
