import { AdapterRegistry } from '@trika/commerce-sdk';
import { createMockAdapter, mockAdapterInfo } from '@trika/adapter-mock';
import { createKiboAdapter, kiboAdapterInfo } from '@trika/adapter-kibo';
import { createVtexAdapter, vtexAdapterInfo } from '@trika/adapter-vtex';
import { createCustomAdapter, customAdapterInfo } from './custom-adapter';

/** Every supported platform. Adding a platform = one more register() call. */
export const adapters = new AdapterRegistry()
  .register(mockAdapterInfo, () => createMockAdapter())
  .register(vtexAdapterInfo, createVtexAdapter)
  .register(kiboAdapterInfo, createKiboAdapter)
  .register(customAdapterInfo, createCustomAdapter);
