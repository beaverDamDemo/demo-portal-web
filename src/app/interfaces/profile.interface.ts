/** Response of GET/PATCH /demo-portal/profile and of the avatar routes */
export interface Profile {
  id: number;
  email: string;
  displayName: string | null;
  jobTitle: string | null;
  location: string | null;
  bio: string | null;
  /** Signed S3 URL, valid for about an hour; null when no avatar is set */
  avatarUrl: string | null;
  /** ISO date */
  memberSince: string;
  stats: {
    todos: number;
    completedTodos: number;
  };
}

/** Body for PATCH /demo-portal/profile: send a field to change it, an empty string clears it */
export interface UpdateProfileDto {
  displayName?: string;
  jobTitle?: string;
  location?: string;
  bio?: string;
}

/** Same limits the API enforces */
export const PROFILE_LIMITS = {
  displayName: 50,
  jobTitle: 80,
  location: 80,
  bio: 500,
} as const;

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
