import { afterEach, describe, expect, it, vi } from "vitest"
import { authRedirect, isInvitation, withAuthRedirect } from "@/lib/utils/auth-redirect"
import { fetchCurrentAccount } from "@/lib/utils/current-account"

describe("after signing in or up", () => {
  it("goes only to pages of this site", () => {
    const invite = "/invite/client/accept?invite=abc"
    expect(authRedirect(invite)).toBe(invite)
    for (const bad of [null, "", "https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)"]) {
      expect(authRedirect(bad)).toBeUndefined()
    }
  })

  it("keeps an invitation between the two pages", () => {
    const invite = "/invite/client/accept?invite=abc"
    const link = withAuthRedirect("/sign-up", invite)
    expect(new URL(link, "https://tasteo.test").searchParams.get("redirect_url")).toBe(invite)
    expect(withAuthRedirect("/sign-up", undefined)).toBe("/sign-up")
    expect([isInvitation(invite), isInvitation("/dashboard"), isInvitation(undefined)]).toEqual([true, false, false])
  })
})

describe("account of someone who just signed up", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("waits for it to arrive, and gives up in the end", async () => {
    const replies = [{ ok: false }, { ok: true, json: async () => ({ _id: "u1" }) }]
    vi.stubGlobal("fetch", vi.fn(async () => replies.shift() ?? { ok: false }))
    expect(await fetchCurrentAccount(3, 1)).toEqual({ _id: "u1" })
    expect(await fetchCurrentAccount(3, 1)).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(5)
  })
})
