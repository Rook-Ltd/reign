---
sidebar_position: 14
title: "WeCom (Enterprise WeChat)"
description: "WeCom moved out of Reign core into the wecom Reign Labs plugin"
---

# WeCom (Enterprise WeChat)

:::warning[Reign Labs plugin]
WeCom is now a Reign Labs plugin: built by Rook, not supported, and likely not maintained going forward. Fixes from the community are welcome.
:::

The [WeCom](https://work.weixin.qq.com/) (Enterprise WeChat) gateway platform is no longer part of Reign core. It ships as the `wecom` Reign Labs plugin in [NousResearch/hermes-labs-plugins](https://github.com/NousResearch/hermes-labs-plugins/tree/main/wecom), which carries the full setup guide. The same plugin serves both WeCom modes: the AI Bot WebSocket gateway (this page) and the [self-built app callback](wecom-callback.md).

## Install

```bash
reign plugins install wecom
```

Answer yes when it asks to enable the plugin (or add `--enable`). Plugins are installed per agent; use `reign -p <profile> plugins install wecom` for another agent. Restart the gateway afterwards so it serves the platform.

Every name stays the same: the `WECOM_*` environment variables (`WECOM_BOT_ID`, `WECOM_SECRET`, `WECOM_WEBSOCKET_URL`, `WECOM_ALLOWED_USERS`, `WECOM_HOME_CHANNEL`, `WECOM_DM_POLICY`, `WECOM_GROUP_POLICY`, ...), the `platforms.wecom` block in `config.yaml` (`extra.bot_id`, `extra.secret`, `dm_policy`, `group_policy`, `allow_from`, `groups`, ...) and the `reign-wecom` toolset name.

:::info[Upgrading from a release that bundled WeCom]
Nothing to do for an agent whose `config.yaml` is from before the move. Every such agent that was already using WeCom (`WECOM_BOT_ID` plus `WECOM_SECRET` in its `.env`, or `platforms.wecom.extra.bot_id` in `config.yaml`) gets the plugin installed automatically from the catalog by `reign update`, or the first time the agent runs (CLI or gateway start; this honours `security.allow_lazy_installs`). A failed attempt is retried with a backoff; `reign update` always retries. This happens once per agent: if you later remove the plugin (`reign plugins remove wecom`), it stays removed.

An agent that sets WeCom up after upgrading (credentials, or only `enabled: true`) gets nothing installed: Reign Labs code is installed only when you ask, so the agent and gateway print one line naming `reign plugins install wecom`. Run it, and answer yes when it asks to enable the plugin (the default is no; `reign plugins enable wecom` turns it on later). The dashboard and Desktop Channels pages do not offer Reign Labs platforms in their list of platforms to add, but once the plugin is enabled and loaded WeCom appears there and is configured like any other channel.

"From before the move" means the agent's `config.yaml` carries a schema stamp below 55 (`_config_version`), or recorded WeCom use when it reached 55. An agent with WeCom settings only in `.env` and no stamped `config.yaml` looks like a new setup. It gets the plugin when its gateway ran WeCom before the upgrade, which the gateway's own record shows; without that record it is told the command instead, and `reign plugins install wecom` does it.

One exception: an agent that sets `plugins.isolation: host` loads catalog plugins in the plugin host, where platform adapters cannot run. The plugin installs, but WeCom stays off there until that agent loads plugins in-process; the upgrade notice names the setting to change.
:::
