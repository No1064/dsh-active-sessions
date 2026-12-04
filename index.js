// Host half of dsh-active-sessions.
//
// The feature is browser-only: the sidebar row and the page it opens live in
// `client.js`. This row exists so the package is an enabled Loader entry, which
// is what makes the Host publish the `dsh.client` bundle into the client graph.
export const name = '@no1064/dsh-active-sessions'

/** No Host-side service, route, or tool: the panel reads the shared Client stores. */
export function apply() {}
