import { defineI18n } from "harmonia.js/i18n";

import de from "./locales/de.json";
import en from "./locales/en.json";

export const i18n = defineI18n({ fallback: "en-US", locales: { "en-US": en, de } });
export const { t } = i18n;
