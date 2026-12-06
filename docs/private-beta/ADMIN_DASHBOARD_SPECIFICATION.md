# Founder Admin Dashboard Specification (`/admin`)

## 1. Access & Design
- Route: `/admin` (protected server-side layout + API guards requiring `role === "admin"` and `accessStatus === "ACTIVE"`).
- Aesthetic: Follows Wakeup Developer OS dark tokens (`#070709`, `#0a0a0f`, `#0d0d10`, `border-white/[0.06]`, emerald accents).

## 2. Modules
1. **Overview:** Real DB metrics — waitlist leads, pending confirmations, confirmed subscribers, invited leads, active beta users, suspended/revoked users, pending/expired invitations, emails sent/delivered/bounced.
2. **Waitlist Management:** Search, filter by status/source, sort, paginate, inspect attribution (`source`, `utmSource`, `utmMedium`, `utmCampaign`, `referrer`), edit tags/notes, trigger invite, export CSV/JSON (admin-authorized).
3. **User Access Management:** Approve single/selected users, suspend, revoke, restore, create/resend/revoke `BetaInvitation`, view approval/revocation metadata.
4. **Email Center:** Draft composer, live preview, test send to admin email, recipient scope selector (confirmed waitlist, selected subscribers, single email, approved beta users, all active users, filtered segment), exact recipient count confirmation gate before bulk send, campaign history, delivery/failure inspection, safe retry for failed recipients.
5. **Launch Control:** Switch between `PRIVATE_BETA`, `OPEN_REGISTRATION`, `PAUSED`, plus independent `emergencyPaused` kill switch with explicit confirmation and audit logging.
6. **Audit Log:** Append-only viewer of `AdminAuditLog` entries.
