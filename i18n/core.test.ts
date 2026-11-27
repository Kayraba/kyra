import { describe, expect, it } from "vitest";
import { makeT, translate } from "./core";

const fr = makeT("fr");
const en = makeT("en");

describe("translation", () => {
  it("translates Kyra's texts and leaves English as it is", () => {
    expect(fr("Tasks")).toBe("Tâches");
    expect(en("Tasks")).toBe("Tasks");
  });

  it("shows anything without an entry unchanged", () => {
    expect(fr("Drip line leaking in Block A")).toBe("Drip line leaking in Block A");
    expect(fr(null)).toBe("");
  });

  it("fills placeholders and turns English plural endings into French ones", () => {
    expect(fr("Create {0} planned batch{1}", [3, "es"])).toBe("Créer 3 lots prévus");
    expect(fr("Create {0} planned batch{1}", [1, ""])).toBe("Créer 1 lot prévu");
    expect(en("Create {0} planned batch{1}", [3, "es"])).toBe("Create 3 planned batches");
  });

  it("translates texts made elsewhere by matching entries with placeholders", () => {
    expect(fr("TOM-26-03: Feed: Nitrogen side-dress")).toBe("TOM-26-03 : Fertilisation : Apport d'azote en couverture");
    expect(fr("Not enough data: 0 finished batches of this crop with a planted quantity and harvests in your harvest unit. At least 3 are needed.")).toBe(
      "Pas assez de données : 0 lots terminés de cette culture avec une quantité plantée et des récoltes en votre unité de récolte. Il en faut au moins 3.",
    );
  });

  it("splits at the last bracket and translates task details line by line", () => {
    expect(fr("Tomato (TOM-26-01) × 80 kg")).toBe("Tomate (TOM-26-01) × 80 kg");
    expect(fr("Check fruit/leaves are ready before picking.\nDo: Pick pods at 7–10 cm every 1–2 days.")).toBe(
      "Vérifiez que les fruits/feuilles sont prêts avant de cueillir.\nÀ faire : Cueillir les gousses à 7–10 cm tous les 1 à 2 jours.",
    );
  });

  it("does not translate a text twice", () => {
    const once = fr("TOM-26-03: Feed: Nitrogen side-dress");
    expect(fr(once)).toBe(once);
    expect(translate("fr", "Bonjour : x")).toBe("Bonjour : x");
  });

  it("formats dates and money for the language", () => {
    expect(fr.date("2026-03-05")).toMatch(/5 mars 2026/);
    expect(en.date("2026-03-05")).toMatch(/5 Mar 2026/);
    expect(fr.money(123450, "EUR")).toMatch(/1\s?234,50\s?€/);
  });
});
