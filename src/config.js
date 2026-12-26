export const CONFIG = {
  "BRAND_WORDMARK": "BLACKVEIL",
  "BRAND_TAGLINE": "key login, tunnel status, live match features.",
  "KEY_PREFIX": "BLVL",
  "KEY_PLACEHOLDER": "BLVL-XXXX-XXXX-XXXX",
  "IS_XREG": false,
  "SOCIAL_DISCORD_URL": "https://discord.gg/ptQUycrU3A",
  "SOCIAL_TELEGRAM_URL": "",
  "SOCIAL_WHATSAPP_URL": "",
  "HAPP_IOS_URL": "https://apps.apple.com/us/app/happ-proxy-utility/id6504287215",
  "HAPP_ANDROID_URL": "https://play.google.com/store/apps/details?id=com.happproxy",
  "HAPP_SUBSCRIPTION_URL": "https://paliw.shop/sub/{key}",
  "MARKER_TYPES": [
    "BLACKVEIL",
    "Dreamland",
    "Ice Wall",
    "Moco",
    "Clu",
    "Shirou",
    "Iris",
    "Dreki"
  ],
  "DEFAULT_FEATURES": {
    "marker": {
      "enabled": true,
      "type": "BLACKVEIL"
    },
    "aimLag": {
      "enabled": false,
      "onFire": false,
      "onScope": false
    },
    "fastLanding": {
      "enabled": false,
      "spot": "Peak"
    },
    "fastRevive": {
      "enabled": false
    },
    "gloo": {
      "enabled": false,
      "yawDeg": 180
    },
    "aimpoint": {
      "enabled": false
    }
  },
  "AI_PRESETS": {
    "competitive": {
      "name": "PRO COMPETITIVE",
      "desc": "Optimized aim snap & instant gloo 180° for ranked matches",
      "features": {
        "marker": { "enabled": true, "type": "BLACKVEIL" },
        "aimpoint": { "enabled": true },
        "aimLag": { "enabled": true, "onFire": true, "onScope": false },
        "gloo": { "enabled": true, "yawDeg": 180 },
        "fastRevive": { "enabled": true }
      }
    },
    "stealth": {
      "name": "STEALTH LOW-KEY",
      "desc": "Maximum anti-detection profile with subtle assist",
      "features": {
        "marker": { "enabled": true, "type": "Dreamland" },
        "aimpoint": { "enabled": false },
        "aimLag": { "enabled": false, "onFire": false, "onScope": false },
        "gloo": { "enabled": true, "yawDeg": 90 },
        "fastRevive": { "enabled": false }
      }
    },
    "aggressive": {
      "name": "AGGRESSIVE AIM",
      "desc": "Full neck-lock & scope freeze for fast headshot elimination",
      "features": {
        "marker": { "enabled": true, "type": "Iris" },
        "aimpoint": { "enabled": true },
        "aimLag": { "enabled": true, "onFire": true, "onScope": true },
        "gloo": { "enabled": true, "yawDeg": 180 },
        "fastRevive": { "enabled": true }
      }
    },
    "defense": {
      "name": "TACTICAL DEFENSE",
      "desc": "Instant 180° gloo reflex and rapid 100ms revive",
      "features": {
        "marker": { "enabled": true, "type": "Ice Wall" },
        "aimpoint": { "enabled": false },
        "aimLag": { "enabled": false, "onFire": false, "onScope": false },
        "gloo": { "enabled": true, "yawDeg": 180 },
        "fastRevive": { "enabled": true }
      }
    }
  },
  "UPDATE_NOTES": [
    {
      "version": "v2.0.0-CYBER",
      "title": "NEURAL AI & CYBERPUNK HUD OVERHAUL",
      "body":  "Redesigned full-stack UI with Developer Matrix aesthetics, Realtime Tactical Vector HUD, Web Audio SFX, and BLACKVEIL Neural AI Copilot."
    },
    {
      "version": "v1.9.2",
      "title": "Core Proxy Stability",
      "body":  "Enhanced UDP game tunneling, SQLite hardware lock security, and VLESS sub routing."
    }
  ]
};
export default CONFIG;
