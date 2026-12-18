import { describe, expect, it } from "vitest"

import {
  columnVisibility,
  hiddenCustomFieldKeys,
  hiddenCustomFieldKeysForViewer,
  sanitizeClientHiddenKeys,
  visibleColumnsForClient,
  visibleColumnsForViewer,
} from "@/lib/lead-sheet/client-visibility"
import type { LeadSheetTemplateColumn, ResolvedLeadSheetConfig } from "@/lib/lead-sheet/types"

function builtin(key: string, hidden = false): LeadSheetTemplateColumn {
  return {
    id: `b-${key}`,
    sortIndex: 0,
    kind: "builtin",
    builtinKey: key as never,
    hiddenForClient: hidden,
  }
}

function custom(key: string, hidden = false, adminOnly = false): LeadSheetTemplateColumn {
  return {
    id: `c-${key}`,
    sortIndex: 0,
    kind: "custom",
    hiddenForClient: hidden,
    customField: {
      id: key,
      fieldKey: key,
      label: key,
      fieldType: "text",
      required: false,
      adminOnly,
      config: {},
    },
  }
}

function adminOnly(key: string, hidden = false): LeadSheetTemplateColumn {
  return custom(key, hidden, true)
}

const config: ResolvedLeadSheetConfig = {
  template: {} as ResolvedLeadSheetConfig["template"],
  columns: [
    builtin("fullName", true),
    builtin("email"),
    builtin("metaAdId", true),
    builtin("city"),
    custom("budget"),
    custom("notes", true),
    builtin("formProgress"),
  ],
}

describe("visibleColumnsForClient", () => {
  it("never hides locked columns, even when the template flag is set", () => {
    const visible = visibleColumnsForClient(config, ["builtin:email"]).columns
    expect(
      visible.map((c) => (c.kind === "builtin" ? c.builtinKey : c.customField.fieldKey))
    ).toEqual(["fullName", "email", "city", "budget", "notes"])
  })

  it("hides columns the template hides and columns the client hides", () => {
    const visible = visibleColumnsForClient(config, ["builtin:city", "custom:budget"]).columns
    expect(visible.map((c) => c.id)).toEqual(["b-fullName", "b-email", "c-notes"])
  })
})

describe("columnVisibility", () => {
  it("reports where the hiding comes from", () => {
    expect(columnVisibility(builtin("metaAdId", true), [])).toMatchObject({
      hidden: true,
      byTemplate: true,
      byClient: false,
    })
    expect(columnVisibility(custom("budget"), ["custom:budget"])).toMatchObject({
      hidden: true,
      byTemplate: false,
      byClient: true,
    })
    expect(columnVisibility(builtin("phone"), ["builtin:phone"])).toMatchObject({
      hidden: false,
      locked: true,
    })
  })
})

describe("admin-only columns", () => {
  const sheet: ResolvedLeadSheetConfig = {
    ...config,
    columns: [
      builtin("fullName"),
      adminOnly("source"),
      adminOnly("campaign"),
      adminOnly("keyword"),
      custom("budget"),
    ],
  }

  it("hides admin-only columns and their values from client admins and client users", () => {
    const visible = visibleColumnsForViewer(sheet, [], false).columns
    expect(visible.map((c) => (c.kind === "custom" ? c.customField.fieldKey : c.builtinKey))).toEqual([
      "fullName",
      "budget",
    ])
    expect(hiddenCustomFieldKeysForViewer(sheet, [], false).sort()).toEqual([
      "campaign",
      "keyword",
      "source",
    ])
  })

  it("uses the field flag, not the field name", () => {
    const renamed: ResolvedLeadSheetConfig = {
      ...config,
      columns: [builtin("fullName"), adminOnly("page_url"), custom("source")],
    }
    const visible = visibleColumnsForViewer(renamed, [], false).columns
    expect(visible.map((c) => (c.kind === "custom" ? c.customField.fieldKey : c.builtinKey))).toEqual([
      "fullName",
      "source",
    ])
    expect(hiddenCustomFieldKeysForViewer(renamed, [], false)).toEqual(["page_url"])
  })

  it("leaves admin-only columns out of the client's own hide list", () => {
    expect(sanitizeClientHiddenKeys(["custom:source", "custom:budget"], sheet)).toEqual([
      "custom:budget",
    ])
  })

  it("shows those columns to a Censio admin, even when the template hides them", () => {
    const hiddenSheet: ResolvedLeadSheetConfig = {
      ...sheet,
      columns: [
        builtin("fullName"),
        adminOnly("source", true),
        adminOnly("campaign", true),
        adminOnly("keyword", true),
        custom("budget"),
      ],
    }
    const visible = visibleColumnsForViewer(hiddenSheet, [], true).columns
    expect(visible.map((c) => (c.kind === "custom" ? c.customField.fieldKey : c.builtinKey))).toEqual([
      "fullName",
      "source",
      "campaign",
      "keyword",
      "budget",
    ])
    expect(hiddenCustomFieldKeysForViewer(hiddenSheet, [], true)).toEqual([])
  })
})

describe("hiddenCustomFieldKeys", () => {
  it("lists hidden custom fields only", () => {
    expect(hiddenCustomFieldKeys(config, ["custom:budget", "builtin:city"])).toEqual(["budget"])
  })
})

describe("sanitizeClientHiddenKeys", () => {
  it("drops locked, unknown, duplicate and non-string entries", () => {
    expect(
      sanitizeClientHiddenKeys(
        ["builtin:email", "builtin:city", "builtin:city", "builtin:formProgress", "custom:nope", 4, "custom:budget"],
        config
      )
    ).toEqual(["builtin:city", "builtin:formProgress", "custom:budget"])
  })
})

describe("locked columns", () => {
  it("covers the five core fields", () => {
    for (const key of ["fullName", "email", "phone", "date", "status"]) {
      expect(columnVisibility(builtin(key, true), ["builtin:" + key]).locked).toBe(true)
    }
    expect(columnVisibility(builtin("metaAdId"), []).locked).toBe(false)
    expect(columnVisibility(builtin("profit", true), ["builtin:profit"]).locked).toBe(false)
    expect(columnVisibility(builtin("profit", true), ["builtin:profit"]).hidden).toBe(true)
    expect(columnVisibility(builtin("ltv"), ["builtin:ltv"]).locked).toBe(false)
    expect(columnVisibility(builtin("ltv"), ["builtin:ltv"]).hidden).toBe(true)
    expect(columnVisibility(custom("notes", true), ["custom:notes"]).locked).toBe(true)
    expect(columnVisibility(custom("notes", true), ["custom:notes"]).hidden).toBe(false)
  })
})
