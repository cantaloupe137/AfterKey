import type { Vault } from '../types'

export function confirmations(vault: Vault, at = Date.now()) {
  return (vault.checkInMembers ?? []).map(id => {
    const member = vault.members.find(m => m.userId === id)
    const checked = member?.confirmedAt ? Date.parse(member.confirmedAt) : NaN
    const until = checked + 30 * 86400000
    return {id, member, until, valid: checked <= at && at < until}
  })
}
