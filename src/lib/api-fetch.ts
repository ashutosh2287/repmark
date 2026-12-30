type ApiTransport = (path: string, init?: RequestInit) => Promise<Response>;

let nativeTransport: ApiTransport | undefined;

export function setNativeApiTransport(transport: ApiTransport) {
  nativeTransport = transport;
}

export function apiFetch(path: string, init?: RequestInit) {
  return nativeTransport ? nativeTransport(path, init) : fetch(path, init);
}
