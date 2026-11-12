import type { Capability, Role } from '@chatwave/contracts';
import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

/** Who is calling and which workspace the request is scoped to (IAM-03). */
export interface RequestContext {
  user: AuthUser;
  workspaceId: string;
  role: Role;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
    ctx?: RequestContext;
  }
}

export const REQUIRES = 'chatwave:requires';
/** Restricts a route to roles holding a capability from the permission matrix. */
export const Requires = (capability: Capability) => SetMetadata(REQUIRES, capability);

export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext): AuthUser => {
  return context.switchToHttp().getRequest<FastifyRequest>().authUser!;
});

export const Ctx = createParamDecorator((_: unknown, context: ExecutionContext): RequestContext => {
  return context.switchToHttp().getRequest<FastifyRequest>().ctx!;
});
