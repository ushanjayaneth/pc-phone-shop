import type {FastifyInstance, FastifyRequest} from 'fastify';
import {Store, ApiError, requireThat, uid} from './database';
import {handleCashier} from '../src/lib/local/cashier';
import {handleDevices} from '../src/lib/local/devices';
import {handleRepairs} from '../src/lib/local/repairs';
import type {LocalStore} from '../src/lib/local/db';
import type {LocalRequest} from '../src/lib/local/types';
import type {User} from '../shared/types';

/** Run the shared transaction handlers against a staged SQLite snapshot, then
 * compare and commit synchronously so no asynchronous validation can partly save. */
export async function executeModule(store: Store, user: User, path: string, method: string, input: unknown,
  scoped: (user: User, branchId: string) => string, handler: (request: LocalRequest) => Promise<unknown | undefined>): Promise<unknown> {
  requireThat(input && typeof input === 'object' && !Array.isArray(input), 'A command body is required.');
  const body = input as Record<string, unknown>;
  requireThat(typeof body.branchId === 'string', 'A branch is required.');
  const commandId = body.commandId ?? uid('command');
  requireThat(typeof commandId === 'string' && commandId.length >= 8 && commandId.length <= 160, 'A valid command ID is required.');
  const branchId = scoped(user, body.branchId), action = `${method}:${path}`;
  if (store.db.prepare('SELECT id FROM commands WHERE id=?').get(commandId)) {
    return store.command(commandId, user.id, action, branchId, body, () => {throw new Error('Unreachable command replay');});
  }
  const rows = () => store.db.prepare('SELECT kind,id,data FROM records ORDER BY kind,id').all() as {kind: string; id: string; data: string}[];
  const metadataRows = () => store.db.prepare('SELECT key,value FROM metadata ORDER BY key').all() as {key: string; value: string}[];
  const baseline = rows(), metadataBaseline = metadataRows(), fingerprint = JSON.stringify([baseline, metadataBaseline]);
  const records = new Map<string, any>(baseline.map(row => [`${row.kind}:${row.id}`, JSON.parse(row.data)]));
  const metadata = new Map<string, unknown>(metadataBaseline.map(row => {let value: unknown = row.value; try {value = JSON.parse(row.value);} catch {} return [row.key, value];}));
  const changes = new Map<string, {kind: string; id: string; value: any | null}>(), metaChanges = new Map<string, unknown>();
  const buffered = {
    async get<T>(kind: string, id: string) {return structuredClone(records.get(`${kind}:${id}`)) as T | undefined;},
    async list<T>(kind: string, branch?: string) {return [...records.entries()].filter(([key, row]) => key.startsWith(`${kind}:`) && (branch === undefined || row.branchId === branch)).map(([, row]) => structuredClone(row)) as T[];},
    async put(kind: string, value: any) {records.set(`${kind}:${value.id}`, structuredClone(value)); changes.set(`${kind}:${value.id}`, {kind, id: value.id, value: structuredClone(value)}); return value;},
    async remove(kind: string, id: string) {records.delete(`${kind}:${id}`); changes.set(`${kind}:${id}`, {kind, id, value: null});},
    async meta<T>(key: string) {return structuredClone(metadata.get(key)) as T | undefined;},
    async setMeta(key: string, value: unknown) {metadata.set(key, structuredClone(value)); metaChanges.set(key, structuredClone(value));},
  };
  try {
    const result = await handler({path, method, body: {...body, commandId}, user, query: new URLSearchParams(), store: buffered as unknown as LocalStore});
    requireThat(result !== undefined, 'Operation not found.', 404);
    return store.command(commandId, user.id, action, branchId, body, () => {
      requireThat(JSON.stringify([rows(), metadataRows()]) === fingerprint, 'Records changed during this action. Refresh and retry.', 409, 'VERSION_CONFLICT');
      for (const change of changes.values()) {
        if (change.value) store.put(change.kind, change.value);
        else {store.db.prepare('DELETE FROM records WHERE kind=? AND id=?').run(change.kind, change.id); store.changes?.push({kind: change.kind, id: change.id, branchId, value: {id: change.id, deleted: true}});}
      }
      for (const [key, value] of metaChanges) store.setMeta(key, typeof value === 'string' ? value : JSON.stringify(value));
      return result;
    });
  } catch (error) {
    const cause = error as {status?: number; message: string; code?: string};
    if (cause.status) throw new ApiError(cause.status, cause.message, cause.code);
    throw error;
  }
}

export function registerModuleRoutes(app: FastifyInstance, store: Store, getUser: (request: FastifyRequest) => User,
  scoped: (user: User, branchId: string) => string) {
  app.post('/api/orders', request => executeModule(store, getUser(request), '/orders', 'POST', request.body, scoped, handleCashier));
  for (const prefix of ['devices/units', 'repairs/jobs']) {
    const handler = prefix.startsWith('devices') ? handleDevices : handleRepairs;
    app.route({method: ['POST', 'PATCH'], url: `/api/${prefix}`, handler: request => executeModule(store, getUser(request), request.url.split('?')[0].replace(/^\/api/, ''), request.method, request.body, scoped, handler)});
    app.route({method: ['POST', 'PATCH'], url: `/api/${prefix}/*`, handler: request => executeModule(store, getUser(request), request.url.split('?')[0].replace(/^\/api/, ''), request.method, request.body, scoped, handler)});
  }
}
