---
sidebar_position: 14
title: "WeCom (Enterprise WeChat)"
description: "WeCom moved out of Reign core into the wecom Reign Labs plugin"
---

# WeCom (Enterprise WeChat)

:::warning Reign Labs plugin
WeCom is now a Reign Labs plugin: built by Rook, not supported, and likely not maintained going forward. Fixes from the community are welcome.
:::

The [WeCom](https://work.weixin.qq.com/) (Enterprise WeChat) gateway platform is no longer part of Reign core. It ships as the `wecom` Reign Labs plugin in [NousResearch/hermes-labs-plugins](https://github.com/NousResearch/hermes-labs-plugins/tree/main/wecom), which carries the full setup guide. The same plugin serves both WeCom modes: the AI Bot WebSocket gateway (this page) and the [self-built app callback](wecom-callback.md).

## Install

```bash
reign plugins install wecom
```

Answer yes when it asks to enable the plugin (or add `--enable`). Plugins are installed per profile; use `reign -p <profile> plugins install wecom` for another profile. Restart the gateway afterwards so it serves the platform.

Every name stays the same: the `WECOM_*` environment variables (`WECOM_BOT_ID`, `WECOM_SECRET`, `WECOM_WEBSOCKET_URL`, `WECOM_ALLOWED_USERS`, `WECOM_HOME_CHANNEL`, `WECOM_DM_POLICY`, `WECOM_GROUP_POLICY`, ...), the `platforms.wecom` block in `config.yaml` (`extra.bot_id`, `extra.secret`, `dm_policy`, `group_policy`, `allow_from`, `groups`, ...) and the `reign-wecom` toolset name.

:::info Upgrading from a release that bundled WeCom
Nothing to do for a profile whose `config.yaml` is from before the move. Every such profile that was already using WeCom (`WECOM_BOT_ID` plus `WECOM_SECRET` in its `.env`, or `platforms.wecom.extra.bot_id` in `config.yaml`) gets the plugin installed automatically from the catalog by `reign update`, or the first time the profile starts (agent or gateway start; this honours `security.allow_lazy_installs`). A failed attempt is retried with a backoff; `reign update` always retries. This happens once per profile: if you later remove the plugin (`reign plugins remove wecom`), it stays removed.

A profile that sets WeCom up after upgrading (credentials, or only `enabled: true`) gets nothing installed: Reign Labs code is installed only when you ask, so the agent and gateway print one line naming `reign plugins install wecom`. Run it, and answer yes when it asks to enable the plugin (the default is no; `reign plugins enable wecom` turns it on later). The dashboard and Desktop Channels pages do not offer Reign Labs platforms in their list of platforms to add, but once the plugin is enabled and loaded WeCom appears there and is configured like any other channel.

"From before the move" means the profile's `config.yaml` carries a schema stamp below 55 (`_config_version`), or recorded WeCom use when it reached 55. A profile with WeCom settings only in `.env` and no stamped `config.yaml` looks exactly like a new setup, so it is told the command instead: if you ran WeCom that way before upgrading, run `reign plugins install wecom` once.
:::
