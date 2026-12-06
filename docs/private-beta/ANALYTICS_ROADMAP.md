# Future Analytics Roadmap (PostHog Deferred)

PostHog is **intentionally deferred** during the initial private-beta foundation. First-party PostgreSQL operational metrics (`WaitlistLead`, `BetaInvitation`, `EmailRecipient`, `User.accessStatus`) power `/admin` without third-party tracking.

## Planned Future PostHog Specification (Requires Owner Approval)
- **Allowed Events:** `waitlist_signup_submitted`, `waitlist_email_verified`, `beta_invite_redeemed`, `workspace_first_project_created`, `workspace_first_task_completed`, `landing_cta_clicked` (with UTM / referrer).
- **User Identifier:** Opaque `User.id` (never raw email).
- **Strictly Excluded:** Raw email addresses, BYOK API keys, project names/descriptions, notes, ideas, source code, machine hostnames/keys, or workspace content.
- **Privacy Controls:** Autocapture disabled (`autocapture: false`), session replay disabled by default, EU/US region pinned to match `/privacy`, consent banner evaluated before enabling.
