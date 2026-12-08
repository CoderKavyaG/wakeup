import NextAuth from 'next-auth'
import Google from 'next-auth/providers/google'
import Credentials from 'next-auth/providers/credentials'
import { authConfig } from './auth.config'
import { provisionUserIdentity } from '@/lib/userProvisioning'
import { cookies } from 'next/headers'
import { isLocalTestAuthEnabled, verifyLocalTestCredentials } from '@/lib/localTestAuth'
import { ensureInitialAdminBootstrap } from '@/lib/betaAccess'
import { FUNNEL_EVENTS, reconcileVisitorWithUser, recordAnalyticsEvent, sanitizeVisitorId } from '@/lib/analytics/funnel'

const localTestProvider = isLocalTestAuthEnabled()
  ? [
      Credentials({
        id: 'local-test',
        name: 'Local Test Identity',
        credentials: {
          email: { label: 'Email', type: 'email' },
          password: { label: 'Password', type: 'password' },
        },
        async authorize(credentials) {
          if (!isLocalTestAuthEnabled()) {
            return null
          }
          const verified = verifyLocalTestCredentials(
            credentials?.email,
            credentials?.password
          )
          if (!verified) {
            return null
          }
          try {
            const { user } = await provisionUserIdentity({
              email: verified.email,
              name: verified.label,
              avatar: '',
            })
            return {
              id: user.id,
              email: user.email,
              name: user.name,
              image: user.avatar || undefined,
            }
          } catch (err) {
            console.error('Prisma error during local-test authorize:', err)
            return null
          }
        },
      }),
    ]
  : []

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
    }),
    ...localTestProvider,
  ],
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ user, account, profile }) {
      if (account?.provider === "google") {
        if (!user.email) return false;
        
        try {
          const { user: provisioned } = await provisionUserIdentity({
            email: user.email,
            name: user.name,
            avatar: user.image,
            googleId: profile?.sub || account.providerAccountId,
          });
          user.id = provisioned.id;
          await ensureInitialAdminBootstrap({
            userId: provisioned.id,
            email: provisioned.email,
            emailVerified: profile?.email_verified === true,
          });
          let visitorId: string | null = null;
          try {
            const cookieStore = await cookies();
            visitorId = sanitizeVisitorId(cookieStore.get('wk_vid')?.value);
          } catch {
            // Outside request scope
          }
          if (visitorId) {
            await reconcileVisitorWithUser(visitorId, provisioned.id);
          }
          await recordAnalyticsEvent({
            eventName: FUNNEL_EVENTS.SIGNUP_COMPLETED,
            dedupeKey: `signup_completed:${provisioned.id}`,
            visitorId,
            userId: provisioned.id,
            path: '/',
          });
        } catch (err) {
          console.error("Prisma error during Google signIn callback:", err);
          return false;
        }
      }
      return true;
    }
  }
})
