import { describe, expect, it } from "vitest"

import { standardFieldForName } from "@/lib/lead-sheet/standard-field-names"

describe("standardFieldForName", () => {
  it("matches the standard Service column by label and synonyms", () => {
    for (const name of ["Service", " services ", "Ydelse", "YDELSER"]) {
      expect(standardFieldForName(name)).toBe("serviceIds")
    }
  })

  it("matches the standard Privat/Erhverv column however it is written", () => {
    for (const name of [
      "Privat/Erhverv",
      "Erhverv / Privat",
      "erhverv",
      "Privat",
      "Segment",
      "Kundetype",
      "Consumer / Business",
    ]) {
      expect(standardFieldForName(name)).toBe("segment")
    }
  })

  it("matches other standard labels in Danish and English", () => {
    expect(standardFieldForName("Telefon")).toBe("phone")
    expect(standardFieldForName("Sales price")).toBe("salesPrice")
    expect(standardFieldForName("Postnr.")).toBe("zipCode")
  })

  it("leaves ordinary custom names alone", () => {
    for (const name of ["Budget", "Servicebesøg dato", "Privatadresse", "Erhvervsområde", ""]) {
      expect(standardFieldForName(name)).toBeNull()
    }
  })
})
