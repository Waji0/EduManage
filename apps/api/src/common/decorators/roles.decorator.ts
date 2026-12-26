import { SetMetadata } from '@nestjs/common';
import type { Role } from '@edumanage/shared';

export const ROLES_KEY = 'edumanage_roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
