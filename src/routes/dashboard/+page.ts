// THIS IS A CLIENT-SIDE ONLY PAGE: auth tokens live in localStorage.
export const ssr = false;

export const load = () => ({ logoutRedirect: '/' });
