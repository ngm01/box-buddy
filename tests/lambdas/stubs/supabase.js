// Stand-in for `@supabase/supabase-js`. Tests set `rpc` and `getUser`.
export const supabaseStub = {
  keys: [],
  rpc: async () => ({ data: null, error: new Error('rpc not stubbed') }),
  getUser: async () => ({ data: null, error: new Error('getUser not stubbed') }),
}

export const createClient = (url, key) => {
  supabaseStub.keys.push(key)
  return {
    rpc: (...args) => supabaseStub.rpc(...args),
    auth: { getUser: (...args) => supabaseStub.getUser(...args) },
  }
}
