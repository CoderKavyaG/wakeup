import { prisma } from "@/lib/prisma";

export interface ProvisionUserInput {
  email: string;
  name?: string | null;
  avatar?: string | null;
  googleId?: string | null;
}

export interface ProvisionedUserResult {
  user: {
    id: string;
    email: string;
    name: string | null;
    avatar: string | null;
    aiMode: string;
    aiProviderPreference: string;
    aiAllowWorkspaceCode: boolean;
  };
  isNewUser: boolean;
}

/**
 * Shared user provisioning service used by both Google OAuth first-sign-in
 * and the local-only test identity path.
 * Ensures identical default preferences (aiMode: "none", no external AI calls).
 */
export async function provisionUserIdentity(
  input: ProvisionUserInput
): Promise<ProvisionedUserResult> {
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!normalizedEmail) {
    throw new Error("Email is required for user provisioning");
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      name: true,
      avatar: true,
      googleId: true,
      aiMode: true,
      aiProviderPreference: true,
      aiAllowWorkspaceCode: true,
    },
  });

  if (!existingUser) {
    const newUser = await prisma.user.create({
      data: {
        email: normalizedEmail,
        name: input.name?.trim() || "Developer",
        avatar: input.avatar || "",
        ...(input.googleId ? { googleId: input.googleId } : {}),
        aiMode: "none",
        aiProviderPreference: "auto",
        aiAllowWorkspaceCode: false,
      },
      select: {
        id: true,
        email: true,
        name: true,
        avatar: true,
        aiMode: true,
        aiProviderPreference: true,
        aiAllowWorkspaceCode: true,
      },
    });
    return { user: newUser, isNewUser: true };
  }

  const shouldUpdateGoogleId = Boolean(input.googleId && !existingUser.googleId);
  const shouldUpdateAvatar = Boolean(input.avatar && !existingUser.avatar);

  if (shouldUpdateGoogleId || shouldUpdateAvatar) {
    const updatedUser = await prisma.user.update({
      where: { id: existingUser.id },
      data: {
        ...(shouldUpdateGoogleId ? { googleId: input.googleId } : {}),
        ...(shouldUpdateAvatar ? { avatar: input.avatar || "" } : {}),
      },
      select: {
        id: true,
        email: true,
        name: true,
        avatar: true,
        aiMode: true,
        aiProviderPreference: true,
        aiAllowWorkspaceCode: true,
      },
    });
    return { user: updatedUser, isNewUser: false };
  }

  return {
    user: {
      id: existingUser.id,
      email: existingUser.email,
      name: existingUser.name,
      avatar: existingUser.avatar,
      aiMode: existingUser.aiMode,
      aiProviderPreference: existingUser.aiProviderPreference,
      aiAllowWorkspaceCode: existingUser.aiAllowWorkspaceCode,
    },
    isNewUser: false,
  };
}
