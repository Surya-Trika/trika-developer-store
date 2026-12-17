import 'server-only';
import {
  AccountExistsError,
  InvalidCredentialsError,
  NotSupportedError,
  type AdapterInfo,
  type CommerceAdapter,
} from '@trika/commerce-sdk';
import { api, ApiError, seg } from './api';

/** What the catalog service reports about a store's platform. */
export interface AdapterDescription {
  info: AdapterInfo;
  supports: Record<string, boolean>;
  hostedCheckoutUrlTemplate: string | null;
  cartIdToken: string;
  hasCms: boolean;
}

/** The adapter errors pages and actions check with instanceof, rebuilt from the error name. */
function rethrow(error: unknown, adapterId: string, method: string): never {
  if (error instanceof ApiError) {
    if (error.errorName === 'InvalidCredentialsError') throw new InvalidCredentialsError();
    if (error.errorName === 'AccountExistsError') throw new AccountExistsError();
    if (error.errorName === 'NotSupportedError') throw new NotSupportedError(adapterId, method);
    const copy = new Error(error.message);
    if (error.errorName) copy.name = error.errorName;
    throw copy;
  }
  throw error;
}

/**
 * A CommerceAdapter whose methods run in the catalog service. Pages use it
 * exactly like a local adapter; optional methods exist only when the store's
 * platform supports them, so `if (adapter.placeOrder)` checks still work.
 */
export function remoteAdapter(storeId: string, d: AdapterDescription): CommerceAdapter & { readonly storeId: string; readonly hasCms: boolean } {
  const run =
    <T>(method: string) =>
    async (...args: unknown[]): Promise<T> => {
      try {
        return (await api.post<{ result: T }>(`/catalog/stores/${seg(storeId)}/call/${method}`, { args })).result;
      } catch (error) {
        rethrow(error, d.info.id, method);
      }
    };
  const optional = <T>(method: string) => (d.supports[method] ? run<T>(method) : undefined);
  const template = d.hostedCheckoutUrlTemplate;

  return {
    storeId,
    hasCms: d.hasCms,
    info: d.info,
    getProduct: run('getProduct'),
    listProducts: run('listProducts'),
    listCategories: run('listCategories'),
    getCategory: run('getCategory'),
    getCart: run('getCart'),
    createCart: run('createCart'),
    addToCart: run('addToCart'),
    updateCartLine: run('updateCartLine'),
    removeCartLine: run('removeCartLine'),
    placeOrder: optional('placeOrder'),
    getOrder: optional('getOrder'),
    listOrders: optional('listOrders'),
    ping: optional('ping'),
    listLocations: optional('listLocations'),
    signIn: optional('signIn'),
    requestSignInCode: optional('requestSignInCode'),
    verifySignInCode: optional('verifySignInCode'),
    register: optional('register'),
    signOut: optional('signOut'),
    hostedCheckoutUrl: template ? (cartId: string) => template.replace(d.cartIdToken, encodeURIComponent(cartId)) : undefined,
  } as CommerceAdapter & { storeId: string; hasCms: boolean };
}

/** Builds the store's adapter. Throws with the reason when the store's platform settings are missing or wrong. */
export async function describeAdapter(storeId: string): Promise<AdapterDescription> {
  return api.get<AdapterDescription>(`/catalog/stores/${seg(storeId)}/adapter`);
}
