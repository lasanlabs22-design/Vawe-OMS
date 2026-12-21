import type { Access, Module, Permissions, Role } from "./access";
import type { BloodGroup, SavedWidgets } from "./schemas";

export interface Profile {
  name: string;
  email: string;
  phone: string | null;
  department: string | null;
  bloodGroup: BloodGroup | null;
  emergencyName: string | null;
  emergencyRelation: string | null;
  emergencyPhone: string | null;
  /** Relative URL of the profile picture (through the web app's /api proxy), or null. */
  photoUrl: string | null;
}

/** The signed-in person, as the API returns it from /auth/me and /ops/auth/me. */
export interface Me extends Profile {
  id: string;
  role: Role;
  permissions: Permissions;
  access: Record<Module, Access>;
  /** Catalogue & prices: admins with Catalogue & prices access only. */
  settings: Access;
  mustChangePassword: boolean;
  /** Cards this person added to each dashboard page. */
  widgets: SavedWidgets;
}

/** A row in the ops team list. */
export interface TeamMember {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  department: string | null;
  photoUrl: string | null;
  role: Role;
  permissions: Permissions;
  isActive: boolean;
  mustChangePassword: boolean;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  createdByName: string | null;
}

/** Shown once, right after an admin creates someone or resets their password. */
export interface IssuedCredentials {
  name: string;
  email: string;
  temporaryPassword: string;
  signInUrl: string;
}

export interface ActivityEntry {
  id: string;
  action: string;
  actorName: string | null;
  targetName: string | null;
  meta: Record<string, unknown> | null;
  createdAt: string;
}

/** One page of a month's activity (India time), newest first. */
export interface ActivityPage {
  month: string;
  page: number;
  pages: number;
  total: number;
  entries: ActivityEntry[];
}

/** Ops → Data: how much sample data is loaded, and how much data there is in all. */
export interface DataSummary {
  /** Sample data is being loaded or removed right now. */
  busy: boolean;
  sample: { vendors: number; orders: number; expenses: number; purchases: number; suppliers: number; stockLines: number };
  all: { vendors: number; orders: number; payments: number; expenses: number; purchases: number; suppliers: number; stockMovements: number };
}

/** Every error the API returns has this shape. */
export interface ApiError {
  error: string;
  code?: string;
  field?: string;
}
