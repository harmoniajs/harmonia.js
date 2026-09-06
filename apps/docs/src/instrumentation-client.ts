import type { CaptureResult } from "posthog-js";

const projectToken = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
const apiHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;

const isLocalhost =
  location.hostname === "localhost" ||
  location.hostname.endsWith(".localhost") ||
  location.hostname === "127.0.0.1" ||
  location.hostname === "::1";

const globalPrivacyControl =
  "globalPrivacyControl" in navigator && navigator.globalPrivacyControl === true;

const stripUrlDetails = (value: string) => {
  try {
    const url = new URL(value);
    url.hash = "";
    url.search = "";
    return url.toString();
  } catch {
    return value;
  }
};

const sanitizeException = (event: CaptureResult | null) => {
  if (event?.event !== "$exception") return event;

  for (const property of [
    "$current_url",
    "$initial_current_url",
    "$initial_referrer",
    "$referrer",
  ]) {
    if (event.properties[property]) {
      event.properties[property] = stripUrlDetails(`${event.properties[property]}`);
    }
  }
  delete event.properties.$exception_steps;

  return event;
};

const getPostHogConfig = () => {
  if (process.env.NODE_ENV !== "production") return null;
  if (!projectToken || !apiHost) return null;
  if (isLocalhost || globalPrivacyControl) return null;

  return { apiHost, projectToken };
};

const config = getPostHogConfig();

if (config) {
  void import("posthog-js")
    .then(({ default: posthog }) => {
      posthog.init(config.projectToken, {
        api_host: config.apiHost,
        autocapture: true,
        before_send: sanitizeException,
        capture_exceptions: {
          capture_console_errors: false,
          capture_unhandled_errors: true,
          capture_unhandled_rejections: true,
        },
        capture_pageleave: true,
        capture_pageview: "history_change",
        capture_performance: true,
        defaults: "2026-05-30",
        disable_session_recording: true,
        disable_surveys: true,
        error_tracking: {
          captureExtensionExceptions: false,
        },
        mask_all_text: true,
        person_profiles: "identified_only",
        respect_dnt: true,
      });
    })
    .catch(() => {
      // Analytics must not affect the application when its chunk fails to load.
    });
}
