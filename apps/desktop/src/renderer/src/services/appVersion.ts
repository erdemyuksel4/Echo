let version: Promise<string | undefined> | undefined;

/** Tells the server what this app can do. */
export const appVersion = (): Promise<string | undefined> =>
  (version ??= window.echoApi.getAppInfo().then(
    (info) => info.appVersion,
    () => undefined,
  ));
