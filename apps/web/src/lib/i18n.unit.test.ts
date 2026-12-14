import { describe, it, expect } from "vitest";
import { I18N_KEYS, t, setLang, getLang } from "./i18n.js";
describe("i18n EN/ES", () => {
  it("every EN key has an ES translation (parity)", () => {
    setLang("es");
    for (const k of I18N_KEYS) { const v = t(k); expect(v, k).toBeTruthy(); expect(v, k).not.toBe(k); }
  });
  it("switches nav labels by language", () => {
    setLang("en"); expect(t("nav.library")).toBe("Library"); expect(getLang()).toBe("en");
    setLang("es"); expect(t("nav.library")).toBe("Biblioteca");
    setLang("en");
  });
});
